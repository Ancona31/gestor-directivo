"use client";

/**
 * Lo que ya contestaron de una VPO o VPA, para la hoja que la captura desde un pendiente (1463): se lee al abrirla, se enseña, y
 * con eso se guarda. Lo que nadie vio no se tapa.
 */
import { useEffect, useRef, useState } from "react";
import type { ValoracionVista } from "@/lib/dominio/censo";
import { FallaDeLectura } from "@/lib/navegacion/leer-api";
import { CAMBIO_AL_ELEGIR, leerAhora, PARA_VERLO_MS, SIN_LEER } from "./vigente";

type Respuesta = ValoracionVista | null;

/**
 * Lo leído de una valoración y si ya se vio. Sin React. Si no hay respuesta, no hay nada que ver y se guarda en el mismo toque;
 * si la hay, tiene que haber estado a la vista.
 */
export function memoriaDeLoContestado(
  leer: () => Promise<Respuesta>,
  alLlegar: (r: Respuesta) => void = () => {},
) {
  let enCamino: Promise<void> | null = null;
  let leida: { valor: Respuesta; desde: number } | null = null;
  const pedir = (): Promise<void> =>
    (enCamino ??= leer()
      .then((valor) => {
        // La misma de antes ya estaba a la vista.
        const misma = !!leida && leida.valor?.id === valor?.id;
        leida = { valor, desde: misma ? leida!.desde : Date.now() };
        alLlegar(valor);
      })
      .finally(() => {
        enCamino = null;
      }));
  return {
    pedir,
    /** Lo que va con el guardado, o por qué no se guarda todavía. */
    async revisar(): Promise<{ visto: { id: string } | null } | { error: string }> {
      if (enCamino || !leida) {
        try {
          await pedir();
        } catch (e) {
          return {
            error: e instanceof FallaDeLectura && e.sesionVencida ? e.message : SIN_LEER,
          };
        }
      }
      const { valor, desde } = leida!;
      if (!valor) return { visto: null };
      return Date.now() - desde < PARA_VERLO_MS
        ? { error: CAMBIO_AL_ELEGIR }
        : { visto: { id: valor.id } };
    },
  };
}

/** `de`: el pendiente abierto; null si la hoja no contesta una valoración. */
export function useLoContestado(
  de: { pendienteId: string; estanciaId: string; tipo: "vpo" | "vpa" } | null,
) {
  const [aLaVista, setALaVista] = useState<{ de: string; valor: Respuesta } | null>(null);
  const memoria = useRef<ReturnType<typeof memoriaDeLoContestado> | null>(null);
  const { pendienteId, estanciaId, tipo } = de ?? {};
  useEffect(() => {
    if (!pendienteId || !estanciaId || !tipo) return;
    let vigente = true;
    const m = memoriaDeLoContestado(
      async () => {
        const { v } = await leerAhora({ estanciaId, valoracion: null, protocolo: true });
        return v?.[tipo] ?? null;
      },
      (valor) => vigente && setALaVista({ de: pendienteId, valor }),
    );
    memoria.current = m;
    // Si falla, se vuelve a leer al tocar y ahí se dice.
    m.pedir().catch(() => {});
    return () => {
      vigente = false;
      memoria.current = null;
    };
  }, [pendienteId, estanciaId, tipo]);
  return {
    contestada: aLaVista && aLaVista.de === pendienteId ? aLaVista.valor : null,
    revisar: async () => (await memoria.current?.revisar()) ?? { error: SIN_LEER },
    /** La base no guardó porque ya hay otra respuesta: se lee para enseñarla. */
    releer: () => void memoria.current?.pedir().catch(() => {}),
  };
}
