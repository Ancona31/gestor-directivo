/**
 * El modo pendientes de UNA persona: qué tanda lleva, qué le propone Argus, qué hace el equipo y
 * por qué no hay nada más para ella (Pieza 2 de la propuesta; maqueta «modo»).
 *
 * Reglas (spec de la pendientera §3 y decisiones de la Pieza 2):
 *  - Prioritarios del jefe: nunca en el puntaje; los muestra la franja (`elQueSeMuestra`).
 *  - Lo que tiene otro (toma vigente) no se le propone a nadie más; se cuenta «lo lleva X».
 *  - Lo que espera a otro servicio, a un estudio o a la jefatura (la pelota no es nuestra) no es
 *    tarea: «esperan resultado o respuesta».
 *  - «Más tarde»: sale de MI ruta una hora (ajuste `mas_tarde_min`); a los demás no les cambia.
 *  - «No se pudo»: sale de mi ruta el mismo tiempo; a los demás les baja (con el motivo a la vista).
 *  - Lo de pie de cama de un paciente fuera de la unidad no se puede: fuera.
 *  - Lugar: si alguien más está en computadora, lo que se imprime es suyo («lo lleva quien está
 *    sentado»); si alguien más camina, lo de recorrido es suyo. Solo, se ofrece todo; en
 *    computadora, lo de escritorio va primero.
 *  - Sin horarios inventados (`HorariosDelServicio` = null): nada suma por hora.
 * Determinista: la misma entrada da la misma pantalla (sin reloj, sin azar).
 */
import { pelotaDe } from "./pelota";
import { tituloDeClase } from "./clasificacion";
import { armarTandas, compararCama, ordenRuta } from "./tandas";
import { PESOS, tareasDelPiso } from "./tareas";
import type {
  Dispositivo,
  EstadoModo,
  HorariosDelServicio,
  MotivoNoSePudoModo,
  PacienteDelPiso,
  Persona,
  Tanda,
  Tarea,
  TomaModo,
} from "./tipos";

/** Sumar al que está en computadora lo que se imprime («se ofrece primero a quien está sentado»). */
export const AQUI_ESCRITORIO = 20;

export const MOTIVO_TEXTO: Record<MotivoNoSePudoModo, string> = {
  paciente_en_estudio: "Paciente en estudio",
  sin_acceso_venoso: "Sin acceso venoso",
  sin_material: "Sin material",
  espera_resultado: "Espera resultado",
  paciente_no_acepta: "El paciente no acepta",
  falta_otro_servicio: "Falta otro servicio",
  otro: "Otro",
};

export interface EntradaModo {
  pacientes: readonly PacienteDelPiso[];
  estado: EstadoModo;
  /** Desde qué aparato trabaja quien mira. */
  dispositivo: Dispositivo;
  /** Umbral de alerta de pendientes del servicio (horas). */
  alertaHoras: number | null;
  /** Lo que ya se resolvió en esta pantalla y la base aún no lo dice (optimista). */
  ocultos?: ReadonlySet<string>;
  /** Punto de configuración de los horarios del hospital; null hoy (no existen). */
  horarios?: HorariosDelServicio | null;
}

export type EstadoEnTanda = "hecha" | "saltada" | "actual" | "pendiente";

export interface TandaEnCurso {
  clave: string;
  titulo: string;
  /** En orden: lo hecho, lo actual y lo que sigue (ruta). */
  pasos: { pendienteId: string; tarea: Tarea | null; estado: EstadoEnTanda; toma: TomaModo }[];
  hechas: number;
  total: number;
  actual: Tarea | null;
  siguiente: Tarea | null;
}

export interface CompaneroAhora {
  persona: Persona;
  dispositivo: Dispositivo | null;
  /** Lo que lleva («Imprimir 4 solicitudes de laboratorio»), o null si solo tiene el modo abierto. */
  titulo: string | null;
  hechas: number;
  total: number;
  /** Último avance (ISO). */
  desde: string;
}

