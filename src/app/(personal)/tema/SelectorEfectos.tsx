"use client";

import { useEffect, useState } from "react";
import { ControlSegmentado } from "@/componentes/ui";
import {
  ETIQUETAS_EFECTOS,
  PREFERENCIAS_EFECTOS,
  esPreferenciaEfectos,
  type NivelEfectos,
  type PreferenciaEfectos,
} from "@/lib/apariencia/efectos";
import {
  elegirEfectos,
  nivelAutomatico,
  preferenciaEfectos,
} from "@/lib/apariencia/efectos-cliente";

const OPCIONES = PREFERENCIAS_EFECTOS.map((p) => ({ valor: p, etiqueta: ETIQUETAS_EFECTOS[p] }));

/**
 * Efectos de ESTE dispositivo (src/lib/apariencia/efectos.ts): Automático elige según el equipo;
 * Completos, Sencillos (sin desenfoques ni tramado) o Mínimos (fondos planos y solo fundidos)
 * mandan sobre la detección. Se guarda en el navegador, no en la cuenta: también se puede
 * ajustar en la computadora compartida del piso.
 */
export function SelectorEfectos() {
  const [pref, setPref] = useState<PreferenciaEfectos>("automatico");
  const [automatico, setAutomatico] = useState<NivelEfectos | null>(null);
  useEffect(() => {
    // Del almacenamiento del navegador: solo existe en el cliente (después de hidratar).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPref(preferenciaEfectos());
    setAutomatico(nivelAutomatico());
  }, []);
  return (
    <section aria-labelledby="tema-efectos" className="flex flex-col gap-2">
      <h2
        id="tema-efectos"
        className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
      >
        Efectos
      </h2>
      <ControlSegmentado
        etiqueta="Efectos"
        opciones={OPCIONES}
        valor={pref}
        alCambiar={(v) => {
          if (!esPreferenciaEfectos(v)) return;
          setPref(v);
          elegirEfectos(v);
        }}
        anchoCompleto
      />
      <p className="px-4 text-pie text-texto-secundario" data-efectos-automatico={automatico ?? ""}>
        {pref === "automatico" && automatico
          ? `Automático usa ${ETIQUETAS_EFECTOS[automatico].toLowerCase()} en este equipo. `
          : ""}
        Sencillos quita desenfoques; Mínimos deja fondos planos y solo fundidos. Solo en este
        dispositivo.
      </p>
    </section>
  );
}
