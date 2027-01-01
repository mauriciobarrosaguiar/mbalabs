"use server";
import { redirect } from "next/navigation";
import { requireOperator } from "./access";
import { parsePayment,parseOriginal } from "./payment-plan";
import { parsePrice, UFS } from "./student-fields";
import { phoneBR } from "./operations";
export async function executeOperation(form: FormData) {
  const { db, userId, owner, admin, crm, finance, academic } = await requireOperator();
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const op = get("op");
  const tab =
    op === "session"
      ? "agenda"
      : ["lead", "contact", "convert"].includes(op)
        ? "crm"
        : ["staff", "invite"].includes(op)
          ? "equipe"
          : "caixa";
  const filters=new URLSearchParams();
  if(tab==="crm"){const requested=new URLSearchParams(get("returnQuery"));for(const k of ["q","stage","course","sessionFilter","agent","source","priority","view"]){const v=requested.get(k);if(v&&v.length<=200)filters.set(k,v)}}
  const back = "/mba-treinamentos/admin?tab=" + tab + "&"+(filters.size?filters.toString()+"&":"")+"status=";
  let status = "operacao-ok";
  try {
    if (
      !admin &&
      !(crm && tab === "crm") &&
      !(academic && op === "session") &&
      !(finance && ["pay", "clear", "reverse"].includes(op))
    )
      throw Error();
    const cents = (k: string) => {
      const n = parsePrice(get(k));
      if (n === null) throw Error();
      return n;
    };
    let target = get("target");
    const follow = get("follow")
      ? new Date(get("follow") + "-03:00").toISOString()
      : null;
    const notes = get("notes");
    let d: Record<string, unknown> = { notes };
    if (op === "session") {
      d = {
        notes,
        title: get("title"),
        city: get("city"),
        venue: get("venue"),
        start: get("start"),
        end: get("end"),
        capacity: get("capacity"),
        aircraft: get("aircraft"),
        cancel: form.has("cancel"),
      };
    } else if (op === "invite") {
      const email = get("email").toLowerCase();
      if (!admin || !/^\S+@\S+\.\S+$/.test(email) || email.length > 200)
        throw Error();
      const { error } = await db.auth.admin.inviteUserByEmail(email,{redirectTo:"https://mbaagrodrones.com.br/alterar-senha"});
      if(error){if(error.code==="email_exists"||error.code==="user_already_exists")status="conta-existente";else throw Error();}
      else status = "convite";
    } else if (op === "staff") {
      const email = get("email").toLowerCase();
      let account;
      for (let page = 1; page <= 100; page++) {
        const result = await db.auth.admin.listUsers({ page, perPage: 100 });
        if (result.error) throw Error();
        account = result.data.users.find(
          (u) => u.email?.toLowerCase() === email,
        );
        if (account || result.data.users.length < 100) break;
      }
      if (!account?.email_confirmed_at) throw Error("account");
      target = account.id;
      const profile = get("profile");
      d = {
        email,
        name: get("name"),
        profile,
        enabled: form.has("enabled"),
        all: form.has("all"),
        rights: ["crm", "finance", "academic"].filter((k) => form.has(k)),
      };
    } else if (tab === "crm") {
      d = {
        notes,
        follow,
        offer: get("offer") ? cents("offer") : null,
        terms: get("terms"),
      };
      if (op === "lead")
        Object.assign(d, {
          name: get("name"),
          phone: phoneBR(get("phone")),
          city: get("city"),
          uf: get("uf"),
          source: get("source"),
          course: get("course"),
          session: get("session") || null,
          email: get("email") || null,
          agent: admin && get("agent") ? get("agent") : userId,
        });
      else if (op === "contact"){
        Object.assign(d, { stage: get("stage"), loss: get("loss") });
        if(form.has("edit_name")){
          const name=get("edit_name"),phone=phoneBR(get("edit_phone")),city=get("edit_city"),uf=get("edit_uf"),course=get("edit_course"),email=get("edit_email"),source=get("edit_source");
          if(name.length<2||name.length>150||!/^55[1-9]\d{9,10}$/.test(phone)||city.length<2||city.length>100||!UFS.some(v=>v===uf)||course.length<2||course.length>180||email.length>200||(email&&!/^\S+@\S+\.\S+$/.test(email))||!source||source.length>120)throw Error();
          d.edit={name,phone,city,uf,course,email:email||null,source,session:get("edit_session")||null,...(admin&&get("edit_agent")?{agent:get("edit_agent")}:{})};
        }
      }
      else {
        const payment=parsePayment(form);
        d = {
          ...payment,p_original:parseOriginal(form,payment.p_price),
          student: admin ? get("student") || null : null,
          session: get("session"),
        };}
    } else if (op === "pay") {
      const amount = cents("amount");
      d = {
        notes,
        amount,
        gross: get("gross") ? cents("gross") : amount,
        fee: get("fee") ? cents("fee") : 0,
        date: get("date"),
        method: get("method"),
        kind: get("kind"),
        reference: get("reference"),
      };
    } else if (op === "clear")
      d = { receipt: get("receipt"), fee: cents("fee"), date: get("date") };
    else if (op === "reverse") d = { notes, receipt: get("receipt") };
    else if (op === "cancel")
      d = {
        notes,
        retain: cents("retain"),
        requested: get("requested"),
        penalty: cents("penalty"),
      };
    if (op !== "invite") {
      const { error } = await db.rpc(op==="contact"&&d.edit?"mba_training_update_contact":"mba_training_command", {
        actor_id: userId,
        owner_id: owner,
        request_id: get("request"),
        op,
        target_id: target,
        d,
      });
      if (error)
        status =
          error.code === "23505"
            ? "duplicado"
            : error.message === "full"
              ? "lotada"
              : error.message === "existing_student"
                ? "existente"
                : "operacao-erro";
    }
  } catch (err) {
    status =
      err instanceof Error && err.message === "account"
        ? "conta"
        : "operacao-erro";
  }
  redirect(back + status);
}
