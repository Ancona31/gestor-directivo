"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Boton, Hoja, Icono, Interruptor, type NombreIcono } from "@/componentes/ui";
import { edicionRequisitos } from "@/lib/dominio/quirofano/mesa/configuracion";
import { puedeLevantar } from "@/lib/dominio/quirofano/mesa/junta";
import { enFecha, permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { puedeCorregir } from "@/lib/dominio/quirofano/corregir-procedimiento";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { corregirProcedimientoAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { BurbujaAlergias } from "../../alergias/BurbujaAlergias";
import { useCorregirProcedimiento } from "../../CorregirProcedimiento";
import { CompromisosDeCirugia } from "../compromisos/BotonCompromiso";
import { HojaCompromiso } from "../compromisos/HojaCompromiso";
import { RequisitosCirugia } from "../requisitos/RequisitosCirugia";
import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { MOTIVO_JUNTA, puedeMover } from "../util";
import {
  avisosNaranjas,
  horasDe,
  lugarCorto,
  servicioDe,
  textoDuracion,
  textoEstado,
  turnoDe,
} from "./logica";
import { EnPantallaGrande, estiloDeServicio, quienEs } from "./piezas";

export type AccionFicha =
  | { tipo: "aceptar"; acepta: boolean }
  | { tipo: "liberar" }
  /** La toma para ponerla en otro lugar con un toque (lo mismo que arrastrarla). */
  | { tipo: "mover" }
  /** «Pedir este lugar» (jefe, en la carga, la de otro servicio). */
  | { tipo: "pedir" }
  | { tipo: "duracion"; duracionMin: number }
  /** Correcciones (19-dic): la ya colocada pasa a turno completo o regresa a un espacio. */
  | { tipo: "completo"; completo: boolean };

function Accion({
  icono,
  texto,
  principal = false,
  deshabilitado,
  alTocar,
}: {
  icono: NombreIcono;
  texto: string;
  principal?: boolean;
  deshabilitado: boolean;
  alTocar: () => void;
}) {
  return (
    <button
      type="button"
      className="mt-acc-b"
      data-principal={principal ? "" : undefined}
      disabled={deshabilitado}
      onClick={alTocar}
    >
      <Icono nombre={icono} tamano={21} />
      {texto}
    </button>
  );
}

/**
 * La ficha de una cirugía en el teléfono (maqueta de celular, 22-dic): primero quién, dónde y qué
 * cirugía; luego lo que se puede hacer («Mover», «A la cola», «Compromiso», «Pedir este lugar») y su
 * tiempo de sala; el protocolo en pastillas y lo demás en «Más datos». El nombre completo, solo para
 * su servicio y el moderador (lo da la base).
 */
export function FichaTelefono({
  cirugia,
  lectura: completa,
  zona,
  hoy,
  ocupado,
  error,
  alAccion,
  alCerrar,
}: {
  cirugia: CirugiaMesa | null;
  lectura: LecturaMesa;
  zona: string;
  hoy: string;
  ocupado: boolean;
  error: string | null;
  alAccion: (c: CirugiaMesa, a: AccionFicha) => void;
  alCerrar: () => void;
}) {
  const lectura = cirugia ? enFecha(completa, cirugia.fecha) : completa;
  const router = useRouter();
  const [dur, setDur] = useState<{ id: string; min: number } | null>(null);
  const [mas, setMas] = useState(false);
  const [compromiso, setCompromiso] = useState(false);
  const c = cirugia;
  const s = c ? servicioDe(lectura, c.servicioHospitalId) : null;
  const mi = lectura.miServicioHospitalId;
  const suya = !!c && !!mi && c.servicioHospitalId === mi;
  const moderador = lectura.rol === "moderador";
  const t = c?.turno ? turnoDe(lectura, c.salaId, c.fecha, c.turno) : null;
  // Ya operada, su lugar tampoco se cambia aunque sea de hoy.
  const pasada = !!c && (c.fecha < hoy || !!c.operada);
  const cerrada = lectura.fase === "cerrada";
  // S4: sin «propio tramo»; lo de un servicio en su sala propia es de solo lectura en la mesa.
  const p = permisosMesa(lectura.fase, lectura.rol, { esSuyo: suya, turnoDeSuServicio: false });
  const deSalaPropia = !!c && !!t?.propiaDe && t.propiaDe === c.servicioHospitalId;
  const dueno = t?.propiaDe ? (servicioDe(lectura, t.propiaDe)?.abreviatura ?? null) : null;
  const junta = lectura.fase === "en_sesion" || lectura.fase === "congelada";
  const congelada = !!c && suya && !moderador && junta && !deSalaPropia && !pasada;
  const editable =
    !!c && !pasada && (moderador || suya) && p.mover && !c.porAutorizar && !deSalaPropia;
  // Después del cierre el jefe no cambia el tiempo de sala (la base tampoco lo deja).
  const conDuracion = editable && (!cerrada || moderador);
  const mueve = !!c && puedeMover(lectura, c, t ?? undefined, hoy);
  const liberable =
    !!c && !pasada && (moderador || suya) && p.liberar && !c.porAutorizar && !deSalaPropia;
  const pide = !!c && !pasada && p.pedir && !!mi && !suya && !deSalaPropia && !c.porAutorizar;
  const levanta = !!c && puedeLevantar(lectura);
  const sinDecidir =
    moderador &&
    !!c &&
    !pasada &&
    !cerrada &&
    (!c.protocolo.completo || c.aceptacion === "desacuerdo");
  const procedimiento = useCorregirProcedimiento({
    cirugia: c,
    puede:
      !!c &&
      !deSalaPropia &&
      (moderador || lectura.rol === "jefe") &&
      puedeCorregir(c, { suya, cerrada: c.operada === true }),
    zona,
    material: c?.revisar?.material === true,
    hoja: c?.revisar?.hoja === true,
    corregir: (d) => corregirProcedimientoAccion(d).catch(fallaDeAccionCallada),
    alGuardar: () => router.refresh(),
  });
  const subida = c ? textoMarca(c.subidaEn, zona) : "";
  const colocada = c ? textoMarca(c.colocadaEn, zona) : "";
  const minutos = c && dur?.id === c.programacionId ? dur.min : (c?.duracionMin ?? 0);
  const avisos = c ? avisosNaranjas(c) : [];
  const proponer = !!c && !c.operada && suya && c.aceptacion === "pendiente";
  // «Turno completo» junto al tiempo de sala, como en escritorio (solo antes del cierre).
  const conCompleto = editable && !!t && !cerrada;
  const otraEnElTurno =
    !!c &&
    !!t?.espacios.some(
      (e) => e.bloqueo || (e.cirugia && e.cirugia.programacionId !== c.programacionId),
    );
  const datos: [string, ReactNode, string?][] = c
    ? [
        ["Paciente", quienEs(c.paciente, true) + (c.pediatrico ? " · pediátrico" : "")],
        ...(c.paciente.nss ? ([["NSS", c.paciente.nss]] as [string, string][]) : []),
        [
          "Lugar",
          `${lugarCorto(lectura, c)}${c.turnoCompleto ? " · turno completo" : c.espacio ? ` · espacio ${c.espacio}` : ""}${dueno && !deSalaPropia ? ` · espacio de ${dueno}` : ""}`,
        ],
        ["Horario", `${horasDe(c)}${c.horaFija ? " · hora puesta en Mi servicio" : ""}`],
        ...(c.cirujano ? ([["Cirujano", c.cirujano]] as [string, string][]) : []),
        ...(subida ? ([["Subida", subida, "subida"]] as [string, string, string][]) : []),
        ...(colocada
          ? ([
              [
                c.origen === "mi_servicio" ? "Programada" : "Apartada",
                `${colocada}${c.colocadaPor ? ` por ${c.colocadaPor}` : ""}`,
                "colocada",
              ],
            ] as [string, string, string][])
          : []),
      ]
    : [];
  return (
    <>
      <Hoja
        abierto={!!c}
        alCerrar={() => {
          setDur(null);
          setMas(false);
          setCompromiso(false);
          alCerrar();
        }}
        titulo={
          c ? (
            <>
              {quienEs(c.paciente, true)}
              <BurbujaAlergias alergias={c.alergias} lugar="titulo" />
            </>
          ) : (
            "Cirugía"
          )
        }
        descripcion={c ? `${lugarCorto(lectura, c)} · ${horasDe(c)}` : undefined}
        estiloTitulo="grande"
        detentes={["completa"]}
        tamano="mediano"
      >
        {c ? (
          <div className="mt-hoja" data-ficha={c.programacionId}>
            {error ? (
              <p className="mt-aviso" data-tono="error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="mt-pils">
              <span className="mt-pil" data-servicio="" style={estiloDeServicio(s)}>
                {s?.nombre ?? "Servicio"}
              </span>
              <span className="mt-pil" data-estado={c.porAutorizar ? "por_autorizar" : c.estado}>
                {textoEstado(c)}
              </span>
            </div>
            <div className="mt-cirugia">
              <div className="qx-procedimiento">
                <span>
                  <b>{c.complemento || "Sin complemento"}</b>
                  {c.codigo ? <span className="mt-cod"> {c.codigo}</span> : null}
                </span>
                {procedimiento.boton}
              </div>
              {procedimiento.antes}
            </div>
            {procedimiento.panel}
            {deSalaPropia || congelada ? (
              <p className="mt-aviso" data-tono="info" data-ficha-motivo="">
                <Icono nombre="candado" tamano={16} />
                <span>
                  {congelada
                    ? MOTIVO_JUNTA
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
            {proponer ? (
              <div className="mt-acs">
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
              </div>
            ) : null}
            {mueve || liberable || levanta || pide ? (
              <div className="mt-acc" role="group" aria-label="Qué hacer">
                {mueve ? (
                  <Accion
                    icono="asa"
                    texto="Mover"
                    principal
                    deshabilitado={ocupado}
                    alTocar={() => alAccion(c, { tipo: "mover" })}
                  />
                ) : null}
                {pide ? (
                  <Accion
                    icono="persona-mas"
                    texto="Pedir este lugar"
                    principal
                    deshabilitado={ocupado}
                    alTocar={() => alAccion(c, { tipo: "pedir" })}
                  />
                ) : null}
                {levanta ? (
                  <Accion
                    icono="gota"
                    texto="Compromiso"
                    deshabilitado={ocupado}
                    alTocar={() => setCompromiso(true)}
                  />
                ) : null}
                {liberable ? (
                  <Accion
                    icono="deshacer"
                    texto="A la cola"
                    deshabilitado={ocupado}
                    alTocar={() => alAccion(c, { tipo: "liberar" })}
                  />
                ) : null}
              </div>
            ) : null}
            {p.extemporaneo && suya && !pasada ? (
              <p className="mt-nota">La junta ya se cerró: lo que cambies queda por autorizar.</p>
            ) : null}
            {sinDecidir ? (
              <EnPantallaGrande>
                {c.protocolo.completo
                  ? "Su jefe prefiere otro lugar: muévela aquí, o déjala en pantalla grande."
                  : "Ya no está lista: en pantalla grande decides si se queda, se cambia o se libera."}
              </EnPantallaGrande>
            ) : null}
            <div className="mt-rens">
              <div className="mt-ren" data-quieta="">
                <span className="mt-ren-t">{ETIQUETA_TIEMPO_SALA}</span>
                {conDuracion ? (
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
                  <span className="mt-ren-v">{textoDuracion(c.duracionMin)}</span>
                )}
              </div>
              {conDuracion && minutos !== c.duracionMin ? (
                <div className="mt-ren" data-quieta="">
                  <Boton
                    ancho="completo"
                    cargando={ocupado}
                    onClick={() => alAccion(c, { tipo: "duracion", duracionMin: minutos })}
                  >
                    Guardar tiempo de sala
                  </Boton>
                </div>
              ) : null}
              {conCompleto ? (
                <div className="mt-ren" data-quieta="" data-ficha-completo="">
                  <Interruptor
                    className="flex-1"
                    etiqueta="Turno completo"
                    descripcion={
                      !c.turnoCompleto && otraEnElTurno
                        ? "Solo con el turno vacío: hay otra cirugía en él"
                        : undefined
                    }
                    checked={c.turnoCompleto}
                    disabled={ocupado || (!c.turnoCompleto && otraEnElTurno)}
                    onChange={(e) =>
                      alAccion(c, { tipo: "completo", completo: e.currentTarget.checked })
                    }
                  />
                </div>
              ) : null}
            </div>
            {c.operada ? null : (
              <RequisitosCirugia
                cirugia={c.ref}
                protocolo={c.protocolo}
                version={c.version}
                zona={zona}
                compacto
                edicion={
                  lectura.rol === "apoyo" || lectura.rol === "lector"
                    ? undefined
                    : edicionRequisitos(lectura, c.servicioHospitalId, c.protocolo)
                }
                propia={
                  suya
                    ? {
                        paciente: quienEs(c.paciente, true),
                        marca: lectura.generadoEn,
                        pedir: pasada
                          ? undefined
                          : {
                              operacion: c.complemento,
                              cie9: c.codigo,
                              alCambiar: () => router.refresh(),
                            },
                      }
                    : undefined
                }
                alCambiar={() => router.refresh()}
              />
            )}
            <div className="mt-rens">
              <button
                type="button"
                className="mt-ren"
                aria-expanded={mas}
                onClick={() => setMas((v) => !v)}
                data-mas-datos=""
              >
                <span className="mt-ren-t">Más datos</span>
                <Icono nombre={mas ? "chevron-arriba" : "chevron-abajo"} tamano={17} />
              </button>
              {mas ? (
                <dl className="mt-datos">
                  {datos.map(([k, v, marca]) => (
                    <div key={k} {...(marca ? { [`data-ficha-${marca}`]: "" } : {})}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
            <CompromisosDeCirugia cirugia={c} lectura={lectura} />
          </div>
        ) : null}
      </Hoja>
      {c && compromiso ? (
        <HojaCompromiso cirugia={c} lectura={lectura} alCerrar={() => setCompromiso(false)} />
      ) : null}
    </>
  );
}
