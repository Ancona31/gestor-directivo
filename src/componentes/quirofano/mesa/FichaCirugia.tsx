"use client";

import type { LoVistoMesa } from "./useLugaresMesa";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Alerta, Boton, clasesBoton, Icono, Modal, useZona } from "@/componentes/ui";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { vistoDeLugar } from "@/lib/dominio/quirofano/lugar";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { enFecha, permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  decidirDesacuerdoAccion,
  decidirNoListoAccion,
  responderPropuestaAccion,
} from "@/lib/servidor/quirofano/mesa/mesa";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { puedeCorregir } from "@/lib/dominio/quirofano/corregir-procedimiento";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { corregirProcedimientoAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { useCorregirProcedimiento } from "../CorregirProcedimiento";
import { AccionesExtemporaneas } from "./autorizar/AccionesExtemporaneas";
import { ChipServicio } from "./ChipServicio";
import { CompromisosDeCirugia } from "./compromisos/BotonCompromiso";
import { useMesaOpcional } from "./contexto";
import { BotonTurnoCompleto, PasoDuracion } from "./TiempoDeSala";
import { RanuraRequisitos } from "./RanuraRequisitos";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import {
  claveTurno,
  duracionTexto,
  enlaceMiServicio,
  fechaNumerica,
  MOTIVO_JUNTA,
  pacienteCorto,
  puedeMover,
  siglasDueno,
} from "./util";

export interface PropsFichaCirugia {
  cirugia: CirugiaMesa;
  lectura: LecturaMesa;
  alCerrar(): void;
}

const ESTADO: Record<CirugiaMesa["estado"], string> = {
  apartado: "Apartada sin confirmar",
  propuesto: "Propuesta del moderador",
  confirmado: "Confirmada",
  por_autorizar: "Por autorizar",
};

/**
 * La ficha de una cirugía de la mesa: paciente (iniciales, o nombre y NSS para el moderador y su
 * servicio), código + complemento, lugar, tiempo de sala, horario con minuto 59, requisitos, avisos
 * y lo que se puede hacer con ella según la fase y quién mira. Monta los requisitos (P5), los
 * compromisos de la cirugía (P3) y, con la junta cerrada, las acciones extemporáneas (P4: lo que el
 * jefe cambie queda por autorizar; el lugar anterior se guarda).
 */
export function FichaCirugia({ cirugia: c, lectura: completa, alCerrar }: PropsFichaCirugia) {
  const lectura = enFecha(completa, c.fecha);
  const m = useMesaOpcional();
  const zona = useZona();
  const [confirmarLiberar, setConfirmarLiberar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duracion, setDuracion] = useState(c.duracionMin);
  const s = lectura.servicios.find((x) => x.id === c.servicioHospitalId);
  const sala = lectura.salas.find((x) => x.id === c.salaId)?.nombre ?? "Sala";
  const t = c.turno ? m?.turnos.get(claveTurno(c.salaId, c.fecha, c.turno)) : undefined;
  const n = lectura.reglas.espaciosPorTurno;
  const mi = lectura.miServicioHospitalId;
  const esSuyo = !!mi && mi === c.servicioHospitalId;
  const moderador = lectura.rol === "moderador";
  // S4: ya no hay «propio tramo» en la mesa (lo propio se hace en «Mi servicio»).
  const permisos = permisosMesa(lectura.fase, lectura.rol, {
    esSuyo: esSuyo || moderador,
    turnoDeSuServicio: false,
  });
  // Ya operada, su lugar tampoco se cambia aunque sea de hoy.
  const pasado = !!m && (c.fecha < m.hoy || !!c.operada);
  // S4: la cirugía de un servicio en SU sala propia es de solo lectura en la mesa.
  const dueno = t ? siglasDueno(lectura, t) : null;
  const deSalaPropia = !!t?.propiaDe && t.propiaDe === c.servicioHospitalId;
  const enPrestado = !!dueno && !deSalaPropia;
  const junta = lectura.fase === "en_sesion" || lectura.fase === "congelada";
  const puedeEditar = !!m && !pasado && c.estado !== "por_autorizar" && !deSalaPropia;
  const ejecutar = m?.ejecutar;
  // Con la junta cerrada, mover y liberar van por las acciones extemporáneas (P4).
  const cerrada = lectura.fase === "cerrada";

  const lugar = c.turno
    ? `${sala} · ${fechaNumerica(c.fecha)} · ${rotuloTurno(c.turno, t?.jornada ?? "entre_semana")} · ${
        c.turnoCompleto
          ? "turno completo"
          : c.espacio && c.espacio > n
            ? `espacio extra (${c.espacio})`
            : `espacio ${c.espacio} de ${n}`
      }`
    : `${sala} · ${fechaNumerica(c.fecha)} · fuera de turno`;

  const avisos: { titulo: string; texto: string }[] = [];
  if (!c.protocolo.completo)
    avisos.push({
      titulo: "Ya no está lista",
      texto: textoDeFalta(c.protocolo.falta),
    });
  if (c.protocolo.material === "sin_confirmar")
    avisos.push({
      titulo: "Material sin confirmar",
      texto: "Pide material que aún no se confirma",
    });
  if (c.forzada && t)
    avisos.push({
      titulo: "Puede no caber en el turno",
      texto: `Terminaría a las ${hhmm(c.finMin - 1)}; el turno se aprovecha hasta las ${hhmm(t.horario.F)} (${duracionTexto(Math.max(0, c.finMin - t.horario.F))} de más)`,
    });
  const mismo = (x: string, y: string) =>
    x.toLowerCase().includes(y.toLowerCase()) || y.toLowerCase().includes(x.toLowerCase());
  for (const a of c.avisos)
    if (!avisos.some((x) => mismo(x.titulo, a) || mismo(x.texto, a)))
      avisos.push({ titulo: a, texto: "" });

  const correr = async (f: Parameters<NonNullable<typeof ejecutar>>[0], exito: string) => {
    if (!ejecutar) return;
    setError(null);
    if (await ejecutar(f, { exito, alFallar: setError })) alCerrar();
  };

  const acciones: ReactNode[] = [];
  let nota: string | null = null;
  if (m && puedeEditar) {
    if (moderador && !c.protocolo.completo) {
      nota = "Ya no está lista: decide";
      acciones.push(
        <Boton
          key="queda"
          variante="gris"
          onClick={() =>
            void correr(
              () =>
                decidirNoListoAccion({
                  programacionId: c.programacionId,
                  decision: "se_queda",
                  visto: vistoDeLugar(c),
                }),
              "Se queda en su lugar",
            )
          }
        >
          Se queda
        </Boton>,
        <Boton
          key="cambiar"
          variante="gris"
          onClick={() => m.abrir({ tipo: "cambiar", cirugia: c })}
        >
          Cambiar por otra
        </Boton>,
        <Boton
          key="lib"
          variante="gris"
          onClick={() =>
            void correr(
              () =>
                decidirNoListoAccion({
                  programacionId: c.programacionId,
                  decision: "liberar",
                  visto: vistoDeLugar(c),
                }),
              "Espacio liberado",
            )
          }
        >
          Liberar
        </Boton>,
      );
    } else {
      if (moderador && c.aceptacion === "desacuerdo") {
        nota = `${s?.abreviatura ?? "El jefe"} prefiere otro lugar: decide`;
        acciones.push(
          <Boton
            key="dejar"
            variante="gris"
            onClick={() =>
              void correr(
                () => decidirDesacuerdoAccion({ programacionId: c.programacionId }),
                "Se queda aquí; queda en el acta",
              )
            }
          >
            Dejar aquí
          </Boton>,
        );
      }
      if (!moderador && esSuyo && c.aceptacion === "pendiente") {
        nota = "El moderador te la propone aquí";
        acciones.push(
          <Boton
            key="otro"
            variante="gris"
            onClick={() =>
              void correr(
                () => responderPropuestaAccion({ programacionId: c.programacionId, acepta: false }),
                "Le avisamos al moderador",
              )
            }
          >
            Prefiero otro
          </Boton>,
          <Boton
            key="acepto"
            onClick={() =>
              void correr(
                () => responderPropuestaAccion({ programacionId: c.programacionId, acepta: true }),
                "Aceptada",
              )
            }
          >
            Aceptar
          </Boton>,
        );
      }
      if (permisos.pedir && !esSuyo && !moderador)
        acciones.push(
          <Boton
            key="pedir"
            icono="persona-mas"
            onClick={() => m.abrir({ tipo: "pedir", cirugia: c })}
          >
            Pedir este lugar
          </Boton>,
        );
      if ((esSuyo || moderador) && permisos.liberar && !cerrada)
        acciones.push(
          <Boton key="liberar" variante="gris" onClick={() => setConfirmarLiberar(true)}>
            Liberar espacio
          </Boton>,
        );
      if (puedeMover(lectura, c, t, m.hoy) && !cerrada)
        acciones.push(
          <Boton
            key="mover"
            icono="asa"
            onClick={() => {
              m.tomar({ tipo: "mover", cirugia: c, completo: false });
              alCerrar();
            }}
          >
            Mover
          </Boton>,
        );
    }
  }
  if (c.estado === "por_autorizar" && !cerrada) nota = "Por autorizar: lo decide el moderador";
  // Junta abierta: el jefe ve lo suyo congelado, con el motivo (S4).
  if (!nota && m && !pasado && !moderador && esSuyo && junta && !deSalaPropia) nota = MOTIVO_JUNTA;
  if (deSalaPropia && !pasado) {
    nota =
      esSuyo || mi === t?.propiaDe
        ? "Tu sala propia: esta cirugía se cambia en Mi servicio"
        : `Sala propia de ${dueno}: solo lectura`;
    if (esSuyo)
      acciones.push(
        <Link key="ms" className={clasesBoton({})} href={enlaceMiServicio(c.fecha)}>
          Abrir en Mi servicio
        </Link>,
      );
  }
  const procedimiento = useCorregirProcedimiento({
    cirugia: c,
    puede:
      !!m &&
      !deSalaPropia &&
      (moderador || lectura.rol === "jefe") &&
      puedeCorregir(c, { suya: esSuyo, cerrada: c.operada === true }),
    zona,
    material: c.revisar?.material === true,
    hoja: c.revisar?.hoja === true,
    corregir: (d) => corregirProcedimientoAccion(d).catch(fallaDeAccionCallada),
    alGuardar: () => m?.refrescar(),
  });
  const subida = textoMarca(c.subidaEn, zona);
  const colocada = textoMarca(c.colocadaEn, zona);
  // Después del cierre el jefe no cambia la duración (P0); el moderador sí.
  const puedeDuracion =
    m && puedeEditar && (esSuyo || moderador) && permisos.mover && (!cerrada || moderador);

  // «Turno completo» junto al tiempo de sala (correcciones de Ángel, 19-dic): convierte la ya
  // colocada en turno completo (solo si es la única del turno) o la regresa a un espacio. Es mover
  // al mismo turno: la base vuelve a revisar todo (y después del cierre va por las extemporáneas).
  const puedeCompleto =
    !!m && puedeEditar && (esSuyo || moderador) && permisos.mover && !cerrada && !!c.turno && !!t;
  const otraEnElTurno = !!t?.espacios.some(
    (e) => e.bloqueo || (e.cirugia && e.cirugia.programacionId !== c.programacionId),
  );
  const motivoCompleto =
    !c.turnoCompleto && otraEnElTurno ? "Solo con el turno vacío: hay otra cirugía en él" : null;
  const cambiarCompleto = async (v: boolean) => {
    if (!ejecutar || !c.turno) return;
    const lugar = { salaId: c.salaId, fecha: c.fecha, turno: c.turno, espacio: 1, completo: v };
    const visto: LoVistoMesa = {};
    const mandar = (forzar?: boolean) =>
      m!.lugares.mover(c, lugar, { nombre: pacienteCorto(c.paciente), forzar, visto });
    const ok = await ejecutar(() => mandar(), {
      exito: v ? "Ocupa el turno completo" : "Vuelve a un espacio",
      conForzar: mandar,
    });
    if (ok) alCerrar();
  };

  const guardarDuracion = async () => {
    if (!ejecutar || duracion === c.duracionMin) return;
    const visto: LoVistoMesa = {};
    const mandar = (forzar?: boolean) =>
      m!.lugares.tiempo(c, duracion, { nombre: pacienteCorto(c.paciente), forzar, visto });
    let choco = false;
    const ok = await ejecutar(() => mandar(), {
      exito: `Tiempo de sala: ${duracionTexto(duracion)}`,
      conForzar: mandar,
      alChocar: (choque, dejo) => {
        choco = true;
        // Con la X sigue lo que se puso; al dejar el de ahora, ese.
        const ahora = dejo && choque.tipo !== "egresado" ? choque.datos[0]?.ahora : null;
        if (typeof ahora === "number") setDuracion(ahora);
      },
    });
    if (!ok && !choco) setDuracion(c.duracionMin);
  };

  return (
    <>
      <Modal
        abierto
        alCerrar={alCerrar}
        titulo={
          <span className="mesa-ficha-tit">
            {s ? <ChipServicio servicio={s} estado={c.estado} tamano="semana" /> : null}
            <span>{c.complemento || "Cirugía"}</span>
          </span>
        }
        descripcion={ESTADO[c.estado]}
        acciones={
          acciones.length || nota || error ? (
            <div className="mesa-ficha-pie">
              {error ? (
                <p role="alert" className="text-pie font-medium text-rojo-texto">
                  {error}
                </p>
              ) : null}
              {nota ? <p className="mesa-nota">{nota}</p> : null}
              {acciones.length ? <div className="mesa-ficha-botones">{acciones}</div> : null}
            </div>
          ) : undefined
        }
      >
        <div className="mesa-hoja" data-mesa-hoja="ficha">
          {procedimiento.panel}
          <dl className="mesa-dl">
            <dt>Paciente</dt>
            <dd>
              <b>{pacienteCorto({ ...c.paciente, edad: null }, true)}</b>
              {c.paciente.edad !== null ? ` · ${c.paciente.edad} años` : ""}
              {c.paciente.nss ? ` · NSS ${c.paciente.nss}` : ""}
              {c.pediatrico ? (
                <i className="mesa-glifo" data-mesa-pista="Pediátrico">
                  P
                </i>
              ) : null}
              <BurbujaAlergias alergias={c.alergias} lugar="titulo" />
            </dd>
            <dt>Procedimiento</dt>
            <dd>
              <span className="qx-procedimiento">
                <span>
                  {c.codigo ? <span className="mesa-cod">{c.codigo}</span> : null}
                  {c.complemento}
                </span>
                {procedimiento.boton}
              </span>
              {procedimiento.antes}
            </dd>
            <dt>Lugar</dt>
            <dd>
              {lugar}
              {enPrestado ? (
                <small className="mesa-dd-nota" data-ficha-prestado="">
                  Espacio de {dueno}, prestado a la mesa
                </small>
              ) : null}
            </dd>
            {subida ? (
              <>
                <dt>Subida</dt>
                <dd data-ficha-subida="">{subida}</dd>
              </>
            ) : null}
            {colocada ? (
              <>
                <dt>{c.origen === "mi_servicio" ? "Programada" : "Apartada"}</dt>
                <dd data-ficha-colocada="">
                  {colocada}
                  {c.colocadaPor ? ` por ${c.colocadaPor}` : ""}
                </dd>
              </>
            ) : null}
            {c.forzada ? (
              <>
                <dt>Nota</dt>
                <dd>El moderador la programó aunque se pasa del aprovechable</dd>
              </>
            ) : null}
            <dt>{ETIQUETA_TIEMPO_SALA}</dt>
            <dd>
              <span className="mesa-dur-edita">
                {puedeDuracion ? (
                  <PasoDuracion valor={duracion} alCambiar={setDuracion} />
                ) : (
                  <b>{duracionTexto(c.duracionMin)}</b>
                )}
                {puedeDuracion && duracion !== c.duracionMin ? (
                  <Boton
                    tamano="compacto"
                    onClick={() => void guardarDuracion()}
                    disabled={m?.ocupado}
                  >
                    Guardar
                  </Boton>
                ) : null}
                {puedeCompleto ? (
                  <BotonTurnoCompleto
                    activo={c.turnoCompleto}
                    alCambiar={(v) => void cambiarCompleto(v)}
                    n={n}
                    motivo={motivoCompleto}
                    deshabilitado={m?.ocupado}
                  />
                ) : null}
              </span>
              <small className="mesa-dd-nota">Entrada, anestesia, cirugía, salida y aseo</small>
            </dd>
            <dt>Horario</dt>
            <dd>
              <b className="tabular-nums">{textoHoras(c.inicioMin, c.finMin)}</b>
              {c.horaFija ? (
                <small className="mesa-dd-nota">Hora puesta en Mi servicio</small>
              ) : null}
            </dd>
            {c.cirujano ? (
              <>
                <dt>Cirujano</dt>
                <dd>{c.cirujano}</dd>
              </>
            ) : null}
          </dl>
          {c.operada ? null : (
            <RanuraRequisitos
              cirugia={c.ref}
              servicioHospitalId={c.servicioHospitalId}
              protocolo={c.protocolo}
              version={c.version}
              soloLectura={pasado}
              paciente={pacienteCorto(c.paciente, true)}
              operacion={c.complemento}
              cie9={c.codigo}
            />
          )}
          {avisos.length ? (
            <section className="mesa-avisos" aria-label="Avisos">
              <h3>Avisos</h3>
              {avisos.map((a) => (
                <div key={a.titulo} className="mesa-aviso">
                  <Icono nombre="atencion" tamano={18} />
                  <span>
                    <b>{a.titulo}</b>
                    {a.texto ? <small>{a.texto}</small> : null}
                  </span>
                </div>
              ))}
            </section>
          ) : null}
          {m && cerrada && !pasado && !deSalaPropia ? (
            <AccionesExtemporaneas
              cirugia={c}
              lectura={lectura}
              alMover={
                c.turno
                  ? () => {
                      m.tomar({ tipo: "mover", cirugia: c, completo: false });
                      alCerrar();
                    }
                  : undefined
              }
              alTerminar={alCerrar}
            />
          ) : null}
          <CompromisosDeCirugia cirugia={c} lectura={lectura} />
        </div>
      </Modal>
      <Alerta
        abierto={confirmarLiberar}
        alCerrar={() => setConfirmarLiberar(false)}
        titulo="¿Liberar el espacio?"
        mensaje={`${pacienteCorto(c.paciente)} vuelve a la cola de ${s?.nombre ?? "su servicio"}.${permisos.extemporaneo ? " Queda por autorizar." : ""}`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarLiberar(false) },
          {
            etiqueta: "Liberar",
            estilo: "destructiva",
            alElegir: () => {
              setConfirmarLiberar(false);
              void correr(
                () => m!.lugares.liberar(c, { nombre: pacienteCorto(c.paciente) }),
                permisos.extemporaneo ? "Pedido: queda por autorizar" : "Espacio liberado",
              );
            },
          },
        ]}
      />
    </>
  );
}
