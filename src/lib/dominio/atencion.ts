/**
 * Atención a pacientes: los turnos de la jefatura y lo que enseña la tele (docs/especificacion/atencion-a-pacientes.md §5
 * y §6). Puro.
 */
import type { NombresDeDatos } from "@/lib/acceso/guardado-datos";
import type { Database } from "@/tipos/bd";
import {
  esOpcion,
  folioDeQueja,
  leerTextosGuardados,
  LO_FIJO,
  type Opcion,
  type TextoDeOpcion,
} from "./atencion-incapacidad";
import type { Listo } from "./atencion-dia";
import type { DatosDelServicio } from "./configuracion";
import type { Visto } from "./guardado";
import { diasEntre, sumarDias } from "./guardias";
import { MESES } from "./historial-censos";
import { DIAS_SEMANA } from "./plantilla";
import { diaYMes } from "./agenda-calendario";
import { errorConfigTurnos, leerConfigTurnos, type ConfigTurnos } from "./turnos";

export type MotivoTurno = Database["public"]["Enums"]["motivo_turno"];

/** A qué viene, como lo lee el jefe. */
export const MOTIVOS: Record<MotivoTurno, string> = {
  otro: "Otro asunto",
  incapacidad: "Incapacidad",
  piso: "Familiar en piso",
  fecha_cirugia: "Busca su fecha",
  suspendida: "Se suspendió su cirugía",
  conflicto: "Queja",
  duda: "Pregunta",
};
/** A qué viene, con lo más que se sabe: «Mi incapacidad tiene un error». */
export const aQueViene = (motivo: MotivoTurno, caso: Caso | null) =>
  caso?.opcion
    ? LO_FIJO[caso.opcion].titulo
    : caso?.queja
      ? `Queja con ${caso.queja.medico}`
      : MOTIVOS[motivo];

/** Los filtros de la lista del jefe, en su orden. Cada motivo cae en uno. */
export const FILTROS = [
  { valor: "suspendida", etiqueta: "Suspendidos" },
  { valor: "fecha_cirugia", etiqueta: "Buscan fecha" },
  { valor: "incapacidad", etiqueta: "Incapacidad" },
  { valor: "conflicto", etiqueta: "Quejas" },
  { valor: "otro", etiqueta: "Otros" },
  { valor: "piso", etiqueta: "En piso" },
] as const;
export type Filtro = "todos" | (typeof FILTROS)[number]["valor"];
export const filtroDe = (motivo: MotivoTurno): Filtro =>
  FILTROS.find((f) => f.valor === motivo)?.valor ?? "otro";

/** Lo que puede faltarle para operarse, como lo leen el paciente y el jefe. */
export const FALTAS = {
  lab: "Estudios de laboratorio",
  rx: "Radiografías",
  val: "Valoración antes de la cirugía",
  /** Una interconsulta abierta (1508). */
  int: "Valoración por otro servicio",
  don: "Donadores de sangre",
  mat: "Material para la cirugía",
} as const;
export type Falta = keyof typeof FALTAS;
export const leerFaltas = (x: unknown): Falta[] =>
  (Object.keys(FALTAS) as Falta[]).filter((f) => Array.isArray(x) && x.includes(f));
const VENCIDOS = {
  laboratorios: { es: "sus laboratorios", plural: true },
  vpo: { es: "su valoración preoperatoria", plural: false },
  vpa: { es: "su valoración preanestésica", plural: false },
} as const;
export type Vencido = keyof typeof VENCIDOS;
export const leerVencidos = (x: unknown): Vencido[] =>
  (Object.keys(VENCIDOS) as Vencido[]).filter((v) => Array.isArray(x) && x.includes(v));
/** Lo que se le venció a quien es de consulta externa, y a dónde va (Ángel, 30-dic); null, nada. */
export function loVencido(cuales: readonly Vencido[]): string | null {
  if (!cuales.length) return null;
  const son = cuales.map((v) => VENCIDOS[v].es);
  const nombres = son.length === 1 ? son[0] : `${son.slice(0, -1).join(", ")} y ${son.at(-1)}`;
  const plural = son.length > 1 || VENCIDOS[cuales[0]].plural;
  // Las dos valoraciones, en femenino; con laboratorios, en masculino.
  const genero = cuales.includes("laboratorios") ? "o" : "a";
  const s = plural ? "s" : "";
  return `S${nombres.slice(1)} está${plural ? "n" : ""} vencid${genero}${s}. Acuda por favor a jefatura a renovarl${genero}${s}.`;
}
/** Lo que falta, renglón por renglón: «Valoración por Cardiología», una por servicio. Nulo: no está en el catálogo. */
export const renglonesDeFaltas = (
  cuales: readonly Falta[],
  valoraciones: readonly (string | null)[] = [],
): string[] =>
  cuales.flatMap((f) =>
    f === "int" && valoraciones.length
      ? valoraciones.map((v) => (v ? `Valoración por ${v}` : FALTAS.int))
      : FALTAS[f],
  );
