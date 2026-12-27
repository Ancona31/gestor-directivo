import { headers } from "next/headers";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerActas } from "@/lib/datos/quirofano/colegiada-directorio";
import type { EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";
import { enlaceDelDiaDelModerador } from "@/lib/servidor/quirofano/programacion-publica";
import { origenPublico } from "@/lib/servidor/origen";
import { EnlaceYActas } from "./EnlaceYActas";

/**
 * Lo de E4C bajo el ciclo de la colegiada (Configuración › Colegiada y /colegiada): el enlace
 * público de la colegiada, que es siempre el mismo (1489; solo el moderador: a los demás no se les pinta), y las actas (solo moderadores: P4 cerró el permiso de cualquiera que vea la
 * colegiada).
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
    estado.moderador
      ? enlaceDelDiaDelModerador(cliente, { accion: "leer", que: "colegiada" }, origen).catch(
          () => null,
        )
      : null,
  ]);
  return (
    <EnlaceYActas
      enlace={enlace?.ok ? enlace.enlace : null}
      // P4: el acta solo la imprimen (y la ven listada) los moderadores; la base lo vuelve a decir.
      actas={actas?.moderador ? actas : null}
      zona={estado.zona}
    />
  );
}
