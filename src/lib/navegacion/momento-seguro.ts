/**
 * «Momento seguro» para recargar sola la app (versión nueva; decisión del jefe, 6 dic: «sola, en
 * momento seguro… nunca con un diálogo abierto ni con algo a medio escribir»). Definición ÚNICA,
 * en un solo lugar, para que se pueda probar y nadie la reinvente:
 *
 *   Es seguro recargar si y solo si NO hay:
 *   1. «dialogo»: hoja, modal, alerta, embudo, menú, popover o inspector abierto
 *      (SELECTOR_ABIERTO: <dialog open>, role dialog/alertdialog/menu, aria-modal, el inspector
 *      lateral del censo abierto).
 *   2. «texto»: un campo en el que la persona escribió y que aún tiene texto (campoAMedioEscribir).
 *      No cuentan buscadores (type=search o dentro de role=search) ni casillas, opciones, archivos,
 *      ni lo marcado con [data-version-ignorar], ni lo que quedó dentro de una hoja ya cerrada
 *      (<dialog> sin open: la persona la cerró, eso es terminar).
 *   3. «envio»: una acción de servidor en curso (llamarAccion la registra) o un botón «cargando»
 *      (<button aria-busy=true>), o una foto o un documento sin terminar de guardar aunque su hoja
 *      ya se haya cerrado (protegerSubida).
 *   4. «captura»: cámara o selector de archivo abierto, o el lector de cartilla trabajando
 *      (useOcupacion("captura", …)), o algo marcado con [data-captura-en-curso].
 *   5. «arrastre»: una cirugía de Quirófano levantada (body[data-ms-arrastrando], lo pone y lo quita
 *      useArrastreMs): moverle la pantalla debajo del dedo la soltaría en otro lugar.
 *   6. «impresion»: hay hojas de papel en la página (MARCA_IMPRESION, las pone `imprimirHojas` y se
 *      quitan cuando la persona vuelve a tocarla). En el iPad el diálogo de impresión sigue abierto
 *      sobre ellas: recargar las quitaría y saldría otra cosa. No es algo a medias de la persona ni
 *      detiene el en vivo: releer no las quita.
 *
 * Lo puro (motivosNoSeguro, campoAMedioEscribir) no toca el DOM; leerSenales() lo junta con la
 * página real. Sin datos de pacientes: solo cuenta cosas.
 *
 * El «en vivo» (l1, 6 dic) usa la MISMA definición para no mover la pantalla con datos frescos,
 * con sus matices, que pasa en `OpcionesSenales` (OPCIONES_EN_VIVO): la ficha del paciente (la
 * tarjeta flotante del censo, el pase y el resumen; antes, el inspector del escritorio) no cuenta
 * como diálogo (es la pantalla misma: se pone al día con ella), y el texto
 * cuenta mientras se escribe (el campo tiene el foco o se tecleó hace un momento): un dato fresco no
 * borra lo escrito (nada se desmonta), así que un borrador olvidado no congela la pantalla. Tampoco
 * la congela un botón que se quedó «cargando» dentro de una hoja ya cerrada; para recargar la app sí
 * cuenta: varias pantallas guardan sin llamarAccion, y ese botón es lo único que dice que van en camino.
 */

export type MotivoNoSeguro = "dialogo" | "texto" | "envio" | "captura" | "arrastre" | "impresion";

export interface SenalesPantalla {
  dialogosAbiertos: number;
  camposAMedioEscribir: number;
  enviosEnCurso: number;
  capturasEnCurso: number;
  arrastresEnCurso: number;
  impresionesEnCurso: number;
}

/** Por qué NO es momento seguro (vacío = sí lo es). */
export function motivosNoSeguro(s: SenalesPantalla): MotivoNoSeguro[] {
  const m: MotivoNoSeguro[] = [];
  if (s.dialogosAbiertos > 0) m.push("dialogo");
  if (s.camposAMedioEscribir > 0) m.push("texto");
  if (s.enviosEnCurso > 0) m.push("envio");
  if (s.capturasEnCurso > 0) m.push("captura");
  if (s.arrastresEnCurso > 0) m.push("arrastre");
  if (s.impresionesEnCurso > 0) m.push("impresion");
  return m;
}

export function esMomentoSeguro(s: SenalesPantalla): boolean {
  return motivosNoSeguro(s).length === 0;
}

/** Lo que importa de un campo para saber si quedó algo a medio escribir. */
export interface Campo {
  /** "textarea", "contenteditable" o el type del <input> ("text", "search", "checkbox"…). */
  tipo: string;
  valor: string;
  /** La persona tecleó en él (evento input de verdad) desde que cargó la página. */
  escritoPorPersona: boolean;
  /** Buscador o marcado para no contar. */
  ignorado: boolean;
}

