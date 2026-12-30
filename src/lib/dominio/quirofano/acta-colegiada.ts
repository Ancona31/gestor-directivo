/**
 * Acta, anexo y programación publicada de la colegiada (E4C, 0992–0993; especificación §5.1, §6.5 y
 * §6.7). Puro: lo usan el impreso (PDF), la pantalla del acta, la página pública y sus pruebas.
 *
 * La base manda el contenido CONGELADO del acta (app.colegiada_acta_datos, al cerrar) y del anexo
 * (app.colegiada_cambios_posteriores); aquí solo se ordena y se pone en llano. Las horas ya vienen
 * en la hora de la unidad. La página pública no trae ids: cada cirugía llega con su `clave` opaca
 * (la de ese enlace) y su sala por nombre; aquí se leen igual que el acta (id ← clave, sala ← nombre).
 */
import { afiliacionParaCopiar } from "@/lib/dominio/censo/afiliacion";
import { paredEn } from "@/lib/dominio/fechas";
import { DIAS_SEMANA, diaSemana, fechaLarga, mayuscula, sumarDias, MESES } from "./dia";
import { esTipoSangre, tipoVisible, type Sangre } from "./sangre";
import { duracionLarga, NOMBRE_TURNO, type TurnoQuirurgico } from "./tiempo";
import { actaMesaDeLaBase } from "./mesa/acta";
import type { ActaMesa } from "./mesa/tipos";

/**
 * La foto (o PDF) del acta firmada: tipos y tamaño que admite la base (app.fn_reservar_foto_acta,
 * bucket «evidencia»: 20 MB). Aquí solo para avisar antes de subir; la regla que manda es la base.
 */
export const MIMES_FOTO_ACTA = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export const BYTES_MAXIMOS_FOTO_ACTA = 20 * 1024 * 1024;

/** El aviso cuando la foto o el PDF del acta pesa de más (o nada). */
export function problemaFotoActa(mime: string, bytes: number): string | null {
  if (!(MIMES_FOTO_ACTA as readonly string[]).includes(mime))
    return "La foto va en JPG, PNG, WEBP o PDF.";
  if (bytes < 1) return "El archivo está vacío. Elige otro.";
  if (bytes > BYTES_MAXIMOS_FOTO_ACTA) {
    const mb = (bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "");
    return `${mime === "application/pdf" ? "El PDF" : "La foto"} pesa ${mb} MB y el máximo es 20 MB.`;
  }
  return null;
}

export interface ServicioCirugia {
  abreviatura: string;
  nombre: string;
  color: number;
}

export interface CirugiaColegiada {
  /** Acta: id de la programación. Página pública: la clave opaca de ese enlace. */
  id: string;
  /** Acta: id de la sala. Página pública: su nombre (no hay ids). */
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico | null;
  horaInicio: string;
  horaFin: string;
  duracionMin: number;
  estado: "propuesta" | "programada";
  cancelada: boolean;
  servicio: ServicioCirugia;
  paciente: string;
  nss: string | null;
  agregado: string | null;
  edad: number | null;
  diagnostico: string;
  diagnosticoCie10: string | null;
  procedimiento: string;
  procedimientoCie9: string | null;
  cirujano: string;
  sangre: Sangre | null;
  /** Solo en el acta (no en el enlace público): paciente hospitalizado y su cama. */
  cama: string | null;
}

export interface SalaTablero {
  id: string;
  nombre: string;
}

export interface TurnoTablero {
  turno: TurnoQuirurgico;
  inicio: string;
  fin: string;
}

export interface Lugar {
  sala: string | null;
  fecha: string | null;
  horaInicio: string | null;
  horaFin: string | null;
}

export interface CambioPosterior {
  /** La cirugía que cambió: id de la programación (acta) o su clave (página pública). */
  programacionId: string;
  tipo: string;
  en: string;
  motivo: string | null;
  por: string | null;
  /** Quién lo pidió, si vino de una solicitud aprobada (el que lo hizo, `por`, es quien la aprobó). */
  solicito: string | null;
  paciente: string;
  servicio: string | null;
  antes: Lugar | null;
  despues: Lugar | null;
}

