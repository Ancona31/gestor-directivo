/**
 * Lo abierto se conserva EN MEMORIA mientras la ficha siga abierta: cerrar una foto y volver a abrirla
 * no la baja otra vez. Nada va a disco ni al service worker, y las direcciones siguen valiendo 60 s.
 *
 *  - Volver a abrir deja su lectura en la bitácora ANTES de enseñarla, igual que la primera vez. Si no
 *    se pudo registrar (sin red) o la base ya no la deja ver, no se enseña.
 *  - Se suelta al cerrar la ficha, al pasar a otro paciente, al salir de la pantalla y en cuanto el
 *    servidor dice que la sesión terminó o se bloqueó.
 *  - Tope de memoria: al pasarlo se suelta lo que lleva más tiempo sin abrirse.
 */
import { FallaDeLectura } from "@/lib/navegacion/leer-api";
import type { OpcionesDeBajada } from "./direcciones";

/** Una ficha con muchas fotos no debe llenar la memoria del teléfono. */
export const BYTES_EN_MEMORIA = 48 * 1024 * 1024;

export interface MemoriaDeFotos {
  /** El archivo: de memoria si ya se abrió (registrando su lectura) o bajado de su dirección. */
  blob: (archivoId: string, o?: OpcionesDeBajada) => Promise<Blob>;
  /** Direcciones que llegaron firmadas con la ficha (su lectura ya se registró): sirven una vez. */
  sembrar: (direcciones: Record<string, { url: string }>) => void;
  soltar: () => void;
}

/** Una dirección firmada vale 60 s; pasados estos, se pide otra. */
const VIGENCIA_MS = 50_000;

export function crearMemoria({
  bajar,
  bajarDe,
  registrar,
  tope = BYTES_EN_MEMORIA,
}: {
  bajar: (archivoId: string, o?: OpcionesDeBajada) => Promise<Blob>;
  bajarDe: (url: string, o?: OpcionesDeBajada) => Promise<Blob>;
  /** Deja la lectura en la bitácora; false si la sesión ya no puede ver el archivo. */
  registrar: (archivoId: string) => Promise<boolean>;
  tope?: number;
}): MemoriaDeFotos {
  // En orden de uso: el primero es el que lleva más tiempo sin abrirse.
  const guardados = new Map<string, { descarga: Promise<Blob>; bytes: number }>();
  const sembradas = new Map<string, { url: string; hasta: number }>();
  const soltar = () => {
    guardados.clear();
    sembradas.clear();
  };
  const siVencio = (e: unknown): never => {
    if (e instanceof FallaDeLectura && e.sesionVencida) soltar();
    throw e;
  };

  function descargar(id: string, o?: OpcionesDeBajada) {
    const lista = sembradas.get(id);
    sembradas.delete(id);
    return lista && Date.now() < lista.hasta ? bajarDe(lista.url, o) : bajar(id, o);
  }

  function guardar(id: string, o?: OpcionesDeBajada) {
    const entrada = { descarga: descargar(id, o), bytes: 0 };
    guardados.set(id, entrada);
    const sigue = () => guardados.get(id) === entrada;
    // Cancelada a medias: si se abre otra vez, empieza de nuevo en vez de esperar a la que ya no va.
    let bajando = true;
    o?.senal?.addEventListener("abort", () => bajando && sigue() && guardados.delete(id));
    entrada.descarga.then(
      (b) => {
        bajando = false;
        if (!sigue()) return;
        entrada.bytes = b.size;
        let total = [...guardados.values()].reduce((s, x) => s + x.bytes, 0);
        for (const [otro, x] of guardados) {
          if (total <= tope || otro === id) break;
          guardados.delete(otro);
          total -= x.bytes;
        }
      },
      () => {
        if (sigue()) guardados.delete(id);
      },
    );
    return entrada.descarga;
  }

  return {
    async blob(id, o) {
      const ya = guardados.get(id);
      if (!ya) return guardar(id, o).catch(siVencio);
      guardados.delete(id);
      guardados.set(id, ya);
      const [puede, blob] = await Promise.all([registrar(id), ya.descarga]).catch(siVencio);
      if (puede) return blob;
      guardados.delete(id);
      throw new FallaDeLectura("Este archivo ya no está disponible.");
    },
    sembrar(direcciones) {
      const hasta = Date.now() + VIGENCIA_MS;
      for (const [id, { url }] of Object.entries(direcciones))
        if (!guardados.has(id)) sembradas.set(id, { url, hasta });
    },
    soltar,
  };
}
