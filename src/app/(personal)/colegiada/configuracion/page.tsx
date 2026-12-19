import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ConfiguracionMesa } from "@/componentes/quirofano/mesa/configuracion/ConfiguracionMesa";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerSalasMesa } from "@/lib/datos/quirofano/mesa/configuracion";
import { leerConfiguracionMesa } from "@/lib/datos/quirofano/mesa/lecturas";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import {
  conJefatura,
  MarcoDeLaColegiada,
  MarcoQuirofanoColegiada,
} from "../_quirofano/MarcoQuirofanoColegiada";

export const metadata: Metadata = { title: "Configuración de la colegiada" };

/**
 * Configuración de la colegiada para el moderador SIN jefatura (no abre /configuracion: el
 * aislamiento del proxy): la misma pieza que Configuración › Quirófano › Colegiada, con «‹ Colegiada».
 * Quien tiene jefatura va a ese grupo (un solo lugar; desde la mesa el engrane ya lleva directo).
 * Solo moderadores llegan aquí (la sesión lo comprueba); cada guardado lo vuelve a decidir la base.
 */
export default function Pagina() {
  return (
    <Suspense fallback={<Esqueleto forma="bloque" className="m-gutter h-64" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo(["moderador"]);
  if (conJefatura(contexto)) redirect(grupoQuirofano("colegiada").href);
  const [config, salas] = await Promise.all([
    leerConfiguracionMesa(cliente),
    leerSalasMesa(cliente),
  ]);
  return (
    <MarcoDeLaColegiada contexto={contexto}>
      <MarcoQuirofanoColegiada titulo="Configuración de la colegiada" actual="configuracion">
        <ConfiguracionMesa inicial={{ config, salas }} />
      </MarcoQuirofanoColegiada>
    </MarcoDeLaColegiada>
  );
}
