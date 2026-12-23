"use client";

import type { ReactNode } from "react";
import { ControlSegmentado, Icono } from "@/componentes/ui";
import { PildoraBloque } from "@/componentes/navegacion/PildoraBloque";
import { useMarco } from "@/componentes/ui/contexto-marco";
import "./telefono.css";

export type VistaCal = "dia" | "semana" | "mes";

const VISTAS: { valor: VistaCal; etiqueta: string }[] = [
  { valor: "dia", etiqueta: "Día" },
  { valor: "semana", etiqueta: "Semana" },
  { valor: "mes", etiqueta: "Mes" },
];

/** La barra de arriba: cambiar de bloque, Día · Semana · Mes y los botones de cada pantalla. */
export function CabeceraTelefono({
  ruta,
  siglas,
  titulo,
  inicio,
  vista,
  alVista,
  vistas = VISTAS,
  children,
}: {
  /** La ruta de la pantalla (para el selector de bloques). */
  ruta: string;
  /** Siglas del servicio junto al icono (colegiada). */
  siglas?: string;
  /** Nombre de la pantalla, para lectores de pantalla. */
  titulo: string;
  /** En lugar del selector de bloques: «‹» para quien no tiene más app que esta pantalla. */
  inicio?: ReactNode;
  vista: string;
  alVista: (v: string) => void;
  vistas?: { valor: string; etiqueta: string }[];
  children?: ReactNode;
}) {
  // Quien tiene jefatura ve todos los bloques; los demás, solo Piso y Quirófano.
  const { conBarraSuperior: esJefe } = useMarco();
  return (
    <header className="qt qt-cab">
      <h1 className="sr-only">{titulo}</h1>
      {inicio ?? <PildoraBloque activo={ruta} compacta siglas={siglas} personal={!esJefe} />}
      <span className="qt-seg">
        <ControlSegmentado
          etiqueta="Vista"
          valor={vista}
          alCambiar={alVista}
          opciones={vistas}
          anchoCompleto
        />
      </span>
      {children}
    </header>
  );
}

/** Botón de icono de 44 px, con su nombre en burbuja y un contador si lo tiene. */
export function BotonIcono({
  icono,
  etiqueta,
  cuenta = 0,
  ...props
}: {
  icono: Parameters<typeof Icono>[0]["nombre"];
  etiqueta: string;
  cuenta?: number;
} & Omit<React.ComponentProps<"button">, "children">) {
  return (
    <button
      type="button"
      {...props}
      className={["qt-ib", props.className].filter(Boolean).join(" ")}
      aria-label={cuenta ? `${etiqueta}: ${cuenta}` : etiqueta}
      data-pista={etiqueta}
    >
      <Icono nombre={icono} tamano={21} />
      {cuenta ? (
        <span className="qt-n" aria-hidden="true">
          {cuenta}
        </span>
      ) : null}
    </button>
  );
}

/** El renglón del día elegido: su nombre, «Hoy», avisos cortos y las semanas. */
export function RenglonDia({
  titulo,
  alHoy,
  anterior,
  siguiente,
  acciones,
  children,
}: {
  titulo: string;
  /** Sin él, ya es hoy. */
  alHoy?: () => void;
  anterior: { etiqueta: string; alTocar: () => void };
  siguiente: { etiqueta: string; alTocar: () => void };
  /** Botones junto a las flechas. */
  acciones?: ReactNode;
  /** Avisos cortos junto al título. */
  children?: ReactNode;
}) {
  const paso = (x: { etiqueta: string; alTocar: () => void }, dir: -1 | 1) => (
    <button
      type="button"
      className="qt-ib"
      onClick={x.alTocar}
      aria-label={x.etiqueta}
      data-pista={x.etiqueta}
      data-ms-sobrevolar={`paso|${dir}`}
      data-ms-sobrevolar-texto={x.etiqueta}
    >
      <Icono nombre="chevron-derecha" tamano={19} className={dir < 0 ? "rotate-180" : undefined} />
    </button>
  );
  return (
    <div className="qt qt-linea">
      <h2 aria-live="polite">{titulo}</h2>
      {alHoy ? (
        <button type="button" className="qt-hoy" onClick={alHoy}>
          Hoy
        </button>
      ) : null}
      {children}
      <span className="qt-linea-f">
        {acciones}
        {paso(anterior, -1)}
        {paso(siguiente, 1)}
      </span>
    </div>
  );
}

/** Los botones de abajo: «Deshacer», la cola y lo que cada pantalla agregue. */
export function PieTelefono({ children }: { children: ReactNode }) {
  return <div className="qt qt-pie">{children}</div>;
}

/** Con algo tomado, en lugar del pie: a quién, qué tocar, su tiempo y «Cancelar». */
export function BarraToma({
  titulo,
  sub,
  alCancelar,
  children,
  datos,
}: {
  titulo: ReactNode;
  sub: string;
  alCancelar: () => void;
  children?: ReactNode;
  datos?: Record<`data-${string}`, string | undefined>;
}) {
  return (
    <div className="qt qt-toma" role="status" {...datos}>
      <div className="qt-toma-f">
        <span className="qt-toma-t">
          <b>{titulo}</b>
          <small>{sub}</small>
        </span>
        <button
          type="button"
          className="qt-ib"
          onClick={alCancelar}
          aria-label="Cancelar"
          data-pista="Cancelar"
        >
          <Icono nombre="cruz" tamano={20} />
        </button>
      </div>
      {children ? <div className="qt-toma-c">{children}</div> : null}
    </div>
  );
}
