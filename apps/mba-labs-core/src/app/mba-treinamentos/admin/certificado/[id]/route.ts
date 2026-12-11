import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { requireTrainingAdmin } from "../../access";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const {db}=await requireTrainingAdmin();
  const {id}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return new Response("Registro inválido",{status:400});
  const {data:c,error}=await db.from("mba_training_certificates").select("student_name,public_name,course_title,theory_hours,practice_hours,started_on,completed_on,city,aircraft_model,instructor,status,verification_code").eq("id",id).maybeSingle();
  if(error)return new Response("Consulta indisponível",{status:503});
  if(!c||c.status!=="issued")return new Response("Certificado não disponível",{status:404});
  const canonical=process.env.MBA_TRAINING_PUBLIC_URL;
  if(!canonical)return new Response("Configure a URL pública definitiva antes de gerar o PDF. O registro permanece salvo.",{status:503});
  try {
    const verification=new URL("/mba-treinamentos/validar",canonical);
    if(verification.protocol!=="https:"||verification.username||verification.password)throw new Error("URL inválida");
    verification.searchParams.set("codigo",c.verification_code);
    const qr=await QRCode.toDataURL(verification.toString(),{width:360,margin:4,errorCorrectionLevel:"M"});
    const pdf=await PDFDocument.create();
    const regular=await pdf.embedFont(StandardFonts.Helvetica), bold=await pdf.embedFont(StandardFonts.HelveticaBold), serif=await pdf.embedFont(StandardFonts.TimesRomanBold);
    const green=rgb(.09,.24,.19),gold=rgb(.69,.54,.24),cream=rgb(.97,.94,.87);
    const w=841.89,h=595.28;
    const center=(page:ReturnType<typeof pdf.addPage>,text:string,y:number,size:number,font=regular,color=green)=>{
      const fitted=Math.min(size,Math.max(9,size*760/Math.max(1,font.widthOfTextAtSize(text,size))));
      const width=font.widthOfTextAtSize(text,fitted);
      if(width>760)throw new Error("Texto excede o espaço");
      page.drawText(text,{x:(w-width)/2,y,size:fitted,font,color});
    };
    const frame=()=>{
      const p=pdf.addPage([w,h]);
      p.drawRectangle({x:0,y:0,width:w,height:h,color:cream});
      p.drawRectangle({x:16,y:16,width:w-32,height:h-32,borderColor:green,borderWidth:2});
      p.drawRectangle({x:23,y:23,width:w-46,height:h-46,borderColor:gold,borderWidth:1});
      center(p,"MBA",530,34,bold);
      center(p,"TREINAMENTOS EM DRONES AGRÍCOLAS",510,11,bold,gold);
      return p;
    };
    const fmt=(value:string)=>value.split("-").reverse().join("/");
    const front=frame();
    center(front,"CERTIFICADO",450,48,serif);
    center(front,"DE CONCLUSÃO DE CURSO LIVRE",423,17,bold,gold);
    center(front,"Certifico que",384,17);
    center(front,c.student_name,347,30,bold);
    center(front,"concluiu com aproveitamento o curso de",316,16);
    center(front,c.course_title,288,24,bold);
    center(front,"20 horas  •  4h teóricas e 16h práticas",254,19,bold);
    center(front,"Período: "+fmt(c.started_on)+" a "+fmt(c.completed_on)+"  |  "+c.city,220,13);
    center(front,"Aeronave: "+(c.aircraft_model||"Não informada"),198,13);
    center(front,"Registro: "+c.verification_code,170,12);
    const image=await pdf.embedPng(qr);front.drawImage(image,{x:680,y:48,width:112,height:112});
    front.drawLine({start:{x:150,y:105},end:{x:640,y:105},thickness:1,color:gold});
    front.drawText(c.instructor,{x:150,y:87,size:14,font:bold,color:green});
    front.drawText("Instrutor de Drones Agrícolas",{x:150,y:70,size:12,font:regular,color:green});
    center(front,"Curso livre. Não substitui o CAAR nem os requisitos aplicáveis da ANAC.",36,10);
    const back=frame();
    center(back,"CONTEÚDO PROGRAMÁTICO",462,29,serif);
    center(back,c.course_title,430,17,bold);
    const modules=[
      ["01 | Teoria de campo • 4h","Legislação, segurança operacional, planejamento de voo, SARPAS e tecnologia de aplicação."],
      ["02 | Prática técnica • 8h","Inspeção, equipamentos, baterias, configuração, mapeamento, calibração e manutenção preventiva."],
      ["03 | Prática operacional • 8h","Pilotagem supervisionada, missões, aplicação simulada com água, segurança e avaliação prática."]
    ];
    modules.forEach(([title,description],i)=>{
      const y=374-i*75;back.drawRectangle({x:50,y,width:w-100,height:31,color:green});
      back.drawText(title,{x:64,y:y+9,size:15,font:bold,color:cream});
      back.drawText(description,{x:64,y:y-20,size:11,font:regular,color:green});
    });
    center(back,"CARGA HORÁRIA TOTAL: 20 HORAS",153,20,bold);
    center(back,"Frequência: 100%  |  Teoria: 70%  |  Prática: 80%  |  Segurança obrigatória",119,13);
    center(back,c.student_name,77,15,bold);
    center(back,c.verification_code,55,11);
    const bytes=await pdf.save();
    return new Response(Buffer.from(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"certificado-mba-"+id+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  } catch {return new Response("Não foi possível gerar o PDF. Confira o nome, os dados e a URL pública.",{status:422});}
}
