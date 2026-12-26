"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Sin sesión no hay canal en vivo: se vuelve a leer cada dos minutos y al regresar a la pantalla. */
const CADA_MS = 120_000;

export function AlDia() {
  const router = useRouter();
  useEffect(() => {
    let ultima = Date.now();
    const leer = () => {
      if (document.visibilityState !== "visible") return;
      ultima = Date.now();
      router.refresh();
    };
    // Al regresar, solo si ya pasó un rato: cambiar de aplicación no gasta lecturas.
    const alVolver = () => {
      if (Date.now() - ultima > 15_000) leer();
    };
    const t = window.setInterval(leer, CADA_MS);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [router]);
  return null;
}
