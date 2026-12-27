"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Boton, ControlSegmentado, Icono } from "@/componentes/ui";
import { useReloj } from "@/componentes/RelojDelHospital";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import {
  CAPAS_CALENDARIO,
  fechaValida,
  moverFecha,
  periodoDeVista,
  tituloPeriodo,
  TODAS_LAS_CAPAS,
  VISTAS_CALENDARIO,
  vistaValida,
  type Calendario,
  type CapaCalendario,
  type Capas,
  type VistaCalendario,
} from "@/lib/dominio/agenda-calendario";
import { useConsultaMedia } from "../useConsultaMedia";
import type { AvisoAgenda } from "@/lib/dominio/agenda-avisos";
import { Avisos } from "./Avisos";
import { useCaptura } from "./captura/useCaptura";
import { claveDe, ProveedorCalendario, useMinutoDe, type Elegido } from "./contexto";
import { Detalle } from "./Detalle";
import { DiaTelefono, MesTelefono, SemanaTelefono } from "./Listas";
import { MesAncho } from "./MesAncho";
import { DiaAncho, SemanaAncha } from "./PorHora";
import "./calendario-servicio.css";

/** Relativa: la misma pantalla con otra vista u otro día. */
const rutaDe = (vista: VistaCalendario, fecha: string) => `?vista=${vista}&fecha=${fecha}`;

/**
 * El Calendario del servicio (Administrativo): Día, Semana y Mes, con sus capas. El jefe o su
 * suplente capturan aquí mismo; los demás solo ven. Se lee de mes en mes: dentro del mes leído todo cambia en el acto; al pasar a otro, se ven sus días de una
 * vez y lo suyo llega enseguida.
 */
