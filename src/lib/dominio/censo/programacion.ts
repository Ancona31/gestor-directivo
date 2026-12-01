/**
 * Programación en el tablero del jefe (respuesta de Ángel del 30 nov y agregado del dueño): lo que
 * devuelve app.programacion_servicio() (0156, solo el jefe) y cómo se arman las dos secciones de
 * la tarjeta "Programación":
 *
 *   · Listos para programar: "Programar cirugía" en LISTO (no condicionado), desde cuándo.
 *   · Programación condicionada: lo que le falta (resumido), quién lo pidió, desde cuándo está
 *     condicionado y su nacimiento original. Del más antiguo al más nuevo.
 *
 * El "Programar" condicionado NO alerta por sí mismo (pendientes antiguos): lo detenido son sus
 * faltantes, que alertan por su propia antigüedad (`pasaDelUmbral`); si alguno pasa del umbral,
 * el renglón lo señala.
 *
 * Punto de enganche del bloque de Quirófano: `rutaProgramar` es adonde lleva un renglón listo.
 * Hoy abre la ficha en ese pendiente; cuando exista el bloque, abrirá la solicitud de quirófano
 * (material, sala) con el mismo pendiente.
 */
import { pasaDelUmbral, UMBRAL_ANTIGUEDAD_FABRICA } from "./antiguedad";
import { rutaFichaPendiente } from "./antiguos";
import { formatoDiagnostico } from "./diagnostico";
import type { FaltanteProgramar, QuienPidio } from "./fila";
import type { LadoDiagnostico, TipoPendiente } from "./tipos";

export interface FaltanteProgramacion {
  id: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  faltante: FaltanteProgramar | string | null;
  nacio_en: string;
  pidio?: QuienPidio | string | null;
  pidio_otro?: string | null;
}

export interface ProgramarCrudo {
  pendiente_id: string;
  estancia_id: string;
  cama: string | null;
  cama_ajena: boolean;
  nombre: string;
  diagnostico: {
    cie10: string | null;
    texto: string | null;
    lado: LadoDiagnostico | null;
    descripcion: string | null;
  };
  /** Nacimiento original del "Programar" (se conserva al condicionarse). */
  nacio_en: string;
  /** Calculada al leer (app.programar_condicion_viva). */
  condicion: "listo" | "condicionado";
  motivos: string[];
  confirmado_en: string | null;
  listo_desde: string | null;
  condicionado_desde: string | null;
  pidio: QuienPidio | string | null;
  pidio_otro: string | null;
  faltantes: FaltanteProgramacion[];
}

export interface ProgramacionCruda {
  generado_en: string;
  umbral_horas: number | null;
  programar: ProgramarCrudo[];
}

export interface RenglonProgramacion {
  pendienteId: string;
  estanciaId: string;
  cama: string | null;
  camaAjena: boolean;
  nombre: string;
  /** `CÓDIGO - Complemento`. */
  diagnostico: string;
  nacioEn: string;
  /** Listo desde / condicionado desde. */
  desde: string;
  /** Solo en condicionados: lo que falta, resumido ("Valoración por otro servicio · Labs vencidos"). */
  falta: string | null;
  /** Quién lo pidió, si se anotó ("Anestesiología"). */
  pidio: string | null;
  /** Algún faltante pasa del umbral de pendientes antiguos. */
  faltanteEnAlerta: boolean;
  /** Ya contestó "Sí, completo y apto" (en listos). */
  confirmado: boolean;
  /** Adónde lleva el renglón (enganche del bloque de Quirófano). */
  ruta: string;
}

export interface Programacion {
  generadoEn: string;
  umbralHoras: number;
  listos: RenglonProgramacion[];
  condicionados: RenglonProgramacion[];
}

const FALTANTE: Record<string, string> = {
  mas_laboratorios: "Más laboratorios",
  valoracion_otro_servicio: "Valoración por otro servicio",
  control_metabolico: "Control metabólico o de presión",
  suspender_anticoagulante: "Suspender anticoagulante",
  material: "Material no disponible",
  tiempo_quirurgico: "Sin tiempo quirúrgico",
  piel_infeccion: "Condición de piel o infección",
};
const QUIEN: Record<string, string> = {
  anestesiologia: "Anestesiología",
  medicina_interna: "Medicina interna",
  cirujano: "El cirujano",
};

