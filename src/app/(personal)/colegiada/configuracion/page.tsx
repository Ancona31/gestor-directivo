import type { Metadata } from "next";
import { Suspense } from "react";
import { ConfiguracionMesa } from "@/componentes/quirofano/mesa/configuracion/ConfiguracionMesa";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerSalasMesa } from "@/lib/datos/quirofano/mesa/configuracion";
import { leerConfiguracionMesa } from "@/lib/datos/quirofano/mesa/lecturas";
import { MarcoQuirofanoColegiada } from "../_quirofano/MarcoQuirofanoColegiada";

export const metadata: Metadata = { title: "Configuración de la colegiada" };

/**
 * Configuración de la mesa de la colegiada (P5) para el moderador que entra por /colegiada (con o
 * sin jefatura): la misma pantalla que Configuración › Quirófano › Mesa de la colegiada. Solo
 * moderadores llegan aquí (la sesión lo comprueba); cada guardado lo vuelve a decidir la base.
 */
export default function Pagina() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-gutter py-6">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente } = await exigirGrupo(["moderador"]);
  const [config, salas] = await Promise.all([
    leerConfiguracionMesa(cliente),
    leerSalasMesa(cliente),
  ]);
  return (
    <MarcoQuirofanoColegiada titulo="Configuración de la colegiada" actual="configuracion">
      <ConfiguracionMesa inicial={{ config, salas }} />
    </MarcoQuirofanoColegiada>
  );
}