export interface TableroSemana {
  desde: string;
  hasta: string;
  zona: string | null;
  salas: SalaTablero[];
  turnos: TurnoTablero[];
  cirugias: CirugiaColegiada[];
}

export interface DatosJunta {
  asistentes: { nombre: string; cargo: string | null; servicio: string | null }[];
  revision: {
    texto: string;
    responsable: string;
    paraFecha: string | null;
    cirugia: string | null;
    resultado: string;
  }[];
  compromisos: {
    responsable: string;
    servicio: string | null;
    texto: string;
    paraFecha: string | null;
    cirugia: string | null;
  }[];
  suspendidas: {
    paciente: string;
    operacion: string | null;
    servicio: string | null;
    fecha: string | null;
    causa: string | null;
    quePaso: string | null;
    aMano: boolean;
  }[];
}

export interface EncabezadoActa {
  unidad: string;
  zona: string | null;
  semana: string;
  desde: string;
  hasta: string;
  juntaEn: string;
  cerradaEn: string | null;
  moderador: { nombre: string; cargo: string | null; servicio: string | null };
}

export interface Acta {
  id: string;
  tipo: "acta" | "anexo";
  numero: string;
  generadaEn: string;
  encabezado: EncabezadoActa;
  /** Acta: el tablero como quedó al cerrar y lo de la junta. */
  tablero: TableroSemana | null;
  junta: DatosJunta | null;
  /** Anexo: los cambios posteriores que lleva y a qué acta pertenece. */
  cambios: CambioPosterior[];
  actaNumero: string | null;
  generadoPor: { nombre: string; cargo: string | null } | null;
  /** Acta de la mesa (1175): lo que se imprime desde que la colegiada se acomoda por bloques. */
  mesa: ActaMesa | null;
}

const txt = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : v == null ? null : String(v);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const TURNOS: readonly TurnoQuirurgico[] = ["matutino", "vespertino", "nocturno"];
const turnoDe = (v: unknown): TurnoQuirurgico | null =>
  (TURNOS as readonly unknown[]).includes(v) ? (v as TurnoQuirurgico) : null;

export function cirugiaDeLaBase(x: unknown): CirugiaColegiada {
  const c = obj(x);
  const s = obj(c.servicio);
  const sg = obj(c.sangre);
  const tipo = txt(sg.tipo);
  return {
    id: String(c.id ?? c.clave ?? ""),
    salaId: String(c.sala_id ?? c.sala ?? ""),
    fecha: String(c.fecha ?? ""),
    turno: turnoDe(c.turno),
    horaInicio: String(c.hora_inicio ?? ""),
    horaFin: String(c.hora_fin ?? ""),
    duracionMin: Number(c.duracion_min ?? 0),
    estado: c.estado === "propuesta" ? "propuesta" : "programada",
    cancelada: c.cancelada === true,
    servicio: {
      abreviatura: String(s.abreviatura ?? ""),
      nombre: String(s.nombre ?? ""),
      color: Number(s.color ?? 0),
    },
    paciente: String(c.paciente ?? ""),
    nss: txt(c.nss),
    agregado: txt(c.agregado),
    edad: typeof c.edad === "number" ? c.edad : null,
    diagnostico: String(c.diagnostico ?? ""),
    diagnosticoCie10: txt(c.diagnostico_cie10),
    procedimiento: String(c.procedimiento ?? ""),
    procedimientoCie9: txt(c.procedimiento_cie9),
    cirujano: String(c.cirujano ?? ""),
    sangre:
      sg.paquetes != null && tipo && esTipoSangre(tipo)
        ? { paquetes: Number(sg.paquetes), tipo }
        : null,
    cama: txt(obj(c.hospitalizado).cama),
  };
}

function lugarDeLaBase(v: unknown): Lugar | null {
  if (!v || typeof v !== "object") return null;
  const l = obj(v);
  return {
    sala: txt(l.sala),
    fecha: txt(l.fecha),
    horaInicio: txt(l.hora_inicio),
    horaFin: txt(l.hora_fin),
  };
}

