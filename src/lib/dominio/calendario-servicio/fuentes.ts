/**
 * Fuentes del Calendario del servicio: cada una convierte un dato que YA existe (programación de
 * Quirófano, suspensiones, urgencias, guardia, salidas del piso, ausentismos, juntas de la
 * colegiada, festivos, plazos de la consulta externa, fin de rotación) en `EventoCalendario[]`.
 * Las formas de entrada son estructurales (lo mínimo que se usa), para que la regla no dependa de
 * la lectura. Puras: sin red ni zona del navegador.
 *
 * La Agenda del servicio, cuando exista, será otra función como estas (sesiones, clases, juntas de
 * jefes) y su lista se agrega a `juntarEventos`.
 */
import { RUTA_GUARDIAS } from "@/lib/navegacion/configuracion";
import {
  RUTA_CIERRE,
  RUTA_QUIROFANO,
  RUTA_QUIROFANO_COLEGIADA,
  RUTA_RESUMEN_PISO,
} from "@/lib/navegacion/bloques";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { textoAusencia } from "../plantilla";
import { diaSemanaIso, fechaLarga, MESES, mayuscula, sumarDias } from "../quirofano/dia";
import { sumarDiasHabiles } from "../quirofano/dias-habiles";
import {
  DIAS_TIRA,
  MINUTOS_URGENCIA_SIN_CIERRE,
  minutoDe,
  textoHora,
  type EstadoEvento,
  type EventoCalendario,
} from "./evento";

export const RUTA_GUARDIAS_JEFE = RUTA_GUARDIAS;
export const RUTA_PERSONAS = RUTA_PARTE.personas;

export const rutaDiaQuirofano = (fecha: string) => `${RUTA_QUIROFANO}?vista=dia&fecha=${fecha}`;
/** Lo que dice la burbuja de una cirugía que no tiene procedimiento anotado en ningún lado. */
export const SIN_PROCEDIMIENTO = "Procedimiento sin anotar";

/** La ficha del paciente en Piso. */
export const rutaFicha = (estanciaId: string) => `/censo/${estanciaId}`;

/**
 * El nombre del procedimiento (1137, decisión de Ángel: «el respaldo es el nombre oficial del
 * código, nunca la lista del servicio»): el texto (complemento) si lo hay; si no, el nombre oficial
 * CIE-9-MC de su código; si solo tiene la entrada de la lista del servicio, el oficial del código de
 * esa entrada y, solo si la entrada no tiene código, su nombre como último recurso. La misma regla
 * que app.procedimiento_de_cirugia. Vacío si no hay nada.
 */
