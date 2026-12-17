import type { Metadata } from "next";
import { Suspense } from "react";
import { EnlaceTransicion, Esqueleto, Icono } from "@/componentes/ui";
import { RUTA_COLEGIADA, type GrupoColegiada } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerAccesoDeLaColegiada } from "@/lib/datos/colegiada-acceso";
import { VistaColegiada } from "../VistaColegiada";

export const metadata: Metadata = { title: "Mi acceso" };

/**
 * «Mi acceso» de la persona de la colegiada: lo que /colegiada abre desde su fila del final. La
 * misma vista de Acceso de siempre (saludo, avisos, cambiar PIN, huella o cara, sus equipos y
 * bloquear), sin lo de Quirófano. Vive bajo /colegiada porque su sesión no abre /mi-acceso (el
 * aislamiento del proxy, 0810). El moderador y el jefe vuelven a su pantalla.
 */
export default function PaginaMiAccesoColegiada() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo(["colegiada_medico", "colegiada_asistente"]);
  const acceso = await leerAccesoDeLaColegiada(cliente);
  return (
    <>
      <div className="mx-auto w-full max-w-xl">
        <EnlaceTransicion
          href={RUTA_COLEGIADA}
          transicion="volver"
          className="inline-flex min-h-11 items-center gap-0.5 rounded-full pr-3 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco"
        >
          <Icono nombre="chevron-derecha" tamano={20} grosor={2.6} className="rotate-180" />
          Colegiada
        </EnlaceTransicion>
      </div>
      <VistaColegiada
        nombre={contexto.nombre}
        grupo={contexto.grupo as GrupoColegiada}
        servicioOrigen={contexto.servicioOrigenNombre}
        {...acceso}
        quirofano={null}
      />
    </>
  );
}
