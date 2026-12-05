"""Single-user local automatic processing. The worker owns submission and postprocessing."""
import datetime, hashlib, http.client, json, os, re, shutil, struct, subprocess, threading, time, uuid, zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parent
MAX_BYTES=500*1024**2
PROFILE=[{"name":"fast-orthophoto","value":False},{"name":"max-concurrency","value":1},{"name":"auto-boundary","value":True},{"name":"dsm","value":True},{"name":"dtm","value":True},{"name":"skip-3dmodel","value":False},{"name":"skip-report","value":False},{"name":"feature-quality","value":"medium"},{"name":"pc-quality","value":"low"},{"name":"mesh-size","value":50000},{"name":"mesh-octree-depth","value":8},{"name":"orthophoto-resolution","value":10},{"name":"dem-resolution","value":15}]
ASSETS={"Ortomosaico.tif":"odm_orthophoto/odm_orthophoto.tif","MDT.tif":"odm_dem/dtm.tif","MDS.tif":"odm_dem/dsm.tif","Nuvem.laz":"odm_georeferencing/odm_georeferenced_model.laz","Modelo-3D.glb":"odm_texturing/odm_textured_model_geo.glb","Relatorio-original.pdf":"odm_report/report.pdf","Estatisticas-motor.json":"odm_report/stats.json","Limite-reconstrucao.geojson":"odm_georeferencing/odm_georeferenced_model.bounds.geojson"}
ACTIVE={"receiving","checking","submitting","queued","processing","collecting","generating","reporting","organizing"}
class WebODMError(RuntimeError):
    def __init__(self,status):
        self.status=status
        super().__init__("WebODM recusou a operação (HTTP "+str(status)+")")

def wire_options():
    # WebODM 4.1 rejects falsy JSON values in validate_task_options.
    # Its API and NodeODM use textual option values, including "false".
    return [{"name":p["name"],"value":str(p["value"]).lower() if isinstance(p["value"],bool) else p["value"]} for p in PROFILE]
def root():return Path.home()/"Documents"/"MBA-GeoMap-Local"/"Resultados"/"Automatico"
def job_dir(job):
    if not re.fullmatch(r"[0-9a-f]{32}",job):raise ValueError("Identificador inválido")
    p=root()/job
    if p.is_symlink() or p.resolve().parent!=root().resolve():raise ValueError("Diretório inválido")
    return p
def update(folder,state,**fields):
    path=folder/"estado.json";data=json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    if data.get("state")!=state:
        data.setdefault("transitions",[]).append({"state":state,"at":now})
    created=getattr(folder.stat(),"st_birthtime",None)
    data.setdefault("startedAt",datetime.datetime.fromtimestamp(created,datetime.timezone.utc).isoformat() if created else now)
    data.update(state=state,updatedAt=now,**fields)
    temp=folder/"estado.tmp";temp.write_text(json.dumps(data,ensure_ascii=False),encoding="utf-8");temp.replace(path)
    return data
def get(job):
    p=job_dir(job)/"estado.json"
    if not p.is_file() or p.is_symlink():raise FileNotFoundError()
    return json.loads(p.read_text(encoding="utf-8"))
def list_jobs(projects):
    rows=[]
    if not root().exists():return rows
    for f in root().iterdir():
        if not re.fullmatch(r"[0-9a-f]{32}",f.name) or f.is_symlink():continue
        try:
            data=get(f.name)
            if data.get("project") in projects:rows.append(data)
        except (OSError,ValueError):continue
    return sorted(rows,key=lambda r:r.get("updatedAt",""),reverse=True)[:100]
def has_unresolved(projects):
    if not root().exists():return False
    for f in root().iterdir():
        if f.is_symlink() or not re.fullmatch(r"[0-9a-f]{32}",f.name):continue
        try:
            data=get(f.name)
            if data.get("project") in projects and (data.get("state") in ACTIVE or data.get("recoverable")):return True
        except (OSError,ValueError):continue
    return False
def exact(stream,n):
    b=stream.read(n)
    if len(b)!=n:raise ValueError("Envio incompleto")
    return b