export function cambioDeLaBase(x: unknown): CambioPosterior {
  const k = obj(x);
  return {
    programacionId: String(k.programacion_id ?? k.clave ?? ""),
    tipo: String(k.tipo ?? ""),
    en: String(k.en ?? ""),
    motivo: txt(k.motivo),
    por: txt(k.por),
    solicito: txt(k.solicito),
    paciente: String(k.paciente ?? ""),
    servicio: txt(k.servicio),
    antes: lugarDeLaBase(k.antes),
    despues: lugarDeLaBase(k.despues),
  };
}

export function tableroDeLaBase(x: unknown): TableroSemana {
  const t = obj(x);
  return {
    desde: String(t.desde ?? ""),
    hasta: String(t.hasta ?? ""),
    zona: txt(t.zona),
    // Página pública: solo el nombre de cada sala.
    salas: lista(t.salas).map((s) =>
      typeof s === "string"
        ? { id: s, nombre: s }
        : { id: String(obj(s).id), nombre: String(obj(s).nombre) },
    ),
    turnos: lista(t.turnos)
      .map((s) => ({
        turno: turnoDe(obj(s).turno),
        inicio: String(obj(s).inicio ?? ""),
        fin: String(obj(s).fin ?? ""),
      }))
      .filter((s): s is TurnoTablero => s.turno !== null),
    cirugias: lista(t.cirugias).map(cirugiaDeLaBase),
  };
}

function juntaDeLaBase(x: unknown): DatosJunta {
  const j = obj(x);
  return {
    asistentes: lista(j.asistentes).map((a) => ({
      nombre: String(obj(a).nombre ?? ""),
      cargo: txt(obj(a).cargo),
      servicio: txt(obj(a).servicio),
    })),
    revision: lista(j.revision).map((a) => ({
      texto: String(obj(a).texto ?? ""),
      responsable: String(obj(a).responsable ?? ""),
      paraFecha: txt(obj(a).para_fecha),
      cirugia: txt(obj(a).cirugia),
      resultado: String(obj(a).resultado ?? "pendiente"),
    })),
    compromisos: lista(j.compromisos).map((a) => ({
      responsable: String(obj(a).responsable ?? ""),
      servicio: txt(obj(a).servicio),
      texto: String(obj(a).texto ?? ""),
      paraFecha: txt(obj(a).para_fecha),
      cirugia: txt(obj(a).cirugia),
    })),
    suspendidas: lista(j.suspendidas).map((a) => ({
      paciente: String(obj(a).paciente ?? ""),
      operacion: txt(obj(a).operacion),
      servicio: txt(obj(a).servicio),
      fecha: txt(obj(a).fecha),
      causa: txt(obj(a).causa),
      quePaso: txt(obj(a).que_paso),
      aMano: obj(a).a_mano === true,
    })),
  };
}

/** Un acta o un anexo como lo da `app.acta_colegiada`. */
export function actaDeLaBase(datos: unknown): Acta {
  const a = obj(datos);
  const c = obj(a.contenido);
  const m = obj(c.moderador);
  const g = c.generado_por ? obj(c.generado_por) : null;
  return {
    id: String(a.id ?? ""),
    tipo: a.tipo === "anexo" ? "anexo" : "acta",
    numero: String(a.numero ?? ""),
    generadaEn: String(a.generada_en ?? ""),
    encabezado: {
      unidad: String(c.unidad ?? ""),
      zona: txt(c.zona),
      semana: String(c.semana ?? ""),
      desde: String(c.desde ?? ""),
      hasta: String(c.hasta ?? ""),
      juntaEn: String(c.junta_en ?? ""),
      cerradaEn: txt(c.cerrada_en),
      moderador: {
        nombre: String(m.nombre ?? ""),
        cargo: txt(m.cargo),
        servicio: txt(m.servicio),
      },
    },
    tablero: c.tablero ? tableroDeLaBase(c.tablero) : null,
    junta: c.junta ? juntaDeLaBase(c.junta) : null,
    cambios: lista(c.cambios).map(cambioDeLaBase),
    actaNumero: txt(c.acta_numero),
    generadoPor: g ? { nombre: String(g.nombre ?? ""), cargo: txt(g.cargo) } : null,
    mesa: a.tipo !== "anexo" && c.mesa ? actaMesaDeLaBase(c.mesa) : null,
  };
}

