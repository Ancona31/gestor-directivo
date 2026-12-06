"use client";

/**
 * "Anular ingreso" mientras dure el plazo (15 min en la base; quien ingresó o el jefe), con el
 * tiempo restante dicho en palabras. Sin diálogo previo: anular es inmediato, y quien se
 * equivocó vuelve al embudo con lo capturado. Pasado el plazo desaparece (el jefe usa "Retirar
 * por error"). Pieza para la ficha del recién ingresado y para el aterrizaje tras ingresar.
 */
import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { anulableAun } from "@/lib/dominio/censo";
import { anularIngresoAccion } from "@/app/(personal)/censo/ingresar/acciones";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

/** "quedan 14 minutos" · "queda 1 minuto" · "queda menos de un minuto". */
export function tiempoRestanteEnPalabras(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "queda menos de un minuto";
  return min === 1 ? "queda 1 minuto" : `quedan ${min} minutos`;
}

/** Reloj de pared que avanza cada 15 s (solo en el navegador). */
export function useAhora(cadaMs = 15_000): number | null {
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    const t0 = window.setTimeout(() => setAhora(Date.now()), 0);
    const t = window.setInterval(() => setAhora(Date.now()), cadaMs);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(t);
    };
  }, [cadaMs]);
  return ahora;
}

export function AnularIngreso({
  estanciaId,
  anulableHasta,
  alAnular,
  variante = "boton",
}: {
  estanciaId: string;
  anulableHasta: string | null;
  /** Tras anular (p. ej. volver al embudo con lo capturado). */
  alAnular: () => void;
  /** boton: "Anular ingreso" con el tiempo · deshacer: el "Deshacer" del aviso tras ingresar. */
  variante?: "boton" | "deshacer";
}) {
  const ahora = useAhora();
  const [anulando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (ahora === null || !anulableAun(anulableHasta, new Date(ahora))) return null;
  const restante = tiempoRestanteEnPalabras(Date.parse(anulableHasta as string) - ahora);
  const anular = () =>
    iniciar(async () => {
      setError(null);
      const r = await anularIngresoAccion(estanciaId).catch(siFallaLaAccion(() => null));
      if (r?.ok) alAnular();
      else setError(r?.error ?? "No hubo conexión. Intenta de nuevo.");
    });
  return (
    <div className="flex flex-col gap-2">
      {variante === "deshacer" ? (
        <Boton variante="plano" cargando={anulando} textoCargando="Anulando…" onClick={anular}>
          Deshacer
        </Boton>
      ) : (
        <Boton
          variante="peligro-tintado"
          ancho="completo"
          cargando={anulando}
          textoCargando="Anulando…"
          onClick={anular}
        >
          Anular ingreso · {restante}
        </Boton>
      )}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
    </div>
  );
}
