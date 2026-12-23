"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clasesBoton, Icono } from "@/componentes/ui";
import {
  contar,
  diaMes,
  rangoDias,
  situacionOficial,
  type LecturaOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerOficialAccion } from "@/lib/servidor/quirofano/mesa/oficial";
import { useLectura } from "../autorizar/usar-lectura";
import "./impresos.css";

export interface PropsBotonOficial {
  /** Lunes de la semana que se ve en la mesa («AAAA-MM-DD»). */
  lunes: string;
  /** boton: en la barra o el pie del panel · tarjeta: con cómo va lo que toca liberar. */
  variante?: "boton" | "tarjeta";
  /** Texto del botón (p. ej. «Oficial» en el pie del paso 5). */
  texto?: string;
  /** Solo los moderadores: para los demás no se pinta (la base lo vuelve a comprobar). */
  moderador?: boolean;
}

/** «vie 15 ene · Es hora de liberarla», y si pide algo. */
function comoVa(l: LecturaOficial): { texto: string; pide: boolean } {
  const s = situacionOficial(l, l.dia);
  const cuando = rangoDias(s.ambito.map((d) => d.fecha)) || diaMes(l.dia);
  const cambios = s.conCambios.reduce((n, d) => n + d.cambios.length, 0);
  if (s.porLiberar.length) return { texto: `${cuando} · Es hora de liberarla`, pide: true };
  if (cambios)
    return { texto: `${cuando} · ${contar(cambios, "cambio")} desde que se liberó`, pide: true };
  if (s.liberada)
    return { texto: `${cuando} · Versión ${s.ambito[0]?.versiones[0]?.version ?? 1}`, pide: false };
  return { texto: `${cuando} · Borrador`, pide: false };
}

/** Abre la programación oficial (`…/oficial`), en la semana que se está viendo. */
export function BotonOficial({
  lunes,
  variante = "boton",
  texto = "Programación oficial",
  moderador = true,
}: PropsBotonOficial) {
  const href = `${usePathname()}/oficial?semana=${lunes}`;
  const conTarjeta = variante === "tarjeta" && moderador;
  const [l] = useLectura(
    () => leerOficialAccion({ semana: lunes }).catch(fallaDeAccionCallada),
    conTarjeta,
    lunes,
  );
  if (!moderador) return null;
  if (!conTarjeta)
    return (
      <Link
        href={href}
        className={clasesBoton({ variante: "gris", tamano: "compacto" })}
        data-boton-oficial=""
      >
        <Icono nombre="documento" tamano={18} />
        {texto}
      </Link>
    );
  const va = l ? comoVa(l) : null;
  return (
    <Link href={href} className="mesa-tarjeta-oficial" data-tarjeta-oficial="">
      <Icono nombre="documento" tamano={20} className="mt-0.5 flex-none text-acento" />
      <span>
        <b className="text-cuerpo">Programación oficial</b>
        <span
          className={`text-subencabezado ${va?.pide ? "font-semibold text-naranja-texto" : "text-texto-secundario"}`}
        >
          {va?.texto ?? "Ver, liberar e imprimir"}
        </span>
      </span>
      <Icono nombre="chevron-derecha" tamano={16} className="mt-1 flex-none text-texto-terciario" />
    </Link>
  );
}
