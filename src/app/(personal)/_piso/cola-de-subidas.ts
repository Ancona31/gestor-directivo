import { SubidaInterrumpida } from "./subida";
import type { DatosAdjunto } from "./acciones-adjuntos";

/**
 * Las subidas de estudios y documentos, fuera de la hoja que las mandó: siguen aunque la persona la
 * cierre o cambie de paciente, y cada una lleva SU internamiento desde que nace. Los pasos son los de
 * siempre (reserva → subida directa a Storage → confirmación) y cada uno hecho se conserva: reintentar
 * sigue desde donde quedó, con el mismo archivo reservado, así que nunca queda dos veces.
 *
 * Solo está guardada cuando el servidor confirma. Si se perdió su respuesta a la confirmación, no se
 * afirma ni que sí ni que no («no-sabemos»); reintentar vuelve a confirmar ese mismo archivo.
 *
 * Todo vive en memoria: nada del paciente se guarda en el navegador.
 */
export type EstadoSubida = "subiendo" | "guardado" | "no-guardado" | "no-sabemos";

export interface Subida {
  id: string;
  tipo: DatosAdjunto["tipo"];
  estanciaId: string;
  /** De quién es y qué es, para decirlo donde ya no se ve su hoja. */
  paciente: string;
  que: string;
  /** Va ligada a un pendiente. */
  dePendiente: boolean;
  estado: EstadoSubida;
  /** De 0 a 1. */
  progreso: number;
  /** Por qué no se guardó o no se sabe. */
  motivo: string | null;
  reintentable: boolean;
  sesionVencida: boolean;
  /** La hoja que la mandó sigue abierta: ahí se ve. */
  enHoja: boolean;
}

export interface LoQueSube {
  archivo: Blob;
  datos: DatosAdjunto;
}

type Falla = {
  ok: false;
  error: string;
  codigo?: string;
  cuota?: boolean;
  sesionVencida?: boolean;
};

export interface Pasos {
  reservar: (
    estanciaId: string,
    datos: DatosAdjunto,
  ) => Promise<{ ok: true; valor: { archivoId: string; urlFirmada: string } } | Falla>;
  subir: (
    url: string,
    archivo: Blob,
    mime: string,
    alAvanzar: (fraccion: number) => void,
    senal: AbortSignal,
  ) => Promise<void>;
  confirmar: (
    archivoId: string,
  ) => Promise<{ ok: true; valor?: { subidoEn: string | null } } | Falla>;
  enLinea: () => boolean;
  /** Empieza o deja de haber algo que no está guardado. */
  alHaberPendientes: (hay: boolean) => void;
}

export interface NuevaSubida extends Pick<
  Subida,
  "tipo" | "estanciaId" | "paciente" | "que" | "dePendiente"
> {
  /** Lo deja listo (la compresión puede no haber terminado). Si falla, su mensaje se muestra. */
  preparar: () => Promise<LoQueSube>;
  /** `subidoEn`: con el reloj de la base. */
  alGuardar?: (archivoId: string, subidoEn: string | null) => void;
}

/** Lo que solo sabe la cola. */
interface Avance {
  preparar: () => Promise<LoQueSube>;
  alGuardar?: (archivoId: string, subidoEn: string | null) => void;
  listo?: LoQueSube;
  reserva?: { archivoId: string; urlFirmada: string; datos: string };
  subido: boolean;
  /** Se perdió la respuesta a una confirmación: ese archivo pudo quedar guardado. */
  dudoso?: boolean;
  corte: AbortController;
}

const SIN_CONEXION = "Sin conexión. Lo capturado se conserva: reintenta cuando vuelva la señal.";
const INTERRUMPIDA = "Se interrumpió la subida. Lo capturado se conserva: toca Reintentar.";

