import { headers } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { CuidaPestana } from "../CuidaPestana";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import { CABECERA_ZONA } from "@/lib/datos/sesion";
import { VigiladorSesion } from "./_acceso/VigiladorSesion";
import { CuidaMemoria } from "./_piso/AlInstante";
import { AlVolver } from "./_piso/AlVolver";
import { BarraSigue } from "./_piso/BarraSigue";
import { ResultadoDelEgreso } from "./_piso/ResultadoDelEgreso";
import { SubidasEnCurso } from "./_piso/SubidasEnCurso";
import { PastillaPase } from "./hoy/pase/PastillaPase";
import { BarrasDeNavegacion, LugarDeLasBarras } from "@/componentes/navegacion/BarrasDeNavegacion";
import { ProveedorDeBarras } from "@/componentes/navegacion/estado-del-marco";
import { leerMarco } from "./_marco/leer-marco";

/**
 * Todas las pantallas del personal (y la jefatura) pasan por aquí solo para el vigilante del
 * bloqueo por inactividad, el botón "Terminar" de la computadora del piso (0080) y la barra
 * «Sigue» (lo recién hecho con «Deshacer» y lo siguiente: sobrevive al regreso desde un embudo).
 * Van en Suspense (usan la ruta, que solo existe al pedir la página) y sin contenido de espera.
 *
 * Y la barra lateral y la de módulos: una sola de cada una, aquí, fuera de lo que se anima al cambiar
 * de pantalla. Lo único que lee es quién mira, sin esperarlo (`leerMarco`), por lo mismo que la zona.
 *
 * También da la zona de la unidad (`useZona`): el proxy ya la leyó con la sesión y la manda en una
 * cabecera. Se entrega como promesa, sin esperarla, para que la pantalla no pierda su parte fija.
 */
export default function LayoutPersonal({ children }: { children: ReactNode }) {
  const zona = headers().then((h) => h.get(CABECERA_ZONA));
  return (
    <ZonaDeLaUnidad zona={zona}>
      {/* La pestaña es de quien está: lo de otra persona no se queda. */}
      <Suspense fallback={null}>
        <CuidaPestana />
      </Suspense>
      <ProveedorDeBarras>
        <Suspense
          fallback={
            <Suspense fallback={null}>
              <LugarDeLasBarras />
            </Suspense>
          }
        >
          <BarrasDeNavegacion datos={leerMarco()} />
        </Suspense>
        {children}
      </ProveedorDeBarras>
      <Suspense fallback={null}>
        <VigiladorSesion />
      </Suspense>
      <Suspense fallback={null}>
        <BarraSigue />
      </Suspense>
      {/* Lo que quedó al egresar a quien tenía cirugía programada, con «Deshacer». */}
      <Suspense fallback={null}>
        <ResultadoDelEgreso />
      </Suspense>
      <Suspense fallback={null}>
        <CuidaMemoria />
      </Suspense>
      {/* «Atrás» a una pantalla sin en vivo: se relee en su lugar. */}
      <Suspense fallback={null}>
        <AlVolver />
      </Suspense>
      {/* Fotos y documentos que siguen subiendo con su hoja ya cerrada. */}
      <Suspense fallback={null}>
        <SubidasEnCurso />
      </Suspense>
      {/* «Pase de visita · cama 305 · Volver» al salir del pase a otra pantalla del piso. */}
      <Suspense fallback={null}>
        <PastillaPase />
      </Suspense>
    </ZonaDeLaUnidad>
  );
}
