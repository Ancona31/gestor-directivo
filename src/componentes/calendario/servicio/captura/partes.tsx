"use client";

import type { ReactNode } from "react";
import { Boton, clases, Hoja, Icono, type NombreIcono } from "@/componentes/ui";
import type { GuardiaAgenda } from "@/lib/dominio/agenda";
import { conDia, diaYMes, textoCorta, textoDelAl } from "@/lib/dominio/agenda-calendario";
import {
  ausenteEl,
  esHabil,
  esResidente,
  festivoDe,
  type Leido,
  type ParaCapturar,
} from "@/lib/dominio/agenda-captura";
import {
  fechaLarga,
  inicioDeMes,
  lunesDe,
  mayuscula,
  sumarDias,
  sumarMeses,
  tituloMes,
} from "@/lib/dominio/quirofano/dia";
import type { Taller } from "./taller";

/** La hoja de captura. El aviso con «Deshacer» va dentro mientras está abierta. */
export function HojaCaptura({
  t,
  titulo,
  descripcion,
  pie,
  escrito = false,
  children,
}: {
  t: Taller;
  titulo: string;
  descripcion?: string;
  pie?: ReactNode;
  /** Ya hay algo escrito: tocar fuera no la cierra. */
  escrito?: boolean;
  children: ReactNode;
}) {
  return (
    <Hoja
      abierto={t.abierta}
      alCerrar={t.cerrar}
      titulo={titulo}
      descripcion={descripcion}
      tituloLargo
      cerrarConGesto={!escrito}
      acciones={pie ? <div className="grid w-full gap-2">{pie}</div> : undefined}
    >
      <div className="ca-cap" data-captura="">
        {children}
      </div>
      {t.abierta ? t.aviso : null}
    </Hoja>
  );
}

export function Grupo({ titulo, children }: { titulo: ReactNode; children?: ReactNode }) {
  return (
    <section className="ca-grupo">
      <h3>{titulo}</h3>
      {children}
    </section>
  );
}

export function Nota({
  tono,
  icono,
  children,
}: {
  tono?: "naranja" | "rojo" | "azul";
  icono: NombreIcono;
  children: ReactNode;
}) {
  return (
    <p className={clases("ca-nota", tono)} role="status">
      <Icono nombre={icono} tamano={17} className="flex-none" />
      <span>{children}</span>
    </p>
  );
}

export interface OpcionCaptura {
  valor: string;
  etiqueta: string;
  /** Lo que conviene saber antes de elegirla, en naranja. */
  nota?: string | null;
  deshabilitada?: boolean;
}

