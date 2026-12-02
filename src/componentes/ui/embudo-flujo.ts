/**
 * Motor puro del embudo guiado (el de la maqueta aprobada docs/maquetas/embudos-ingreso.html):
 * la lista de pasos la decide quien lo usa a partir de sus datos (cambia según lo contestado),
 * y aquí se resuelve la navegación:
 *
 *  - avanzar al siguiente paso que no venga ya resuelto ("previo"),
 *  - Atrás por historial (no por índice: si un paso dejó de aplicar, no se regresa a él),
 *  - "Ir al resumen" y editar desde el resumen: al contestar se vuelve al resumen pasando
 *    SOLO por los pasos que ese cambio vuelve necesarios (dependencias) y que aún no tienen
 *    respuesta,
 *  - "Pregunta N de M · Faltan K" y la fracción de la barra.
 *
 * Sin React ni almacenamiento. El último paso de la lista es siempre el resumen.
 */

/** hecho: contestado · despues: saltado con "Después" (queda pendiente) · previo: ya venía resuelto. */
export type MarcaPaso = "hecho" | "despues" | "previo";

export interface EstadoFlujo {
  actual: string;
  /** Pasos por los que se llegó (para Atrás). */
  historial: string[];
  marcas: Record<string, MarcaPaso>;
  /** Se está corrigiendo un dato desde el resumen: `raiz` es el paso que se tocó. */
  regreso: { raiz: string } | null;
  /** Todos los pasos mostrados, en orden (para pruebas y medición). */
  visitados: string[];
}

export interface DefinicionFlujo<D> {
  /** Pasos aplicables con estos datos, en orden. El último es el resumen. */
  pasos: (datos: D) => readonly string[];
  /** Qué pasos vuelve necesarios cambiar cada paso (al corregir desde el resumen). */
  dependencias?: Readonly<Record<string, readonly string[]>>;
}

export interface Posicion {
  /** "Pregunta 3 de 9", "Revisión final" o "Corrigiendo un dato". */
  texto: string;
  /** Preguntas que faltan después de esta; null en el resumen o al corregir. */
  faltan: number | null;
  /** "Faltan 6", "Última pregunta" o "". */
  textoFaltan: string;
  /** 0 a 1; null = conservar la que había (al corregir un dato). */
  fraccion: number | null;
  enResumen: boolean;
  corrigiendo: boolean;
}

export function iniciarFlujo(primero: string): EstadoFlujo {
  return { actual: primero, historial: [], marcas: {}, regreso: null, visitados: [primero] };
}

/** Pasos que se muestran (sin los que ya venían resueltos). */
export function pasosVisibles<D>(def: DefinicionFlujo<D>, datos: D, e: EstadoFlujo): string[] {
  return def.pasos(datos).filter((p) => e.marcas[p] !== "previo");
}

export function resumenDe<D>(def: DefinicionFlujo<D>, datos: D): string {
  const lista = def.pasos(datos);
  return lista[lista.length - 1];
}

/** Ir a un paso. Con `apilar`, el actual queda en el historial (Atrás regresa a él). */
export function irA<D>(
  def: DefinicionFlujo<D>,
  datos: D,
  e: EstadoFlujo,
  id: string,
  apilar = true,
): EstadoFlujo {
  const historial =
    apilar && e.actual && e.actual !== id ? [...e.historial, e.actual] : e.historial;
  const regreso = id === resumenDe(def, datos) ? null : e.regreso;
  return { ...e, actual: id, historial, regreso, visitados: [...e.visitados, id] };
}

export function marcar(e: EstadoFlujo, id: string, marca: MarcaPaso): EstadoFlujo {
  return { ...e, marcas: { ...e.marcas, [id]: marca } };
}

/** Olvida las marcas de esos pasos (p. ej. al cambiar la respuesta de la que dependían). */
export function desmarcar(e: EstadoFlujo, ids: readonly string[]): EstadoFlujo {
  if (!ids.some((id) => id in e.marcas)) return e;
  const marcas = { ...e.marcas };
  for (const id of ids) delete marcas[id];
  return { ...e, marcas };
}

/**
 * Siguiente paso. Normal: el primero después del actual que no venga resuelto. Corrigiendo
 * desde el resumen: el primero después del actual que dependa del paso tocado y no tenga
 * respuesta; si no hay, el resumen.
 */
