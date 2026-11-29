"""Generate georeferenced normalized ExG and VARI from an actual RGB GeoTIFF."""
import argparse, datetime, json, math
from pathlib import Path
from osgeo import gdal
import numpy as np
gdal.UseExceptions()
def run(source,out):
    ds=gdal.OpenEx(str(source),gdal.OF_RASTER,allowed_drivers=["GTiff"])
    if ds is None or ds.RasterCount not in (3,4):raise ValueError("Use um GeoTIFF RGB de 3 ou 4 bandas")
    bands=[ds.GetRasterBand(i) for i in range(1,4)]
    if [b.GetColorInterpretation() for b in bands]!=[gdal.GCI_RedBand,gdal.GCI_GreenBand,gdal.GCI_BlueBand] or any(b.DataType!=gdal.GDT_Byte for b in bands):raise ValueError("RGB byte identificado requerido")
    alpha=ds.GetRasterBand(4) if ds.RasterCount==4 else None
    if alpha and alpha.GetColorInterpretation()!=gdal.GCI_AlphaBand:raise ValueError("Quarta banda deve ser alfa")
    srs=ds.GetSpatialRef();gt=ds.GetGeoTransform(can_return_null=True)
    w,h=ds.RasterXSize,ds.RasterYSize
    if not srs or not gt or w*h>40000000 or abs(gt[1]*gt[5]-gt[2]*gt[4])<1e-15:raise ValueError("GeoTIFF com SRC/grade válidos de até 40 milhões de pixels")
    out.mkdir(parents=True,exist_ok=False)
    driver=gdal.GetDriverByName("GTiff")
    results={}
    for kind in ("ExG","VARI"):
        path=out/(kind+"-numerico.tif")
        target=driver.Create(str(path),w,h,1,gdal.GDT_Float32,options=["COMPRESS=DEFLATE","PREDICTOR=3","TILED=YES"])
        target.SetGeoTransform(gt);target.SetSpatialRef(srs)
        band=target.GetRasterBand(1);band.SetNoDataValue(-9999);band.SetDescription(kind+" RGB")
        count=0;sum_v=0.;minimum=math.inf;maximum=-math.inf
        for y in range(0,h,128):
            rows=min(128,h-y)
            r,g,b=[a.ReadAsArray(0,y,w,rows).astype(np.float32) for a in bands]
            valid=np.ones((rows,w),dtype=bool)
            for a in bands:valid &= a.GetMaskBand().ReadAsArray(0,y,w,rows)!=0
            if alpha:valid &= alpha.ReadAsArray(0,y,w,rows)>0
            den=r+g+b if kind=="ExG" else g+r-b
            numerator=2*g-r-b if kind=="ExG" else g-r
            valid &= np.abs(den)>=1
            values=np.full((rows,w),-9999,dtype=np.float32)
            np.divide(numerator,den,out=values,where=valid)
            if valid.any():
                v=values[valid];count+=int(v.size);sum_v+=float(v.sum(dtype=np.float64));minimum=min(minimum,float(v.min()));maximum=max(maximum,float(v.max()))
            band.WriteArray(values,0,y)
        band.FlushCache();band=None;target.FlushCache();target=None
        if not count:raise ValueError("Nenhum pixel válido em "+kind)
        # fixed, explicitly clipped display palette; numerical raster preserves all values.
        palette=out/(kind+"-legenda.txt")
        palette.write_text("-1000 165 40 45 255\n-1 165 40 45 255\n0 235 215 95 255\n1 30 145 65 255\n1000 30 145 65 255\nnv 0 0 0 0\n",encoding="ascii")
        color=gdal.DEMProcessing(str(out/(kind+"-mapa.tif")),str(path),"color-relief",colorFilename=str(palette),addAlpha=True,format="GTiff",creationOptions=["COMPRESS=DEFLATE","TILED=YES"])
        if color is None or color.RasterCount!=4:raise RuntimeError("Mapa colorido não gerado")
        color.FlushCache();color=None
        for name in (kind+"-numerico.tif",kind+"-mapa.tif"):
            check=gdal.Open(str(out/name))
            if check.GetGeoTransform()!=gt or not check.GetSpatialRef().IsSame(srs) or check.RasterXSize!=w or check.RasterYSize!=h:raise RuntimeError("Georreferenciamento divergente")
            check=None
        results[kind]={"valid":count,"excluded":w*h-count,"mean":sum_v/count,"min":minimum,"max":maximum}
    info={"width":w,"height":h,"crs":srs.GetAuthorityCode(None),"indices":results,"display":"paleta saturada fora de -1 a +1; valores numéricos preservados","limitations":"Índices de bandas visíveis; não NDVI, biomassa, diagnóstico de saúde ou área de cobertura vegetal. Sem calibração radiométrica."}
    (out/"validacao.json").write_text(json.dumps(info,ensure_ascii=False,indent=2),encoding="utf-8")
    return info
def main():
    p=argparse.ArgumentParser();p.add_argument("--rgb",required=True);a=p.parse_args()
    out=Path.home()/"Documents"/"MBA-GeoMap-Local"/"Resultados"/("Indices-RGB-"+datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    result=run(Path(a.rgb).resolve(),out)
    print(str(out));print(json.dumps(result,ensure_ascii=True))
if __name__=="__main__":main()
