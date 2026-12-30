/**
 * Alta demorada GUARDADA (p20, opción B del dueño: «con quién y cuándo»). Quien ya podía irse y
 * alguien anotó por qué sigue en piso (sin ambulancia, familiar no llega, papeleo…) está EN ESPERA:
 * no se propone «Egresar» como tarea (`siguientePaso` → `esperar_salida`); donde se ve, se muestra
 * la causa, quién la marcó y cuándo, y un solo «Ya se fue» que lleva al egreso con la ambulancia
 * ya contestada. La alta demorada AUTOMÁTICA (listo para alta > 24 h, sin causa) no cambia.
 *
 * El rastro lo guarda la base (1126, `app.demoras_de_alta`); aquí solo se lee y se dice. Puro.
 */
import { diaYHora } from "./egresos-hoy";

/** La causa de ambulancia, con un solo texto (1126). */
export const CAUSA_SIN_AMBULANCIA = "Sin ambulancia";
/** Los textos que la base ya tiene para la misma causa (egreso y embudo antes de 1126). */
const SIN_AMBULANCIA = new Set(["sin ambulancia", "sin ambulancia para traslado"]);

/** ¿La causa es la falta de ambulancia? (igual que `app.es_sin_ambulancia`). */
export function esSinAmbulancia(motivo: string | null | undefined): boolean {
  return SIN_AMBULANCIA.has((motivo ?? "").trim().toLowerCase());
}

/** La causa como se lee: los dos textos de ambulancia son uno solo. */
export function causaDeDemora(motivo: string | null | undefined): string | null {
  const t = motivo?.trim();
  if (!t) return null;
  return esSinAmbulancia(t) ? CAUSA_SIN_AMBULANCIA : t;
}

export interface PersonaDeDemora {
  id: string;
  nombre: string;
  grado: string | null;
}

export interface DemoraDeAlta {
  estanciaId: string;
  motivo: string | null;
  /** Cuándo se marcó (o cambió su causa); lo de antes de 1126, desde que entró a alta demorada. */
  marcadaEn: string | null;
  /** Quién la marcó; null si es de antes de 1126 o no se supo. */
  por: PersonaDeDemora | null;
  /** «Ya se pidió» la ambulancia: cuándo y quién. */
  ambulanciaPedidaEn: string | null;
  ambulanciaPedidaPor: PersonaDeDemora | null;
  /** Zona horaria de la unidad (la hora se dice en ella). */
  zona: string | null;
}

const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x : null);

function personaDe(x: unknown): PersonaDeDemora | null {
  const p = x as { id?: unknown; nombre?: unknown; grado?: unknown } | null | undefined;
  const id = texto(p?.id);
  const nombre = texto(p?.nombre);
  return id && nombre ? { id, nombre, grado: texto(p?.grado) } : null;
}

/** Las demoras como las devuelve la base, por estancia. Lo que no se entiende, se omite. */
export function demorasDesdeBase(x: unknown): Map<string, DemoraDeAlta> {
  const m = new Map<string, DemoraDeAlta>();
  if (!Array.isArray(x)) return m;
  for (const r of x as Record<string, unknown>[]) {
    const estanciaId = texto(r?.estancia_id);
    if (!estanciaId) continue;
    m.set(estanciaId, {
      estanciaId,
      motivo: texto(r.motivo),
      marcadaEn: texto(r.marcada_en),
      por: personaDe(r.por),
      ambulanciaPedidaEn: texto(r.ambulancia_pedida_en),
      ambulanciaPedidaPor: personaDe(r.ambulancia_pedida_por),
      zona: texto(r.zona),
    });
  }
  return m;
}

/** «R2 Daniela Chan Pech» (el grado, si lo hay). */
export function quienConGrado(p: PersonaDeDemora): string {
  return p.grado ? `${p.grado} ${p.nombre}` : p.nombre;
}

/** «a las 10:40» (hoy), «ayer 10:40», «28/11 10:40», en la zona de la unidad. */
export function cuandoDeDemora(iso: string, ahora: Date, zona?: string | null): string {
  const t = diaYHora(iso, ahora, zona);
  return t.startsWith("hoy ") ? `a las ${t.slice(4)}` : t;
}

/** «la marcó R2 Fulano a las 10:40»; sin quién, «marcada ayer 10:40»; null sin hora. */
export function quienYCuandoDemora(
  d: Pick<DemoraDeAlta, "por" | "marcadaEn" | "zona">,
  ahora: Date,
): string | null {
  if (!d.marcadaEn) return d.por ? `la marcó ${quienConGrado(d.por)}` : null;
  const cuando = cuandoDeDemora(d.marcadaEn, ahora, d.zona);
  return d.por ? `la marcó ${quienConGrado(d.por)} ${cuando}` : `marcada ${cuando}`;
}

/** «Ambulancia pedida por R1 Fulano a las 10:50»; null si no se ha dicho que se pidió. */
export function ambulanciaPedida(
  d: Pick<DemoraDeAlta, "ambulanciaPedidaEn" | "ambulanciaPedidaPor" | "zona">,
  ahora: Date,
): string | null {
  if (!d.ambulanciaPedidaEn) return null;
  const cuando = cuandoDeDemora(d.ambulanciaPedidaEn, ahora, d.zona);
  return d.ambulanciaPedidaPor
    ? `Ambulancia pedida por ${quienConGrado(d.ambulanciaPedidaPor)} ${cuando}`
    : `Ambulancia pedida ${cuando}`;
}

const minuscula = (t: string) =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;

/** «En espera: sin ambulancia» (el título del paso de espera). */
export function textoEnEspera(motivo: string | null | undefined): string {
  const causa = causaDeDemora(motivo);
  return causa ? `En espera: ${minuscula(causa)}` : "En espera";
}

/** «Sin ambulancia · la marcó R2 Fulano a las 10:40» (renglones de listas y la ficha). */
export function lineaDeDemora(
  motivo: string | null | undefined,
  d: Pick<DemoraDeAlta, "por" | "marcadaEn" | "zona"> | null | undefined,
  ahora: Date,
): string {
  return [causaDeDemora(motivo) ?? "Sin causa", d ? quienYCuandoDemora(d, ahora) : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * «Ya se fue»: el egreso con la ambulancia ya contestada (`se_fue=1`; no vuelve a preguntar
 * «¿Ya está la ambulancia?»). El resto del embudo, incluida la hora, es el de siempre.
 */
export const rutaYaSeFue = (estanciaId: string) => `/censo/${estanciaId}/egreso?se_fue=1`;

/** Los parámetros de un enlace al egreso de este paciente, para abrirlo sobre su ficha; null si lleva a otra parte. */
export function consultaDelEgreso(href: string, estanciaId: string): string | null {
  const [ruta, consulta] = href.split("?");
  if (ruta !== `/censo/${estanciaId}/egreso`) return null;
  const q = new URLSearchParams(consulta);
  q.set("estancia", estanciaId);
  return q.toString();
}

/** ¿Es una alta demorada guardada (con causa anotada)? La automática no lo es. */
export const esDemoraGuardada = (f: { estado: string; egreso_en?: string | null }) =>
  f.estado === "alta_demorada" && !f.egreso_en;
