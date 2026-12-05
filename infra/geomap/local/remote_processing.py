"""Opt-in remote processing inside the loopback agent, sharing its admission lock."""
import hashlib, http.client, json, os, re, threading, time
from pathlib import Path
import automatic_jobs as local
import remote_queue as remote
import remote_results

class ServiceAuth:
    def __init__(self, username, password):
        if not username or not password: raise ValueError("Dedicated WebODM credentials required")
        self.username,self.password=username,password
        self.token=None;self.expires=0
    def __call__(self):
        if self.token and time.monotonic()<self.expires:return self.token
        c=http.client.HTTPConnection("127.0.0.1",8000,timeout=15)
        try:
            c.request("POST","/api/token-auth/",json.dumps({"username":self.username,"password":self.password}),{"Content-Type":"application/json","Host":"127.0.0.1:8000"})
            r=c.getresponse()
            if r.status!=200:raise RuntimeError("Local service authentication failed")
            data=json.loads(r.read(65536));token=data.get("token")
            if not isinstance(token,str) or not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",token):raise RuntimeError("Invalid local token")
            self.token=token;self.expires=time.monotonic()+1800
            return token
        finally:c.close()

def check_originals(job,state):
    folder=local.job_dir(job)/"fotos"
    if folder.is_symlink() or not folder.is_dir():raise RuntimeError("Invalid photo folder")
    files=sorted(folder.glob("*.jpg"))
    if not 5<=len(files)<=30 or any(p.is_symlink() or not p.is_file() or p.name!=f"{i+1:03d}.jpg" for i,p in enumerate(files)):
        raise RuntimeError("Local originals invalid")
    pairs=[(p.stat().st_size,local.file_hash(p)) for p in files]
    fingerprint=hashlib.sha256(json.dumps(pairs,separators=(",",":")).encode()).hexdigest()
    if fingerprint!=state.get("remoteManifest") or state.get("photos")!=len(files):raise RuntimeError("Local originals altered")

def idle(client,project,node_idle):
    projects=client.request("/api/projects/")
    if isinstance(projects,dict):
        if projects.get("next"):return False
        projects=projects["results"]
    ids={p["id"] for p in projects}
    if project not in ids or local.has_unresolved(ids-{project}):return False
    for pid in ids:
        tasks=client.request(f"/api/projects/{int(pid)}/tasks/")
        if isinstance(tasks,dict):
            if tasks.get("next"):return False
            tasks=tasks["results"]
        if any(t.get("status") in (None,10,20) or t.get("pending_action") for t in tasks):return False
    return node_idle()

def other_unresolved(job):
    if not local.root().exists():return False
    for path in local.root().iterdir():
        if path.name==job or path.is_symlink() or not remote.remote_intake.HEX.fullmatch(path.name):continue
        try:data=local.get(path.name)
        except (OSError,ValueError):raise RuntimeError("Unknown local job state")
        if data.get("state") in local.ACTIVE or data.get("recoverable"):return True
    return False

