import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireOperator } from "../../access";
import { paymentLabel, money } from "../../payment-plan";
import { getTrainingLogo } from "../../training-logo";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { db, finance } = await requireOperator();
  const { id } = await params;
  const deny = () =>
    new Response("Recibo indisponível", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!finance || !/^[0-9a-f-]{36}$/i.test(id)) return deny();
  const { data: r } = await db
    .from("mba_training_receipts")
    .select("enrollment_id,paid_on,amount,gross,kind,method")
    .eq("id", id)
    .is("reversed_by", null)
    .maybeSingle();
  if (!r) return deny();
  const { data: e } = await db
    .from("mba_training_enrollments")
    .select("rm,student_id")
    .eq("id", r.enrollment_id)
    .maybeSingle();
  if (!e) return deny();
  const { data: s } = await db
    .from("mba_training_students")
    .select("full_name")
    .eq("id", e.student_id)
    .maybeSingle();
  if (!s) return deny();
  const pdf = await PDFDocument.create(),
    page = pdf.addPage([595, 420]);
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(0.06, 0.25, 0.18),
    gold = rgb(0.79, 0.61, 0.23);
  const logo=await pdf.embedPng(getTrainingLogo());
  page.drawImage(logo, {
    x: 36,
    y: 328,
    width: 104,
    height: 104*logo.height/logo.width,
  });
  page.drawText("MBA AGRO DRONES", {
    font: bold,
    size: 14,
    x: 365,
    y: 355,
    color: green,
  });
  page.drawRectangle({ x: 36, y: 321, width: 523, height: 2, color: gold });
  page.drawText("Recibo de pagamento", {
    font: bold,
    size: 24,
    x: 36,
    y: 276,
    color: green,
  });
  const fmt = (c: number) => money(c).replace(/\u00a0/g, " ");
  const lines = [
    "Aluno: " + s.full_name,
    "Matrícula: " +
      e.rm +
      "    |    Data: " +
      r.paid_on.split("-").reverse().join("/"),
    "Finalidade: " +
      (r.kind === "entrada"
        ? "Pré-matrícula"
        : r.kind === "saldo"
          ? "Saldo"
          : "Outro pagamento") +
      "    |    " +
      paymentLabel(r.method),
    "Valor pago: " + fmt(r.gross) + "    |    Abatimento: " + fmt(r.amount),
    "Referência: " + id,
  ];
  lines.forEach((line, i) => {
    const value = line.replace(/[^\x20-\x7e\u00a0-\u00ff]/g, " ");
    const f = i === 3 ? bold : font;
    page.drawText(value, {
      x: 36,
      y: 230 - i * 40,
      font: f,
      size: Math.min(14, 520 / f.widthOfTextAtSize(value, 1)),
      color: green,
    });
  });
  return new Response(Buffer.from(await pdf.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "attachment; filename=recibo-" + id + ".pdf",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