/**
 * `en_programacion`: ya se programó y su lugar no está confirmado. `pasada`: su día ya pasó y Quirófano todavía no la
 * cierra ni la mueve.
 */
export type EstadoDeCirugia = "con_fecha" | "en_programacion" | "pasada" | "suspendida" | "espera";

/** Los que elige el jefe al agregar un turno. */
export const MOTIVOS_AL_AGREGAR = ["otro", "incapacidad", "piso"] as const;

/** Cómo van los turnos de hoy. */
export interface TurnosDeHoy {
  hoy: string;
  config: ConfigTurnos | null;
  /** Lo que escribió el jefe para cuando se acaban; null, el de fábrica. */
  mensaje: string | null;
  /** Los días próximos en que no se dan turnos aunque toque. */
  cerrados: string[];
  cupo: number;
  /** Los que ya se dieron, sin los de fuera de cupo. */
  dados: number;
  /** 0 también si hoy no toca o ya pasó la hora. */
  quedan: number;
  /** El número que le toca a quien tome el que sigue: el de un turno quitado no se vuelve a dar. */
  siguiente: number;
  /** Hoy toca, pero todavía no es hora. */
  porAbrir: boolean;
}

export interface TurnoAfuera {
  id: string;
  numero: number;
  nombre: string;
  /** «María G.», como sale en la tele. */
  corto: string;
  motivo: MotivoTurno;
  fueraDeCupo: boolean;
  tomado: string;
  /** Cuándo lo llamó el jefe; null, espera. */
  llamado: string | null;
  /** Cuándo pasó con él; null, todavía no entra. */
  entro: string | null;
  /** Cómo acabó; null, sigue afuera o está con él. */
  cierre: "paso" | "no_llego" | null;
  /** Espera, lo sacó la persona y no tiene expediente en este servicio. */
  sinExpediente: boolean;
  /** Lo que escribió, si sacó el turno él mismo. */
  caso: Caso | null;
}

/** Lo que un paciente pidió, como lo ve el jefe. */
export interface Caso {
  id: string;
  motivo: MotivoTurno;
  /** Lo que escribió; de Incapacidad, nada: dice su opción. */
  texto: string | null;
  opcion: Opcion | null;
  /** A quién dirigió su comprobante, si hizo uno. */
  medico: string | null;
  /** Si es una queja, con quién, y si pide cambiar de médico. */
  queja: { medico: string; cambio: boolean; solicitud: string | null } | null;
  escrito: string;
  /** Lo que ya se le contestó. */
  respuesta: string | null;
  nombre: string;
  /** «María G.» */
  corto: string;
  afiliacion: string;
  telefono: string | null;
  /** El de antes, si lo cambió. */
  telefonoAntes: string | null;
  /** Uno distinto, que dejaron desde otro aparato con esos mismos datos. */
  telefonoOtro: string | null;
  correo: string | null;
  /** La que está por operarse; null, no se sabe de ninguna. */
  cirugia: {
    /** Con lo que se programa en Quirófano: la cirugía o, internado sin ella, la estancia; null, ya está puesta. */
    id: string | null;
    estado: EstadoDeCirugia;
    /** Cuándo, si ya tiene fecha. */
    inicio: string | null;
    faltan: Falta[];
    /** Los días que lleva esperando. */
    dias: number;
    medico: string | null;
  } | null;
  /** Si se suspendió y no tiene fecha nueva. */
  suspension: Suspension | null;
  /** Cuántas veces la pidió, si busca su fecha. */
  veces: number;
  /** Falleció: ya no se le contesta. */
  cerrado: boolean;
  /** Sus visitas anteriores, primero la última. `acuerdo` null: habló con el jefe y no quedó nada escrito. */
  antes: { en: string; motivo: MotivoTurno; acuerdo: string | null }[];
}

/** De la lista de Quirófano. */
export interface Suspension {
  fecha: string;
  /** «Piso, cama 7» o «Consulta externa». */
  de: string;
  /** Solo para el jefe. */
  causa: string;
  /** Por qué todavía no se puede volver a programar; null, ya se puede. */
  detiene: string | null;
  /** Se reprograma en la mesa de la colegiada, no en «Mi servicio». */
  colegiada: boolean;
  /** A quién se le escribe. Null: nadie ha entrado con sus datos, o entró más de uno y falta elegir. */
  persona: string | null;
  /** Entró más de una persona con sus datos: no se sabe cuál es y elige el jefe. Si no, vacío. */
  entradas: Entrada[];
}

/** Alguien que entró a la página con los datos de un suspendido. `caso`: el mismo, con su contacto y lo que se le ha dicho. */
export interface Entrada {
  persona: string;
  nombre: string;
  entro: string;
  caso: Caso;
}