export interface Relevo {
  en: string;
  clase: "no_se_pudo" | "paso" | "otro_lo_hizo";
  persona: Persona;
  cama: string | null;
  texto: string;
  motivo: string | null;
}

export interface PantallaModo {
  hechosHoy: number;
  /** Lo que queda para mí: lo de mi tanda más lo que me propondría después. */
  quedan: number;
  enCurso: TandaEnCurso | null;
  propuesta: Tanda | null;
  /** Lo que sigue a la propuesta (todas, en orden: «Ver todos»). */
  cola: Tanda[];
  /** Lo que lleva otro por su lugar (escritorio o recorrido) y quién. */
  deOtroLugar: { tanda: Tanda; quien: Persona | null }[];
  equipo: CompaneroAhora[];
  relevos: Relevo[];
  alCorriente: {
    esperanRespuesta: number;
    /** Lo que lleva cada compañero (toma vigente) o su lugar. */
    lleva: { persona: Persona; n: number; porLugar: boolean }[];
    noSePudo: { cama: string | null; nombre: string; texto: string; motivo: string }[];
    masTarde: number;
  };
  /** Abiertos y tomados del piso (encabezado del escritorio). */
  piso: { abiertos: number; tomados: number };
}

const minutos = (desde: string, ahora: number) => (ahora - Date.parse(desde)) / 60_000;

/** Por qué una tarea no le toca ahora a quien mira (o null: le toca). */
type Fuera =
  | { por: "mia" }
  | { por: "otro"; persona: Persona }
  | { por: "pelota" }
  | { por: "mas_tarde" }
  | { por: "no_pude" }
  | { por: "fuera_unidad" }
  | { por: "oculto" }
  | { por: "lugar"; persona: Persona };

