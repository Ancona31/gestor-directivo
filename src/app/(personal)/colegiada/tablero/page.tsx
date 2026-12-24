import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto, Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import { cargarMesa } from "@/lib/datos/quirofano/mesa/carga";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { redirect } from "next/navigation";
import { MesaConectada } from "../../quirofano/colegiada/MesaConectada";
import { conJefatura } from "../_quirofano/MarcoQuirofanoColegiada";
import "@/componentes/quirofano/mesa/mesa.css";

export const metadata: Metadata = { title: "Mesa de la colegiada" };

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

/**
 * La mesa de la colegiada para la gente de la colegiada (nombre y PIN) y el moderador sin jefatura
 * (P1): la misma pantalla del bloque Quirófano, a pantalla completa, con «‹» de vuelta a su pantalla
 * de la colegiada. Quién aparta, propone o acomoda lo decide la base (fase del ciclo, servicio,
 * moderador). `?vista=semana|dia|mes|todos|compromisos&semana=&dia=&mes=`.
 */
export default function PaginaTableroColegiado({ searchParams }: PageProps<"/colegiada/tablero">) {
  return (
    <main className="mesa-pantalla-completa">
      <Suspense
        fallback={<Esqueleto forma="bloque" className="h-64 w-full" etiqueta="Cargando la mesa" />}
      >
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ cliente, contexto }, busqueda] = await Promise.all([
    exigirGrupo(["colegiada_medico", "colegiada_asistente", "moderador", "jefe"]),
    searchParams,
  ]);
  // Con jefatura, la misma mesa dentro de la app (Inicio y bloques arriba): un solo camino.
  if (conJefatura(contexto)) {
    const q = new URLSearchParams();
    for (const k of ["vista", "semana", "fecha", "dia", "mes"]) {
      const v = texto(busqueda[k]);
      if (v) q.set(k, v);
    }
    redirect(q.size ? `${RUTA_QUIROFANO_COLEGIADA}?${q}` : RUTA_QUIROFANO_COLEGIADA);
  }
  const carga = await cargarMesa(cliente, {
    vista: texto(busqueda.vista),
    semana: texto(busqueda.semana) ?? texto(busqueda.fecha),
    dia: texto(busqueda.dia),
    mes: texto(busqueda.mes),
  });
  if (!carga)
    return (
      <EstadoVacio
        icono="personas"
        titulo="La colegiada aún no está lista"
        descripcion="Cuando el quirófano del hospital esté configurado, aquí verás todas las salas con lo que aparta cada servicio."
      />
    );
  return (
    <MesaConectada
      carga={carga}
      yo={contexto.personalId}
      enlaceSubir={contexto.grupo === "colegiada_medico" ? `${RUTA_COLEGIADA}/anotar` : null}
      inicioBarra={
        <EnlaceTransicion
          href={RUTA_COLEGIADA}
          transicion="volver"
          className="mesa-ib"
          aria-label="Volver a la colegiada"
          data-mesa-pista="Volver"
        >
          <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
        </EnlaceTransicion>
      }
    />
  );
}