// ── Fechas y textos ────────────────────────────────────────────────────────────────────────────

/** «2026-12-14» → «14/12/2026». */
export function fechaNumerica(f: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : "";
}

/** «semana del lunes 14 al domingo 20 de diciembre de 2026». */
export function textoSemana(desde: string, hasta: string): string {
  if (!desde || !hasta) return "";
  const d = new Date(`${desde}T12:00:00Z`);
  const h = new Date(`${hasta}T12:00:00Z`);
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7);
  const ini = `${DIAS_SEMANA[d.getUTCDay()]} ${d.getUTCDate()}${mismoMes ? "" : ` de ${MESES[d.getUTCMonth()]}`}`;
  return `semana del ${ini} al ${DIAS_SEMANA[h.getUTCDay()]} ${h.getUTCDate()} de ${MESES[h.getUTCMonth()]} de ${h.getUTCFullYear()}`;
}

/** «14 al 20 dic» · «28 dic al 3 ene»: para elegir la semana. */
export function semanaCorta(desde: string, hasta: string): string {
  const dia = (f: string) => Number(f.slice(8, 10));
  const mes = (f: string) => MESES[Number(f.slice(5, 7)) - 1]?.slice(0, 3) ?? "";
  const ini = mes(desde) === mes(hasta) ? dia(desde) : `${dia(desde)} ${mes(desde)}`;
  return `${ini} al ${dia(hasta)} ${mes(hasta)}`;
}

/** Un instante en la hora de la unidad: «jueves 10 de diciembre de 2026, 13:42». */
export function momentoLargo(instante: string, zona: string): string {
  if (!instante) return "";
  const p = paredEn(new Date(instante), zona);
  return `${fechaLarga(p.slice(0, 10))} de ${p.slice(0, 4)}, ${p.slice(11, 16)}`;
}

/** «el martes 15 a las 10:30». */
export function momentoCorto(instante: string, zona: string): string {
  if (!instante) return "";
  const p = paredEn(new Date(instante), zona);
  const f = p.slice(0, 10);
  return `el ${DIAS_SEMANA[diaSemana(f)]} ${Number(f.slice(8, 10))} a las ${p.slice(11, 16)}`;
}

