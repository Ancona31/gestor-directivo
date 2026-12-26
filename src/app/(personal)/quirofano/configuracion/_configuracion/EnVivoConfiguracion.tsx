"use client";

import { useRouter } from "next/navigation";
import { useEnVivoQuirofano } from "./en-vivo";

/**
 * Pone al día una pantalla de la configuración del quirófano que pinta el servidor (Salas y horario,
 * S5) cuando otra sesión de la unidad cambia algo: vuelve a pedir la página (el aviso del canal no
 * trae datos). La pieza toma lo nuevo sin perder lo que se está escribiendo (el momento seguro).
 */
export function EnVivoConfiguracion({ huella }: { huella: string | null }) {
  const router = useRouter();
  useEnVivoQuirofano(() => router.refresh(), huella);
  return null;
}
