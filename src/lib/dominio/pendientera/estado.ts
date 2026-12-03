/**
 * Lectura de `app.modo_estado()` (0491) a los tipos del modo, sin confiar en la forma: lo que no
 * cuadra se descarta (nunca rompe la pantalla).
 */
import type {
  AjustesModo,
  AplazamientoModo,
  Dispositivo,
  EstadoModo,
  MotivoNoSePudoModo,
  Persona,
  PresenciaModo,
  TomaModo,
} from "./tipos";

/** Valores de fábrica (iguales a `app.modo_ajustes()`): si la base no los manda. */
export const AJUSTES_FABRICA: AjustesModo = {
  liberarMin: 45,
  siguesMin: 35,
  masTardeMin: 60,
  atoradoVeces: 3,
  tandaMax: 6,
};

export const ESTADO_VACIO: EstadoModo = {
  generadoEn: new Date(0).toISOString(),
  yo: null,
  soyResidente: false,
  tomas: [],
  aplazamientos: [],
  presencias: [],
  hechosHoy: 0,
  ajustes: AJUSTES_FABRICA,
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (x && typeof x === "object" ? (x as Obj) : null);
const str = (x: unknown): string | null => (typeof x === "string" ? x : null);
const num = (x: unknown, d: number): number =>
  typeof x === "number" && Number.isFinite(x) ? x : d;
const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

function persona(x: unknown): Persona | null {
  const o = obj(x);
  const id = str(o?.id);
  if (!o || !id) return null;
  return { id, nombre: str(o.nombre) ?? "Sin nombre", grado: str(o.grado) };
}

const MOTIVOS: readonly MotivoNoSePudoModo[] = [
  "paciente_en_estudio",
  "sin_acceso_venoso",
  "sin_material",
  "espera_resultado",
  "paciente_no_acepta",
  "falta_otro_servicio",
  "otro",
];

export function leerEstadoModo(crudo: unknown): EstadoModo {
  const o = obj(crudo);
  if (!o) return ESTADO_VACIO;
  const a = obj(o.ajustes);
  const tomas: TomaModo[] = [];
  for (const x of lista(o.tomas)) {
    const t = obj(x);
    const p = persona(t?.persona);
    const pendienteId = str(t?.pendiente_id);
    const estanciaId = str(t?.estancia_id);
    const tanda = str(t?.tanda);
    const tomadaEn = str(t?.tomada_en);
    if (!t || !p || !pendienteId || !estanciaId || !tanda || !tomadaEn) continue;
    tomas.push({
      pendienteId,
      estanciaId,
      tanda,
      persona: p,
      tomadaEn,
      ultimoAvanceEn: str(t.ultimo_avance_en) ?? tomadaEn,
      soltadaEn: str(t.soltada_en),
      soltadaMotivo: str(t.soltada_motivo),
      vigente: t.vigente === true,
    });
  }
  const aplazamientos: AplazamientoModo[] = [];
  for (const x of lista(o.aplazamientos)) {
    const t = obj(x);
    const p = persona(t?.persona);
    const pendienteId = str(t?.pendiente_id);
    const estanciaId = str(t?.estancia_id);
    const en = str(t?.en);
    const clase = t?.clase === "mas_tarde" || t?.clase === "no_se_pudo" ? t.clase : null;
    if (!t || !p || !pendienteId || !estanciaId || !en || !clase) continue;
    const motivo = MOTIVOS.find((m) => m === t.motivo) ?? null;
    aplazamientos.push({
      pendienteId,
      estanciaId,
      clase,
      motivo,
      nota: str(t.nota),
      en,
      persona: p,
    });
  }
  const presencias: PresenciaModo[] = [];
  for (const x of lista(o.presencias)) {
    const t = obj(x);
    const p = persona(t?.persona);
    const dispositivo: Dispositivo | null =
      t?.dispositivo === "telefono" || t?.dispositivo === "computadora" ? t.dispositivo : null;
    const activaDesde = str(t?.activa_desde);
    const vistoEn = str(t?.visto_en);
    if (!p || !dispositivo || !activaDesde || !vistoEn) continue;
    presencias.push({ persona: p, dispositivo, activaDesde, vistoEn });
  }
  return {
    generadoEn: str(o.generado_en) ?? ESTADO_VACIO.generadoEn,
    yo: str(o.yo),
    soyResidente: o.soy_residente === true,
    tomas,
    aplazamientos,
    presencias,
    hechosHoy: num(o.hechos_hoy, 0),
    ajustes: {
      liberarMin: num(a?.liberar_min, AJUSTES_FABRICA.liberarMin),
      siguesMin: num(a?.sigues_min, AJUSTES_FABRICA.siguesMin),
      masTardeMin: num(a?.mas_tarde_min, AJUSTES_FABRICA.masTardeMin),
      atoradoVeces: num(a?.atorado_veces, AJUSTES_FABRICA.atoradoVeces),
      tandaMax: num(a?.tanda_max, AJUSTES_FABRICA.tandaMax),
    },
  };
}
