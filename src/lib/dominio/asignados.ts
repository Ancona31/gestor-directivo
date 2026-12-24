/**
 * Aviso de asignados (0595; Ángel, 5 dic: «debe de salir una alerta que diga: el jefe te asignó
 * un pendiente. Tienes tantos pendientes asignados a ti del jefe»;
 * docs/especificacion/origen/aviso-de-asignados.md).
 *
 * Todo sale de UNA lectura, `app.mis_asignados()`: los pendientes abiertos asignados a quien mira
 * (por el jefe o por un médico de base), de pacientes en el censo. Con ella se arman la franja
 * («El jefe te asignó 2 pendientes»), la marca del renglón y de la tarjeta («Para ti · del jefe»)
 * y el aviso de lo nuevo. No hay «leído»: lo que se resuelve, se cancela o se reasigna sale de la
 * lectura y el conteo baja solo. Sí hay «visto» (0602, Ángel 6 dic): la primera vez que el aviso o
 * la franja se le muestran al residente queda la hora, y quien asignó lee discreto «visto 14:32».
 *
 * Puro.
 */
import {
  abreviaturaEspera,
  hiloDesdeBase,
  nombreCorto,
  solicitudDesdeBase,
  textoSinQuien,
} from "./censo";
import { partesNombre } from "./censo/medicos";
import type { EsperaCama, NodoHilo, SolicitudPendiente, TipoPendiente } from "./censo";

export interface AsignadoAMi {
  pendienteId: string;
  estanciaId: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  datos: unknown;
  paciente: string;
  cama: string | null;
  /** Sin cama: dónde espera (URG, REC u otro). */
  espera: Pick<EsperaCama, "lugar" | "detalle"> | null;
  asignadaEn: string;
  /** Quién lo asignó; `jefe` si fue el jefe (o su suplente). */
  por: { id: string; nombre: string; jefe: boolean };
  /** Es además prioritario del jefe (ese ya tiene su franja roja y su hoja «Enterado»). */
  prioritario: boolean;
  /** Cuándo vio el residente el aviso (0602); null si todavía no. */
  vistaEn: string | null;
  /** En qué va (1303): su solicitud vigente y su lugar en una valoración viva. */
  solicitud?: SolicitudPendiente | null;
  hilo?: NodoHilo | null;
}

const texto = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** La lectura tal como llega de la base. Lo que no tenga la forma esperada se descarta. */
export function misAsignadosDesdeBase(entrada: unknown): AsignadoAMi[] {
  if (!Array.isArray(entrada)) return [];
  const salida: AsignadoAMi[] = [];
  for (const x of entrada) {
    if (!x || typeof x !== "object") continue;
    const f = x as Record<string, unknown>;
    const por = f.por as Record<string, unknown> | null | undefined;
    const pendienteId = texto(f.pendiente_id);
    const estanciaId = texto(f.estancia_id);
    const tipo = texto(f.tipo);
    const asignadaEn = texto(f.asignada_en);
    if (!pendienteId || !estanciaId || !tipo || !asignadaEn || !por) continue;
    const porId = texto(por.id);
    const porNombre = texto(por.nombre);
    if (!porId || !porNombre) continue;
    const e = f.espera as Record<string, unknown> | null | undefined;
    salida.push({
      pendienteId,
      estanciaId,
      tipo: tipo as TipoPendiente,
      descripcion: texto(f.descripcion),
      datos: f.datos ?? null,
      paciente: texto(f.paciente) ?? "Paciente",
      cama: texto(f.cama),
      espera:
        e && typeof e === "object" && texto(e.lugar)
          ? ({
              lugar: e.lugar,
              detalle: texto(e.detalle),
            } as Pick<EsperaCama, "lugar" | "detalle">)
          : null,
      asignadaEn,
      por: { id: porId, nombre: porNombre, jefe: por.jefe === true },
      prioritario: f.prioritario === true,
      vistaEn: texto(f.vista_en),
      solicitud: solicitudDesdeBase(f.solicitud),
      hilo: hiloDesdeBase(f.hilos),
    });
  }
  return salida;
}

/** Qué es, con el texto de la tarjeta: «Llamar a la familia», «Recabar laboratorios». */
export function queEs(
  a: Pick<AsignadoAMi, "tipo" | "descripcion" | "datos" | "solicitud" | "hilo">,
): string {
  return textoSinQuien(a);
}

/** Dónde: «305», «URG», «Sin cama». */
export function dondeEsta(a: Pick<AsignadoAMi, "cama" | "espera">): string {
  if (a.cama) return a.cama;
  if (a.espera) return abreviaturaEspera(a.espera);
  return "Sin cama";
}

/** Quién lo pidió, como sujeto: «El jefe», «Dra. Cámara». */
export function quienLoPidio(a: Pick<AsignadoAMi, "por">): string {
  return a.por.jefe ? "El jefe" : nombreCorto(a.por.nombre);
}

/** Quién lo pidió, tras «de»: «del jefe», «de la Dra. Cámara», «del Dr. Pérez», «de Tun». */
export function deQuien(a: Pick<AsignadoAMi, "por">): string {
  if (a.por.jefe) return "del jefe";
  const corto = nombreCorto(a.por.nombre);
  const t = partesNombre(a.por.nombre).tratamiento;
  return t === "Dra." ? `de la ${corto}` : t === "Dr." ? `del ${corto}` : `de ${corto}`;
}

const unOVarios = (n: number) => (n === 1 ? "un pendiente" : `${n} pendientes`);

/** Clave de quién pidió (el jefe cuenta como uno, aunque lo haga su suplente). */
const claveDe = (a: Pick<AsignadoAMi, "por">) => (a.por.jefe ? "jefe" : a.por.id);

