/**
 * La ficha del paciente en una sola lectura: todo a la par, con el cliente de la sesión. Cada función de
 * la base filtra por el servicio de quien mira, así que un internamiento ajeno llega vacío. Una parte
 * que falla no detiene a las demás.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerSeriesDeEstancia, ponerSeriesAlDia } from "@/lib/datos/series";
import type {
  DatosDeFicha,
  ImagenesDeLinea,
  LineaDeFicha,
  ParteDeFicha,
} from "@/lib/dominio/censo/lectura-ficha";
import {
  controlElegido,
  opcionesDePlaca,
  placasDelPaciente,
} from "@/lib/dominio/censo/estudios-de-imagen";
import type { FotosDePendiente } from "@/lib/dominio/censo";
import {
  leerAdjuntos,
  leerEvolucionDeFotos,
  leerFotosDePendientes,
  leerHistorialPendientes,
} from "./adjuntos";
import { leerBaterias } from "./baterias";
import { ErrorCenso } from "./errores";
import { leerSugerenciasLaboratorio } from "./laboratorios";

const NO_SE_PUDO = "No se pudo leer. Vuelve a intentarlo.";

/** Las fotos que la ficha abre sola al entrar: la de la lesión y la de su control. */
export function archivosDeLasPlacas(fotos: readonly FotosDePendiente[]): string[] {
  const { lesion, controles } = placasDelPaciente(fotos);
  const control = controlElegido(controles, null);
  const [opcion] = opcionesDePlaca(lesion?.fotos ?? [], control?.fotos ?? []);
  return [opcion?.lesion, opcion?.control].flatMap((a) => (a ? [a.archivo_id] : []));
}

export interface OpcionesDeFicha {
  partes: readonly ParteDeFicha[];
  /** Cada parte, en cuanto está. */
  alLlegar: (linea: LineaDeFicha) => void;
  /**
   * Al abrir la ficha: las direcciones firmadas de sus placas (deja su lectura «ver»). En una relectura
   * no va: la pantalla ya las tiene.
   */
  firmar?: (archivoIds: string[]) => Promise<NonNullable<ImagenesDeLinea["direcciones"]>>;
}

export async function leerFicha(
  cliente: ClienteSupabase,
  estanciaId: string,
  { partes, alLlegar, firmar }: OpcionesDeFicha,
): Promise<void> {
  // Las series se ponen al día antes de leerlas, y con ellas pueden cerrarse o nacer pendientes: el
  // historial y la evolución que van en el mismo viaje esperan a que termine.
  const alDia = partes.includes("series") ? ponerSeriesAlDia(cliente) : Promise.resolve();

  const lectores: { [K in ParteDeFicha]: () => Promise<DatosDeFicha[K]> } = {
    historial: () => alDia.then(() => leerHistorialPendientes(cliente, estanciaId)),
    evolucion: () => alDia.then(() => leerEvolucionDeFotos(cliente, estanciaId)),
    series: () => alDia.then(() => leerSeriesDeEstancia(cliente, estanciaId, { alDia: true })),
    fotos: () => leerFotosDePendientes(cliente, estanciaId),
    adjuntos: () => leerAdjuntos(cliente, estanciaId),
    laboratorios: async () => {
      const [baterias, sugerencias] = await Promise.all([
        leerBaterias(cliente, estanciaId),
        // Solo ayudan a escribir: sin ellas, los laboratorios se ven igual.
        leerSugerenciasLaboratorio(cliente).catch(() => []),
      ]);
      return { baterias, sugerencias };
    },
  };

  const imagenes: { [K in ParteDeFicha]?: (valor: DatosDeFicha[K]) => Promise<ImagenesDeLinea> } = {
    fotos: async (fotos) => {
      const placas = archivosDeLasPlacas(fotos);
      // Sin direcciones, la placa pide la suya.
      if (!firmar || !placas.length) return {};
      return { direcciones: await firmar(placas).catch(() => undefined) };
    },
  };

  async function leer<K extends ParteDeFicha>(parte: K) {
    const comun = { estancia: estanciaId, parte };
    try {
      const valor = await lectores[parte]();
      const extra = await imagenes[parte]?.(valor);
      alLlegar({ ...comun, ok: true, valor, ...extra } as LineaDeFicha);
    } catch (e) {
      if (!(e instanceof ErrorCenso))
        console.error(`[ficha] falló ${parte}: ${e instanceof Error ? e.message : String(e)}`);
      const error = e instanceof ErrorCenso ? e.message : NO_SE_PUDO;
      alLlegar({ ...comun, ok: false, error } as LineaDeFicha);
    }
  }
  await Promise.all(partes.map(leer));
}
