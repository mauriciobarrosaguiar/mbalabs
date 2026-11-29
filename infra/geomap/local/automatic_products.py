"""Automatic local deliverables and Portuguese descriptive reports."""
import argparse, datetime, hashlib, json, math, os, subprocess, zipfile
from pathlib import Path
from xml.sax.saxutils import escape
from osgeo import gdal
import numpy as np
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, KeepTogether
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.pagesizes import A4
from PIL import Image as PILImage
import indices_rgb, preparar_malha, preparar_analise
gdal.UseExceptions()
ROOT=Path(__file__).resolve().parent
def preflight(folder):
    files=sorted(folder.glob("*.jpg")); count=0
    for f in files:
        with PILImage.open(f) as image:
            if image.format not in ("JPEG","MPO") or image.width*image.height>40000000:raise ValueError("JPEG/MPO invalido ou acima de 40 MP")
            # DJI JPEG files may contain MPF/MPO metadata. The primary frame is the survey image.
            if image.format=="MPO":image.seek(0)
            gps=image.getexif().get_ifd(34853)
            if not all(k in gps for k in (1,2,3,4)):raise ValueError("Foto sem GPS EXIF")
            for ref,coord,limit in [(gps[1],gps[2],90),(gps[3],gps[4],180)]:
                if len(coord)!=3 or not all(math.isfinite(float(v)) and float(v)>=0 for v in coord) or float(coord[0])+float(coord[1])/60+float(coord[2])/3600>limit:raise ValueError("GPS EXIF invalido")
            if str(gps[1]) not in ("N","S") or str(gps[3]) not in ("E","W"):raise ValueError("Hemisferio GPS invalido")
            image.verify()
            count+=1
    if count<5:raise ValueError("Minimo de cinco JPEGs originais")
    print(json.dumps({"photos":count,"gps":count,"notice":"EXIF/GPS verificado; sobreposicao, foco e acuracia nao certificados"}))
def info(file):
    ds=gdal.OpenEx(str(file),gdal.OF_RASTER,allowed_drivers=["GTiff"])
    if ds is None:raise ValueError("GeoTIFF invalido")
    srs=ds.GetSpatialRef();gt=ds.GetGeoTransform(can_return_null=True)
    if not srs or not gt:raise ValueError("Georreferenciamento ausente")
    w,h=ds.RasterXSize,ds.RasterYSize
    if w*h>40000000:raise ValueError("Limite de 40 milhoes de pixels")
    band=ds.GetRasterBand(1);valid=0;lo=math.inf;hi=-math.inf
    for y in range(0,h,128):
        rows=min(128,h-y);v=band.ReadAsArray(0,y,w,rows);mask=(band.GetMaskBand().ReadAsArray(0,y,w,rows)!=0)&np.isfinite(v)
        if ds.RasterCount==4 and ds.GetRasterBand(4).GetColorInterpretation()==gdal.GCI_AlphaBand:mask &= ds.GetRasterBand(4).ReadAsArray(0,y,w,rows)>0
        if mask.any():
            valid+=int(mask.sum());lo=min(lo,float(v[mask].min()));hi=max(hi,float(v[mask].max()))
    if not valid:raise ValueError("Sem pixels validos")
    metric=srs.IsProjected() and abs(srs.GetLinearUnits()-1)<1e-9
    return {"width":w,"height":h,"crs":srs.GetAuthorityCode(None) or "SRC nao identificado","pixel": [math.hypot(gt[1],gt[4]),math.hypot(gt[2],gt[5])],"metric":bool(metric),"valid":valid,"area_m2":valid*abs(gt[1]*gt[5]-gt[2]*gt[4]) if metric else None,"min":lo,"max":hi,"unit":band.GetUnitType() or "nao declarada"}
def br(v,d=2):
    if v is None:return "Não informado"
    return f"{v:,.{d}f}".replace(",","@").replace(".",",").replace("@",".")
