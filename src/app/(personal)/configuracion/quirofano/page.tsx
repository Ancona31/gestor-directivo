import type { Metadata } from "next";
import { Suspense } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerResumenQuirofano } from "@/lib/datos/quirofano/resumen-configuracion";
import { GRUPOS_QUIROFANO, RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { ListaGrupos, PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";

export const metadata: Metadata = { title: "Quirófano · Configuración" };

/**
 * Quirófano (entrega 2A): sus cinco grupos dentro del marco de Configuración, cada uno con la
 * pieza de siempre de Quirófano. «Ajustes de quirófano» del bloque Quirófano lleva aquí. Salas,
 * servicios y festivos son del hospital: sus pantallas deciden quién los cambia (la jefatura del
 * servicio anfitrión), como hasta hoy.
 */
export default function PaginaQuirofano() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.quirofano} titulo="Quirófano">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  return (
    <PantallaDeConfiguracion titulo="Quirófano">
      <Suspense fallback={<ListaGrupos grupos={GRUPOS_QUIROFANO} />}>
        <GruposConResumen cliente={cliente} />
      </Suspense>
    </PantallaDeConfiguracion>
  );
}

/** En el teléfono cada grupo dice lo que tiene puesto (maqueta de celular, 23-dic). */
async function GruposConResumen({ cliente }: { cliente: ClienteSupabase }) {
  return <ListaGrupos grupos={GRUPOS_QUIROFANO} resumen={await leerResumenQuirofano(cliente)} />;
}
