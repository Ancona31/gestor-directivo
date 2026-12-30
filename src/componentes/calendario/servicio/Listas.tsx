"use client";

import { Fragment, type ReactNode } from "react";
import { clases, Icono, IconoRecuadro, type NombreIcono } from "@/componentes/ui";
import {
  cuentaDeGuardia,
  diaDelCalendario,
  diasDeLaSemana,
  diaYMes,
  juntar,
  motivoAusencia,
  nombreBreve,
  nombreEvento,
  textoDuracion,
  semanasDelMes,
  sinSuplente,
  textoCirugias,
  textoDelAl,
  textoFaltan,
  textoMinuto,
  type CirugiaCalendario,
  type DiaCalendario,
} from "@/lib/dominio/agenda-calendario";
import { textoR1 } from "@/lib/dominio/agenda-avisos";
import { fechaLarga, lunesDe, mayuscula } from "@/lib/dominio/quirofano/dia";
import { claveDe, useCalendario, useMinutoDe, type Elegido } from "./contexto";

type Color = Parameters<typeof IconoRecuadro>[0]["color"];

function Renglon({
  elegido,
  icono,
  color,
  hora,
  titulo,
  detalle,
  tono,
}: {
  elegido: Elegido;
  icono: NombreIcono;
  color: Color;
  hora?: string;
  titulo: string;
  detalle?: string;
  tono?: "naranja" | "rojo" | false;
}) {
  const { abrir, abierto } = useCalendario();
  return (
    <li>
      <button
        type="button"
        className="ca-ren"
        aria-haspopup="dialog"
        aria-expanded={abierto === claveDe(elegido)}
        onClick={(e) => abrir(elegido, e.currentTarget)}
      >
        {hora ? <time>{hora}</time> : null}
        <IconoRecuadro icono={icono} color={color} className="size-[26px]! rounded-[8px]!" />
        <span className="ca-ren-t">
          <b>{titulo}</b>
          {detalle ? <small className={tono || undefined}>{detalle}</small> : null}
        </span>
        <Icono nombre="chevron-derecha" tamano={16} className="text-texto-cuaternario" />
      </button>
    </li>
  );
}

function RenglonCirugia({
  c,
  alerta,
  conHora = false,
}: {
  c: CirugiaCalendario;
  alerta: boolean;
  conHora?: boolean;
}) {
  const hora = textoMinuto(c.inicio);
  const nombre = nombreBreve(c.cirujano) || "Sin cirujano";
  return (
    <Renglon
      elegido={{ tipo: "cirugia", id: c.id }}
      icono={alerta ? "atencion" : "bisturi"}
      color={alerta ? "rojo" : "azul"}
      hora={conHora ? hora : undefined}
      titulo={conHora ? nombre : `${hora} ${nombre}`}
      detalle={[alerta ? "Ausente" : c.procedimiento, c.sala].filter(Boolean).join(" · ")}
      tono={alerta && "rojo"}
    />
  );
}

/** Lo que no tiene hora: festivo, guardia, ausencias y fechas sin vacaciones. */
function SinHora({ d, conAlertas = true }: { d: DiaCalendario; conAlertas?: boolean }) {
  const { mirada } = useCalendario();
  const g = d.guardia;
  const n = g ? cuentaDeGuardia(g) : null;
  return (
    <>
      {d.r1 ? (
        <Renglon
          elegido={{ tipo: "r1", anio: d.r1.anio }}
          icono={d.r1.decision ? "cheque" : "campana"}
          color={d.r1.decision ? "gris" : "naranja"}
          titulo={textoR1(d.r1.decision)}
        />
      ) : null}
      {d.festivo ? (
        <Renglon
          elegido={{ tipo: "festivo", dia: d.dia }}
          icono="bandera"
          color="gris"
          titulo={d.festivo}
          detalle="Festivo"
        />
      ) : null}
      {conAlertas ? d.alertas.map((c) => <RenglonCirugia key={c.id} c={c} alerta />) : null}
      {g && n ? (
        <Renglon
          elegido={{ tipo: "guardia", dia: d.dia }}
          icono="portapapeles"
          color="indigo"
          titulo={`Guardia ${g.guardia.nombre} · ${n.estan} de ${n.total}`}
          detalle={textoFaltan(g)}
          tono={g.corta && "naranja"}
        />
      ) : null}
      {d.ausencias.map((a) => {
        const falta = sinSuplente(a, mirada);
        return (
          <Renglon
            key={a.id}
            elegido={{ tipo: "ausencia", id: a.id }}
            icono="calendario"
            color="turquesa"
            titulo={nombreBreve(a.persona.nombre)}
            detalle={`${motivoAusencia(a)} · hasta el ${diaYMes(a.hasta)}${falta ? " · sin suplente" : ""}`}
            tono={falta && "naranja"}
          />
        );
      })}
      {d.sinVacaciones.map((f) => (
        <Renglon
          key={f.id}
          elegido={{ tipo: "sinVacaciones", id: f.id }}
          icono="candado"
          color="gris"
          titulo="Sin vacaciones de residentes"
          detalle={mayuscula(textoDelAl(f.desde, f.hasta))}
        />
      ))}
    </>
  );
}

