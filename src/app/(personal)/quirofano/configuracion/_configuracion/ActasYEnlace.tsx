import { headers } from "next/headers";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerActas } from "@/lib/datos/quirofano/colegiada-directorio";
import type { EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";
import { enlaceDeLaColegiada } from "@/lib/servidor/quirofano/programacion-publica";
import { origenPublico } from "@/lib/servidor/origen";
import { EnlaceYActas } from "./EnlaceYActas";

/**
 * Lo de E4C bajo el ciclo de la colegiada (Configuración › Colegiada y /colegiada): el enlace
 * público de la colegiada vigente (solo el moderador; a los demás `enlaceDelModerador` les dice que
 * no y no se pinta) y las actas (quien ve la colegiada).
 */
export async function ActasYEnlace({
  cliente,
  estado,
}: {
  cliente: ClienteSupabase;
  estado: EstadoColegiada;
}) {
  const origen = origenPublico(await headers());
  const [actas, enlace] = await Promise.all([
    leerActas(cliente).catch(() => null),
    estado.moderador && estado.vigente
      ? enlaceDeLaColegiada(cliente, estado.vigente.id, origen).catch(() => null)
      : null,
  ]);
  return (
    <EnlaceYActas enlace={enlace?.ok ? enlace.enlace : null} actas={actas} zona={estado.zona} />
  );
}
