"use client";

import { useCallback, useState, useTransition } from "react";
import type { TipoPendiente } from "@/lib/dominio/censo/tipos";
import { enSegundoPlano } from "@/lib/navegacion/acciones";
import type { AQuien } from "./cola-de-no-se-pudo";
import { noSePudo } from "./en-camino";

/** Mientras esperaba se cerró la sesión: no se manda a nombre de quien sigue. */
const CAMBIO_LA_SESION = {
  ok: false,
  codigo: "sesion",
  error: "No se guardó: cambió la sesión. Vuelve a intentarlo.",
} as const;

type Espera = AQuien | readonly AQuien[] | null | undefined;
type De<A extends unknown[]> = number | ((...a: A) => Espera);

/**
 * Lo que cierra un pendiente (o se lo quita a quien lo tiene), detrás del «No se pudo» de ESE
 * pendiente si todavía va en camino (cola-de-no-se-pudo.ts). Los demás no esperan. `de`: cuál de sus
 * datos es el pendiente (el primero), o cómo se saca de ellos; si cierra por tipo o por paciente, `los`.
 * `cierra`: al guardarse queda cerrado siempre (con 0 donadores o «No apto», no).
 *
 * Toda acción nueva de Piso se apunta en cierres-en-orden.test.ts: si espera, o por qué no.
 */
export function enOrden<A extends unknown[], R extends { ok: boolean }>(
  accion: (...a: A) => Promise<R>,
  { de = 0, cierra = true }: { de?: NoInfer<De<A>>; cierra?: boolean } = {},
): (...a: A) => Promise<R> {
  return async (...a) => {
    const a1 = typeof de === "function" ? de(...a) : (a[de] as Espera);
    const quienes = [a1 ?? []].flat() as AQuien[];
    if (quienes.length && !(await noSePudo.esperar(...quienes)))
      return CAMBIO_LA_SESION as unknown as R;
    const r = await accion(...a);
    if (r.ok && cierra) for (const x of quienes) if (typeof x === "string") noSePudo.seCerro(x);
    return r;
  };
}

/**
 * `useTransition` para lo que pasa por `enOrden`. Mientras una transición espera, React no deja cambiar de
 * pantalla: si hay un «No se pudo» en camino va en segundo plano, con el botón igual de ocupado.
 */
export function useGuardarEnOrden(): [boolean, (f: () => Promise<void>) => void] {
  const [enTransicion, iniciar] = useTransition();
  const [esperando, setEsperando] = useState(0);
  const guardar = useCallback((f: () => Promise<void>) => {
    if (!noSePudo.hayEnCamino()) return iniciar(f);
    setEsperando((n) => n + 1);
    enSegundoPlano(() => f().finally(() => setEsperando((n) => n - 1)));
  }, []);
  return [enTransicion || esperando > 0, guardar];
}

/** Los de ese paciente que la acción cierra sola. Sin tipos: todos (egresar, anular el ingreso). */
export const los =
  (tipos?: readonly TipoPendiente[]) =>
  (estanciaId: string): AQuien => ({ estanciaId, tipos });

/** Lo que cierra la base en cada caso. */
const LABS = ["labs_prequirurgicos", "labs_tomados", "tomar_tsh"] as const;
const ESTUDIOS = [...LABS, "ecg", "rx_torax", "vpo", "vpa"] as const;
export const TIPOS = {
  laboratorios: [...LABS, "actualizar_labs", "hb_posquirurgica", "lab_especial"],
  protocolo: [...ESTUDIOS, "actualizar_labs"],
  sinOperarse: [...ESTUDIOS, "rx_lesion", "programar_cirugia"],
  siRequiereCirugia: ["preguntar_cirugia", "a_cargo_otro_servicio", "material_osteosintesis"],
  noRequiereCirugia: [
    ...ESTUDIOS,
    "preguntar_cirugia",
    "programar_cirugia",
    "material_osteosintesis",
  ],
  diagnostico: ["codigo_cie10", "complemento_diagnostico"],
  cama: ["anotar_cama"],
  otroServicio: ["a_cargo_otro_servicio"],
  tercerNivel: ["envio_tercer_nivel"],
  enCondiciones: ["en_condiciones"],
} as const satisfies Record<string, readonly TipoPendiente[]>;