/** Eventos y cirugías por hora. En Día la hora va en su columna y entra la línea de ahora. */
function PorOrden({
  d,
  conHora = false,
  minuto = null,
}: {
  d: DiaCalendario;
  conHora?: boolean;
  minuto?: number | null;
}) {
  const filas: { en: number; clave: string; nodo: ReactNode }[] = [
    ...d.eventos.map((e) => ({
      en: Number(e.hora.slice(0, 2)) * 60 + Number(e.hora.slice(3, 5)),
      clave: e.id,
      nodo: (
        <Renglon
          elegido={{ tipo: "evento", id: e.id, dia: d.dia }}
          icono="personas"
          color="morado"
          hora={conHora ? e.hora : undefined}
          titulo={conHora ? nombreEvento(e) : `${e.hora} ${nombreEvento(e)}`}
          detalle={`Dura ${textoDuracion(e.duracion)}`}
        />
      ),
    })),
    ...[...(conHora ? d.alertas : []), ...d.cirugias].map((c) => ({
      en: c.inicio,
      clave: c.id,
      nodo: <RenglonCirugia c={c} alerta={d.alertas.includes(c)} conHora={conHora} />,
    })),
    ...(minuto === null
      ? []
      : [
          {
            en: minuto + 0.5,
            clave: "ahora",
            nodo: (
              <li>
                <div className="ca-ahora-l">{textoMinuto(minuto)}</div>
              </li>
            ),
          },
        ]),
  ];
  return filas.sort((a, b) => a.en - b.en).map((f) => <Fragment key={f.clave}>{f.nodo}</Fragment>);
}

function Nada() {
  const { leido } = useCalendario();
  return (
    <li>
      <div className="ca-ren">
        <span className="ca-ren-t">
          <small>{leido ? "Sin nada este día" : "Cargando…"}</small>
        </span>
      </div>
    </li>
  );
}

function TituloDelDia({ dia }: { dia: string }) {
  const { mirada } = useCalendario();
  const esHoy = dia === mirada.hoy;
  return (
    <h2 className="ca-dia-t">
      <span className={clases(esHoy && "text-acento")}>{mayuscula(fechaLarga(dia))}</span>
      {esHoy ? <small>hoy</small> : null}
    </h2>
  );
}

const hayAlgo = (d: DiaCalendario) =>
  !!(
    d.festivo ||
    d.guardia ||
    d.alertas.length ||
    d.cirugias.length ||
    d.eventos.length ||
    d.ausencias.length ||
    d.sinVacaciones.length
  );

export function MesTelefono({
  fecha,
  alElegir,
}: {
  fecha: string;
  alElegir: (dia: string) => void;
}) {
  const { calendario, capas, mirada } = useCalendario();
  const elegido = diaDelCalendario(calendario, capas, mirada, fecha);
  return (
    <div className="ca-dos-paneles" data-vista="mes-telefono">
      <div className="ca-mes-tel">
        {["L", "M", "X", "J", "V", "S", "D"].map((l) => (
          <span key={l} aria-hidden="true">
            {l}
          </span>
        ))}
        {semanasDelMes(fecha)
          .flatMap(diasDeLaSemana)
          .map((dia) => (
            <CeldaTelefono
              key={dia}
              d={diaDelCalendario(calendario, capas, mirada, dia)}
              otro={dia.slice(0, 7) !== fecha.slice(0, 7)}
              elegido={dia === fecha}
              alTocar={() => alElegir(dia)}
            />
          ))}
      </div>
      <section aria-live="polite">
        <TituloDelDia dia={fecha} />
        <ul role="list" className="ca-lista">
          <SinHora d={elegido} />
          <PorOrden d={elegido} />
          {hayAlgo(elegido) ? null : <Nada />}
        </ul>
      </section>
    </div>
  );
}

