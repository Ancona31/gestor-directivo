import { Suspense, type ReactNode } from "react";
import { Esqueleto, Pantalla } from "@/componentes/ui";
import { MarcoBloques } from "@/componentes/navegacion/MarcoBloques";
import { fechaDelEncabezado } from "@/lib/acceso/cuando";
import { leerMiFotoDeJefe, leerServicio } from "../datos";
import { ContadorEngrane, cuentasConfiguracion } from "./Contadores";

const ROL_JEFE = "Jefe de servicio";

async function MarcoListo({
  activo,
  denso,
  children,
}: {
  activo: string;
  denso: boolean;
  children: ReactNode;
}) {
  const [{ jefe, servicio }, foto] = await Promise.all([leerServicio(), leerMiFotoDeJefe()]);
  return (
    <MarcoBloques
      activo={activo}
      persona={{
        id: jefe.id,
        nombre: jefe.nombre,
        rol: ROL_JEFE,
        esJefe: true,
        tipo: "jefe",
        miAcceso: false,
        foto,
      }}
      servicio={servicio}
      fecha={fechaDelEncabezado(new Date(), jefe.zonaHoraria)}
      contador={<ContadorEngrane />}
      cuentas={cuentasConfiguracion()}
      denso={denso}
    >
      {children}
    </MarcoBloques>
  );
}

/**
 * Marco de las pantallas del jefe que no son de un bloque: Inicio (el tablero del servicio,
 * /jefatura) y Configuración (/jefatura/*). Misma navegación por bloques que el piso: Inicio y el
 * selector arriba, el engrane al fondo de la barra.
 */
export function MarcoJefatura({
  activo,
  denso = false,
  children,
}: {
  activo: string;
  denso?: boolean;
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <MarcoBloques activo={activo} persona={null} soloJefatura denso={denso}>
          <CargandoPantalla titulo="" />
        </MarcoBloques>
      }
    >
      <MarcoListo activo={activo} denso={denso}>
        {children}
      </MarcoListo>
    </Suspense>
  );
}

/** Lo que se ve mientras llegan los datos de una pantalla de la jefatura. */
export function CargandoPantalla({ titulo }: { titulo: string }) {
  return (
    <Pantalla titulo={titulo}>
      <div className="flex flex-col gap-6" aria-busy="true">
        <Esqueleto forma="bloque" className="h-24 w-full" etiqueta={`Cargando ${titulo}`} />
        <Esqueleto forma="linea" lineas={4} />
      </div>
    </Pantalla>
  );
}

/**
 * Espera de una pantalla de la jefatura con parámetros en la ruta (/jefatura/censos/2026/12): el
 * marco lee la ruta, que en esas pantallas solo se conoce al pedirlas, así que mientras tanto se ve
 * solo un esqueleto con el espacio de las barras (que pone el layout).
 */
export function EsperaDeRuta() {
  return (
    <main
      className="lienzo-ambiente flex min-h-dvh flex-col gap-6 p-6 md:pt-[calc(var(--zona-superior)+4.875rem)] md:pl-[calc(var(--reserva-barra-lateral)+1.5rem)]"
      aria-busy="true"
    >
      <Esqueleto forma="bloque" className="h-24 w-full" etiqueta="Cargando" />
      <Esqueleto forma="linea" lineas={4} />
    </main>
  );
}
