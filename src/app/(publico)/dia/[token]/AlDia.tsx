"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** «Demasiadas consultas»: vuelve a abrir sola cada minuto, con la pantalla a la vista. */
export function VolverAAbrir() {
  const router = useRouter();
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [router]);
  return null;
}
