/**
 * Piezas puras de la pantalla de la mesa (P1): llaves, textos cortos, marcas del chip y quién puede
 * apartar dónde. Cortesía para la pantalla: lo que manda es la base (fase, protocolo, suma y «el
 * primero gana» se vuelven a revisar al escribir).
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import { hhmm, horasDelTurno } from "@/lib/dominio/quirofano/mesa/cadena";
import { filasDeTurno } from "@/lib/dominio/quirofano/mesa/espacios";
import { espacioExtra } from "@/lib/dominio/quirofano/mesa/extra";
import { permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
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
  return ma === mb ? `${da}–${db} ${m(mb)}` : `${da} ${m(ma)}–${db} ${m(mb)}`;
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
    textos.push(`Ya no está listo: falta ${c.protocolo.falta.join(", ") || "protocolo"}`);
  if (c.protocolo.material === "sin_confirmar") textos.push("Material sin confirmar");
  if (c.forzada) textos.push("Puede no caber en el turno");
  for (const a of c.avisos)
    if (
      !textos.some(
        (x) =>
          x.toLowerCase().includes(a.toLowerCase()) || a.toLowerCase().includes(x.toLowerCase()),
      )
    )
      textos.push(a);
  return { aviso: textos.length > 0, pediatrico: c.pediatrico, horaFija: c.horaFija, textos };
}

/** ¿La sesión puede poner algo en este turno? Con el motivo cuando no. */
export function puedePonerEn(
  lectura: LecturaMesa,
  t: TurnoMesa,
  hoy: string,
): { ok: boolean; motivo: string | null } {
  if (!t.abierto) return { ok: false, motivo: "La sala no abre ese turno" };
  if (t.fecha < hoy) return { ok: false, motivo: "Ya pasó" };
  const mi = lectura.miServicioHospitalId;
  const suyo = !!mi && t.soloServicioHospitalId === mi;
  if (lectura.rol === "jefe") {
    if (!mi) return { ok: false, motivo: "Ves la mesa; no apartas lugares" };
    if (t.soloServicioHospitalId && t.soloServicioHospitalId !== mi)
      return { ok: false, motivo: "Turno de otro servicio" };
    if (t.permitidos && !t.permitidos.includes(mi))
      return { ok: false, motivo: "La sala no admite tu servicio" };
  }
  const p = permisosMesa(lectura.fase, lectura.rol, { esSuyo: false, turnoDeSuServicio: suyo });
  if (!p.apartar) return { ok: false, motivo: p.motivo };
  const c = lectura.ciclo;
  if (!suyo && c && (t.fecha < c.desde || t.fecha > c.hasta))
    return { ok: false, motivo: "Ese día no lo reparte esta colegiada" };
  return { ok: true, motivo: null };
}

/** El porqué breve de un libre que quien mira no puede tomar (burbuja). */
export function porQueNoAparta(lectura: LecturaMesa, motivo: string | null): string {
  if (lectura.rol === "apoyo" || lectura.rol === "lector") return "Solo lectura";
  if (lectura.fase === "en_sesion" || lectura.fase === "congelada")
    return lectura.rol === "moderador"
      ? (motivo ?? "No disponible")
      : "En la junta acomoda el moderador";
  return (motivo ?? "No disponible").replace(/\.$/, "");
}

/** ¿El servicio puede ir en este turno (sala fija y lista de la sala)? */
export const servicioPermitido = (t: TurnoMesa, sh: string) =>
  t.abierto &&
  (t.soloServicioHospitalId === null || t.soloServicioHospitalId === sh) &&
  (t.permitidos === null || t.permitidos.includes(sh));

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
  if (!servicioPermitido(t, sh)) return nada("Esa sala no es para ese servicio");
  const excluir = x.tipo === "mover" ? x.cirugia.programacionId : null;
  const filas = filasDeTurno(t).filter((f) => !excluir || f.cirugia?.programacionId !== excluir);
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

export const MENSAJE_NO_CABE = (terminaMin: number, h: HorarioMin) =>
  `No cabe: terminaría a las ${hhmm(terminaMin - 1)} (el turno acaba ${hhmm(h.F)})`;

export { jornadaDe as jornadaDeFecha } from "@/lib/dominio/quirofano/mesa/horario";

/** «lun 4 · 08:15» de un instante, en la zona de la unidad. */
export function momentoCorto(iso: string, zona: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = paredEnZona(d, zona);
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
