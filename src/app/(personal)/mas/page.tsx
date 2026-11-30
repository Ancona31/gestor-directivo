import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { RUTA_MI_ACCESO, RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { CerrarSesion } from "./CerrarSesion";

export const metadata: Metadata = { title: "Más · Gestor Directivo" };

/**
 * "Más" del bloque Piso (cuarta pestaña del teléfono): Entrega de guardia, Mi acceso (dispositivo
 * propio) y cerrar sesión. En escritorio todo esto ya está en la barra lateral.
 */
export default function PaginaMas() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo="/mas" quien={null}>
          <CargandoPiso titulo="Más" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  return (
    <MarcoPiso activo="/mas" quien={quien}>
      <Pantalla titulo="Más">
        <div className="flex flex-col gap-8 pb-8">
          <Lista>
            <FilaLista
              href="/hoy/entrega"
              transicion="presentar"
              icono="portapapeles"
              colorIcono="indigo"
              titulo="Entrega de guardia"
            />
            {quien.miAcceso ? (
              <FilaLista
                href={RUTA_MI_ACCESO}
                icono="persona"
                colorIcono="gris"
                titulo="Mi acceso"
                detalle="PIN y este teléfono"
              />
            ) : null}
            <FilaLista
              href={RUTA_TEMA}
              icono="luna"
              colorIcono="indigo"
              titulo="Tema"
              detalle="Color del modo claro y claro u oscuro"
            />
            <CerrarSesion esJefe={quien.esJefe} />
          </Lista>
        </div>
      </Pantalla>
    </MarcoPiso>
  );
}
