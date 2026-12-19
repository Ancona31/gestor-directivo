import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto } from "@/componentes/ui";
import { esDeLaColegiada, RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerVersionQuirofano } from "@/lib/datos/quirofano/en-vivo";
import { leerColaMesa, leerMesaSemana } from "@/lib/datos/quirofano/mesa/lecturas";
import { fechaMerida } from "@/lib/dominio/fechas";
import { diaSemanaIso, esFecha, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { MesaTelefonoConectada } from "./MesaTelefonoConectada";

export const metadata: Metadata = { title: "Mesa de la colegiada" };

/**
 * La mesa de la colegiada en el teléfono (P2, mesa-plan.md §4): el jefe de un servicio (cuenta o
 * nombre y PIN) aparta desde su teléfono; el moderador la ve igual; el servicio de apoyo, en
 * lectura. Pantalla completa, con «‹» de vuelta a la colegiada. `?semana=AAAA-MM-DD` (lunes).
 * La mesa de escritorio (P1) monta el mismo `MesaTelefono` bajo 768 px; P6 decide si esta dirección
 * queda como atajo.
 */
export default function PaginaMesaTelefono({ searchParams }: PageProps<"/colegiada/mesa">) {
  return (
    <main className="mt-pantalla">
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
  const estado = await leerEstadoColegiada(cliente).catch(() => null);
  const pedida = typeof busqueda.semana === "string" ? busqueda.semana : null;
  const hoy = estado?.hoy ?? fechaMerida(new Date());
  const lunes =
    pedida && esFecha(pedida) && diaSemanaIso(pedida) === 1
      ? pedida
      : (estado?.vigente?.semana ?? lunesDe(hoy));
  // La huella ANTES que los datos (un cambio en medio, a lo más, pide una lectura de más).
  const huella = await leerVersionQuirofano(cliente, lunes, sumarDias(lunes, 6)).catch(() => null);
  const [lectura, cola] = await Promise.all([
    leerMesaSemana(cliente, { lunes }),
    leerColaMesa(cliente, {}).catch(() => []),
  ]);
  if (!lectura)
    return (
      <EstadoVacio
        icono="personas"
        titulo="La mesa aún no está lista"
        descripcion="Cuando el quirófano del hospital esté configurado, aquí verás las salas y sus espacios."
      />
    );
  return (
    <MesaTelefonoConectada
      lectura={lectura}
      cola={cola}
      zona={estado?.zona ?? null}
      huella={huella}
      volver={
        esDeLaColegiada(contexto.grupo) || contexto.esModerador
          ? RUTA_COLEGIADA
          : RUTA_QUIROFANO_COLEGIADA
      }
    />
  );
}