/** Tipos de <input> que no guardan «texto a medio escribir». */
const SIN_TEXTO = new Set([
  "search",
  "checkbox",
  "radio",
  "range",
  "color",
  "file",
  "button",
  "submit",
  "reset",
  "image",
  "hidden",
]);

export function campoAMedioEscribir(c: Campo): boolean {
  if (c.ignorado || !c.escritoPorPersona) return false;
  if (SIN_TEXTO.has(c.tipo.toLowerCase())) return false;
  return c.valor.trim().length > 0;
}

// ── Lo que se cuenta fuera del DOM ───────────────────────────────────────────────────────────

export type Ocupacion = "envio" | "captura" | "subida";

const ocupaciones: Record<Ocupacion, number> = { envio: 0, captura: 0, subida: 0 };
const oyentes = new Set<() => void>();

/** Marca algo en curso; devuelve con qué soltarlo (soltar dos veces no descuenta de más). */
export function ocupar(que: Ocupacion): () => void {
  ocupaciones[que] += 1;
  let suelto = false;
  return () => {
    if (suelto) return;
    suelto = true;
    ocupaciones[que] = Math.max(0, ocupaciones[que] - 1);
    avisarSoltado();
  };
}

/** Algo que impedía el momento seguro terminó (un envío, una captura, un arrastre). */
export function avisarSoltado(): void {
  for (const o of oyentes) o();
}

export function ocupacionesEnCurso(): Readonly<Record<Ocupacion, number>> {
  return { ...ocupaciones };
}

