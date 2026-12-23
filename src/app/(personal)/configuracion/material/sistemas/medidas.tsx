"use client";

import { ControlSegmentado, Icono } from "@/componentes/ui";
import { avisoDeMedida } from "@/lib/material/rangos";
import {
  MEDIDA_MAX,
  nombreDeRenglon,
  partesDeRenglon,
  type RenglonSistema,
} from "@/lib/material/sistemas";

/** El nombre del renglón con su medida fija resaltada: «Clavillo de Kirschner liso 2.0 mm». */
export function NombreDeRenglon({ r }: { r: RenglonSistema }) {
  const { nombre, medida } = partesDeRenglon(r);
  return (
    <>
      {nombre}
      {medida ? <span className="whitespace-nowrap text-acento"> {medida}</span> : null}
    </>
  );
}

/** «Viene puesta» (entra de golpe al elegir el sistema) u «Opcional» (a un toque). */
export function PuestaUOpcional({
  r,
  alCambiar,
}: {
  r: RenglonSistema;
  alCambiar: (opcional: boolean) => void;
}) {
  return (
    <ControlSegmentado
      etiqueta={`${nombreDeRenglon(r)}, al elegir el sistema`}
      opciones={[
        { valor: "puesta", etiqueta: "Viene puesta" },
        { valor: "opcional", etiqueta: "Opcional" },
      ]}
      valor={r.opcional ? "opcional" : "puesta"}
      alCambiar={(v) => alCambiar(v === "opcional")}
      className="shrink-0"
    />
  );
}

/** Campo corto de la medida fija de una pieza. */
export function CampoMedida({
  id,
  r,
  alCambiar,
  alTerminar,
  enfocar = false,
}: {
  id: string;
  r: Extract<RenglonSistema, { tipo: "pieza" }>;
  alCambiar: (medida: string) => void;
  /** Al salir o con Enter: el número recibe su unidad. */
  alTerminar: () => void;
  enfocar?: boolean;
}) {
  return (
    <input
      id={id}
      value={r.medida ?? ""}
      onChange={(e) => alCambiar(e.currentTarget.value)}
      onBlur={alTerminar}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      // Solo cuando la persona pidió escribirla.
      autoFocus={enfocar}
      maxLength={MEDIDA_MAX}
      autoComplete="off"
      enterKeyHint="done"
      placeholder="p. ej. 2.0 mm"
      aria-label={`Medida de ${partesDeRenglon(r).nombre}, opcional`}
      aria-describedby={`${id}-aviso`}
      className="min-h-11 w-32 rounded-[10px] bg-relleno px-3 text-cuerpo text-texto tabular-nums outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
    />
  );
}

/** Aviso (no bloqueo) si la medida se sale de lo que el catálogo dice de la clave. */
export function AvisoDeMedida({ id, r }: { id: string; r: RenglonSistema }) {
  const aviso = r.tipo === "pieza" ? avisoDeMedida(r.medida, r.descripcion) : null;
  return (
    <p id={`${id}-aviso`} role="status" className="text-pie text-naranja-texto empty:hidden">
      {aviso ? (
        <span className="inline-flex items-start gap-1">
          <Icono nombre="atencion" tamano={13} grosor={2.6} className="mt-0.5 shrink-0" />
          {aviso}
        </span>
      ) : null}
    </p>
  );
}

/** Acción de texto dentro de un renglón («Fijar medida», «Otra medida»). */
export function AccionDeRenglon({
  icono,
  ayuda,
  etiqueta,
  alTocar,
  children,
}: {
  icono?: "mas" | "documento";
  ayuda?: string;
  etiqueta?: string;
  alTocar: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={alTocar}
      title={ayuda}
      aria-label={etiqueta}
      className="relative inline-flex min-h-8 items-center gap-1 rounded-[8px] px-1 text-subencabezado font-semibold whitespace-nowrap text-acento after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
    >
      {icono ? <Icono nombre={icono} tamano={14} grosor={2.6} /> : null}
      {children}
    </button>
  );
}
