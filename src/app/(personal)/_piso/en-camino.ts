"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { enSegundoPlano, enviosSinRespuesta, olvidarSinRespuesta } from "@/lib/navegacion/acciones";
import { protegerSubida } from "@/lib/navegacion/proteger-subida";
import { crearColaDeAntecedentes, SIN_ANTECEDENTES } from "./cola-de-antecedentes";
import { crearEnCamino, enCaminoDe, type PendienteEnCamino } from "./pendientes-en-camino";

/**
 * Lo que va en camino en esta pestaña, conectado a la app: los pendientes (pendientes-en-camino.ts) y lo contestado en
 * alergias, crónicas y anticoagulante (cola-de-antecedentes.ts). La protección mientras hay algo sin guardar y una marca
 * para decirlo si la página se fue antes.
 */

/** Solo dice que algo quedó pendiente: ni de quién ni qué. */
const MARCA = "gd_sin_terminar";

function marcar(hay: boolean) {
  try {
    if (hay) sessionStorage.setItem(MARCA, "1");
    else sessionStorage.removeItem(MARCA);
  } catch {
    /* Sin almacenamiento: no se podrá decir tras recargar. */
  }
}

const protecciones = new Map<string, () => void>();

const protegerMientras = (que: string) => (hay: boolean) => {
  protecciones.get(que)?.();
  protecciones.delete(que);
  if (hay) protecciones.set(que, protegerSubida());
  marcar(protecciones.size > 0);
};

export const enCamino = crearEnCamino({
  enLinea: () => navigator.onLine,
  iniciar: enSegundoPlano,
  alHaberPendientes: protegerMientras("pendientes"),
});

export const antecedentes = crearColaDeAntecedentes({
  alHaberPendientes: protegerMientras("antecedentes"),
});
export const useVistaDeAntecedentes = () =>
  useSyncExternalStore(antecedentes.alCambiar, antecedentes.vista, () => SIN_ANTECEDENTES);

/**
 * Al llegar a las pantallas del personal, recién cargada la página o desde fuera (otra sesión): ¿quedó algo sin terminar
 * de guardar? Lo contestado antes no pasa a quien entra.
 */
export function quedoSinTerminar(): boolean {
  if (antecedentes.soltarTodo()) marcar(true);
  try {
    return sessionStorage.getItem(MARCA) !== null && protecciones.size === 0;
  } catch {
    return false;
  }
}

/**
 * La sesión se cerró o cambió de persona: se suelta todo lo escrito, también lo que esperaba
 * respuesta (reintentarlo lo guardaría a nombre de quien sigue). La marca se queda para decirlo.
 */
export function soltarPorCambioDeSesion(): boolean {
  const sinSaber = enviosSinRespuesta().some((x) => !x.sinValor);
  const quedo = [enCamino.soltarTodo(), antecedentes.soltarTodo(), sinSaber].includes(true);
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
