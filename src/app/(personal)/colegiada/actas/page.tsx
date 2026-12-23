import type { Metadata } from "next";
import { Suspense } from "react";
import { ActasYEnlace } from "@/app/(personal)/quirofano/configuracion/_configuracion/ActasYEnlace";
import { EstadoVacio, Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { MarcoDeLaColegiada, MarcoQuirofanoColegiada } from "../_quirofano/MarcoQuirofanoColegiada";
import "@/componentes/quirofano/quirofano.css";
import "@/app/(personal)/quirofano/configuracion/_configuracion/configuracion.css";

export const metadata: Metadata = { title: "Actas y enlace de la colegiada" };

/**
 * Actas y enlace público de la colegiada (E4C) para quien no llega a la configuración del
 * quirófano (el moderador sin jefatura): imprimir el acta y sus anexos, generar el anexo, subir la
 * foto del acta firmada y manejar el enlace público. Desde P4 (mesa) solo los moderadores.
 */
export default function Pagina() {
  return (
    <Suspense fallback={<Esqueleto forma="bloque" className="m-gutter h-64" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo([
    "colegiada_medico",
    "colegiada_asistente",
    "moderador",
    "jefe",
  ]);
  const estado = await leerEstadoColegiada(cliente).catch(() => null);
  return (
    <MarcoDeLaColegiada contexto={contexto} ancho="max-w-4xl">
      <MarcoQuirofanoColegiada titulo="Actas y enlace" actual="actas">
        {estado?.estrenado && !estado.moderador ? (
          <EstadoVacio
            icono="candado"
            titulo="Solo para moderadores"
            descripcion="El acta de la junta la imprimen los moderadores."
          />
        ) : estado?.estrenado ? (
          <ActasYEnlace cliente={cliente} estado={estado} />
        ) : (
          <EstadoVacio
            icono="candado"
            titulo="No se pudo abrir la colegiada"
            descripcion="Tu sesión no ve la colegiada del hospital."
          />
        )}
      </MarcoQuirofanoColegiada>
    </MarcoDeLaColegiada>
  );
}
