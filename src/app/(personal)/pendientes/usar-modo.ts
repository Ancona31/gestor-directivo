"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { CensoDelDia } from "@/lib/datos/censo";
import { umbralEsperaCama } from "@/lib/dominio/censo";
import {
  pacienteParaModo,
  pantallaDelModo,
  type Dispositivo,
  type EstadoModo,
  type PantallaModo,
} from "@/lib/dominio/pendientera";

/**
 * Lo que comparten el modo pendientes y la tarjeta «Ahora» de Resumen de piso: el mismo aparato y
 * el mismo cálculo (`pantallaDelModo`) sobre el mismo censo. Así lo que la tarjeta propone es lo
 * que el modo muestra al entrar.
 */

const ESCRITORIO = "(min-width: 1024px)";
const CLAVE = "argus.modo.aparato";

function suscribir(cambio: () => void) {
  const m = window.matchMedia(ESCRITORIO);
  m.addEventListener("change", cambio);
  window.addEventListener("storage", cambio);
  window.addEventListener("argus-aparato", cambio);
  return () => {
    m.removeEventListener("change", cambio);
    window.removeEventListener("storage", cambio);
    window.removeEventListener("argus-aparato", cambio);
  };
}

function elegido(): Dispositivo | null {
  try {
    const v = window.localStorage.getItem(CLAVE);
    return v === "telefono" || v === "computadora" ? v : null;
  } catch {
    return null;
  }
}

function leer(): Dispositivo {
  // En escritorio se puede decir «Recorrido» (traigo la computadora de un lado a otro); en el
  // teléfono no hay a dónde imprimir: siempre teléfono.
  if (!window.matchMedia(ESCRITORIO).matches) return "telefono";
  return elegido() ?? "computadora";
}

/** Desde qué aparato trabaja quien mira, y cómo cambiarlo (solo en escritorio). */
export function useDispositivo(): [Dispositivo, (d: Dispositivo) => void] {
  const d = useSyncExternalStore(suscribir, leer, () => "telefono" as const);
  const cambiar = useCallback((x: Dispositivo) => {
    try {
      window.localStorage.setItem(CLAVE, x);
    } catch {
      // Sin almacenamiento: vale para esta visita.
    }
    window.dispatchEvent(new Event("argus-aparato"));
  }, []);
  return [d, cambiar];
}

/** La pantalla del modo para quien mira (null sin estado del modo). */
export function usePantallaModo(
  censo: CensoDelDia,
  estado: EstadoModo | null,
  oculto: (pendienteId: string) => boolean,
  dispositivo: Dispositivo,
): PantallaModo | null {
  const pacientes = useMemo(
    () =>
      censo.pacientes.map((p) =>
        pacienteParaModo(p, umbralEsperaCama(censo.config), estado?.generadoEn ?? censo.generadoEn),
      ),
    [censo, estado?.generadoEn],
  );
  const ids = pacientes.flatMap((p) => p.pendientes.map((x) => x.id));
  const ocultos = ids.filter(oculto);
  const claveOcultos = ocultos.join(",");
  return useMemo(
    () =>
      estado
        ? pantallaDelModo({
            pacientes,
            estado,
            dispositivo,
            alertaHoras: censo.config.alerta_pendiente_horas ?? null,
            ocultos: new Set(claveOcultos ? claveOcultos.split(",") : []),
          })
        : null,
    [pacientes, estado, dispositivo, censo.config.alerta_pendiente_horas, claveOcultos],
  );
}
