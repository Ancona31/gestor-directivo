"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { enSegundoPlano, enviosSinRespuesta, olvidarSinRespuesta } from "@/lib/navegacion/acciones";
import { casilla } from "@/lib/navegacion/pestana";
import { protegerSubida } from "@/lib/navegacion/proteger-subida";
import { crearEnCamino, enCaminoDe, type PendienteEnCamino } from "./pendientes-en-camino";

/**
 * Los pendientes en camino de esta pestaña (pendientes-en-camino.ts) conectados a la app: la
 * protección mientras hay algo sin guardar y una marca para decirlo si la página se fue antes.
 */

/** Solo dice que algo quedó pendiente: ni de quién ni qué. */
const MARCA = casilla("gd_sin_terminar");

function marcar(hay: boolean) {
  // Sin almacenamiento: no se podrá decir tras recargar.
  if (hay) MARCA.poner("1");
  else MARCA.quitar();
}

let soltarProteccion: (() => void) | null = null;

export const enCamino = crearEnCamino({
  enLinea: () => navigator.onLine,
  iniciar: enSegundoPlano,
  alHaberPendientes(hay) {
    marcar(hay);
    soltarProteccion?.();
    soltarProteccion = hay ? protegerSubida() : null;
  },
});

/** Recién cargada la página: ¿quedó algo sin terminar de guardar? */
export function quedoSinTerminar(): boolean {
  return MARCA.leer() !== null && enCamino.lista().length === 0;
}

/**
 * La sesión se cerró o cambió de persona: se suelta todo lo escrito, también lo que esperaba
 * respuesta (reintentarlo lo guardaría a nombre de quien sigue). La marca se queda para decirlo.
 */
export function soltarPorCambioDeSesion(): boolean {
  const sinSaber = enviosSinRespuesta().some((x) => !x.sinValor);
  const quedo = enCamino.soltarTodo() || sinSaber;
  olvidarSinRespuesta();
  if (quedo) marcar(true);
  return quedo;
}

/** Ya se dijo: no se repite al volver a cargar. */
export const olvidarSinTerminar = () => marcar(false);

const NINGUNO: readonly PendienteEnCamino[] = [];
export const useEnCamino = () =>
  useSyncExternalStore(enCamino.alCambiar, enCamino.lista, () => NINGUNO);

/** Los renglones «Guardando» de este paciente. */
export function useEnCaminoDe(p: Pick<PacienteDelCenso, "estancia_id" | "pendientes">) {
  const lista = useEnCamino();
  return useMemo(() => enCaminoDe(lista, p.estancia_id, p.pendientes), [lista, p]);
}
