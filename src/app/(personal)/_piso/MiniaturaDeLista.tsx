"use client";

import { IconoRecuadro } from "@/componentes/ui";
import { useVisible } from "@/componentes/censo/fotos/imagenes";
import { useMiniatura } from "@/componentes/censo/fotos/useMiniatura";
import type { Adjunto } from "@/lib/dominio/censo";

/**
 * El inicio de un renglón de «Estudios y documentos»: la miniatura de la foto o, si no tiene (PDF, anulado,
 * una de antes), su ícono. Nunca abre la imagen completa.
 */
export function MiniaturaDeLista({ adjunto: a }: { adjunto: Adjunto }) {
  const [ref, visible] = useVisible<HTMLSpanElement>();
  const { src } = useMiniatura(a, visible && !a.anulado_en);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-miniatura-lista={src ? "lista" : "icono"}
      className="grid size-11 shrink-0 place-items-center"
    >
      {src && !a.anulado_en ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (data:)
        <img src={src} alt="" className="esquina-continua size-11 rounded-[9px] object-cover" />
      ) : (
        <IconoRecuadro
          icono={a.tipo === "estudio" ? "radiografia" : "documento"}
          color={a.anulado_en ? "gris" : a.tipo === "estudio" ? "azul" : "naranja"}
        />
      )}
    </span>
  );
}
