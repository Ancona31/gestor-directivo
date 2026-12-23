"use client";

/**
 * «Tomar foto», «Galería» y «PDF»: las tres entradas de un papel que se sube (Ángel, 18 dic:
 * «todo como lo tiene Piso»). Mismos textos, iconos y comportamiento que Piso (Adjuntos.tsx,
 * ElegirFoto y «Elegir un PDF que ya tengo»; FotoHoja y FotoFormato):
 *  - «Tomar foto» (cámara): abre la cámara trasera directo (`capture="environment"`). En escritorio,
 *    donde no hay cámara, el navegador abre el selector de archivos, igual que en Piso.
 *  - «Galería» (cuadrícula): fotos ya tomadas (o archivos, en escritorio).
 *  - «PDF» (documento): un PDF que ya se tiene.
 * Esta pieza solo elige: quien la usa manda la foto al recorte (RecorteDocumento) y el PDF directo.
 *
 * Dos aspectos: `botones` (botones compactos, en renglones de ajustes) y `enlaces` (pastillas de
 * texto en color, junto a los archivos ya elegidos). Los tres tienen texto: no necesitan burbuja.
 * Se acomodan solos: si no caben en una fila, bajan al siguiente renglón (nunca se encogen ni se
 * enciman).
 */
import { useRef, type ChangeEvent } from "react";
import { Boton, Icono, clases, type NombreIcono } from "@/componentes/ui";

export type OrigenArchivo = "camara" | "galeria" | "pdf";

const ENTRADAS: readonly { origen: OrigenArchivo; texto: string; icono: NombreIcono }[] = [
  { origen: "camara", texto: "Tomar foto", icono: "camara" },
  { origen: "galeria", texto: "Galería", icono: "cuadricula" },
  { origen: "pdf", texto: "PDF", icono: "documento" },
];

export function ElegirFotoOPdf({
  alElegir,
  aspecto = "enlaces",
  deshabilitado = false,
  etiqueta,
  className,
  ...datos
}: {
  /** Lo elegido y de dónde vino (las fotos van al recorte; el PDF, directo). */
  alElegir: (archivos: File[], origen: OrigenArchivo) => void;
  aspecto?: "botones" | "enlaces";
  deshabilitado?: boolean;
  /** Nombre del grupo para el lector de pantalla («Foto del acta firmada»). */
  etiqueta: string;
  className?: string;
} & { [dato: `data-${string}`]: string | undefined }) {
  const entradas = useRef<Record<OrigenArchivo, HTMLInputElement | null>>({
    camara: null,
    galeria: null,
    pdf: null,
  });
  const elegir = (origen: OrigenArchivo) => (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (archivos.length) alElegir(archivos, origen);
  };
  return (
    <div
      role="group"
      aria-label={etiqueta}
      className={clases("flex flex-wrap items-center gap-2", className)}
      {...datos}
    >
      {ENTRADAS.map(({ origen, texto, icono }) => (
        <span key={origen} className="contents">
          <input
            ref={(n) => {
              entradas.current[origen] = n;
            }}
            type="file"
            accept={origen === "pdf" ? "application/pdf" : "image/*"}
            capture={origen === "camara" ? "environment" : undefined}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-entrada={origen}
            onChange={elegir(origen)}
          />
          {aspecto === "botones" ? (
            <Boton
              tamano="compacto"
              variante={origen === "camara" ? "tintado" : "gris"}
              icono={icono}
              disabled={deshabilitado}
              onClick={() => entradas.current[origen]?.click()}
              data-elegir={origen}
              className="shrink-0"
            >
              {texto}
            </Boton>
          ) : (
            <button
              type="button"
              disabled={deshabilitado}
              onClick={() => entradas.current[origen]?.click()}
              data-elegir={origen}
              className="relative inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-pie font-semibold whitespace-nowrap text-acento disabled:opacity-50 [@media(hover:hover)]:hover:bg-acento-suave"
            >
              <Icono nombre={icono} tamano={14} />
              {texto}
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
