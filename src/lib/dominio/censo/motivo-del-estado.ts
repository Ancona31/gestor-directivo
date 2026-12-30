/**
 * El motivo del estado, en orden: quién y por qué (Ángel, 26 dic, pedido 99;
 * docs/especificacion/origen/estado-en-la-tarjeta.md).
 *
 * En la base es una sola frase («Por petición del médico de base: para impregnación…»). Aquí se
 * separa por los inicios que la app escribe; un texto que no se reconoce va entero, sin adivinar:
 * lo que alguien escribió nunca se parte ni se pierde. Puro, sin red.
 */
import { ETIQUETA_ESTADO } from "./etiquetas";
import type { LoVistoDeMotivo } from "./lo-visto";
import { congelar, vistoTrasChoque, type Choque } from "@/lib/dominio/guardado";
import { motivoManejoConjunto, type ManejoConjunto } from "./conjunto";

/** Los inicios que escribe la app antes de los dos puntos. */
const INICIOS =
  /^(Por petición del médico de base|Manejo conjunto con [^:\n]+|A cargo de [^:\n]+|Complicación posquirúrgica|Cirugía cancelada):\s+([\s\S]+)$/;

export interface MotivoDelEstado {
  /** «Por petición del médico de base»; null si el texto no trae un inicio conocido. */
  quien: string | null;
  /** El porqué, completo. */
  motivo: string | null;
}

