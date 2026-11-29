"""Local-only terrain jobs. No caller-supplied filesystem paths or commands."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import uuid

MAX_INPUT = 64 * 1024**2
MAX_OUTPUT = 250 * 1024**2
FILES = {
    "Curvas-de-nivel.geojson": "application/geo+json",
    "Curvas-de-nivel.gpkg": "application/octet-stream",
    "Declividade-graus.tif": "image/tiff",
    "Declividade-percentual.tif": "image/tiff",
    "Mapa-elevacao.tif": "image/tiff",
    "Mapa-declividade.tif": "image/tiff",
    "Mapa-elevacao.txt": "text/plain",
    "Mapa-declividade.txt": "text/plain",
    "validacao.json": "application/json",
}
def root():
    return Path.home() / "Documents" / "MBA-GeoMap-Local" / "Resultados" / "Terreno-GeoMap"

def job_dir(job):
    if not re.fullmatch(r"[a-f0-9]{32}", job):
        raise ValueError("Identificador inválido")
    path = root() / job
    if path.is_symlink() or path.resolve().parent != root().resolve():
        raise ValueError("Diretório inválido")
    return path

def run_job(stream, length):
    if not 8 <= length <= MAX_INPUT:
        raise ValueError("MDT deve ter entre 8 bytes e 64 MiB")
    if shutil.disk_usage(Path.home()).free < 8 * 1024**3:
        raise RuntimeError("Espaço insuficiente")
    exe = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "QGIS 3.44.15" / "bin" / "python-qgis-ltr.bat"
    script = Path(__file__).resolve().parent / "gerar_terreno.py"
    if os.name != "nt" or not exe.is_file() or not script.is_file():
        raise RuntimeError("Motor local QGIS/GDAL indisponível")
    header = stream.read(8)
    if len(header) != 8 or header[:4] not in (b"II*\x00",b"MM\x00*",b"II+\x00",b"MM\x00+"):
        raise ValueError("Assinatura TIFF inválida")
    job = uuid.uuid4().hex
    folder = job_dir(job)
    folder.mkdir(parents=True, exist_ok=False)
    source = folder / "entrada.tif"
    output = folder / "produtos"
    try:
        with source.open("xb") as f:
            f.write(header)
            remaining=length-8
            while remaining:
                block=stream.read(min(65536,remaining))
                if not block:
                    raise ValueError("Envio interrompido")
                f.write(block)
                remaining-=len(block)
        env = dict(os.environ, GDAL_PAM_ENABLED="NO", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_CACHEMAX="128")
        with (folder/"execucao.log").open("wb") as log:
            result=subprocess.run([str(exe),str(script),"--mdt",str(source),"--confirm-meters","--output-dir",str(output)],
                stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,env=env,timeout=120,
                creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        if result.returncode:
            raise RuntimeError("Processamento de terreno não concluído")
        manifest=output/"validacao.json"
        if not manifest.is_file() or manifest.stat().st_size>65536:
            raise RuntimeError("Manifesto ausente")
        summary=json.loads(manifest.read_text(encoding="utf-8"))
        products=[]
        total=0
        for name in FILES:
            f=output/name
            if not f.is_file() or f.is_symlink() or not 0 < f.stat().st_size <= MAX_OUTPUT:
                raise RuntimeError("Produto ausente ou acima do limite")
            total+=f.stat().st_size
            products.append({"name":name,"bytes":f.stat().st_size})
        if total>MAX_OUTPUT:
            raise RuntimeError("Conjunto de produtos acima do limite")
        response={"job":job,"state":"completed","products":products,"summary":summary}
        (folder/"complete.json").write_text(json.dumps(response,ensure_ascii=False),encoding="utf-8")
        return response
    finally:
        # Only the transient copy created by this request is removed.
        source.unlink(missing_ok=True)

def product(job,name):
    if name not in FILES:
        raise ValueError("Produto não permitido")
    folder=job_dir(job)
    if not (folder/"complete.json").is_file():
        raise FileNotFoundError()
    file=folder/"produtos"/name
    if file.is_symlink() or not file.is_file() or not 0 < file.stat().st_size <= MAX_OUTPUT:
        raise FileNotFoundError()
    if file.resolve().parent != (folder/"produtos").resolve():
        raise FileNotFoundError()
    return file,FILES[name]
