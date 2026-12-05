/**
 * Lo de las valoraciones que le toca al jefe (entregas 5 y 6 de
 * docs/propuestas/flujo-valoraciones-preoperatorias.md). Puro, sin reloj propio: la hora llega en
 * la entrada. Se calcula con el hilo que el censo ya trae; no hay notificaciones nuevas.
 *
 *  - «Decisiones de cirugía» (celda de «Solo tú lo resuelves»): «No es candidato a cirugía» y los
 *    «no se pudo» que se le pasaron al jefe. Cada una abre su pregunta.
 *  - Lo atorado («Ahora» del jefe): además de esas, la valoración cuya pelota es nuestra hace más
 *    de 12 h («no se ha mandado la revaloración») y la segunda vuelta no apta.
 *  - Cifra del tablero: «Valoraciones detenidas N · la más antigua 9 d».
 */
import type { NodoHilo } from "./hilo";
import { listaEspera, siglasValoracion, textoHilo, minuscula, textoEsperaHilo } from "./hilo";

/** Horas con que una valoración cuya pelota es nuestra se ve atorada (como las solicitudes). */
export const HORAS_VALORACION_ATORADA = 12;

/** Lo mínimo de un paciente: su estancia, nombre, cama y los pendientes con su hilo. */
export interface PacienteConHilo {
  estancia_id: string;
  cama: string | null;
  paciente: { nombre: string };
  pendientes: readonly { id: string; hilo?: NodoHilo | null }[];
}

export type RazonValoracionJefe = "decision" | "sin_mandar" | "segunda_no_apta";

export interface ValoracionDelJefe {
  estanciaId: string;
  /** La madre (VPO/VPA): tocarla abre su pregunta. */
  pendienteId: string;
  tipo: "vpo" | "vpa";
  cama: string | null;
  nombre: string;
  razon: RazonValoracionJefe;
  /** «VPO: no es candidato a cirugía», «VPO: no se pudo ecocardiograma»… */
  texto: string;
  /** Desde cuándo (ISO): la decisión, la pelota o la última vuelta. */
  desde: string | null;
  /** Para la decisión: qué embudo abre (`/censo/[e]/valoracion?pendiente=…&modo=…`). */
  modo: "decidir" | "no_se_pudo" | null;
}

function madres(pacientes: readonly PacienteConHilo[]) {
  const out: { p: PacienteConHilo; n: NodoHilo }[] = [];
  for (const p of pacientes)
    for (const x of p.pendientes) if (x.hilo?.madre) out.push({ p, n: x.hilo });
  return out;
}

/** La decisión que espera al jefe en esta madre, o null. */
function decisionDelJefe(n: NodoHilo): ValoracionDelJefe["modo"] {
  const d = n.decision;
  if (!d) return null;
  if (d.sobre === "no_candidato") return "decidir";
  return d.aJefatura ? "no_se_pudo" : null;
}

function textoDecision(n: NodoHilo): string {
  const sig = siglasValoracion(n.madreTipo);
  const d = n.decision!;
  if (d.sobre === "no_candidato")
    return `${sig}: no es candidato a cirugía${d.motivo ? ` (${minuscula(d.motivo)})` : ""}`;
  return d.hijo ? `${sig}: no se pudo ${minuscula(textoEsperaHilo(d.hijo))}` : `${sig}: no se pudo`;
}

/** «Decisiones de cirugía»: lo que solo el jefe decide, la más vieja primero. */
export function decisionesDeCirugia(pacientes: readonly PacienteConHilo[]): ValoracionDelJefe[] {
  return madres(pacientes)
    .filter(({ n }) => decisionDelJefe(n))
    .map(({ p, n }) => ({
      estanciaId: p.estancia_id,
      pendienteId: n.pendienteId,
      tipo: n.madreTipo,
      cama: p.cama,
      nombre: p.paciente.nombre,
      razon: "decision" as const,
      texto: textoDecision(n),
      desde: n.decision!.en,
      modo: decisionDelJefe(n),
    }))
    .sort((a, b) => Date.parse(a.desde ?? "") - Date.parse(b.desde ?? ""));
}

/** Cuántas vueltas no aptas lleva la valoración (las del dueño y las de sus interconsultas). */
const vueltasNoAptas = (n: NodoHilo) => n.vueltas.filter((v) => v.respuesta === "no_apto").length;

/**
 * Lo atorado de las valoraciones para «Ahora» del jefe: decisiones de cirugía, pelota nuestra hace
 * más de 12 h, y la segunda vuelta no apta (o más). Una valoración aparece una sola vez, por la
 * razón más fuerte (decisión, luego la segunda no apta, luego sin mandar).
 */
