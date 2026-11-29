/** Lógica pura del Embudo: pasos visibles, validación, navegación y guardado. Sin React. */

export type ValorRespuesta = string | string[];
export type Respuestas = Record<string, ValorRespuesta>;

export interface OpcionPaso {
  valor: string;
  etiqueta: string;
  descripcion?: string;
}

interface PasoBase {
  /** Clave de la respuesta. Única dentro del embudo. */
  id: string;
  pregunta: string;
  ayuda?: string;
  /** Por omisión true. Un paso opcional deja avanzar en blanco. */
  obligatorio?: boolean;
  /** Si devuelve false el paso se salta (p. ej. valoración solo si > 45 años). */
  mostrarSi?: (respuestas: Respuestas) => boolean;
}

export type PasoEmbudo = PasoBase &
  (
    | { tipo: "unica"; opciones: OpcionPaso[]; columnas?: 1 | 2 | 3 }
    | { tipo: "multiple"; opciones: OpcionPaso[]; columnas?: 1 | 2 | 3; minimo?: number }
    | { tipo: "texto"; marcador?: string; area?: boolean; autocompletar?: string }
    | { tipo: "numero"; minimo?: number; maximo?: number; sufijo?: string; decimales?: boolean }
    /** Fecha de calendario AAAA-MM-DD; minimo y maximo en la misma forma (inclusive). */
    | {
        tipo: "fecha";
        minimo?: string | ((respuestas: Respuestas) => string | undefined);
        maximo?: string;
      }
  );

const FORMA_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** true si es una fecha de calendario real en forma AAAA-MM-DD. */
export function esFechaValida(texto: string): boolean {
  const m = FORMA_FECHA.exec(texto);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === texto;
}

/** Límite inferior de un paso de fecha (puede depender de otra respuesta, p. ej. "desde"). */
export function minimoFecha(
  paso: Extract<PasoEmbudo, { tipo: "fecha" }>,
  respuestas: Respuestas,
): string | undefined {
  return typeof paso.minimo === "function" ? paso.minimo(respuestas) : paso.minimo;
}

export interface EstadoEmbudo {
  /** Índice dentro de los pasos VISIBLES; igual a su longitud = pantalla de resumen. */
  indice: number;
  respuestas: Respuestas;
}

export function pasosVisibles(pasos: readonly PasoEmbudo[], respuestas: Respuestas): PasoEmbudo[] {
  return pasos.filter((p) => !p.mostrarSi || p.mostrarSi(respuestas));
}

