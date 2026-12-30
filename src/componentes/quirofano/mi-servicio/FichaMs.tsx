"use client";

import { useEffect, useRef, useState } from "react";
import { Boton, Icono, Modal } from "@/componentes/ui";
import { useReleerPantalla } from "@/app/(personal)/_material/useReleerPantalla";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { materialYaPedido, puedeCorregir } from "@/lib/dominio/quirofano/corregir-procedimiento";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { textoColocada, textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import type { CirugiaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { corregirProcedimientoAccion } from "@/lib/servidor/quirofano/programar";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { useCorregirProcedimiento } from "../CorregirProcedimiento";
import { RanuraRequisitos } from "../mesa/RanuraRequisitos";
import { BotonTurnoCompleto, PasoDuracion } from "../mesa/TiempoDeSala";
import { diaCortoTitulo, jornadaDeFecha } from "../mesa/util";
import { useMiServicio } from "./contexto";
import {
  CodigoFichaMs,
  DatosFichaMs,
  FaltaComoSaleMs,
  FaltaIngresarMs,
  MaterialFichaMs,
} from "./DatosFichaMs";
import { HojasQuirurgicasMs } from "./DiaPublicacion";
import { claveTurnoMs, cirugiasDe, duracionCorta } from "./util";

const ESTADO: Record<CirugiaMs["estadoChip"], string> = {
  programada: "Programada",
  operada: "Operada",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};
const ORIGEN: Record<CirugiaMs["origenCola"], string> = {
  piso: "Piso",
  externa: "Consulta externa",
  urgencia: "Urgencia",
};

/**
 * La ficha de una cirugía de Mi servicio: estado, avisos (protocolo incompleto como aviso, sin código,
 * material), procedimiento, complemento, origen, «Subida a la cola», «Programada <cuándo> por
 * <quién>», tiempo de sala (− / +, recalcula), turno completo (si es la única del turno), requisitos,
 * y Mover (por toques), Quitar la fecha (vuelve a la cola), Imprimir hoja y el cierre (cómo terminó,
 * suspender o cancelar). Lo pasado solo se lee.
 */
export function FichaMs({ cirugia: c, alCerrar }: { cirugia: CirugiaMs; alCerrar(): void }) {
  const m = useMiServicio();
  const l = m.lectura!;
  const releerPantalla = useReleerPantalla();
  /** La lista de urgencias viene con la página: su cirujano, sangre y código también salen ahí. */
  const alGuardar = () => {
    m.refrescar();
    if (c.origenCola === "urgencia") releerPantalla();
  };
  const material = (
    <MaterialFichaMs cirugia={c} puede={m.puede} marca={l.generadoEn} alGuardar={m.refrescar} />
  );
  const [duracion, setDuracion] = useState(c.duracionMin);
  /** Lo visto del siguiente toque: tocar «+» dos veces seguidas no choca con uno mismo. */
  const vista = useRef(c.duracionMin);
  // La ficha sigue abierta aunque otra persona cambie el tiempo: no se pierde lo que se está escribiendo.
  const [leida, setLeida] = useState(c.duracionMin);
  if (leida !== c.duracionMin) {
    setLeida(c.duracionMin);
    setDuracion(c.duracionMin);
  }
  useEffect(() => {
    vista.current = c.duracionMin;
  }, [c.duracionMin]);
  const sala = l.salas.find((s) => s.id === c.salaId)?.nombre ?? "Sala";
  const nombre = c.paciente.nombre ?? c.paciente.iniciales;
  const viva = c.estadoChip === "programada";
  const suya = c.servicioHospitalId === l.servicio.id;
  const editable = suya && m.puede && viva && c.fecha >= m.hoy;
  const t = c.turno ? m.turnos.get(claveTurnoMs(c.salaId, c.fecha, c.turno)) : undefined;
  const unica = !!t && cirugiasDe(t).length === 1 && !t.espacios.some((e) => e.prestamo);
  const lugar = c.turno
    ? {
        salaId: c.salaId,
        fecha: c.fecha,
        turno: c.turno,
        espacio: c.espacio ?? 1,
        completo: c.turnoCompleto,
      }
    : null;
  const subida = textoMarca(c.subidaEn, m.zona);
  const colocada = textoColocada(c.colocadaEn, c.colocadaPor, m.zona, "").trim();
  const cambiarDuracion = (v: number) => {
    setDuracion(v);
    const visto = vista.current;
    vista.current = v;
    void m
      .ejecutar({
        op: "duracion",
        programacionId: c.programacionId,
        version: c.version,
        duracionMin: v,
        visto,
      })
      .then((r) => {
        if (r.ok) return;
        const { choque, dejo } = r as { dejo?: boolean } & typeof r;
        // Con la X de la tarjeta sigue lo que se puso; al dejar el de ahora, ese.
        if (choque && !dejo) {
          vista.current = visto;
          return;
        }
        const ahora = choque && choque.tipo !== "egresado" ? choque.datos[0]?.ahora : null;
        const queda = typeof ahora === "number" ? ahora : c.duracionMin;
        vista.current = queda;
        setDuracion(queda);
      });
  };
  const procedimiento = useCorregirProcedimiento({
    cirugia: c,
    puede: suya && puedeCorregir(c, { suya: m.puede, cerrada: !viva }),
    zona: m.zona,
    material: materialYaPedido(c.materialPedido?.estado),
    hoja: c.hojaImpresa,
    diagnostico: c.diagnostico,
    corregir: (d) => corregirProcedimientoAccion(d).catch(fallaDeAccionCallada),
    alGuardar,
  });
  const avisos: string[] = [];
  if (c.protocoloIncompleto.length)
    avisos.push(
      `Protocolo incompleto: ${textoDeFalta(c.protocoloIncompleto, "sigue")}. En tu sala propia queda programada con este aviso; para apartar en la colegiada sí se exige completo.`,
    );
  if (c.horaFija)
    avisos.push("Su hora se puso antes de los espacios: al moverla entra a la cadena.");
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={
        <>
          {`${nombre}${c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}`}
          <BurbujaAlergias alergias={c.alergias} lugar="titulo" />
        </>
      }
      descripcion={`${sala} · ${diaCortoTitulo(c.fecha).toLowerCase()} · ${c.turno ? rotuloTurno(c.turno, jornadaDeFecha(c.fecha)) : "fuera de turno"} · ${textoHoras(c.inicioMin, c.finMin)}`}
      acciones={
        <div className="ms-ficha-acc">
          {editable && c.fecha > m.hoy ? (
            <Boton
              variante="peligro-tintado"
              disabled={m.ocupado}
              data-ms-desprogramar=""
              onClick={() => {
                alCerrar();
                void m.ejecutar(
                  { op: "desprogramar", programacionId: c.programacionId, version: c.version },
                  {
                    exito: `${nombre} volvió a la cola`,
                    deshacer:
                      // Fuera de turno no hay lugar al que regresarla.
                      lugar && (c.ref.tipo === "estancia" || c.ref.tipo === "cirugia")
                        ? {
                            tipo: "desprogramar",
                            programacionId: c.programacionId,
                            ref: { tipo: c.ref.tipo, id: c.ref.id },
                            lugar,
                            duracionMin: c.duracionMin,
                          }
                        : undefined,
                  },
                );
              }}
            >
              Quitar la fecha
            </Boton>
          ) : null}
          {suya && viva ? (
            <HojasQuirurgicasMs
              fecha={c.fecha}
              programacion={c.programacionId}
              disparador={
                <button type="button" className="ms-boton" data-ms-imprimir-hoja="">
                  <Icono nombre="imprimir" tamano={16} />
                  {c.hojaImpresa ? "Reimprimir hoja" : "Imprimir hoja"}
                </button>
              }
            />
          ) : null}
          {suya && viva && c.fecha <= m.hoy ? (
            <EnlaceTransicion
              href={`${RUTA_CIERRE}/${c.cirugiaId}`}
              transicion="avanzar"
              className="ms-boton"
              data-ms-cierre=""
            >
              <Icono nombre="cheque" tamano={16} />
              Cierre
            </EnlaceTransicion>
          ) : null}
          {editable ? (
            <Boton
              data-ms-mover=""
              onClick={() => {
                alCerrar();
                m.tomar({
                  tipo: "mover",
                  cirugia: c,
                  duracionMin: c.duracionMin,
                  completo: c.turnoCompleto,
                });
              }}
            >
              Mover
            </Boton>
          ) : null}
        </div>
      }
    >
      <div className="ms-hoja" data-ms-ficha={c.programacionId}>
        <div className="ms-ficha-est">
          <span className="ms-tag" data-estado={c.estadoChip}>
            {ESTADO[c.estadoChip]}
          </span>
          {c.publicada ? (
            <span className="ms-tag" data-tono="verde">
              Día publicado
            </span>
          ) : null}
        </div>
        {avisos.map((a) => (
          <p key={a} className="ms-aviso" role="note">
            <Icono nombre="atencion" tamano={15} />
            <span>{a}</span>
          </p>
        ))}
        <FaltaComoSaleMs cirugia={c} sinComoSale={m.carga.sinComoSale} />
        <FaltaIngresarMs cirugia={c} sinIngresar={m.carga.sinIngresar} />
        {suya && !viva ? material : null}
        {suya ? (
          <CodigoFichaMs cirugia={c} puede={m.puede && viva} zona={m.zona} alGuardar={alGuardar} />
        ) : null}
        {procedimiento.panel}
        <dl className="ms-dl">
          <dt>Procedimiento</dt>
          <dd>
            <span className="qx-procedimiento">
              <span>
                {c.codigo ? <b className="ms-cod">{c.codigo}</b> : null}
                {c.complemento || "—"}
              </span>
              {procedimiento.boton}
            </span>
            {procedimiento.antes}
          </dd>
          <dt>Origen</dt>
          <dd>
            {ORIGEN[c.origenCola]}
            {c.cama ? ` · cama ${c.cama}` : ""}
          </dd>
          <dt>Subida a la cola</dt>
          <dd>{subida || "—"}</dd>
          <dt>Programada</dt>
          <dd data-ms-colocada="">{colocada || "—"}</dd>
          <dt>{ETIQUETA_TIEMPO_SALA}</dt>
          <dd>
            {editable ? (
              <PasoDuracion valor={duracion} alCambiar={cambiarDuracion} />
            ) : (
              <b>{duracionCorta(c.duracionMin)}</b>
            )}
          </dd>
          {editable && (unica || c.turnoCompleto) && lugar ? (
            <>
              <dt>Turno completo</dt>
              <dd>
                <BotonTurnoCompleto
                  activo={c.turnoCompleto}
                  n={l.reglas.espaciosPorTurno}
                  alCambiar={(v) => {
                    alCerrar();
                    void m.ejecutar(
                      {
                        op: "mover",
                        programacionId: c.programacionId,
                        version: c.version,
                        lugar: { ...lugar, espacio: 1, completo: v },
                      },
                      {
                        exito: v ? "Ahora ocupa el turno completo" : "Ahora ocupa un espacio",
                        deshacer: {
                          tipo: "mover",
                          programacionId: c.programacionId,
                          desde: lugar,
                          hacia: { ...lugar, espacio: 1, completo: v },
                        },
                      },
                    );
                  }}
                />
                {t?.turnoCompleto && !c.turnoCompleto ? (
                  <small className="ms-ficha-lleno">
                    Su tiempo llena el turno: ya cuenta como completo.
                  </small>
                ) : null}
              </dd>
            </>
          ) : null}
        </dl>
        {suya ? (
          <DatosFichaMs
            cirugia={c}
            cirujanos={m.carga.cirujanos}
            editable={editable}
            zona={m.zona}
            alGuardar={alGuardar}
          />
        ) : null}
        {suya && viva ? (
          <>
            <p className="ms-hoja-sub">Material</p>
            {material}
          </>
        ) : null}
        {c.estadoChip === "operada" ? null : (
          <>
            <p className="ms-hoja-sub">Requisitos</p>
            <RanuraRequisitos
              cirugia={c.ref}
              servicioHospitalId={c.servicioHospitalId}
              protocolo={c.protocolo}
              version={c.version}
              soloLectura
              propia={suya}
              paciente={nombre}
              marca={l.generadoEn}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
