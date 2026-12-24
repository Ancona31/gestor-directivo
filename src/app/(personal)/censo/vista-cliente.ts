"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MiVistaCenso } from "@/lib/datos/censo/vista";
import {
  normalizarVista,
  vistaDesdeOficial,
  type PestanaCenso,
  type VistaCenso,
} from "@/lib/dominio/censo/vista";
import { usePiso } from "../_piso/contexto";
import { guardarPestanaAccion, guardarVistaAccion } from "./acciones-vista";
import { fallaDeAccion, noSabemos } from "@/lib/navegacion/acciones";

/** Espera tras el último cambio antes de guardar (varios toques seguidos = un guardado). */
const ESPERA_GUARDAR_MS = 700;

/**
 * Las dos pestañas del censo y «Mi vista» de quien mira (0290).
 *
 * - `vista`: la propia si ya la acomodó; si no, la copia de la oficial (y la sigue si el jefe la
 *   cambia, hasta que la persona acomode la suya).
 * - Cada cambio se aplica al instante y se guarda solo (sin botón), una vez por tanda; si la base
 *   lo rechaza, un aviso lo dice y la pantalla conserva lo que se ve.
 * - También en la computadora compartida del piso: se guarda a nombre de quien la desbloqueó (0351).
 *   Solo sin nombre elegido (`editable` false) funciona igual pero no se guarda.
 * - La pestaña abierta se recuerda por persona.
 */
export function useVistaCenso(
  miVista: MiVistaCenso,
  ordenOficial: readonly string[],
  apagadasOficial: unknown,
) {
  const piso = usePiso();
  const firmaOficial = `${ordenOficial.join("|")}#${JSON.stringify(apagadasOficial ?? null)}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- la firma resume orden y apagadas
  const base = useMemo(() => vistaDesdeOficial(ordenOficial, apagadasOficial), [firmaOficial]);
  const [propia, setPropia] = useState<VistaCenso | null>(() =>
    miVista.vista ? normalizarVista(miVista.vista, base) : null,
  );
  const [pestana, setPestana] = useState<PestanaCenso>(miVista.pestana);
  const vista = propia ?? base;
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendiente = useRef<VistaCenso | null | undefined>(undefined);
  const avisado = useRef(false);

  const guardarYa = useCallback(async () => {
    const v = pendiente.current;
    pendiente.current = undefined;
    if (v === undefined || !miVista.editable) return;
    const r = await guardarVistaAccion(v).catch(noSabemos);
    if (r.ok) {
      avisado.current = false;
      return;
    }
    if (avisado.current) return;
    avisado.current = true;
    piso.avisar({
      titulo: "codigo" in r ? "No llegó la respuesta" : "No se guardó tu vista",
      mensaje: r.error,
      icono: "atencion",
      tono: "rojo",
    });
  }, [miVista.editable, piso]);

  const programar = useCallback(
    (v: VistaCenso | null, inmediato = false) => {
      pendiente.current = v;
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(
        () => {
          temporizador.current = null;
          void guardarYa();
        },
        inmediato ? 0 : ESPERA_GUARDAR_MS,
      );
    },
    [guardarYa],
  );

  // Al salir del censo con un cambio por guardar, se guarda.
  useEffect(
    () => () => {
      if (temporizador.current) {
        clearTimeout(temporizador.current);
        void guardarYa();
      }
    },
    [guardarYa],
  );

  const cambiar = useCallback(
    (f: (v: VistaCenso) => VistaCenso) => {
      setPropia((actual) => {
        const nueva = f(actual ?? base);
        programar(nueva);
        return nueva;
      });
    },
    [base, programar],
  );

  const restablecer = useCallback(() => {
    setPropia(null);
    programar(null, true);
  }, [programar]);

  const elegirPestana = useCallback(
    (p: PestanaCenso) => {
      setPestana(p);
      if (miVista.editable) void guardarPestanaAccion(p).catch(fallaDeAccion);
    },
    [miVista.editable],
  );

  /** Guarda en este momento lo que esté por guardarse (antes de imprimir). */
  const asentar = useCallback(async () => {
    if (!temporizador.current) return;
    clearTimeout(temporizador.current);
    temporizador.current = null;
    await guardarYa();
  }, [guardarYa]);

  return {
    pestana,
    elegirPestana,
    vista,
    /** La persona ya acomodó su vista (no es la copia de la oficial). */
    personalizada: propia !== null,
    editable: miVista.editable,
    cambiar,
    restablecer,
    asentar,
  };
}
