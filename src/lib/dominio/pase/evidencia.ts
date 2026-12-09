/**
 * «Evidencia reciente» de la tarjeta del pase (n2; Ángel, 8 dic; maqueta aprobada
 * docs/especificacion/origen/maquetas/tarjeta-del-pase.html; origen en
 * docs/especificacion/origen/tarjeta-del-pase.md).
 *
 * Ángel: «en el pase de visita deberían de ser visibles las fotos más recientes del paciente, como
 * la radiografía de la lesión o las fotos de las curaciones que son cíclicas… para que en el pase se
 * vea la evolución».
 *
 * Qué entra y en qué orden (entrevista del 8 dic):
 *  1. La radiografía de la lesión más reciente, siempre (aunque sea de hace días).
 *  2. Solo la Rx de control más reciente.
 *  3. Una miniatura por serie ACTIVA, con su última foto; marca «falta la de hoy» si la vuelta en
 *     curso pide foto y aún no la tiene (la misma regla de la ficha, `resumenDeSerie`).
 *  4. Lo que se subió (estudios y fotos) desde el último pase de CUALQUIERA del servicio
 *     (`app.ultimo_pase_de`, la misma definición de «Desde el último pase» de t1), lo más reciente
 *     primero. Lo que ya representa 1–3 no se repite aquí.
 * Todo lo subido desde el último pase lleva el punto de «nuevo», esté en el grupo que esté.
 * Puro: sin pantalla; los instantes llegan como ISO y el día de guardia y la zona, de la base.
 */
import { ETIQUETA_PENDIENTE, ETIQUETA_MODALIDAD, type Adjunto } from "@/lib/dominio/censo";
import {
  diaDeFoto,
  diaRelativo,
  horaEnZona,
  resumenDeSerie,
  type CuadroFoto,
  type EvolucionDeFotos,
  type RelojDelServicio,
  type SerieConFotos,
} from "@/lib/dominio/evolucion-fotos";
import type { FrecuenciaSerie } from "@/lib/dominio/pendientes-recurrentes";

/** `app.ultimo_pase_de(estancia, ahora)` (0630). */
export interface UltimoPase {
  desde: string;
  de_pase: boolean;
  dia: string | null;
  por: string | null;
}

/** Lo que lee la tarjeta visible: metadatos, ninguna imagen. */
export interface DatosEvidencia {
  adjuntos: Adjunto[];
  evolucion: EvolucionDeFotos | null;
  ultimoPase: UltimoPase | null;
}

export type GrupoEvidencia = "rx" | "serie" | "nuevo";

export const TITULO_GRUPO: Record<GrupoEvidencia, string> = {
  rx: "Radiografías",
  serie: "Series activas",
  nuevo: "Desde el último pase",
};

export interface ElementoEvidencia {
  /** Única en la tira (el id del adjunto). */
  clave: string;
  grupo: GrupoEvidencia;
  adjunto: Adjunto;
  /** Qué es, corto: «Rx lesión», «Curación», «ECG». */
  que: string;
  /** De cuándo: «3 dic», «ayer», «hoy 07:30». */
  cuando: string;
  /** Lo largo, para el visor y los lectores: «Radiografía de la lesión · 3 dic». */
  titulo: string;
  /** Subido desde el último pase. */
  nuevo: boolean;
  /** La serie a la que le falta la foto de la vuelta en curso. */
  falta: { corto: string; largo: string } | null;
  /** La serie (para «Ver evolución»). */
  serie: SerieConFotos | null;
}

/** Cuántas miniaturas caben a la vista; el resto va en «+N». */
export const TOPE_MINIATURAS = 4;

const cuandoDe = (a: Adjunto) => a.subido_en ?? a.creado_en;
const masReciente = (a: Adjunto, b: Adjunto) => cuandoDe(b).localeCompare(cuandoDe(a));

/** Marca corta (bajo la miniatura del teléfono) y larga (iPad, lectores). */
const FALTA: Record<FrecuenciaSerie, { corto: string; largo: string }> = {
  cada_turno: { corto: "falta turno", largo: "Falta la de este turno" },
  cada_12h: { corto: "falta 12 h", largo: "Falta la de estas 12 h" },
  diario: { corto: "falta hoy", largo: "Falta la de hoy" },
  cada_2_dias: { corto: "falta", largo: "Falta la de esta vuelta" },
  cada_3_dias: { corto: "falta", largo: "Falta la de esta vuelta" },
  semanal: { corto: "falta", largo: "Falta la de esta semana" },
};

/** Lo corto de cada pendiente con foto (lo demás usa su nombre). */
const CORTO_PENDIENTE: Partial<Record<string, string>> = {
  rx_lesion: "Rx lesión",
  rx_control: "Rx control",
  rx_torax: "Tele tórax",
  ecg: "ECG",
  vpo: "VPO",
  vpa: "VPA",
};
const LARGO_PENDIENTE: Partial<Record<string, string>> = {
  rx_lesion: "Radiografía de la lesión",
  rx_control: "Rx de control",
};

