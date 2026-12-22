import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { requireAcademic } from "../../access";
import { getCanvaTemplate, renderCanvaCertificate } from "../../canva-template";
import { certificateUrl } from "../../certificate-renderer";
import { getTrainingLogo } from "../../training-logo";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const {db}=await requireAcademic();
  const {id}=await params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return new Response("Registro inválido",{status:400});
  const {data:c,error}=await db.from("mba_training_certificates").select("certificate_number,student_name,public_name,course_title,theory_hours,practice_hours,started_on,completed_on,city,aircraft_model,instructor,status,verification_code,student_ra,enrollment_rm,student_cpf,student_birth_date,attendance_snapshot,theory_snapshot,practice_snapshot,safety_snapshot,issued_at").eq("id",id).maybeSingle();
  if(error)return new Response("Consulta indisponível",{status:503});
  if(!c||c.status!=="issued")return new Response("Certificado não disponível",{status:404});
  const canonical=process.env.MBA_TRAINING_PUBLIC_URL;
  if(!canonical)return new Response("Configure a URL pública definitiva antes de gerar o PDF. O registro permanece salvo.",{status:503});
  try {
    const verification=new URL(certificateUrl(c.verification_code));
    const total=Number(c.theory_hours)+Number(c.practice_hours);
    if(total===40||total===24){
      const template=await getCanvaTemplate(db,total);
      if(!template)return new Response("Ative a matriz oficial de certificado no painel.",{status:503});
      const bytes=await renderCanvaCertificate(template,c,verification.toString());
      return new Response(Buffer.from(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"certificado-mba-"+id+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
    }
    const qr=await QRCode.toDataURL(verification.toString(),{width:360,margin:4,errorCorrectionLevel:"M"});
    const pdf=await PDFDocument.create();
    const logo=await pdf.embedPng(getTrainingLogo());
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
      const brandHeight=65,brandWidth=brandHeight*logo.width/logo.height;
      p.drawImage(logo,{x:(w-brandWidth)/2,y:505,width:brandWidth,height:brandHeight});
      return p;
    };
    const fmt=(value:string)=>value.split("-").reverse().join("/");
    const front=frame();
    center(front,"CERTIFICADO",450,48,serif);
    center(front,"DE CONCLUSÃO DE CURSO LIVRE",423,17,bold,gold);
    center(front,"Certifico que",384,17);
    center(front,c.student_name,347,30,bold);
    center(front,c.student_cpf?"CPF: "+c.student_cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,"$1.$2.$3-$4"):"Identificação não registrada (certificado legado)",327,11);
    center(front,"concluiu com aproveitamento o curso de",305,14);
    center(front,c.course_title,279,24,bold);
    center(front,total+" horas  •  "+c.theory_hours+"h teóricas e "+c.practice_hours+"h práticas",254,19,bold);
    center(front,"Período: "+fmt(c.started_on)+" a "+fmt(c.completed_on)+"  |  "+c.city,220,13);
    center(front,"Aeronave: "+(c.aircraft_model||"Não informada"),198,13);
    center(front,"Registro: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0")),170,12);
    center(front,"Emissão: "+fmt(c.issued_at.slice(0,10)),151,10);
    const image=await pdf.embedPng(qr);front.drawImage(image,{x:680,y:48,width:112,height:112});
    front.drawLine({start:{x:150,y:105},end:{x:640,y:105},thickness:1,color:gold});
    front.drawText(c.instructor,{x:150,y:87,size:14,font:bold,color:green});
    front.drawText("Instrutor de Drones Agrícolas",{x:150,y:70,size:12,font:regular,color:green});
    center(front,"Curso livre. Não substitui o CAAR nem os requisitos aplicáveis da ANAC.",36,10);
    const back=frame();
    center(back,"REGISTRO ACADÊMICO E CONTEÚDO PROGRAMÁTICO",473,24,serif);
    center(back,c.student_name,447,17,bold);
    center(back,"RA: "+(c.student_ra==null?"Não registrado":String(c.student_ra).padStart(6,"0"))+" | RM: "+(c.enrollment_rm==null?"Não registrado":String(c.enrollment_rm).padStart(6,"0"))+" | Nascimento: "+(c.student_birth_date?fmt(c.student_birth_date):"Não registrado"),426,12);
    center(back,"Período: "+fmt(c.started_on)+" a "+fmt(c.completed_on)+" | "+c.city,408,11);
    const modules=[
      ["01 | Teoria de campo • 4h","Legislação, SARPAS, segurança, EPI, planejamento, meteorologia, tecnologia de aplicação e deriva."],
      ["02 | Prática técnica • 8h","Inspeção, componentes, rádio controle, baterias, configuração, mapeamento, calibração, limpeza e manutenção."],
      ["03 | Prática operacional • 8h","Missões, comandos manuais, pilotagem supervisionada, simulação com água, procedimentos pós-operação e avaliação."]
    ];
    modules.forEach(([title,description],i)=>{
      const y=364-i*61;back.drawRectangle({x:50,y,width:w-100,height:31,color:green});
      back.drawText(title,{x:64,y:y+9,size:15,font:bold,color:cream});
      back.drawText(description,{x:64,y:y-20,size:11,font:regular,color:green});
    });
    center(back,"CARGA HORÁRIA TOTAL: "+total+" HORAS",182,18,bold);
    const pct=(v:number|null)=>v==null?"Não registrado":String(v).replace(".",",")+"%";
    const average=c.theory_snapshot==null||c.practice_snapshot==null?null:Math.round((Number(c.theory_snapshot)+Number(c.practice_snapshot))/2*10)/10;
    center(back,"Frequência: "+pct(c.attendance_snapshot)+" | Teoria: "+pct(c.theory_snapshot)+" | Prática: "+pct(c.practice_snapshot)+" | Média: "+pct(average),153,12,bold);
    center(back,"Segurança: "+(c.safety_snapshot==null?"Não registrada":c.safety_snapshot?"Aprovada":"Não aprovada")+" | Critérios: presença 100%, teoria >= 70%, prática >= 80%",130,11);
    center(back,"Registro individual: "+(c.certificate_number==null?c.verification_code:String(c.certificate_number).padStart(6,"0")),105,11,bold);
    center(back,"Emissor: "+c.instructor+" | Data de emissão: "+fmt(c.issued_at.slice(0,10)),82,11);
    center(back,"Carga prática coletiva não equivale a tempo individual de pilotagem.",55,10);
    const bytes=await pdf.save();
    return new Response(Buffer.from(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"certificado-mba-"+id+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  } catch {return new Response("Não foi possível gerar o PDF. Confira o nome, os dados e a URL pública.",{status:422});}
}
