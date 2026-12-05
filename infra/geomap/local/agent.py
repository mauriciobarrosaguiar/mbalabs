"""MBA GeoMap loopback companion. Python 3.12+, standard library only.

WebODM owns authentication and task permissions. No passwords or API tokens are
stored here. Uploads and downloads are streamed to the fixed loopback upstream.
"""
from operational import device_identity, operational_snapshot
import terrain_jobs
import automatic_jobs
import http.client
import json
import os
import shutil
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote

VERSION = "0.6.0"
PORT = 8765
UPSTREAM_PORT = 8000
ORIGIN = f"http://127.0.0.1:{PORT}"
UPSTREAM = "http://127.0.0.1:8000"
MAX_UPLOAD = 512 * 1024 * 1024
ROOT = Path(__file__).resolve().parent
HOP = {"connection", "transfer-encoding", "keep-alive", "upgrade", "proxy-authorization", "proxy-authenticate", "te", "trailer"}
ADMISSION = threading.Lock()


def command(args):
    p = subprocess.run(args, capture_output=True, text=True, timeout=15,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if p.returncode:
        raise RuntimeError("Comando de diagnóstico indisponível")
    return p.stdout.strip()


def snapshot():
    node = json.loads(command(["docker", "exec", "webapp", "curl", "--max-time", "8", "-fsS", "http://node-odx-1:3000/info"]))
    disk = shutil.disk_usage(Path.home())
    memory = None
    if os.name == "nt":
        try:
            memory = json.loads(command(["powershell.exe", "-NoProfile", "-Command",
                "Get-CimInstance Win32_OperatingSystem | Select-Object TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress"]))
        except (OSError,RuntimeError,ValueError,subprocess.TimeoutExpired):
            # Optional Windows diagnostics must not disable the available motor.
            memory = None
    cpu = None
    if os.name == "nt":
        try:
            cpu = float(command(["powershell.exe", "-NoProfile", "-Command", "(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average"]))
            if not 0 <= cpu <= 100: cpu = None
        except (RuntimeError, ValueError, subprocess.TimeoutExpired):
            pass
    return {"deviceId": device_identity(), "cpuPercent": cpu, "kind": "geomap-local-status", "schemaVersion": 1, "agentVersion": VERSION,
            "observedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "hostname": socket.gethostname(), "cpuLogical": os.cpu_count(),
            "memory": memory, "diskFreeBytes": disk.free, "diskTotalBytes": disk.total,
            "node": node, "localOnly": True}


def start_automatic_worker(job,client,resume=False):
    threading.Thread(target=automatic_jobs.run,args=(job,client,ADMISSION,resume),daemon=True).start()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def setup(self):
        super().setup()
        self.connection.settimeout(180)

    def log_message(self, fmt, *args):
        # Never log URLs, cookies, credentials or private filenames.
        pass

    def reply(self, status, data, mime="application/json"):
        body = data if isinstance(data, bytes) else json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)
        self.close_connection = True

    def trusted(self):
        if self.headers.get("Host") != f"127.0.0.1:{PORT}":
            return False
        origin = self.headers.get("Origin")
        referer = self.headers.get("Referer")
        if origin and origin != ORIGIN:
            return False
        if referer and not referer.startswith(ORIGIN + "/"):
            return False
        if self.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site"):
            # A link from the hosted GeoMap may open only the public landing
            # document. Authenticated API reads and every mutation stay local.
            landing = (self.command == "GET" and self.path == "/geomap-local/"
                       and self.headers.get("Sec-Fetch-Mode") == "navigate"
                       and self.headers.get("Sec-Fetch-Dest") == "document")
            if not landing:
                return False
        if self.command not in ("GET", "HEAD") and origin != ORIGIN:
            return False
        return True

    def upstream_json(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", UPSTREAM_PORT, timeout=15)
        try:
            conn.request("GET", path, headers={"Cookie": self.headers.get("Cookie", ""), "Host": "127.0.0.1:8000"})
            res = conn.getresponse()
            data = res.read(4 * 1024 * 1024)
            if res.status != 200:
                raise PermissionError("O login do WebODM é necessário")
            return json.loads(data)
        finally:
            conn.close()

    def ensure_idle(self):
        projects = self.upstream_json("/api/projects/")
        if isinstance(projects, dict):
            if projects.get("next"): return False
            projects = projects["results"]
        for project in projects:
            tasks = self.upstream_json(f"/api/projects/{int(project['id'])}/tasks/")
            if isinstance(tasks, dict):
                if tasks.get("next"): return False
                tasks = tasks["results"]
            if any(t.get("status") in (None, 10, 20) or t.get("pending_action") for t in tasks):
                return False
        return True

    def terrain(self, path):
        self.upstream_json("/api/projects/")
        preparation = path.startswith("/geomap-local/prepare/")
        mode = path.rsplit("/",1)[-1] if preparation else None
        if (path == "/geomap-local/terrain" or (preparation and mode in terrain_jobs.PREPARATION and len(path.split("/")) == 4)) and self.command == "POST":
            if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type") != "application/octet-stream" or (mode in (None,"mdt") and self.headers.get("X-GeoMap-Vertical-Unit") != "m"):
                return self.reply(400, {"error":"Envie arquivo binário válido; para MDT confirme cotas em metros"})
            try: length=int(self.headers.get("Content-Length","0"))
            except ValueError: return self.reply(400, {"error":"Comprimento inválido"})
            if not 8 <= length <= terrain_jobs.MAX_INPUT:
                return self.reply(413, {"error":"Limite de 64 MiB por arquivo"})
            if not ADMISSION.acquire(blocking=False):
                return self.reply(409, {"error":"Outro processamento ou envio está em andamento"})
            try:
                if not self.ensure_idle() or snapshot()["node"].get("taskQueueCount") != 0:
                    return self.reply(409, {"error":"Aguarde a fila do motor ficar vazia"})
                try:
                    result=terrain_jobs.prepare_job(self.rfile,length,mode) if preparation else terrain_jobs.run_job(self.rfile,length)
                    return self.reply(201,result)
                except ValueError: return self.reply(400, {"error":"MDT inválido ou envio interrompido"})
                except (OSError, RuntimeError, subprocess.TimeoutExpired):
                    return self.reply(422, {"error":"Não foi possível gerar os derivados. Confira o MDT e o log local."})
            finally: ADMISSION.release()
        if (path.startswith("/geomap-local/terrain/") or preparation) and self.command == "GET":
            parts=path.split("/")
            if len(parts)!=5: return self.reply(404,{"error":"Produto não encontrado"})
            try: file,mime=terrain_jobs.product(parts[3],parts[4],preparation=preparation)
            except (ValueError,FileNotFoundError): return self.reply(404,{"error":"Produto não encontrado"})
            with file.open("rb") as f:
                self.send_response(200)
                self.send_header("Content-Type",mime)
                self.send_header("Content-Disposition",f'attachment; filename="{file.name}"')
                self.send_header("Content-Length",str(file.stat().st_size))
                self.send_header("Cache-Control","no-store")
                self.send_header("X-Content-Type-Options","nosniff")
                self.send_header("Connection","close")
                self.end_headers()
                shutil.copyfileobj(f,self.wfile,65536)
                self.close_connection=True
            return
        return self.reply(405,{"error":"Método não permitido"})

    def automatic(self,path):
        projects=self.upstream_json("/api/projects/")
        if isinstance(projects,dict):
            if projects.get("next"):return self.reply(409,{"error":"Lista de projetos incompleta"})
            projects=projects["results"]
        allowed={int(p["id"]) for p in projects}
        names={int(p["id"]):str(p.get("name","Levantamento GeoMap"))[:150] for p in projects}
        if path=="/geomap-local/auto" and self.command=="GET":
            return self.reply(200,automatic_jobs.list_jobs(allowed))
        parts=path.split("/")
        if len(parts)==4 and self.command=="POST" and parts[3].isdigit():
            project=int(parts[3])
            if project not in allowed:return self.reply(404,{"error":"Projeto indisponível"})
            if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type")!="application/octet-stream":
                return self.reply(400,{"error":"Envio binário obrigatório"})
            try:length=int(self.headers.get("Content-Length","0"))
            except ValueError:return self.reply(400,{"error":"Comprimento inválido"})
            if not 8<=length<=automatic_jobs.MAX_BYTES+65540:return self.reply(413,{"error":"Limite de 500 MiB"})
            if not ADMISSION.acquire(blocking=False):return self.reply(409,{"error":"Outro levantamento está em andamento"})
            started=False
            try:
                if automatic_jobs.has_unresolved(allowed):
                    return self.reply(409,{"error":"Retome o levantamento anterior antes de enviar novas fotos"})
                if not self.ensure_idle() or snapshot()["node"].get("taskQueueCount")!=0:return self.reply(409,{"error":"Aguarde o motor ficar disponível"})
                try:job=automatic_jobs.receive(self.rfile,length,project,names[project])
                except ValueError:return self.reply(400,{"error":"Envio inválido, duplicado ou incompleto"})
                client=automatic_jobs.WebODM(UPSTREAM_PORT,self.headers.get("Cookie",""),self.headers.get("X-CSRFToken",""))
                start_automatic_worker(job,client)
                started=True
                return self.reply(202,automatic_jobs.get(job))
            finally:
                if not started:ADMISSION.release()
        if len(parts)==5 and parts[4]=="resume" and self.command=="POST":
            if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Length","0")!="0":
                return self.reply(400,{"error":"Retomada não recebe arquivos"})
            try:data=automatic_jobs.get(parts[3])
            except (ValueError,FileNotFoundError):return self.reply(404,{"error":"Levantamento indisponível"})
            if data.get("project") not in allowed:return self.reply(404,{"error":"Levantamento indisponível"})
            if data.get("state") not in ("interrupted","failed") or not data.get("recoverable"):
                return self.reply(409,{"error":"Não há tarefa recuperável"})
            if not ADMISSION.acquire(blocking=False):return self.reply(409,{"error":"Outro levantamento em andamento"})
            started=False
            try:
                # Reattach only, never submit another task. Existing engine task may be active.
                client=automatic_jobs.WebODM(UPSTREAM_PORT,self.headers.get("Cookie",""),self.headers.get("X-CSRFToken",""))
                start_automatic_worker(parts[3],client,True)
                started=True
                return self.reply(202,{"job":parts[3],"state":"recovering"})
            finally:
                if not started:ADMISSION.release()
        if len(parts)>=4 and self.command=="GET":
            try:data=automatic_jobs.get(parts[3])
            except (ValueError,FileNotFoundError):return self.reply(404,{"error":"Resultado não encontrado"})
            if data.get("project") not in allowed:return self.reply(404,{"error":"Resultado não encontrado"})
            if len(parts)==4:return self.reply(200,data)
            if len(parts)>=6 and parts[4]=="download":
                try:f=automatic_jobs.product(parts[3],unquote("/".join(parts[5:])))
                except (ValueError,FileNotFoundError):return self.reply(404,{"error":"Produto não encontrado"})
                with f.open("rb") as file:
                    self.send_response(200);self.send_header("Content-Type","application/octet-stream")
                    self.send_header("Content-Disposition",f'attachment; filename="{f.name.encode("ascii","replace").decode("ascii")}"')
                    self.send_header("Content-Length",str(f.stat().st_size));self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.send_header("Connection","close");self.end_headers()
                    shutil.copyfileobj(file,self.wfile,65536);self.close_connection=True
                return
        return self.reply(405,{"error":"Operação não permitida"})

    def dispatch(self):
        if not self.trusted():
            return self.reply(403, {"error": "Origem local não autorizada"})
        parsed = urlsplit(self.path)
        if parsed.scheme or parsed.netloc or not self.path.startswith("/") or self.path.startswith("//"):
            return self.reply(400, {"error": "Caminho inválido"})
        path = parsed.path
        try:
            if path=="/geomap-local/auto" or path.startswith("/geomap-local/auto/"):
                return self.automatic(path)
            if path == "/geomap-local/terrain" or path.startswith("/geomap-local/terrain/") or path.startswith("/geomap-local/prepare/"):
                return self.terrain(path)
            if path.startswith("/geomap-local"):
                if self.command != "GET":
                    return self.reply(405, {"error": "Método não permitido"})
                assets = {"/geomap-local/": ("index.html", "text/html; charset=utf-8"),
                          "/geomap-local/app.js": ("app.js", "application/javascript"),
                          "/geomap-local/style.css": ("style.css", "text/css")}
                if path in assets:
                    name, mime = assets[path]
                    return self.reply(200, (ROOT / name).read_bytes(), mime)
                if path in ("/geomap-local/status", "/geomap-local/operational"):
                    self.upstream_json("/api/projects/")
                    value = snapshot()
                    return self.reply(200, operational_snapshot(value) if path.endswith("/operational") else value)
                return self.reply(404, {"error": "Recurso não encontrado"})
            return self.proxy()
        except PermissionError as exc:
            return self.reply(401, {"error": str(exc)})
        except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired, http.client.HTTPException):
            return self.reply(502, {"error": "WebODM ou Docker indisponível. Confira o ambiente local."})

    def proxy(self):
        if self.command not in ("GET", "HEAD", "POST"):
            return self.reply(405, {"error": "Método não permitido pelo conector"})
        if self.headers.get("Transfer-Encoding"):
            return self.reply(400, {"error": "Envio deve informar Content-Length"})
        length = int(self.headers.get("Content-Length", "0"))
        if length < 0 or length > MAX_UPLOAD:
            return self.reply(413, {"error": "Limite preventivo: 512 MiB por envio"})
        if self.command == "POST" and not (urlsplit(self.path).path.startswith("/api/projects/") or urlsplit(self.path).path in ("/login/", "/logout/")):
            return self.reply(403, {"error": "Operação não habilitada no conector"})
        # Admission stays locked until WebODM has accepted the upload.
        is_task = self.command == "POST" and urlsplit(self.path).path.endswith("/tasks/")
        if is_task and not ADMISSION.acquire(blocking=False):
            return self.reply(409, {"error": "Outro envio já está em andamento"})
        conn = None
        try:
            if is_task:
                projects = self.upstream_json("/api/projects/")
                if isinstance(projects, dict):
                    if projects.get("next"):
                        return self.reply(409, {"error": "Consulte a fila completa no WebODM antes de enviar"})
                    projects = projects["results"]
                for project in projects:
                    tasks = self.upstream_json(f"/api/projects/{int(project['id'])}/tasks/")
                    if isinstance(tasks, dict):
                        if tasks.get("next"):
                            return self.reply(409, {"error": "Consulte a fila completa no WebODM antes de enviar"})
                        tasks = tasks["results"]
                    if any(t.get("status") in (None, 10, 20) or t.get("pending_action") for t in tasks):
                        return self.reply(409, {"error": "Aguarde a tarefa existente terminar no WebODM"})
                if shutil.disk_usage(Path.home()).free < 8 * 1024**3:
                    return self.reply(507, {"error": "Reserve pelo menos 8 GiB livres antes do envio"})
            conn = http.client.HTTPConnection("127.0.0.1", UPSTREAM_PORT, timeout=180)
            headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP | {"host", "origin", "referer", "accept-encoding"}}
            headers["Host"] = "127.0.0.1:8000"
            headers["Accept-Encoding"] = "identity"
            if self.headers.get("Origin"):
                headers["Origin"] = UPSTREAM
            if self.headers.get("Referer"):
                headers["Referer"] = UPSTREAM + urlsplit(self.headers["Referer"]).path
            conn.putrequest(self.command, self.path, skip_host=True, skip_accept_encoding=True)
            for k, v in headers.items():
                conn.putheader(k, v)
            conn.endheaders()
            remaining = length
            while remaining:
                data = self.rfile.read(min(65536, remaining))
                if not data:
                    raise OSError("Envio interrompido")
                conn.send(data)
                remaining -= len(data)
            res = conn.getresponse()
            self.send_response(res.status)
            for k, v in res.getheaders():
                if k.lower() in HOP | {"content-length"}:
                    continue
                if k.lower() == "location":
                    if v.startswith(UPSTREAM + "/"):
                        v = ORIGIN + v[len(UPSTREAM):]
                    elif urlsplit(v).netloc or urlsplit(v).scheme:
                        continue
                self.send_header(k, v)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            while True:
                data = res.read(65536)
                if not data:
                    break
                self.wfile.write(data)
            self.close_connection = True
        finally:
            if conn:
                conn.close()
            if is_task:
                ADMISSION.release()

    do_GET = dispatch
    do_HEAD = dispatch
    do_POST = dispatch
    do_OPTIONS = dispatch
    do_DELETE = dispatch
    do_PATCH = dispatch


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    automatic_jobs.interrupt_previous()
    if os.environ.get("GEOMAP_REMOTE_ENABLE")=="yes" and os.environ.get("GEOMAP_REMOTE_PROCESS_ENABLE")=="yes":
        import remote_processing
        threading.Thread(target=remote_processing.loop,args=(ADMISSION,lambda:snapshot()["node"].get("taskQueueCount")==0),daemon=True).start()
    print(f"MBA GeoMap Local {VERSION}: {ORIGIN}/geomap-local/", flush=True)
    server.serve_forever()
