"use client";

/**
 * `useEnVivo`: la pantalla se pone al día sola cuando otra persona del MISMO servicio cambia algo
 * (u4; Ángel, 4 dic: «tendría que actualizarse solo en todos los dispositivos que estén viendo
 * esa pantalla»).
 *
 *  - El canal es solo una señal: con cada ráfaga de avisos (junta 400 ms, nunca más de 1.5 s) pide
 *    datos frescos por el camino de siempre (`router.refresh`, en una transición: nada se desmonta,
 *    no se pierde el desplazamiento ni lo que se escribe).
 *  - Sin canal (no conecta, se cayó, la red se fue): sondeo de la huella del servicio cada 6 s con
 *    la pestaña a la vista; al volver el canal, una lectura para lo que se haya perdido.
 *  - `sinConexion` se enciende solo tras unos segundos sin canal (no parpadea al entrar).
 *  - `deOtros`: los pacientes que otra persona cambió hace poco (para resaltar sus renglones).
 *
 * Una conexión por pestaña, se cierra al salir. Hoy solo la usa el pase de visita (etapa 1);
 * modo pendientes y Pendientes de hoy la tomarán en la etapa 2.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  suscribirEnVivo,
  transporteSoloSondeo,
  transporteSupabase,
  type TransporteEnVivo,
} from "@/lib/en-vivo/conexion";
import { crearRafaga } from "@/lib/en-vivo/rafaga";
import { canalEnVivoAccion, versionEnVivoAccion } from "./acciones-en-vivo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

const SONDEO_MS = 6_000;
/** Cuánto sin canal antes de decir «Sin conexión en vivo». */
const GRACIA_MS = 5_000;
/** Cuánto dura un paciente como «lo cambió otra persona» (para resaltar al llegar los datos). */
const RECIENTE_MS = 12_000;
const VACIO: ReadonlyMap<string, number> = new Map();

export function transporteDeSiempre(): TransporteEnVivo {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteSupabase(canalEnVivoAccion);
}

export interface EnVivo {
  /** Lleva un rato sin canal: la pantalla lo dice, discreto. */
  sinConexion: boolean;
  /** Pacientes que otra persona cambió hace poco → cuántos avisos. */
  deOtros: ReadonlyMap<string, number>;
}

export function useEnVivo({ yo }: { yo: string | null }): EnVivo {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [vivo, setVivo] = useState<boolean | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [deOtros, setDeOtros] = useState<ReadonlyMap<string, number>>(VACIO);
  const yoRef = useRef(yo);
  useEffect(() => {
    yoRef.current = yo;
  }, [yo]);

  // Canal: avisos en ráfaga → una lectura fresca.
  useEffect(() => {
    const rafaga = crearRafaga(() => iniciar(() => router.refresh()));
    const olvidos = new Set<ReturnType<typeof setTimeout>>();
    let yaConecto = false;
    const quitar = suscribirEnVivo(
      {
        alAviso: (a) => {
          rafaga.avisar();
          const { estancia, por } = a;
          if (!estancia || (por !== null && por === yoRef.current)) return;
          setDeOtros((m) => new Map(m).set(estancia, (m.get(estancia) ?? 0) + 1));
          const t = setTimeout(() => {
            olvidos.delete(t);
            setDeOtros((m) => {
              if (!m.has(estancia)) return m;
              const n = new Map(m);
              n.delete(estancia);
              return n;
            });
          }, RECIENTE_MS);
          olvidos.add(t);
        },
        alEstado: (v) => {
          setVivo(v);
          // Reconectó: lo que pasó mientras no había canal no llegó como aviso.
          if (v && yaConecto) rafaga.avisar();
          if (v) yaConecto = true;
        },
      },
      transporteDeSiempre,
    );
    return () => {
      quitar();
      rafaga.cancelar();
      olvidos.forEach(clearTimeout);
    };
  }, [router]);

  // «Sin conexión en vivo», con gracia.
  useEffect(() => {
    if (vivo) {
      const t = setTimeout(() => setSinConexion(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSinConexion(true), GRACIA_MS);
    return () => clearTimeout(t);
  }, [vivo]);

  // Respaldo: sin canal, sondeo de la huella con la pestaña a la vista.
  useEffect(() => {
    if (vivo) return;
    let ultima: string | null | undefined;
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout> | null = null;
    const revisar = async () => {
      reloj = null;
      if (document.visibilityState === "visible") {
        const v = await versionEnVivoAccion().catch(fallaDeAccionCallada);
        if (!vigente) return;
        if (v !== null) {
          if (ultima !== undefined && ultima !== v) iniciar(() => router.refresh());
          ultima = v;
        }
      }
      if (vigente) reloj = setTimeout(revisar, SONDEO_MS);
    };
    reloj = setTimeout(revisar, vivo === null ? GRACIA_MS : 0);
    return () => {
      vigente = false;
      if (reloj) clearTimeout(reloj);
    };
  }, [vivo, router]);

  return { sinConexion, deOtros };
}
