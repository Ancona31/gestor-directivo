"use client";

import type { CirugiaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { espaciosDeServicio } from "@/lib/dominio/quirofano/mesa/contadores";
import { ChipServicio } from "./ChipServicio";
import { useMesa, type ContextoMesa } from "./contexto";
import { Equilibrio } from "./Equilibrio";
import { estiloServicio } from "./Espacio";
import { claveTurno, diaCortoTitulo, marcasDe, momentoCorto, plural } from "./util";

/** Las cirugías puestas en la semana (sin borrador). */
export function puestasDeLaSemana(m: ContextoMesa): CirugiaMesa[] {
  const out: CirugiaMesa[] = [];
  for (const t of m.lectura.turnos) for (const e of t.espacios) if (e.cirugia) out.push(e.cirugia);
  return out;
}

/**
 * Todos los servicios lado a lado (moderador): arriba el Equilibrio; por servicio, cuántas de lo
 * suyo ya tienen espacio, los espacios que ocupa por día, la cola, lo que pide atención y quién
 * subió primero.
 */
export function VistaTodos() {
  const m = useMesa();
  const n = m.lectura.reglas.espaciosPorTurno;
  const puestas = puestasDeLaSemana(m);
  const servicios = m.lectura.servicios.filter(
    (s) =>
      s.opera &&
      (puestas.some((c) => c.servicioHospitalId === s.id) ||
        m.cola.some((i) => i.servicioHospitalId === s.id)),
  );
  // Completo lo dice el turno (marcado, o la cirugía lo llena), como en los demás contadores.
  const enTurnoCompleto = (c: CirugiaMesa) =>
    c.turnoCompleto ||
    (!!c.turno && !!m.turnos.get(claveTurno(c.salaId, c.fecha, c.turno))?.turnoCompleto);
  const porDia = (sh: string) =>
    m.lectura.dias.map((f) =>
      puestas
        .filter((c) => c.servicioHospitalId === sh && c.fecha === f)
        .reduce((a, c) => a + (enTurnoCompleto(c) ? n : 1), 0),
    );
  const max = Math.max(2, ...servicios.flatMap((s) => porDia(s.id)));
  return (
    <div className="mesa-todos-marco">
      <div className="mesa-todos-equi">
        <Equilibrio alTocar={(sh) => m.resaltarServicio(m.resaltar === sh ? null : sh)} />
      </div>
      {servicios.length === 0 ? (
        <p className="mesa-calma">Todavía no hay cirugías en la mesa ni en las colas.</p>
      ) : null}
      <div className="mesa-todos">
        {servicios.map((s) => {
          const suyas = puestas.filter((c) => c.servicioHospitalId === s.id);
          const cola = m.cola.filter((i) => i.servicioHospitalId === s.id);
          const total = suyas.length + cola.length;
          const atencion = suyas.filter((c) => marcasDe(c).aviso).length;
          const primero = [...cola].sort((a, b) => a.subidaEn.localeCompare(b.subidaEn))[0];
          const dias = porDia(s.id);
          return (
            <section
              key={s.id}
              className="mesa-tcol"
              style={estiloServicio(s)}
              aria-label={s.nombre}
            >
              <h3>
                <ChipServicio servicio={s} tamano="semana" />
                <span>{s.nombre}</span>
              </h3>
              <p className="mesa-tcol-big">
                <b>{suyas.length}</b>
                <span>de {total} con espacio</span>
              </p>
              <div className="mesa-tcol-l">
                <span>Espacios ocupados</span>
                <b>{espaciosDeServicio(m.lectura, s.id)}</b>
              </div>
              <div className="mesa-barra" aria-hidden="true">
                <i style={{ width: `${total ? (suyas.length / total) * 100 : 0}%` }} />
              </div>
              <div
                className="mesa-tcol-dias"
                role="img"
                aria-label={`Espacios por día: ${m.lectura.dias.map((f, i) => `${diaCortoTitulo(f)} ${dias[i]}`).join(", ")}`}
              >
                {dias.map((v, i) => (
                  <span key={m.lectura.dias[i]}>
                    <i style={{ height: `${(v / max) * 100}%` }} />
                    <small>{diaCortoTitulo(m.lectura.dias[i]).slice(0, 1)}</small>
                  </span>
                ))}
              </div>
              <dl className="mesa-tcol-lst">
                <div>
                  <dt>En cola</dt>
                  <dd>{cola.length || "—"}</dd>
                </div>
                <div>
                  <dt>Requieren atención</dt>
                  <dd data-aviso={atencion > 0 || undefined}>{atencion || "—"}</dd>
                </div>
                <div>
                  <dt>Subió primero</dt>
                  <dd>{primero ? momentoCorto(primero.subidaEn, m.zona) : "—"}</dd>
                </div>
              </dl>
              <p className="sr-only">
                {suyas.length} {plural(suyas.length, "cirugía con espacio", "cirugías con espacio")}
              </p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
