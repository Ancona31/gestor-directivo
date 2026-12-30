"use client";

import type { CSSProperties } from "react";
import { clases, Icono } from "@/componentes/ui";
import {
  acomodarPorHora,
  barrasDeLaSemana,
  columnasDelDia,
  cuentaDeGuardia,
  diaDelCalendario,
  diasDeLaSemana,
  estadoCirugia,
  horarioEvento,
  horasDeRejilla,
  itemsDelDia,
  motivoAusencia,
  nombreBreve,
  nombreEvento,
  sinSuplente,
  textoMinuto,
  type BloqueRejilla,
  type DiaCalendario,
} from "@/lib/dominio/agenda-calendario";
import { DIAS_SEMANA_CORTOS, diaSemana, esFinDeSemana, lunesDe } from "@/lib/dominio/quirofano/dia";
import { useCalendario, useMinutoDe } from "./contexto";
import {
  FondoDelDia,
  FondoPorHora,
  NumeroDelDia,
  Pastilla,
  PastillaBarra,
  PastillaFestivo,
  PastillaR1,
} from "./piezas";

const PX_HORA_SEMANA = 46;
const PX_HORA_DIA = 54;
const ALTO_BARRA = 22;

const columnas = (n: number) => ({ "--n": n }) as CSSProperties;

function LadoHoras({ de, a, px }: { de: number; a: number; px: number }) {
  return (
    <div className="ca-lado" style={{ height: (a - de) * px }} aria-hidden="true">
      {Array.from({ length: a - de - 1 }, (_, i) => (
        <span key={i} style={{ top: (i + 1) * px }}>
          {textoMinuto((de + i + 1) * 60)}
        </span>
      ))}
    </div>
  );
}

function LineaDeAhora({ dia, de, a, px }: { dia: string; de: number; a: number; px: number }) {
  const minuto = useMinutoDe(dia);
  if (minuto === null || minuto < de * 60 || minuto > a * 60) return null;
  return <div className="ca-ahora" data-ahora="" style={{ top: (minuto / 60 - de) * px }} />;
}

function Bloque({
  b,
  dia,
  de,
  px,
  angosto = false,
}: {
  b: BloqueRejilla;
  dia: string;
  de: number;
  px: number;
  /** En Semana solo caben el nombre y la hora. */
  angosto?: boolean;
}) {
  const { mirada } = useCalendario();
  const alto = ((b.fin - b.inicio) / 60) * px - 2;
  const style = {
    top: (b.inicio / 60 - de) * px,
    height: alto,
    left: `calc(${b.columna} * 100% / ${b.columnas} + 2px)`,
    width: `calc(100% / ${b.columnas} - 4px)`,
  };
  const bajito = alto < 34 && "bajito";
  if (b.item.tipo === "evento") {
    const e = b.item.evento;
    return (
      <Pastilla
        elegido={{ tipo: "evento", id: e.id, dia }}
        clase={clases("ca-blk evento", bajito)}
        etiqueta={`${horarioEvento(e)}, ${nombreEvento(e)}`}
        style={style}
      >
        {bajito ? (
          <b>{`${e.hora} ${nombreEvento(e, angosto)}`}</b>
        ) : (
          <>
            <b>{nombreEvento(e, angosto)}</b>
            <small>{angosto ? e.hora : horarioEvento(e)}</small>
          </>
        )}
      </Pastilla>
    );
  }
  const { cirugia: c, alerta } = b.item;
  const estado = estadoCirugia(c, mirada);
  const nombre = nombreBreve(c.cirujano) || "Sin cirujano";
  return (
    <Pastilla
      elegido={{ tipo: "cirugia", id: c.id }}
      clase={clases("ca-blk", alerta ? "alerta" : estado.clase, bajito)}
      etiqueta={`${textoMinuto(c.inicio)}, ${c.cirujano || "sin cirujano"}, ${c.procedimiento}, ${c.sala}, ${
        alerta ? "médico ausente" : estado.texto.toLowerCase()
      }`}
      style={style}
    >
      <b>
        {alerta ? <Icono nombre="atencion" tamano={12} grosor={2.4} /> : null}
        {b.columnas > 1 && angosto ? nombre.replace(/^Dra?\. /, "") : nombre}
      </b>
      <small>
        {textoMinuto(c.inicio)}
        {angosto || !c.procedimiento ? null : ` · ${c.procedimiento}`}
      </small>
      {angosto ? null : <small>{c.referencia}</small>}
    </Pastilla>
  );
}

function PastillaGuardia({ d, larga = false }: { d: DiaCalendario; larga?: boolean }) {
  if (!d.guardia) return null;
  const { corta, guardia } = d.guardia;
  const n = cuentaDeGuardia(d.guardia);
  return (
    <Pastilla
      elegido={{ tipo: "guardia", dia: d.dia }}
      clase={clases("guardia", corta && "corta")}
      etiqueta={corta ? `Guardia ${guardia.nombre}, falta gente` : undefined}
    >
      {corta || larga ? (
        <Icono nombre={corta ? "atencion" : "portapapeles"} tamano={12} grosor={2.4} />
      ) : null}
      <span>
        Guardia {guardia.nombre}
        {larga ? ` · ${n.estan} de ${n.total}` : null}
      </span>
    </Pastilla>
  );
}

