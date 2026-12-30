"use client";

import { TextoSuspendida } from "../TextoSuspendida";
import type { LoVistoMesa } from "./useLugaresMesa";
import { useState } from "react";
import { Icono, Interruptor, Modal } from "@/componentes/ui";
import { yLista } from "@/lib/dominio/quirofano/tramos";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { duracionDe, ordenarCola, textoDeSuspendida } from "@/lib/dominio/quirofano/mesa/cola";
import { vistoDeLugar } from "@/lib/dominio/quirofano/lugar";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import type { CirugiaMesa, ItemCola, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { decidirNoListoAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { CapturaCodigo, faltaCodigoDe } from "./CapturaCodigo";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import { claseDeLibre, prestamoLibreEn } from "@/lib/dominio/quirofano/mesa/salas";
import {
  duracionTexto,
  fechaNumerica,
  horasLargas,
  momentoCorto,
  pacienteCorto,
  revisarLugar,
  servicioPermitido,
  siglasDueno,
} from "./util";
import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import { IconoTurnoCompleto, PasoDuracion } from "./TiempoDeSala";

export { PasoDuracion } from "./TiempoDeSala";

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
  // S4: en una sala propia, el turno completo solo si su dueño lo prestó completo o lo ofrece.
  const clase = claseDeLibre(turno, espacio);
  const dueno = siglasDueno(m.lectura, turno);
  const vacio =
    turno.espacios.every((e) => !e.cirugia && !e.bloqueo) &&
    (clase === "colegiada" ||
      clase === "ofrecido" ||
      (clase === "prestado" && !!prestamoLibreEn(turno, 1)?.completo));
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
              servicioPermitido(turno, s.id, espacio) &&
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
  const [elegido, setSh] = useState<string | null>(inicial);
  // Lo elegido solo vale mientras siga entre las opciones (la cola cambia en vivo): si no, el de
  // inicio. Antes podía quedarse en nada y la hoja decía «No hay cirugías pendientes» aunque las
  // hubiera (correcciones de Ángel, 19-dic).
  const sh = elegido && opcionesServicio.includes(elegido) ? elegido : inicial;
  const [completo, setCompleto] = useState(false);
  const [duraciones, setDuraciones] = useState<Record<string, number>>({});
  // 1185: la elegida no trae código: se pide antes de apartar.
  /** La que se está apartando: dice «Guardando…» hasta que la base contesta. */
  const [guardando, setGuardando] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState<ItemCola | null>(null);
  const servicio = sh ? m.servicios.get(sh) : undefined;
  const items = ordenarCola(m.cola.filter((i) => i.servicioHospitalId === sh));
  const dur = (i: ItemCola) => duraciones[i.ref.id] ?? duracionDe(i);

  const juicio = (i: ItemCola): Juicio => {
    if (!i.protocolo.completo)
      return {
        tono: "no",
        falta: true,
        texto: `Protocolo incompleto: ${textoDeFalta(i.protocolo.falta, "sigue", "completarlo")}`,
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
            visto: vistoDeLugar(cambiar),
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
    const visto: LoVistoMesa = {};
    const mandar = (forzar?: boolean) =>
      m.lugares.apartar(i.ref, lugar, duracionMin, {
        nombre: pacienteCorto(i.paciente),
        forzar,
        visto,
      });
    setGuardando(i.ref.id);
    const ok = await m.ejecutar(() => mandar(), {
      exito: `${servicio?.abreviatura ?? ""} · ${sala} · ${fechaNumerica(turno.fecha)}`,
      conForzar: mandar,
    });
    setGuardando(null);
    if (ok) alCerrar();
  };

  // Sin ninguna cola que pueda ir aquí: por qué (nunca un «no hay» mudo).
  const colasDeTodos = m.lectura.servicios.filter(
    (s) => s.opera && m.cola.some((i) => i.servicioHospitalId === s.id),
  );
  const porQueVacia = !m.moderador
    ? m.lectura.miServicioHospitalId
      ? "No hay cirugías pendientes de tu servicio."
      : "Tu servicio no está ligado a uno del hospital; pídelo al moderador."
    : colasDeTodos.length === 0
      ? "No hay cirugías en la cola de ningún servicio."
      : `Esta sala no la usa ${yLista(colasDeTodos.map((s) => s.abreviatura))} ese turno: solo ${
          turno.permitidos
            ? yLista(
                turno.permitidos.map((x) => m.servicios.get(x)?.abreviatura ?? "").filter(Boolean),
              )
            : "los de su lista"
        }. Se cambia en la configuración de la colegiada.`;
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
            zona={m.zona}
            ajeno={pidiendo.servicioHospitalId !== m.lectura.miServicioHospitalId}
            alCambiar={m.refrescar}
            alCancelar={() => setPidiendo(null)}
            alListo={() => {
              const i = pidiendo;
              setPidiendo(null);
              m.refrescar();
              void elegir(i, true);
            }}
          />
        ) : null}
        {!pidiendo && dueno && (clase === "prestado" || clase === "ofrecido") ? (
          <p className="mesa-nota" data-hoja-prestado="">
            <Icono nombre="flecha-derecha" tamano={14} />
            {clase === "prestado"
              ? `Prestado por ${dueno}: el primero que lo aparte se lo queda`
              : `Sala propia de ${dueno}: ofrece sus espacios libres`}
          </p>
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
              <IconoTurnoCompleto activo={completo} n={n} />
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
          <p className="mesa-calma" data-cola-vacia="">
            <Icono nombre={servicio ? "cheque" : "info"} tamano={16} />
            {servicio ? `No hay cirugías pendientes de ${servicio.nombre}.` : porQueVacia}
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
                  {guardando === i.ref.id ? "Guardando…" : j.texto}
                </span>
                {i.suspendida ? (
                  <span className="mesa-eli-n4" data-suspendida="">
                    <TextoSuspendida texto={textoDeSuspendida(i.suspendida)} />
                  </span>
                ) : i.subidaEn ? (
                  <span className="mesa-eli-n4" data-subida="">
                    Subida {momentoCorto(i.subidaEn, m.zona)}
                  </span>
                ) : null}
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