/** La página de los pacientes (1526): todo lo que abren sin cuenta, menos la tele. */
export interface PaginaDePacientes {
  encendida: boolean;
  /** El último cambio; 0, nunca se ha movido. */
  cambio: number;
  /** Quién la dejó así, y cuándo. */
  por: string;
  en: string;
}
export interface CambioDePagina {
  encendida: boolean;
  /** El `cambio` que se veía. */
  visto: number;
  clave: string;
}
const leerPagina = (o: Objeto): PaginaDePacientes => ({
  encendida: o.encendida !== false,
  cambio: Number(o.cambio) || 0,
  por: String(o.por ?? ""),
  en: String(o.en ?? ""),
});

export interface Atencion extends TurnosDeHoy {
  pagina: PaginaDePacientes;
  /** El límite de un solo día, de hoy en adelante. */
  dias: Record<string, number>;
  /** Minutos con el mismo paciente para preguntar «¿Sigues aquí?». */
  avisoMin: number;
  turnos: TurnoAfuera[];
  /** Los de hoy que ya se cerraron, por su número. */
  pasaron: TurnoAfuera[];
  /** De Quirófano; se leen solo si nadie espera afuera. */
  listos: Listo[];
  /** Escribieron desde su casa, o su turno se quedó sin pasar; primero quien lleva más. */
  casa: Caso[];
  /** Sin fecha nueva; primero los de hoy. */
  suspendidos: Caso[];
  /** Las respuestas ya escritas del jefe; null, las de fábrica. */
  respuestas: string[] | null;
  /** Lo que cambió de Incapacidad; cada opción null, la de fábrica. */
  textos: Record<Opcion, TextoDeOpcion | null>;
  quejas: Quejas;
  /** Si sale en la tele la lista de turnos. */
  listaSale: boolean;
  /** Los que escribió, primero el más nuevo. */
  anuncios: AnuncioDelJefe[];
}

/** Lo que da el jefe con quien llamó: ya entró, o ya terminó con él. */
export type PasoDelTurno = "entro" | "termino";

export interface Quejas {
  anio: number;
  /** Las del año. */
  total: number;
  /** El primer día del mes que traen. */
  desde: string;
  /** Cuándo fue la primera del servicio; null, no hay ninguna. */
  primera: string | null;
  /** Las de ese mes, primero la última. */
  mes: Queja[];
}
export interface Queja {
  id: string;
  folio: string;
  fecha: string;
  medico: string;
  medicoId: string;
  texto: string;
  /** Por qué pide cambiar de médico; null, no lo pide. */
  motivo: string | null;
  /** La dirección de su solicitud, mientras no vence. */
  solicitud: string | null;
  nombre: string;
  afiliacion: string;
  telefono: string | null;
}

/** Arma la dirección de una hoja con su id y la versión de la clave (privilegiado/documento-del-paciente.ts). */
export type DireccionDeHoja = (id: string, version: number) => string | null;

export interface EnLaTele {
  numero: number;
  quien: string;
}
const ESTADOS_DEL_TURNO = ["espera", "pasa", "dentro", "paso", "no_llego"] as const;
/** Un turno de la lista. `dentro`: está con el jefe; `paso`: ya pasó. */
export interface TurnoEnLista extends EnLaTele {
  estado: (typeof ESTADOS_DEL_TURNO)[number];
}

export const DIBUJOS = {
  fecha: "Calendario",
  piso: "Cama",
  reloj: "Reloj",
  papeles: "Papeles",
  aviso: "Aviso",
} as const;
export type Dibujo = keyof typeof DIBUJOS;

/** Un anuncio de la tele. Con imagen no lleva letras: lo que diga ya lo trae. */
export type Anuncio = {
  dibujo: Dibujo;
  titulo: string | null;
  texto: string | null;
  /** El id de la suya. */
  imagen: string | null;
};
export interface AnuncioDelJefe {
  id: string;
  sale: boolean;
  contenido: Anuncio;
}

/** Un QR dibujado: `lado` módulos y el trazo de los oscuros. */
export interface TrazoQR {
  lado: number;
  d: string;
}

/** Todo lo que sale de aquí a la tele. Es la lista completa: ni a qué viene ni nada más del paciente. */
export type LoDeLaTele =
  | { estado: "no_disponible" | "espera" }
  | {
      estado: "abierta";
      ahora: (EnLaTele & { dentro: boolean }) | null;
      /** Alguien espera a que lo llamen. */
      esperan: boolean;
      /** Los turnos de hoy; null, el jefe apagó la lista. */
      lista: TurnoEnLista[] | null;
      /** Ya no se enseña; lo lee la tele que se quedó abierta con la versión anterior. Se quita en otra entrega. */
      cupo: number;
      /** Los lugares que se pueden tomar en este momento. */
      libres: number;
      /** El número del primer lugar libre. */
      siguiente: number;
      /** Hoy no se dan turnos, todavía no es hora o ya pasó. Que se hayan acabado no cuenta aquí: null, con 0 `libres`. */
      sinTurnos: { titulo: string; texto: string } | null;
      /** Los que salen, uno tras otro. */
      anuncios: Anuncio[];
      /** El de hoy, ya trazado; null, no se pudo armar y no sale. */
      qr: TrazoQR | null;
    };