def receive(stream,length,project,name="Levantamento GeoMap",*,job_id=None):
    if not 8<=length<=MAX_BYTES+65540:raise ValueError("Envio acima do limite")
    n=struct.unpack(">I",exact(stream,4))[0]
    if not 2<=n<=65536 or n+4>length:raise ValueError("Manifesto inválido")
    sizes=json.loads(exact(stream,n))
    if not isinstance(sizes,list) or not 5<=len(sizes)<=90 or any(type(s) is not int or not 4<=s<=64*1024**2 for s in sizes) or sum(sizes)!=length-n-4 or sum(sizes)>MAX_BYTES:raise ValueError("Selecione de 5 a 90 JPEGs, até 500 MiB")
    if shutil.disk_usage(Path.home()).free<8*1024**3+sum(sizes):raise RuntimeError("Espaço insuficiente")
    job=job_id if job_id is not None else uuid.uuid4().hex;folder=job_dir(job);folder.mkdir(parents=True,exist_ok=False)
    incoming=folder/"fotos";incoming.mkdir();seen=set()
    update(folder,"receiving",job=job,project=project,photos=len(sizes),name=str(name)[:150],products=[],progress=None,profile=PROFILE,submissionStarted=False,recoverable=False)
    try:
        for index,size in enumerate(sizes):
            header=exact(stream,3)
            if header!=b"\xff\xd8\xff":raise ValueError("Arquivo não é JPEG")
            sha=hashlib.sha256(header);remaining=size-3
            with (incoming/f"{index+1:03d}.jpg").open("xb") as f:
                f.write(header)
                while remaining:
                    block=exact(stream,min(65536,remaining));f.write(block);sha.update(block);remaining-=len(block)
            if sha.hexdigest() in seen:raise ValueError("Fotografias duplicadas")
            seen.add(sha.hexdigest())
        update(folder,"checking")
    except Exception:
        update(folder,"failed",message="Envio inválido, duplicado ou interrompido; nenhum processamento enviado.")
        raise
    return job
