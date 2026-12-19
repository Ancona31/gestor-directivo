"use client";

import { useState } from "react";
import { Icono, Interruptor, Modal } from "@/componentes/ui";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { duracionDe, ordenarCola } from "@/lib/dominio/quirofano/mesa/cola";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import type { CirugiaMesa, ItemCola, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { apartarAccion, decidirNoListoAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { CapturaCodigo, faltaCodigoDe } from "./CapturaCodigo";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import {
  duracionTexto,
  fechaNumerica,
  horasLargas,
  pacienteCorto,
  revisarLugar,
  servicioPermitido,
} from "./util";
import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";

export interface PropsHojaCola {
  turno: TurnoMesa;
  espacio: number;
  extra: boolean;
  /** «Cambiar por otra» (moderador): la que ya no está lista deja su lugar a la elegida. */
  cambiar?: CirugiaMesa | null;
  alCerrar(): void;
}

type Juicio = { tono: "ok" | "aviso" | "no"; texto: string; falta?: boolean };

/**
 * «Elige la cirugía» al tocar un «+»: la cola del servicio (el jefe, la suya; el moderador, la del
 * servicio que elija) en un solo paso: tocar una la pone. Dice qué cabe; lo que no tiene protocolo
 * completo sale deshabilitado con lo que falta. «Turno completo» solo con el turno vacío.
 */
export function HojaCola({ turno, espacio, extra, cambiar = null, alCerrar }: PropsHojaCola) {
  const m = useMesa();
  const n = m.lectura.reglas.espaciosPorTurno;
  const sala = m.salas.get(turno.salaId)?.nombre ?? "Sala";
  const vacio = turno.espacios.every((e) => !e.cirugia && !e.bloqueo);
  // Al cambiar por otra, el lugar de la que ya no está lista cuenta como libre.
  const base: TurnoMesa = cambiar
    ? {
        ...turno,
        espacios: turno.espacios.map((e) =>
          e.cirugia?.programacionId === cambiar.programacionId ? { ...e, cirugia: null } : e,
        ),
      }
    : turno;
  const opcionesServicio = cambiar
    ? [cambiar.servicioHospitalId]
    : m.moderador
      ? m.lectura.servicios
          .filter(
            (s) =>
              s.opera &&
              servicioPermitido(turno, s.id) &&
              m.cola.some((i) => i.servicioHospitalId === s.id),
          )
          .map((s) => s.id)
      : m.lectura.miServicioHospitalId
        ? [m.lectura.miServicioHospitalId]
        : [];
  const conCola = opcionesServicio.filter((sh) => m.cola.some((i) => i.servicioHospitalId === sh));
  const inicial =
    (m.servicioEnTurno && conCola.includes(m.servicioEnTurno) && m.servicioEnTurno) ||
    conCola[0] ||
    opcionesServicio[0] ||
    null;
  const [sh, setSh] = useState<string | null>(inicial);
  const [completo, setCompleto] = useState(false);
  const [duraciones, setDuraciones] = useState<Record<string, number>>({});
  // 1185: la elegida no trae código: se pide antes de apartar.
  const [pidiendo, setPidiendo] = useState<ItemCola | null>(null);
  const servicio = sh ? m.servicios.get(sh) : undefined;
  const items = ordenarCola(m.cola.filter((i) => i.servicioHospitalId === sh));
  const dur = (i: ItemCola) => duraciones[i.ref.id] ?? duracionDe(i);

  const juicio = (i: ItemCola): Juicio => {
    if (!i.protocolo.completo)
      return {
        tono: "no",
        falta: true,
        texto: `Protocolo incompleto: falta ${i.protocolo.falta.join(", ") || "completar"}`,
      };
    const r = revisarLugar(m.lectura, base, espacio, {
      tipo: "cola",
      item: i,
      duracionMin: dur(i),
      completo: completo || turno.turnoCompleto,
    });
    if (!r.valido) return { tono: "no", texto: r.motivo ?? "No se puede poner aquí" };
    if (r.cabe) return { tono: "ok", texto: `Cabe · ${textoHoras(r.inicioMin, r.terminaMin)}` };
    if (m.moderador)
      return {
        tono: "aviso",
        texto: `Se pasa: terminaría a las ${hhmm(r.terminaMin - 1)} · quedará con aviso`,
      };
    return {
      tono: "no",
      texto: `No cabe: terminaría a las ${hhmm(r.terminaMin - 1)} (el turno acaba ${hhmm(turno.horario.F)})`,
    };
  };
  const filas = items
    .map((i) => ({ i, j: juicio(i) }))
    .sort((a, b) => Number(a.j.tono === "no") - Number(b.j.tono === "no"));

  const elegir = async (i: ItemCola, conCodigo = false) => {
    if (!conCodigo && faltaCodigoDe(i)) {
      setPidiendo(i);
      return;
    }
    if (cambiar) {
      const ok = await m.ejecutar(
        () =>
          decidirNoListoAccion({
            programacionId: cambiar.programacionId,
            decision: "cambiar",
            otra: i.ref,
          }),
        { exito: "Se cambió por otra" },
      );
      if (ok) alCerrar();
      return;
    }
    const d = dur(i);
    const lugar = {
      salaId: turno.salaId,
      fecha: turno.fecha,
      turno: turno.turno,
      espacio: completo ? 1 : espacio,
      completo,
    };
    const duracionMin = i.duracionMin === null || d !== i.duracionMin ? d : undefined;
    const clave = crypto.randomUUID();
    const ok = await m.ejecutar(() => apartarAccion({ ref: i.ref, lugar, duracionMin, clave }), {
      exito: `${servicio?.abreviatura ?? ""} · ${sala} · ${fechaNumerica(turno.fecha)}`,
      conForzar: (forzar) =>
        apartarAccion({ ref: i.ref, lugar, duracionMin, forzar, clave: crypto.randomUUID() }),
    });
    if (ok) alCerrar();
  };

  const lugarTxt = completo
    ? "turno completo"
    : extra
      ? `espacio extra, quedan ${duracionTexto(turno.quedanMin)} libres`
      : `espacio ${espacio} de ${n}`;
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={cambiar ? "Cambiar por otra" : servicio ? `Cola de ${servicio.nombre}` : "Cola"}
      descripcion={`${sala} · ${fechaNumerica(turno.fecha)} · ${rotuloTurno(turno.turno, turno.jornada)} · ${lugarTxt}`}
    >
      <div className="mesa-hoja" data-mesa-hoja="cola">
        {pidiendo ? (
          <CapturaCodigo
            item={pidiendo}
            falta={faltaCodigoDe(pidiendo) ?? { operacion: true, diagnostico: false }}
            textoBoton={cambiar ? "Guardar y cambiar" : "Guardar y apartar"}
            alCancelar={() => setPidiendo(null)}
            alListo={() => {
              const i = pidiendo;
              setPidiendo(null);
              m.refrescar();
              void elegir(i, true);
            }}
          />
        ) : null}
        {!pidiendo && opcionesServicio.length > 1 ? (
          <div className="mesa-stabs" role="group" aria-label="Servicio">
            {opcionesServicio.map((x) => {
              const s = m.servicios.get(x);
              if (!s) return null;
              const k = m.cola.filter((i) => i.servicioHospitalId === x).length;
              return (
                <button
                  key={x}
                  type="button"
                  className="mesa-stab"
                  aria-pressed={sh === x}
                  onClick={() => setSh(x)}
                  aria-label={`${s.nombre}: ${k} en cola`}
                  data-mesa-pista={`${s.nombre}: ${k} en cola`}
                >
                  <ChipServicio servicio={s} tamano="semana" />
                  <span className="mesa-cnt">{k}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {!pidiendo && !cambiar && !extra ? (
          vacio ? (
            <div className="mesa-opfull">
              <span className="mesa-prev" data-completo={completo || undefined} aria-hidden="true">
                {Array.from({ length: n }, (_, k) => (
                  <i key={k} />
                ))}
              </span>
              <Interruptor
                checked={completo}
                onChange={(e) => setCompleto(e.currentTarget.checked)}
                etiqueta="Turno completo"
                descripcion={
                  completo
                    ? `La cirugía ocupará los ${n} espacios del turno`
                    : `Junta los ${n} espacios en uno, para una cirugía larga`
                }
                className="flex-1"
              />
            </div>
          ) : (
            <p className="mesa-nota">
              Turno completo: solo cuando todos los espacios del turno están libres.
            </p>
          )
        ) : null}
        <p className="mesa-quedan" hidden={!!pidiendo}>
          <Icono nombre="reloj" tamano={16} />
          <span>
            Quedan <b>{duracionTexto(turno.quedanMin)}</b> en este turno · aprovechable{" "}
            {horasLargas(turno.horario)}
          </span>
        </p>
        {!pidiendo && filas.length === 0 ? (
          <p className="mesa-calma">
            <Icono nombre="cheque" tamano={16} />
            {servicio
              ? `No hay cirugías pendientes de ${servicio.nombre}.`
              : "No hay cirugías pendientes."}
          </p>
        ) : null}
        <ul className="mesa-eli-lista" hidden={!!pidiendo}>
          {filas.map(({ i, j }) => (
            <li key={i.ref.id} className="mesa-eli" data-tono={j.tono} data-ref={i.ref.id}>
              <button
                type="button"
                className="mesa-eli-t"
                disabled={j.tono === "no" || m.ocupado}
                aria-disabled={j.tono === "no" || undefined}
                onClick={() => void elegir(i)}
              >
                <span className="mesa-eli-n1">
                  {pacienteCorto(i.paciente)}
                  {i.urgente ? (
                    <i className="mesa-glifo" data-mesa-pista="Urgente">
                      U
                    </i>
                  ) : null}
                  {i.pediatrico ? (
                    <i className="mesa-glifo" data-mesa-pista="Pediátrico">
                      P
                    </i>
                  ) : null}
                </span>
                <span className="mesa-eli-n2">
                  {i.codigo ? (
                    <span className="mesa-cod">{i.codigo}</span>
                  ) : (
                    <span className="mesa-cod" data-sin-codigo="">
                      Sin código
                    </span>
                  )}
                  <span className="mesa-n2-t">{i.complemento}</span>
                </span>
                <span className="mesa-eli-n3" data-tono={j.tono}>
                  <Icono
                    nombre={j.tono === "ok" ? "cheque" : j.tono === "aviso" ? "atencion" : "cruz"}
                    tamano={13}
                    grosor={2.4}
                  />
                  {j.texto}
                </span>
              </button>
              <span className="mesa-eli-du">
                {i.duracionMin === null && !cambiar ? (
                  <PasoDuracion
                    valor={dur(i)}
                    alCambiar={(v) => setDuraciones((x) => ({ ...x, [i.ref.id]: v }))}
                  />
                ) : (
                  <span
                    data-mesa-pista={`${ETIQUETA_TIEMPO_SALA}: ${AYUDA_TIEMPO_SALA.toLowerCase()}`}
                  >
                    {duracionTexto(dur(i))}
                  </span>
                )}
                {j.falta ? (
                  <button
                    type="button"
                    className="mesa-enlace"
                    onClick={() => m.abrir({ tipo: "detalle", item: i })}
                  >
                    Completar
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/** «− 2 h +» de 15 en 15 (10 a 960 min). */
export function PasoDuracion({ valor, alCambiar }: { valor: number; alCambiar(v: number): void }) {
  return (
    <span className="mesa-paso" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
      <button
        type="button"
        aria-label="Quitar 15 minutos"
        data-mesa-pista="Quitar 15 minutos"
        disabled={valor <= 15}
        onClick={() => alCambiar(Math.max(15, valor - 15))}
      >
        <Icono nombre="menos" tamano={14} />
      </button>
      <b>{duracionTexto(valor)}</b>
      <button
        type="button"
        aria-label="Agregar 15 minutos"
        data-mesa-pista="Agregar 15 minutos"
        disabled={valor >= 960}
        onClick={() => alCambiar(Math.min(960, valor + 15))}
      >
        <Icono nombre="mas" tamano={14} />
      </button>
    </span>
  );
}