export function valoracionesAtoradas(
  pacientes: readonly PacienteConHilo[],
  ahora: string | Date | number,
  horas = HORAS_VALORACION_ATORADA,
): ValoracionDelJefe[] {
  const t = typeof ahora === "number" ? ahora : new Date(ahora).getTime();
  const out: ValoracionDelJefe[] = [];
  for (const { p, n } of madres(pacientes)) {
    const base = {
      estanciaId: p.estancia_id,
      pendienteId: n.pendienteId,
      tipo: n.madreTipo,
      cama: p.cama,
      nombre: p.paciente.nombre,
    };
    const modo = decisionDelJefe(n);
    if (modo) {
      out.push({
        ...base,
        razon: "decision",
        texto: textoDecision(n),
        desde: n.decision!.en,
        modo,
      });
      continue;
    }
    if (vueltasNoAptas(n) >= 2) {
      const ultima = n.vueltas.at(-1);
      out.push({
        ...base,
        razon: "segunda_no_apta",
        texto: `${siglasValoracion(n.madreTipo)}: ${vueltasNoAptas(n)}.ª vuelta no apta`,
        desde: ultima?.en ?? n.nacioEn,
        modo: null,
      });
      continue;
    }
    const pel = n.pelota;
    if (pel?.pelota === "residente" && pel.desde && t - Date.parse(pel.desde) > horas * 3_600_000)
      out.push({
        ...base,
        razon: "sin_mandar",
        texto: textoHilo(n) ?? `${siglasValoracion(n.madreTipo)} por mandar`,
        desde: pel.desde,
        modo: null,
      });
  }
  const orden: Record<RazonValoracionJefe, number> = {
    decision: 0,
    segunda_no_apta: 1,
    sin_mandar: 2,
  };
  return out.sort(
    (a, b) =>
      orden[a.razon] - orden[b.razon] || Date.parse(a.desde ?? "") - Date.parse(b.desde ?? ""),
  );
}

/**
 * «Valoraciones detenidas»: las VPO/VPA abiertas que ya contestaron sin dejarlo operar (alguna
 * vuelta) o que esperan una decisión. La antigüedad cuenta desde que nació la valoración (no se
 * reinicia con cada vuelta).
 */
export function valoracionesDetenidas(pacientes: readonly PacienteConHilo[]): {
  n: number;
  masAntiguaDesde: string | null;
} {
  const todas = valoracionesDetenidasConMotivo(pacientes);
  let masAntigua: string | null = null;
  for (const v of todas)
    if (v.desde && (!masAntigua || Date.parse(v.desde) < Date.parse(masAntigua)))
      masAntigua = v.desde;
  return { n: todas.length, masAntiguaDesde: masAntigua };
}

/** Una valoración detenida, con su cama y por qué no avanza (para el reporte del piso). */
export interface ValoracionDetenida {
  estanciaId: string;
  cama: string | null;
  tipo: "vpo" | "vpa";
  /** «falta ecocardiograma», «no es candidato a cirugía», «2.ª vuelta no apta». */
  motivo: string;
  /** Nacimiento de la valoración. */
  desde: string | null;
}

/**
 * Las mismas que cuenta `valoracionesDetenidas` (la cifra del tablero), una por valoración, con su
 * motivo en minúsculas: la decisión que espera, lo que falta o que no se pudo operar.
 */
export function valoracionesDetenidasConMotivo(
  pacientes: readonly PacienteConHilo[],
): ValoracionDetenida[] {
  const out: ValoracionDetenida[] = [];
  for (const { p, n: m } of madres(pacientes)) {
    if (!m.vueltas.length && !m.decision) continue;
    out.push({
      estanciaId: p.estancia_id,
      cama: p.cama,
      tipo: m.madreTipo,
      motivo: motivoDetenida(m),
      desde: m.nacioEn,
    });
  }
  return out;
}

function motivoDetenida(m: NodoHilo): string {
  if (m.decision) return minuscula(textoDecision(m).replace(/^VP[OA]: /, ""));
  if (m.espera.length) return `falta ${minuscula(listaEspera(m.espera, 2))}`;
  const noAptas = vueltasNoAptas(m);
  if (noAptas >= 2) return `${noAptas}.ª vuelta no apta`;
  return noAptas === 1 ? "no apta" : "en revaloración";
}

/** La ruta de la pregunta de una decisión del jefe. */
export function rutaDecision(v: Pick<ValoracionDelJefe, "estanciaId" | "pendienteId" | "modo">) {
  return `/censo/${v.estanciaId}/valoracion?pendiente=${v.pendienteId}&modo=${v.modo ?? "decidir"}`;
}