export function SemanaAncha({ fecha }: { fecha: string }) {
  const { calendario, capas, mirada } = useCalendario();
  const lunes = lunesDe(fecha);
  const dias = diasDeLaSemana(lunes).map((dia) => {
    const d = diaDelCalendario(calendario, capas, mirada, dia);
    return { d, bloques: acomodarPorHora(itemsDelDia(d)) };
  });
  const barras = barrasDeLaSemana(calendario, capas, lunes);
  const { de, a } = horasDeRejilla(dias.flatMap((x) => x.bloques));
  const arriba =
    4 +
    ALTO_BARRA *
      (Number(capas.guardias) +
        Math.max(...dias.map((x) => Number(x.d.festivo !== null) + Number(x.d.r1 !== null))));
  const carriles = Math.max(0, ...barras.map((b) => b.carril + 1));
  return (
    <div className="ca-tablero" data-vista="semana">
      <div className="ca-rejilla" style={columnas(7)}>
        <div className="ca-r-cab" />
        {dias.map(({ d }) => (
          <div key={d.dia} className={clases("ca-r-cab", d.dia === mirada.hoy && "ca-hoy")}>
            {DIAS_SEMANA_CORTOS[diaSemana(d.dia)]} <NumeroDelDia dia={d.dia} />
          </div>
        ))}
      </div>
      <div
        className="ca-rejilla ca-todo-dia"
        style={{ ...columnas(7), height: Math.max(34, arriba + carriles * ALTO_BARRA + 4) }}
      >
        <div className="ca-r-td lado">todo el día</div>
        {dias.map(({ d }) => (
          <div
            key={d.dia}
            data-dia={d.dia}
            className={clases("ca-r-td", d.sinVacaciones.length > 0 && "ca-rayado")}
          >
            <FondoDelDia dia={d.dia} />
            <PastillaGuardia d={d} />
            <PastillaR1 d={d} />
            {d.festivo ? <PastillaFestivo d={d} /> : null}
          </div>
        ))}
        <div className="ca-barras" style={{ left: 48, top: 0 }}>
          {barras.map((b) => (
            <PastillaBarra
              key={b.barra.tipo === "ausencia" ? b.barra.ausencia.id : b.barra.fechas.id}
              b={b}
              top={arriba + b.carril * ALTO_BARRA}
            />
          ))}
        </div>
      </div>
      <div className="ca-rejilla" style={columnas(7)}>
        <LadoHoras de={de} a={a} px={PX_HORA_SEMANA} />
        {dias.map(({ d, bloques }) => (
          <div
            key={d.dia}
            data-dia={d.dia}
            className={clases("ca-col", esFinDeSemana(d.dia) && "ca-fin")}
            style={{ "--ph": `${PX_HORA_SEMANA}px` } as CSSProperties}
          >
            <FondoPorHora dia={d.dia} de={de} px={PX_HORA_SEMANA} />
            <LineaDeAhora dia={d.dia} de={de} a={a} px={PX_HORA_SEMANA} />
            {bloques.map((b) => (
              <Bloque key={claveBloque(b)} b={b} dia={d.dia} de={de} px={PX_HORA_SEMANA} angosto />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const claveBloque = (b: BloqueRejilla) =>
  b.item.tipo === "evento" ? b.item.evento.id : b.item.cirugia.id;

export function DiaAncho({ fecha }: { fecha: string }) {
  const { calendario, capas, mirada } = useCalendario();
  const d = diaDelCalendario(calendario, capas, mirada, fecha);
  const cols = columnasDelDia(calendario, capas, d).map((c) => ({
    ...c,
    bloques: acomodarPorHora(c.items),
  }));
  const { de, a } = horasDeRejilla(cols.flatMap((c) => c.bloques));
  const conPildoras = d.festivo || d.guardia || d.ausencias.length || d.sinVacaciones.length;
  return (
    <div className="ca-tablero" data-vista="dia" data-dia={fecha}>
      {conPildoras ? (
        <div className="ca-td-dia">
          <PastillaR1 d={d} larga />
          {d.festivo ? <PastillaFestivo d={d} icono /> : null}
          <PastillaGuardia d={d} larga />
          {d.ausencias.map((x) => (
            <Pastilla key={x.id} elegido={{ tipo: "ausencia", id: x.id }} clase="ausencia">
              <Icono nombre="calendario" tamano={14} grosor={2.4} />
              <span>
                {nombreBreve(x.persona.nombre)} · {motivoAusencia(x)}
                {sinSuplente(x, mirada) ? <span className="falta"> · sin suplente</span> : null}
              </span>
            </Pastilla>
          ))}
          {d.sinVacaciones.map((x) => (
            <Pastilla
              key={x.id}
              elegido={{ tipo: "sinVacaciones", id: x.id }}
              clase="bloqueo ca-rayado"
            >
              <Icono nombre="candado" tamano={14} grosor={2.4} />
              <span>Sin vacaciones de residentes</span>
            </Pastilla>
          ))}
        </div>
      ) : null}
      <div className="ca-rejilla ca-todo-dia" style={columnas(cols.length)}>
        <div className="ca-r-cab" />
        {cols.map((c) => (
          <div key={c.titulo} className="ca-r-cab truncate">
            {c.titulo}
          </div>
        ))}
      </div>
      <div className="ca-rejilla" style={columnas(cols.length)}>
        <LadoHoras de={de} a={a} px={PX_HORA_DIA} />
        {cols.map((c) => (
          <div
            key={c.titulo}
            className="ca-col"
            style={{ "--ph": `${PX_HORA_DIA}px` } as CSSProperties}
          >
            <FondoPorHora dia={fecha} de={de} px={PX_HORA_DIA} />
            <LineaDeAhora dia={fecha} de={de} a={a} px={PX_HORA_DIA} />
            {c.bloques.map((b) => (
              <Bloque key={claveBloque(b)} b={b} dia={fecha} de={de} px={PX_HORA_DIA} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