// «no apto (VPO)» lo escribe la app (reglas.ts); lo que escribió una persona se respeta tal cual.
const tal = (t: string) => (/^no apto \(/.test(t) ? `N${t.slice(1)}` : t);

export function partesDelMotivo(frase: string | null | undefined): MotivoDelEstado {
  const t = frase?.trim();
  if (!t) return { quien: null, motivo: null };
  // El chip ya dice «Prealta»: junto a él solo falta cuánto.
  if (t === "Prealta (24 h)") return { quien: null, motivo: "24 h" };
  const m = INICIOS.exec(t);
  return m ? { quien: m[1], motivo: m[2] } : { quien: null, motivo: tal(t) };
}

/** El motivo que se corrige en «Actualizar hoy» (1431). */
export interface MotivoPorCorregir {
  /** Se conserva: quién lo pidió o con qué servicio; null si no lo dice. */
  quien: string | null;
  /** Lo que se corrige, tal como está escrito. */
  texto: string;
  /** Lo que la base debe tener para aceptar el cambio; si no, otra persona ya lo cambió. */
  visto: string;
  /** Cuántas letras caben (300 en la base, con los inicios). */
  tope: number;
}

/** Lo que manda la app al corregirlo: el texto nuevo («» si se borró) y el que se veía (null: no había). */
export interface MotivoCorregido {
  texto: string;
  visto: string | null;
}

/** Lo que llega del navegador, si tiene la forma; el largo y lo demás los decide la base. */
export function motivoCorregido(v: unknown): MotivoCorregido | undefined {
  const m = v as Partial<MotivoCorregido> | null | undefined;
  return typeof m?.texto === "string" && (typeof m.visto === "string" || m.visto === null)
    ? { texto: m.texto.trim(), visto: m.visto }
    : undefined;
}

/**
 * Manejo conjunto: el motivo de la marca, que es el que se lee. Si no, el del estado como está en
 * la base. Null si no hay un motivo escrito que corregir.
 */
export function motivoPorCorregir(p: {
  manejo_conjunto?: Pick<ManejoConjunto, "servicio" | "motivo"> | null;
  motivoGuardado?: string | null;
}): MotivoPorCorregir | null {
  const c = p.manejo_conjunto;
  if (c)
    return motivoManejoConjunto(c)
      ? {
          quien: `Manejo conjunto con ${c.servicio}`,
          texto: c.motivo!,
          visto: `${c.servicio}: ${c.motivo}`,
          tope: 300,
        }
      : null;
  const visto = p.motivoGuardado;
  if (!visto?.trim()) return null;
  const m = INICIOS.exec(visto);
  const texto = m ? m[2] : visto;
  return { quien: m?.[1] ?? null, texto, visto, tope: 300 - (visto.length - texto.length) };
}

/** Lo que la persona lleva escrito en el renglón, con lo que vio al empezar. */
export interface MotivoEscrito {
  texto: string;
  visto: LoVistoDeMotivo;
  /** El renglón como estaba al empezar: sigue a la vista aunque el motivo se quite mientras tanto. */
  renglon: MotivoPorCorregir;
  /** Un aviso ya le enseñó el motivo de ahora: lo escrito se manda siempre. */
  avisado?: boolean;
}

export const escribirMotivo = (
  antes: MotivoEscrito | null,
  texto: string,
  renglon: MotivoPorCorregir,
): MotivoEscrito =>
  antes ? { ...antes, texto } : { texto, visto: congelar({ motivo: renglon.visto }), renglon };

/** Lo que se manda; null si el renglón quedó como estaba y así sigue. */
export function motivoQueSeManda(
  m: MotivoEscrito | null,
  ahora: MotivoPorCorregir | null | undefined,
): MotivoCorregido | null {
  if (!m) return null;
  const t = m.texto.trim();
  const igual = t === m.renglon.texto.trim() && t === (ahora ?? m.renglon).texto.trim();
  return igual && !m.avisado ? null : { texto: m.texto, visto: m.visto.motivo };
}

/**
 * Tras no guardarse. Lo visto cambia solo si el aviso enseñó el motivo de ahora, y pasa a ser ese. Con cualquier otra
 * falla (sin red, la sesión) sigue siendo lo que vio: si otra persona ya lo cambió, la base avisa.
 */
export function motivoTrasAviso(
  m: MotivoEscrito | null,
  choque: Choque | null | undefined,
): MotivoEscrito | null {
  if (!m || choque?.tipo !== "cambio" || !choque.datos.some((d) => d.dato === "motivo")) return m;
  return { ...m, visto: vistoTrasChoque(m.visto, choque), avisado: true };
}

/** El aviso de que cambió su estado ya se vio, con su motivo: pasa a ser lo visto. En manejo conjunto no lo dice, y no cambia. */
export const motivoYaVisto = (
  m: MotivoEscrito | null,
  ahora: MotivoPorCorregir | null | undefined,
  enElAviso: string | null,
): MotivoEscrito | null =>
  !m || (ahora?.visto ?? null) !== enElAviso || m.visto.motivo === enElAviso
    ? m
    : { ...m, visto: congelar({ motivo: enElAviso }), avisado: true };

/**
 * La frase de quien espera la actualización de hoy: en manejo conjunto, con quién y por qué (manda
 * sobre el estado, como en `siguientePaso`); si no, el motivo de «En evolución».
 */
export function motivoPorActualizar(p: {
  manejo_conjunto?: Pick<ManejoConjunto, "servicio" | "motivo"> | null;
  estado_motivo?: string | null;
}): string | null {
  if (!p.manejo_conjunto) return p.estado_motivo?.trim() || null;
  const motivo = motivoManejoConjunto(p.manejo_conjunto);
  return `Manejo conjunto con ${p.manejo_conjunto.servicio}${motivo ? `: ${motivo}` : ""}`;
}

/**
 * Lo mismo desde el renglón de «Sin actualizar hoy» (Resumen de piso), que llega de la base como
 * «En evolución: motivo»: el chip ya dice el estado, así que se quita de la frase.
 */
export function motivoDelRenglon(texto: string | null | undefined): {
  enEvolucion: boolean;
  frase: string | null;
} {
  const t = texto?.trim() ?? "";
  const estado = ETIQUETA_ESTADO.en_evolucion;
  if (t === estado) return { enEvolucion: true, frase: null };
  if (t.startsWith(`${estado}: `)) return { enEvolucion: true, frase: t.slice(estado.length + 2) };
  return { enEvolucion: false, frase: t || null };
}
