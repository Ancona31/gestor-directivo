/**
 * Pregunta la hora al servidor cuando la que se lleva está en duda (`dominio/reloj.ts`). Usa
 * `/api/version`, la lectura más ligera de la app (sin base, sin sesión y nunca en caché): la hora ya
 * viene en la cabecera `Date` de su respuesta.
 */
import { empezarPregunta } from "@/lib/dominio/reloj";
import { RUTA_VERSION } from "./version-nueva";

/** Más de esto y se trata como sin conexión. */
const ESPERA_MS = 6_000;

let enCurso: Promise<boolean> | null = null;

async function preguntar(): Promise<boolean> {
  // Dos veces a lo más: si el aparato se durmió a media pregunta, esa respuesta ya no sirve.
  for (let i = 0; i < 2; i++) {
    const recibir = empezarPregunta();
    try {
      const r = await fetch(RUTA_VERSION, {
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (!r.ok) return false;
      if (recibir(r.headers.get("date"))) return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** Confirma la hora con el servidor. `false`: sin conexión o sin respuesta. Una pregunta a la vez. */
export function confirmarHora(): Promise<boolean> {
  enCurso ??= preguntar().finally(() => {
    enCurso = null;
  });
  return enCurso;
}
