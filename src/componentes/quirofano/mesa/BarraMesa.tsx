"use client";

import type { ReactNode } from "react";
import { libresEnLaMesa } from "@/lib/dominio/quirofano/mesa/contadores";
import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_CONFIGURACION_MESA_COLEGIADA } from "@/lib/navegacion/configuracion";
import { abrevTurno, rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import type { FaseMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { veLasCirugias } from "./CirugiasSemana";
import { useMesa } from "./contexto";
import { BotonPresentes } from "./junta/BotonPresentes";
import { PASOS_JUNTA, enJunta } from "./PanelModerador";
import { libresDelDia } from "./VistaSemana";
import { TURNOS_MESA, fechaTitulo, momentoCorto, plural, rangoSemana, tituloDelMes } from "./util";

export type VistaMesaUi = "semana" | "dia" | "mes" | "todos" | "compromisos";

function textoFase(fase: FaseMesa, junta: string | null): string {
  switch (fase) {
    case "carga":
      return junta ? `Carga · junta ${junta}` : "Carga";
    case "en_sesion":
      return "En junta";
    case "congelada":
      return "Junta por cerrar";
    case "cerrada":
      return "Junta cerrada";
    case "pausada":
      return "Colegiada en pausa";
    case "por_abrir":
      return "Carga por abrir";
    default:
      return "Sin colegiada esta semana";
  }
}

/**
 * La barra de arriba: «Colegiada», el momento del ciclo, los pasos de la junta, los presentes (P3:
 * bolitas y su hoja, solo el moderador la abre), la programación oficial (P4, moderadores) y el
 * acceso a la configuración de la mesa (P5, moderadores).
 */
export function EncabezadoMesa({
  paso,
  alPaso,
  inicio,
  fin,
  rutaConfiguracion = RUTA_CONFIGURACION_MESA_COLEGIADA,
  rutaAnteriores,
}: {
  paso: number;
  alPaso(n: number): void;
  inicio?: ReactNode;
  fin?: ReactNode;
  /** A dónde lleva el engrane (con jefatura, Configuración › Quirófano › Colegiada). */
  rutaConfiguracion?: string;
  /** Las copias guardadas de las colegiadas, según por dónde se entró. */
  rutaAnteriores: string;
}) {
  const m = useMesa();
  const { fase, ciclo } = m.lectura;
  const junta = ciclo ? momentoCorto(ciclo.juntaEn, m.zona) : null;
  const viva = fase === "carga" || fase === "en_sesion";
  const mi = m.lectura.miServicioHospitalId
    ? m.servicios.get(m.lectura.miServicioHospitalId)
    : null;
  return (
    <header className="mesa-tb">
      {inicio}
      <h1>Colegiada</h1>
      <span className="mesa-fase" data-viva={viva || undefined} data-mesa-fase={fase}>
        <i aria-hidden="true" />
        {textoFase(fase, junta)}
      </span>
      {m.lectura.rol === "jefe" && mi ? <span className="mesa-tb-quien">{mi.nombre}</span> : null}
      {m.moderador && enJunta(fase) ? (
        <nav className="mesa-pasos" aria-label="Orden del día">
          {PASOS_JUNTA.map((nombre, i) => {
            const n = i + 1;
            const estado = paso === n ? "on" : paso > n ? "ok" : undefined;
            return (
              <button
                key={nombre}
                type="button"
                className="mesa-paso-b"
                data-estado={estado}
                aria-current={paso === n ? "step" : undefined}
                onClick={() => alPaso(n)}
                aria-label={`Paso ${n}: ${nombre}`}
                data-mesa-pista={`${n}. ${nombre}`}
              >
                <span className="mesa-paso-n">
                  {paso > n ? <Icono nombre="cheque" tamano={13} grosor={2.6} /> : n}
                </span>
                {paso === n ? <span className="mesa-paso-t">{nombre}</span> : null}
              </button>
            );
          })}
        </nav>
      ) : null}
      <span className="mesa-gap" />
      {ciclo && (m.moderador || enJunta(fase)) ? (
        <span className="mesa-presentes" data-mesa-presentes>
          <BotonPresentes lectura={m.lectura} />
        </span>
      ) : null}
      {fin}
      <EnlaceTransicion
        href={rutaAnteriores}
        transicion="avanzar"
        className="mesa-ib"
        aria-label="Colegiadas anteriores"
        data-mesa-pista="Colegiadas anteriores"
        data-mesa-anteriores
      >
        <Icono nombre="reloj" tamano={19} />
      </EnlaceTransicion>
      {m.moderador ? (
        <EnlaceTransicion
          href={rutaConfiguracion}
          transicion="avanzar"
          className="mesa-ib"
          aria-label="Configuración de la colegiada"
          data-mesa-pista="Configuración de la colegiada"
          data-mesa-configuracion
        >
          {/* El engrane de ajustes de toda la app (antes un sol: «ajustes» no se leía como tal). */}
          <Icono nombre="engrane" tamano={19} />
        </EnlaceTransicion>
      ) : null}
    </header>
  );
}

/**
 * La barra del centro, en un renglón: flechas, periodo, libres, vistas y leyenda (en anchos chicos
 * el selector de vistas pasa al segundo). `inicio`: el botón de la cola en el plegable o tableta.
 */
export function BarraMesa({
  vista,
  dia,
  mesInicio,
  alVista,
  alMover,
  inicio,
}: {
  vista: VistaMesaUi;
  dia: string;
  mesInicio: string;
  alVista(v: VistaMesaUi): void;
  alMover(sentido: -1 | 1): void;
  inicio?: ReactNode;
}) {
  const m = useMesa();
  const { lectura } = m;
  const n = lectura.reglas.espaciosPorTurno;
  const domingo = lectura.dias[6] ?? lectura.lunes;
  const titulo =
    vista === "mes"
      ? tituloDelMes(mesInicio)
      : vista === "compromisos"
        ? "Compromisos"
        : rangoSemana(lectura.lunes, domingo);
  const enDia = vista === "dia";
  const libres = enDia
    ? libresDelDia(m, dia)
    : lectura.turnos.reduce((a, t) => a + libresEnLaMesa(t, n), 0);
  const porTurno = TURNOS_MESA.map((t) => ({
    t,
    n: enDia
      ? libresDelDia(m, dia, t)
      : lectura.turnos.filter((x) => x.turno === t).reduce((a, x) => a + libresEnLaMesa(x, n), 0),
  }));
  const opciones: { v: VistaMesaUi; t: string; pista: string }[] = [
    ...(m.moderador
      ? [{ v: "todos" as const, t: "Todos", pista: "Las cirugías de todos los servicios" }]
      : veLasCirugias(lectura)
        ? [{ v: "todos" as const, t: "Cirugías", pista: "Todas las cirugías de tu servicio" }]
        : []),
    { v: "dia", t: "Día", pista: "Un día, salas y turnos en grande" },
    { v: "semana", t: "Semana", pista: "Lunes a domingo lado a lado" },
    { v: "mes", t: "Mes", pista: "Espacios libres de cada día" },
    { v: "compromisos", t: "Compromisos", pista: "Compromisos de la semana" },
  ];
  const conLibres = vista === "semana" || vista === "dia";
  return (
    <div className="mesa-ct">
      <div className="mesa-ct-a">
        {inicio}
        {vista !== "compromisos" ? (
          <div className="mesa-nav">
            <button
              type="button"
              className="mesa-ib"
              onClick={() => alMover(-1)}
              aria-label={vista === "mes" ? "Mes anterior" : "Semana anterior"}
              data-mesa-pista={vista === "mes" ? "Mes anterior" : "Semana anterior"}
            >
              <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
            </button>
            <button
              type="button"
              className="mesa-ib"
              onClick={() => alMover(1)}
              aria-label={vista === "mes" ? "Mes siguiente" : "Semana siguiente"}
              data-mesa-pista={vista === "mes" ? "Mes siguiente" : "Semana siguiente"}
            >
              <Icono nombre="chevron-derecha" tamano={18} />
            </button>
          </div>
        ) : null}
        <h2 className="mesa-ct-t">
          {vista === "semana" || vista === "dia" || vista === "todos" ? (
            <span className="sr-only">Semana </span>
          ) : null}
          {titulo}
        </h2>
        {conLibres ? (
          <>
            <span
              className="mesa-libres"
              data-mesa-pista={`Espacios libres ${enDia ? `el ${fechaTitulo(dia).toLowerCase()}` : "en la semana"}`}
              data-mesa-libres
            >
              <b>{libres}</b> {plural(libres, "libre", "libres")}
            </span>
            <span className="mesa-porturno">
              {porTurno.map(({ t, n: k }) => (
                <span
                  key={t}
                  data-mesa-pista={`${rotuloTurno(t, "entre_semana")} (en fin de semana, ${rotuloTurno(t, "acumulada").toLowerCase()})`}
                >
                  {abrevTurno(t, "entre_semana")} <b>{k}</b>
                </span>
              ))}
            </span>
          </>
        ) : null}
      </div>
      <div className="mesa-ct-b">
        <div className="mesa-seg" role="group" aria-label="Vista">
          {opciones.map((o) => (
            <button
              key={o.v}
              type="button"
              aria-pressed={vista === o.v}
              onClick={() => alVista(o.v)}
              data-mesa-pista={o.pista}
            >
              {o.t}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="mesa-ib"
          onClick={() => m.abrir({ tipo: "leyenda" })}
          aria-label="Leyenda"
          data-mesa-pista="Leyenda"
        >
          <Icono nombre="info" tamano={19} />
        </button>
      </div>
    </div>
  );
}
