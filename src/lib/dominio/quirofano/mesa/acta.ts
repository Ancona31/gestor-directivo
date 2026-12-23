/**
 * El acta de la junta de la mesa (mesa-decisiones §14; 1175): la forma que guarda la base al
 * cerrar (`colegiada_actas.contenido.mesa`) y la vista previa en vivo (`app.mesa_acta_datos`).
 * Aquí se valida lo que llega (el contenido congelado puede ser viejo) y se agrupa igual para la
 * vista previa y el PDF: compromisos por servicio responsable, la semana en bloques, el resumen
 * del cierre. Sin Next ni React.
 */
import { abrevTurno, jornadaDe, rotuloTurno, TURNOS } from "./horario";
import { diaCorto } from "./textos";
import type {
  ActaMesa,
  CirugiaActa,
  CompromisoMesa,
  FueraActa,
  PresenteMesa,
  Turno,
} from "./tipos";

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const turnoDe = (v: unknown): Turno =>
  (TURNOS as readonly unknown[]).includes(v) ? (v as Turno) : "matutino";
const ORIGENES: readonly PresenteMesa["origen"][] = ["app", "moderador", "alta_en_junta"];
const ESTADOS: readonly CompromisoMesa["estado"][] = ["pendiente", "cumplido", "no_cumplido"];

function compromisoDe(x: unknown): CompromisoMesa {
  const k = obj(x);
  const c = k.cirugia ? obj(k.cirugia) : null;
  const p = c ? obj(c.paciente) : {};
  return {
    id: str(k.id),
    version: num(k.version),
    general: k.general === true,
    programacionId: txt(k.programacionId),
    responsableServicioHospitalId: str(k.responsableServicioHospitalId),
    responsablePersona: txt(k.responsablePersona),
    texto: str(k.texto),
    paraFecha: str(k.paraFecha),
    estado: (ESTADOS as readonly unknown[]).includes(k.estado)
      ? (k.estado as CompromisoMesa["estado"])
      : "pendiente",
    cirugia: c
      ? {
          paciente: {
            nombre: txt(p.nombre),
            iniciales: str(p.iniciales),
            edad: typeof p.edad === "number" ? p.edad : null,
            nss: txt(p.nss),
          },
          codigo: txt(c.codigo),
          complemento: str(c.complemento),
          servicioHospitalId: str(c.servicioHospitalId),
        }
      : null,
  };
}

function cirugiaDe(x: unknown): CirugiaActa {
  const c = obj(x);
  return {
    fecha: str(c.fecha),
    sala: str(c.sala),
    turno: turnoDe(c.turno),
    horario: str(c.horario),
    duracionMin: num(c.duracionMin) || undefined,
    paciente: txt(c.paciente),
    iniciales: str(c.iniciales) || undefined,
    codigo: txt(c.codigo),
    complemento: str(c.complemento),
    // 1257. Lo que un acta de antes no guardó se queda sin valor: no se inventa.
    ...(txt(c.salaId) ? { salaId: str(c.salaId) } : {}),
    ...(typeof c.inicioMin === "number" ? { inicioMin: c.inicioMin } : {}),
    ...("edad" in c ? { edad: typeof c.edad === "number" ? c.edad : null } : {}),
    ...("cirujano" in c ? { cirujano: txt(c.cirujano) } : {}),
    ...("turnoCompleto" in c ? { turnoCompleto: c.turnoCompleto === true } : {}),
  };
}

function fueraDe(x: unknown): FueraActa {
  const f = obj(x);
  return {
    iniciales: str(f.iniciales),
    codigo: txt(f.codigo),
    complemento: str(f.complemento),
    subidaEn: txt(f.subidaEn),
  };
}

