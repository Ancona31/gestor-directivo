/**
 * La página del proveedor de material (migraciones 1285 y 1289): lo que devuelve la base, sus marcas
 * mientras contesta y los textos de cada momento. Puro: sin red ni pantallas. La base vuelve a validar
 * todo. Nunca llega aquí un precio, la operación ni que exista otra empresa.
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import { juntarTextos, type Choque, type DatoCambiado } from "@/lib/dominio/guardado";
import { esFecha } from "./contratos";

export const NOTA_PROVEEDOR_MAX = 300;

// ── Lo que devuelve la base ──────────────────────────────────────────────────────────────────────
export type EstadoProveedor =
  "por_confirmar" | "otra_vez" | "confirmado" | "sin_existencia" | "no_se_confirma";

/** Lo que se sabe de cada clave; `pendiente`: nadie la ha contestado, o hay que confirmarla otra vez. */
export type EstadoClave = "pendiente" | "confirmada" | "sin_existencia";

export interface RenglonDelProveedor {
  /** El de su primera clave: basta para distinguirlo dentro del pedido. */
  id: string;
  tipo: "pieza" | "juego";
  /** Ya con su medida: «Clavillo de Kirschner liso 2.0 mm». */
  nombre: string;
  /** Sus claves (de un juego, solo las que trae su empresa). */
  claves: { id: string; clave: string; estado: EstadoClave }[];
  cantidad: number | null;
  complemento: string | null;
  /** Ya lo había contestado (ahora o antes de cambiar el día). */
  contestado: boolean;
  /** Dijo que sí lo tiene. */
  marcado: boolean;
}

export interface OpcionDelProveedor {
  id: string;
  orden: number;
  nombre: string;
  renglones: RenglonDelProveedor[];
}

interface PacienteDelProveedor {
  id: string;
  paciente: string;
  nss: string;
  agregado: string;
  diagnostico: string;
  medico: string;
  observaciones: string | null;
  opciones: OpcionDelProveedor[];
}

export interface SolicitudDelProveedor extends PacienteDelProveedor {
  fecha: string;
  urgencia: boolean;
  turno: string | null;
  inicio: string | null;
  fin: string | null;
  estado: EstadoProveedor;
  respondible: boolean;
  contestaHasta: string | null;
  diaAntes: string | null;
  /** Cambió la hora o el turno el mismo día después de contestar. */
  cambioDeHora: boolean;
  nota: string;
  opcionesEnTotal: number;
}

export interface ProximoPorProgramar extends PacienteDelProveedor {
  /** El texto exacto que manda la base (hospitalizado o de consulta externa). */
  texto: string;
}

/** Una cirugía que se canceló y llevaba material de su empresa: solo cuál era. */
export interface CirugiaCancelada {
  id: string;
  paciente: string;
  fecha: string;
  urgencia: boolean;
  turno: string | null;
}

export interface RenglonConcentrado {
  id: string;
  tipo: "pieza" | "juego";
  nombre: string;
  claves: string[];
  complementos: string[];
  cantidad: number;
  /** Renglones pedidos sin número: van aparte del total. */
  sinNumero: number;
  cirugias: number;
}

/** El día de hoy de su hospital, hasta dónde ve y la zona con que se escriben las horas. */
export interface DiaDelProveedor {
  hoy: string;
  tope: string;
  zona: string;
}

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numeroONulo = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    : [];

const estadoDeClave = (v: unknown): EstadoClave =>
  v === "confirmada" || v === "sin_existencia" ? v : "pendiente";
const ESTADOS: readonly EstadoProveedor[] = [
  "por_confirmar",
  "otra_vez",
  "confirmado",
  "sin_existencia",
  "no_se_confirma",
];

function opcionesDe(v: unknown): OpcionDelProveedor[] {
  return objetos(v).map((o) => ({
    id: texto(o.opcion_id),
    orden: numeroONulo(o.orden) ?? 1,
    nombre: texto(o.nombre),
    renglones: objetos(o.renglones).map((r, i) => {
      const claves = objetos(r.claves);
      return {
        id: texto(claves[0]?.id) || `${i}`,
        tipo: r.tipo === "juego" ? "juego" : "pieza",
        nombre: texto(r.nombre),
        claves: claves.map((k) => ({
          id: texto(k.id),
          clave: texto(k.clave) + texto(r.terminacion),
          estado: estadoDeClave(k.estado),
        })),
        cantidad: numeroONulo(r.cantidad),
        complemento: textoONulo(r.complemento),
        contestado: claves.length > 0 && claves.every((k) => k.contestada === true),
        marcado: claves.length > 0 && claves.every((k) => k.marcada === true),
      };
    }),
  }));
}

