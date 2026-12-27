/**
 * Capturar en la agenda del servicio: lo que la hoja necesita leer y los cambios que usan operaciones
 * de otros módulos (festivos y cirugías de Quirófano). Lo demás se guarda con `./agenda`. El servicio
 * sale siempre de la sesión.
 */
import {
  bien,
  FECHA,
  mal,
  malRefrescando,
  type Salida,
  type SesionJefe,
} from "@/lib/datos/jefatura/comun";
import type { ConLoVisto } from "@/lib/datos/jefatura/choque";
import { MESES_REVISADOS, lugarLibre, type ParaCapturar } from "@/lib/dominio/agenda-captura";
import { conDia, periodoDeLectura, type Calendario } from "@/lib/dominio/agenda-calendario";
import type { AusenciaAgenda, DatosAusenciaAgenda, SuplentesDeGuardia } from "@/lib/dominio/agenda";
import { congelar } from "@/lib/dominio/guardado";
import { paredEn } from "@/lib/dominio/fechas";
import { lunesDe } from "@/lib/dominio/quirofano/dia";
import { festivosDeFabrica } from "@/lib/dominio/quirofano/festivos";
import type { LugarMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { leerDeFuera, ponerSuplenteDeGuardia, quitarAusencia } from "./agenda";
import { leerCalendario } from "./agenda-calendario";
import type { ClienteSupabase } from "./cookies";
import {
  agregarFestivo,
  anularCambioFestivo,
  quitarFestivo,
  type Hecho,
} from "./quirofano/festivos-operaciones";
import { leerMiServicioSemana } from "./quirofano/mi-servicio/lecturas";
import { guardarDatos, mover } from "./quirofano/mi-servicio/operaciones";

const RECIENTES = 4;

/** Las personas del servicio, a quién se le puso ausencia hace poco y las vacaciones para contar periodos. */
export async function leerParaCapturar({ cliente }: SesionJefe): Promise<ParaCapturar | null> {
  const desde = `${new Date().getUTCFullYear() - 1}-01-01`;
  const [personal, residentes, ultimas, vacaciones, dias, deFuera] = await Promise.all([
    cliente
      .from("personal")
      .select("id, nombre_completo, tipo")
      .eq("activo", true)
      .in("tipo", ["jefe", "medico_base", "residente"])
      .order("nombre_completo"),
    cliente.from("residentes").select("personal_id, grado, inicio_rotacion, fin_rotacion"),
    cliente
      .from("ausentismos")
      .select("personal_id")
      .is("anulado_en", null)
      .order("creado_en", { ascending: false })
      .limit(30),
    cliente
      .from("ausentismos")
      .select("id, personal_id, desde")
      .is("anulado_en", null)
      .eq("tipo", "vacaciones")
      .gte("desde", desde),
    cliente
      .from("asignaciones_semanales")
      .select("personal_id, dia_semana")
      .is("anulado_en", null)
      .eq("actividad", "quirofano"),
    leerDeFuera(cliente),
  ]);
  if (personal.error || residentes.error || ultimas.error || vacaciones.error || !deFuera)
    return null;
  // Los días de quirófano solo son una marca en el calendario pequeño.
  const quirofano: Record<string, number[]> = {};
  for (const d of dias.data ?? []) (quirofano[d.personal_id] ??= []).push(d.dia_semana);
  const rotan = new Map(residentes.data.map((r) => [r.personal_id, r]));
  return {
    personas: personal.data.map((p) => ({
      id: p.id,
      nombre: p.nombre_completo,
      tipo: p.tipo as AusenciaAgenda["persona"]["tipo"],
      grado: rotan.get(p.id)?.grado ?? null,
      desde: rotan.get(p.id)?.inicio_rotacion ?? null,
      hasta: rotan.get(p.id)?.fin_rotacion ?? null,
      deFuera: deFuera.includes(p.id),
    })),
    recientes: [...new Set(ultimas.data.map((a) => a.personal_id))].slice(0, RECIENTES),
    vacaciones: vacaciones.data.map((a) => ({ id: a.id, persona: a.personal_id, desde: a.desde })),
    quirofano,
  };
}

/** Los meses que pide la hoja; nulo si alguno no se pudo leer. */
export async function leerMeses(
  cliente: ClienteSupabase,
  meses: string[],
): Promise<Calendario[] | null> {
  if (!meses.length || meses.length > MESES_REVISADOS || !meses.every((m) => FECHA.test(m)))
    return null;
  const lecturas = await Promise.all(
    meses.map((m) => {
      const { desde, hasta } = periodoDeLectura(m);
      return leerCalendario(cliente, desde, hasta);
    }),
  );
  return lecturas.every((l) => l !== null) ? lecturas : null;
}

/**
 * Deshacer una ausencia recién puesta. Primero se quita: repetirlo por mala señal contesta lo mismo, y con
 * ella se sueltan los suplentes de los días en que ya no falta nadie. En los demás regresa el que había.
 */
export async function deshacerAusenciaNueva(
  s: SesionJefe,
  id: string,
  { visto, clave }: ConLoVisto<DatosAusenciaAgenda>,
  { puse, habia }: { puse: SuplentesDeGuardia; habia: SuplentesDeGuardia },
): Promise<Salida> {
  const r = await quitarAusencia(s, id, { visto, clave });
  if (!r.resultado.ok) return { resultado: r.resultado, refrescar: r.refrescar };
  const { datos, guardias = {} } = r.resultado.valor;
  // La había quitado otra persona: los suplentes ya son cosa suya.
  if (!datos) return bien(undefined);
  for (const [dia, suplente] of Object.entries(puse)) {
    if (dia in guardias) continue;
    const g = await ponerSuplenteDeGuardia(s, dia, habia[dia] ?? null, {
      visto: congelar({ residente: suplente }),
      clave: crypto.randomUUID(),
    });
    if (!g.resultado.ok)
      return malRefrescando(
        `Se quitó la ausencia, pero revisa el suplente de guardia del ${conDia(dia)}.`,
      );
  }
  return bien(undefined);
}

// ── Festivos ─────────────────────────────────────────────────────────────────────────────────────

/** Los festivos son de todo el hospital: solo los cambia quien configura Quirófano. */
export async function puedeCambiarFestivos(cliente: ClienteSupabase): Promise<boolean> {
  const { data, error } = await cliente.schema("app").rpc("puede_configurar_quirofano");
  return !error && data === true;
}

const OTRO_LO_CAMBIO = "Alguien más lo cambió. Se recargó: revisa y vuelve a intentarlo.";

/** Pone (o cambia de nombre) o quita el festivo de un día. `visto`: el nombre que tenía; nulo, no era festivo. */
export async function cambiarFestivo(
  { cliente }: SesionJefe,
  dia: string,
  nombre: string | null,
  visto: string | null,
): Promise<Salida> {
  if (!FECHA.test(dia)) return mal("La fecha no es válida.");
  const { data: cambio, error } = await cliente
    .from("festivos")
    .select("id, nombre, cambio, version")
    .eq("fecha", dia)
    .is("anulado_en", null)
    .maybeSingle();
  if (error) return mal("No se pudo. Vuelve a intentarlo.");
  const fabrica = festivosDeFabrica(Number(dia.slice(0, 4))).find((f) => f.fecha === dia)?.nombre;
  const ahora = cambio ? (cambio.cambio === "quitado" ? null : cambio.nombre) : (fabrica ?? null);
  const nuevo = nombre?.replace(/\s+/g, " ").trim() ?? null;
  if (ahora === nuevo) return bien(undefined);
  if (ahora !== visto) return malRefrescando(OTRO_LO_CAMBIO);
  let r: Hecho;
  // Volver a lo de fábrica es quitar el cambio.
  if (cambio && nuevo === (fabrica ?? null))
    r = await anularCambioFestivo(cliente, cambio.id, cambio.version);
  else if (nuevo === null) r = await quitarFestivo(cliente, dia, cambio?.version);
  else r = await agregarFestivo(cliente, dia, nuevo, cambio?.version);
  return r.ok ? bien(undefined) : mal(r.error);
}

// ── Cirugías del ausente ─────────────────────────────────────────────────────────────────────────

const YA_CAMBIO = "Esa cirugía ya cambió. Se recargó: revisa y vuelve a intentarlo.";
const NO_SE_LEYO = "No se pudo leer la cirugía. Vuelve a intentarlo.";

/** Pasa una cirugía a otro cirujano. Su sangre y sus notas se quedan como están. */
export async function pasarCirugia(
  { cliente }: SesionJefe,
  programacionId: string,
  cirujanoId: string | null,
  { visto, clave }: ConLoVisto<{ cirujano: string | null }>,
): Promise<Salida> {
  const { data: p, error } = await cliente
    .from("programaciones_quirofano")
    .select("version, cirugia_id")
    .eq("id", programacionId)
    .maybeSingle();
  if (error) return mal(NO_SE_LEYO);
  if (!p?.cirugia_id) return malRefrescando(YA_CAMBIO);
  const { data: c, error: errorCirugia } = await cliente
    .from("cirugias")
    .select("cirujano_id, sangre_paquetes, sangre_tipo, notas")
    .eq("id", p.cirugia_id)
    .maybeSingle();
  if (errorCirugia || !c) return mal(NO_SE_LEYO);
  if (c.cirujano_id === cirujanoId) return bien(undefined);
  // Se compara aquí: la versión se acaba de leer, y la base no vería lo que otra persona cambió antes.
  if (c.cirujano_id !== visto.cirujano) return malRefrescando(YA_CAMBIO);
  const r = await guardarDatos(cliente, {
    programacionId,
    version: p.version,
    cirujanoId,
    sangre: c.sangre_paquetes
      ? { paquetes: c.sangre_paquetes, tipo: c.sangre_tipo ?? "sin_tipificar" }
      : null,
    notas: c.notas ?? "",
    visto: congelar({ cirujano: visto.cirujano }),
    clave,
  });
  if (r.ok) return bien(undefined);
  if (r.choque)
    return { resultado: { ok: false, error: r.mensaje, choque: r.choque }, refrescar: true };
  return mal(r.mensaje);
}

export interface CirugiaMovida {
  /** «08:00». */
  hora: string;
  sala: string;
  /** Lo que cambió con ella: por ejemplo, el material que vuelve a «Solicitado». */
  avisos: string[];
  /** Para deshacer. */
  version: number;
  antes: LugarMs | null;
}

/** Cambia una cirugía de día: busca lugar en las salas del servicio, primero en su misma sala y turno. */
export async function cambiarCirugiaDeDia(
  { cliente }: SesionJefe,
  programacionId: string,
  dia: string,
  visto: { dia: string },
  festivoOk: boolean,
): Promise<Salida<CirugiaMovida>> {
  if (!FECHA.test(dia)) return mal("La fecha no es válida.");
  const { data: p, error } = await cliente
    .from("programaciones_quirofano")
    .select("version, sala_id, fecha, turno, espacio, turno_completo, duracion_min")
    .eq("id", programacionId)
    .maybeSingle();
  if (error) return mal(NO_SE_LEYO);
  if (!p?.sala_id || p.fecha !== visto.dia) return malRefrescando(YA_CAMBIO);
  const semana = await leerMiServicioSemana(cliente, { lunes: lunesDe(dia) });
  if (!semana) return mal("No se pudieron leer las salas. Vuelve a intentarlo.");
  const ahora = paredEn(new Date(), semana.zona);
  const libre = lugarLibre(semana, dia, {
    programacionId,
    salaId: p.sala_id,
    turno: p.turno,
    completo: p.turno_completo,
    duracionMin: p.duracion_min ?? semana.reglas.tiempoSalaMin,
    minuto: Number(ahora.slice(11, 13)) * 60 + Number(ahora.slice(14, 16)),
  });
  if ("motivo" in libre) return mal(libre.motivo);
  const r = await mover(cliente, {
    programacionId,
    version: p.version,
    lugar: libre.lugar,
    festivoOk,
  });
  if (!r.ok) return mal(r.mensaje);
  return bien({
    hora: paredEn(new Date(r.inicio), semana.zona).slice(11, 16),
    sala: semana.salas.find((x) => x.id === libre.lugar.salaId)?.nombre ?? "",
    avisos: r.avisos,
    version: r.version,
    antes:
      p.turno && p.espacio
        ? {
            salaId: p.sala_id,
            fecha: p.fecha,
            turno: p.turno,
            espacio: p.espacio,
            completo: p.turno_completo,
          }
        : null,
  });
}

/** Deshacer: la regresa a su lugar, si sigue como quedó. */
export async function regresarCirugiaDeDia(
  { cliente }: SesionJefe,
  programacionId: string,
  { version, antes }: Pick<CirugiaMovida, "version" | "antes">,
): Promise<Salida<{ avisos: string[] }>> {
  if (!antes) return mal("Regrésala desde Quirófano: estaba fuera de turno.");
  const r = await mover(cliente, { programacionId, version, lugar: antes, festivoOk: true });
  return r.ok ? bien({ avisos: r.avisos }) : mal(r.mensaje);
}