/** Los días que cubre (inclusivo). */
export function diasDelRango(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  for (let f = desde; f && f <= hasta && dias.length < 31; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}

/** Qué cambió: «pasó de Sala 1 a Sala 2 y de las 09:00 a las 10:00», «se canceló»… */
export function queCambio(k: CambioPosterior): string {
  if (k.tipo === "cancelada" || k.tipo === "desprogramada") return "se canceló";
  if (k.tipo === "suspendida") return "se suspendió";
  if (k.tipo === "programada" && !k.antes) return "se agregó después de la autorización";
  if (!k.antes || !k.despues) return "cambió";
  const partes: string[] = [];
  if (k.antes.fecha !== k.despues.fecha && k.antes.fecha && k.despues.fecha)
    partes.push(
      `del ${DIAS_SEMANA[diaSemana(k.antes.fecha)]} ${Number(k.antes.fecha.slice(8))} al ${DIAS_SEMANA[diaSemana(k.despues.fecha)]} ${Number(k.despues.fecha.slice(8))}`,
    );
  if (k.antes.sala !== k.despues.sala) partes.push(`de ${k.antes.sala} a ${k.despues.sala}`);
  if (k.antes.horaInicio !== k.despues.horaInicio)
    partes.push(`de las ${k.antes.horaInicio} a las ${k.despues.horaInicio}`);
  if (!partes.length) return "cambió de lugar";
  return `pasó ${partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0]}`;
}

/** «Cambió el martes 15 a las 10:30: pasó de Sala 1 a Sala 2 y de las 09:00 a las 10:00». */
export function textoCambio(k: CambioPosterior, zona: string): string {
  return `Cambió ${momentoCorto(k.en, zona) || "después de la autorización"}: ${queCambio(k)}`;
}

export function textoTurno(t: TurnoQuirurgico | null): string {
  return t ? NOMBRE_TURNO[t] : "Fuera de turno";
}

/** «2 paquetes O−», «1 paquete sin tipificar», «No requiere». */
export function textoSangreLargo(s: Sangre | null): string {
  if (!s) return "No requiere";
  return `${s.paquetes} paquete${s.paquetes === 1 ? "" : "s"} ${
    s.tipo === "sin_tipificar" ? "sin tipificar" : tipoVisible(s.tipo)
  }`;
}

/** Apellidos (para el tablero compacto): «Paciente Prueba Once» → «Prueba Once». */
export function apellidos(nombre: string): string {
  const p = nombre.trim().split(/\s+/);
  return p.length > 2 ? p.slice(-2).join(" ") : p.slice(-1).join(" ");
}

// ── Tablero por día, sala y turno ─────────────────────────────────────────────────────────────

export interface DiaTablero {
  fecha: string;
  titulo: string;
  salas: {
    sala: SalaTablero;
    turnos: { turno: TurnoQuirurgico | null; cirugias: CirugiaColegiada[] }[];
  }[];
  total: number;
}

/** El tablero de la semana día por día, sala por sala y turno por turno (solo lo que tiene algo). */
export function tableroPorDia(t: TableroSemana): DiaTablero[] {
  return diasDelRango(t.desde, t.hasta).map((fecha) => {
    const delDia = t.cirugias.filter((c) => c.fecha === fecha);
    const salas = t.salas
      .map((sala) => {
        const deSala = delDia.filter((c) => c.salaId === sala.id);
        const turnos = [...TURNOS, null]
          .map((turno) => ({
            turno,
            cirugias: deSala
              .filter((c) => c.turno === turno)
              .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
          }))
          .filter((x) => x.cirugias.length);
        return { sala, turnos };
      })
      .filter((s) => s.turnos.length);
    return { fecha, titulo: mayuscula(fechaLarga(fecha)), salas, total: delDia.length };
  });
}

// ── Página pública: datos para copiar ─────────────────────────────────────────────────────────

export interface DatoCopiable {
  etiqueta: string;
  valor: string;
  /** Lo que lleva su botón, si no es lo mismo que se ve. */
  copia?: string;
  detalle?: string;
}

/** Lo que se copia de una cirugía, en el orden de la captura (especificación §6.7). */
export function datosParaCopiar(c: CirugiaColegiada, sala: string): DatoCopiable[] {
  const f = fechaNumerica(c.fecha);
  return [
    { etiqueta: "Nombre completo", valor: c.paciente },
    { etiqueta: "NSS", valor: c.nss ?? "", copia: afiliacionParaCopiar(c.nss) },
    { etiqueta: "Agregado", valor: c.agregado ?? "" },
    { etiqueta: "Edad", valor: c.edad != null ? String(c.edad) : "", detalle: "años" },
    { etiqueta: "Diagnóstico", valor: c.diagnostico },
    { etiqueta: "Código CIE-10", valor: c.diagnosticoCie10 ?? "" },
    { etiqueta: "Operación", valor: c.procedimiento },
    { etiqueta: "Código CIE-9", valor: c.procedimientoCie9 ?? "" },
    { etiqueta: "Cirujano", valor: c.cirujano },
    { etiqueta: "Sala", valor: sala },
    {
      etiqueta: "Fecha",
      valor: f,
      detalle: c.fecha ? mayuscula(DIAS_SEMANA[diaSemana(c.fecha)]) : "",
    },
    {
      etiqueta: "Hora",
      valor: c.horaInicio,
      detalle: c.horaFin ? `Termina ${c.horaFin}, estimado` : undefined,
    },
    {
      etiqueta: "Duración",
      valor: `${c.duracionMin} min`,
      detalle: duracionLarga(c.duracionMin),
    },
    {
      etiqueta: "Sangre",
      valor: textoSangreLargo(c.sangre),
      detalle: c.sangre
        ? c.sangre.tipo === "sin_tipificar"
          ? "Tipo pendiente"
          : "Paquetes globulares"
        : undefined,
    },
  ];
}

/** «Copiar todo»: un dato por renglón. */
export function textoCopiarTodo(datos: readonly DatoCopiable[]): string {
  return datos.map((d) => `${d.etiqueta}: ${d.valor}`).join("\n");
}

/**
 * Huella de lo que se captura de una cirugía: si cambia después de palomearla, «Revisar». La
 * palomita «Ya lo capturé» se guarda solo en el equipo.
 */
export function huellaCaptura(c: CirugiaColegiada): string {
  return [
    c.paciente,
    c.nss,
    c.agregado,
    c.edad,
    c.diagnostico,
    c.diagnosticoCie10,
    c.procedimiento,
    c.procedimientoCie9,
    c.cirujano,
    c.salaId,
    c.fecha,
    c.horaInicio,
    c.duracionMin,
    c.sangre ? `${c.sangre.paquetes}${c.sangre.tipo}` : "",
    c.cancelada ? 1 : 0,
  ].join("|");
}

export type EstadoCaptura = "" | "ok" | "revisar";

export function estadoCaptura(
  c: CirugiaColegiada,
  capturadas: Readonly<Record<string, string>>,
): EstadoCaptura {
  const h = capturadas[c.id];
  if (!h) return "";
  return h === huellaCaptura(c) ? "ok" : "revisar";
}

/** Una semana autorizada, como se ve en la página pública. */
export interface SemanaPublica {
  unidad: string;
  zona: string;
  desde: string;
  hasta: string;
  autorizadaEn: string;
  autorizadaPor: string | null;
  caducaEn: string;
  salas: SalaTablero[];
  turnos: TurnoTablero[];
  cirugias: CirugiaColegiada[];
  cambios: CambioPosterior[];
}

/**
 * Lo que llega de la página pública (`app.programacion_publica`, ya validado el token). `huella`: con qué se
 * compara lo que se enseña; `faltanMs`: hasta que termina la primera semana.
 */
export type ProgramacionPublica =
  | { estado: "no_disponible" | "espera" }
  | { estado: "sin_autorizar"; huella: string }
  | { estado: "publicada"; huella: string; faltanMs: number; semanas: SemanaPublica[] };

export function programacionPublicaDeLaBase(datos: unknown): ProgramacionPublica {
  const d = obj(datos);
  const huella = String(d.huella ?? "");
  const zona = txt(d.zona);
  // Sin la zona del hospital no se enseña ninguna hora: no se supone una.
  if (d.estado === "publicada" && zona)
    return {
      estado: "publicada",
      huella,
      faltanMs: Math.max(0, Number(d.faltan_ms) || 0),
      semanas: lista(d.semanas).map((x) => {
        const s = obj(x);
        const t = tableroDeLaBase(s);
        return {
          unidad: String(d.unidad ?? ""),
          desde: t.desde,
          hasta: t.hasta,
          zona,
          autorizadaEn: String(s.autorizada_en ?? ""),
          autorizadaPor: txt(s.autorizada_por),
          caducaEn: String(s.caduca_en ?? ""),
          salas: t.salas,
          turnos: t.turnos,
          // Nada de cama en el enlace público aunque la base la mandara.
          cirugias: t.cirugias.map((c) => ({ ...c, cama: null })),
          cambios: lista(s.cambios).map(cambioDeLaBase),
        };
      }),
    };
  if (d.estado === "sin_autorizar") return { estado: "sin_autorizar", huella };
  if (d.estado === "espera") return { estado: "espera" };
  return { estado: "no_disponible" };
}

/** La página pública del enlace (sin sesión): `/programacion/<token>`. */
export const RUTA_PROGRAMACION_PUBLICA = "/programacion";

export function esRutaProgramacionPublica(ruta: string): boolean {
  return ruta === RUTA_PROGRAMACION_PUBLICA || ruta.startsWith(`${RUTA_PROGRAMACION_PUBLICA}/`);
}

/** Forma del token del enlace público: 32 bytes en base64url sin relleno. */
export const TOKEN_ENLACE = /^[A-Za-z0-9_-]{43}$/;
