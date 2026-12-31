"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import {
  anotarLlegada,
  devolverRelectura,
  releer,
  yaSeLeyo,
} from "@/lib/navegacion/direccion-de-la-pantalla";
import { sinRed } from "@/lib/navegacion/sin-red";
import { RUTA_VERSION } from "@/lib/navegacion/version-nueva";
import { empezarActualizacion } from "./actualizando";
import { hayEnVivo } from "./useEnVivo";

/** Cada cuánto se vuelve a mirar mientras la pantalla llega o no hay conexión. */
const LLEGANDO_MS = 100;
const SIN_CONEXION_MS = 3_000;
/** Un esqueleto que no termina no detiene la lectura más de esto. */
const TOPE_LLEGANDO_MS = 10_000;

const llegando = () =>
  [...document.querySelectorAll("[data-esqueleto]")].some((x) => x.getClientRects().length > 0);
/** Sin respuesta no se relee: Next cargaría el documento entero y se perdería la pantalla. */
const hayConexion = () =>
  fetch(RUTA_VERSION, { cache: "no-store" }).then(
    (r) => r.ok,
    () => false,
  );

/**
 * Con «atrás», Next enseña la pantalla tal como se dejó, con lo escrito y su lugar, pero también con
 * los datos de entonces. Las que tienen en vivo se comparan solas al volver (useEnVivo.ts); las demás
 * (embudos del censo, Configuración, Más) se releen aquí, en su lugar, con «Actualizando» mientras.
 * Igual al llegar a una pantalla si algo cambió cuando el toque ya iba en camino (`releer`).
 */
export function AlVolver() {
  const router = useRouter();
  const ruta = usePathname();
  const direccion = `${ruta}?${useSearchParams()}`;
  const [releyendo, iniciar] = useTransition();
  const terminar = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!anotarLlegada(direccion)) return;
    const fin = empezarActualizacion();
    terminar.current = fin;
    let desde = Date.now();
    let vigente = true;
    let atendida = false;
    let t: ReturnType<typeof setTimeout>;
    const listo = () => {
      atendida = true;
      fin();
    };
    const mirar = async () => {
      if (hayEnVivo()) return listo();
      // Next no la tenía guardada y la está pidiendo: al llegar se sabe si tiene en vivo.
      const falta = llegando();
      if (falta && sinRed()) desde = Date.now();
      if (falta && Date.now() - desde < TOPE_LLEGANDO_MS) {
        t = setTimeout(mirar, LLEGANDO_MS);
        return;
      }
      if (yaSeLeyo()) return listo();
      const conexion = await hayConexion();
      if (!vigente) return;
      if (conexion) {
        atendida = true;
        iniciar(() => void releer(router));
      } else t = setTimeout(mirar, SIN_CONEXION_MS);
    };
    // Después de los efectos de la pantalla que vuelve: su en vivo ya se anotó.
    t = setTimeout(mirar, 0);
    return () => {
      vigente = false;
      clearTimeout(t);
      fin();
      if (!atendida && window.location.pathname === ruta) devolverRelectura();
    };
  }, [direccion, ruta, router]);
  useEffect(() => {
    if (!releyendo) return;
    return () => terminar.current?.();
  }, [releyendo]);
  return null;
}