/** El acta como la da la base (en vivo o congelada), con todo lo que falte en vacío. */
export function actaMesaDeLaBase(x: unknown): ActaMesa {
  const a = obj(x);
  const e = obj(a.encabezado);
  return {
    actaId: txt(a.actaId),
    congelada: a.congelada === true,
    version: num(a.version) || 1,
    ...(Array.isArray(a.turnos)
      ? {
          turnos: a.turnos.map((x) => {
            const y = obj(x);
            return { fecha: str(y.fecha), salaId: str(y.salaId), turno: turnoDe(y.turno) };
          }),
        }
      : {}),
    encabezado: {
      hospital: str(e.hospital),
      numero: txt(e.numero),
      semana: str(e.semana),
      desde: str(e.desde),
      hasta: str(e.hasta),
      juntaEn: str(e.juntaEn),
      cerradaEn: txt(e.cerradaEn),
      zona: str(e.zona),
      moderador: txt(e.moderador),
    },
    servicios: lista(a.servicios).map((s) => {
      const y = obj(s);
      return {
        id: str(y.id),
        abreviatura: str(y.abreviatura),
        nombre: str(y.nombre),
        opera: y.opera !== false,
      };
    }),
    salas: lista(a.salas).map((s) => ({ id: str(obj(s).id), nombre: str(obj(s).nombre) })),
    asistentes: lista(a.asistentes).map((s) => {
      const y = obj(s);
      return {
        nombre: str(y.nombre),
        cargo: txt(y.cargo),
        servicio: txt(y.servicio),
        origen: (ORIGENES as readonly unknown[]).includes(y.origen)
          ? (y.origen as PresenteMesa["origen"])
          : "moderador",
      };
    }),
    compromisosPasados: lista(a.compromisosPasados).map(compromisoDe),
    cirugias: lista(a.cirugias).map((s) => {
      const y = obj(s);
      return {
        servicioHospitalId: str(y.servicioHospitalId),
        servicio: str(y.servicio),
        nombre: txt(y.nombre) ?? undefined,
        conteo: num(y.conteo),
        lista: lista(y.lista).map(cirugiaDe),
      };
    }),
    semana: lista(a.semana).map((s) => {
      const y = obj(s);
      return {
        fecha: str(y.fecha),
        salaId: str(y.salaId),
        sala: str(y.sala),
        turno: turnoDe(y.turno),
        espacio: num(y.espacio),
        turnoCompleto: y.turnoCompleto === true,
        servicio: str(y.servicio),
      };
    }),
    cesiones: lista(a.cesiones).filter((t): t is string => typeof t === "string"),
    desacuerdos: lista(a.desacuerdos).filter((t): t is string => typeof t === "string"),
    compromisosNuevos: lista(a.compromisosNuevos).map(compromisoDe),
    fuera: lista(a.fuera).map((s) => {
      const y = obj(s);
      return {
        servicioHospitalId: str(y.servicioHospitalId),
        servicio: str(y.servicio),
        nombre: txt(y.nombre) ?? undefined,
        conteo: num(y.conteo),
        lista: lista(y.lista).map(fueraDe),
      };
    }),
    firmas: lista(a.firmas).filter((t): t is string => typeof t === "string"),
  };
}

// ── Textos ──────────────────────────────────────────────────────────────────────────────────────

/** Cómo se registró cada asistente. */
export const ORIGEN_ASISTENTE: Record<PresenteMesa["origen"], string> = {
  app: "En la app",
  moderador: "Agregado por el moderador",
  alta_en_junta: "Alta en la junta",
};

export const ESTADO_COMPROMISO: Record<CompromisoMesa["estado"], string> = {
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
  pendiente: "Sin revisar",
};

