"use client";

import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { ReactNode } from "react";
import { Icono, Menu, type ElementoMenu } from "@/componentes/ui";
import type { VistaMs } from "@/lib/datos/quirofano/mi-servicio/carga";

const VISTAS: { v: VistaMs; texto: string }[] = [
  { v: "dia", texto: "Día" },
  { v: "semana", texto: "Semana" },
  { v: "mes", texto: "Mes" },
];

/**
 * La barra de «Mi servicio» en un renglón: título con su burbuja (qué se ve), ‹ › Hoy, el periodo,
 * Día | Semana | Mes, las pastillas (Urgencias, sin código, sin cierre), «Deshacer» y el menú ⋯.
 */
export function BarraMiServicio({
  inicio,
  ayuda,
  periodo,
  vista,
  alVista,
  alMover,
  alHoy,
  pastillas,
  guardando,
  puedeDeshacer,
  textoDeshacer,
  alDeshacer,
  menu,
  rutaAjustes = null,
  rutaCirugias = null,
}: {
  inicio?: ReactNode;
  ayuda: string;
  periodo: string;
  vista: VistaMs;
  alVista(v: VistaMs): void;
  alMover(sentido: -1 | 1): void;
  alHoy(): void;
  pastillas: ReactNode;
  /** Se está guardando algo: «Deshacer» espera. */
  guardando: boolean;
  puedeDeshacer: boolean;
  textoDeshacer: string;
  alDeshacer(): void;
  menu: ElementoMenu[];
  rutaAjustes?: string | null;
  /** «Cirugías»: todas las del servicio en la semana (la vista concentrada de la mesa). */
  rutaCirugias?: string | null;
}) {
  const deshacer = guardando
    ? "Se está guardando"
    : puedeDeshacer
      ? `Deshacer: ${textoDeshacer}`
      : "Nada que deshacer";
  const nombre = vista === "dia" ? "día" : vista === "mes" ? "mes" : "semana";
  return (
    <div className="ms-barra" data-ms-barra="">
      {inicio}
      <h1>Mi servicio</h1>
      <button
        type="button"
        className="mesa-ib"
        data-chico
        aria-label={`Qué se ve aquí: ${ayuda}`}
        data-mesa-pista={ayuda}
        data-ms-ayuda=""
      >
        <Icono nombre="info" tamano={17} />
      </button>
      <span className="ms-barra-nav">
        <button
          type="button"
          className="mesa-ib"
          aria-label={`${nombre === "semana" ? "Semana" : nombre === "día" ? "Día" : "Mes"} anterior`}
          data-mesa-pista={`${nombre === "semana" ? "Semana" : nombre === "día" ? "Día" : "Mes"} anterior`}
          onClick={() => alMover(-1)}
          data-ms-anterior=""
        >
          <Icono nombre="chevron-derecha" tamano={18} className="-scale-x-100" />
        </button>
        <button
          type="button"
          className="mesa-ib"
          aria-label={`${nombre === "semana" ? "Semana" : nombre === "día" ? "Día" : "Mes"} siguiente`}
          data-mesa-pista={`${nombre === "semana" ? "Semana" : nombre === "día" ? "Día" : "Mes"} siguiente`}
          onClick={() => alMover(1)}
          data-ms-siguiente=""
        >
          <Icono nombre="chevron-derecha" tamano={18} />
        </button>
      </span>
      <b className="ms-periodo" data-ms-periodo="">
        {periodo}
      </b>
      <button type="button" className="ms-hoy-b" onClick={alHoy} data-ms-ir-hoy="">
        Hoy
      </button>
      <span className="mesa-gap" />
      <div className="mesa-seg ms-seg" role="group" aria-label="Vista">
        {VISTAS.map((x) => (
          <button
            key={x.v}
            type="button"
            aria-pressed={vista === x.v}
            onClick={() => alVista(x.v)}
            data-ms-vista={x.v}
          >
            {x.texto}
          </button>
        ))}
        {rutaCirugias ? (
          <EnlaceTransicion
            href={rutaCirugias}
            transicion="avanzar"
            className="ms-seg-enlace"
            data-ms-cirugias=""
          >
            Cirugías
          </EnlaceTransicion>
        ) : null}
      </div>
      {pastillas}
      <button
        type="button"
        className="mesa-ib"
        disabled={!puedeDeshacer}
        onClick={alDeshacer}
        aria-label={deshacer}
        data-mesa-pista={deshacer}
        data-ms-deshacer=""
      >
        <Icono nombre="deshacer" tamano={18} />
      </button>
      {rutaAjustes ? (
        <EnlaceTransicion
          href={rutaAjustes}
          transicion="avanzar"
          className="mesa-ib"
          aria-label="Salas y horario"
          data-mesa-pista="Configurar salas y horario"
          data-ms-configuracion=""
        >
          <Icono nombre="engrane" tamano={18} />
        </EnlaceTransicion>
      ) : null}
      <Menu etiqueta="Más opciones" opciones={menu} />
    </div>
  );
}
