"use client";

import { useEffect, useRef, type ImgHTMLAttributes } from "react";

/**
 * Una foto que todavía está en el teléfono (recién tomada o ya comprimida), a la vista al instante.
 * Al cambiarla (la original por la comprimida) la de antes se queda hasta que la nueva puede
 * pintarse, sin parpadeo. Su dirección (blob:) se suelta sola.
 */
export function FotoLocal({
  foto,
  alt,
  ...resto
}: { foto: Blob; alt: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, "src">) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (!img) return;
    const url = URL.createObjectURL(foto);
    let vigente = true;
    const poner = () => {
      if (vigente) img.src = url;
    };
    if (img.hasAttribute("src")) {
      const nueva = new Image();
      nueva.src = url;
      nueva.decode().then(poner, poner);
    } else poner();
    return () => {
      vigente = false;
      URL.revokeObjectURL(url);
    };
  }, [foto]);
  // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
  return <img ref={ref} alt={alt} {...resto} />;
}
