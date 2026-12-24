/**
 * Quién hace el trabajo pesado de una foto (procesar-foto.ts): el taller (un Worker) o, si este
 * navegador no lo permite o el taller falla, el hilo principal, con el mismo resultado. Un trabajo a
 * la vez: varias fotos seguidas no se decodifican juntas (memoria del teléfono).
 */
import { TRABAJOS, type Trabajos } from "./procesar-foto";
import type { Pedido, Respuesta } from "./taller-trabajador";

/** Con mala red, el taller puede tardar en bajar la primera vez: no se le espera más que esto. */
const ESPERA_ARRANQUE_MS = 2_000;
/** Un taller que no contesta (el sistema lo cerró por memoria, sin avisar) se da por perdido. */
const ESPERA_TRABAJO_MS = 30_000;

interface Taller {
  /** Contesta true cuando puede trabajar; false si este navegador no lo permite o no cargó. */
  listo: Promise<boolean>;
  pedir: (trabajo: keyof Trabajos, args: unknown[]) => Promise<unknown>;
}

let taller: Taller | null = null;
/** Este navegador no puede: no se vuelve a intentar. */
let imposible = false;

function abrir(): Taller {
  const w = new Worker(new URL("./taller-trabajador.ts", import.meta.url), { type: "module" });
  const espera = new Map<number, { si: (v: unknown) => void; no: (e: Error) => void }>();
  let siguiente = 1;
  let avisarListo: (v: boolean) => void;
  const listo = new Promise<boolean>((r) => (avisarListo = r));
  const cerrar = (motivo: string) => {
    w.terminate();
    if (taller === este) taller = null;
    avisarListo(false);
    for (const p of espera.values()) p.no(new Error(motivo));
    espera.clear();
  };
  w.onmessage = ({ data }: MessageEvent<Respuesta>) => {
    if ("listo" in data) {
      if (data.listo) return avisarListo(true);
      imposible = true;
      return cerrar("Sin OffscreenCanvas");
    }
    const p = espera.get(data.id);
    espera.delete(data.id);
    if ("error" in data) p?.no(new Error(data.error));
    else p?.si(data.valor);
  };
  w.onerror = (e) => {
    e.preventDefault();
    cerrar("El taller se detuvo");
  };
  const este: Taller = {
    listo,
    pedir: (trabajo, args) =>
      new Promise((si, no) => {
        const id = siguiente++;
        const tope = setTimeout(() => cerrar("El taller no contesta"), ESPERA_TRABAJO_MS);
        const con =
          <T>(f: (x: T) => void) =>
          (x: T) => {
            clearTimeout(tope);
            f(x);
          };
        espera.set(id, { si: con(si), no: con(no) });
        w.postMessage({ id, trabajo, args } as Pedido);
      }),
  };
  return este;
}

/** Lo deja cargado antes de la primera foto (al abrir una hoja donde se toman). */
export function prepararTaller(): Taller | null {
  if (imposible || typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined")
    return null;
  try {
    return (taller ??= abrir());
  } catch {
    imposible = true;
    return null;
  }
}

async function hacer(trabajo: keyof Trabajos, args: unknown[]): Promise<unknown> {
  const t = prepararTaller();
  if (t) {
    const listo = await Promise.race([
      t.listo,
      new Promise<boolean>((r) => setTimeout(() => r(false), ESPERA_ARRANQUE_MS)),
    ]);
    try {
      if (listo) return await t.pedir(trabajo, args);
    } catch {
      // Lo que el taller no pudo (un HEIC, sin memoria) se intenta como siempre, abajo.
    }
  }
  return (TRABAJOS[trabajo] as (...a: unknown[]) => Promise<unknown>)(...args);
}

let fila: Promise<unknown> = Promise.resolve();

/** Hace el trabajo cuando terminen los anteriores. */
export function trabajar<K extends keyof Trabajos>(
  trabajo: K,
  ...args: Parameters<Trabajos[K]>
): ReturnType<Trabajos[K]> {
  const turno = fila.then(() => hacer(trabajo, args));
  fila = turno.catch(() => undefined);
  return turno as ReturnType<Trabajos[K]>;
}
