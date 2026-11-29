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
PREPARATION = {
    "mdt": ("--mdt", "entrada.tif", "grade-elevacao.json", "application/json"),
    "cloud": ("--cloud", "entrada.laz", "nuvem-amostrada.csv", "text/csv"),
    "rgb": ("--rgb", "entrada.tif", "rgb-analise.png", "image/png"),
}
PREPARATION_FILES = {v[2]: v[3] for v in PREPARATION.values()}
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
    return run_local_job(stream, length, None)

def prepare_job(stream, length, mode):
    if mode not in PREPARATION:
        raise ValueError("Tipo de preparação inválido")
    return run_local_job(stream, length, mode)

def run_local_job(stream, length, mode):
    if not 8 <= length <= MAX_INPUT:
        raise ValueError("MDT deve ter entre 8 bytes e 64 MiB")
    if shutil.disk_usage(Path.home()).free < 8 * 1024**3:
        raise RuntimeError("Espaço insuficiente")
    exe = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "QGIS 3.44.15" / "bin" / "python-qgis-ltr.bat"
    script = Path(__file__).resolve().parent / ("preparar_analise.py" if mode else "gerar_terreno.py")
    if os.name != "nt" or not exe.is_file() or not script.is_file():
        raise RuntimeError("Motor local QGIS/GDAL indisponível")
    header = stream.read(8)
    signatures = (b"LASF",) if mode == "cloud" else (b"II*\x00",b"MM\x00*",b"II+\x00",b"MM\x00+")
    if len(header) != 8 or header[:4] not in signatures:
        raise ValueError("Assinatura do arquivo inválida")
    job = uuid.uuid4().hex
    folder = job_dir(job)
    folder.mkdir(parents=True, exist_ok=False)
    source = folder / (PREPARATION[mode][1] if mode else "entrada.tif")
    expected = {PREPARATION[mode][2]: PREPARATION[mode][3], "validacao.json":"application/json"} if mode else FILES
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
            args=[str(exe),str(script),PREPARATION[mode][0] if mode else "--mdt",str(source),"--output-dir",str(output)]
            if mode in (None,"mdt"): args.append("--confirm-meters")
            result=subprocess.run(args,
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
        for name in expected:
            f=output/name
            if not f.is_file() or f.is_symlink() or not 0 < f.stat().st_size <= MAX_OUTPUT:
                raise RuntimeError("Produto ausente ou acima do limite")
            total+=f.stat().st_size
            products.append({"name":name,"bytes":f.stat().st_size})
        if total>MAX_OUTPUT:
            raise RuntimeError("Conjunto de produtos acima do limite")
        response={"job":job,"state":"completed","mode":mode or "terrain","products":products,"summary":summary}
        (folder/"complete.json").write_text(json.dumps(response,ensure_ascii=False),encoding="utf-8")
        return response
    finally:
        # Only the transient copy created by this request is removed.
        source.unlink(missing_ok=True)

def product(job,name,preparation=False):
    allowed = {**PREPARATION_FILES,"validacao.json":"application/json"} if preparation else FILES
    if name not in allowed:
        raise ValueError("Produto não permitido")
    folder=job_dir(job)
    manifest=folder/"complete.json"
    if not manifest.is_file() or manifest.is_symlink() or manifest.stat().st_size>131072:
        raise FileNotFoundError()
    record=json.loads(manifest.read_text(encoding="utf-8"))
    if preparation != (record.get("mode","terrain") in PREPARATION) or name not in [p["name"] for p in record.get("products",[])]:
        raise FileNotFoundError()
    file=folder/"produtos"/name
    if file.is_symlink() or not file.is_file() or not 0 < file.stat().st_size <= MAX_OUTPUT:
        raise FileNotFoundError()
    if file.resolve().parent != (folder/"produtos").resolve():
        raise FileNotFoundError()
    return file,allowed[name]
