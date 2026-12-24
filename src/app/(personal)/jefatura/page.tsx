import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { AlInstante } from "../_piso/AlInstante";
import { ProveedorEnVivo } from "../_piso/EnVivo";
import { ErrorCarga } from "../_piso/Estados";
import { MarcoJefatura } from "./_componentes/MarcoJefatura";
import { TableroDelServicio } from "./_tablero/TableroDelServicio";
import { jefeDeLaPeticion } from "./datos";
import { leerTableroDelServicio } from "./datos-tablero-servicio";

export const metadata: Metadata = { title: "Tablero del servicio" };

/**
 * Inicio del jefe: el tablero del servicio (decisión del 30-nov). Es la ruta de aterrizaje tras
 * entrar, instalar o recuperar el acceso. Lo que antes estaba aquí (plantilla, rol, turnos,
 * servicio, dispositivos) vive en Configuración (/jefatura/configuracion).
 */
export default function PaginaTablero() {
  return (
    <MarcoJefatura activo="/jefatura">
      <Suspense fallback={<Cargando />}>
        <AlInstante modulo="/jefatura" respaldo={<Cargando />}>
          <Contenido />
        </AlInstante>
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  let d: Awaited<ReturnType<typeof leerTableroDelServicio>> | null = null;
  try {
    d = await leerTableroDelServicio();
  } catch (e) {
    unstable_rethrow(e); // la redirección a /entrar sigue su camino
  }
  // En vivo (l1): las cifras del piso se ponen al día solas cuando alguien del servicio cambia algo.
  if (d) {
    const { huellaEnVivo, ...tablero } = d;
    const { jefe } = await jefeDeLaPeticion();
    return (
      <ProveedorEnVivo
        yo={jefe.id}
        sesion={`${jefe.id}|${jefe.servicioId}`}
        huella={huellaEnVivo ?? null}
      >
        <TableroDelServicio d={tablero} />
      </ProveedorEnVivo>
    );
  }
  return (
    <div className="px-4 py-6 md:px-6">
      <h1 className="text-titulo-1 text-texto">Tablero del servicio</h1>
      <ErrorCarga mensaje="No se pudo cargar el tablero. Revisa la conexión y vuelve a intentarlo." />
    </div>
  );
}

function Cargando() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3.5 px-4 pt-3 pb-6 md:pr-[18px] md:pl-3">
      <Esqueleto forma="linea" etiqueta="Cargando el tablero" className="w-1/4" />
      <Esqueleto forma="bloque" className="h-40 w-full" etiqueta="" />
      <div className="grid gap-3.5 lg:grid-cols-3">
        <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="" />
        <Esqueleto forma="bloque" className="h-40 w-full" etiqueta="" />
        <Esqueleto forma="bloque" className="h-52 w-full" etiqueta="" />
      </div>
    </div>
  );
}