def pdf(path,title,subtitle,rows,notes,images=()):
    styles=getSampleStyleSheet();styles["Normal"].fontSize=10;styles["Normal"].leading=14
    styles["Title"].textColor=colors.HexColor("#0D5160");styles["Title"].fontSize=20
    story=[Paragraph("MBA GeoMap",styles["Title"]),Paragraph(escape(title),styles["Heading1"]),Paragraph(escape(subtitle),styles["Normal"]),Spacer(1,12)]
    for key,value in rows:
        story.append(Paragraph("<b>"+escape(str(key))+"</b>: "+escape(str(value)),styles["Normal"]))
    story.append(Spacer(1,10))
    for note in notes:story.append(Paragraph(escape(note),styles["Normal"]));story.append(Spacer(1,5))
    for label,p in images:
        with PILImage.open(p) as image:w,h=image.size
        scale=min(470/w,290/h);story.append(KeepTogether([Paragraph(escape(label),styles["Heading2"]),Image(str(p),width=w*scale,height=h*scale),Spacer(1,10)]))
    def footer(canvas,doc):
        canvas.setFont("Helvetica",8);canvas.setFillColor(colors.HexColor("#475569"));canvas.drawString(42,27,"MBA GeoMap | Documento descritivo, não certificado");canvas.drawRightString(550,27,str(doc.page))
    SimpleDocTemplate(str(path),pagesize=A4,rightMargin=42,leftMargin=42,topMargin=42,bottomMargin=42).build(story,onFirstPage=footer,onLaterPages=footer)
def preview(src,dst):
    ds=gdal.Open(str(src));w,h=ds.RasterXSize,ds.RasterYSize
    ratio=min(1,900/max(w,h));gdal.Translate(str(dst),ds,format="PNG",width=max(1,int(w*ratio)),height=max(1,int(h*ratio)))
