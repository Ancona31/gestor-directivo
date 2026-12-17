import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista } from "@/componentes/ui";
import { cuandoCorto } from "@/lib/dominio/tablero";
import { hora, plural } from "../../_piso/formato";
import { AvisosAcceso } from "../_componentes/AvisosAcceso";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerAvisosAcceso, leerDispositivos, RUTA_DISPOSITIVOS } from "../datos";
import { Accesos } from "./Accesos";
import { leerAccesos } from "./datos";

export const metadata: Metadata = { title: "Accesos · Jefatura" };

/**
 * Jefatura › Accesos (docs/especificacion/acceso.md §7; maqueta J y K): quién ya entra y a quién le
 * falta, «Agregar personas» con la hoja de códigos y, en el «⋯» de cada persona, los códigos, sus
 * equipos y su foto. Arriba, los avisos de acceso sin leer; abajo, el camino a Dispositivos (la
 * computadora del piso y los dispositivos sueltos).
 */
export default function PaginaAccesos() {
  return (
    <MarcoJefatura activo="/jefatura/accesos">
      <Suspense fallback={<CargandoPantalla titulo="Accesos" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [lectura, dispositivos, accesos] = await Promise.all([
    leerAccesos(),
    leerDispositivos(),
    leerAvisosAcceso(),
  ]);
  const ahora = new Date();
  const cuando: Record<string, string> = {};
  // Solo avisos de acceso: las altas de pacientes (accesos.otros) van en el tablero (/jefatura).
  for (const a of accesos.avisos) cuando[a.id] = cuandoCorto(a.creado, ahora);
  for (const p of accesos.pinesSinAviso)
    cuando[`pin-${p.personaId}`] = `hasta las ${hora(p.hasta)}`;

  return (
    <Accesos
      lectura={lectura}
      arriba={
        accesos.avisos.length + accesos.pinesSinAviso.length ? (
          <section
            aria-label="Avisos de acceso"
            className="esquina-continua overflow-hidden rounded-grupo bg-superficie py-1.5"
          >
            <AvisosAcceso avisos={accesos.avisos} pines={accesos.pinesSinAviso} cuando={cuando} />
          </section>
        ) : null
      }
      abajo={
        <Lista titulo="Dispositivos">
          <FilaLista
            href={RUTA_DISPOSITIVOS}
            icono="telefono"
            colorIcono="gris"
            titulo="Dispositivos con acceso"
            detalle={
              accesos.dispositivosNuevos
                ? `${plural(accesos.dispositivosNuevos, "nuevo", "nuevos")} por revisar`
                : "Cerrar un dispositivo suelto y la computadora del piso"
            }
            valor={String(dispositivos.length)}
          />
        </Lista>
      }
    />
  );
}
