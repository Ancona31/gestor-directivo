"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton, Hoja, Icono } from "@/componentes/ui";
import { edicionRequisitos } from "@/lib/dominio/quirofano/mesa/configuracion";
import { permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { BotonTurnoCompleto } from "../TiempoDeSala";
import { CompromisosDeCirugia } from "../compromisos/BotonCompromiso";
import { RequisitosCirugia } from "../requisitos/RequisitosCirugia";
import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  avisosNaranjas,
  horasDe,
  lugarCorto,
  servicioDe,
  textoDuracion,
  textoEstado,
  turnoDe,
} from "./logica";

export type AccionFicha =
  | { tipo: "aceptar"; acepta: boolean }
  | { tipo: "liberar" }
  | { tipo: "duracion"; duracionMin: number }
  /** Correcciones (19-dic): la ya colocada pasa a turno completo o regresa a un espacio. */
  | { tipo: "completo"; completo: boolean };

/**
 * La ficha de una cirugía en el teléfono: dónde y a qué hora, el paciente (completo solo para su
 * servicio y el moderador), el procedimiento, el tiempo de sala, los requisitos y los avisos. Lo
 * suyo: aceptar o no lo propuesto, cambiar la duración y liberar el lugar. El resto, lectura.
 */
export function FichaTelefono({
  cirugia,
  lectura,
  ocupado,
  error,
  alAccion,
  alCerrar,
}: {
  cirugia: CirugiaMesa | null;
  lectura: LecturaMesa;
  ocupado: boolean;
  error: string | null;
  alAccion: (c: CirugiaMesa, a: AccionFicha) => void;
  alCerrar: () => void;
}) {
  const router = useRouter();
  const [dur, setDur] = useState<{ id: string; min: number } | null>(null);
  const c = cirugia;
  const s = c ? servicioDe(lectura, c.servicioHospitalId) : null;
  const mi = lectura.miServicioHospitalId;
  const suya = !!c && !!mi && c.servicioHospitalId === mi;
  const moderador = lectura.rol === "moderador";
  const t = c?.turno ? turnoDe(lectura, c.salaId, c.fecha, c.turno) : null;
  // S4: sin «propio tramo»; lo de un servicio en su sala propia es de solo lectura en la mesa.
  const p = permisosMesa(lectura.fase, lectura.rol, { esSuyo: suya, turnoDeSuServicio: false });
  const deSalaPropia = !!c && !!t?.propiaDe && t.propiaDe === c.servicioHospitalId;
  const dueno = t?.propiaDe ? (servicioDe(lectura, t.propiaDe)?.abreviatura ?? null) : null;
  const junta = lectura.fase === "en_sesion" || lectura.fase === "congelada";
  const congelada = !!c && suya && !moderador && junta && !deSalaPropia;
  const editable = !!c && (moderador || suya) && p.mover && !c.porAutorizar && !deSalaPropia;
  const liberable =
    !!c && (moderador || suya) && p.liberar && c.porAutorizar !== "liberar" && !deSalaPropia;
  const subida = c ? textoMarca(c.subidaEn) : "";
  const colocada = c ? textoMarca(c.colocadaEn) : "";
  const minutos = c && dur?.id === c.programacionId ? dur.min : (c?.duracionMin ?? 0);
  const avisos = c ? avisosNaranjas(c) : [];
  const proponer = !!c && suya && c.aceptacion === "pendiente";
  // «Turno completo» junto al tiempo de sala, como en escritorio (solo antes del cierre).
  const conCompleto = editable && !!t && lectura.fase !== "cerrada";
  const otraEnElTurno =
    !!c &&
    !!t?.espacios.some(
      (e) => e.bloqueo || (e.cirugia && e.cirugia.programacionId !== c.programacionId),
    );
  return (
    <Hoja
      abierto={!!c}
      alCerrar={() => {
        setDur(null);
        alCerrar();
      }}
      titulo={s?.nombre ?? "Cirugía"}
      descripcion={c ? textoEstado(c) : undefined}
      detentes={["media", "completa"]}
      tamano="mediano"
    >
      {c ? (
        <div className="mt-hoja" data-ficha={c.programacionId}>
          {error ? (
            <p className="mt-aviso" data-tono="error" role="alert">
              {error}
            </p>
          ) : null}
          {deSalaPropia || congelada ? (
            <p className="mt-aviso" data-tono="info" data-ficha-motivo="">
              <Icono nombre="candado" tamano={16} />
              <span>
                {congelada
                  ? "Junta abierta: solo los moderadores programan o mueven aquí"
                  : suya
                    ? "Tu sala propia: esta cirugía se cambia en Mi servicio"
                    : `Sala propia de ${dueno}: solo lectura`}
              </span>
            </p>
          ) : null}
          {avisos.length ? (
            <div className="mt-avisos">
              {avisos.map((a) => (
                <p key={a} className="mt-aviso">
                  <Icono nombre="atencion" tamano={16} />
                  <span>{a}</span>
                </p>
              ))}
            </div>
          ) : null}
          <div>
            <p className="mt-dato">
              <span>Lugar</span>
              <span>
                {lugarCorto(lectura, c)}
                {c.turnoCompleto ? " · turno completo" : c.espacio ? ` · espacio ${c.espacio}` : ""}
                {dueno && !deSalaPropia ? ` · espacio de ${dueno}` : ""}
              </span>
            </p>
            {subida ? (
              <p className="mt-dato" data-ficha-subida="">
                <span>Subida</span>
                <span>{subida}</span>
              </p>
            ) : null}
            {colocada ? (
              <p className="mt-dato" data-ficha-colocada="">
                <span>{c.origen === "mi_servicio" ? "Programada" : "Apartada"}</span>
                <span>
                  {colocada}
                  {c.colocadaPor ? ` por ${c.colocadaPor}` : ""}
                </span>
              </p>
            ) : null}
            <p className="mt-dato">
              <span>Horario</span>
              <span>
                {horasDe(c)}
                {c.horaFija ? " · hora puesta en Mi servicio" : ""}
              </span>
            </p>
            <p className="mt-dato">
              <span>Paciente</span>
              <span>
                {c.paciente.nombre ?? c.paciente.iniciales}
                {c.paciente.edad !== null ? ` · ${c.paciente.edad} años` : ""}
                {c.pediatrico ? " · pediátrico" : ""}
              </span>
            </p>
            {c.paciente.nss ? (
              <p className="mt-dato">
                <span>NSS</span>
                <span>{c.paciente.nss}</span>
              </p>
            ) : null}
            <p className="mt-dato">
              <span>Cirugía</span>
              <span>
                {c.codigo ? <span className="mt-cod">{c.codigo}</span> : null}
                {c.complemento || "Sin complemento"}
              </span>
            </p>
            {c.cirujano ? (
              <p className="mt-dato">
                <span>Cirujano</span>
                <span>{c.cirujano}</span>
              </p>
            ) : null}
            <div className="mt-dato">
              <span>{ETIQUETA_TIEMPO_SALA}</span>
              {editable ? (
                <span className="mt-dur">
                  <button
                    type="button"
                    className="mt-ib"
                    aria-label="Quitar 15 minutos"
                    data-pista="−15 min"
                    disabled={ocupado || minutos <= 15}
                    onClick={() =>
                      setDur({ id: c.programacionId, min: Math.max(15, minutos - 15) })
                    }
                  >
                    <Icono nombre="menos" tamano={18} />
                  </button>
                  <b data-duracion={minutos}>{textoDuracion(minutos)}</b>
                  <button
                    type="button"
                    className="mt-ib"
                    aria-label="Agregar 15 minutos"
                    data-pista="+15 min"
                    disabled={ocupado || minutos >= 960}
                    onClick={() =>
                      setDur({ id: c.programacionId, min: Math.min(960, minutos + 15) })
                    }
                  >
                    <Icono nombre="mas" tamano={18} />
                  </button>
                </span>
              ) : (
                <span>{textoDuracion(c.duracionMin)}</span>
              )}
            </div>
            {conCompleto ? (
              <div className="mt-dato" data-ficha-completo="">
                <span />
                <BotonTurnoCompleto
                  activo={c.turnoCompleto}
                  n={lectura.reglas.espaciosPorTurno}
                  deshabilitado={ocupado}
                  motivo={
                    !c.turnoCompleto && otraEnElTurno
                      ? "Solo con el turno vacío: hay otra cirugía en él"
                      : null
                  }
                  alCambiar={(v) => alAccion(c, { tipo: "completo", completo: v })}
                />
              </div>
            ) : null}
          </div>
          <RequisitosCirugia
            cirugia={c.ref}
            protocolo={c.protocolo}
            version={c.version}
            edicion={
              lectura.rol === "apoyo" || lectura.rol === "lector"
                ? undefined
                : edicionRequisitos(lectura, c.servicioHospitalId, c.protocolo)
            }
            alCambiar={() => router.refresh()}
          />
          <CompromisosDeCirugia cirugia={c} lectura={lectura} />
          <div className="mt-acs">
            {editable && minutos !== c.duracionMin ? (
              <Boton
                cargando={ocupado}
                onClick={() => alAccion(c, { tipo: "duracion", duracionMin: minutos })}
              >
                Guardar tiempo de sala
              </Boton>
            ) : null}
            {proponer ? (
              <>
                <Boton
                  variante="gris"
                  disabled={ocupado}
                  onClick={() => alAccion(c, { tipo: "aceptar", acepta: false })}
                >
                  Prefiero otro
                </Boton>
                <Boton
                  cargando={ocupado}
                  onClick={() => alAccion(c, { tipo: "aceptar", acepta: true })}
                >
                  Aceptar
                </Boton>
              </>
            ) : null}
            {liberable ? (
              <Boton
                variante="peligro-tintado"
                disabled={ocupado}
                onClick={() => alAccion(c, { tipo: "liberar" })}
              >
                Liberar el lugar
              </Boton>
            ) : null}
          </div>
          {p.extemporaneo && suya ? (
            <p className="mt-l3">La junta ya se cerró: lo que cambies queda por autorizar.</p>
          ) : null}
        </div>
      ) : null}
    </Hoja>
  );
}