export function nombreProcedimiento(p: {
  texto?: string | null;
  /** Nombre oficial CIE-9-MC del código guardado. */
  cie9?: string | null;
  /** Nombre oficial CIE-9-MC del código de su entrada de la lista del servicio. */
  cie9Lista?: string | null;
  /** Nombre de la entrada de la lista del servicio (último recurso). */
  catalogo?: string | null;
}): string {
  for (const x of [p.texto, p.cie9, p.cie9Lista, p.catalogo]) if (x && x.trim()) return x.trim();
  return "";
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «17 al 19 dic», «22 dic al 2 ene» o «jueves 17». */
export function textoRango(desde: string, hasta: string): string {
  if (desde === hasta) return mayuscula(fechaLarga(desde));
  const [, ma, da] = desde.split("-").map(Number);
  const [, mb, db] = hasta.split("-").map(Number);
  const mes = (m: number) => MESES[m - 1].slice(0, 3);
  return ma === mb ? `${da} al ${db} ${mes(mb)}` : `${da} ${mes(ma)} al ${db} ${mes(mb)}`;
}

/** «Hoy», «Mañana» o «Viernes 18». */
function nombreDia(fecha: string, hoy: string): string {
  if (fecha === hoy) return "Hoy";
  if (fecha === sumarDias(hoy, 1)) return "Mañana";
  return mayuscula(fechaLarga(fecha).replace(/ de \S+$/, ""));
}

// ── Cirugías (app.tablero_servicio) ─────────────────────────────────────────────────────────────

export interface CirugiaFuente {
  id: string;
  cirugia_id: string;
  sala: string;
  sala_propia: boolean;
  fecha: string;
  inicio_min: number;
  duracion_min: number;
  estado: "programada" | "propuesta" | "realizada";
  origen: "piso" | "externa" | "urgencia";
  paciente: string;
  procedimiento: string;
  cirujano_id: string | null;
  cirujano: string;
  cama: string | null;
  material: { nombre: string; estado: string } | null;
}

export interface AusenciaFuente {
  id?: string;
  personal_id: string;
  desde: string;
  hasta: string;
  /** null: quien mira no puede saber el motivo (0270). */
  tipo: string | null;
}

const ESTADO_CIRUGIA: Record<"realizada" | "programada" | "tentativa", string> = {
  realizada: "Realizada",
  programada: "Por operar",
  tentativa: "Tentativa",
};

function quien(c: { cama: string | null; origen: string; paciente: string }): string {
  if (c.cama) return `Cama ${c.cama} · ${c.paciente}`;
  return c.origen === "externa" ? `Consulta externa · ${c.paciente}` : c.paciente;
}

/**
 * Las cirugías de hoy, una por una (por sala y hora), y las de los próximos días resumidas por día
 * («5 cx», liberadas, tentativas o, mañana, sin liberar). `publicados`: días con la programación
 * oficial ya liberada (al liberar, la base publica el día de cada servicio).
 */
export function eventosDeCirugias(e: {
  cirugias: readonly CirugiaFuente[];
  hoy: string;
  publicados: ReadonlySet<string>;
  dias?: number;
}): EventoCalendario[] {
  const { hoy, publicados } = e;
  const ultimo = sumarDias(hoy, e.dias ?? DIAS_TIRA);
  const out: EventoCalendario[] = [];
  for (const c of e.cirugias) {
    if (c.fecha !== hoy) continue;
    const estado: keyof typeof ESTADO_CIRUGIA =
      c.estado === "realizada"
        ? "realizada"
        : c.estado === "programada" && publicados.has(hoy)
          ? "programada"
          : "tentativa";
    const fin = c.inicio_min + Math.max(15, c.duracion_min);
    const lugar = `${c.sala_propia ? c.sala : `Colegiada · ${c.sala}`} · ${textoHora(c.inicio_min)}–${textoHora(fin)}`;
    const cama = c.cama ?? (c.origen === "externa" ? "Ext." : "—");
    out.push({
      id: `cx:${c.id}`,
      tipo: "cirugia",
      origen: "quirofano",
      dia: c.fecha,
      hasta: c.fecha,
      hora: { inicio: c.inicio_min, fin },
      estado,
      etiqueta: `${textoHora(c.inicio_min)} ${cama}`,
      rotulo: `${textoHora(c.inicio_min)} · ${c.procedimiento || SIN_PROCEDIMIENTO} · ${ESTADO_CIRUGIA[estado]} · ${quien(c)}`,
      carril: c.sala_propia ? "sala" : "colegiada",
      sala: c.sala,
      burbuja: {
        rotulo: ESTADO_CIRUGIA[estado],
        lugar,
        titulo: c.procedimiento || SIN_PROCEDIMIENTO,
        lineas: [quien(c), c.cirujano].filter(Boolean),
        nota:
          c.material && c.material.estado === "sin_existencia"
            ? { rotulo: "Material", texto: `${c.material.nombre} sin existencia`, tono: "naranja" }
            : null,
      },
      enlace: { href: rutaDiaQuirofano(c.fecha), texto: "Abrir en Quirófano" },
    });
  }
  // Próximos días: un resumen por día.
  const porDia = new Map<string, CirugiaFuente[]>();
  for (const c of e.cirugias)
    if (c.fecha > hoy && c.fecha <= ultimo)
      porDia.set(c.fecha, [...(porDia.get(c.fecha) ?? []), c]);
  for (const [fecha, lista] of porDia) {
    const manana = fecha === sumarDias(hoy, 1);
    const estado: EstadoEvento = publicados.has(fecha)
      ? "publicada"
      : manana
        ? "sin_publicar"
        : "tentativa";
    const salas = new Map<string, number>();
    for (const c of lista) {
      const s = c.sala_propia ? c.sala : `Colegiada ${c.sala}`;
      salas.set(s, (salas.get(s) ?? 0) + 1);
    }
    const n = lista.length;
    const rotulo = { publicada: "Liberada", sin_publicar: "Sin liberar", tentativa: "Tentativa" }[
      estado as "publicada" | "sin_publicar" | "tentativa"
    ];
    out.push({
      id: `cxdia:${fecha}`,
      tipo: "cirugias_del_dia",
      origen: "quirofano",
      dia: fecha,
      hasta: fecha,
      hora: null,
      estado,
      etiqueta: `${n} cx`,
      rotulo: `${nombreDia(fecha, hoy)}: ${plural(n, "cirugía", "cirugías")}, ${rotulo.toLowerCase()}`,
      fila: "cirugias",
      burbuja: {
        rotulo,
        lugar: [nombreDia(fecha, hoy), ...[...salas].map(([s, k]) => `${s}: ${k}`)].join(" · "),
        titulo: plural(n, "cirugía", "cirugías"),
        // Qué se opera ese día, una por renglón y en orden de hora (Ángel, 18 dic).
        lineas: [
          ...[...lista]
            .sort((a, b) => a.inicio_min - b.inicio_min)
            .map(
              (c) =>
                `${textoHora(c.inicio_min)} · ${c.procedimiento || SIN_PROCEDIMIENTO} · ${quien(c)}`,
            ),
          ...(estado === "tentativa" ? ["Se libera el día hábil anterior"] : []),
        ],
      },
      enlace: { href: rutaDiaQuirofano(fecha), texto: "Abrir en Quirófano" },
    });
  }
  return out;
}

/** Avisos de la tira: material sin existencia, un aviso por día (próximos días). */
export function avisosDeMaterial(e: {
  cirugias: readonly CirugiaFuente[];
  hoy: string;
  dias?: number;
}): EventoCalendario[] {
  const ultimo = sumarDias(e.hoy, e.dias ?? DIAS_TIRA);
  const porDia = new Map<string, CirugiaFuente[]>();
  for (const c of e.cirugias)
    if (c.fecha > e.hoy && c.fecha <= ultimo && c.material?.estado === "sin_existencia")
      porDia.set(c.fecha, [...(porDia.get(c.fecha) ?? []), c]);
  return [...porDia].map(([fecha, lista]) => ({
    id: `aviso-material:${fecha}`,
    tipo: "aviso" as const,
    origen: "quirofano" as const,
    dia: fecha,
    hasta: fecha,
    hora: null,
    estado: "alerta" as const,
    etiqueta: "Material",
    rotulo: `${nombreDia(fecha, e.hoy)}: ${plural(lista.length, "cirugía", "cirugías")} con material sin existencia`,
    fila: "avisos" as const,
    burbuja: {
      rotulo: "Aviso",
      lugar: nombreDia(fecha, e.hoy),
      titulo:
        lista.length === 1
          ? `${lista[0].material?.nombre ?? "Material"} sin existencia`
          : `${lista.length} cirugías con material sin existencia`,
      lineas: lista.map(
        (c) => `${c.sala} · ${textoHora(c.inicio_min)} · ${quien(c)} · ${c.material?.nombre ?? ""}`,
      ),
    },
    enlace: { href: rutaDiaQuirofano(fecha), texto: "Abrir en Quirófano" },
  }));
}

/**
 * Choque ausente-con-cirugía: un cirujano con una ausencia que cubre el día de una cirugía suya
 * (hoy o en la tira). Un aviso por día con la lista.
 */
export function avisosDeChoque(e: {
  cirugias: readonly CirugiaFuente[];
  ausencias: readonly AusenciaFuente[];
  hoy: string;
  dias?: number;
}): EventoCalendario[] {
  const ultimo = sumarDias(e.hoy, e.dias ?? DIAS_TIRA);
  const porDia = new Map<string, { c: CirugiaFuente }[]>();
  for (const c of e.cirugias) {
    if (c.fecha < e.hoy || c.fecha > ultimo || !c.cirujano_id || c.estado === "realizada") continue;
    const a = e.ausencias.find(
      (x) => x.personal_id === c.cirujano_id && x.desde <= c.fecha && c.fecha <= x.hasta,
    );
    if (a) porDia.set(c.fecha, [...(porDia.get(c.fecha) ?? []), { c }]);
  }
  return [...porDia].map(([fecha, lista]) => {
    const cirujanos = [...new Set(lista.map((x) => x.c.cirujano))];
    return {
      id: `aviso-ausente:${fecha}`,
      tipo: "aviso" as const,
      origen: "quirofano" as const,
      dia: fecha,
      hasta: fecha,
      hora: null,
      estado: "alerta" as const,
      etiqueta: "Ausente",
      rotulo: `${nombreDia(fecha, e.hoy)}: cirujano ausente con ${plural(lista.length, "cirugía", "cirugías")}`,
      carril: fecha === e.hoy ? ("todo_el_dia" as const) : undefined,
      fila: "avisos" as const,
      burbuja: {
        rotulo: "Aviso",
        lugar: nombreDia(fecha, e.hoy),
        titulo:
          cirujanos.length === 1
            ? `${cirujanos[0]} estará ausente y tiene ${plural(lista.length, "cirugía", "cirugías")}`
            : `${cirujanos.length} cirujanos ausentes con cirugías`,
        lineas: lista.map(
          (x) =>
            `${x.c.sala} · ${textoHora(x.c.inicio_min)} · ${x.c.procedimiento} · ${quien(x.c)}`,
        ),
        nota: { rotulo: "Choque", texto: "Cambia de cirujano o mueve de día", tono: "naranja" },
      },
      enlace: { href: rutaDiaQuirofano(fecha), texto: "Abrir en Quirófano" },
    };
  });
}

// ── Suspendidas y canceladas (cirugia_suspensiones) ────────────────────────────────────────────

export interface SuspensionFuente {
  id: string;
  cirugia_id: string;
  tipo: "suspendida" | "cancelada";
  /** Texto de la causa oficial. */
  causa: string;
  detalle: string | null;
  /** Día en que iba a operarse (la programación que se liberó) o, sin ella, el día del registro. */
  fecha: string;
  /** «HH:MM» de inicio y fin de la programación liberada; null en una urgencia. */
  inicio: string | null;
  fin: string | null;
  sala: string | null;
  paciente: string;
  procedimiento: string;
  cama: string | null;
  registrada_en: string;
}

/** Tachadas en su día (en «Hoy», en su sala y a su hora). Las de días anteriores no se pintan. */
export function eventosDeSuspensiones(
  lista: readonly SuspensionFuente[],
  hoy: string,
): EventoCalendario[] {
  return lista
    .filter((s) => s.fecha >= hoy)
    .map((s) => {
      const ini = s.inicio ? minutoDe(s.inicio) : null;
      const fin = s.fin ? minutoDe(s.fin) : null;
      const hora = ini !== null ? { inicio: ini, fin: Math.max(ini + 15, fin ?? ini + 60) } : null;
      const nombre = s.tipo === "suspendida" ? "Suspendida" : "Cancelada";
      return {
        id: `susp:${s.id}`,
        tipo: "cirugia" as const,
        origen: "quirofano" as const,
        dia: s.fecha,
        hasta: s.fecha,
        hora,
        estado: s.tipo,
        tachado: true,
        etiqueta: `${hora ? textoHora(hora.inicio) : ""} ${s.cama ?? ""}`.trim() || nombre,
        rotulo: `${nombre}: ${s.procedimiento || SIN_PROCEDIMIENTO} · ${quien({ ...s, origen: "piso" })}`,
        carril: hora && s.sala ? ("sala" as const) : ("todo_el_dia" as const),
        sala: s.sala ?? undefined,
        burbuja: {
          rotulo: nombre,
          lugar: [s.sala, hora ? `${textoHora(hora.inicio)}–${textoHora(hora.fin)}` : null]
            .filter(Boolean)
            .join(" · "),
          titulo: s.procedimiento || SIN_PROCEDIMIENTO,
          lineas: [quien({ ...s, origen: "piso" })],
          nota: { rotulo: "Motivo", texto: [s.causa, s.detalle].filter(Boolean).join(" · ") },
        },
        enlace: { href: rutaDiaQuirofano(s.fecha), texto: "Abrir en Quirófano" },
      };
    });
}

// ── Urgencias de la guardia ─────────────────────────────────────────────────────────────────────

export interface UrgenciaFuente {
  id: string;
  cirugiaId: string;
  estado: string;
  /** Hora de pared de la entrada y del cierre en la zona de la unidad («AAAA-MM-DDTHH:MM…»). */
  entrada: string;
  cierre: string | null;
  paciente: string;
  cama: string | null;
  procedimiento: string | null;
  cirujano: string | null;
}

export function eventosDeUrgencias(
  lista: readonly UrgenciaFuente[],
  hoy: string,
): EventoCalendario[] {
  return lista
    .filter((u) => u.entrada.slice(0, 10) === hoy && u.estado !== "cancelada")
    .map((u) => {
      const ini = minutoDe(u.entrada) ?? 0;
      const cierreMin = u.cierre && u.cierre.slice(0, 10) === hoy ? minutoDe(u.cierre) : null;
      const fin = Math.max(ini + 15, cierreMin ?? ini + MINUTOS_URGENCIA_SIN_CIERRE);
      const cerrada = u.estado === "realizada";
      const titulo = u.procedimiento || "Cirugía de urgencia";
      return {
        id: `urg:${u.id}`,
        tipo: "urgencia" as const,
        origen: "quirofano" as const,
        dia: hoy,
        hasta: hoy,
        hora: { inicio: ini, fin },
        estado: cerrada ? ("realizada" as const) : ("urgencia" as const),
        etiqueta: `${textoHora(ini)} ${u.cama ?? "Urg."}`,
        rotulo: `${textoHora(ini)} · urgencia · ${titulo} · ${cerrada ? "cerrada" : "sin cerrar"}`,
        carril: "urgencias" as const,
        burbuja: {
          rotulo: cerrada ? "Urgencia cerrada" : "Urgencia sin cerrar",
          lugar: `Urgencias · entró ${textoHora(ini)}`,
          titulo,
          lineas: [
            u.cama ? `Cama ${u.cama} · ${u.paciente}` : u.paciente,
            u.cirujano ?? "",
            cerrada ? "" : "Falta su cierre",
          ].filter(Boolean),
        },
        enlace: cerrada
          ? { href: rutaDiaQuirofano(hoy), texto: "Abrir en Quirófano" }
          : { href: `${RUTA_CIERRE}/${u.cirugiaId}`, texto: "Abrir en Quirófano" },
      };
    });
}

// ── Guardia ─────────────────────────────────────────────────────────────────────────────────────

export interface GuardiaFuente {
  nombre: string;
  cubren: { nombre: string; grado: string | null }[];
  /** Quien falta; el motivo solo llega al jefe (o a la propia persona). */
  faltan: { nombre: string; grado: string | null; motivo: string | null }[];
}

const conGrado = (p: { nombre: string; grado: string | null }) =>
  p.grado ? `${p.nombre} (${p.grado})` : p.nombre;

/** La guardia de hoy y, si se debe, la guardia sin entregar: todo el día. */
export function eventosDeGuardia(e: {
  hoy: string;
  guardia: GuardiaFuente | null;
  sinEntregar: { guardia: string | null; tarde: boolean; roja: boolean } | null;
}): EventoCalendario[] {
  const out: EventoCalendario[] = [];
  const g = e.guardia;
  if (g) {
    const total = g.cubren.length + g.faltan.length;
    out.push({
      id: `guardia:${e.hoy}`,
      tipo: "guardia",
      origen: "guardias",
      dia: e.hoy,
      hasta: e.hoy,
      hora: null,
      estado: "guardia",
      etiqueta: `Guardia ${g.nombre} · ${g.cubren.length} de ${total}`,
      rotulo: `Guardia ${g.nombre} de hoy, ${g.cubren.length} de ${total}`,
      carril: "todo_el_dia",
      burbuja: {
        rotulo: "Guardia de hoy",
        lugar: "07:00 a 07:00 de mañana",
        titulo: `Guardia ${g.nombre} · ${g.cubren.length} de ${total}`,
        lineas: [g.cubren.length ? g.cubren.map(conGrado).join(", ") : "Nadie la cubre"],
        nota: g.faltan.length
          ? {
              rotulo: g.faltan.length === 1 ? "Falta" : "Faltan",
              texto: g.faltan
                .map((f) => `${conGrado(f)} · ${textoAusencia(f.motivo).toLowerCase()}`)
                .join("; "),
              tono: "naranja",
            }
          : null,
        soloTu: g.faltan.some((f) => f.motivo),
      },
      enlace: { href: RUTA_GUARDIAS_JEFE, texto: "Abrir en Guardias" },
    });
  }
  const s = e.sinEntregar;
  if (s) {
    const nombre = s.guardia ? `Guardia ${s.guardia}` : "La guardia";
    out.push({
      id: `sin-entregar:${e.hoy}`,
      tipo: "guardia_sin_entregar",
      origen: "piso",
      dia: e.hoy,
      hasta: e.hoy,
      hora: null,
      estado: s.roja ? "alerta" : "guardia",
      etiqueta: `${nombre} sin entregar`,
      rotulo: `${nombre} sin entregar${s.tarde ? ", ya pasó la hora de corte" : ""}`,
      carril: "todo_el_dia",
      burbuja: {
        rotulo: "Sin entregar",
        lugar: s.tarde ? "pasó la hora de corte" : "antes de la hora de corte",
        titulo: `${nombre} no ha entregado`,
        lineas: [s.roja ? "La debe la guardia que salió" : "Sin residentes: la cierras tú"],
      },
      enlace: { href: RUTA_RESUMEN_PISO, texto: "Abrir en Piso" },
    });
  }
  return out;
}

// ── Salen hoy (app.hoy_en_el_piso) ──────────────────────────────────────────────────────────────

export interface SalidasFuente {
  por_egresar: { estancia_id: string; nombre: string; cama: string | null }[];
  prealtas: { estancia_id: string; nombre: string; cama: string | null }[];
  altas_detenidas: {
    estancia_id: string;
    nombre: string;
    cama: string | null;
    causa: string | null;
  }[];
}

export function eventosDeSalidas(s: SalidasFuente | null, hoy: string): EventoCalendario[] {
  if (!s) return [];
  const pieza = (
    x: { estancia_id: string; nombre: string; cama: string | null },
    estado: "alta" | "prealta" | "detenida",
    nota: { rotulo: string; texto: string; tono?: "naranja" } | null,
  ): EventoCalendario => {
    const rot = { alta: "Alta hoy", prealta: "Prealta", detenida: "Alta detenida" }[estado];
    const cama = x.cama ?? "sin cama";
    return {
      id: `salida:${estado}:${x.estancia_id}`,
      tipo: "salida",
      origen: "piso",
      dia: hoy,
      hasta: hoy,
      hora: null,
      estado,
      etiqueta: estado === "alta" ? cama : `${estado} ${cama}`,
      rotulo: `${rot}: cama ${cama}, ${x.nombre}`,
      carril: "salen",
      burbuja: { rotulo: rot, lugar: `Cama ${cama}`, titulo: x.nombre, lineas: [], nota },
      enlace: { href: rutaFicha(x.estancia_id), texto: "Abrir en Piso" },
    };
  };
  return [
    ...s.por_egresar.map((x) => pieza(x, "alta", null)),
    ...s.prealtas.map((x) => pieza(x, "prealta", null)),
    ...s.altas_detenidas.map((x) =>
      pieza(x, "detenida", x.causa ? { rotulo: "Causa", texto: x.causa, tono: "naranja" } : null),
    ),
  ];
}

// ── Ausencias (ausentismos) y fin de rotación ───────────────────────────────────────────────────

export interface PersonaFuente {
  id: string;
  nombre: string;
  tipo: string;
  grado?: string | null;
  rotante?: boolean;
  finRotacion?: string | null;
  ausencias: { id: string; tipo: string; desde: string; hasta: string }[];
}

/**
 * Ausencias de los médicos (jefe y de base) que tocan de hoy al fin de la tira: una barra por
 * ausencia. Las de residentes no van aquí: se ven en la guardia («Falta»). El motivo solo lo ve
 * el jefe (esta pantalla es suya).
 */
export function eventosDeAusencias(e: {
  personas: readonly PersonaFuente[];
  hoy: string;
  cirugias?: readonly CirugiaFuente[];
  dias?: number;
}): EventoCalendario[] {
  const ultimo = sumarDias(e.hoy, e.dias ?? DIAS_TIRA);
  const out: EventoCalendario[] = [];
  for (const p of e.personas) {
    if (p.tipo === "residente") continue;
    for (const a of p.ausencias) {
      if (a.hasta < e.hoy || a.desde > ultimo) continue;
      const suyas = (e.cirugias ?? []).filter(
        (c) =>
          c.cirujano_id === p.id &&
          c.estado !== "realizada" &&
          a.desde <= c.fecha &&
          c.fecha <= a.hasta,
      ).length;
      const motivo = textoAusencia(a.tipo);
      out.push({
        id: `ausencia:${a.id}`,
        tipo: "ausencia",
        origen: "administrativo",
        dia: a.desde,
        hasta: a.hasta,
        hora: null,
        estado: "ausencia",
        etiqueta: `${p.nombre} · ${motivo.toLowerCase()}`,
        rotulo: `${p.nombre} ausente, ${textoRango(a.desde, a.hasta)}`,
        carril: "todo_el_dia",
        fila: "eventos",
        burbuja: {
          rotulo: "Ausencia",
          lugar: textoRango(a.desde, a.hasta),
          titulo: `${p.nombre} ausente`,
          lineas: [
            suyas
              ? `Tiene ${plural(suyas, "cirugía", "cirugías")} esos días`
              : "No tiene cirugías esos días",
          ],
          nota: { rotulo: "Motivo", texto: motivo },
          soloTu: true,
        },
        enlace: { href: RUTA_PERSONAS, texto: "Abrir en Administrativo" },
      });
    }
  }
  return out;
}

export function eventosDeFinRotacion(e: {
  personas: readonly PersonaFuente[];
  hoy: string;
  dias?: number;
}): EventoCalendario[] {
  const ultimo = sumarDias(e.hoy, e.dias ?? DIAS_TIRA);
  return e.personas
    .filter((p) => p.finRotacion && p.finRotacion >= e.hoy && p.finRotacion <= ultimo)
    .map((p) => ({
      id: `rotacion:${p.id}`,
      tipo: "fin_rotacion" as const,
      origen: "administrativo" as const,
      dia: p.finRotacion!,
      hasta: p.finRotacion!,
      hora: null,
      estado: "ausencia" as const,
      etiqueta: "Fin rotación",
      rotulo: `${nombreDia(p.finRotacion!, e.hoy)}: termina la rotación de ${p.nombre}`,
      carril: "todo_el_dia" as const,
      fila: "eventos" as const,
      burbuja: {
        rotulo: "Rotación",
        lugar: nombreDia(p.finRotacion!, e.hoy),
        titulo: "Termina rotación",
        lineas: [
          `${p.nombre}${p.grado ? ` (${p.grado}${p.rotante ? ", rotante" : ""})` : ""}`,
          "Desde el día siguiente su acceso se apaga solo",
        ],
      },
      enlace: { href: RUTA_PERSONAS, texto: "Abrir en Administrativo" },
    }));
}

// ── Junta de la colegiada, festivos y plazos ───────────────────────────────────────────────────

export interface JuntaFuente {
  id: string;
  /** 1 = lunes … 5 = viernes. */
  dia: number;
  /** «HH:MM». */
  hora: string;
}

/** Cada junta semanal de la colegiada que cae de hoy al fin de la tira (no en pausa). */
export function eventosDeColegiada(e: {
  juntas: readonly JuntaFuente[];
  hoy: string;
  pausada?: boolean;
  dias?: number;
}): EventoCalendario[] {
  if (e.pausada) return [];
  const n = e.dias ?? DIAS_TIRA;
  const out: EventoCalendario[] = [];
  for (let i = 0; i <= n; i++) {
    const fecha = sumarDias(e.hoy, i);
    for (const j of e.juntas) {
      const ini = minutoDe(j.hora);
      if (diaSemanaIso(fecha) !== j.dia || ini === null) continue;
      out.push({
        id: `colegiada:${j.id}:${fecha}`,
        tipo: "junta_colegiada",
        origen: "quirofano",
        dia: fecha,
        hasta: fecha,
        hora: { inicio: ini, fin: ini + 60 },
        estado: "reunion",
        etiqueta: fecha === e.hoy ? `${j.hora} Colegiada` : "Colegiada",
        rotulo: `${nombreDia(fecha, e.hoy)}, ${j.hora}: junta de la colegiada`,
        carril: "servicio",
        fila: "eventos",
        burbuja: {
          rotulo: "Junta",
          lugar: `${nombreDia(fecha, e.hoy)} · ${j.hora}`,
          titulo: "Junta de la colegiada",
          lineas: ["Reparte las salas de la semana entre los servicios"],
        },
        enlace: { href: RUTA_QUIROFANO_COLEGIADA, texto: "Abrir en Quirófano" },
      });
    }
  }
  return out;
}

export function eventosDeFestivos(e: {
  festivos: Readonly<Record<string, string>>;
  hoy: string;
  dias?: number;
}): EventoCalendario[] {
  const ultimo = sumarDias(e.hoy, e.dias ?? DIAS_TIRA);
  return Object.entries(e.festivos)
    .filter(([f]) => f >= e.hoy && f <= ultimo)
    .map(([fecha, nombre]) => ({
      id: `festivo:${fecha}`,
      tipo: "festivo" as const,
      origen: "quirofano" as const,
      dia: fecha,
      hasta: fecha,
      hora: null,
      estado: "festivo" as const,
      etiqueta: nombre,
      rotulo: `${nombreDia(fecha, e.hoy)}: festivo, ${nombre}`,
      carril: "todo_el_dia" as const,
      fila: "eventos" as const,
      burbuja: {
        rotulo: "Festivo",
        lugar: `${nombreDia(fecha, e.hoy)} · todo el día`,
        titulo: `Festivo · ${nombre}`,
        lineas: ["No cuenta como día hábil"],
      },
      enlace: { href: rutaDiaQuirofano(fecha), texto: "Abrir en Quirófano" },
    }));
}

export interface SolicitudEnColaFuente {
  id: string;
  paciente: string;
  procedimiento: string | null;
  /** Día en que la mandaron (AAAA-MM-DD). */
  enviada_el: string;
}

/**
 * El día en que se cumple el plazo de días hábiles (umbral del semáforo de espera, 20 de fábrica)
 * de cada solicitud de consulta externa que sigue sin fecha. Un evento por día con la lista.
 */
export function eventosDePlazos(e: {
  cola: readonly SolicitudEnColaFuente[];
  umbral: number;
  festivos: ReadonlySet<string> | ReadonlyMap<string, unknown>;
  hoy: string;
  dias?: number;
}): EventoCalendario[] {
  const ultimo = sumarDias(e.hoy, e.dias ?? DIAS_TIRA);
  const porDia = new Map<string, SolicitudEnColaFuente[]>();
  for (const s of e.cola) {
    const vence = sumarDiasHabiles(s.enviada_el, e.umbral, e.festivos);
    if (vence >= e.hoy && vence <= ultimo) porDia.set(vence, [...(porDia.get(vence) ?? []), s]);
  }
  return [...porDia].map(([fecha, lista]) => ({
    id: `plazo:${fecha}`,
    tipo: "plazo" as const,
    origen: "quirofano" as const,
    dia: fecha,
    hasta: fecha,
    hora: null,
    estado: "plazo" as const,
    etiqueta: "Vence plazo",
    rotulo: `${nombreDia(fecha, e.hoy)}: vence el plazo de ${e.umbral} días hábiles de ${plural(lista.length, "solicitud", "solicitudes")}`,
    carril: "todo_el_dia" as const,
    fila: "eventos" as const,
    burbuja: {
      rotulo: "Plazo",
      lugar: nombreDia(fecha, e.hoy),
      titulo: `Vence el plazo de ${e.umbral} días hábiles`,
      lineas: [
        `${plural(lista.length, "solicitud", "solicitudes")} de consulta externa sin fecha`,
        ...lista.slice(0, 3).map((s) => [s.paciente, s.procedimiento].filter(Boolean).join(" · ")),
      ],
    },
    enlace: { href: `${RUTA_QUIROFANO}?vista=semana&fecha=${fecha}`, texto: "Abrir en Quirófano" },
  }));
}