export function crearColaDeSubidas(pasos: Pasos) {
  let lista: readonly Subida[] = [];
  const avances = new Map<string, Avance>();
  const oyentes = new Set<() => void>();
  const alGuardarse = new Set<(s: Subida) => void>();
  let habia = false;

  const poner = (nueva: readonly Subida[]) => {
    lista = nueva;
    const hay = lista.some((s) => s.estado !== "guardado");
    if (hay !== habia) pasos.alHaberPendientes((habia = hay));
    for (const f of oyentes) f();
  };
  const ver = (id: string) => lista.find((s) => s.id === id);
  const cambiar = (id: string, c: Partial<Subida>) =>
    poner(lista.map((s) => (s.id === id ? { ...s, ...c } : s)));
  const quitar = (id: string) => {
    avances.get(id)?.corte.abort();
    avances.delete(id);
    if (ver(id)) poner(lista.filter((s) => s.id !== id));
  };

  async function correr(id: string): Promise<void> {
    const a = avances.get(id);
    const s = ver(id);
    if (!a || !s) return;
    /** La quitaron a media subida (cambió la sesión): ya no se toca nada. */
    const sigue = () => avances.get(id) === a;
    const no = (motivo: string, c: Partial<Subida> = {}) => {
      if (sigue()) cambiar(id, { estado: "no-guardado", motivo, reintentable: true, ...c });
    };
    const rechazo = (r: Falla) =>
      no(r.cuota ? `${r.error}. El jefe puede anular alguno para liberar espacio.` : r.error, {
        reintentable: !r.cuota && !r.sesionVencida,
        sesionVencida: Boolean(r.sesionVencida),
      });
    cambiar(id, { estado: "subiendo", motivo: null, sesionVencida: false });
    let paso = "foto";
    try {
      try {
        a.listo ??= await a.preparar();
      } catch (e) {
        return no(e instanceof Error ? e.message : String(e), { reintentable: false });
      }
      const { archivo, datos } = a.listo;
      if (!sigue()) return;
      if (!pasos.enLinea()) return no(SIN_CONEXION);
      paso = "reserva";
      if (!a.reserva) {
        const r = await pasos.reservar(s.estanciaId, datos);
        if (!sigue()) return;
        // Sin respuesta, la reserva quedó sin archivo: seguro que no se guardó.
        if (!r.ok) return r.codigo === "red" ? no(INTERRUMPIDA) : rechazo(r);
        a.reserva = { ...r.valor, datos: JSON.stringify(datos) };
      }
      paso = "subida";
      if (!a.subido) {
        const avanzar = (progreso: number) => sigue() && cambiar(id, { progreso });
        await pasos.subir(a.reserva.urlFirmada, archivo, datos.mime, avanzar, a.corte.signal);
        if (!sigue()) return;
        a.subido = true;
      }
      if (!pasos.enLinea()) return no(INTERRUMPIDA);
      paso = "confirmacion";
      const c = await pasos.confirmar(a.reserva.archivoId);
      if (!sigue()) return;
      if (!c.ok) {
        if (c.codigo !== "red") return rechazo(c);
        a.dudoso = true;
        return no("No llegó la respuesta. Si reintentas y ya estaba guardado, no se repite.", {
          estado: "no-sabemos",
        });
      }
      const guardada: Subida = { ...ver(id)!, estado: "guardado", progreso: 1, motivo: null };
      cambiar(id, guardada);
      a.alGuardar?.(a.reserva.archivoId, c.valor?.subidoEn ?? null);
      for (const f of alGuardarse) f(guardada);
    } catch (e) {
      const http = (e instanceof Error && /\b\d{3}\b/.exec(e.message)?.[0]) || null;
      // Storage no la aceptó (la dirección vence a las 2 h): no hay archivo; se pide otra.
      if (paso === "subida" && http?.startsWith("4")) a.reserva = undefined;
      no(
        e instanceof SubidaInterrumpida || !pasos.enLinea()
          ? INTERRUMPIDA
          : // "Storage respondió 403": el estado ayuda a saber qué pasó (ref. para soporte).
            `No se pudo guardar. Lo capturado se conserva: toca Reintentar. (ref.: ${paso} · ${http ?? "sin respuesta"})`,
      );
    }
  }

  return {
    lista: () => lista,
    ver,
    alCambiar(f: () => void) {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    alGuardarse(f: (s: Subida) => void) {
      alGuardarse.add(f);
      return () => void alGuardarse.delete(f);
    },
    /** Empieza una subida. `fin` se cumple cuando se guarda o falla (no al reintentar después). */
    mandar({ preparar, alGuardar, ...s }: NuevaSubida): { id: string; fin: Promise<void> } {
      const id = crypto.randomUUID();
      avances.set(id, { preparar, alGuardar, subido: false, corte: new AbortController() });
      poner([
        ...lista,
        {
          ...s,
          id,
          estado: "subiendo",
          progreso: 0,
          motivo: null,
          reintentable: true,
          sesionVencida: false,
          enHoja: true,
        },
      ]);
      return { id, fin: correr(id) };
    },
    /**
     * Sigue desde donde quedó. Con `preparar`, por si se corrigieron los datos (tipo, título): se
     * reservan de nuevo, salvo que ya pudo haberse guardado; entonces se confirma lo que se mandó.
     */
    async reintentar(id: string, preparar?: () => Promise<LoQueSube>): Promise<void> {
      const a = avances.get(id);
      const s = ver(id);
      if (!a || !s || s.estado === "subiendo" || s.estado === "guardado") return;
      // Desde ya: un segundo toque no la manda otra vez.
      cambiar(id, { estado: "subiendo", motivo: null, sesionVencida: false });
      if (preparar && !a.dudoso) {
        a.preparar = preparar;
        a.listo = undefined;
        const nuevo = await preparar().catch(() => undefined);
        if (a.reserva && nuevo && JSON.stringify(nuevo.datos) !== a.reserva.datos) {
          a.reserva = undefined;
          a.subido = false;
        }
      }
      return correr(id);
    },
    /** La hoja que la mandó se abre o se cierra: cerrada, la cuenta el aviso de toda la app. */
    ponerEnHoja(id: string, enHoja: boolean) {
      const s = ver(id);
      if (s && s.enHoja !== enHoja) cambiar(id, { enHoja });
    },
    quitar,
    /** Cambió la sesión o la persona: se corta y se suelta todo. Dice si algo quedó sin guardar. */
    soltarTodo(): boolean {
      const habiaPendientes = habia;
      for (const s of [...lista]) quitar(s.id);
      return habiaPendientes;
    },
  };
}