function nombresDe(a: Adjunto): { que: string; largo: string } {
  const t = a.pendiente_tipo ?? null;
  if (t) {
    const largo = LARGO_PENDIENTE[t] ?? ETIQUETA_PENDIENTE[t] ?? "Foto";
    return { que: CORTO_PENDIENTE[t] ?? largo, largo };
  }
  if (a.bateria_id) return { que: "Laboratorio", largo: "Hoja de laboratorio" };
  if (a.tipo === "documento") {
    const titulo = a.titulo?.trim() || "Documento";
    return { que: titulo, largo: titulo };
  }
  const m = ETIQUETA_MODALIDAD[a.modalidad ?? "otro"];
  const corto = a.modalidad === "rx" ? "Rx" : m;
  const desc = a.descripcion?.trim();
  return { que: desc ? `${corto} ${desc}` : m, largo: desc ? `${m} · ${desc}` : m };
}

/** «hoy», «ayer», «3 dic»; con la hora si `conHora`. */
function cuandoTexto(a: Adjunto, reloj: RelojDelServicio, conHora: boolean): string {
  const t = cuandoDe(a);
  const dia = diaRelativo(diaDeFoto(t, reloj.zona), reloj.hoy);
  return conHora ? `${dia} ${horaEnZona(t, reloj.zona)}` : dia;
}

/** Subido después del inicio del último pase (sin último pase conocido, nada es «nuevo»). */
export function esNuevo(a: Adjunto, ultimoPase: UltimoPase | null | undefined): boolean {
  if (!ultimoPase?.desde) return false;
  return Date.parse(cuandoDe(a)) > Date.parse(ultimoPase.desde);
}

/** Toda la evidencia de la tarjeta, ya en orden (las primeras `TOPE_MINIATURAS` van a la vista). */
export function evidenciaDelPase(
  d: DatosEvidencia,
  relojDeRespaldo: RelojDelServicio,
): ElementoEvidencia[] {
  const reloj: RelojDelServicio = d.evolucion
    ? { hoy: d.evolucion.hoy, zona: d.evolucion.zona }
    : relojDeRespaldo;
  const vivos = d.adjuntos.filter((a) => !a.anulado_en).sort(masReciente);
  const usados = new Set<string>();
  const salida: ElementoEvidencia[] = [];
  const agregar = (
    a: Adjunto,
    grupo: GrupoEvidencia,
    extra: Partial<Pick<ElementoEvidencia, "que" | "falta" | "serie">> = {},
  ) => {
    const n = nombresDe(a);
    const cuando = cuandoTexto(a, reloj, grupo === "nuevo");
    const que = extra.que ?? n.que;
    salida.push({
      clave: a.id,
      grupo,
      adjunto: a,
      que,
      cuando,
      titulo: `${extra.serie ? extra.serie.nombre : n.largo} · ${cuando}`,
      nuevo: esNuevo(a, d.ultimoPase),
      falta: extra.falta ?? null,
      serie: extra.serie ?? null,
    });
  };

  // 1 y 2. La Rx de la lesión y la de control: solo la más reciente de cada una. Las anteriores
  // no se repiten como «nuevas» (las representa la más reciente).
  for (const tipo of ["rx_lesion", "rx_control"] as const) {
    const de = vivos.filter((a) => a.pendiente_tipo === tipo);
    for (const a of de) usados.add(a.id);
    if (de[0]) agregar(de[0], "rx");
  }

  // 3. Una por serie activa, con su última foto.
  for (const s of d.evolucion?.series ?? []) {
    const r = resumenDeSerie(s, reloj);
    const fotos = r.fotos.filter((a) => !a.anulado_en);
    // Una serie que ya terminó no tiene miniatura propia: su foto nueva sale en el grupo 4.
    if (s.estado !== "activa" || !fotos.length) continue;
    for (const a of fotos) usados.add(a.id);
    const ultima = [...fotos].sort(masReciente)[0];
    if (salida.some((x) => x.clave === ultima.id)) continue;
    agregar(ultima, "serie", {
      que: s.nombre,
      serie: s,
      falta: r.faltaHoy ? FALTA[s.frecuencia] : null,
    });
  }

  // 4. Lo subido desde el último pase, lo más reciente primero.
  for (const a of vivos) {
    if (usados.has(a.id) || !esNuevo(a, d.ultimoPase)) continue;
    agregar(a, "nuevo");
  }
  return salida;
}

/** Los cuadros del visor único, en el orden de la tira (se desliza entre todos). */
export function cuadrosDeEvidencia(
  elementos: readonly ElementoEvidencia[],
  zona: string | null | undefined,
): CuadroFoto[] {
  return elementos.map((e) => {
    const t = cuandoDe(e.adjunto);
    const hora = horaEnZona(t, zona);
    return {
      clase: "foto",
      clave: e.clave,
      adjunto: e.adjunto,
      arriba: e.que,
      abajo: e.cuando,
      titulo: e.titulo,
      opcion: e.titulo,
      quien: [hora, e.adjunto.creado_por?.nombre ?? null].filter(Boolean).join(" · "),
      nota: e.adjunto.tipo === "estudio" ? (e.adjunto.descripcion?.trim() ?? null) || null : null,
      relativo: e.cuando,
    };
  });
}

/** Las de la vista y cuántas van en «+N». */
export function tiraDeEvidencia(elementos: readonly ElementoEvidencia[]): {
  visibles: ElementoEvidencia[];
  resto: number;
} {
  return {
    visibles: elementos.slice(0, TOPE_MINIATURAS),
    resto: Math.max(0, elementos.length - TOPE_MINIATURAS),
  };
}