export function siguientePaso<D>(def: DefinicionFlujo<D>, datos: D, e: EstadoFlujo): string {
  const lista = def.pasos(datos);
  const resumen = lista[lista.length - 1];
  const i = lista.indexOf(e.actual);
  if (e.regreso) {
    const deps = def.dependencias?.[e.regreso.raiz] ?? [];
    // Un paso que solo se abre desde el resumen (no está en la lista) busca desde el principio.
    for (let j = i + 1; j < lista.length - 1; j++) {
      const p = lista[j];
      if (deps.includes(p) && e.marcas[p] === undefined) return p;
    }
    return resumen;
  }
  for (let j = i + 1; j < lista.length; j++) if (e.marcas[lista[j]] !== "previo") return lista[j];
  return resumen;
}

export function avanzar<D>(def: DefinicionFlujo<D>, datos: D, e: EstadoFlujo): EstadoFlujo {
  return irA(def, datos, e, siguientePaso(def, datos, e));
}

/** Atrás por historial. null si ya no hay a dónde (el embudo se cierra y guarda borrador). */
export function retroceder<D>(
  def: DefinicionFlujo<D>,
  datos: D,
  e: EstadoFlujo,
): EstadoFlujo | null {
  if (e.historial.length === 0) return null;
  const historial = e.historial.slice(0, -1);
  const destino = e.historial[e.historial.length - 1];
  return { ...irA(def, datos, { ...e, historial }, destino, false) };
}

export function irAlResumen<D>(def: DefinicionFlujo<D>, datos: D, e: EstadoFlujo): EstadoFlujo {
  return irA(def, datos, e, resumenDe(def, datos));
}

/** Tocar un renglón del resumen: se va a su paso y, al contestar, se regresa al resumen. */
export function editarDesdeResumen<D>(
  def: DefinicionFlujo<D>,
  datos: D,
  e: EstadoFlujo,
  paso: string,
): EstadoFlujo {
  return { ...irA(def, datos, e, paso), regreso: { raiz: paso } };
}

export function posicionEnFlujo<D>(def: DefinicionFlujo<D>, datos: D, e: EstadoFlujo): Posicion {
  const lista = pasosVisibles(def, datos, e);
  const total = lista.length - 1;
  const i = lista.indexOf(e.actual);
  if (e.actual === lista[lista.length - 1]) {
    return {
      texto: "Revisión final",
      faltan: null,
      textoFaltan: "",
      fraccion: 1,
      enResumen: true,
      corrigiendo: false,
    };
  }
  if (i < 0) {
    return {
      texto: "Corrigiendo un dato",
      faltan: null,
      textoFaltan: "",
      fraccion: null,
      enResumen: false,
      corrigiendo: true,
    };
  }
  const faltan = total - i - 1;
  // Sin «Pregunta N de M» ni «Faltan K» a la vista (defecto D4 de la mesa de Piso): el total
  // depende de las respuestas y crecía al avanzar («1 de 13» → «9 de 16»). Queda la barra, que
  // EmbudoGuiado no deja retroceder al avanzar. `faltan` sigue para quien lo necesite.
  return {
    texto: "",
    faltan,
    textoFaltan: "",
    fraccion: total > 0 ? i / total : 0,
    enResumen: false,
    corrigiendo: e.regreso !== null,
  };
}

/** Lo que queda por contestar desde el paso actual (para el texto del borrador). */
export function pasosRestantes<D>(def: DefinicionFlujo<D>, datos: D, e: EstadoFlujo): number {
  const lista = pasosVisibles(def, datos, e);
  const i = Math.max(0, lista.indexOf(e.actual));
  return Math.max(0, lista.length - 1 - i);
}

/** Lee un estado guardado; null si no tiene la forma esperada. */
export function estadoFlujoValido(x: unknown): x is EstadoFlujo {
  if (!x || typeof x !== "object") return false;
  const e = x as Partial<EstadoFlujo>;
  return (
    typeof e.actual === "string" &&
    Array.isArray(e.historial) &&
    e.historial.every((h) => typeof h === "string") &&
    typeof e.marcas === "object" &&
    e.marcas !== null &&
    Array.isArray(e.visitados) &&
    (e.regreso === null || (typeof e.regreso === "object" && typeof e.regreso?.raiz === "string"))
  );
}
