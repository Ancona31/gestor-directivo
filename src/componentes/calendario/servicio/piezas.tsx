"use client";

import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import {
  diaDelCalendario,
  diaVacio,
  estadoCirugia,
  motivoAusencia,
  nombreBreve,
  nombreEvento,
  sinSuplente,
  textoCirugias,
  textoMinuto,
  TODAS_LAS_CAPAS,
  type BarraAcomodada,
  type DiaCalendario,
} from "@/lib/dominio/agenda-calendario";
import { textoR1, textoR1Corto } from "@/lib/dominio/agenda-avisos";
import { fechaLarga } from "@/lib/dominio/quirofano/dia";
import { claveDe, useCalendario, type Elegido } from "./contexto";

/** Una pastilla: un botón que abre su detalle. */
export function Pastilla({
  elegido,
  clase,
  etiqueta,
  style,
  children,
}: {
  elegido: Elegido;
  clase: string;
  /** Lo que lee un lector de pantalla si el texto a la vista va abreviado. */
  etiqueta?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { abrir, abierto } = useCalendario();
  return (
    <button
      type="button"
      className={clases("ca-ev", clase)}
      style={style}
      aria-label={etiqueta}
      title={etiqueta}
      aria-haspopup="dialog"
      aria-expanded={abierto === claveDe(elegido)}
      onClick={(e) => abrir(elegido, e.currentTarget)}
    >
      {children}
    </button>
  );
}

const IconoChico = ({ nombre }: { nombre: Parameters<typeof Icono>[0]["nombre"] }) => (
  <Icono nombre={nombre} tamano={12} grosor={2.4} />
);

export function PastillaFestivo({ d, icono = false }: { d: DiaCalendario; icono?: boolean }) {
  return (
    <Pastilla elegido={{ tipo: "festivo", dia: d.dia }} clase="festivo">
      {icono ? <IconoChico nombre="bandera" /> : null}
      <span>{d.festivo}</span>
    </Pastilla>
  );
}

/** El recordatorio de los R1. */
export function PastillaR1({ d, larga = false }: { d: DiaCalendario; larga?: boolean }) {
  if (!d.r1) return null;
  const { anio, decision } = d.r1;
  return (
    <Pastilla
      elegido={{ tipo: "r1", anio }}
      clase={decision ? "" : "plazo"}
      etiqueta={textoR1(decision)}
    >
      <IconoChico nombre={decision ? "cheque" : "campana"} />
      <span>{larga ? textoR1(decision) : textoR1Corto(decision)}</span>
    </Pastilla>
  );
}

/** Las pastillas de un día en Mes, en orden de importancia. Cada una con su clave. */
export function usePastillasDelDia(): (d: DiaCalendario) => { clave: string; nodo: ReactNode }[] {
  const { mirada } = useCalendario();
  return (d) => {
    const r: { clave: string; nodo: ReactNode }[] = d.alertas.map((c) => ({
      clave: c.id,
      nodo: (
        <Pastilla
          elegido={{ tipo: "cirugia", id: c.id }}
          clase="alerta"
          etiqueta={`${textoMinuto(c.inicio)} ${c.cirujano}, ausente con cirugía`}
        >
          <IconoChico nombre="atencion" />
          <span>
            {textoMinuto(c.inicio)} {nombreBreve(c.cirujano)}
          </span>
        </Pastilla>
      ),
    }));
    if (d.r1) r.push({ clave: "r1", nodo: <PastillaR1 d={d} /> });
    if (d.festivo) r.push({ clave: "festivo", nodo: <PastillaFestivo d={d} /> });
    for (const e of d.eventos)
      r.push({
        clave: e.id,
        nodo: (
          <Pastilla
            elegido={{ tipo: "evento", id: e.id, dia: d.dia }}
            clase="evento"
            etiqueta={`${e.hora} ${nombreEvento(e)}`}
          >
            <span>
              {e.hora} {nombreEvento(e, true)}
            </span>
          </Pastilla>
        ),
      });
    const n = d.cirugias.length;
    if (n) {
      const pasado = d.cirugias.some((c) => estadoCirugia(c, mirada).clase === "sin-cerrar");
      const hechas = d.cirugias.every((c) => c.estado === "realizada");
      r.push({
        clave: "cirugias",
        nodo: (
          <Pastilla
            elegido={{ tipo: "cirugias", dia: d.dia }}
            clase={hechas ? "realizada" : pasado ? "sin-cerrar" : "programada"}
            etiqueta={`${textoCirugias(n)}${hechas ? ", hechas" : pasado ? ", falta cerrar" : ""}`}
          >
            {hechas ? <IconoChico nombre="cheque" /> : null}
            <span>{n} cx</span>
          </Pastilla>
        ),
      });
    }
    return r;
  };
}

/** Una ausencia o unas fechas sin vacaciones, a lo largo de sus días de la semana. */
export function PastillaBarra({ b, top }: { b: BarraAcomodada; top: number }) {
  const { mirada } = useCalendario();
  const style = {
    left: `calc(${b.de} * 100% / 7 + 3px)`,
    width: `calc(${b.a - b.de + 1} * 100% / 7 - 6px)`,
    top,
  };
  const corte = clases(b.viene && "viene", b.sigue && "sigue");
  if (b.barra.tipo === "sinVacaciones")
    return (
      <Pastilla
        elegido={{ tipo: "sinVacaciones", id: b.barra.fechas.id }}
        clase={`bloqueo ca-rayado ${corte}`}
        etiqueta="Sin vacaciones de residentes"
        style={style}
      >
        <IconoChico nombre="candado" />
        <span>Sin vacaciones</span>
      </Pastilla>
    );
  const a = b.barra.ausencia;
  const falta = sinSuplente(a, mirada);
  const motivo = motivoAusencia(a);
  return (
    <Pastilla
      elegido={{ tipo: "ausencia", id: a.id }}
      clase={`ausencia ${corte}`}
      etiqueta={`${a.persona.nombre}, ${motivo.toLowerCase()}${falta ? ", sin suplente" : ""}`}
      style={style}
    >
      {falta ? (
        <span className="falta">
          <IconoChico nombre="atencion" />
        </span>
      ) : null}
      <span>
        {nombreBreve(a.persona.nombre)}
        {mirada.esJefe ? null : ` · ${motivo}`}
        {falta ? <span className="falta"> · sin suplente</span> : null}
      </span>
    </Pastilla>
  );
}

/** La letra de la guardia, en la esquina de la celda. */
export function LetraGuardia({ d }: { d: DiaCalendario }) {
  const { abrir, abierto } = useCalendario();
  if (!d.guardia) return null;
  const elegido: Elegido = { tipo: "guardia", dia: d.dia };
  const { corta } = d.guardia;
  return (
    <button
      type="button"
      className={clases("ca-letra", corta && "corta")}
      aria-label={`Guardia ${d.guardia.guardia.nombre}, ${fechaLarga(d.dia)}${corta ? ", falta gente" : ""}`}
      title={`Guardia ${d.guardia.guardia.nombre}`}
      aria-haspopup="dialog"
      aria-expanded={abierto === claveDe(elegido)}
      onClick={(e) => abrir(elegido, e.currentTarget)}
    >
      {corta ? <Icono nombre="atencion" tamano={11} grosor={2.4} /> : null}
      <span className="truncate">{d.guardia.guardia.nombre}</span>
    </button>
  );
}

/** El fondo de un día: tocarlo lo abre; el jefe, si no hay nada ese día, agrega. */
export function FondoDelDia({ dia }: { dia: string }) {
  const { calendario, mirada, leido, captura, verDia } = useCalendario();
  const tocar = () => {
    if (captura && leido && diaVacio(diaDelCalendario(calendario, TODAS_LAS_CAPAS, mirada, dia)))
      captura.agregar({ dia, puesto: true });
    else verDia(dia);
  };
  // El número del día hace lo mismo y sí está en el recorrido del teclado.
  return (
    <button type="button" className="ca-vacio" tabIndex={-1} aria-hidden="true" onClick={tocar} />
  );
}

/** El fondo de una columna por hora: el jefe agrega un evento a esa hora; a los demás les abre el día. */
export function FondoPorHora({ dia, de, px }: { dia: string; de: number; px: number }) {
  const { captura, verDia } = useCalendario();
  const tocar = (e: MouseEvent<HTMLButtonElement>) => {
    if (!captura) return verDia(dia);
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const minuto = de * 60 + Math.floor((y / px) * 2) * 30;
    captura.agregar({
      dia,
      puesto: true,
      clase: "evento",
      hora: textoMinuto(Math.min(1170, Math.max(420, minuto))),
    });
  };
  return (
    <button type="button" className="ca-vacio" tabIndex={-1} aria-hidden="true" onClick={tocar} />
  );
}

export function NumeroDelDia({ dia }: { dia: string }) {
  const { verDia, mirada } = useCalendario();
  return (
    <button
      type="button"
      className="ca-num"
      aria-label={`Abrir ${fechaLarga(dia)}`}
      aria-current={dia === mirada.hoy ? "date" : undefined}
      onClick={() => verDia(dia)}
    >
      {Number(dia.slice(8))}
    </button>
  );
}