class WebODM:
    def __init__(self,port,cookie,csrf,*,token_provider=None):self.port=port;self.cookie=cookie;self.csrf=csrf;self.token_provider=token_provider
    def request(self,path,method="GET",parts=None):
        c=http.client.HTTPConnection("127.0.0.1",self.port,timeout=180)
        try:
            headers={"Cookie":self.cookie,"Host":"127.0.0.1:8000","Origin":"http://127.0.0.1:8000","X-CSRFToken":self.csrf,"Referer":"http://127.0.0.1:8000/"}
            if self.token_provider:headers["Authorization"]="JWT "+self.token_provider()
            if parts is None:c.request(method,path,headers=headers)
            else:
                boundary="geomap-"+uuid.uuid4().hex
                chunks=[]
                for name,value in [("name",parts[0]),("options",json.dumps(wire_options())),("auto_processing_node","true")]:
                    chunks.append((f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n").encode())
                for f in parts[1]:
                    chunks.extend([(f"--{boundary}\r\nContent-Disposition: form-data; name=\"images\"; filename=\"{f.name}\"\r\nContent-Type: image/jpeg\r\n\r\n").encode(),f,b"\r\n"])
                chunks.append(f"--{boundary}--\r\n".encode())
                headers.update({"Content-Type":"multipart/form-data; boundary="+boundary,"Content-Length":str(sum(x.stat().st_size if isinstance(x,Path) else len(x) for x in chunks))})
                c.putrequest(method,path,skip_host=True,skip_accept_encoding=True)
                for k,v in headers.items():c.putheader(k,v)
                c.endheaders()
                for x in chunks:
                    if isinstance(x,Path):
                        with x.open("rb") as f:
                            while b:=f.read(65536):c.send(b)
                    else:c.send(x)
            response=c.getresponse();body=response.read(4*1024**2)
            if response.status not in (200,201,202):raise WebODMError(response.status)
            return json.loads(body)
        finally:c.close()
def qgis(args,log,timeout):
    exe=Path(os.environ.get("ProgramFiles",r"C:\Program Files"))/"QGIS 3.44.15"/"bin"/"python-qgis-ltr.bat"
    # Keep vendor files intact; use the installed user Python with QGIS's SDK
    # environment when an application-local dependency repair is required.
    wrapper=ROOT/"qgis_runtime.cmd"
    user_python=Path(os.environ.get("LOCALAPPDATA",""))/"Programs"/"Python"/"Python312"/"python.exe"
    if wrapper.is_file() and user_python.is_file():exe=wrapper
    if os.name!="nt" or not exe.is_file():raise RuntimeError("QGIS local indisponível")
    with log.open("ab") as f:
        p=subprocess.run([str(exe),str(ROOT/"automatic_products.py"),*map(str,args)],stdout=f,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL,timeout=timeout,env=dict(os.environ,GDAL_PAM_ENABLED="NO",GDAL_CACHEMAX="128"))
    if p.returncode:raise RuntimeError("Verificação ou geração local falhou; consulte o log no notebook")
def collect(project,task,folder):
    if type(project) is not int or project<1 or str(uuid.UUID(task))!=task:raise ValueError("Tarefa inválida")
    source=folder/"motor";source.mkdir(exist_ok=False);total=0
    prefix=f"/webodm/app/media/project/{project}/task/{task}/assets/"
    for name,rel in ASSETS.items():
        remote=prefix+rel
        p=subprocess.run(["docker","exec","webapp","stat","-c","%s",remote],capture_output=True,text=True,timeout=15)
        if p.returncode:continue
        size=int(p.stdout.strip());total+=size
        if not 0<size<=1024**3 or total>2*1024**3 or shutil.disk_usage(Path.home()).free<8*1024**3+size:raise RuntimeError("Limite de armazenamento de produtos")
        dst=source/name
        subprocess.run(["docker","cp","webapp:"+remote,str(dst)],capture_output=True,check=True,timeout=180)
        if not dst.is_file() or dst.stat().st_size!=size:raise RuntimeError("Cópia de produto incompleta")
    return source
def package(folder,base=None):
    base=base or folder
    files=[]
    for key in ("motor","produtos"):
        for f in sorted((base/key).rglob("*")):
            if f.is_file() and not f.is_symlink() and f.stat().st_size>0 and f.resolve().is_relative_to(folder.resolve()):
                files.append(f)
    total=sum(f.stat().st_size for f in files)
    if not files or total>3*1024**3 or shutil.disk_usage(Path.home()).free<8*1024**3+total:raise RuntimeError("Espaço insuficiente para pacote")
    bundle=base/"Resultados-GeoMap.zip"
    with zipfile.ZipFile(bundle,"x",compression=zipfile.ZIP_STORED,allowZip64=True) as z:
        for f in files:z.write(f,f.relative_to(base).as_posix())
    files.append(bundle)
    with zipfile.ZipFile(bundle) as z:
        if z.testzip() is not None:raise RuntimeError("Pacote com falha de integridade")
    return [{"path":f.relative_to(folder).as_posix(),"bytes":f.stat().st_size,"sha256":file_hash(f)} for f in files]
def file_hash(file):
    sha=hashlib.sha256()
    with file.open("rb") as stream:
        while block:=stream.read(1024*1024):sha.update(block)
    return sha.hexdigest()
def product(job,relative):
    folder=job_dir(job);data=get(job)
    if relative not in [p["path"] for p in data.get("products",[])]:raise FileNotFoundError()
    f=folder/relative
    if f.is_symlink() or not f.is_file() or not f.resolve().is_relative_to(folder.resolve()):raise FileNotFoundError()
    item=next(p for p in data["products"] if p["path"]==relative)
    if f.stat().st_size!=item["bytes"] or (item.get("sha256") and file_hash(f)!=item["sha256"]):raise FileNotFoundError("Arquivo alterado após validação")
    return f
def resolve_task(data,client):
    project=data["project"]
    task=data.get("task")
    if task:
        task=str(uuid.UUID(task))
        t=client.request(f"/api/projects/{project}/tasks/{task}/")
        if str(t.get("id"))!=task or t.get("name")!="MBA GeoMap "+data["job"]:
            raise RuntimeError("Tarefa existente não corresponde a este levantamento")
        return task
    rows=client.request(f"/api/projects/{project}/tasks/")
    if isinstance(rows,dict):
        if rows.get("next"):raise RuntimeError("Lista de tarefas incompleta; não será feito novo envio")
        rows=rows["results"]
    matches=[t for t in rows if t.get("name")=="MBA GeoMap "+data["job"]]
    if len(matches)!=1:raise RuntimeError("Não foi possível localizar uma única tarefa existente. Nenhuma foto foi reenviada.")
    return str(uuid.UUID(str(matches[0]["id"])))
def run(job,client,lock,resume=False):
    folder=job_dir(job);data=get(job);project=data["project"]
    submission_rejected=False
    try:
        if resume:
            if not data.get("recoverable"):raise RuntimeError("Levantamento sem tarefa recuperável")
            task=resolve_task(data,client)
            if not (folder/"validacao-fotografias.json").exists() and (folder/"fotos").is_dir():
                qgis(["--preflight",folder/"fotos"],folder/"execucao.log",120)
        else:
            qgis(["--preflight",folder/"fotos"],folder/"execucao.log",120)
            options=client.request("/api/processingnodes/options/")
            if not isinstance(options,list) or any(not any(x.get("name")==p["name"] for x in options) for p in PROFILE):raise RuntimeError("Perfil completo não confirmado pelo motor")
            update(folder,"submitting",submissionStarted=True,recoverable=True,message="Enviando ao motor local")
            try:
                response=client.request(f"/api/projects/{project}/tasks/","POST",(f"MBA GeoMap {job}",sorted((folder/"fotos").glob("*.jpg"))))
            except WebODMError as exc:
                submission_rejected=400<=exc.status<500
                raise
            task=str(uuid.UUID(str(response["id"])))
        update(folder,"processing",task=task,message="Fotogrametria em execução",progress=None,recoverable=True)
        deadline=time.monotonic()+8*3600
        while time.monotonic()<deadline:
            t=client.request(f"/api/projects/{project}/tasks/{task}/")
            status=t.get("status");p=t.get("running_progress");progress=p*100 if isinstance(p,(int,float)) and 0<=p<=1 else None
            update(folder,"queued" if status in (None,10) else "processing",progress=progress if status==20 else None,engineStatus=status,engineTimeMs=t.get("processing_time"),message="Na fila do motor" if status in (None,10) else "Fotogrametria em execução")
            if status==40:break
            if status in (30,50):
                update(folder,"failed",recoverable=False,message="Motor informou falha ou cancelamento. Confira a tarefa antes de iniciar outro levantamento.",progress=None)
                return
            time.sleep(10)
        else:raise RuntimeError("Tempo limite de acompanhamento; retome a tarefa existente")
        # Never overwrite an earlier partial attempt or any original.
        attempt=folder/("entrega-"+uuid.uuid4().hex);attempt.mkdir()
        update(folder,"collecting",progress=None,message="Reunindo produtos reais")
        source=collect(project,task,attempt)
        update(folder,"generating",message="Gerando mapas e derivados locais")
        out=attempt/"produtos"
        qgis(["--source",source,"--output",out,"--photos",data["photos"],"--context",folder/"estado.json"],folder/"execucao.log",900)
        manifest=json.loads((out/"manifesto.json").read_text(encoding="utf-8"))
        if manifest.get("state") not in ("completed","partial") or not isinstance(manifest.get("issues"),list):raise RuntimeError("Manifesto de resultados inválido")
        update(folder,"organizing",message="Verificando arquivos e pacote ZIP")
        products=package(folder,attempt)
        update(folder,manifest["state"],products=products,issues=manifest["issues"],message="Resultados disponíveis" if manifest["state"]=="completed" else "Resultados parciais disponíveis; confira as pendências",progress=None,recoverable=False,finishedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
    except Exception as exc:
        latest=get(job)
        recoverable=bool(latest.get("recoverable") or latest.get("task") or latest.get("submissionStarted"))
        if submission_rejected and not latest.get("task"):
            # A definitive validation rejection created no task. A connection
            # loss or 5xx remains ambiguous and must never cause resubmission.
            recoverable=False
        reason=str(exc) if isinstance(exc,WebODMError) else type(exc).__name__
        with (folder/"execucao.log").open("a",encoding="utf-8") as log:
            log.write("\nFalha no processamento: "+reason+"\n")
        update(folder,"interrupted" if recoverable else "failed",recoverable=recoverable,message="Acompanhamento interrompido. Retome a tarefa existente; nenhuma foto será reenviada." if recoverable else "Falha na validação ou preparação. Confira o log local.",progress=None)
    finally:lock.release()
def interrupt_previous():
    if not root().exists():return
    for f in root().iterdir():
        try:
            if f.is_symlink() or not re.fullmatch(r"[0-9a-f]{32}",f.name):continue
            data=get(f.name)
            if data.get("state") in ACTIVE:
                can=bool(data.get("task") or data.get("submissionStarted") or data.get("state") in ("submitting","processing","collecting","reporting"))
                update(f,"interrupted",recoverable=can,message="Agente reiniciado. Retome a tarefa existente." if can else "Envio ou validação interrompidos antes da submissão. Confira antes de iniciar outro levantamento.",progress=None)
        except (OSError,ValueError):continue