/** Grupos por quien pidió, en orden: el jefe primero y luego por cantidad. */
export function porSolicitante(lista: readonly AsignadoAMi[]): { de: string; n: number }[] {
  const grupos = new Map<string, { de: string; n: number; jefe: boolean }>();
  for (const a of lista) {
    const k = claveDe(a);
    const g = grupos.get(k);
    if (g) g.n++;
    else grupos.set(k, { de: deQuien(a), n: 1, jefe: a.por.jefe });
  }
  return [...grupos.values()]
    .sort((a, b) => Number(b.jefe) - Number(a.jefe) || b.n - a.n)
    .map(({ de, n }) => ({ de, n }));
}

/**
 * Título de la franja:
 *  - de uno solo: «El jefe te asignó 2 pendientes», «Dra. Cámara te asignó un pendiente»;
 *  - de varios: «Tienes 3 pendientes asignados a ti: 2 del jefe, 1 de la Dra. Cámara».
 * null si no hay nada.
 */
export function tituloFranja(lista: readonly AsignadoAMi[]): string | null {
  if (!lista.length) return null;
  const grupos = porSolicitante(lista);
  if (grupos.length === 1) return `${quienLoPidio(lista[0])} te asignó ${unOVarios(lista.length)}`;
  return `Tienes ${lista.length} pendientes asignados a ti: ${grupos
    .map((g) => `${g.n} ${g.de}`)
    .join(", ")}`;
}

/** «hace 5 min», «hace 2 h», «ayer». */
export function haceCuanto(desde: string, ahora: string | Date): string {
  const min = Math.max(0, Math.floor((+new Date(ahora) - Date.parse(desde)) / 60_000));
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

/** Renglón de la franja: «Llamar a la familia · 305 · Paciente Uno» y «Del jefe · hace 5 min». */
export function renglon(a: AsignadoAMi, ahora: string | Date): { titulo: string; detalle: string } {
  return {
    titulo: `${queEs(a)} · ${dondeEsta(a)} · ${a.paciente}`,
    detalle: `${mayuscula(deQuien(a))} · ${haceCuanto(a.asignadaEn, ahora)}`,
  };
}

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * El aviso de lo nuevo (con la app abierta). Uno: «El jefe te asignó un pendiente» y
 * «Llamar a la familia · 305 · Paciente Uno». Varios: «Te asignaron 2 pendientes» (o «El jefe te
 * asignó 2 pendientes» si todos son suyos) y los primeros, separados por «;».
 */
export function textoAviso(nuevos: readonly AsignadoAMi[]): { titulo: string; mensaje: string } {
  if (nuevos.length === 1) {
    const a = nuevos[0];
    return {
      titulo: `${quienLoPidio(a)} te asignó un pendiente`,
      mensaje: `${queEs(a)} · ${dondeEsta(a)} · ${a.paciente}`,
    };
  }
  const grupos = porSolicitante(nuevos);
  return {
    titulo:
      grupos.length === 1
        ? `${quienLoPidio(nuevos[0])} te asignó ${nuevos.length} pendientes`
        : `Te asignaron ${nuevos.length} pendientes`,
    mensaje: nuevos.map((a) => `${queEs(a)} · ${dondeEsta(a)}`).join("; "),
  };
}

/**
 * Marca del renglón del censo y de la tarjeta del pase, de un paciente:
 * «Para ti · del jefe», «Para ti · Dra. Cámara», «2 para ti · del jefe», «2 para ti».
 * null si nada de ese paciente es para quien mira.
 */
export function marcaParaTi(deEste: readonly AsignadoAMi[]): string | null {
  if (!deEste.length) return null;
  const grupos = porSolicitante(deEste);
  const quien =
    grupos.length > 1 ? null : deEste[0].por.jefe ? "del jefe" : nombreCorto(deEste[0].por.nombre);
  const cuantos = deEste.length === 1 ? "Para ti" : `${deEste.length} para ti`;
  return quien ? `${cuantos} · ${quien}` : cuantos;
}

/** Los asignados por paciente. */
export function porEstancia(lista: readonly AsignadoAMi[]): Map<string, AsignadoAMi[]> {
  const m = new Map<string, AsignadoAMi[]>();
  for (const a of lista) {
    const l = m.get(a.estanciaId);
    if (l) l.push(a);
    else m.set(a.estanciaId, [a]);
  }
  return m;
}

/**
 * Lo que llegó y no se conocía, para el aviso. Los prioritarios no avisan aquí: ya tienen su hoja
 * con «Enterado» (no se avisa dos veces de lo mismo).
 */
export function nuevos(
  conocidos: ReadonlySet<string>,
  lista: readonly AsignadoAMi[],
): AsignadoAMi[] {
  return lista.filter((a) => !conocidos.has(a.pendienteId) && !a.prioritario);
}

/** Huella de la lista (cambia si entra, sale o se reasigna algo). */
export function huella(lista: readonly AsignadoAMi[]): string {
  return lista
    .map((a) => `${a.pendienteId}:${a.asignadaEn}`)
    .sort()
    .join("|");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lo que falta marcar como visto (0602) de lo que se le acaba de mostrar: sin repetir, sin lo que la
 * base ya trae visto ni lo que ya se mandó en esta pantalla, solo ids válidos y a lo más 200 (el
 * tope de `app.fn_asignados_vistos`).
 */
export function porMarcarVistos(
  mostrados: readonly Pick<AsignadoAMi, "pendienteId" | "vistaEn">[],
  enviados: ReadonlySet<string>,
): string[] {
  const salida = new Set<string>();
  for (const a of mostrados)
    if (!a.vistaEn && !enviados.has(a.pendienteId) && UUID.test(a.pendienteId))
      salida.add(a.pendienteId);
  return [...salida].slice(0, 200);
}