/** Lo que hace falta para pintar la lista de turnos. */
export type LaLista = Pick<
  Extract<LoDeLaTele, { estado: "abierta" }>,
  "ahora" | "libres" | "siguiente" | "sinTurnos"
> & { lista: TurnoEnLista[] };

type Objeto = Record<string, unknown>;
export const objeto = (x: unknown): Objeto =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : {};
export const lista = (x: unknown): Objeto[] => (Array.isArray(x) ? x.map(objeto) : []);

export function leerTurnosDeHoy(o: Objeto): TurnosDeHoy {
  return {
    hoy: String(o.hoy),
    config: leerConfigTurnos(o.config),
    mensaje: typeof o.mensaje === "string" ? o.mensaje : null,
    cerrados: Array.isArray(o.cerrados) ? o.cerrados.map(String) : [],
    cupo: Number(o.cupo),
    dados: Number(o.dados) || 0,
    quedan: Number(o.quedan),
    siguiente: Number(o.siguiente) || 1,
    porAbrir: o.abre === true,
  };
}

/** «0000 00 0014 0F0000OR», como viene en la cartilla. */
export const afiliacionLegible = (nss: string, agregado: unknown) =>
  [nss.slice(0, 4), nss.slice(4, 6), nss.slice(6), agregado].filter(Boolean).join(" ");

/** «55 0000 0014». */
export const telefonoLegible = (t: string) => t.replace(/^(..)(....)(....)$/, "$1 $2 $3");

export const siHay = (x: unknown) => (typeof x === "string" ? x : null);

const solicitudDe = (q: Objeto, direccion: DireccionDeHoja) =>
  q.version_clave ? direccion(String(q.id), Number(q.version_clave)) : null;

/** Cuántas de cada médico, primero quien tiene más. */
export function porMedico(quejas: Queja[]): { id: string; medico: string; cuantas: number }[] {
  const todos = new Map<string, { id: string; medico: string; cuantas: number }>();
  for (const { medicoId: id, medico } of quejas)
    todos.set(id, { id, medico, cuantas: (todos.get(id)?.cuantas ?? 0) + 1 });
  return [...todos.values()].sort(
    (a, b) => b.cuantas - a.cuantas || a.medico.localeCompare(b.medico, "es"),
  );
}

function leerCaso(c: Objeto, hoy: string, direccion: DireccionDeHoja): Caso {
  const [cx] = lista([c.cirugia].filter(Boolean));
  const [q] = lista([c.queja].filter(Boolean));
  return {
    id: String(c.id),
    motivo: c.motivo as MotivoTurno,
    texto: siHay(c.texto),
    opcion: esOpcion(c.opcion) ? c.opcion : null,
    medico: siHay(c.medico),
    queja: q
      ? {
          medico: String(q.medico),
          cambio: q.cambio === true,
          solicitud: solicitudDe(q, direccion),
        }
      : null,
    escrito: String(c.escrito_en),
    respuesta: siHay(c.respuesta),
    nombre: String(c.nombre),
    corto: String(c.corto),
    afiliacion: afiliacionLegible(String(c.nss), c.agregado),
    telefono: siHay(c.telefono),
    telefonoAntes: siHay(c.telefono_antes),
    telefonoOtro: siHay(c.telefono_otro),
    correo: siHay(c.correo),
    cirugia: cx
      ? {
          id: siHay(cx.id),
          estado: cx.estado as EstadoDeCirugia,
          inicio: siHay(cx.inicio),
          faltan: leerFaltas(cx.faltan),
          dias: Math.max(0, diasEntre(String(cx.desde), hoy)),
          medico: siHay(cx.medico),
        }
      : null,
    suspension: null,
    veces: Number(c.veces) || 1,
    cerrado: c.cerrado === true,
    antes: lista(c.antes).map((a) => ({
      en: String(a.en),
      motivo: a.motivo as MotivoTurno,
      acuerdo: siHay(a.acuerdo),
    })),
  };
}

/** Un renglón de app.cola_suspendidas (Quirófano), con lo que aquí se usa. */
export interface RenglonSuspendido {
  cirugia_id: string;
  origen: "piso" | "externa";
  paciente: string;
  nss: string | null;
  agregado: string | null;
  cama: string | null;
  /** Estaba en una sala de la colegiada (1455): se reprograma en su mesa. */
  colegiada?: boolean;
  suspension: {
    fecha: string;
    causa_texto: string;
    detalle?: string | null;
    que_falta: string | null;
    motivo: string | null;
  };
}

