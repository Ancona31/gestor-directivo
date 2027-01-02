"use client";

import { useRouter } from "next/navigation";
import { useQuirofanoEnVivo } from "../../_mi-servicio/enVivo";

/**
 * Pone al día una pantalla de Configuración que se pinta en el servidor («Salas y horario», S5) cuando
 * otra sesión de la unidad cambia algo: vuelve a pedir la página (el aviso del canal no trae datos). Lo
 * que cambie entre leer la página (`huella`, de antes que los datos) y quedar conectada no llega como
 * aviso: se compara al conectar, como en «Mi servicio» y la mesa. Se pide con `router.refresh()` y no con
 * una acción: Next manda las acciones una tras otra, y lo que se toca mientras llega esperaría.
 */
export function EnVivoConfiguracion({
  huella,
  desde,
  hasta,
}: {
  huella: string | null;
  desde: string;
  hasta: string;
}) {
  const { refresh } = useRouter();
  useQuirofanoEnVivo(huella, desde, hasta, null, {
    pantalla: "configuracionQuirofano",
    releer: refresh,
  });
  return null;
}
