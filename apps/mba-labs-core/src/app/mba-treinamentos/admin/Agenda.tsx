import { executeOperation } from "./operation-actions";
import s from "./admin.module.css";
type Group = {
  id: string;
  starts_on: string;
  ends_on: string;
  title: string;
  city: string;
  venue: string | null;
  capacity: number;
  total_hours: number;
  aircraft_model: string | null;
  cancelled_at: string | null;
};
const fmt = (v: string) => v.split("-").reverse().join("/");
export default function Agenda({
  sessions,
  enrollments,
  today,
  status,
}: {
  sessions: Group[];
  enrollments: { session_id: string; seat: string }[];
  today: string;
  status?: string;
}) {
  const state = (g: Group) =>
    g.cancelled_at
      ? "Canceladas"
      : g.ends_on < today
        ? "Concluídas"
        : g.starts_on > today
          ? "Próximas"
          : "Em andamento";
  return (
    <section className={s.card}>
      {status === "operacao-ok" && <p role="status">Turma atualizada.</p>}
      {status === "operacao-erro" && (
        <p role="alert">
          Confira capacidade, datas e matrículas ativas. Turmas com certificados
          não podem ser alteradas.
        </p>
      )}
      {["Próximas", "Em andamento", "Concluídas", "Canceladas"].map((label) => {
        const groups = sessions.filter((g) => state(g) === label);
        if (!groups.length) return null;
        return (
          <details
            key={label}
            open={["Próximas", "Em andamento"].includes(label)}
          >
            <summary>
              {label} ({groups.length})
            </summary>
            {groups.map((g) => {
              const active = enrollments.filter(
                (e) => e.session_id === g.id && e.seat !== "cancelada",
              );
              const reserved = active.filter(
                (e) => e.seat !== "pendente",
              ).length;
              return (
                <article key={g.id} className={s.record}>
                  <strong>
                    {g.title} · {g.city}
                  </strong>
                  <span>
                    {fmt(g.starts_on)} a {fmt(g.ends_on)} ·{" "}
                    {g.venue || "Local a definir"}
                  </span>
                  <span>
                    {g.total_hours}h ·{" "}
                    {g.aircraft_model || "Aeronave a definir"}
                  </span>
                  {!g.cancelled_at && (
                    <>
                      <span>
                        {reserved} reservadas · {g.capacity - reserved} livres ·{" "}
                        {active.length} matrículas
                      </span>
                      {g.ends_on >= today && (
                        <details>
                          <summary>Editar turma</summary>
                          <form className={s.form} action={executeOperation}>
                            <input type="hidden" name="op" value="session" />
                            <input type="hidden" name="target" value={g.id} />
                            <input
                              type="hidden"
                              name="request"
                              value={crypto.randomUUID()}
                            />
                            <label>
                              Treinamento
                              <input
                                name="title"
                                required
                                defaultValue={g.title}
                                maxLength={200}
                              />
                            </label>
                            <label>
                              Cidade/UF
                              <input
                                name="city"
                                required
                                defaultValue={g.city}
                                maxLength={120}
                              />
                            </label>
                            <label>
                              Local
                              <input
                                name="venue"
                                defaultValue={g.venue ?? ""}
                                maxLength={300}
                              />
                            </label>
                            <label>
                              Início
                              <input
                                type="date"
                                required
                                name="start"
                                defaultValue={g.starts_on}
                              />
                            </label>
                            <label>
                              Fim
                              <input
                                type="date"
                                required
                                name="end"
                                defaultValue={g.ends_on}
                              />
                            </label>
                            <label>
                              Capacidade
                              <input
                                type="number"
                                name="capacity"
                                required
                                min={Math.max(1, reserved)}
                                max={999}
                                defaultValue={g.capacity}
                              />
                            </label>
                            <label>
                              Equipamentos
                              <input
                                name="aircraft"
                                maxLength={120}
                                defaultValue={g.aircraft_model ?? ""}
                              />
                            </label>
                            <label>
                              Motivo
                              <input name="notes" required minLength={3} />
                            </label>
                            {!active.length && (
                              <label className={s.check}>
                                <input type="checkbox" name="cancel" /> Cancelar
                                turma sem matrículas ativas
                              </label>
                            )}
                            <button>Salvar alteração</button>
                          </form>
                        </details>
                      )}
                    </>
                  )}
                  <a
                    href={
                      "/mba-treinamentos/admin/listas/" +
                      g.id +
                      "?tipo=presenca"
                    }
                  >
                    Presença por módulo
                  </a>
                  <a
                    href={
                      "/mba-treinamentos/admin/listas/" +
                      g.id +
                      "?tipo=materiais"
                    }
                  >
                    Recebimento de materiais
                  </a>
                </article>
              );
            })}
          </details>
        );
      })}
      {!sessions.length && <p>Nenhuma turma cadastrada.</p>}
    </section>
  );
}
