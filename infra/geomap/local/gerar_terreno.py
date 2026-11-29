from pathlib import Path
import json, math, datetime, argparse
from osgeo import gdal, ogr, osr
import numpy as np
gdal.UseExceptions()
ogr.UseExceptions()
root=Path.home()/"Documents"/"MBA-GeoMap-Local"/"Resultados"
parser=argparse.ArgumentParser(description="Derivados locais de MDT (metros)")
parser.add_argument("--mdt")
parser.add_argument("--confirm-meters",action="store_true")
parser.add_argument("--output-dir")
args=parser.parse_args()
src=Path(args.mdt or input("Caminho completo do MDT GeoTIFF: ").strip().strip('"')).expanduser().resolve()
if not src.is_file() or src.suffix.lower() not in (".tif",".tiff"): raise RuntimeError("Selecione um MDT GeoTIFF existente.")
if not args.confirm_meters and input("Confirma que as cotas verticais do MDT estao em metros? Digite METROS: ").strip()!="METROS": raise RuntimeError("Unidade vertical nao confirmada.")
root.mkdir(parents=True,exist_ok=True)
ds=gdal.OpenEx(str(src),gdal.OF_RASTER,allowed_drivers=["GTiff"])
if ds is None: raise RuntimeError("GeoTIFF invalido")
srs=ds.GetSpatialRef()
if not srs or not srs.IsProjected() or abs(srs.GetLinearUnits()-1)>1e-9:
    raise RuntimeError("MDT requer SRC projetado em metros")