export function pantallaDelModo(e: EntradaModo): PantallaModo {
  const { estado } = e;
  const yo = estado.yo;
  const ahora = Date.parse(estado.generadoEn);
  const otros = estado.presencias.filter((p) => p.persona.id !== yo);
  const activos = new Set(estado.presencias.map((p) => p.persona.id));
  const tareas = tareasDelPiso(e.pacientes, { ahora, alertaHoras: e.alertaHoras, activos });
  const porId = new Map(tareas.map((t) => [t.id, t]));

  const vigentes = new Map<string, TomaModo>();
  for (const t of estado.tomas) if (t.vigente) vigentes.set(t.pendienteId, t);

  const ventana = estado.ajustes.masTardeMin;
  const recientes = estado.aplazamientos.filter((a) => minutos(a.en, ahora) < ventana);
  const masTardeMio = new Set(
    recientes
      .filter((a) => a.persona.id === yo && a.clase === "mas_tarde")
      .map((a) => a.pendienteId),
  );
  const noPudeYo = new Set(
    recientes
      .filter((a) => a.persona.id === yo && a.clase === "no_se_pudo")
      .map((a) => a.pendienteId),
  );
  const noPudoOtro = new Set(
    recientes
      .filter((a) => a.persona.id !== yo && a.clase === "no_se_pudo")
      .map((a) => a.pendienteId),
  );
  // Quién está sentado y quién camina (otro que no soy yo, el de presencia más antigua).
  const enComputadora = otros.find((p) => p.dispositivo === "computadora")?.persona ?? null;
  const caminando = otros.find((p) => p.dispositivo === "telefono")?.persona ?? null;

  function fuera(t: Tarea): Fuera | null {
    if (e.ocultos?.has(t.id)) return { por: "oculto" };
    const toma = t.pendiente ? vigentes.get(t.pendiente.id) : undefined;
    if (toma)
      return toma.persona.id === yo ? { por: "mia" } : { por: "otro", persona: toma.persona };
    if (t.pendiente && pelotaDe(t.pendiente).de !== "nosotros") return { por: "pelota" };
    // La VPO/VPA en espera de sus estudios (Ángel, 24 dic): lo que toca hacer son ellos, cada uno su
    // tarea; ella vuelve a proponerse en cuanto toque pedirla, revalorarla o decidir.
    if (t.pendiente?.hilo?.madre && t.pendiente.hilo.fase === "espera") return { por: "pelota" };
    if (masTardeMio.has(t.id)) return { por: "mas_tarde" };
    if (noPudeYo.has(t.id)) return { por: "no_pude" };
    if (t.paciente.fuera && t.lugar === "recorrido") return { por: "fuera_unidad" };
    if (e.dispositivo === "telefono" && t.lugar === "escritorio" && enComputadora)
      return { por: "lugar", persona: enComputadora };
    if (e.dispositivo === "computadora" && t.lugar === "recorrido" && caminando)
      return { por: "lugar", persona: caminando };
    return null;
  }

  const mias: Tarea[] = [];
  const porLugar: Tarea[] = [];
  const lleva = new Map<string, { persona: Persona; n: number; porLugar: boolean }>();
  let esperan = 0;
  let masTarde = 0;
  for (const t of tareas) {
    const f = fuera(t);
    if (!f) {
      // Ajustes de quien mira (no cambian los puntos del piso, solo su orden).
      const extra: Tarea["aportes"] = [];
      if (noPudoOtro.has(t.id))
        extra.push({ familia: "equipo", factor: "no_pudo_otro", puntos: PESOS.noPudoOtro });
      if (e.dispositivo === "computadora" && t.lugar === "escritorio")
        extra.push({ familia: "lugar", factor: "aqui", puntos: AQUI_ESCRITORIO });
      mias.push(
        extra.length
          ? {
              ...t,
              aportes: [...t.aportes, ...extra],
              puntos: t.puntos + extra.reduce((s, a) => s + a.puntos, 0),
            }
          : t,
      );
      continue;
    }
    if (f.por === "pelota") esperan++;
    else if (f.por === "mas_tarde" || f.por === "no_pude") masTarde++;
    else if (f.por === "otro" || f.por === "lugar") {
      const k = `${f.persona.id}:${f.por}`;
      const x = lleva.get(k) ?? { persona: f.persona, n: 0, porLugar: f.por === "lugar" };
      x.n++;
      lleva.set(k, x);
      if (f.por === "lugar") porLugar.push(t);
    }
  }

  // Mi tanda en curso: la más reciente de mis tomas vigentes.
  const misTomas = estado.tomas.filter((t) => t.persona.id === yo);
  const ultimaVigente = [...misTomas]
    .filter((t) => t.vigente && !e.ocultos?.has(t.pendienteId))
    .sort(
      (a, b) => b.tomadaEn.localeCompare(a.tomadaEn) || a.pendienteId.localeCompare(b.pendienteId),
    )[0];
  let enCurso: TandaEnCurso | null = null;
  if (ultimaVigente) {
    const deLaTanda = misTomas.filter((t) => t.tanda === ultimaVigente.tanda);
    const cerradas = deLaTanda
      .filter((t) => !t.vigente || e.ocultos?.has(t.pendienteId))
      .sort((a, b) => (a.soltadaEn ?? a.tomadaEn).localeCompare(b.soltadaEn ?? b.tomadaEn));
    const abiertas = deLaTanda
      .filter((t) => t.vigente && !e.ocultos?.has(t.pendienteId))
      .map((t) => ({ toma: t, tarea: porId.get(t.pendienteId) ?? null }))
      // Como se propuso: abre en el que se vio primero al tocar «Empezar».
      .sort((a, b) =>
        a.tarea && b.tarea
          ? ordenRuta(a.tarea, b.tarea)
          : Number(b.tarea?.paciente.grave ?? false) - Number(a.tarea?.paciente.grave ?? false) ||
            compararCama(a.tarea?.paciente.cama ?? null, b.tarea?.paciente.cama ?? null) ||
            a.toma.pendienteId.localeCompare(b.toma.pendienteId),
      );
    const pasos: TandaEnCurso["pasos"] = [
      ...cerradas.map((t) => ({
        pendienteId: t.pendienteId,
        tarea: porId.get(t.pendienteId) ?? null,
        estado: (t.soltadaMotivo === "mas_tarde" || t.soltadaMotivo === "no_se_pudo"
          ? "saltada"
          : "hecha") as EstadoEnTanda,
        toma: t,
      })),
      ...abiertas.map((x, i) => ({
        pendienteId: x.toma.pendienteId,
        tarea: x.tarea,
        estado: (i === 0 ? "actual" : "pendiente") as EstadoEnTanda,
        toma: x.toma,
      })),
    ];
    const conTarea = abiertas.filter((x) => x.tarea);
    const conocidas = [
      ...abiertas.map((x) => x.tarea),
      ...cerradas.map((t) => porId.get(t.pendienteId)),
    ].filter((t): t is Tarea => !!t);
    const t0 = conocidas[0];
    const titulo =
      t0 && t0.agrupa === "clase"
        ? tituloDeClase(t0.clase, deLaTanda.length, deLaTanda.length === 1 ? t0.titulo : undefined)
        : tituloDeTomas(conocidas);
    enCurso = {
      clave: ultimaVigente.tanda,
      titulo,
      pasos,
      hechas: cerradas.length,
      total: deLaTanda.length,
      actual: conTarea[0]?.tarea ?? null,
      siguiente: conTarea[1]?.tarea ?? null,
    };
  }

  const cola = armarTandas(
    mias.filter((t) => !(t.pendiente && vigentes.has(t.pendiente.id))),
    estado.ajustes.tandaMax,
  );
  const deOtroLugar = armarTandas(porLugar, estado.ajustes.tandaMax).map((tanda) => ({
    tanda,
    quien: tanda.lugar === "escritorio" ? enComputadora : caminando,
  }));

  // El equipo: cada compañero con el modo abierto y lo que lleva (sus tomas vigentes por tanda).
  const equipo: CompaneroAhora[] = [];
  const porPersona = new Map<string, TomaModo[]>();
  for (const t of estado.tomas) {
    if (t.persona.id === yo) continue;
    const xs = porPersona.get(t.persona.id) ?? [];
    xs.push(t);
    porPersona.set(t.persona.id, xs);
  }
  const vistos = new Set<string>();
  for (const [id, ts] of porPersona) {
    const viva = ts
      .filter((t) => t.vigente)
      .sort((a, b) => b.tomadaEn.localeCompare(a.tomadaEn))[0];
    if (!viva) continue;
    const tanda = ts.filter((t) => t.tanda === viva.tanda);
    const tareasSuyas = tanda
      .filter((t) => t.vigente)
      .map((t) => porId.get(t.pendienteId))
      .filter((t): t is Tarea => !!t);
    vistos.add(id);
    equipo.push({
      persona: viva.persona,
      dispositivo: estado.presencias.find((p) => p.persona.id === id)?.dispositivo ?? null,
      titulo: tareasSuyas.length ? tituloDeTomas(tareasSuyas) : null,
      hechas: tanda.filter((t) => !t.vigente).length,
      total: tanda.length,
      desde:
        tanda
          .map((t) => t.soltadaEn ?? t.ultimoAvanceEn)
          .sort()
          .at(-1) ?? viva.ultimoAvanceEn,
    });
  }
  for (const p of otros)
    if (!vistos.has(p.persona.id))
      equipo.push({
        persona: p.persona,
        dispositivo: p.dispositivo,
        titulo: null,
        hechas: 0,
        total: 0,
        desde: p.vistoEn,
      });
  equipo.sort(
    (a, b) =>
      a.persona.nombre.localeCompare(b.persona.nombre, "es") ||
      a.persona.id.localeCompare(b.persona.id),
  );

  // Relevos de hoy: lo que otro dejó impreso, lo que otro hizo de lo mío y lo que no se pudo.
  const pac = new Map(e.pacientes.map((p) => [p.estanciaId, p]));
  const relevos: Relevo[] = [];
  for (const t of estado.tomas) {
    if (t.soltadaMotivo !== "paso" && t.soltadaMotivo !== "otro_lo_hizo") continue;
    if (t.soltadaMotivo === "paso" && t.persona.id === yo) continue;
    const p = pac.get(t.estanciaId);
    const tarea = porId.get(t.pendienteId);
    relevos.push({
      en: t.soltadaEn ?? t.tomadaEn,
      clase: t.soltadaMotivo,
      persona: t.persona,
      cama: p?.cama ?? null,
      texto: tarea?.titulo ?? "un pendiente",
      motivo: null,
    });
  }
  const noSePudo: PantallaModo["alCorriente"]["noSePudo"] = [];
  for (const a of estado.aplazamientos) {
    if (a.clase !== "no_se_pudo") continue;
    const p = pac.get(a.estanciaId);
    const tarea = porId.get(a.pendienteId);
    const motivo =
      a.motivo === "otro" && a.nota ? a.nota : a.motivo ? MOTIVO_TEXTO[a.motivo] : "sin motivo";
    relevos.push({
      en: a.en,
      clase: "no_se_pudo",
      persona: a.persona,
      cama: p?.cama ?? null,
      texto: tarea?.titulo ?? "un pendiente",
      motivo,
    });
    if (tarea)
      noSePudo.push({
        cama: p?.cama ?? null,
        nombre: p?.nombre ?? "",
        texto: tarea.titulo,
        motivo,
      });
  }
  relevos.sort((a, b) => b.en.localeCompare(a.en) || a.persona.id.localeCompare(b.persona.id));

  const propuesta = cola[0] ?? null;
  const restantes =
    enCurso?.pasos.filter((p) => p.estado === "actual" || p.estado === "pendiente").length ?? 0;
  return {
    hechosHoy: estado.hechosHoy,
    quedan: restantes + cola.reduce((s, t) => s + t.tareas.length, 0),
    enCurso,
    propuesta,
    cola,
    deOtroLugar,
    equipo,
    relevos: relevos.slice(0, 6),
    alCorriente: {
      esperanRespuesta: esperan,
      lleva: [...lleva.values()].sort(
        (a, b) => b.n - a.n || a.persona.id.localeCompare(b.persona.id),
      ),
      noSePudo: noSePudo.slice(0, 3),
      masTarde,
    },
    piso: {
      abiertos: tareas.filter((t) => t.pendiente).length,
      tomados: vigentes.size,
    },
  };
}

/** El título de un puñado de tareas tomadas, como el de su tanda. */
function tituloDeTomas(ts: readonly Tarea[]): string {
  if (!ts.length) return "Tu tanda";
  return armarTandas(ts, ts.length)[0]?.titulo ?? ts[0].titulo;
}

/** Lo que la tarjeta «Ahora» de Resumen de piso toma del modo (mismo cálculo, una sola fuente). */
export interface SugerenciaDelModo {
  enCurso: { titulo: string; hechas: number; total: number } | null;
  propuesta: { titulo: string; donde: string; razon: string | null; estanciaId: string } | null;
}

export function sugerenciaDelModo(p: PantallaModo): SugerenciaDelModo {
  const t = p.propuesta;
  return {
    enCurso: p.enCurso?.actual
      ? { titulo: p.enCurso.titulo, hechas: p.enCurso.hechas, total: p.enCurso.total }
      : null,
    propuesta: t
      ? {
          titulo: t.titulo,
          donde: t.donde,
          razon: t.razones[0] ?? null,
          estanciaId: t.tareas[0].paciente.estanciaId,
        }
      : null,
  };
}