/** La lista de Quirófano con lo que agrega app.atencion_suspendidas. */
export function leerSuspendidos(
  lista_: readonly RenglonSuspendido[],
  datos: unknown,
  hoy: string,
): Caso[] {
  const suyos = new Map(lista(datos).map((x) => [String(x.id), x]));
  return lista_
    .map((r): Caso => {
      const suyo = suyos.get(r.cirugia_id) ?? {};
      const entradas = lista(suyo.entradas);
      const s = r.suspension;
      const con = (entrada: Objeto): Caso => ({
        ...leerCaso(
          {
            ...entrada,
            cirugia: suyo.cirugia,
            id: r.cirugia_id,
            motivo: "suspendida",
            escrito_en: s.fecha,
            nombre: r.paciente,
            nss: r.nss ?? "",
            agregado: r.agregado,
          },
          hoy,
          () => null,
        ),
        suspension: {
          fecha: s.fecha,
          de:
            r.origen === "externa" ? "Consulta externa" : r.cama ? `Piso, cama ${r.cama}` : "Piso",
          causa: [s.causa_texto, s.detalle, s.que_falta].filter(Boolean).join("\n"),
          detiene: s.motivo,
          colegiada: r.colegiada === true,
          persona: siHay(entrada.persona),
          entradas: [],
        },
      });
      if (entradas.length < 2) return con(entradas[0] ?? {});
      const caso = con({});
      caso.suspension!.entradas = entradas.map((e) => ({
        persona: String(e.persona),
        nombre: String(e.nombre),
        entro: String(e.entro_en),
        caso: con(e),
      }));
      return caso;
    })
    .sort((a, b) => b.suspension!.fecha.localeCompare(a.suspension!.fecha));
}

const leerAnuncio = (a: Objeto): Anuncio => ({
  dibujo: Object.hasOwn(DIBUJOS, String(a.dibujo)) ? (a.dibujo as Dibujo) : "aviso",
  titulo: siHay(a.titulo),
  texto: siHay(a.texto),
  imagen: siHay(a.imagen),
});

/** Lo que contesta app.atencion_del_dia. */
export function leerAtencion(datos: unknown, direccion: DireccionDeHoja = () => null): Atencion {
  const o = objeto(datos);
  const hoy = String(o.hoy);
  const sinExpediente = new Set(Array.isArray(o.sin_expediente) ? o.sin_expediente : []);
  const turno = (t: Objeto, cerrado: boolean): TurnoAfuera => ({
    id: String(t.id),
    numero: Number(t.numero),
    nombre: String(t.nombre),
    corto: String(t.corto),
    motivo: t.motivo as MotivoTurno,
    fueraDeCupo: t.fuera_de_cupo === true,
    tomado: String(t.tomado_en),
    llamado: siHay(t.llamado_en),
    entro: siHay(t.entro_en),
    cierre: cerrado ? (t.entro_en || !t.llamado_en ? "paso" : "no_llego") : null,
    sinExpediente: sinExpediente.has(t.id),
    caso: t.caso ? leerCaso(objeto(t.caso), hoy, direccion) : null,
  });
  return {
    ...leerTurnosDeHoy(o),
    pagina: leerPagina(objeto(o.pagina)),
    dias: objeto(o.dias) as Record<string, number>,
    avisoMin: Number(o.aviso_min) || 20,
    turnos: lista(o.turnos).map((t) => turno(t, false)),
    pasaron: lista(o.pasaron).map((t) => turno(t, true)),
    listos: [],
    casa: lista(o.casa).map((c) => leerCaso(c, hoy, direccion)),
    suspendidos: [],
    respuestas: Array.isArray(o.respuestas) ? o.respuestas.map(String) : null,
    textos: leerTextosGuardados(o.textos),
    listaSale: o.lista_en_tele !== false,
    anuncios: lista(o.anuncios).map((a) => ({
      id: String(a.id),
      sale: a.sale === true,
      contenido: leerAnuncio(a),
    })),
    quejas: leerQuejas(o.quejas, direccion),
  };
}

/** Lo que contesta app.atencion_quejas_del_mes. */
export function leerQuejas(datos: unknown, direccion: DireccionDeHoja = () => null): Quejas {
  const o = objeto(datos);
  return {
    anio: Number(o.anio),
    total: Number(o.total) || 0,
    desde: String(o.desde),
    primera: siHay(o.primera),
    mes: lista(o.mes).map((q) => ({
      id: String(q.id),
      folio: folioDeQueja(Number(o.anio), Number(q.numero)),
      fecha: String(q.fecha),
      medico: String(q.medico),
      medicoId: String(q.medico_id),
      texto: String(q.texto),
      motivo: siHay(q.motivo),
      solicitud: solicitudDe(q, direccion),
      nombre: String(q.nombre),
      afiliacion: afiliacionLegible(String(q.nss), q.agregado),
      telefono: siHay(q.telefono),
    })),
  };
}