/** Avisa cada vez que algo se suelta (para reintentar la recarga en cuanto sea seguro). */
export function alSoltarOcupacion(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

// ── Lo que se lee de la página ───────────────────────────────────────────────────────────────

export const SELECTOR_ABIERTO = [
  "dialog[open]",
  ':not(dialog)[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[aria-modal="true"]',
  '[data-inspector="abierto"]',
].join(",");

const SELECTOR_CAMPO = 'input, textarea, [contenteditable=""], [contenteditable="true"]';
const SELECTOR_CERRADO = "dialog:not([open])";
const SELECTOR_IGNORADO = `[role="search"], [data-version-ignorar], ${SELECTOR_CERRADO}`;

/** Lo que lleva puesto el papel mientras está en la página (src/componentes/impresion/entrega.ts). */
export const MARCA_IMPRESION = "data-impresion-argus";

/** Campos en los que la persona tecleó, y cuándo por última vez (se llena con vigilarPagina). */
const escritos = new WeakMap<EventTarget, number>();
/** Selectores de archivo / cámara abiertos ahora. */
const archivosAbiertos = new Map<EventTarget, () => void>();
/** Si nunca llega change ni cancel (algunos navegadores), el selector se da por cerrado. */
const ARCHIVO_ABIERTO_MAX_MS = 5 * 60_000;

function describirCampo(el: Element): Campo {
  const editable = (el as HTMLElement).isContentEditable && el.tagName !== "INPUT";
  const tipo =
    el.tagName === "TEXTAREA"
      ? "textarea"
      : editable
        ? "contenteditable"
        : ((el as HTMLInputElement).type ?? "text");
  const valor = editable
    ? (el.textContent ?? "")
    : String((el as HTMLInputElement | HTMLTextAreaElement).value ?? "");
  return {
    tipo,
    valor,
    escritoPorPersona: escritos.has(el),
    ignorado: el.closest(SELECTOR_IGNORADO) !== null,
  };
}

/** Matices de quien lee las señales (el «en vivo»); sin ellos, la regla de recargar la app. */
export interface OpcionesSenales {
  /** Lo abierto que NO cuenta como diálogo (p. ej. la ficha en el inspector). */
  noCuentaComoDialogo?: string;
  /** Una hoja que ya se va cerrando: ni ella ni lo escrito en ella cuentan. */
  noCuentaNiLoDeAdentro?: string;
  /**
   * El texto solo cuenta si se está escribiendo: el campo tiene el foco o se tecleó en él en los
   * últimos N ms.
   */
  textoSoloMientrasSeEscribe?: number;
  /** Una subida en curso no cuenta: los datos frescos no la interrumpen. */
  subidasNoCuentan?: boolean;
  /** Un botón «cargando» dentro de una hoja ya cerrada no cuenta para esperar; para releer en fila, sí (`releer`). */
  botonesDeLoCerradoNoCuentan?: boolean;
  /** El papel que sigue en la página no cuenta: los datos frescos no lo quitan. */
  impresionNoCuenta?: boolean;
}

/**
 * Para el «en vivo»: la ficha del paciente es la pantalla; el texto, mientras se escribe. La
 * tarjeta flotante es un <dialog> modal, pero lo que se abre ENCIMA de ella (una hoja, un menú)
 * sí cuenta: es otro elemento.
 */
const SELECTOR_FICHA_PANTALLA = "[data-inspector], dialog[data-tarjeta-paciente]";
export const OPCIONES_EN_VIVO: OpcionesSenales = {
  noCuentaComoDialogo: SELECTOR_FICHA_PANTALLA,
  textoSoloMientrasSeEscribe: 3_000,
  subidasNoCuentan: true,
  botonesDeLoCerradoNoCuentan: true,
  impresionNoCuenta: true,
};

/** ¿La persona está escribiendo en este campo (foco, o tecleó hace menos de `ms`)? */
export function escribiendoAhora(
  enfocado: boolean,
  ultimaTecla: number | undefined,
  ahora: number,
  ms: number,
): boolean {
  return enfocado || (ultimaTecla !== undefined && ahora - ultimaTecla < ms);
}

/** Las señales de la página tal como está ahora. */
export function leerSenales(
  doc: Document = document,
  opciones: OpcionesSenales = {},
): SenalesPantalla {
  const o = ocupacionesEnCurso();
  const ahora = Date.now();
  const ms = opciones.textoSoloMientrasSeEscribe;
  const seVa = opciones.noCuentaNiLoDeAdentro;
  let campos = 0;
  for (const el of Array.from(doc.querySelectorAll(SELECTOR_CAMPO))) {
    if (!campoAMedioEscribir(describirCampo(el))) continue;
    if (seVa && el.closest(seVa)) continue;
    if (
      ms !== undefined &&
      !escribiendoAhora(doc.activeElement === el, escritos.get(el), ahora, ms)
    )
      continue;
    campos += 1;
  }
  const abiertos = Array.from(doc.querySelectorAll(SELECTOR_ABIERTO)).filter(
    (el) => !seVa || !el.closest(seVa),
  );
  const fuera = opciones.noCuentaComoDialogo;
  const cargando = Array.from(doc.querySelectorAll('button[aria-busy="true"]')).filter(
    (el) => !opciones.botonesDeLoCerradoNoCuentan || !el.closest(SELECTOR_CERRADO),
  );
  return {
    dialogosAbiertos: fuera ? abiertos.filter((el) => !el.matches(fuera)).length : abiertos.length,
    camposAMedioEscribir: campos,
    enviosEnCurso: o.envio + (opciones.subidasNoCuentan ? 0 : o.subida) + cargando.length,
    capturasEnCurso:
      o.captura + archivosAbiertos.size + doc.querySelectorAll("[data-captura-en-curso]").length,
    arrastresEnCurso: doc.querySelectorAll("body[data-ms-arrastrando]").length,
    impresionesEnCurso: opciones.impresionNoCuenta
      ? 0
      : doc.querySelectorAll(`div[${MARCA_IMPRESION}]`).length,
  };
}

/**
 * Empieza a observar la página: qué campos tecleó la persona y cuándo abre la cámara o el
 * selector de archivos. Devuelve con qué dejar de observar.
 */
export function vigilarPagina(doc: Document = document): () => void {
  const alEscribir = (e: Event) => {
    if (e.isTrusted && e.target) escritos.set(e.target, Date.now());
  };
  const cerrarArchivo = (e: Event) => {
    const soltar = e.target ? archivosAbiertos.get(e.target) : undefined;
    if (!soltar || !e.target) return;
    archivosAbiertos.delete(e.target);
    soltar();
  };
  const alClic = (e: Event) => {
    const t = e.target as HTMLInputElement | null;
    if (!t || t.tagName !== "INPUT" || t.type !== "file" || archivosAbiertos.has(t)) return;
    const soltarOcupacion = ocupar("captura");
    const tope = setTimeout(
      () => cerrarArchivo({ target: t } as unknown as Event),
      ARCHIVO_ABIERTO_MAX_MS,
    );
    archivosAbiertos.set(t, () => {
      clearTimeout(tope);
      soltarOcupacion();
    });
  };
  doc.addEventListener("input", alEscribir, true);
  doc.addEventListener("click", alClic, true);
  doc.addEventListener("change", cerrarArchivo, true);
  doc.addEventListener("cancel", cerrarArchivo, true);
  return () => {
    doc.removeEventListener("input", alEscribir, true);
    doc.removeEventListener("click", alClic, true);
    doc.removeEventListener("change", cerrarArchivo, true);
    doc.removeEventListener("cancel", cerrarArchivo, true);
    for (const soltar of archivosAbiertos.values()) soltar();
    archivosAbiertos.clear();
  };
}
