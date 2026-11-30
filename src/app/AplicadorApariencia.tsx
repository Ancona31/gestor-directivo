"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { aparienciaParaRuta, aplicarEnDocumento } from "@/lib/apariencia/cliente";

/**
 * Mantiene la apariencia de <html> al navegar sin recargar. El primer pintado ya lo resolvió el
 * guion del <head> (layout.tsx); esto cubre lo que el guion no ve: ir de una pantalla con sesión
 * a una de fábrica (salir → /entrar) y el remontaje de React en desarrollo, que borra los
 * atributos que puso el guion. Antes de pintar (useLayoutEffect) y sin cambiar nada si ya está.
 */
export function AplicadorApariencia() {
  const ruta = usePathname();
  useLayoutEffect(() => {
    aplicarEnDocumento(aparienciaParaRuta(ruta));
  }, [ruta]);
  return null;
}