/** Lo que contesta app.tele_de_turnos, solo con lo permitido. */
export function leerTele(datos: unknown, qr: TrazoQR | null): LoDeLaTele {
  const o = objeto(datos);
  if (o.estado !== "abierta") return { estado: o.estado === "espera" ? "espera" : "no_disponible" };
  const deLaTele = (t: Objeto): EnLaTele => ({ numero: Number(t.numero), quien: String(t.quien) });
  const hoy = leerTurnosDeHoy(o);
  const ahora = objeto(o.ahora);
  return {
    estado: "abierta",
    ahora: o.ahora ? { ...deLaTele(ahora), dentro: ahora.dentro === true } : null,
    esperan: lista(o.siguen).length > 0,
    lista: Array.isArray(o.lista)
      ? lista(o.lista).map((t) => ({
          ...deLaTele(t),
          estado: ESTADOS_DEL_TURNO.find((e) => e === t.estado) ?? "espera",
        }))
      : null,
    cupo: hoy.cupo,
    libres: hoy.porAbrir ? 0 : hoy.quedan,
    siguiente: hoy.siguiente,
    sinTurnos: sinTurnosEnLaTele(hoy, o.cerrada === true),
    anuncios: lista(o.anuncios).map(leerAnuncio),
    qr,
  };
}

/** «08:00» → «8:00». */
export const horaCorta = (hora: string): string => hora.replace(/^0(?=\d:)/, "");

const diaDeLaSemana = (fecha: string) => new Date(`${fecha}T00:00:00Z`).getUTCDay() || 7;

/** «las 8:00», «la 1:00». */
const aLas = (hora: string) => `${hora.startsWith("01") ? "la" : "las"} ${horaCorta(hora)}`;

/** «Martes 12 de enero». */
export const diaCompleto = (fecha: string) =>
  `${DIAS_SEMANA[diaDeLaSemana(fecha) - 1].nombre} ${Number(fecha.slice(8))} de ${MESES[Number(fecha.slice(5, 7)) - 1].toLowerCase()}`;

/** «29 de diciembre de 2026». */
export const diaConAnio = (fecha: string) =>
  `${Number(fecha.slice(8))} de ${MESES[Number(fecha.slice(5, 7)) - 1].toLowerCase()} de ${fecha.slice(0, 4)}`;

/** «8:00 de la mañana», «12:30 de la tarde». */
export function horaHablada(hora: string): string {
  const h = Number(hora.slice(0, 2));
  const parte = h < 6 ? "madrugada" : h < 12 ? "mañana" : h < 19 ? "tarde" : "noche";
  return `${h % 12 || 12}${hora.slice(2, 5)} de la ${parte}`;
}

/** «hoy» o «el 26 dic». */
export const cuandoFue = (fecha: string, hoy: string) =>
  fecha === hoy ? "hoy" : `el ${diaYMes(fecha)}`;

/** «180 días · está listo · la pidió 2 veces». */
export const esperaDe = ({ cirugia: x, veces }: Caso) =>
  [
    x && enDias(x.dias),
    x && (x.faltan.length ? "le falta algo" : "está listo"),
    `la pidió ${enVeces(veces)}`,
  ]
    .filter(Boolean)
    .join(" · ");
export const enDias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
export const enVeces = (n: number) => (n === 1 ? "1 vez" : `${n} veces`);

/** «Regrese mañana desde las 8:00.»; si mañana no se atiende, el día que sigue. */
export function mensajeDeFabrica(t: TurnosDeHoy): string {
  const dia = proximoDia(t);
  if (!t.config || !dia) return "Pregunte en jefatura cuándo hay turnos.";
  const largo = diaCompleto(dia.fecha).toLowerCase();
  const cual =
    dia.faltan === 1 ? "mañana" : `el ${dia.faltan < 7 ? largo.replace(/ .*/, "") : largo}`;
  return `Regrese ${cual} desde ${aLas(t.config.abre)}.`;
}

/** El día que sigue en que se dan turnos, y en cuántos días es. */
export function proximoDia({
  config,
  hoy,
  cerrados,
}: Pick<TurnosDeHoy, "config" | "hoy" | "cerrados">): { fecha: string; faltan: number } | null {
  for (let faltan = 1; config && faltan <= 60; faltan++) {
    const fecha = sumarDias(hoy, faltan);
    if (config.dias.includes(diaDeLaSemana(fecha)) && !cerrados.includes(fecha))
      return { fecha, faltan };
  }
  return null;
}

/** Por qué no quedan: que hoy no toque o ya haya pasado la hora no es que se hayan acabado. Null, sí quedan. */
export function sinTurnosHoy(
  t: TurnosDeHoy,
): "Hoy no hay turnos" | "La hora de turnos ya pasó" | "Ya no hay turnos hoy" | null {
  if (!t.config || (t.cupo === 0 && t.dados === 0)) return "Hoy no hay turnos";
  if (t.quedan > 0) return null;
  return t.dados < t.cupo ? "La hora de turnos ya pasó" : "Ya no hay turnos hoy";
}