function estaVacio(v: ValorRespuesta | undefined): boolean {
  if (v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  return v.trim() === "";
}

/** Devuelve el mensaje de error del paso, o null si la respuesta sirve. */
export function validarPaso(
  paso: PasoEmbudo,
  valor: ValorRespuesta | undefined,
  respuestas: Respuestas = {},
): string | null {
  const obligatorio = paso.obligatorio !== false;
  if (estaVacio(valor)) {
    if (!obligatorio) return null;
    if (paso.tipo === "unica") return "Elige una opción.";
    if (paso.tipo === "multiple") return "Elige al menos una opción.";
    return "Este dato es obligatorio.";
  }
  switch (paso.tipo) {
    case "unica": {
      if (typeof valor !== "string" || !paso.opciones.some((o) => o.valor === valor))
        return "Elige una opción.";
      return null;
    }
    case "multiple": {
      if (!Array.isArray(valor)) return "Elige al menos una opción.";
      const minimo = paso.minimo ?? (obligatorio ? 1 : 0);
      if (valor.length < minimo)
        return minimo === 1 ? "Elige al menos una opción." : `Elige al menos ${minimo} opciones.`;
      return null;
    }
    case "numero": {
      if (typeof valor !== "string") return "Escribe un número.";
      const texto = valor.trim().replace(",", ".");
      const n = Number(texto);
      if (texto === "" || !Number.isFinite(n)) return "Escribe un número.";
      if (!paso.decimales && !Number.isInteger(n)) return "Escribe un número entero.";
      if (paso.minimo !== undefined && n < paso.minimo) return `Debe ser al menos ${paso.minimo}.`;
      if (paso.maximo !== undefined && n > paso.maximo)
        return `Debe ser como máximo ${paso.maximo}.`;
      return null;
    }
    case "texto":
      return typeof valor === "string" ? null : "Escribe una respuesta.";
    case "fecha": {
      if (typeof valor !== "string" || !esFechaValida(valor.trim())) return "Elige una fecha.";
      const minimo = minimoFecha(paso, respuestas);
      if (minimo && valor.trim() < minimo) return "La fecha no puede ser anterior a la de inicio.";
      if (paso.maximo && valor.trim() > paso.maximo) return "La fecha está fuera del rango.";
      return null;
    }
  }
}

/** Quita respuestas de pasos que dejaron de mostrarse (no se envían datos fantasma). */
export function limpiarRespuestas(
  pasos: readonly PasoEmbudo[],
  respuestas: Respuestas,
): Respuestas {
  const visibles = new Set(pasosVisibles(pasos, respuestas).map((p) => p.id));
  const limpias: Respuestas = {};
  for (const [clave, v] of Object.entries(respuestas)) if (visibles.has(clave)) limpias[clave] = v;
  return limpias;
}

export function responder(estado: EstadoEmbudo, id: string, valor: ValorRespuesta): EstadoEmbudo {
  return { ...estado, respuestas: { ...estado.respuestas, [id]: valor } };
}

/**
 * Intenta avanzar. Si el paso actual no es válido, no se mueve y devuelve el error.
 * Al pasar el último paso visible queda en la pantalla de resumen (indice === total).
 */
export function avanzar(
  pasos: readonly PasoEmbudo[],
  estado: EstadoEmbudo,
): { estado: EstadoEmbudo; error: string | null } {
  const visibles = pasosVisibles(pasos, estado.respuestas);
  const paso = visibles[estado.indice];
  if (!paso) return { estado: { ...estado, indice: visibles.length }, error: null };
  const error = validarPaso(paso, estado.respuestas[paso.id], estado.respuestas);
  if (error) return { estado, error };
  return {
    estado: { ...estado, indice: Math.min(estado.indice + 1, visibles.length) },
    error: null,
  };
}

export function retroceder(estado: EstadoEmbudo): EstadoEmbudo {
  return { ...estado, indice: Math.max(0, estado.indice - 1) };
}

/** Salta a un paso por id (desde el resumen, "Cambiar"). */
export function irAPaso(
  pasos: readonly PasoEmbudo[],
  estado: EstadoEmbudo,
  id: string,
): EstadoEmbudo {
  const i = pasosVisibles(pasos, estado.respuestas).findIndex((p) => p.id === id);
  return i < 0 ? estado : { ...estado, indice: i };
}

/** Fracción completada, 0 a 1. El resumen cuenta como 100 %. */
export function progreso(estado: EstadoEmbudo, totalVisibles: number): number {
  if (totalVisibles <= 0) return 1;
  return Math.min(1, Math.max(0, estado.indice / totalVisibles));
}

/** El embudo está completo si todos los pasos visibles validan. */
export function primerPasoInvalido(pasos: readonly PasoEmbudo[], respuestas: Respuestas): number {
  const visibles = pasosVisibles(pasos, respuestas);
  return visibles.findIndex((p) => validarPaso(p, respuestas[p.id], respuestas) !== null);
}

const VERSION = 1;

export function serializarEstado(estado: EstadoEmbudo): string {
  return JSON.stringify({ v: VERSION, indice: estado.indice, respuestas: estado.respuestas });
}

/**
 * Lee lo guardado. Tolera basura: si el texto no es válido devuelve null.
 * Solo conserva respuestas de pasos que existen y con el tipo correcto, y
 * nunca deja el índice más allá del primer paso sin responder.
 */
export function deserializarEstado(
  texto: string | null,
  pasos: readonly PasoEmbudo[],
): EstadoEmbudo | null {
  if (!texto) return null;
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof crudo !== "object" || crudo === null) return null;
  const obj = crudo as { v?: unknown; indice?: unknown; respuestas?: unknown };
  if (
    obj.v !== VERSION ||
    typeof obj.indice !== "number" ||
    typeof obj.respuestas !== "object" ||
    obj.respuestas === null
  ) {
    return null;
  }
  const porId = new Map(pasos.map((p) => [p.id, p]));
  const respuestas: Respuestas = {};
  for (const [clave, v] of Object.entries(obj.respuestas as Record<string, unknown>)) {
    const paso = porId.get(clave);
    if (!paso) continue;
    const esLista = paso.tipo === "multiple";
    if (esLista && Array.isArray(v) && v.every((x) => typeof x === "string"))
      respuestas[clave] = v as string[];
    else if (!esLista && typeof v === "string") respuestas[clave] = v;
  }
  const visibles = pasosVisibles(pasos, respuestas);
  const invalido = primerPasoInvalido(pasos, respuestas);
  const tope = invalido < 0 ? visibles.length : invalido;
  const indice = Math.max(0, Math.min(Math.floor(obj.indice), tope));
  return { indice, respuestas };
}
