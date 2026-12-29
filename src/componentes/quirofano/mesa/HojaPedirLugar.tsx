"use client";

import { Icono, Modal } from "@/componentes/ui";
import { duracionDe, ordenarCola } from "@/lib/dominio/quirofano/mesa/cola";
import { enFecha } from "@/lib/dominio/quirofano/mesa/permisos";
import { lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import type { CirugiaMesa, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { pedirLugarAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { ChipServicio } from "./ChipServicio";
import { useMesa, type ContextoMesa } from "./contexto";
import { TURNOS_MESA, claveTurno, duracionTexto, pacienteCorto, revisarLugar } from "./util";

/** El primer lugar donde cabría la del otro servicio si cede el suyo (la base lo vuelve a buscar). */
export function destinoPara(m: ContextoMesa, o: CirugiaMesa): string | null {
  const salas = [...m.lectura.salas].sort((a, b) => a.orden - b.orden);
  const n = m.lectura.reglas.espaciosPorTurno;
  const c = enFecha(m.lectura, o.fecha).ciclo;
  for (const fecha of m.lectura.dias) {
    if (fecha < m.hoy || (c && (fecha < c.desde || fecha > c.hasta))) continue;
    for (const s of salas)
      for (const turno of TURNOS_MESA) {
        const t = m.turnos.get(claveTurno(s.id, fecha, turno));
        if (!t?.abierto || t.turnoCompleto) continue;
        const candidatos = t.espacios.filter((e) => !e.cirugia && !e.bloqueo).map((e) => e.espacio);
        for (const e of candidatos) {
          if (o.turno === turno && o.salaId === s.id && o.fecha === fecha) continue;
          const r = revisarLugar(m.lectura, t, e, { tipo: "mover", cirugia: o, completo: false });
          if (r.valido && r.cabe)
            return lugarTexto(s.nombre, fecha, turno, t.jornada, e, e > n, false);
        }
      }
  }
  return null;
}

/**
 * «Pedir este lugar» (jefe, en la carga): elige cuál de tus cirugías iría ahí. No se le quita a
 * nadie: se le pide al otro jefe. Solo si hay otro lugar donde quepa la suya.
 */
export function HojaPedirLugar({
  cirugia: o,
  alCerrar,
}: {
  cirugia: CirugiaMesa;
  alCerrar(): void;
}) {
  const m = useMesa();
  const otro = m.servicios.get(o.servicioHospitalId);
  const mi = m.lectura.miServicioHospitalId;
  const t = o.turno ? m.turnos.get(claveTurno(o.salaId, o.fecha, o.turno)) : undefined;
  const destino = destinoPara(m, o);
  const sala = m.salas.get(o.salaId)?.nombre ?? "Sala";
  const base: TurnoMesa | undefined = t && {
    ...t,
    espacios: t.espacios.map((e) =>
      e.cirugia?.programacionId === o.programacionId ? { ...e, cirugia: null } : e,
    ),
  };
  const mias = ordenarCola(
    m.cola.filter((i) => i.servicioHospitalId === mi && i.protocolo.completo),
  );
  const pedir = async (ref: (typeof mias)[number]["ref"]) => {
    const ok = await m.ejecutar(
      () =>
        m.claves.enviar({ pedir: o.programacionId, ref }, (clave) =>
          pedirLugarAccion({ programacionId: o.programacionId, ref, clave }),
        ),
      { exito: `Se lo pediste a ${otro?.nombre ?? "su servicio"}` },
    );
    if (ok) alCerrar();
  };
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Pedir este lugar"
      descripcion={
        o.turno && t
          ? lugarTexto(
              sala,
              o.fecha,
              o.turno,
              t.jornada,
              o.espacio,
              (o.espacio ?? 0) > m.lectura.reglas.espaciosPorTurno,
              o.turnoCompleto,
            )
          : sala
      }
    >
      <div className="mesa-hoja" data-mesa-hoja="pedir">
        <p className="mesa-nota">
          No se le quita a nadie: se le pide a quien lo apartó. Si acepta, la suya se mueve; si no,
          se queda.
        </p>
        <div className="mesa-tarj">
          <div className="mesa-tarj-l1">
            {otro ? <ChipServicio servicio={otro} tamano="semana" /> : null}
            <b>{o.complemento}</b>
          </div>
          <p className="mesa-tarj-l3">{duracionTexto(o.duracionMin)} de sala</p>
          <p className="mesa-tarj-mv">
            <Icono nombre="flecha-derecha" tamano={14} />
            {destino ? (
              <span>
                La suya pasaría a <b>{destino}</b>
              </span>
            ) : (
              <span>No hay otro espacio donde quepa la suya: no se puede pedir.</span>
            )}
          </p>
        </div>
        {destino ? (
          <>
            <h3 className="mesa-sub">Cuál de las tuyas iría aquí</h3>
            {mias.length === 0 ? (
              <p className="mesa-calma">No tienes cirugías listas en tu cola.</p>
            ) : null}
            <ul className="mesa-eli-lista">
              {mias.map((i) => {
                const r = base
                  ? revisarLugar(m.lectura, base, o.turnoCompleto ? 1 : (o.espacio ?? 1), {
                      tipo: "cola",
                      item: i,
                      duracionMin: duracionDe(i),
                      completo: o.turnoCompleto,
                    })
                  : null;
                const cabe = !!r?.valido && r.cabe;
                return (
                  <li key={i.ref.id} className="mesa-eli" data-tono={cabe ? "ok" : "no"}>
                    <button
                      type="button"
                      className="mesa-eli-t"
                      disabled={!cabe || m.ocupado}
                      onClick={() => void pedir(i.ref)}
                    >
                      <span className="mesa-eli-n1">{pacienteCorto(i.paciente)}</span>
                      <span className="mesa-eli-n2">
                        {i.codigo ? <span className="mesa-cod">{i.codigo}</span> : null}
                        <span className="mesa-n2-t">{i.complemento}</span>
                      </span>
                      <span className="mesa-eli-n3" data-tono={cabe ? "ok" : "no"}>
                        {cabe ? "Cabe en ese lugar" : (r?.motivo ?? "No cabe en ese lugar")}
                      </span>
                    </button>
                    <span className="mesa-eli-du">{duracionTexto(duracionDe(i))}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
