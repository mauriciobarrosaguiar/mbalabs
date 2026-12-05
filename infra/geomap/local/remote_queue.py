"""Outbound-only queue intake client, explicitly enabled for Preview.
This stage never starts WebODM; staged jobs wait for the next integration.
"""
import json, os, re, threading, time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from contextlib import contextmanager

import remote_intake

UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
TOKEN = re.compile(r"[0-9a-f]{64}")

class Queue:
    def __init__(self, endpoint, token, *, opener=None, protection_token=None):
        u = urlsplit(endpoint)
        if u.scheme != "https" or not u.hostname or u.netloc != u.hostname or u.path != "/api/geomap/remote-worker" or u.query or u.fragment:
            raise ValueError("Expected fixed HTTPS queue endpoint")
        if not TOKEN.fullmatch(token):
            raise ValueError("Invalid worker credential")
        self.endpoint, self.token = endpoint, token
        if protection_token is not None and (not isinstance(protection_token,str) or not re.fullmatch(r"[A-Za-z0-9_-]{16,512}",protection_token)):
            raise ValueError("Invalid deployment automation credential")
        self.protection_token=protection_token
        self.opener = opener or build_opener(remote_intake.NoRedirect()).open
    def call(self, action, **fields):
        body = json.dumps(dict(action=action, **fields)).encode()
        headers={"Authorization":"Bearer "+self.token,"Content-Type":"application/json"}
        if self.protection_token:headers["x-vercel-protection-bypass"]=self.protection_token
        req = Request(self.endpoint, data=body, headers=headers, method="POST")
        with self.opener(req, timeout=20) as res:
            if res.status != 200:
                raise RuntimeError("Queue unavailable")
            raw = res.read(65537)
            if len(raw)>65536:
                raise ValueError("Oversized queue response")
            value = json.loads(raw)
            if not isinstance(value,dict):
                raise ValueError("Invalid queue response")
            return value

@contextmanager
def exclusive(path):
    # Exclusive OS lock; automatically released after a crash.
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open("a+b") as f:
        if os.name=="nt":
            import msvcrt
            if f.tell()==0:
                f.write(b"0");f.flush()
            f.seek(0)
            msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
            try: yield
            finally:
                f.seek(0);msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)
        else:
            import fcntl
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            try: yield
            finally: fcntl.flock(f,fcntl.LOCK_UN)

def poll_once(queue, host, allowed_project, *, stage=remote_intake.stage, interval=30, lock_path=None):
    if type(allowed_project) is not int or allowed_project<1:
        raise ValueError("Invalid local project configuration")
    path=lock_path or (Path.home()/"Documents"/"MBA-GeoMap-Local"/"Configuracao"/"remote-intake.lock")
    with exclusive(path):
        claim=queue.call("claim").get("claim")
        if claim is None:
            return "idle"
        if not isinstance(claim,dict) or claim.get("project")!=allowed_project or type(claim.get("project")) is not int:
            raise ValueError("Unapproved local project")
        job,lease=claim.get("job"),claim.get("lease")
        if not isinstance(job,str) or not remote_intake.HEX.fullmatch(job) or not isinstance(lease,str) or not UUID.fullmatch(lease):
            raise ValueError("Invalid claim identity")
        stop=threading.Event();lost=threading.Event()
        def heartbeat():
            while not stop.wait(interval):
                try:
                    if queue.call("heartbeat",job=job,lease=lease).get("ok") is not True:
                        lost.set();return
                except Exception:
                    lost.set();return
        if queue.call("heartbeat",job=job,lease=lease).get("ok") is not True:
            raise RuntimeError("Claim expired")
        thread=threading.Thread(target=heartbeat,daemon=True);thread.start()
        try:
            state=stage(claim,host,allowed_project,claim.get("name","Remote survey"))
            if state.get("job")!=job or state.get("state")!="checking" or state.get("submissionStarted") is not False:
                raise RuntimeError("Local job needs reconciliation")
        finally:
            stop.set();thread.join()
        if lost.is_set() or queue.call("heartbeat",job=job,lease=lease).get("ok") is not True:
            raise RuntimeError("Lease lost; preserve originals for recovery")
        if queue.call("staged",job=job,lease=lease).get("ok") is not True:
            raise RuntimeError("Staging acknowledgment not confirmed")
        return "staged"

def main():
    if os.environ.get("GEOMAP_REMOTE_ENABLE")!="yes":
        raise SystemExit("Remote worker disabled")
    queue=Queue(os.environ["GEOMAP_REMOTE_QUEUE_URL"],os.environ["GEOMAP_REMOTE_WORKER_TOKEN"])
    host=os.environ["GEOMAP_REMOTE_R2_HOST"]
    project=int(os.environ["GEOMAP_REMOTE_LOCAL_PROJECT"])
    while True:
        try:
            print("GeoMap remote:",poll_once(queue,host,project),flush=True)
        except Exception as exc:
            # Never log signed links, credentials, or response body.
            print("GeoMap remote intake:",type(exc).__name__,flush=True)
        time.sleep(20)
if __name__=="__main__":
    main()