gt=ds.GetGeoTransform()
if abs(gt[2])+abs(gt[4])>1e-9: raise RuntimeError("Grade rotacionada nao suportada")
if ds.RasterXSize*ds.RasterYSize>12000000: raise RuntimeError("Raster acima do limite preventivo")
if ds.RasterCount!=1: raise RuntimeError("MDT deve possuir uma unica banda numerica; nao selecione ortomosaico RGB.")
band=ds.GetRasterBand(1)
if band.GetUnitType().lower().strip() not in ("","m","meter","metre","meters","metres"): raise RuntimeError("Unidade vertical declarada diferente de metros.")
z=band.ReadAsArray()
valid=np.isfinite(z)&(band.GetMaskBand().ReadAsArray()!=0)
nd=band.GetNoDataValue()
if nd is not None and math.isfinite(nd): valid &= z!=nd
if not np.all(valid) and (nd is None or not math.isfinite(nd) or np.any((~valid)&(z!=nd))): raise RuntimeError("MDT com mascara ou nodata nao numerico: normalize no QGIS antes de gerar curvas.")
if not valid.any(): raise RuntimeError("MDT sem valores validos")
lo,hi=float(z[valid].min()),float(z[valid].max())
if hi<=lo: raise RuntimeError("Sem variacao de elevacao")
out=Path(args.output_dir) if args.output_dir else root/("Derivados-MDT-"+datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
out.mkdir(parents=True,exist_ok=False)
# Numeric output is retained; RGB products are for visualization only.
opts=["COMPRESS=DEFLATE","TILED=YES"]
slope=gdal.DEMProcessing(str(out/"Declividade-graus.tif"),ds,"slope",format="GTiff",scale=1,computeEdges=False,creationOptions=opts)
if slope is None: raise RuntimeError("Falha declividade")
sb=slope.GetRasterBand(1)
sv=sb.ReadAsArray()
sm=(sb.GetMaskBand().ReadAsArray()!=0)&np.isfinite(sv)
if not sm.any() or float(sv[sm].min())<0 or float(sv[sm].max())>90: raise RuntimeError("Declividade invalida")
smin,smax=float(sv[sm].min()),float(sv[sm].max())
pct=gdal.GetDriverByName("GTiff").Create(str(out/"Declividade-percentual.tif"),ds.RasterXSize,ds.RasterYSize,1,gdal.GDT_Float32,options=opts)
pct.SetGeoTransform(gt);pct.SetProjection(ds.GetProjection())
pb=pct.GetRasterBand(1);pb.SetNoDataValue(-9999);pb.SetUnitType("percent")
p=np.full(sv.shape,-9999,dtype=np.float32)
p[sm]=np.tan(np.deg2rad(sv[sm].astype(np.float64)))*100
pb.WriteArray(p);pct.FlushCache();pb=None;pct=None
def colorize(source,name,points):
    palette=out/(name+".txt")
    palette.write_text("\n".join(f"{v} {r} {g} {b} 255" for v,r,g,b in points)+"\nnv 0 0 0 0\n",encoding="ascii")
    image=gdal.DEMProcessing(str(out/(name+".tif")),source,"color-relief",colorFilename=str(palette),addAlpha=True,format="GTiff",creationOptions=opts)
    if image is None or image.RasterCount!=4: raise RuntimeError("Mapa RGB invalido")
    image.FlushCache();image=None
colorize(ds,"Mapa-elevacao",[(lo,34,94,168),(lo+(hi-lo)*.25,77,166,168),(lo+(hi-lo)*.5,123,184,91),(lo+(hi-lo)*.75,238,192,97),(hi,152,73,46)])
colorize(slope,"Mapa-declividade",[(0,42,126,74),(5,145,188,82),(15,240,213,99),(30,221,117,47),(60,151,49,40),(90,80,25,48)])
# Avoid excessively dense contour output. Interval in meters, vertical unit assumed from ODM.
interval=max(1.0,math.ceil((hi-lo)/80))
drv=ogr.GetDriverByName("GPKG")
gp=drv.CreateDataSource(str(out/"Curvas-de-nivel.gpkg"))
layer=gp.CreateLayer("curvas",srs,ogr.wkbLineString)
layer.CreateField(ogr.FieldDefn("id",ogr.OFTInteger))
layer.CreateField(ogr.FieldDefn("elev_m",ogr.OFTReal))
res=gdal.ContourGenerate(band,interval,0,[],int(nd is not None and math.isfinite(nd)),float(nd) if nd is not None and math.isfinite(nd) else 0,layer,0,1)
if res!=0: raise RuntimeError("Falha curvas")
count=layer.GetFeatureCount()
if count<=0: raise RuntimeError("Nenhuma curva produzida; rever intervalo")
gp=None
gdal.VectorTranslate(str(out/"Curvas-de-nivel.geojson"),str(out/"Curvas-de-nivel.gpkg"),format="GeoJSON",dstSRS="EPSG:4326",layerCreationOptions=["RFC7946=YES"])
slope=None
files={f.name:f.stat().st_size for f in out.iterdir() if f.is_file()}
for name in ["Declividade-graus.tif","Declividade-percentual.tif","Mapa-elevacao.tif","Mapa-declividade.tif"]:
    check=gdal.Open(str(out/name))
    if check is None or check.GetGeoTransform()!=gt or not check.GetSpatialRef().IsSame(srs): raise RuntimeError("Grade ou SRC divergente")
    check=None
summary={"source":"MDT.tif existente","gdal":gdal.VersionInfo("RELEASE_NAME"),"width":ds.RasterXSize,"height":ds.RasterYSize,"crs":srs.GetAuthorityCode(None),"pixel_m":[abs(gt[1]),abs(gt[5])],"vertical_unit_reported":band.GetUnitType() or "nao informada; metros assumidos (ODM)","elevation_min_assuming_m":lo,"elevation_max_assuming_m":hi,"slope_deg_min":smin,"slope_deg_max":smax,"contour_interval_assuming_m":interval,"contour_features":count,"files":files,"limitations":"Sem checagem de campo, datum vertical ou classificacao de solo validada; produtos estimativos. Paletas em TXT. Slope graus e percentual; pixels sem vizinhanca valida ficam nodata."}
(out/"validacao.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
print(str(out))
print(json.dumps(summary))
