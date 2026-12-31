"use client";

/**
 * "Anular ingreso" mientras dure el plazo (15 min en la base; quien ingresó o el jefe), con el
 * tiempo restante dicho en palabras. Sin diálogo previo: anular es inmediato, y quien se
 * equivocó vuelve al embudo con lo capturado. Pasado el plazo desaparece (el jefe usa "Retirar
 * por error"). Con cirugía pedida en ese ingreso, sale antes la tarjeta con lo que se cancela (1497). Pieza para la ficha del recién ingresado y para el aterrizaje tras ingresar.
 */
import { enOrden, los, useGuardarEnOrden } from "@/app/(personal)/_piso/cierres-en-orden";
import { lazy, Suspense, useEffect, useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { anulableAun } from "@/lib/dominio/censo";
import { loVistoDe, type CirugiaDelEgreso } from "@/lib/dominio/censo/egreso-con-cirugia";
import {
  loQueConserva,
  type CirugiasDelRegistro,
  type RegistroQuitado,
} from "@/lib/dominio/censo/registro-por-error";
import { anularIngresoAccion } from "@/app/(personal)/censo/ingresar/acciones";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

const Tarjeta = lazy(() =>
  import("../salidas/RegistroConCirugia").then((m) => ({ default: m.RegistroConCirugia })),
);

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
  paciente,
  anulableHasta,
  alAnular,
  variante = "boton",
}: {
  estanciaId: string;
  paciente: string;
  anulableHasta: string | null;
  /** Tras anular (p. ej. volver al embudo con lo capturado). `vistas`: las cirugías que enseñó la tarjeta. */
  alAnular: (
    r: Extract<RegistroQuitado, { hecho: true }>,
    vistas: readonly CirugiaDelEgreso[],
  ) => void;
  /** boton: "Anular ingreso" con el tiempo · deshacer: el "Deshacer" del aviso tras ingresar. */
  variante?: "boton" | "deshacer";
}) {
  const ahora = useAhora();
  const [anulando, iniciar] = useGuardarEnOrden();
  const [error, setError] = useState<string | null>(null);
  const [{ cirugias, separadas }, setCirugias] = useState<CirugiasDelRegistro>({
    cirugias: [],
    separadas: [],
  });
  const [cambio, setCambio] = useState(false);
  const [abierta, setAbierta] = useState(false);
  // Con la tarjeta abierta no se va sola al vencer el plazo: al confirmar, la base lo dice.
  if (ahora === null || (!abierta && !anulableAun(anulableHasta, new Date(ahora)))) return null;
  const restante = tiempoRestanteEnPalabras(Date.parse(anulableHasta as string) - ahora);
  /** Sin tarjeta no se veía ninguna: si tiene, la base no guarda y contesta cuáles son. */
  const anular = (vistas: readonly CirugiaDelEgreso[]) =>
    iniciar(async () => {
      setError(null);
      const r = await enOrden(anularIngresoAccion, { de: los() })(
        estanciaId,
        loVistoDe(vistas),
      ).catch(siFallaLaAccion(() => null));
      if (!r?.ok) setError(r?.error ?? "No hubo conexión. Intenta de nuevo.");
      else if (r.valor.hecho) {
        setAbierta(false);
        alAnular(r.valor, vistas);
      } else {
        setCambio(vistas.length > 0);
        setCirugias(r.valor);
        // Ya no tiene ninguna: vuelve a quedar el botón de siempre.
        setAbierta(r.valor.cirugias.length > 0);
      }
    });
  return (
    <div className="flex flex-col gap-2">
      {variante === "deshacer" ? (
        <Boton
          variante="plano"
          cargando={anulando}
          textoCargando="Anulando…"
          onClick={() => anular([])}
        >
          Deshacer
        </Boton>
      ) : (
        <Boton
          variante="peligro-tintado"
          ancho="completo"
          cargando={anulando}
          textoCargando="Anulando…"
          onClick={() => anular([])}
        >
          Anular ingreso · {restante}
        </Boton>
      )}
      {cirugias.length ? (
        <Suspense>
          <Tarjeta
            abierto={abierta}
            como="anular"
            paciente={paciente}
            cirugias={cirugias}
            conserva={loQueConserva(separadas)}
            cambio={cambio}
            guardando={anulando}
            error={error}
            alConfirmar={() => anular(cirugias)}
            alCerrar={() => setAbierta(false)}
          />
        </Suspense>
      ) : null}
      {error && !abierta ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
    </div>
  );
}