def process_once(queue,project,client,node_idle,*,interval=30,lock_path=None,result_host=None):
    path=lock_path or (Path.home()/"Documents"/"MBA-GeoMap-Local"/"Configuracao"/"remote-intake.lock")
    with remote.exclusive(path):
        c=queue.call("processing_claim").get("claim")
        if c is None:return "idle"
        if not isinstance(c,dict) or type(c.get("project")) is not int or c["project"]!=project or not isinstance(c.get("job"),str) or not remote.remote_intake.HEX.fullmatch(c["job"]) or not isinstance(c.get("lease"),str) or not remote.UUID.fullmatch(c["lease"]):raise ValueError("Invalid processing claim")
        job,lease=c["job"],c["lease"]
        def beat():return queue.call("heartbeat",job=job,lease=lease).get("ok") is True
        if not beat():raise RuntimeError("Processing lease expired")
        stop=threading.Event();lost=threading.Event()
        def pulse():
            while not stop.wait(interval):
                try:
                    if beat():
                        if result_host:
                            try:
                                snapshot=local.get(job);stage=snapshot.get("state");p=snapshot.get("progress")
                                if stage in ("checking","submitting","queued","processing","collecting","generating","reporting","organizing"):
                                    queue.call("progress",job=job,lease=lease,stage=stage,progress=round(p) if stage=="processing" and type(p) in (int,float) and 0<=p<=100 else None)
                            except Exception:pass
                        continue
                except Exception:pass
                lost.set();return
        thread=threading.Thread(target=pulse,daemon=True);thread.start()
        try:
            state=local.get(job)
            if state.get("project")!=project or not state.get("remoteManifest"):raise RuntimeError("Unbound local job")
            if state["state"] not in ("completed","partial","failed"):
                if other_unresolved(job):return "blocked"
                try:check_originals(job,state)
                except RuntimeError as exc:raise ValueError("Originals require review") from exc
                resume=bool(state.get("submissionStarted") or state.get("task"))
                if resume and not state.get("recoverable"):raise ValueError("Unrecoverable submission")
                if not resume:
                    if state["state"] not in ("checking","interrupted") or not idle(client,project,node_idle):return "blocked"
                    local.update(local.job_dir(job),"checking")
                if lost.is_set() or not beat():raise RuntimeError("Processing lease lost")
                lock=threading.Lock();lock.acquire()
                local.run(job,client,lock,resume)
                state=local.get(job)
            if result_host and state["state"] in ("completed","partial"):
                if lost.is_set() or not beat():return "lease_lost"
                return remote_results.publish(queue,result_host,job,lease,state)
            target={"completed":"local_ready","partial":"local_partial"}.get(state["state"],"review_required")
        except (FileNotFoundError,ValueError):
            target="review_required"
        finally:
            stop.set();thread.join()
        if lost.is_set() or not beat():return "lease_lost"
        if queue.call("processing_finish",job=job,lease=lease,state=target).get("ok") is not True:return "lease_lost"
        return target

def stage_for_processing(manifest,host,project,name):
    if other_unresolved(manifest["job"]):raise RuntimeError("Another local job needs attention")
    state=remote.remote_intake.stage(manifest,host,project,name)
    if state.get("state")=="interrupted" and not state.get("submissionStarted") and not state.get("recoverable"):
        check_originals(manifest["job"],state)
        return local.update(local.job_dir(manifest["job"]),"checking")
    return state

def cleanup_loop(queue):
    while True:
        try:queue.call("cleanup")
        except Exception as exc:print("GeoMap cleanup:",type(exc).__name__,flush=True)
        time.sleep(60)

def loop(admission,node_idle):
    queue=remote.Queue(os.environ["GEOMAP_REMOTE_QUEUE_URL"],os.environ["GEOMAP_REMOTE_WORKER_TOKEN"],protection_token=os.environ.get("GEOMAP_REMOTE_VERCEL_AUTOMATION_TOKEN"))
    host=os.environ["GEOMAP_REMOTE_R2_HOST"];project=int(os.environ["GEOMAP_REMOTE_LOCAL_PROJECT"])
    client=local.WebODM(8000,"","",token_provider=ServiceAuth(os.environ["GEOMAP_REMOTE_WEBODM_USER"],os.environ["GEOMAP_REMOTE_WEBODM_PASSWORD"]))
    if os.environ.get("GEOMAP_REMOTE_RESULTS_ENABLE")=="yes":
        threading.Thread(target=cleanup_loop,args=(queue,),daemon=True).start()
    while True:
        if admission.acquire(blocking=False):
            try:
                result_host=host if os.environ.get("GEOMAP_REMOTE_RESULTS_ENABLE")=="yes" else None
                status=process_once(queue,project,client,node_idle,result_host=result_host)
                if status=="idle" and idle(client,project,node_idle):
                    remote.poll_once(queue,host,project,stage=stage_for_processing)
            except Exception as exc:
                print("GeoMap remote:",type(exc).__name__,flush=True)
            finally:admission.release()
        time.sleep(20)