function CeldaTelefono({
  d,
  otro,
  elegido,
  alTocar,
}: {
  d: DiaCalendario;
  otro: boolean;
  elegido: boolean;
  alTocar: () => void;
}) {
  const { mirada } = useCalendario();
  const falta = d.ausencias.some((a) => sinSuplente(a, mirada));
  const cirugias = d.alertas.length + d.cirugias.length;
  const etiqueta = [
    fechaLarga(d.dia),
    d.guardia && `guardia ${d.guardia.guardia.nombre}${d.guardia.corta ? ", falta gente" : ""}`,
    d.r1 && textoR1(d.r1.decision),
    d.festivo,
    d.eventos.length && `${d.eventos.length} ${d.eventos.length === 1 ? "evento" : "eventos"}`,
    cirugias && textoCirugias(cirugias),
    d.ausencias.length &&
      `${d.ausencias.length} ${d.ausencias.length === 1 ? "ausencia" : "ausencias"}`,
    d.alertas.length && "cirugía por resolver",
    falta && "sin suplente",
  ];
  return (
    <button
      type="button"
      data-dia={d.dia}
      className={clases(
        "ca-mes-d",
        otro && "otro",
        d.dia === mirada.hoy && "ca-hoy",
        d.festivo && "fest",
        d.sinVacaciones.length > 0 && "ca-rayado",
      )}
      aria-pressed={elegido}
      aria-label={etiqueta.filter(Boolean).join(", ")}
      onClick={alTocar}
    >
      <b>{Number(d.dia.slice(8))}</b>
      <span className="ca-puntos">
        {d.alertas.length ? <Icono nombre="atencion" tamano={11} grosor={3} /> : null}
        {d.r1 ? (
          <Icono
            nombre={d.r1.decision ? "cheque" : "campana"}
            tamano={11}
            grosor={3}
            className="p-r1"
          />
        ) : null}
        {d.guardia ? (
          <em className={clases(d.guardia.corta && "corta")}>{d.guardia.guardia.nombre}</em>
        ) : null}
        {d.eventos.length ? <i className="p-ev" /> : null}
        {d.cirugias.length && !d.alertas.length ? <i className="p-cx" /> : null}
        {d.ausencias.length ? <i className={clases("p-au", falta && "falta")} /> : null}
      </span>
    </button>
  );
}

export function SemanaTelefono({ fecha }: { fecha: string }) {
  const { calendario, capas, mirada } = useCalendario();
  return (
    <div data-vista="semana-telefono">
      {diasDeLaSemana(lunesDe(fecha)).map((dia) => {
        const d = diaDelCalendario(calendario, capas, mirada, dia);
        const varias = d.cirugias.length > 1;
        return (
          <section key={dia} data-dia={dia}>
            <TituloDelDia dia={dia} />
            <ul role="list" className="ca-lista">
              <SinHora d={d} />
              <PorOrden d={varias ? { ...d, cirugias: [] } : d} />
              {varias ? (
                <Renglon
                  elegido={{ tipo: "cirugias", dia }}
                  icono="bisturi"
                  color="azul"
                  titulo={textoCirugias(d.cirugias.length)}
                  detalle={juntar([
                    ...new Set(d.cirugias.map((c) => nombreBreve(c.cirujano) || "Sin cirujano")),
                  ])}
                />
              ) : null}
              {hayAlgo(d) ? null : <Nada />}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function DiaTelefono({ fecha }: { fecha: string }) {
  const { calendario, capas, mirada } = useCalendario();
  const minuto = useMinutoDe(fecha);
  const d = diaDelCalendario(calendario, capas, mirada, fecha);
  const conHora = d.eventos.length || d.cirugias.length || d.alertas.length;
  return (
    <div data-vista="dia-telefono" className="flex flex-col gap-3">
      {d.festivo || d.guardia || d.ausencias.length || d.sinVacaciones.length ? (
        <ul role="list" className="ca-lista">
          <SinHora d={d} conAlertas={false} />
        </ul>
      ) : null}
      <ul role="list" className="ca-lista">
        {conHora ? <PorOrden d={d} conHora minuto={minuto} /> : <Nada />}
      </ul>
    </div>
  );
}
