import type { ButtonHTMLAttributes, ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

export type VarianteBoton = "primario" | "secundario" | "sutil" | "peligro";
/** compacto y normal miden 44 px de alto (blanco táctil mínimo); grande, 56 px. */
export type TamanoBoton = "compacto" | "normal" | "grande";
/** auto: lo que mida el texto · completo: siempre 100 % · movil: 100 % solo en pantallas chicas. */
export type AnchoBoton = "auto" | "completo" | "movil";

const variantes: Record<VarianteBoton, string> = {
  primario:
    "bg-acento-solido text-sobre-acento shadow-sutil hover:bg-acento-solido-presionado active:bg-acento-solido-presionado",
  secundario:
    "bg-superficie text-acento border border-borde-control hover:bg-superficie-presionada active:bg-superficie-presionada",
  sutil: "bg-transparent text-acento hover:bg-acento-suave active:bg-acento-suave",
  peligro: "bg-rojo text-sobre-rojo shadow-sutil hover:brightness-95 active:brightness-90",
};

const tamanos: Record<TamanoBoton, string> = {
  compacto: "min-h-toque px-3 text-nota gap-1.5 rounded-sm",
  normal: "min-h-toque px-4 text-cuerpo gap-2 rounded-md",
  grande: "min-h-toque-grande px-5 text-subtitulo gap-2 rounded-lg",
};

const anchos: Record<AnchoBoton, string> = {
  auto: "",
  completo: "w-full",
  movil: "w-full sm:w-auto",
};

export interface OpcionesClasesBoton {
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  ancho?: AnchoBoton;
}

/** Clases de botón, para dar el mismo aspecto a un <Link> u otro elemento. */
export function clasesBoton({ variante = "primario", tamano = "normal", ancho = "auto" }: OpcionesClasesBoton = {}) {
  return clases(
    "inline-flex select-none items-center justify-center font-semibold whitespace-nowrap",
    "transition-[background-color,transform,filter] duration-(--duracion-instante) ease-salida",
    "motion-safe:active:scale-[0.97]",
    "disabled:cursor-not-allowed disabled:active:scale-100 [&:disabled:not([aria-busy])]:opacity-50",
    "aria-busy:cursor-progress",
    variantes[variante],
    tamanos[tamano],
    anchos[ancho],
  );
}

export interface PropsBoton extends ButtonHTMLAttributes<HTMLButtonElement>, OpcionesClasesBoton {
  /** Muestra el indicador giratorio, bloquea el botón y anuncia "cargando". */
  cargando?: boolean;
  /** Texto que reemplaza la etiqueta mientras carga, p. ej. "Guardando…". */
  textoCargando?: string;
  icono?: NombreIcono;
  iconoFinal?: NombreIcono;
  children?: ReactNode;
}

export function Boton({
  variante,
  tamano,
  ancho,
  cargando = false,
  textoCargando,
  icono,
  iconoFinal,
  className,
  disabled,
  type = "button",
  children,
  ...resto
}: PropsBoton) {
  const tamanoIcono = tamano === "grande" ? 22 : tamano === "compacto" ? 18 : 20;
  return (
    <button
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={clases(clasesBoton({ variante, tamano, ancho }), className)}
      {...resto}
    >
      {cargando ? (
        <span
          aria-hidden="true"
          className="size-[1.1em] shrink-0 animate-girar rounded-full border-2 border-current border-r-transparent"
        />
      ) : icono ? (
        <Icono nombre={icono} tamano={tamanoIcono} />
      ) : null}
      {cargando && textoCargando ? textoCargando : children}
      {!cargando && iconoFinal ? <Icono nombre={iconoFinal} tamano={tamanoIcono} /> : null}
    </button>
  );
}