export function Opciones({
  etiqueta,
  opciones,
  valor,
  alElegir,
  ocupado = false,
}: {
  etiqueta: string;
  opciones: readonly OpcionCaptura[];
  /** Sin él, son botones que hacen algo al tocarlos. */
  valor?: string;
  alElegir: (valor: string) => void;
  ocupado?: boolean;
}) {
  return (
    <div className="ca-opc" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          disabled={o.deshabilitada || ocupado}
          aria-pressed={valor === undefined ? undefined : o.valor === valor}
          onClick={() => alElegir(o.valor)}
        >
          <span>
            {o.etiqueta}
            {o.nota ? <small>{o.nota}</small> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Una guardia con quién queda; al tocar el botón, a quién poner de suplente. */
export function RenglonGuardia({
  g,
  reglas,
  candidatos,
  alElegir,
  alPoner,
  ocupado = false,
  children,
}: {
  g: GuardiaAgenda;
  reglas: Leido["reglas"];
  /** Los que están libres, si se está eligiendo; vacío, nadie. */
  candidatos: readonly { id: string; nombre: string; nota?: string | null }[] | null;
  alElegir: () => void;
  alPoner: (residente: string) => void;
  ocupado?: boolean;
  children?: ReactNode;
}) {
  return (
    <li>
      <div className="ca-g-ren">
        <span>
          <b>
            {mayuscula(conDia(g.dia))} · guardia {g.guardia?.nombre}
          </b>
          <small className={g.corta ? "naranja" : undefined}>
            {textoCorta(g, reglas) || `Quedan ${g.cubren.length + (g.suplente ? 1 : 0)}`}
            {g.suplente ? ` · suple ${g.suplente.nombre}` : ""}
          </small>
        </span>
        {children}
        {candidatos ? (
          <div className="ancho">
            {candidatos.length ? (
              <Opciones
                etiqueta={`Suplente de guardia, ${conDia(g.dia)}`}
                opciones={candidatos.map((p) => ({
                  valor: p.id,
                  etiqueta: p.nombre,
                  nota: p.nota,
                }))}
                ocupado={ocupado}
                alElegir={alPoner}
              />
            ) : (
              <p className="ca-leve">Ningún residente está libre ese día</p>
            )}
          </div>
        ) : g.corta || g.suplente ? (
          <div className="ancho">
            <Boton variante="secundario" tamano="compacto" disabled={ocupado} onClick={alElegir}>
              {g.suplente ? "Cambiar" : "Poner"} suplente de guardia
            </Boton>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export const TODAVIA_SIN = "";
export const DE_FUERA = "fuera";

/** A quién poner de suplente: médicos de base, con quien ya falta esos días. */
export function opcionesDeSuplente(
  para: ParaCapturar,
  l: Leido,
  persona: string,
  { desde, hasta }: { desde: string; hasta: string },
  /** El que ya estaba: si es de fuera, solo se ofrece en su propia ausencia. */
  actual: string | null = null,
): OpcionCaptura[] {
  return [
    ...para.personas
      .filter((p) => !esResidente(p) && p.id !== persona && (!p.deFuera || p.id === actual))
      .map((p) => {
        const a = l.ausencias.find(
          (x) => x.persona.id === p.id && x.desde <= hasta && x.hasta >= desde,
        );
        return {
          valor: p.id,
          etiqueta: p.nombre,
          nota: a
            ? `Ausente ${textoDelAl(a.desde > desde ? a.desde : desde, a.hasta < hasta ? a.hasta : hasta)}`
            : p.deFuera
              ? "De fuera del servicio"
              : null,
        };
      }),
    { valor: DE_FUERA, etiqueta: "De fuera del servicio" },
    { valor: TODAVIA_SIN, etiqueta: "Todavía sin suplente" },
  ];
}

/** «Desde» y «Hasta»: el que está activo es el que cambia al tocar un día. */
export function Extremos({
  desde,
  hasta,
  activo,
  alActivar,
}: {
  desde: string;
  hasta: string;
  activo: "desde" | "hasta";
  alActivar: (cual: "desde" | "hasta") => void;
}) {
  return (
    <div className="ca-extremos" role="group" aria-label="Fechas">
      {(["desde", "hasta"] as const).map((cual) => (
        <button
          key={cual}
          type="button"
          aria-pressed={activo === cual}
          onClick={() => alActivar(cual)}
        >
          <small>{cual === "desde" ? "Desde" : "Hasta"}</small>
          {mayuscula(conDia(cual === "desde" ? desde : hasta))}
        </button>
      ))}
    </div>
  );
}

/** El calendario pequeño: un mes, con lo elegido y una marca por día. */
export function MesChico({
  mes,
  alCambiarMes,
  leido,
  desde,
  hasta,
  marca,
  deshabilitado,
  conSinVacaciones = false,
  alElegir,
}: {
  /** Cualquier día del mes. */
  mes: string;
  alCambiarMes: (mes: string) => void;
  leido: Leido;
  desde?: string;
  hasta?: string;
  /** La letra de su guardia, o «punto». */
  marca?: (dia: string) => string | null;
  deshabilitado?: (dia: string) => boolean;
  conSinVacaciones?: boolean;
  alElegir: (dia: string) => void;
}) {
  const primero = inicioDeMes(mes);
  const siguiente = sumarMeses(primero, 1);
  const dias: string[] = [];
  for (let d = primero; d < siguiente; d = sumarDias(d, 1)) dias.push(d);
  const lunes = lunesDe(primero);
  const columna = 1 + [0, 1, 2, 3, 4, 5, 6].findIndex((i) => sumarDias(lunes, i) === primero);
  return (
    <div>
      <div className="ca-mini-cab">
        <button
          type="button"
          aria-label="Mes anterior"
          onClick={() => alCambiarMes(sumarMeses(primero, -1))}
        >
          <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} className="rotate-180" />
        </button>
        <b aria-live="polite">{tituloMes(primero)}</b>
        <button type="button" aria-label="Mes siguiente" onClick={() => alCambiarMes(siguiente)}>
          <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} />
        </button>
      </div>
      <div className="ca-mini">
        {["L", "M", "X", "J", "V", "S", "D"].map((d) => (
          <span key={d} aria-hidden="true">
            {d}
          </span>
        ))}
        {dias.map((d, i) => {
          const m = marca?.(d);
          const festivo = festivoDe(leido, d);
          const dentro = !!desde && !!hasta && d >= desde && d <= hasta;
          const sinVacaciones =
            conSinVacaciones && leido.sinVacaciones.some((f) => d >= f.desde && d <= f.hasta);
          return (
            <button
              key={d}
              type="button"
              data-dia={d}
              disabled={deshabilitado?.(d)}
              style={i ? undefined : { gridColumn: columna }}
              className={clases(
                !esHabil(leido, d) && "nh",
                d === leido.hoy && "hoy",
                dentro && "r",
                d === desde && "r1",
                d === hasta && "r2",
                sinVacaciones && "ca-rayado",
              )}
              aria-pressed={dentro}
              aria-label={[
                fechaLarga(d),
                festivo,
                m && (m === "punto" ? "marcado" : `guardia ${m}`),
                sinVacaciones && "sin vacaciones de residentes",
              ]
                .filter(Boolean)
                .join(", ")}
              onClick={() => alElegir(d)}
            >
              {Number(d.slice(8))}
              {m ? <em>{m === "punto" ? <i /> : m}</em> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Un solo día: se lee completo y al tocarlo se abre el mes. */
export function UnDia({
  dia,
  alCambiar,
  mes,
  alCambiarMes,
  leido,
}: {
  dia: string;
  alCambiar: (dia: string) => void;
  /** Nulo: cerrado. */
  mes: string | null;
  alCambiarMes: (mes: string | null) => void;
  leido: Leido;
}) {
  return (
    <div className="ca-calc">
      {mes ? (
        <MesChico
          mes={mes}
          alCambiarMes={alCambiarMes}
          leido={leido}
          desde={dia}
          hasta={dia}
          alElegir={(d) => {
            alCambiar(d);
            alCambiarMes(null);
          }}
        />
      ) : (
        <button
          type="button"
          className="ca-fecha"
          aria-label={`Cambiar la fecha: ${fechaLarga(dia)}`}
          onClick={() => alCambiarMes(dia)}
        >
          {mayuscula(fechaLarga(dia))}
          <Icono nombre="calendario" tamano={18} className="text-acento" />
        </button>
      )}
    </div>
  );
}

/** «Ausente ese día» o «Opera a esa hora», al elegir a otro cirujano. */
export const notaDeAusencia = (l: Leido, persona: string, dia: string): string | null => {
  const a = ausenteEl(l, persona, dia);
  return a ? `Ausente hasta el ${diaYMes(a.hasta)}` : null;
};