def pipeline(source,out,photos=None):
    out.mkdir(parents=True,exist_ok=False);issues=[];metrics={};generated={}
    def step(key,fn):
        try:generated[key]=fn()
        except Exception as exc:issues.append({"produto":key,"motivo":str(exc)[:300]})
    ortho=source/"Ortomosaico.tif";mdt=source/"MDT.tif";mds=source/"MDS.tif";cloud=source/"Nuvem.laz"
    for label,file in [("Ortomosaico",ortho),("MDT",mdt),("MDS",mds)]:
        if file.is_file():step(label,lambda file=file:info(file))
        else:issues.append({"produto":label,"motivo":"Não disponibilizado pelo motor"})
    metrics={k:generated[k] for k in ("Ortomosaico","MDT","MDS") if k in generated}
    if "Ortomosaico" in metrics:step("Índices RGB",lambda:indices_rgb.run(ortho,out/"RGB"))
    if "MDT" in metrics:
        def terrain():
            p=subprocess.run([os.sys.executable,str(ROOT/"gerar_terreno.py"),"--mdt",str(mdt),"--confirm-meters","--output-dir",str(out/"Terreno")],capture_output=True,timeout=240)
            if p.returncode:raise RuntimeError("Derivados MDT indisponíveis; verificar resolução, máscara e amplitude")
            return json.loads((out/"Terreno"/"validacao.json").read_text(encoding="utf-8"))
        step("Curvas e declividade",terrain)
        if "Ortomosaico" in metrics:step("Malha de terreno texturizada",lambda:preparar_malha.run(mdt,ortho,out/"Malha"))
    if cloud.is_file():
        def cloud_sample():
            p=out/"Nuvem";p.mkdir();return preparar_analise.cloud(cloud,p)
        step("Amostra XYZ",cloud_sample)
    else:issues.append({"produto":"Nuvem","motivo":"Não disponibilizada pelo motor"})
    for name in ("Modelo-3D.glb","Relatorio-original.pdf"):
        if not (source/name).is_file():issues.append({"produto":name,"motivo":"Não disponibilizado pelo motor"})
    images=[]
    for label,src in [("Ortomosaico (prévia, não planta certificada)",ortho),("Mapa de elevação",out/"Terreno"/"Mapa-elevacao.tif"),("Mapa de declividade",out/"Terreno"/"Mapa-declividade.tif"),("ExG (paleta ilustrativa)",out/"RGB"/"ExG-mapa.tif"),("VARI (paleta ilustrativa)",out/"RGB"/"VARI-mapa.tif")]:
        if src.is_file():
            try:
                target=out/("previa-"+str(len(images)+1)+".png");preview(src,target);images.append((label,target))
            except Exception:issues.append({"produto":label,"motivo":"Prévia não gerada"})
    note=["Acurácia horizontal/vertical não verificada. Tamanho de pixel não é acurácia; sem certificação de campo, datum vertical ou classificação do solo validada.","A área indicada é a área aproximada dos pixels válidos, não a área oficial do imóvel.","Cotas de produtos ODM são tratadas como metros quando a unidade não é declarada; confirmar referência vertical antes de uso técnico."]
    rows=[("Fotografias",photos if photos is not None else "Não informado"),("Produtos do motor",", ".join(f.name for f in sorted(source.iterdir()) if f.is_file()))]
    for k,m in metrics.items():
        rows.extend([(k+" - SRC",m["crs"]),(k+" - dimensões",str(m["width"])+" x "+str(m["height"])),(k+" - pixel",br(m["pixel"][0],4)+" x "+br(m["pixel"][1],4)+(" m" if m["metric"] else " unidades do SRC")),(k+" - área de pixels válidos",br(m["area_m2"])+" m²" if m["area_m2"] is not None else "Não calculada")])
    rows.extend([("Pendência: "+x["produto"],x["motivo"]) for x in issues])
    pdf(out/"Relatorio-geral-PT-BR.pdf","Relatório geral de processamento","Produtos efetivamente encontrados e derivados locais",rows,note,images[:1])
    t=generated.get("Curvas e declividade")
    if t:
        pdf(out/"Relatorio-topografico-PT-BR.pdf","Relatório topográfico preliminar","MDT e derivados",[( "Cota mínima assumida (m)",br(t["elevation_min_assuming_m"])),("Cota máxima assumida (m)",br(t["elevation_max_assuming_m"])),("Equidistância (m)",br(t["contour_interval_assuming_m"])),("Feições de curva",t["contour_features"]),("Declividade mínima / máxima (graus)",br(t["slope_deg_min"])+" / "+br(t["slope_deg_max"]))],note,[i for i in images if i[0].startswith("Mapa")])
    rgb=generated.get("Índices RGB")
    if rgb:
        rgbrows=[]
        for k,m in rgb["indices"].items():rgbrows.extend([(k+" - pixels válidos",m["valid"]),(k+" - média",br(m["mean"],5)),(k+" - mínimo / máximo",br(m["min"],4)+" / "+br(m["max"],4))])
        pdf(out/"Relatorio-RGB-PT-BR.pdf","Relatório de índices RGB","ExG normalizado e VARI",rgbrows,["Índices de bandas visíveis, não NDVI. Não diagnosticam saúde vegetal, biomassa ou área de cobertura. Iluminação, sombras e câmera influenciam os resultados."],[i for i in images if i[0].startswith(("ExG","VARI"))])
    pdf(out/"Relatorio-qualidade-PT-BR.pdf","Relatório de qualidade e limitações","Verificação computacional de produtos", [("Produtos calculados",", ".join(generated)),("Produtos/etapas com pendências",len(issues))]+[(x["produto"],x["motivo"]) for x in issues],note+["Não houve validação de pontos de controle, precisão absoluta, sobreposição ou nitidez por este relatório. Preserve o relatório original do motor."])
    manifest={"state":"partial" if issues else "completed","generated":list(generated),"issues":issues,"metrics":metrics}
    (out/"manifesto.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
    return manifest
def main():
    p=argparse.ArgumentParser();p.add_argument("--preflight");p.add_argument("--source");p.add_argument("--output");p.add_argument("--photos",type=int);a=p.parse_args()
    if a.preflight:preflight(Path(a.preflight));return
    if not a.source or not a.output:p.error("Informe origem e saida")
    print(json.dumps(pipeline(Path(a.source),Path(a.output),a.photos),ensure_ascii=True))
if __name__=="__main__":main()
