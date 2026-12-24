"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { noSabemos } from "@/lib/navegacion/acciones";
import { protegerSubida } from "@/lib/navegacion/proteger-subida";
import { confirmarAdjuntoAccion, prepararAdjuntoAccion } from "./acciones-adjuntos";
import { crearColaDeSubidas, type Subida } from "./cola-de-subidas";
import { subirConProgreso } from "./subida";

/**
 * La cola de subidas de esta pestaña (cola-de-subidas.ts) conectada a la app: sus acciones, la
 * protección mientras hay algo sin guardar (proteger-subida.ts) y una marca para decirlo si la página
 * se fue antes de terminar.
 */

/** Solo dice que algo quedó pendiente: ni de quién ni qué. */
const MARCA = "gd_foto_sin_terminar";

function marcar(hay: boolean) {
  try {
    if (hay) sessionStorage.setItem(MARCA, "1");
    else sessionStorage.removeItem(MARCA);
  } catch {
    /* Sin almacenamiento: no se podrá decir tras recargar. */
  }
}

let soltarProteccion: (() => void) | null = null;

export const subidas = crearColaDeSubidas({
  reservar: (estanciaId, datos) => prepararAdjuntoAccion(estanciaId, datos).catch(noSabemos),
  subir: subirConProgreso,
  confirmar: (archivoId) => confirmarAdjuntoAccion(archivoId).catch(noSabemos),
  enLinea: () => navigator.onLine,
  alHaberPendientes(hay) {
    marcar(hay);
    soltarProteccion?.();
    soltarProteccion = hay ? protegerSubida() : null;
  },
});

/**
 * Al llegar a las pantallas del personal, recién cargada la página o desde fuera (otra sesión): nada
 * de antes sigue. Dice si algo se quedó sin terminar de guardar.
 */
export function empezarDeNuevo(): boolean {
  let quedo = false;
  try {
    quedo = sessionStorage.getItem(MARCA) !== null;
  } catch {
    /* Sin almacenamiento no se sabe. */
  }
  subidas.soltarTodo();
  marcar(false);
  return quedo;
}

/**
 * La sesión se bloqueó o cambió de persona: se corta y se suelta todo lo que subía. La marca se queda
 * para poder decirlo al volver a entrar. Dice si algo quedó sin guardar.
 */
export function soltarPorSesion(): boolean {
  const quedo = subidas.soltarTodo();
  if (quedo) marcar(true);
  return quedo;
}

/** Ya se dijo: no se repite al volver a cargar. */
export const olvidarMarca = () => marcar(false);

const NINGUNA: readonly Subida[] = [];
export const useSubidas = () =>
  useSyncExternalStore(subidas.alCambiar, subidas.lista, () => NINGUNA);

/**
 * La subida que mandó esta hoja, mientras no la suelte. Al cerrarse la hoja (o irse su pantalla) la
 * sigue contando el aviso de toda la app (SubidasEnCurso).
 */
export function useSubidaDeHoja() {
  const [id, setId] = useState<string | null>(null);
  const subida = useSubidas().find((s) => s.id === id) ?? null;
  useEffect(() => {
    if (!id) return;
    subidas.ponerEnHoja(id, true);
    return () => subidas.ponerEnHoja(id, false);
  }, [id]);
  return {
    subida,
    /** Se guardó mientras su pantalla no estaba a la vista: lo capturado aquí ya no está pendiente. */
    yaTermino: id !== null && subida === null,
    seguir: setId,
    /** La hoja empieza de nuevo. Lo que no se sabe si se guardó no se olvida: pasa al aviso. */
    soltar() {
      if (subida?.estado === "no-guardado") subidas.quitar(subida.id);
      setId(null);
    },
  };
}