/** Lo mismo en un renglón, con cuándo regresar; null, ahora sí se dan. */
export function porQueSinTurno(t: TurnosDeHoy): string | null {
  const titulo = sinTurnosHoy(t);
  if (titulo)
    return `${titulo === "Ya no hay turnos hoy" ? "Por hoy ya no hay turnos" : titulo}. ${t.mensaje ?? mensajeDeFabrica(t)}`;
  if (!t.porAbrir) return null;
  const { titulo: cuando, texto } = todaviaNo(t.config!);
  return `${cuando}. ${texto}`;
}

const todaviaNo = (c: ConfigTurnos) => ({
  titulo: `Los turnos se dan ${horarioCorto(c)}`,
  texto: `Vuelva a ${aLas(c.abre)}.`,
});

/** Lo que dice la tele cuando no hay lugares que enseñar. `cerrada`: pasó la hora y el jefe ya no atiende a nadie. */
function sinTurnosEnLaTele(t: TurnosDeHoy, cerrada: boolean) {
  const titulo = sinTurnosHoy(t);
  if (titulo === "Hoy no hay turnos" || titulo === "La hora de turnos ya pasó" || cerrada)
    return {
      titulo:
        titulo === "Hoy no hay turnos"
          ? "Hoy no hay turnos con el jefe"
          : "La hora de turnos ya pasó",
      texto: t.mensaje ?? mensajeDeFabrica(t),
    };
  return t.porAbrir ? todaviaNo(t.config!) : null;
}

/** Lo más que cabe en la lista de la tele. */
export const CASILLAS = 30;
/** Hasta aquí van de cuatro en cuatro; con más, de cinco en cinco y con letra más chica. */
export const CASILLAS_EN_CUATRO = 20;
/**
 * Las casillas de la lista: los turnos y, después, los lugares libres (`quien` null). Con más de 30, salen los que ya
 * pasaron, primero el más viejo, y luego los libres del final: quien espera siempre se ve.
 */
export function casillasDeLaLista(
  turnos: TurnoEnLista[],
  libres: number,
  siguiente: number,
): (TurnoEnLista | { numero: number; estado: "libre"; quien: null })[] {
  const primero = Math.max(siguiente, ...turnos.map((t) => t.numero + 1));
  let sobran = turnos.length + libres - CASILLAS;
  const seVen = turnos.filter(
    (t) => sobran <= 0 || !["paso", "no_llego"].includes(t.estado) || sobran-- <= 0,
  );
  const caben = Math.max(0, Math.min(libres, CASILLAS - seVen.length));
  return [
    ...seVen,
    ...Array.from({ length: caben }, (_, i) => ({
      numero: primero + i,
      estado: "libre" as const,
      quien: null,
    })),
  ].slice(0, CASILLAS);
}

/** Lo mismo que enseña la tele, para verla en chico. */
export function listaParaElJefe(a: Atencion): LaLista {
  const llamado = a.turnos.find((t) => t.llamado);
  return {
    ahora: llamado
      ? { numero: llamado.numero, quien: llamado.corto, dentro: llamado.entro !== null }
      : null,
    lista: [...a.pasaron, ...a.turnos]
      .sort((x, y) => x.numero - y.numero)
      .map((t) => ({
        numero: t.numero,
        quien: t.corto,
        estado: t.cierre ?? (!t.llamado ? "espera" : t.entro ? "dentro" : "pasa"),
      })),
    libres: a.porAbrir ? 0 : a.quedan,
    siguiente: a.siguiente,
    sinTurnos: sinTurnosEnLaTele(a, false),
  };
}

export const horarioCorto = (c: ConfigTurnos) => `de ${horaCorta(c.abre)} a ${horaCorta(c.cierra)}`;

// ── Guardar el horario ────────────────────────────────────────────────────────

/** Lo que cambió en la hoja «Horario de turnos»: cada parte se guarda y choca por su lado. */
export type ParteDelHorario =
  | { que: "horario"; nuevo: DatosDelServicio; visto: Visto<DatosDelServicio>; clave: string }
  | {
      que: "dia";
      fecha: string;
      nuevo: { cupo: number | null };
      visto: Visto<{ cupo: number | null }>;
      clave: string;
    }
  | {
      que: "mensaje";
      nuevo: { mensaje: string | null };
      visto: Visto<{ mensaje: string | null }>;
      clave: string;
    };

export const LARGO_MENSAJE = 80;
const MENSAJE_CORTO = "El mensaje va de 3 a 80 letras.";

