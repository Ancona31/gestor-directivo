/**
 * Piezas puras de la pantalla de la mesa (P1): llaves, textos cortos, marcas del chip y quién puede
 * apartar dónde. Cortesía para la pantalla: lo que manda es la base (fase, protocolo, suma y «el
 * primero gana» se vuelven a revisar al escribir).
 */
import {
  admiteServicio,
  claseDeLibre,
  porQueNoEnEspacio,
  type ClaseLibre,
} from "@/lib/dominio/quirofano/mesa/salas";
import { paredEn } from "@/lib/dominio/fechas";
import { sinPartir } from "@/lib/dominio/quirofano/dia";
import { hhmm, horasDelTurno, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { filasDeTurno } from "@/lib/dominio/quirofano/mesa/espacios";
import { espacioExtra } from "@/lib/dominio/quirofano/mesa/extra";
import { enFecha, permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import { cabe, conNueva, textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import type {
  CirugiaMesa,
  HorarioMin,
  ItemCola,
  LecturaMesa,
  PacienteMesa,
  ServicioMesa,
  Turno,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { esAvisoDeFalta, textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";

export const TURNOS_MESA: readonly Turno[] = ["matutino", "vespertino", "nocturno"];

export const claveTurno = (salaId: string, fecha: string, turno: Turno) =>
  `${salaId}|${fecha}|${turno}`;

/** «3 h» · «2 h 30» · «45 min». */
export const duracionTexto = (min: number) => textoQuedan(min);

/** «08–13:30» (sin «:00»). */
export function horasCortas(h: HorarioMin): string {
  const c = (m: number) => {
    const t = hhmm(m);
    return t.endsWith(":00") ? t.slice(0, 2) : t;
  };
  return `${c(h.P)}–${c(h.F)}`;
}
/** «08:00–13:30». */
export const horasLargas = (h: HorarioMin) => `${hhmm(h.P)}–${hhmm(h.F)}`;
/** «07:30–14:00» (en papel). */
export const horasPapel = (h: HorarioMin) => `${hhmm(h.papel0)}–${hhmm(h.papel1)}`;

const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const partes = (f: string) => f.split("-").map(Number) as [number, number, number];
const diaDe = (f: string) => {
  const [a, m, d] = partes(f);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
};

/** «Lun 11». */
export const diaCortoTitulo = (f: string) => `${DIAS_CORTOS[diaDe(f)]} ${partes(f)[2]}`;
/** «Lunes». */
export const diaLargo = (f: string) => DIAS_LARGOS[diaDe(f)];
/** «Lunes 11 de enero». */
export const fechaTitulo = (f: string) =>
  `${DIAS_LARGOS[diaDe(f)]} ${partes(f)[2]} de ${MESES[partes(f)[1] - 1]}`;
/** «Lunes 11/01». */
export const fechaNumerica = (f: string) =>
  `${DIAS_LARGOS[diaDe(f)]} ${String(partes(f)[2]).padStart(2, "0")}/${String(partes(f)[1]).padStart(2, "0")}`;
/** «Enero 2027». */
export const tituloDelMes = (f: string) => {
  const [a, m] = partes(f);
  return `${MESES[m - 1].charAt(0).toUpperCase()}${MESES[m - 1].slice(1)} ${a}`;
};
/** «11–17 ene» o «28 dic–3 ene». */
export function rangoSemana(lunes: string, domingo: string): string {
  const [, ma, da] = partes(lunes);
  const [, mb, db] = partes(domingo);
  const m = (x: number) => MESES[x - 1].slice(0, 3);
  return sinPartir(ma === mb ? `${da}–${db} ${m(mb)}` : `${da} ${m(ma)}–${db} ${m(mb)}`);
}
export const esFinDeSemana = (f: string) => {
  const d = diaDe(f);
  return d === 0 || d === 6;
};

/** «R.C.P. · 67 a» (nombre completo solo si la base lo manda). */
export function pacienteCorto(p: PacienteMesa, completo = false): string {
  const quien = completo && p.nombre ? p.nombre : p.iniciales;
  return p.edad === null ? quien : `${quien} · ${p.edad} a`;
}

export const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

export function mapaServicios(lectura: LecturaMesa): Map<string, ServicioMesa> {
  return new Map(lectura.servicios.map((s) => [s.id, s]));
}

/** Las marcas de la esquina superior derecha de un chip (máximo dos, por prioridad). */
export interface MarcasChip {
  aviso: boolean;
  pediatrico: boolean;
  horaFija: boolean;
  textos: string[];
}
export function marcasDe(c: CirugiaMesa): MarcasChip {
  const textos: string[] = [];
  if (!c.protocolo.completo)
    textos.push(`Ya no está lista: ${textoDeFalta(c.protocolo.falta, "sigue")}`);
  if (c.protocolo.material === "sin_confirmar") textos.push("Material sin confirmar");
  if (c.forzada) textos.push("Puede no caber en el turno");
  for (const a of c.avisos)
    if (
      (c.protocolo.completo || !esAvisoDeFalta(a)) &&
      !textos.some(
        (x) =>
          x.toLowerCase().includes(a.toLowerCase()) || a.toLowerCase().includes(x.toLowerCase()),
      )
    )
      textos.push(a);
  return { aviso: textos.length > 0, pediatrico: c.pediatrico, horaFija: c.horaFija, textos };
}

/** Lo que ve quien mira (y no puede apartar) en la mesa durante la junta abierta. */
export const MOTIVO_JUNTA = "Junta abierta: solo los moderadores programan o mueven aquí";

/** La sala propia de quien mira se programa en «Mi servicio» (no en la mesa). */
export const MOTIVO_SALA_PROPIA = "Tu sala propia: se programa en Mi servicio";

/** La dirección de «Mi servicio» en ese día (lo de la sala propia del dueño). */
export const enlaceMiServicio = (fecha: string) => `/quirofano?vista=dia&fecha=${fecha}`;

/** Todas las cirugías del servicio en esa semana, con regreso a «Mi servicio». */
export const enlaceCirugias = (lunes: string) =>
  `/quirofano/colegiada?vista=todos&semana=${lunes}&desde=mi-servicio`;

/** Siglas del dueño de una sala propia («TyO»), o null si es de la colegiada. */
export function siglasDueno(lectura: LecturaMesa, t: Pick<TurnoMesa, "propiaDe">): string | null {
  if (!t.propiaDe) return null;
  return lectura.servicios.find((s) => s.id === t.propiaDe)?.abreviatura ?? "su servicio";
}

/**
 * ¿La sesión puede poner algo en este turno (y en ese espacio)? Con el motivo cuando no y la clase del
 * libre (colegiada, prestado, ofrecido, candado o sala propia: S4). Sin espacio, el turno en general.
 */
export function puedePonerEn(
  completa: LecturaMesa,
  t: TurnoMesa,
  hoy: string,
  espacio: number | null = null,
): { ok: boolean; motivo: string | null; clase: ClaseLibre } {
  const lectura = enFecha(completa, t.fecha);
  const clase = claseDeLibre(t, espacio);
  const no = (motivo: string | null) => ({ ok: false, motivo, clase });
  if (!t.abierto) return no("La sala no abre ese turno");
  if (t.fecha < hoy) return no("Ya pasó");
  const mi = lectura.miServicioHospitalId;
  const dueno = siglasDueno(lectura, t);
  // S4: la sala propia, en lectura; la mesa solo usa lo prestado y lo ofrecido (con la junta iniciada).
  if (mi && t.propiaDe === mi) return no(MOTIVO_SALA_PROPIA);
  if (clase === "propia") return no(`Sala propia de ${dueno}: solo la usa ${dueno}`);
  if (clase === "candado") return no(`${dueno} lo ofrece: aparece con «+» al iniciar la junta`);
  if (lectura.rol === "jefe") {
    if (!mi) return no("Ves la mesa; no apartas lugares");
    // 1186: en la colegiada, solo los chips de la sala deciden. Lo prestado u ofrecido: cualquiera.
    if (clase === "colegiada" && !admiteServicio(t, mi)) return no("La sala no admite tu servicio");
  }
  const p = permisosMesa(lectura.fase, lectura.rol, { esSuyo: false, turnoDeSuServicio: false });
  if (!p.apartar) return no(p.motivo);
  const c = lectura.ciclo;
  if (c && (t.fecha < c.desde || t.fecha > c.hasta))
    return no("Ese día no lo reparte esta colegiada");
  return { ok: true, motivo: null, clase };
}

/** El porqué breve de un libre que quien mira no puede tomar (burbuja). */
export function porQueNoAparta(lectura: LecturaMesa, motivo: string | null): string {
  if (lectura.rol === "apoyo" || lectura.rol === "lector") return "Solo lectura";
  if (
    (lectura.fase === "en_sesion" || lectura.fase === "congelada") &&
    lectura.rol !== "moderador" &&
    (motivo === null || motivo.startsWith("Junta abierta") || motivo.startsWith("La junta"))
  )
    return MOTIVO_JUNTA;
  return (motivo ?? "No disponible").replace(/\.$/, "");
}

/**
 * ¿El servicio puede ir en este turno (y espacio)? En la colegiada, los chips de la sala (1186); en
 * una sala propia, solo lo prestado u ofrecido y nunca su dueño (S4, espejo de la base).
 */
export const servicioPermitido = (t: TurnoMesa, sh: string, espacio: number | null = null) =>
  t.propiaDe ? porQueNoEnEspacio(t, sh, espacio) === null : admiteServicio(t, sh);

/** Lo que se está colocando: una cirugía de la cola o una que ya tiene lugar (mover). */
export type Tomada =
  | { tipo: "cola"; item: ItemCola; duracionMin: number; completo: boolean }
  | { tipo: "mover"; cirugia: CirugiaMesa; completo: boolean };

export const servicioDeTomada = (x: Tomada) =>
  x.tipo === "cola" ? x.item.servicioHospitalId : x.cirugia.servicioHospitalId;
export const duracionDeTomada = (x: Tomada) =>
  x.tipo === "cola" ? x.duracionMin : x.cirugia.duracionMin;

/**
 * Cómo quedaría la tomada en ese lugar: si se puede poner (servicio, espacio libre, turno completo
 * en turno vacío), si cabe (suma) y a qué hora terminaría.
 */
export function revisarLugar(
  lectura: LecturaMesa,
  t: TurnoMesa,
  espacio: number,
  x: Tomada,
): {
  valido: boolean;
  cabe: boolean;
  inicioMin: number;
  terminaMin: number;
  motivo: string | null;
} {
  const n = lectura.reglas.espaciosPorTurno;
  const sh = servicioDeTomada(x);
  const nada = (motivo: string) => ({
    valido: false,
    cabe: false,
    inicioMin: 0,
    terminaMin: 0,
    motivo,
  });
  const destino = x.completo ? 1 : espacio;
  if (!servicioPermitido(t, sh, destino))
    return nada(
      t.propiaDe
        ? (porQueNoEnEspacio(t, sh, destino) ?? "Esa sala no es para ese servicio")
        : "Esa sala no es para ese servicio",
    );
  const excluir = x.tipo === "mover" ? x.cirugia.programacionId : null;
  const filas = filasDeTurno(t).filter((f) => !excluir || f.cirugia?.programacionId !== excluir);
  // S4: lo prestado y libre de OTROS espacios reserva su tiempo de sala (igual que la base).
  for (const e of t.espacios)
    if (e.prestamo && !e.prestamo.tomado && !e.cirugia && e.espacio !== destino)
      filas.push({
        espacio: e.espacio,
        duracionMin: e.prestamo.reservaMin ?? 120,
        turnoCompleto: e.prestamo.completo,
        horaFija: false,
      });
  if (x.completo) {
    if (filas.length > 0) return nada("Turno completo: solo con el turno vacío");
  } else {
    const libre = !filas.some((f) => f.espacio === espacio);
    const extra =
      espacio > n ? espacioExtra(t.horario, filas, n, lectura.reglas.extraSiSobranMin) : null;
    if (!libre || (espacio > n && extra !== espacio)) return nada("Ese espacio ya no está libre");
    if (filas.some((f) => f.turnoCompleto)) return nada("El turno está completo");
  }
  const dur = duracionDeTomada(x);
  const nueva = x.completo ? ({ completo: true } as const) : { espacio };
  const r = cabe(t.horario, filas, n, nueva, dur);
  const propia = horasDelTurno(t.horario, conNueva(filas, nueva, dur), n).get(
    x.completo ? 1 : espacio,
  );
  return {
    valido: true,
    cabe: r.cabe,
    inicioMin: propia?.inicio ?? t.horario.P,
    terminaMin: r.terminaMin,
    motivo: null,
  };
}

/**
 * ¿Quien mira puede mover esta cirugía en la mesa? La misma regla para «Mover» de la ficha y para
 * arrastrarla: la suya (o cualquiera, el moderador), con lugar en un turno, que no haya pasado ni se
 * haya operado, sin un cambio por autorizar, fuera de su propia sala (eso va en «Mi servicio») y según
 * la fase. Lo que ya no está listo lo decide antes el moderador en su ficha (con la junta cerrada, se
 * mueve como siempre).
 */
export function puedeMover(
  completa: LecturaMesa,
  c: CirugiaMesa,
  t: Pick<TurnoMesa, "propiaDe"> | undefined,
  hoy: string,
): boolean {
  const lectura = enFecha(completa, c.fecha);
  const moderador = lectura.rol === "moderador";
  const mi = lectura.miServicioHospitalId;
  const esSuyo = moderador || (!!mi && mi === c.servicioHospitalId);
  if (!esSuyo || !c.turno || c.fecha < hoy || c.operada) return false;
  if (c.estado === "por_autorizar" || c.porAutorizar) return false;
  if (t?.propiaDe && t.propiaDe === c.servicioHospitalId) return false;
  if (moderador && !c.protocolo.completo && lectura.fase !== "cerrada") return false;
  return permisosMesa(lectura.fase, lectura.rol, { esSuyo, turnoDeSuServicio: false }).mover;
}

/**
 * Lo que se dice mientras se arrastra sobre un lugar: si se puede soltar ahí y a qué hora quedaría, o
 * por qué no. Solo junta las reglas de siempre (`puedePonerEn` y `revisarLugar`).
 */
export function evaluarSoltar(
  completa: LecturaMesa,
  t: TurnoMesa | undefined,
  espacio: number,
  x: Tomada,
  hoy: string,
): { ok: boolean; mensaje: string } {
  const no = (mensaje: string) => ({ ok: false, mensaje });
  if (!t || !t.abierto) return no("La sala no abre ese turno");
  const lectura = enFecha(completa, t.fecha);
  const e = t.espacios.find((y) => y.espacio === espacio);
  if (x.tipo === "mover" && e?.cirugia?.programacionId === x.cirugia.programacionId)
    return no("Aquí está ahora");
  const p = puedePonerEn(lectura, t, hoy, espacio);
  if (!p.ok) return no(porQueNoAparta(lectura, p.motivo));
  if (e?.cirugia) return no("Ese espacio ya está ocupado");
  if (e?.bloqueo) return no("Lugar guardado mientras el moderador decide un cambio");
  const r = revisarLugar(lectura, t, espacio, x);
  if (!r.valido) return no(r.motivo ?? "No se puede poner aquí");
  const moderador = lectura.rol === "moderador";
  if (!r.cabe)
    return moderador
      ? { ok: true, mensaje: `Terminaría a las ${hhmm(r.terminaMin - 1)} · quedaría con aviso` }
      : no(`No cabe: terminaría a las ${hhmm(r.terminaMin - 1)}`);
  const porAutorizar = permisosMesa(lectura.fase, lectura.rol, {
    esSuyo: true,
    turnoDeSuServicio: false,
  }).extemporaneo;
  return {
    ok: true,
    mensaje: `Cabe · ${textoHoras(r.inicioMin, r.inicioMin + duracionDeTomada(x))}${porAutorizar ? " · quedará por autorizar" : ""}`,
  };
}

export const MENSAJE_NO_CABE = (terminaMin: number, h: HorarioMin) =>
  `No cabe: terminaría a las ${hhmm(terminaMin - 1)} (el turno acaba ${hhmm(h.F)})`;

export { jornadaDe as jornadaDeFecha } from "@/lib/dominio/quirofano/mesa/horario";

/** «lun 4 · 08:15» de un instante, en la zona de la unidad. */
export function momentoCorto(iso: string, zona: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = paredEn(d, zona);
  return `${diaCortoTitulo(p.slice(0, 10)).toLowerCase()} · ${p.slice(11, 16)}`;
}

/**
 * El ancho de cada turno en Semana: con el ancho visible del lienzo, cuántos días enteros caben
 * (al menos uno, a lo más los de la semana) y cuánto mide cada turno para llenarlo sin cortar el
 * siguiente. `g`: canal a la izquierda; `sw`: columna de salas; `dg`: hueco entre días.
 */
export function anchoDeTurno(
  visible: number,
  dias: number,
  { g, sw, dg, min, max }: { g: number; sw: number; dg: number; min: number; max: number },
): number {
  const disp = visible - g - sw - 2;
  const n = Math.max(1, Math.min(dias, Math.floor(disp / (3 * min + dg))));
  const t = (disp / n - dg) / 3;
  return Math.max(min, Math.min(max, Math.floor(t * 100) / 100));
}
