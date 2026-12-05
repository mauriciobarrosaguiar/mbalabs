"""Automatic local deliverables and Portuguese descriptive reports."""
import argparse, datetime, hashlib, json, math, os, shutil, struct, subprocess, zipfile
from pathlib import Path
from xml.sax.saxutils import escape
from osgeo import gdal, ogr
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
    result={"photos":count,"gps":count,"notice":"EXIF/GPS verificado; sobreposicao, foco e acuracia nao certificados"}
    (folder.parent/"validacao-fotografias.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(result))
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
def pipeline(source,out,photos=None,context=None):
    out.mkdir(parents=True,exist_ok=False);issues=[];metrics={};generated={}
    context_path=Path(context) if context else None
    context=json.loads(context_path.read_text(encoding="utf-8")) if context_path else {}
    photo_validation={}
    if context_path and (context_path.parent/"validacao-fotografias.json").is_file():
        photo_validation=json.loads((context_path.parent/"validacao-fotografias.json").read_text(encoding="utf-8"))
        (out/"validacao-fotografias.json").write_text(json.dumps(photo_validation,ensure_ascii=False,indent=2),encoding="utf-8")
    def step(key,fn):
        try:
            generated[key]=fn()
            return True
        except Exception as exc:
            issues.append({"produto":key,"motivo":str(exc)[:300]})
            return False
    def reject(file):
        target=source.parent/"rejeitados";target.mkdir(exist_ok=True)
        shutil.move(str(file),str(target/file.name))
    # Reject broken engine copies before they can enter the downloadable ZIP.
    for file in list(source.iterdir()):
        if not file.is_file():continue
        try:
            with file.open("rb") as stream:header=stream.read(32)
            if file.suffix in (".json",".geojson"):
                value=json.loads(file.read_text(encoding="utf-8"))
                if not isinstance(value,(dict,list)):raise ValueError("JSON sem estrutura válida")
            elif file.suffix==".laz" and header[:4]!=b"LASF":raise ValueError("Cabeçalho LAS/LAZ inválido")
            elif file.suffix==".pdf":
                with file.open("rb") as stream:
                    stream.seek(max(0,file.stat().st_size-1024));tail=stream.read()
                if not header.startswith(b"%PDF-") or b"%%EOF" not in tail:raise ValueError("PDF incompleto")
            elif file.suffix==".glb":
                if len(header)<20 or header[:4]!=b"glTF":raise ValueError("GLB inválido")
                version,length,chunk_size,chunk_type=struct.unpack("<4I",header[4:20])
                if version!=2 or length!=file.stat().st_size or chunk_type!=0x4e4f534a or not 0<chunk_size<=16*1024**2:raise ValueError("Estrutura GLB inválida")
                with file.open("rb") as stream:
                    stream.seek(20);model=json.loads(stream.read(chunk_size))
                if not model.get("meshes"):raise ValueError("GLB sem malhas")
                if not model.get("images"):issues.append({"produto":"Textura fotogramétrica","motivo":"O GLB do motor não contém imagens de textura"})
        except Exception as exc:
            issues.append({"produto":file.name,"motivo":"Integridade reprovada: "+str(exc)[:200]});reject(file)
    ortho=source/"Ortomosaico.tif";mdt=source/"MDT.tif";mds=source/"MDS.tif";cloud=source/"Nuvem.laz"
    for label,file in [("Ortomosaico",ortho),("MDT",mdt),("MDS",mds)]:
        if file.is_file():
            if not step(label,lambda file=file:info(file)):reject(file)
        else:issues.append({"produto":label,"motivo":"Não disponibilizado pelo motor"})
    metrics={k:generated[k] for k in ("Ortomosaico","MDT","MDS") if k in generated}
    if "Ortomosaico" in metrics:step("Índices RGB",lambda:indices_rgb.run(ortho,out/"RGB"))
    if "MDT" in metrics:
        def terrain():
            # QGIS site initialization may rewrite sys.executable to its vendor
            # interpreter. Keep child processing on the verified local launcher.
            wrapper=ROOT/"qgis_runtime.cmd"
            executable=str(wrapper) if os.name=="nt" and wrapper.is_file() else os.sys.executable
            p=subprocess.run([executable,str(ROOT/"gerar_terreno.py"),"--mdt",str(mdt),"--confirm-meters","--output-dir",str(out/"Terreno")],capture_output=True,timeout=240)
            if p.returncode:raise RuntimeError("Derivados MDT indisponíveis; verificar resolução, máscara e amplitude")
            return json.loads((out/"Terreno"/"validacao.json").read_text(encoding="utf-8"))
        step("Curvas e declividade",terrain)
        if "Ortomosaico" in metrics:step("Malha de terreno texturizada",lambda:preparar_malha.run(mdt,ortho,out/"Malha"))
    if cloud.is_file():
        def cloud_sample():
            p=out/"Nuvem";p.mkdir();return preparar_analise.cloud(cloud,p)
        step("Amostra XYZ",cloud_sample)
    else:issues.append({"produto":"Nuvem","motivo":"Não disponibilizada pelo motor"})
    for file in sorted(out.rglob("*")):
        if not file.is_file():continue
        try:
            if file.suffix==".tif":info(file)
            elif file.suffix in (".json",".geojson"):json.loads(file.read_text(encoding="utf-8"))
            if file.suffix in (".gpkg",".geojson"):
                vector=ogr.Open(str(file))
                if vector is None or vector.GetLayerCount()<1 or vector.GetLayer(0).GetSpatialRef() is None:raise ValueError("Camada vetorial sem SRC válido")
                vector=None
        except Exception as exc:
            issues.append({"produto":file.relative_to(out).as_posix(),"motivo":"Validação do derivado falhou: "+str(exc)[:200]})
            rejected=source.parent/"rejeitados"/file.relative_to(out);rejected.parent.mkdir(parents=True,exist_ok=True);shutil.move(str(file),str(rejected))
    for name in ("Modelo-3D.glb","Relatorio-original.pdf","Estatisticas-motor.json","Limite-reconstrucao.geojson"):
        if not (source/name).is_file():issues.append({"produto":name,"motivo":"Não disponibilizado pelo motor"})
    # A sampled terrain JSON is not the engine's photogrammetric textured mesh.
    if not (source/"Modelo-3D.glb").is_file():
        issues.append({"produto":"Malha tridimensional texturizada fotogramétrica","motivo":"GLB do motor não disponibilizado; malha amostrada de MDT não é substituta"})
    images=[]
    for label,src in [("Ortomosaico (prévia, não planta certificada)",ortho),("Mapa de elevação",out/"Terreno"/"Mapa-elevacao.tif"),("Mapa de declividade",out/"Terreno"/"Mapa-declividade.tif"),("ExG (paleta ilustrativa)",out/"RGB"/"ExG-mapa.tif"),("VARI (paleta ilustrativa)",out/"RGB"/"VARI-mapa.tif")]:
        if src.is_file():
            try:
                target=out/("previa-"+str(len(images)+1)+".png");preview(src,target);images.append((label,target))
            except Exception:issues.append({"produto":label,"motivo":"Prévia não gerada"})
    note=["Acurácia horizontal/vertical não verificada. Tamanho de pixel não é acurácia; sem certificação de campo, datum vertical ou classificação do solo validada.","A área indicada é a área aproximada dos pixels válidos, não a área oficial do imóvel.","Cotas de produtos ODM são tratadas como metros quando a unidade não é declarada; confirmar referência vertical antes de uso técnico."]
    started=context.get("startedAt")
    if context_path and getattr(context_path.parent.stat(),"st_birthtime",None):
        started=datetime.datetime.fromtimestamp(context_path.parent.stat().st_birthtime,datetime.timezone.utc).isoformat()
    duration="Não medida nesta geração"
    if started:
        duration=br((datetime.datetime.now(datetime.timezone.utc)-datetime.datetime.fromisoformat(started)).total_seconds(),1)+" s até a geração deste relatório"
    rows=[("Levantamento",context.get("name","Não informado")),("Identificador",context.get("job","Não informado")),("Fotografias recebidas",photos if photos is not None else "Não informado"),("Início (UTC)",started or "Não informado"),("Geração do relatório (UTC)",datetime.datetime.now(datetime.timezone.utc).isoformat()),("Duração",duration),("Fotogrametria",br(context.get("engineTimeMs")/1000,1)+" s" if isinstance(context.get("engineTimeMs"),(int,float)) and context["engineTimeMs"]>=0 else "Não informada pelo motor"),("Produtos do motor",", ".join(f.name for f in sorted(source.iterdir()) if f.is_file()))]
    for k,m in metrics.items():
        rows.extend([(k+" - SRC",m["crs"]),(k+" - dimensões",str(m["width"])+" x "+str(m["height"])),(k+" - pixel",br(m["pixel"][0],4)+" x "+br(m["pixel"][1],4)+(" m" if m["metric"] else " unidades do SRC")),(k+" - área de pixels válidos",br(m["area_m2"])+" m²" if m["area_m2"] is not None else "Não calculada")])
    rows.append(("Derivados gerados",", ".join(f.relative_to(out).as_posix() for f in sorted(out.rglob("*")) if f.is_file())))
    rows.extend([("Pendência: "+x["produto"],x["motivo"]) for x in issues])
    if context_path:
        import automatic_jobs
        automatic_jobs.update(context_path.parent,"reporting",message="Gerando relatórios em português")
    pdf(out/"Relatorio-geral-PT-BR.pdf","Relatório geral de processamento","Produtos efetivamente encontrados e derivados locais",rows,note,images[:1])
    t=generated.get("Curvas e declividade")
    if t:
        pdf(out/"Relatorio-topografico-PT-BR.pdf","Relatório topográfico preliminar","MDT e derivados",[( "Cota mínima assumida (m)",br(t["elevation_min_assuming_m"])),("Cota máxima assumida (m)",br(t["elevation_max_assuming_m"])),("Amplitude (m)",br(t["elevation_max_assuming_m"]-t["elevation_min_assuming_m"])),("Equidistância (m)",br(t["contour_interval_assuming_m"])),("Feições de curva",t["contour_features"]),("Declividade mínima / máxima (graus)",br(t["slope_deg_min"])+" / "+br(t["slope_deg_max"]))],note+["Metodologia: curvas por interpolação GDAL ContourGenerate; declividade por gradiente GDAL DEMProcessing (Horn), percentual = 100 × tan(ângulo). Pixels sem vizinhança válida são excluídos. As paletas numéricas acompanham os GeoTIFFs."],[i for i in images if i[0].startswith("Mapa")])
    else:
        pdf(out/"Relatorio-topografico-PT-BR.pdf","Relatório topográfico preliminar","Conclusão parcial",[("Situação","Derivados de terreno indisponíveis")]+[(x["produto"],x["motivo"]) for x in issues if x["produto"] in ("MDT","Curvas e declividade")],note)
    rgb=generated.get("Índices RGB")
    if rgb:
        rgbrows=[]
        for k,m in rgb["indices"].items():rgbrows.extend([(k+" - pixels válidos",m["valid"]),(k+" - pixels excluídos",m["excluded"]),(k+" - média",br(m["mean"],5)),(k+" - mínimo / máximo",br(m["min"],4)+" / "+br(m["max"],4))])
        pdf(out/"Relatorio-RGB-PT-BR.pdf","Relatório de índices RGB","ExG normalizado e VARI",rgbrows,["Metodologia: ExG = (2G-R-B)/(R+G+B); VARI = (G-R)/(G+R-B). Máscaras e alfa preservados; denominadores com módulo inferior a 1 são excluídos.","Legenda: vermelho (-1), amarelo (0), verde (+1). Paleta saturada fora deste intervalo; os rasters numéricos preservam os valores calculados.","Índices de bandas visíveis, não NDVI. Não diagnosticam saúde vegetal, biomassa ou área de cobertura. Iluminação, sombras e câmera influenciam os resultados."],[i for i in images if i[0].startswith(("ExG","VARI"))])
    else:
        pdf(out/"Relatorio-RGB-PT-BR.pdf","Relatório de índices RGB","Conclusão parcial",[("Situação","Índices RGB indisponíveis")]+[(x["produto"],x["motivo"]) for x in issues if x["produto"] in ("Ortomosaico","Índices RGB")],["Sem índices válidos não é possível inferir condições da vegetação."])
    pdf(out/"Relatorio-qualidade-PT-BR.pdf","Relatório de qualidade e limitações","Verificação computacional de produtos", [("Fotografias recebidas",photos if photos is not None else "Não informado"),("JPEG/MPO validados",photo_validation.get("photos","Contagem não registrada nesta versão")),("Fotografias com GPS validado",photo_validation.get("gps","Contagem não registrada nesta versão")),("Produtos calculados",", ".join(generated)),("Produtos/etapas com pendências",len(issues))]+[(x["produto"],x["motivo"]) for x in issues],note+["Não houve validação de pontos de controle, precisão absoluta, sobreposição ou nitidez por este relatório. Preserve o relatório original do motor."])
    inventory=[]
    for base in (source,out):
        for file in sorted(base.rglob("*")):
            if not file.is_file():continue
            sha=hashlib.sha256()
            with file.open("rb") as stream:
                while block:=stream.read(1024*1024):sha.update(block)
            inventory.append({"path":file.relative_to(base.parent).as_posix(),"bytes":file.stat().st_size,"sha256":sha.hexdigest()})
    (out/"integridade.json").write_text(json.dumps(inventory,ensure_ascii=False,indent=2),encoding="utf-8")
    manifest={"state":"partial" if issues else "completed","generated":list(generated),"issues":issues,"metrics":metrics}
    (out/"manifesto.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
    return manifest
def main():
    p=argparse.ArgumentParser();p.add_argument("--preflight");p.add_argument("--source");p.add_argument("--output");p.add_argument("--photos",type=int);p.add_argument("--context");a=p.parse_args()
    if a.preflight:preflight(Path(a.preflight));return
    if not a.source or not a.output:p.error("Informe origem e saida")
    print(json.dumps(pipeline(Path(a.source),Path(a.output),a.photos,a.context),ensure_ascii=True))
if __name__=="__main__":main()