export function CalendarioServicio({
  calendario,
  avisos,
  avisosSinCirugias = false,
  esJefe,
  puedeFestivos = false,
  vistaInicial,
  fechaInicial,
}: {
  calendario: Calendario;
  /** Lo que el jefe tiene por resolver; nulo si no se pudo leer. */
  avisos: AvisoAgenda[] | null;
  /** En los avisos faltan las cirugías de los ausentes: no se pudieron leer. */
  avisosSinCirugias?: boolean;
  esJefe: boolean;
  /** Los festivos son de todo el hospital: solo quien configura Quirófano. */
  puedeFestivos?: boolean;
  vistaInicial: VistaCalendario;
  fechaInicial: string;
}) {
  const router = useRouter();
  const { hoy } = useReloj();
  const minuto = useMinutoDe(hoy);
  const { poner, consulta } = useDireccionPropia();
  const suVista = vistaValida(consulta.get("vista")) ?? vistaInicial;
  const suFecha = fechaValida(consulta.get("fecha")) ?? fechaInicial;
  const [vista, setVista] = useState(suVista);
  const [fecha, setFecha] = useState(suFecha);
  const [capas, setCapas] = useState<Capas>(TODAS_LAS_CAPAS);
  const [elegido, setElegido] = useState<Elegido | null>(null);
  const ancla = useRef<HTMLElement | null>(null);
  const [leyendo, iniciar] = useTransition();
  // Se ve lo que dice la dirección, también al volver con «atrás»: lo que leyó el servidor puede ser de otro
  // día. Mientras se lee, manda lo último que se tocó.
  const direccion = consulta.toString();
  const [pedida, setPedida] = useState(direccion);
  if (pedida !== direccion && !leyendo) {
    setPedida(direccion);
    setVista(suVista);
    setFecha(suFecha);
  }
  // Al hidratar no se sabe: se pintan las dos y el estilo enseña la que toca.
  const ancho = useConsultaMedia("(min-width: 768px)");

  const { desde: leidoDesde, hasta: leidoHasta } = calendario.agenda;
  const estaLeido = useCallback(
    (v: VistaCalendario, f: string) => {
      const p = periodoDeVista(v, f);
      return p.desde >= leidoDesde && p.hasta <= leidoHasta;
    },
    [leidoDesde, leidoHasta],
  );
  const leido = estaLeido(vista, fecha);

  const leer = useCallback(
    (v: VistaCalendario, f: string) =>
      iniciar(() => router.replace(rutaDe(v, f), { scroll: false })),
    [router],
  );
  // Red: lo que se está viendo siempre acaba por leerse, aunque una lectura anterior llegue después.
  useEffect(() => {
    if (!leido && !leyendo) leer(vista, fecha);
  }, [leido, leyendo, leer, vista, fecha]);

  const ir = useCallback(
    (v: VistaCalendario, f: string) => {
      setElegido(null);
      setVista(v);
      setFecha(f);
      if (estaLeido(v, f)) poner(rutaDe(v, f));
      else leer(v, f);
    },
    [estaLeido, leer, poner],
  );

  // Lo que se guardó se ve: su día y su capa.
  const irA = (dia: string, capa: CapaCalendario) => {
    setCapas((x) => ({ ...x, [capa]: true }));
    const p = periodoDeVista(vista, fecha);
    if (dia < p.desde || dia > p.hasta) ir(vista, dia);
  };
  const { captura, elementos } = useCaptura({ calendario, hoy, puedeFestivos, irA });

  const abierto = elegido && claveDe(elegido);
  const valor = useMemo(
    () => ({
      calendario,
      capas,
      mirada: { esJefe, hoy, minuto },
      leido,
      abierto,
      abrir: (e: Elegido, boton: HTMLElement) => {
        ancla.current = boton;
        setElegido((antes) => (antes && claveDe(antes) === claveDe(e) ? null : e));
      },
      verDia: (dia: string) => ir("dia", dia),
      captura: esJefe ? captura : null,
    }),
    [calendario, capas, esJefe, hoy, minuto, leido, abierto, ir, captura],
  );

  const falla = !calendario.quirofano
    ? "No se pudieron leer las cirugías ni los festivos."
    : !avisos
      ? "No se pudo leer lo que falta por resolver."
      : avisosSinCirugias
        ? "No se pudieron leer las cirugías por resolver."
        : null;

  return (
    <ProveedorCalendario valor={valor}>
      <div className="ca-pantalla" data-calendario-servicio="">
        <header>
          <div className="ca-enc">
            <h1>Calendario</h1>
            <div className="ca-nav">
              <button
                type="button"
                className="ca-flecha"
                aria-label="Anterior"
                onClick={() => ir(vista, moverFecha(vista, fecha, -1))}
              >
                <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} className="rotate-180" />
              </button>
              <Boton variante="secundario" tamano="compacto" onClick={() => ir(vista, hoy)}>
                Hoy
              </Boton>
              <button
                type="button"
                className="ca-flecha"
                aria-label="Siguiente"
                onClick={() => ir(vista, moverFecha(vista, fecha, 1))}
              >
                <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} />
              </button>
            </div>
            <p className="ca-periodo" aria-live="polite">
              {tituloPeriodo(vista, fecha)}
            </p>
            <div className="ca-vistas">
              <ControlSegmentado
                etiqueta="Vista"
                opciones={VISTAS_CALENDARIO}
                valor={vista}
                alCambiar={(v) => ir(v as VistaCalendario, fecha)}
                anchoCompleto
              />
            </div>
            {esJefe ? (
              <Boton
                tamano="compacto"
                className="ca-agregar"
                onClick={() => {
                  const dia = vista === "dia" || ancho === false ? fecha : hoy;
                  captura.agregar({ dia, puesto: dia !== hoy });
                }}
              >
                <Icono nombre="mas" tamano={17} grosor={2.4} />
                Agregar
              </Boton>
            ) : null}
          </div>
          <div className="ca-capas" role="group" aria-label="Capas">
            {CAPAS_CALENDARIO.map((c) => (
              <button
                key={c.clave}
                type="button"
                className="ca-capa"
                style={{ "--c": `var(--color-sistema-${c.color})` } as React.CSSProperties}
                aria-pressed={capas[c.clave]}
                onClick={() => setCapas((x) => ({ ...x, [c.clave]: !x[c.clave] }))}
              >
                <Icono nombre={c.icono} tamano={15} grosor={2.2} />
                {c.etiqueta}
              </button>
            ))}
          </div>
        </header>
        {esJefe && avisos ? <Avisos avisos={avisos} /> : null}
        {falla === null ? null : (
          <p
            role="status"
            className="mb-2.5 flex flex-wrap items-center gap-2 rounded-[13px] bg-naranja-suave px-3 py-2 text-[0.875rem] font-medium text-naranja-texto"
          >
            <Icono nombre="atencion" tamano={17} />
            {falla}
            <button
              type="button"
              className="min-h-8 font-semibold underline max-md:min-h-toque"
              onClick={() => iniciar(() => router.refresh())}
            >
              Reintentar
            </button>
          </p>
        )}
        <div className="ca-contenido" aria-busy={!leido}>
          {ancho === false ? null : (
            <div className={ancho === null ? "max-md:hidden" : undefined}>
              {vista === "mes" ? (
                <MesAncho fecha={fecha} />
              ) : vista === "semana" ? (
                <SemanaAncha fecha={fecha} />
              ) : (
                <DiaAncho fecha={fecha} />
              )}
            </div>
          )}
          {ancho === true ? null : (
            <div className={ancho === null ? "md:hidden" : undefined}>
              {vista === "mes" ? (
                <MesTelefono fecha={fecha} alElegir={(dia) => ir("mes", dia)} />
              ) : vista === "semana" ? (
                <SemanaTelefono fecha={fecha} />
              ) : (
                <DiaTelefono fecha={fecha} />
              )}
            </div>
          )}
        </div>
      </div>
      <Detalle
        elegido={elegido}
        ancla={ancla}
        telefono={ancho === false}
        alCerrar={() => setElegido(null)}
      />
      {esJefe ? elementos : null}
    </ProveedorCalendario>
  );
}
