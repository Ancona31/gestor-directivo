"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import type { CirugiaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { espaciosDeServicio } from "@/lib/dominio/quirofano/mesa/contadores";
import { ChipServicio } from "./ChipServicio";
import { CirugiasSemana, type Regreso } from "./CirugiasSemana";
import { useMesa, type ContextoMesa } from "./contexto";
import { Equilibrio } from "./Equilibrio";
import { estiloServicio } from "./Espacio";
import { enJunta } from "./PanelModerador";
import {
  claveTurno,
  diaCortoTitulo,
  enlaceMiServicio,
  marcasDe,
  momentoCorto,
  plural,
} from "./util";
import "./lista.css";

/** Las cirugías puestas en la semana (sin borrador). */
export function puestasDeLaSemana(m: ContextoMesa): CirugiaMesa[] {
  const out: CirugiaMesa[] = [];
  for (const t of m.lectura.turnos) for (const e of t.espacios) if (e.cirugia) out.push(e.cirugia);
  return out;
}

/**
 * La vista concentrada: todas las cirugías de la semana (el moderador, de todos los servicios; un jefe,
 * del suyo: lo decide la base). El moderador tiene además «Resumen», los servicios lado a lado con el
 * Equilibrio; durante la junta abre ahí, que es lo que piden sus pasos 1 y 5.
 */
export function VistaTodos({ regreso = null }: { regreso?: Regreso | null }) {
  const m = useMesa();
  const conMiServicio = (usePathname() ?? "").startsWith(RUTA_QUIROFANO);
  const [parte, setParte] = useState<"cirugias" | "resumen">(
    m.moderador && enJunta(m.lectura.fase) ? "resumen" : "cirugias",
  );
  const mio = m.lectura.miServicioHospitalId;
  const lista = (
    <CirugiasSemana
      lectura={m.lectura}
      conLaMesa={m.cirugias}
      hoy={m.hoy}
      regreso={regreso}
      verEn={(c) => {
        const t = c.turno ? m.turnos.get(claveTurno(c.salaId, c.fecha, c.turno)) : undefined;
        return conMiServicio && mio && t?.propiaDe === mio && c.servicioHospitalId === mio
          ? { texto: "Ver en Mi servicio", href: enlaceMiServicio(c.fecha) }
          : { texto: "Ver en la mesa", alIr: () => m.irADia(c.fecha) };
      }}
    />
  );
  if (!m.moderador) return <div className="mesa-todos-marco">{lista}</div>;
  return (
    <div className="mesa-todos-marco">
      <div className="mesa-seg" role="group" aria-label="Todos los servicios">
        {(["cirugias", "resumen"] as const).map((p) => (
          <button key={p} type="button" aria-pressed={parte === p} onClick={() => setParte(p)}>
            {p === "cirugias" ? "Cirugías" : "Resumen"}
          </button>
        ))}
      </div>
      {parte === "cirugias" ? lista : <ResumenServicios />}
    </div>
  );
}

/**
 * Todos los servicios lado a lado (moderador): arriba el Equilibrio; por servicio, cuántas de lo
 * suyo ya tienen espacio, los espacios que ocupa por día, la cola, lo que pide atención y quién
 * subió primero.
 */
function ResumenServicios() {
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
    <>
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
    </>
  );
}