export function errorDelHorario(h: {
  config: ConfigTurnos;
  dias: Record<string, number>;
  mensaje: string;
}): string | null {
  const error = errorConfigTurnos(h.config);
  if (error) return error;
  if (Object.values(h.dias).some((n) => !Number.isInteger(n) || n < 0 || n > 500))
    return "El límite de un día va de 0 a 500.";
  const largo = h.mensaje.trim().length;
  return largo > 0 && (largo < 3 || largo > LARGO_MENSAJE) ? MENSAJE_CORTO : null;
}

export const NOMBRES_DEL_DIA: NombresDeDatos = {
  cupo: { nombre: "Turnos ese día", cambio: "El límite de ese día ya cambió" },
};
export const NOMBRES_DEL_MENSAJE: NombresDeDatos = {
  mensaje: { nombre: "Mensaje", cambio: "El mensaje ya cambió" },
};
export const escribirCupo = (_: string, valor: unknown) =>
  typeof valor === "number" ? `${valor} ${valor === 1 ? "turno" : "turnos"}` : "Los de siempre";
export const escribirMensaje = (_: string, valor: unknown) =>
  typeof valor === "string" ? valor : "El de siempre";

// ── Las direcciones fijas: la tele y el paciente ───────────────────────────────────────────────────

export const RUTA_TELE = "/tele";
export const esRutaTele = (ruta: string) => ruta === RUTA_TELE || ruta.startsWith(`${RUTA_TELE}/`);

export type AccionTele = "leer" | "abrir" | "cambiar";
export interface EnlaceDeLaTele {
  /** Null: todavía no hay. */
  id: string | null;
  /** Null, con `id`: se hizo con una clave que el servidor ya no tiene; hay que cambiarla. */
  url: string | null;
}
/** La del paciente, con lo que dice la hoja que se imprime. */
export interface EnlaceDelPaciente extends EnlaceDeLaTele {
  hospital: string;
  servicio: string;
}

/** El jefe quita una queja o la regresa. */
export interface DescartarQueja {
  queja: string;
  nuevo: { descartada: boolean };
  visto: Visto<{ descartada: boolean }>;
  clave: string;
}

// ── Contestar a un paciente ───────────────────────────────────────────────────

export const LARGO_RESPUESTA = 400;
export const RESPUESTAS_DE_FABRICA = [
  "Acuda a la oficina de administración con estos documentos: ",
  "Ya vimos su solicitud. Esta semana revisamos su fecha.",
  "Pase a consulta con su médico para actualizar sus estudios.",
  "Venga con el jefe el próximo lunes y saque turno en la pantalla.",
].map((t) => t.trim());

export function errorDeRespuesta(texto: string): string | null {
  const largo = texto.trim().length;
  return largo < 3 || largo > LARGO_RESPUESTA
    ? `La respuesta va de 3 a ${LARGO_RESPUESTA} letras.`
    : null;
}

export const MAXIMO_DE_RESPUESTAS = 30;
export const escribirRespuestas = (_: string, valor: unknown) =>
  (Array.isArray(valor) ? valor : RESPUESTAS_DE_FABRICA).join("\n");
export const NOMBRES_DE_RESPUESTAS: NombresDeDatos = {
  respuestas: { nombre: "Mis respuestas", cambio: "Las respuestas ya cambiaron" },
};

// ── Los anuncios de la tele ───────────────────────────────────────────────────

export const LARGO_ANUNCIO = 60;
export const LARGO_SEGUNDA = 80;
/** Lo que pesa, a lo más, la imagen que se manda. */
export const BYTES_DE_LA_IMAGEN = 4_000_000;

export const FALTA_EL_ANUNCIO = "Escriba el anuncio";
/** Como se guarda: sin espacios de sobra, y con imagen sin letras. */
export function limpiarAnuncio(a: Anuncio): Anuncio {
  const o = (t: string | null) => (a.imagen ? null : t?.trim() || null);
  return { ...a, titulo: o(a.titulo), texto: o(a.texto) };
}

/** Lo que cambia de un anuncio: lo que dice, si sale o si se borró. Cada parte choca por su lado. */
export type ParteDeAnuncio = { contenido: Anuncio } | { sale: boolean } | { retirado: boolean };
/** `visto` null: es nuevo. */
export interface CambioDeAnuncio {
  id: string;
  nuevo: ParteDeAnuncio;
  visto: Visto<ParteDeAnuncio> | null;
  clave: string;
}
/** Prender o apagar la lista de turnos. */
export interface CambioDeLista {
  nuevo: { sale: boolean };
  visto: Visto<{ sale: boolean }>;
  clave: string;
}
export const NOMBRES_DE_ANUNCIO: NombresDeDatos = {
  contenido: { nombre: "Anuncio", cambio: "El anuncio ya cambió" },
};
export function escribirAnuncio(_: string, valor: unknown): string {
  const a = leerAnuncio(objeto(valor));
  return a.imagen ? "Una imagen" : [a.titulo, a.texto].filter(Boolean).join("\n");
}
