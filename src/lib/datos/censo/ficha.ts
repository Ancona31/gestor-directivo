/**
 * La ficha del paciente en una sola lectura: todo a la par, con el cliente de la sesión. Cada función de
 * la base filtra por el servicio de quien mira, así que un internamiento ajeno llega vacío. Una parte
 * que falla no detiene a las demás.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { huellaDeLoLeido, leerHuellaDeLaPantalla } from "@/lib/datos/en-vivo";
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
import { puedeTenerMiniatura, type Miniaturas } from "@/lib/dominio/censo/miniaturas";
import {
  leerAdjuntos,
  leerEvolucionDeFotos,
  leerFotosDePendientes,
  leerHistorialPendientes,
} from "./adjuntos";
import { leerBaterias, leerLabsEnTexto } from "./baterias";
import { ErrorCenso } from "./errores";
import { leerSugerenciasLaboratorio } from "./laboratorios";

const NO_SE_PUDO = "No se pudo leer. Vuelve a intentarlo.";

/** Las de la lista que se ven al abrir; las de más abajo se piden al llegar a ellas. */
export const MINIATURAS_AL_ABRIR = 12;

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
  /** Al abrir la ficha: las miniaturas de sus fotos (dejan su lectura «miniatura»). Igual, una vez. */
  verMiniaturas?: (archivoIds: string[]) => Promise<Miniaturas>;
}

export async function leerFicha(
  cliente: ClienteSupabase,
  estanciaId: string,
  { partes, alLlegar, firmar, verMiniaturas }: OpcionesDeFicha,
): Promise<void> {
  // Las series se ponen al día antes de leerlas, y con ellas pueden cerrarse o nacer pendientes: el
  // historial y la evolución que van en el mismo viaje esperan a que termine.
  const alDia = partes.includes("series") ? ponerSeriesAlDia(cliente) : Promise.resolve();
  const huella = await leerHuellaDeLaPantalla(cliente);

  const lectores: { [K in ParteDeFicha]: () => Promise<DatosDeFicha[K]> } = {
    historial: () => alDia.then(() => leerHistorialPendientes(cliente, estanciaId)),
    evolucion: () => alDia.then(() => leerEvolucionDeFotos(cliente, estanciaId)),
    series: () => alDia.then(() => leerSeriesDeEstancia(cliente, estanciaId, { alDia: true })),
    fotos: () => leerFotosDePendientes(cliente, estanciaId),
    adjuntos: () => leerAdjuntos(cliente, estanciaId),
    laboratorios: async () => {
      const [baterias, textos, sugerencias] = await Promise.all([
        leerBaterias(cliente, estanciaId),
        leerLabsEnTexto(cliente, estanciaId),
        // Solo ayudan a escribir: sin ellas, los laboratorios se ven igual.
        leerSugerenciasLaboratorio(cliente).catch(() => []),
      ]);
      return { baterias, textos, sugerencias };
    },
  };

  // La lista no repite las miniaturas que ya van con las placas.
  let conPlacas: (ids: string[]) => void = () => undefined;
  const deLasPlacas = new Promise<string[]>((listo) => (conPlacas = listo));
  if (!partes.includes("fotos")) conPlacas([]);

  const imagenes: { [K in ParteDeFicha]?: (valor: DatosDeFicha[K]) => Promise<ImagenesDeLinea> } = {
    fotos: async (fotos) => {
      const placas = archivosDeLasPlacas(fotos);
      conPlacas(placas);
      if (!placas.length) return {};
      // Lo que no se pudo, la placa lo pide por su cuenta.
      const [direcciones, miniaturas] = await Promise.all([
        firmar?.(placas).catch(() => undefined),
        verMiniaturas?.(placas).catch(() => undefined),
      ]);
      return { direcciones, miniaturas };
    },
    adjuntos: async (adjuntos) => {
      if (!verMiniaturas) return {};
      const placas = await deLasPlacas;
      const ids = adjuntos
        .filter((a) => puedeTenerMiniatura(a) && !placas.includes(a.archivo_id))
        .slice(0, MINIATURAS_AL_ABRIR)
        .map((a) => a.archivo_id);
      return ids.length ? { miniaturas: await verMiniaturas(ids).catch(() => undefined) } : {};
    },
  };

  async function leer<K extends ParteDeFicha>(parte: K) {
    const comun = { estancia: estanciaId, parte };
    try {
      const valor = await lectores[parte]();
      const extra = await imagenes[parte]?.(valor);
      alLlegar({
        ...comun,
        ok: true,
        valor,
        huella: huellaDeLoLeido(cliente, huella),
        ...extra,
      } as LineaDeFicha);
    } catch (e) {
      if (parte === "fotos") conPlacas([]);
      if (!(e instanceof ErrorCenso))
        console.error(`[ficha] falló ${parte}: ${e instanceof Error ? e.message : String(e)}`);
      const error = e instanceof ErrorCenso ? e.message : NO_SE_PUDO;
      alLlegar({ ...comun, ok: false, error } as LineaDeFicha);
    }
  }
  await Promise.all(partes.map(leer));
}
