"""Local terrain mesh input: align true RGB ortho pixels to the sampled MDT."""
import argparse, datetime, json, math
from pathlib import Path
from osgeo import gdal
import numpy as np
gdal.UseExceptions()
def run(mdt,rgb,out):
    dem=gdal.OpenEx(str(mdt),gdal.OF_RASTER,allowed_drivers=["GTiff"])
    ortho=gdal.OpenEx(str(rgb),gdal.OF_RASTER,allowed_drivers=["GTiff"])
    if not dem or dem.RasterCount!=1 or not ortho or ortho.RasterCount not in (3,4):raise ValueError("MDT de uma banda e ortomosaico RGB requeridos")
    srs=dem.GetSpatialRef();gt=dem.GetGeoTransform(can_return_null=True)
    if not srs or not srs.IsProjected() or abs(srs.GetLinearUnits()-1)>1e-9 or not gt or gt[1]<=0 or gt[5]>=0 or abs(gt[2])+abs(gt[4])>1e-9:raise ValueError("MDT deve ter SRC metrico projetado e grade norte acima")
    band=dem.GetRasterBand(1)
    if band.GetUnitType().lower().strip() not in ("","m","meter","metre","meters","metres"):raise ValueError("Cotas nao estao em metros")
    if not ortho.GetSpatialRef() or ortho.GetGeoTransform(can_return_null=True) is None:raise ValueError("Ortomosaico sem georreferenciamento")
    if dem.RasterXSize*dem.RasterYSize>40000000 or ortho.RasterXSize*ortho.RasterYSize>40000000:raise ValueError("Limite 40 milhoes de pixels por raster")
    if [ortho.GetRasterBand(i).GetColorInterpretation() for i in range(1,4)]!=[gdal.GCI_RedBand,gdal.GCI_GreenBand,gdal.GCI_BlueBand] or any(ortho.GetRasterBand(i).DataType!=gdal.GDT_Byte for i in range(1,4)):raise ValueError("RGB byte identificado requerido")
    if ortho.RasterCount==4 and ortho.GetRasterBand(4).GetColorInterpretation()!=gdal.GCI_AlphaBand:raise ValueError("Quarta banda deve ser alfa")
    factor=max(1,math.ceil(max(dem.RasterXSize,dem.RasterYSize)/192));w=math.ceil(dem.RasterXSize/factor);h=math.ceil(dem.RasterYSize/factor)
    if min(w,h)<2:raise ValueError("Grade pequena demais")
    dx=gt[1]*dem.RasterXSize/w;dy=-gt[5]*dem.RasterYSize/h
    z=band.ReadAsArray(buf_xsize=w,buf_ysize=h);valid=np.isfinite(z)&(band.GetMaskBand().ReadAsArray(buf_xsize=w,buf_ysize=h)!=0)
    nd=band.GetNoDataValue()
    if nd is not None and math.isfinite(nd):valid &= z!=nd
    if not valid.any():raise ValueError("Sem cotas validas")
    aligned=gdal.Warp("",ortho,format="MEM",dstSRS=srs.ExportToWkt(),outputBounds=(gt[0],gt[3]-dy*h,gt[0]+dx*w,gt[3]),width=w,height=h,resampleAlg="near",dstAlpha=True,multithread=False,warpMemoryLimit=64)
    if not aligned or aligned.RasterCount!=4:raise ValueError("Falha alinhamento RGB")
    rgb=aligned.ReadAsArray().transpose(1,2,0)
    colored=valid&(rgb[:,:,3]>0)
    if not colored.any():raise ValueError("Sem sobreposicao entre MDT e RGB")
    data={"kind":"geomap-textured-terrain","version":1,"grid":{"kind":"geomap-elevation-grid","version":1,"width":w,"height":h,"x0":gt[0],"y0":gt[3],"dx":dx,"dy":dy,"crs":srs.GetAuthorityCode(None) or "SRC projetado local","unit":"m","method":"nearest","values":[float(v) if ok else None for v,ok in zip(z.ravel(),valid.ravel())]},"rgba":rgb.astype(np.uint8).ravel().tolist()}
    out.mkdir(parents=True,exist_ok=False)
    (out/"terreno-texturizado.json").write_text(json.dumps(data,allow_nan=False,separators=(",",":")),encoding="utf-8")
    summary={"width":w,"height":h,"valid":int(valid.sum()),"colored":int(colored.sum()),"dx":dx,"dy":dy,"limitations":"Malha amostrada do MDT com textura ortofoto alinhada; nao reconstrucao fotogrametrica densa; metros verticais confirmados pelo operador."}
    (out/"validacao.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
    return summary
def main():
    p=argparse.ArgumentParser();p.add_argument("--mdt",required=True);p.add_argument("--rgb",required=True);p.add_argument("--confirm-meters",action="store_true");a=p.parse_args()
    if not a.confirm_meters:p.error("Confirme cotas verticais em metros")
    out=Path.home()/"Documents"/"MBA-GeoMap-Local"/"Resultados"/("Malha-GeoMap-"+datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    print(str(out));print(json.dumps(run(Path(a.mdt),Path(a.rgb),out)))
if __name__=="__main__":main()
