"use server";

import { ErrorVista, guardarMiVista, guardarPestana } from "@/lib/datos/censo/vista";
import { clienteServidor } from "@/lib/datos/servidor";
import { normalizarVista, vistaDesdeOficial, type PestanaCenso } from "@/lib/dominio/censo/vista";
import {
  ErrorEstiloImpreso,
  guardarMiEstiloImpreso,
  guardarMisFilasImpreso,
} from "@/lib/datos/censo/estilo-impreso";
import {
  normalizarEstiloImpreso,
  normalizarFilasPorPestana,
} from "@/lib/dominio/censo/opciones-impreso";

export type ResultadoVista = { ok: true } | { ok: false; error: string };

/**
 * Guarda «Mi vista» de quien llama (0290). Solo presentación: lo que llega se normaliza (columnas
 * conocidas, filtros con su forma, tamaños acotados) y la base lo guarda a nombre de la persona y
 * el servicio de la sesión, nunca de otro. `null` = «Restablecer a la oficial». No refresca la
 * página: la pantalla ya muestra lo que se guarda.
 */
export async function guardarVistaAccion(vista: unknown): Promise<ResultadoVista> {
  const limpia = vista === null ? null : normalizarVista(vista, vistaDesdeOficial(null, null));
  try {
    await guardarMiVista(await clienteServidor(), limpia);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof ErrorVista ? e.message : "No se pudo guardar tu vista. Vuelve a intentarlo.",
    };
  }
}

/** Recuerda la última pestaña del censo de quien llama (también en la computadora del piso, 0351). */
export async function guardarPestanaAccion(pestana: PestanaCenso): Promise<ResultadoVista> {
  if (pestana !== "oficial" && pestana !== "mi_vista")
    return { ok: false, error: "Esa pestaña no existe." };
  try {
    await guardarPestana(await clienteServidor(), pestana);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorVista ? e.message : "No se pudo recordar la pestaña.",
    };
  }
}

/**
 * Recuerda el estilo, color y tamaño del censo impreso de quien llama (0360). null = «Como la
 * jefatura». Lo que llega se valida contra las listas cerradas; la base vuelve a validarlo y lo
 * guarda a nombre de la persona y el servicio de la sesión.
 */
export async function guardarEstiloImpresoAccion(estilo: unknown): Promise<ResultadoVista> {
  const limpio = estilo === null ? null : normalizarEstiloImpreso(estilo);
  try {
    await guardarMiEstiloImpreso(await clienteServidor(), limpio);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorEstiloImpreso ? e.message : "No se pudo recordar tu estilo.",
    };
  }
}

/**
 * Recuerda «Filas» (como en pantalla o por grupos) de quien llama, por pestaña (0430). null =
 * lo de cada pestaña. Solo pestañas y valores de la lista; la base vuelve a validarlo.
 */
export async function guardarFilasImpresoAccion(filas: unknown): Promise<ResultadoVista> {
  const limpio = filas === null ? null : normalizarFilasPorPestana(filas);
  try {
    await guardarMisFilasImpreso(await clienteServidor(), limpio);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorEstiloImpreso ? e.message : "No se pudo recordar tus filas.",
    };
  }
}