const pacienteDe = (f: Record<string, unknown>): PacienteDelProveedor => ({
  id: texto(f.solicitud_id),
  paciente: texto(f.paciente),
  nss: texto(f.nss),
  agregado: texto(f.agregado),
  diagnostico: texto(f.diagnostico),
  medico: texto(f.medico),
  observaciones: textoONulo(f.observaciones),
  opciones: opcionesDe(f.opciones),
});

export function solicitudesDe(v: unknown): SolicitudDelProveedor[] {
  return objetos(v)
    .filter((f) => esFecha(f.fecha))
    .map((f) => ({
      ...pacienteDe(f),
      fecha: texto(f.fecha),
      urgencia: f.urgencia === true,
      turno: textoONulo(f.turno),
      inicio: textoONulo(f.inicio),
      fin: textoONulo(f.fin),
      estado: ESTADOS.find((e) => e === f.estado) ?? "no_se_confirma",
      respondible: f.respondible === true,
      contestaHasta: textoONulo(f.contesta_hasta),
      diaAntes: textoONulo(f.dia_antes),
      cambioDeHora: textoONulo(f.inicio_antes) !== null || textoONulo(f.turno_antes) !== null,
      nota: texto(f.nota),
      opcionesEnTotal: numeroONulo(f.opciones_en_total) ?? 1,
    }));
}

export const proximosDe = (v: unknown): ProximoPorProgramar[] =>
  objetos(v).map((f) => ({ ...pacienteDe(f), texto: texto(f.texto) }));

export const canceladasDe = (v: unknown): CirugiaCancelada[] =>
  objetos(v)
    .filter((f) => esFecha(f.fecha))
    .map((f) => ({
      id: texto(f.solicitud_id),
      paciente: texto(f.paciente),
      fecha: texto(f.fecha),
      urgencia: f.urgencia === true,
      turno: textoONulo(f.turno),
    }));

export function concentradoDe(v: unknown): RenglonConcentrado[] {
  const lista = (x: unknown) => (Array.isArray(x) ? x.map(texto).filter(Boolean) : []);
  return objetos(v).map((f, i) => ({
    id: String(i),
    tipo: f.tipo === "juego" ? "juego" : "pieza",
    nombre: texto(f.nombre),
    claves: lista(f.claves).map((k) => k + texto(f.terminacion)),
    complementos: lista(f.complementos),
    cantidad: numeroONulo(f.cantidad) ?? 0,
    sinNumero: numeroONulo(f.sin_numero) ?? 0,
    cirugias: numeroONulo(f.cirugias) ?? 0,
  }));
}

