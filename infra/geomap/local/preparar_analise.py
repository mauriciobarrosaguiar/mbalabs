"""Prepare local files for the browser analysis workspace; never uploads."""
import argparse, json, math, os, struct, subprocess, datetime
from pathlib import Path
from osgeo import gdal
import numpy as np
gdal.UseExceptions()
def grid(src,out):
    ds=gdal.OpenEx(str(src),gdal.OF_RASTER,allowed_drivers=["GTiff"])
    if ds is None or ds.RasterCount!=1: raise ValueError("Use MDT GeoTIFF de uma banda")
    if ds.RasterXSize*ds.RasterYSize>40000000: raise ValueError("MDT acima de 40 milhoes de pixels")
    srs=ds.GetSpatialRef(); gt=ds.GetGeoTransform()
    if not srs or not srs.IsProjected() or abs(srs.GetLinearUnits()-1)>1e-9 or abs(gt[2])+abs(gt[4])>1e-9 or gt[1]<=0 or gt[5]>=0: raise ValueError("Requer grade norte acima, SRC metrico projetado")
    b=ds.GetRasterBand(1)
    if b.GetUnitType().strip().lower() not in ("","m","meter","metre","meters","metres"): raise ValueError("Unidade vertical diferente de metros")
    scale=max(1,math.ceil(max(ds.RasterXSize,ds.RasterYSize)/384))
    w=math.ceil(ds.RasterXSize/scale); h=math.ceil(ds.RasterYSize/scale)
    z=b.ReadAsArray(buf_xsize=w,buf_ysize=h)
    mask=b.GetMaskBand().ReadAsArray(buf_xsize=w,buf_ysize=h)
    valid=np.isfinite(z)&(mask!=0)
    nd=b.GetNoDataValue()
    if nd is not None and math.isfinite(nd):valid &= z!=nd
    if not valid.any():raise ValueError("Sem cotas validas")
    data={"kind":"geomap-elevation-grid","version":1,"width":w,"height":h,"x0":gt[0],"y0":gt[3],"dx":gt[1]*ds.RasterXSize/w,"dy":abs(gt[5])*ds.RasterYSize/h,"crs":srs.GetAuthorityCode(None) or "SRC projetado local","unit":"m","method":"nearest","values":[float(v) if ok else None for v,ok in zip(z.ravel(),valid.ravel())]}
    (out/"grade-elevacao.json").write_text(json.dumps(data,allow_nan=False,separators=(",",":")),encoding="utf-8")
    return {"width":w,"height":h,"valid":int(valid.sum()),"dx":data["dx"],"dy":data["dy"]}
def cloud(src,out):
    with src.open("rb") as f: header=f.read(375)
    if len(header)<227 or header[:4]!=b"LASF":raise ValueError("LAS/LAZ invalido")
    count=struct.unpack_from("<I",header,107)[0]
    if header[24]==1 and header[25]>=4 and len(header)>=255: count=struct.unpack_from("<Q",header,247)[0] or count
    if not 0<count<=20000000:raise ValueError("Quantidade de pontos fora do limite")
    step=max(1,math.ceil(count/80000))
    exe=Path(os.environ.get("ProgramFiles",r"C:\Program Files"))/"QGIS 3.44.15"/"bin"/"pdal.exe"
    target=out/"nuvem-amostrada.csv"
    pipe=[{"type":"readers.las","filename":str(src)},{"type":"filters.decimation","step":step},{"type":"writers.text","filename":str(target),"format":"csv","order":"X,Y,Z","keep_unspecified":False,"precision":3}]
    pipeline=out/"pipeline-local.json";pipeline.write_text(json.dumps(pipe),encoding="utf-8")
    subprocess.run([str(exe),"pipeline",str(pipeline)],check=True,timeout=90,capture_output=True)
    with target.open(encoding="utf-8-sig") as f: lines=sum(1 for _ in f)-1
    if not 0<lines<=80000:raise ValueError("Amostra fora do limite")
    return {"source_points":count,"sample_points":lines,"step":step}
def rgb(src,out):
    ds=gdal.OpenEx(str(src),gdal.OF_RASTER,allowed_drivers=["GTiff"])
    if ds is None or ds.RasterCount not in (3,4) or any(ds.GetRasterBand(i).DataType!=gdal.GDT_Byte for i in range(1,4)):raise ValueError("Ortomosaico RGB byte requerido")
    if [ds.GetRasterBand(i).GetColorInterpretation() for i in range(1,4)] != [gdal.GCI_RedBand,gdal.GCI_GreenBand,gdal.GCI_BlueBand]:raise ValueError("Bandas RGB nao identificadas")
    if ds.RasterXSize*ds.RasterYSize>40000000:raise ValueError("RGB acima de 40 milhoes de pixels")
    scale=max(1,math.ceil(max(ds.RasterXSize,ds.RasterYSize)/1800));w=math.ceil(ds.RasterXSize/scale);h=math.ceil(ds.RasterYSize/scale)
    if ds.RasterCount==4 and ds.GetRasterBand(4).GetColorInterpretation()!=gdal.GCI_AlphaBand:raise ValueError("Quarta banda nao e alfa")
    # Preserve explicit nodata/mask as alpha; output is a non-georeferenced preview.
    mem=gdal.GetDriverByName("MEM").Create("",w,h,4,gdal.GDT_Byte)
    for i in range(1,4):
        mem.GetRasterBand(i).WriteArray(ds.GetRasterBand(i).ReadAsArray(buf_xsize=w,buf_ysize=h))
        mem.GetRasterBand(i).SetColorInterpretation([gdal.GCI_RedBand,gdal.GCI_GreenBand,gdal.GCI_BlueBand][i-1])
    mask=ds.GetRasterBand(1).GetMaskBand().ReadAsArray(buf_xsize=w,buf_ysize=h)
    if ds.RasterCount==4:mask=np.minimum(mask,ds.GetRasterBand(4).ReadAsArray(buf_xsize=w,buf_ysize=h))
    mem.GetRasterBand(4).WriteArray(mask);mem.GetRasterBand(4).SetColorInterpretation(gdal.GCI_AlphaBand)
    gdal.GetDriverByName("PNG").CreateCopy(str(out/"rgb-analise.png"),mem)
    return {"width":w,"height":h}
def main():
    p=argparse.ArgumentParser();p.add_argument("--mdt");p.add_argument("--cloud");p.add_argument("--rgb");p.add_argument("--confirm-meters",action="store_true");p.add_argument("--output-dir")
    a=p.parse_args()
    if not any((a.mdt,a.cloud,a.rgb)):p.error("Informe --mdt, --cloud ou --rgb")
    if a.mdt and not a.confirm_meters:p.error("Confirme unidade vertical em metros")
    out=Path(a.output_dir) if a.output_dir else Path.home()/"Documents"/"MBA-GeoMap-Local"/"Resultados"/("Analise-GeoMap-"+datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    out.mkdir(parents=True,exist_ok=False)
    summary={}
    for key,fn in [("mdt",grid),("cloud",cloud),("rgb",rgb)]:
        value=getattr(a,key)
        if value:summary[key]=fn(Path(value).resolve(),out)
    (out/"validacao.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
    print(str(out));print(json.dumps(summary))
if __name__=="__main__":main()
