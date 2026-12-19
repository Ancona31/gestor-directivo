import type { Metadata } from "next";
import { Suspense } from "react";
import { BandejaColegiada } from "@/app/(personal)/_acceso/BandejaColegiada";
import { PersonasDeLaColegiada } from "@/app/(personal)/quirofano/configuracion/_configuracion/PersonasDeLaColegiada";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { MarcoDeLaColegiada, MarcoQuirofanoColegiada } from "../_quirofano/MarcoQuirofanoColegiada";
import "@/componentes/quirofano/quirofano.css";
import "@/app/(personal)/quirofano/configuracion/_configuracion/configuracion.css";

export const metadata: Metadata = { title: "Personas de la colegiada" };

/**
 * Personas de la colegiada para el moderador que no tiene jefatura (E4C): el mismo panel de
 * Quirófano › Configuración › Personas. La base decide (solo el moderador lee el directorio).
 *
 * Arriba, la bandeja de solicitudes de la colegiada (pieza de Acceso, 1101): solo se pinta si quien
 * mira modera y hay algo que mostrar. Al autorizar, su acción hace `refresh()` y la lista de abajo
 * toma a la persona nueva sola. La jefatura no la ve en Configuración: allí tiene su propia bandeja
 * (Personas y acceso › Solicitudes, filtro «Colegiada»).
 */
export default function Pagina() {
  return (
    <Suspense fallback={<Esqueleto forma="bloque" className="m-gutter h-64" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo(["moderador", "jefe"]);
  return (
    <MarcoDeLaColegiada contexto={contexto} ancho="max-w-6xl">
      <MarcoQuirofanoColegiada titulo="Personas de la colegiada" actual="personas">
        <div className="flex flex-col gap-8">
          <Suspense fallback={null}>
            <BandejaColegiada />
          </Suspense>
          <div>
            <PersonasDeLaColegiada cliente={cliente} />
          </div>
        </div>
      </MarcoQuirofanoColegiada>
    </MarcoDeLaColegiada>
  );
}