/** Texto de un faltante: su etiqueta, o lo escrito en "Otro" (sin el prefijo del pendiente). */
export function textoFaltante(f: Pick<FaltanteProgramacion, "faltante" | "descripcion">): string {
  if (f.faltante && FALTANTE[f.faltante]) return FALTANTE[f.faltante];
  const d = f.descripcion?.replace(/^Para programar: /, "").replace(/ \(pidió [^)]*\)$/, "");
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : "Lo que se pidió";
}

/** "Anestesiología" · el texto de "Otro" · null. */
export function textoQuienPidio(
  pidio: string | null | undefined,
  otro?: string | null,
): string | null {
  if (!pidio) return null;
  if (pidio === "otro") return otro?.trim() || "Otro servicio";
  return QUIEN[pidio] ?? pidio;
}

/** Ruta del renglón. Hoy: la ficha en ese pendiente. Con Quirófano: su solicitud. */
export function rutaProgramar(r: Pick<ProgramarCrudo, "estancia_id" | "pendiente_id">): string {
  return rutaFichaPendiente(r);
}

const t = (x: string) => Date.parse(x);

export function armarProgramacion(
  crudo: ProgramacionCruda,
  ahora: string | Date = crudo.generado_en,
): Programacion {
  const umbralHoras =
    typeof crudo.umbral_horas === "number" && crudo.umbral_horas > 0
      ? crudo.umbral_horas
      : UMBRAL_ANTIGUEDAD_FABRICA;
  const renglon = (p: ProgramarCrudo): RenglonProgramacion => {
    const condicionado = p.condicion === "condicionado";
    // Lo que falta: los faltantes pedidos y los motivos automáticos (labs vencidos, etc.).
    const partes = [
      ...p.faltantes.map(textoFaltante),
      // "Más laboratorios" ya dice lo mismo que su pendiente "Actualizar laboratorios".
      ...(p.motivos ?? []).filter(
        (m) =>
          !(
            m === "Faltan laboratorios actualizados" &&
            p.faltantes.some((f) => f.faltante === "mas_laboratorios")
          ),
      ),
    ];
    const pidioFaltante = p.faltantes.find((f) => f.pidio);
    return {
      pendienteId: p.pendiente_id,
      estanciaId: p.estancia_id,
      cama: p.cama,
      camaAjena: Boolean(p.cama_ajena),
      nombre: p.nombre,
      diagnostico: formatoDiagnostico(p.diagnostico),
      nacioEn: p.nacio_en,
      desde:
        (condicionado ? p.condicionado_desde : p.listo_desde) ?? p.nacio_en ?? crudo.generado_en,
      falta: condicionado ? [...new Set(partes)].join(" · ") || "Lo que se pidió" : null,
      pidio: condicionado
        ? textoQuienPidio(
            p.pidio ?? pidioFaltante?.pidio ?? null,
            p.pidio_otro ?? pidioFaltante?.pidio_otro,
          )
        : null,
      faltanteEnAlerta:
        condicionado && p.faltantes.some((f) => pasaDelUmbral(f.nacio_en, umbralHoras, ahora)),
      confirmado: !condicionado && Boolean(p.confirmado_en),
      ruta: rutaProgramar(p),
    };
  };
  const orden = (a: RenglonProgramacion, b: RenglonProgramacion) =>
    t(a.desde) - t(b.desde) ||
    t(a.nacioEn) - t(b.nacioEn) ||
    a.pendienteId.localeCompare(b.pendienteId);
  const todos = (crudo.programar ?? []).map((p) => ({ p, r: renglon(p) }));
  return {
    generadoEn: crudo.generado_en,
    umbralHoras,
    listos: todos
      .filter((x) => x.p.condicion === "listo")
      .map((x) => x.r)
      .sort(orden),
    condicionados: todos
      .filter((x) => x.p.condicion === "condicionado")
      .map((x) => x.r)
      .sort(orden),
  };
}