/** «Sala 1 · lun 11 · TM». */
export const lugarActa = (c: Pick<CirugiaActa, "sala" | "fecha" | "turno">) =>
  [
    c.sala,
    c.fecha ? diaCorto(c.fecha) : null,
    c.fecha ? abrevTurno(c.turno, jornadaDe(c.fecha)) : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** «PU · 55.04 Nefrolitotomía» de la cirugía de un compromiso (o «General»). */
export function cirugiaDeCompromiso(k: CompromisoMesa): string {
  if (!k.cirugia) return "General";
  return [
    k.cirugia.paciente.iniciales,
    [k.cirugia.codigo, k.cirugia.complemento].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Nombre del servicio del hospital por id (o la abreviatura, o «Otro servicio»). */
export function nombreServicio(acta: Pick<ActaMesa, "servicios">, id: string): string {
  const s = acta.servicios?.find((x) => x.id === id);
  return s?.nombre || s?.abreviatura || "Otro servicio";
}

export interface GrupoCompromisos {
  servicioHospitalId: string;
  servicio: string;
  compromisos: CompromisoMesa[];
}

/** Compromisos agrupados por servicio responsable (en el orden de los servicios del hospital). */
export function porResponsable(
  acta: Pick<ActaMesa, "servicios">,
  compromisos: CompromisoMesa[],
): GrupoCompromisos[] {
  const orden = new Map((acta.servicios ?? []).map((s, i) => [s.id, i]));
  const grupos = new Map<string, GrupoCompromisos>();
  for (const k of compromisos) {
    const id = k.responsableServicioHospitalId;
    let g = grupos.get(id);
    if (!g) {
      g = { servicioHospitalId: id, servicio: nombreServicio(acta, id), compromisos: [] };
      grupos.set(id, g);
    }
    g.compromisos.push(k);
  }
  return [...grupos.values()].sort(
    (a, b) =>
      (orden.get(a.servicioHospitalId) ?? 999) - (orden.get(b.servicioHospitalId) ?? 999) ||
      a.servicio.localeCompare(b.servicio, "es"),
  );
}

export interface ResumenCierre {
  conEspacio: number;
  compromisos: number;
  cesiones: number;
  fuera: number;
}

export function resumenCierre(acta: ActaMesa): ResumenCierre {
  return {
    conEspacio: acta.cirugias.reduce((s, x) => s + x.conteo, 0),
    compromisos: acta.compromisosNuevos.length,
    cesiones: acta.cesiones.length,
    fuera: acta.fuera.reduce((s, x) => s + x.conteo, 0),
  };
}

// ── La semana como quedó (bloques) ──────────────────────────────────────────────────────────────

export interface BloqueActa {
  servicio: string;
  completo: boolean;
}

export interface RejillaActa {
  dias: string[];
  salas: { id: string; nombre: string }[];
  /** Lo de una sala, un día y un turno (por espacio). */
  bloques(salaId: string, fecha: string, turno: Turno): BloqueActa[];
}

/**
 * La semana en bloques: filas = salas con algo esa semana (en el orden de las salas), columnas =
 * los días del rango; en cada celda los tres turnos con las siglas de cada espacio ocupado.
 */
export function rejillaActa(acta: ActaMesa): RejillaActa {
  const dias: string[] = [];
  if (acta.encabezado.desde && acta.encabezado.hasta)
    for (let f = acta.encabezado.desde; f <= acta.encabezado.hasta && dias.length < 14;) {
      dias.push(f);
      const d = new Date(`${f}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      f = d.toISOString().slice(0, 10);
    }
  const usadas = new Set(acta.semana.map((b) => b.salaId));
  const conocidas = (acta.salas ?? []).filter((s) => usadas.has(s.id));
  const sueltas = [...usadas]
    .filter((id) => !conocidas.some((s) => s.id === id))
    .map((id) => ({ id, nombre: acta.semana.find((b) => b.salaId === id)?.sala ?? "" }));
  const mapa = new Map<string, BloqueActa[]>();
  for (const b of [...acta.semana].sort((x, y) => x.espacio - y.espacio)) {
    const k = `${b.salaId}|${b.fecha}|${b.turno}`;
    const l = mapa.get(k) ?? [];
    l.push({ servicio: b.servicio, completo: b.turnoCompleto });
    mapa.set(k, l);
  }
  return {
    dias,
    salas: [...conocidas, ...sueltas],
    bloques: (salaId, fecha, turno) => mapa.get(`${salaId}|${fecha}|${turno}`) ?? [],
  };
}

/** Los renglones de firma: los asistentes (o los moderadores, si nadie quedó registrado). */
export function firmantes(acta: ActaMesa): { nombre: string; cargo: string | null }[] {
  if (acta.asistentes.length)
    return acta.asistentes.map((a) => ({ nombre: a.nombre, cargo: a.cargo }));
  return acta.firmas.map((n) => ({ nombre: n, cargo: "Moderador" }));
}

// ── Acta con anexo semanal (versión 2, 1257) ────────────────────────────────────────────────────

/** ¿Guardó lo que pide el anexo semanal? Las de antes se muestran e imprimen con su formato. */
export const conAnexoSemanal = (acta: Pick<ActaMesa, "version" | "turnos">) =>
  (acta.version ?? 1) >= 2 && Array.isArray(acta.turnos);

/**
 * El nombre del anexo que va con el acta desde el cierre. No es el «Anexo al acta» (los cambios
 * posteriores al cierre): por eso se llama distinto en pantalla y en papel.
 */
export const ANEXO_SEMANAL = "Anexo semanal: la semana como quedó";

const MESES_CORTOS = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
/** «2 ene». */
export const diaYMes = (fecha: string) =>
  `${Number(fecha.slice(8, 10))} ${MESES_CORTOS[Number(fecha.slice(5, 7)) - 1] ?? ""}`;

/** «Hemiartroplastia… (81.52)»: lo que escribió el médico y su código; nunca el del catálogo. */
export function procedimientoActa(c: { codigo: string | null; complemento: string }): string {
  if (!c.complemento) return c.codigo ?? "—";
  return c.codigo ? `${c.complemento} (${c.codigo})` : c.complemento;
}

/** «M.E.T. 82 a». */
export const pacienteActa = (c: Pick<CirugiaActa, "iniciales" | "edad">) =>
  [c.iniciales || "—", c.edad == null ? null : `${c.edad} a`].filter(Boolean).join(" ");

/** «URO · Nefrolitotomía percutánea (55.04)» de un compromiso, o «General». */
export function cirugiaDeCompromisoCorta(
  acta: Pick<ActaMesa, "servicios">,
  k: CompromisoMesa,
): string {
  if (!k.cirugia) return "General";
  const s = acta.servicios?.find((x) => x.id === k.cirugia!.servicioHospitalId);
  return [s?.abreviatura, procedimientoActa(k.cirugia)].filter(Boolean).join(" · ");
}

/** El texto de un desacuerdo sin su rótulo («Desacuerdo: …»). */
export function textoDesacuerdo(t: string): string {
  const x = t.replace(/^desacuerdo:\s*/i, "");
  return x.charAt(0).toUpperCase() + x.slice(1);
}

export interface RenglonResumen {
  servicio: string;
  cirugias: number;
  dias: number;
  completos: number;
  minutos: number;
  fuera: number;
}

/** Resumen por servicio: cirugías, días, turnos completos, tiempo de sala y lo que quedó fuera. */
export function resumenPorServicio(acta: ActaMesa): RenglonResumen[] {
  const filas = new Map<string, RenglonResumen>();
  for (const s of acta.cirugias)
    filas.set(s.servicioHospitalId, {
      servicio: s.nombre ?? s.servicio,
      cirugias: s.conteo,
      dias: new Set(s.lista.map((c) => c.fecha)).size,
      completos: s.lista.filter((c) => c.turnoCompleto).length,
      minutos: s.lista.reduce((a, c) => a + (c.duracionMin ?? 0), 0),
      fuera: 0,
    });
  for (const f of acta.fuera) {
    const r = filas.get(f.servicioHospitalId);
    if (r) r.fuera = f.conteo;
    else
      filas.set(f.servicioHospitalId, {
        servicio: f.nombre ?? f.servicio,
        cirugias: 0,
        dias: 0,
        completos: 0,
        minutos: 0,
        fuera: f.conteo,
      });
  }
  const orden = new Map((acta.servicios ?? []).map((s, i) => [s.id, i]));
  return [...filas]
    .sort(([a], [b]) => (orden.get(a) ?? 999) - (orden.get(b) ?? 999))
    .map(([, r]) => r);
}

export type CirugiaAnexo = CirugiaActa & { servicio: string };
export interface CeldaAnexo {
  turno: Turno;
  abierto: boolean;
  cirugias: CirugiaAnexo[];
}
export interface DiaAnexo {
  fecha: string;
  total: number;
  /** Los turnos con cirugías ese día (las columnas del detalle). */
  turnos: Turno[];
  /** Las salas que abren (u operan) ese día, con sus tres turnos. */
  salas: { id: string; nombre: string; celdas: CeldaAnexo[] }[];
}
export interface AnexoSemanal {
  /** Los días con alguna sala abierta; los demás, en `cerrados`. */
  dias: DiaAnexo[];
  cerrados: string[];
  salas: { id: string; nombre: string }[];
  celdas(salaId: string, fecha: string): CeldaAnexo[];
}

/** La semana como quedó, con el detalle de cada cirugía por día, sala y turno. */
export function anexoSemanal(acta: ActaMesa): AnexoSemanal {
  const llave = (salaId: string, fecha: string, turno: Turno) => `${salaId}|${fecha}|${turno}`;
  const abiertos = new Set((acta.turnos ?? []).map((t) => llave(t.salaId, t.fecha, t.turno)));
  const puestas = new Map<string, CirugiaAnexo[]>();
  const nombres = new Map((acta.salas ?? []).map((s) => [s.id, s.nombre]));
  for (const s of acta.cirugias)
    for (const c of s.lista) {
      const id = c.salaId ?? c.sala;
      if (!nombres.has(id)) nombres.set(id, c.sala);
      const k = llave(id, c.fecha, c.turno);
      puestas.set(k, [...(puestas.get(k) ?? []), { ...c, servicio: s.servicio }]);
    }
  for (const l of puestas.values()) l.sort((a, b) => (a.inicioMin ?? 0) - (b.inicioMin ?? 0));
  const celdas = (salaId: string, fecha: string): CeldaAnexo[] =>
    TURNOS.map((turno) => {
      const k = llave(salaId, fecha, turno);
      const cirugias = puestas.get(k) ?? [];
      return { turno, abierto: abiertos.has(k) || cirugias.length > 0, cirugias };
    });
  const todos = rejillaActa(acta).dias;
  const salas = [...nombres]
    .map(([id, nombre]) => ({ id, nombre }))
    .filter((s) => todos.some((d) => celdas(s.id, d).some((c) => c.abierto)));
  const dias = todos
    .map((fecha): DiaAnexo => {
      const abren = salas
        .map((s) => ({ ...s, celdas: celdas(s.id, fecha) }))
        .filter((s) => s.celdas.some((c) => c.abierto));
      return {
        fecha,
        total: abren.reduce((a, s) => a + s.celdas.reduce((b, c) => b + c.cirugias.length, 0), 0),
        turnos: TURNOS.filter((t) =>
          abren.some((s) => s.celdas.some((c) => c.turno === t && c.cirugias.length)),
        ),
        salas: abren,
      };
    })
    .filter((d) => d.salas.length > 0);
  return {
    dias,
    cerrados: todos.filter((f) => !dias.some((d) => d.fecha === f)),
    salas,
    celdas,
  };
}

const enLista = (l: string[]) =>
  l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} y ${l.at(-1)}`;

/** «Sin cirugías: nocturno (Sala 1 libre).» de los turnos que no son columna del detalle, o null. */
export function turnosSinCirugias(d: DiaAnexo): string | null {
  const partes = TURNOS.filter((t) => !d.turnos.includes(t)).flatMap((t) => {
    const libres = d.salas.filter((s) => s.celdas.some((c) => c.turno === t && c.abierto));
    return libres.length
      ? [
          `${rotuloTurno(t, jornadaDe(d.fecha)).toLowerCase()} (${enLista(libres.map((s) => s.nombre))} ${libres.length === 1 ? "libre" : "libres"})`,
        ]
      : [];
  });
  return partes.length ? `Sin cirugías: ${partes.join("; ")}.` : null;
}

/** «Sin salas abiertas: mié 13 y jue 14.», o null. */
export const diasCerrados = (a: Pick<AnexoSemanal, "cerrados">): string | null =>
  a.cerrados.length ? `Sin salas abiertas: ${enLista(a.cerrados.map(diaCorto))}.` : null;

export interface FirmanteActa {
  nombre: string;
  detalle: string;
}

/** Quien firma: los asistentes, con cargo y servicio, y quién moderó (o los moderadores). */
export function firmantesConCargo(acta: ActaMesa): FirmanteActa[] {
  if (!acta.asistentes.length)
    return acta.firmas.map((nombre) => ({ nombre, detalle: "Moderador" }));
  return acta.asistentes.map((a) => ({
    nombre: a.nombre,
    detalle: [cargoConModeracion(acta, a), a.servicio].filter(Boolean).join(", "),
  }));
}

/** «Jefe de servicio (moderó)». */
export function cargoConModeracion(
  acta: Pick<ActaMesa, "encabezado">,
  a: ActaMesa["asistentes"][number],
): string {
  const modero = !!acta.encabezado.moderador && a.nombre === acta.encabezado.moderador;
  return [a.cargo, modero ? "(moderó)" : null].filter(Boolean).join(" ") || "—";
}