// ── Días ─────────────────────────────────────────────────────────────────────────────────────────
const aFecha = (iso: string) => new Date(`${iso}T00:00:00Z`);
export function sumarDias(iso: string, n: number): string {
  const d = aFecha(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** El lunes de su semana. */
export const lunesDe = (iso: string): string =>
  sumarDias(iso, -((aFecha(iso).getUTCDay() + 6) % 7));

const DIA = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const DIA_SIN_SEMANA = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
/** «lunes 15 de junio». */
export const diaLargo = (iso: string): string => DIA.format(aFecha(iso)).replace(",", "");
export const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** «15 de junio al 21 de junio». */
export const rangoDeSemana = (lunes: string): string =>
  `${DIA_SIN_SEMANA.format(aFecha(lunes))} al ${DIA_SIN_SEMANA.format(aFecha(sumarDias(lunes, 6)))}`;

/** «08:00–09:30», en la hora de su hospital. */
export function horario(s: Pick<SolicitudDelProveedor, "inicio" | "fin">, zona: string): string {
  const hora = (iso: string | null) => (iso ? paredEnZona(new Date(iso), zona).slice(11, 16) : "");
  return [hora(s.inicio), hora(s.fin)].filter(Boolean).join("–");
}

/** «Se canceló la cirugía del lunes 15 de junio, turno matutino.» */
export const textoDeCancelada = (c: CirugiaCancelada): string =>
  c.urgencia
    ? `Se canceló la urgencia del ${diaLargo(c.fecha)}.`
    : `Se canceló la cirugía del ${diaLargo(c.fecha)}${c.turno ? `, turno ${c.turno}` : ""}.`;

/** «0000 00 0121»: los diez dígitos en grupos, para leerlos sin perderse. */
export const nssEnGrupos = (nss: string): string =>
  /^\d{10}$/.test(nss) ? `${nss.slice(0, 4)} ${nss.slice(4, 6)} ${nss.slice(6)}` : nss;

// ── Textos ───────────────────────────────────────────────────────────────────────────────────────
export const NOMBRE_ESTADO_PROVEEDOR: Record<EstadoProveedor, string> = {
  por_confirmar: "Por confirmar",
  otra_vez: "Confirma otra vez",
  confirmado: "Confirmado",
  sin_existencia: "Sin existencia",
  no_se_confirma: "No se confirma",
};

export const leFaltaContestar = (s: Pick<SolicitudDelProveedor, "estado">): boolean =>
  s.estado === "por_confirmar" || s.estado === "otra_vez";

/** Las opciones que le agregaron después de contestar las demás. */
const opcionesNuevas = (s: SolicitudDelProveedor): OpcionDelProveedor[] => {
  const nuevas = s.opciones.filter((o) => !o.renglones.some((r) => r.contestado));
  return nuevas.length < s.opciones.length ? nuevas : [];
};

/** Lo que conviene saber de esta cirugía antes de marcar (o null). `aviso` va en naranja. */
export function avisosDeSolicitud(
  s: SolicitudDelProveedor,
  zona: string,
): { texto: string; aviso: boolean }[] {
  if (!s.respondible)
    return [
      {
        texto:
          s.estado === "no_se_confirma"
            ? "Es para hoy: no se confirma. Solo informativo."
            : "Es para hoy: ya no se cambia la respuesta.",
        aviso: false,
      },
    ];
  const avisos: { texto: string; aviso: boolean }[] = [];
  if (s.estado === "otra_vez")
    avisos.push({
      texto: s.diaAntes
        ? `Cambió de día: era el ${diaLargo(s.diaAntes)}. Confirma otra vez.`
        : "Cambió la programación. Confirma otra vez.",
      aviso: true,
    });
  const nuevas = leFaltaContestar(s) ? opcionesNuevas(s) : [];
  if (nuevas.length)
    avisos.push({
      texto: `Material nuevo: ${nuevas.map((o) => `opción ${o.orden}`).join(" y ")}. Lo demás sigue como lo marcaste.`,
      aviso: true,
    });
  if (s.cambioDeHora && s.estado !== "otra_vez") {
    const cuando = [s.turno, horario(s, zona)].filter(Boolean).join(", ");
    avisos.push({
      texto: `Hora nueva: ${cuando}.${leFaltaContestar(s) ? "" : " No tienes que confirmar de nuevo."}`,
      aviso: false,
    });
  }
  return avisos;
}

// ── Sus marcas ───────────────────────────────────────────────────────────────────────────────────
/** De cada opción: los renglones que tiene, o «No la tengo». */
export interface Marcas {
  opciones: Record<string, { si: string[]; no: boolean }>;
  nota: string;
}

/** Lo que ya había contestado viene puesto; lo nuevo, sin marcar. */
export function marcasDe(s: SolicitudDelProveedor): Marcas {
  return {
    nota: s.nota,
    opciones: Object.fromEntries(
      s.opciones.map((o) => {
        const si = o.renglones.filter((r) => r.marcado).map((r) => r.id);
        return [
          o.id,
          {
            si,
            no: !si.length && o.renglones.length > 0 && o.renglones.every((r) => r.contestado),
          },
        ];
      }),
    ),
  };
}

const conOpcion = (m: Marcas, id: string, o: Marcas["opciones"][string]): Marcas => ({
  ...m,
  opciones: { ...m.opciones, [id]: o },
});
export function alternarRenglon(m: Marcas, opcion: string, renglon: string): Marcas {
  const si = m.opciones[opcion]?.si ?? [];
  return conOpcion(m, opcion, {
    si: si.includes(renglon) ? si.filter((x) => x !== renglon) : [...si, renglon],
    no: false,
  });
}
/** «Tengo todo» o, si ya estaba todo, «Quitar marcas». */
export function alternarTodo(m: Marcas, o: OpcionDelProveedor): Marcas {
  const todo = tieneTodo(m, o);
  return conOpcion(m, o.id, { si: todo ? [] : o.renglones.map((r) => r.id), no: false });
}
export const marcarNinguna = (m: Marcas, o: OpcionDelProveedor): Marcas =>
  conOpcion(m, o.id, { si: [], no: true });
export const tieneTodo = (m: Marcas, o: OpcionDelProveedor): boolean =>
  o.renglones.every((r) => m.opciones[o.id]?.si.includes(r.id));

/** Las opciones que aún no dicen nada: sin ellas no se puede confirmar. */
export const sinTocar = (s: SolicitudDelProveedor, m: Marcas): OpcionDelProveedor[] =>
  s.opciones.filter((o) => !m.opciones[o.id]?.si.length && !m.opciones[o.id]?.no);

/** Entre las dos listas van todas sus claves; una sin marcar cuenta como que no la tiene. */
export function respuestaDe(
  s: SolicitudDelProveedor,
  m: Marcas,
): { tengo: string[]; noTengo: string[] } {
  const tengo: string[] = [];
  const noTengo: string[] = [];
  for (const o of s.opciones)
    for (const r of o.renglones)
      (m.opciones[o.id]?.si.includes(r.id) ? tengo : noTengo).push(...r.claves.map((k) => k.id));
  return { tengo, noTengo };
}

const enOrden = (s: SolicitudDelProveedor, m: Marcas): string =>
  JSON.stringify([
    m.nota.trim(),
    s.opciones.map((o) => [
      o.renglones.map((r) => m.opciones[o.id]?.si.includes(r.id) ?? false),
      m.opciones[o.id]?.no ?? false,
    ]),
  ]);
export const cambioAlgo = (s: SolicitudDelProveedor, m: Marcas): boolean =>
  enOrden(s, m) !== enOrden(s, marcasDe(s));

/** Cambia si el pedido, el día o lo contestado cambian: lo que estuviera marcando ya no aplica. */
export const firmaDe = (s: SolicitudDelProveedor): string =>
  JSON.stringify([
    s.fecha,
    s.respondible,
    s.nota,
    s.opciones.map((o) => [
      o.id,
      o.orden,
      o.renglones.map((r) => [r.claves.map((k) => k.id), r.contestado, r.marcado]),
    ]),
  ]);

// ── Dos personas de la misma empresa (1341) ──────────────────────────────────────────────────────
/** Lo que se vio al abrir: el estado de cada clave (por su id) y la nota. */
export type LoQueVio = Record<string, string | null>;

export const loQueVe = (s: SolicitudDelProveedor): LoQueVio => ({
  ...Object.fromEntries(
    s.opciones.flatMap((o) =>
      o.renglones.flatMap((r) => r.claves.map((k): [string, string] => [k.id, k.estado])),
    ),
  ),
  nota: s.nota || null,
});

/** Lo que alguien marcó y no chocó: se vuelve a poner encima de lo que haya cuando se lea de nuevo. */
export interface LoQueNoChoco {
  /** renglón → lo tiene o no. */
  renglones: Record<string, boolean>;
  /** undefined: no la tocó, o chocó. */
  nota?: string;
  visto: LoQueVio;
}

const dicho = (si: boolean): EstadoClave => (si ? "confirmada" : "sin_existencia");

/** «Dejar lo de ahora» suelta solo lo que chocó (un juego, si chocó una de sus claves). */
export function loQueNoChoco(
  s: SolicitudDelProveedor,
  envio: { tengo: readonly string[]; nota: string },
  visto: LoQueVio,
  choque: Choque,
): LoQueNoChoco {
  const choco = new Set(choque.tipo === "egresado" ? [] : choque.datos.map((d) => d.dato));
  const renglones = s.opciones
    .flatMap((o) => o.renglones)
    .flatMap((r): [string, boolean][] => {
      const si = r.claves.every((k) => envio.tengo.includes(k.id));
      const suyo =
        !r.claves.some((k) => choco.has(k.id)) && r.claves.some((k) => visto[k.id] !== dicho(si));
      return suyo ? [[r.id, si]] : [];
    });
  const nota = envio.nota.trim();
  return {
    renglones: Object.fromEntries(renglones),
    nota: !choco.has("nota") && nota !== (visto.nota ?? "") ? nota : undefined,
    visto,
  };
}

/** Lo contestado hasta ahora con lo suyo encima; lo que otra persona cambió mientras tanto no se pisa. */
export function marcasConLoSuyo(s: SolicitudDelProveedor, suyo: LoQueNoChoco): Marcas {
  const base = marcasDe(s);
  return {
    nota: suyo.nota !== undefined && s.nota === (suyo.visto.nota ?? "") ? suyo.nota : base.nota,
    opciones: Object.fromEntries(
      s.opciones.map((o) => {
        const vale = (r: RenglonDelProveedor) =>
          r.id in suyo.renglones &&
          r.claves.every((k) => [suyo.visto[k.id], dicho(suyo.renglones[r.id])].includes(k.estado));
        const si = o.renglones
          .filter((r) => (vale(r) ? suyo.renglones[r.id] : r.marcado))
          .map((r) => r.id);
        const no =
          !si.length && o.renglones.length > 0 && o.renglones.every((r) => vale(r) || r.contestado);
        return [o.id, { si, no }];
      }),
    ),
  };
}

/** Lo mismo, ya guardada su respuesta. */
export const loQueQueda = (envio: {
  tengo: readonly string[];
  noTengo: readonly string[];
  nota: string;
}): LoQueVio => ({
  ...Object.fromEntries(envio.tengo.map((id) => [id, "confirmada"])),
  ...Object.fromEntries(envio.noTengo.map((id) => [id, "sin_existencia"])),
  nota: envio.nota.trim() || null,
});

/** Lo que la tarjeta de choque enseña de una respuesta. */
export interface ChoqueDeRespuesta {
  /** El mismo choque, con las piezas por su nombre y juntas por quien las contestó. */
  choque: Choque;
  tuyo: string;
  alAbrir?: string;
  /** Las dos notas en una, si solo chocó la nota y caben. */
  notaJunta: string | null;
}

/** Las claves que chocaron, escritas: «Tenemos: Placa» y «No tenemos: Tornillos». */
export function choqueDeRespuesta(
  s: SolicitudDelProveedor,
  envio: { tengo: readonly string[]; nota: string },
  visto: LoQueVio,
  choque: Choque,
): ChoqueDeRespuesta {
  if (choque.tipo === "egresado") return { choque, tuyo: "", notaJunta: null };
  const escribir = (tenemos: boolean, ids: readonly string[]): string => {
    const nombres = s.opciones.flatMap((o) =>
      o.renglones.filter((r) => r.claves.some((k) => ids.includes(k.id))).map((r) => r.nombre),
    );
    return `${tenemos ? "Tenemos" : "No tenemos"}: ${[...new Set(nombres)].join(", ")}`;
  };
  const escribirNota = (v: unknown) => (texto(v) ? `Nota: «${texto(v)}»` : "Sin nota");

  const nota = choque.datos.find((d) => d.dato === "nota");
  const claves = choque.datos.filter((d) => d !== nota);
  const juntos = new Map<string, DatoCambiado[]>();
  for (const d of claves) {
    const de = JSON.stringify([d.ahora, d.por?.nombre]);
    juntos.set(de, [...(juntos.get(de) ?? []), d]);
  }
  const datos = [...juntos].map(([dato, ds]) => ({
    ...ds.reduce((a, b) => ((b.en ?? "") > (a.en ?? "") ? b : a)),
    dato,
    ahora: escribir(
      ds[0].ahora === "confirmada",
      ds.map((d) => d.dato),
    ),
  }));
  if (nota) datos.push({ ...nota, ahora: escribirNota(nota.ahora) });

  const ids = claves.map((d) => d.dato);
  const si = ids.filter((id) => envio.tengo.includes(id));
  const no = ids.filter((id) => !envio.tengo.includes(id));
  const mia = envio.nota.trim();
  const junta = nota && !claves.length && mia ? juntarTextos(texto(nota.ahora), mia) : "";
  return {
    choque: { ...choque, datos },
    tuyo: [
      si.length ? escribir(true, si) : null,
      no.length ? escribir(false, no) : null,
      nota ? escribirNota(mia) : null,
    ]
      .filter(Boolean)
      .join("\n"),
    alAbrir:
      !nota && ids.every((id) => visto[id] === "pendiente")
        ? "Al abrir estaba sin contestar"
        : undefined,
    notaJunta:
      junta && junta !== mia && junta !== texto(nota?.ahora) && junta.length <= NOTA_PROVEEDOR_MAX
        ? junta
        : null,
  };
}
