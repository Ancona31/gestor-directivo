import type { ButtonHTMLAttributes, ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

/**
 * Estilos de botón de iOS:
 *   relleno (= primario)   azul sólido, texto blanco — uno por pantalla
 *   tintado (= secundario) fondo azul tenue, texto azul
 *   gris                   relleno gris de sistema, texto azul
 *   plano (= sutil)        solo texto azul
 *   vidrio                 vidrio claro (sobre imágenes, ambientes o barras)
 *   peligro                rojo sólido · peligro-tintado: rojo tenue, texto rojo
 * Al presionar se hunde con resorte (4A: 0.95, regreso 0.55 · 0.36 s), ver ResortePresion.
 * Los nombres de la primera vuelta (primario, secundario, sutil) siguen valiendo.
 */
export type VarianteBoton =
  | "primario"
  | "relleno"
  | "secundario"
  | "tintado"
  | "gris"
  | "sutil"
  | "plano"
  | "vidrio"
  | "peligro"
  | "peligro-tintado";
/** compacto (dibujo 36 px, área 44) · normal 44 px · grande 52 px (pase de visita). */
export type TamanoBoton = "compacto" | "normal" | "grande";
/** auto: lo que mida el texto · completo: siempre 100 % · movil: 100 % solo en pantallas chicas. */
export type AnchoBoton = "auto" | "completo" | "movil";
/** capsula (por omisión, iOS 26) o redondeada (esquinas de 12 px, para botones anchos en grupos). */
export type FormaBoton = "capsula" | "redondeada";

const variantes: Record<VarianteBoton, string> = {
  primario: "bg-acento-solido text-sobre-acento active:bg-acento-solido-presionado",
  relleno: "bg-acento-solido text-sobre-acento active:bg-acento-solido-presionado",
  secundario: "bg-acento-suave text-acento active:brightness-95",
  tintado: "bg-acento-suave text-acento active:brightness-95",
  gris: "bg-relleno text-acento active:bg-relleno-fuerte",
  sutil: "bg-transparent text-acento active:opacity-50",
  plano: "bg-transparent text-acento active:opacity-50",
  vidrio: "vidrio vidrio-barra text-texto texto-sobre-vidrio",
  peligro: "bg-rojo text-sobre-rojo active:brightness-90",
  "peligro-tintado": "bg-rojo-suave text-rojo-texto active:brightness-95",
};

const tamanos: Record<TamanoBoton, string> = {
  compacto:
    "h-9 px-3.5 text-subencabezado font-semibold gap-1.5 relative after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
  normal: "min-h-toque px-5 text-cuerpo font-semibold gap-2",
  grande: "min-h-[3.25rem] px-6 text-cuerpo font-semibold gap-2",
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
  forma?: FormaBoton;
}

/** Clases de botón, para dar el mismo aspecto a un <Link> u otro elemento. */
export function clasesBoton({
  variante = "primario",
  tamano = "normal",
  ancho = "auto",
  forma = "capsula",
}: OpcionesClasesBoton = {}) {
  return clases(
    "inline-flex select-none items-center justify-center whitespace-nowrap",
    // Respuesta inmediata al presionar: se hunde con resorte (ResortePresion).
    "boton-resorte transition-[background-color,opacity,filter] duration-(--duracion-instante) ease-out",
    "disabled:cursor-not-allowed [&:disabled:not([aria-busy])]:opacity-40",
    "aria-busy:cursor-progress",
    forma === "capsula" ? "rounded-full" : "rounded-md",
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
  forma,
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
  const tamanoIcono = tamano === "compacto" ? 17 : 19;
  return (
    <button
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={clases(clasesBoton({ variante, tamano, ancho, forma }), className)}
      {...resto}
    >
      {cargando ? (
        <IndicadorActividad />
      ) : icono ? (
        <Icono nombre={icono} tamano={tamanoIcono} grosor={2.2} />
      ) : null}
      {cargando && textoCargando ? textoCargando : children}
      {!cargando && iconoFinal ? (
        <Icono nombre={iconoFinal} tamano={tamanoIcono} grosor={2.2} />
      ) : null}
    </button>
  );
}

/** Indicador de actividad de iOS (rayos que giran). */
export function IndicadorActividad({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={clases("size-[1.1em] shrink-0 animate-girar", className)}
    >
      {Array.from({ length: 8 }, (_, i) => (
        <line
          key={i}
          x1="12"
          y1="3"
          x2="12"
          y2="7.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity={0.25 + (i / 8) * 0.75}
          transform={`rotate(${i * 45} 12 12)`}
        />
      ))}
    </svg>
  );
}
