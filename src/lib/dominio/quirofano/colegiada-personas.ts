/**
 * Personas de la colegiada (E4C, 0990–0991; especificación §2 y §6.6 «Personas»; maqueta
 * quirofano-colegiada.html, `cfgPersonas`, opción A que eligió Ángel: un solo panel, lista angosta
 * y editor ancho). Puro: lo usan la pantalla, las acciones y sus pruebas.
 *
 * Quién está en la lista: la gente de la colegiada que dio de alta Acceso (médicos que programan y
 * asistentes) y los moderadores (el jefe dueño de fábrica y los nombrados). Cada uno con su ficha
 * de Quirófano: cargo, servicio del hospital, correo, Telegram y por dónde recibe el enlace.
 */

import { quienYCuando, type QuienCambio } from "@/lib/dominio/guardado";

export type Papel = "medico" | "asistente" | "moderador";
export type Envio = "correo" | "telegram" | "ambos" | "ninguno";

/** Estado del acceso que da Acceso (app.personas_de_la_colegiada). */
export type EstadoAcceso =
  "activo" | "falta_pin" | "codigo_vencido" | "codigo_anulado" | "pin_apagado" | "baja";

export interface AccesoPersona {
  estado: EstadoAcceso;
  tienePin: boolean;
  codigoTipo: "alta" | "pin" | null;
  codigoVenceEn: string | null;
  ultimoIngreso: string | null;
  telefonoTapado: string | null;
}

export interface PersonaColegiada {
  personalId: string;
  fichaId: string | null;
  conFicha: boolean;
  nombre: string;
  papel: Papel;
  deFabrica: boolean;
  cargo: string | null;
  servicioHospitalId: string | null;
  correo: string | null;
  telegram: string | null;
  envio: Envio;
  version: number | null;
  /** Nulo para los moderadores: entran con cuenta, contraseña y huella. */
  acceso: AccesoPersona | null;
}

export interface ServicioDirectorio {
  id: string;
  nombre: string;
  abreviatura: string;
  color: number;
  opera: boolean;
}

export interface Directorio {
  /** La zona del hospital (1444). */
  zona: string | null;
  estrenado: boolean;
  servicios: ServicioDirectorio[];
  personas: PersonaColegiada[];
}

export const NOMBRE_PAPEL: Record<Papel, string> = {
  medico: "Médico de la colegiada",
  asistente: "Asistente",
  moderador: "Moderador",
};

export const PAPEL_CORTO: Record<Papel, string> = {
  medico: "Programa",
  asistente: "Asiste",
  moderador: "Modera",
};

const ESTADOS: readonly EstadoAcceso[] = [
  "activo",
  "falta_pin",
  "codigo_vencido",
  "codigo_anulado",
  "pin_apagado",
  "baja",
];

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** El directorio tal como lo da `app.directorio_colegiada()`. */
export function directorioDeLaBase(datos: unknown): Directorio {
  const d = (datos ?? {}) as Record<string, unknown>;
  const servicios = Array.isArray(d.servicios) ? d.servicios : [];
  const personas = Array.isArray(d.personas) ? d.personas : [];
  return {
    zona: typeof d.zona === "string" ? d.zona : null,
    estrenado: d.estrenado === true,
    servicios: servicios.map((x) => {
      const s = x as Record<string, unknown>;
      return {
        id: String(s.id),
        nombre: String(s.nombre ?? ""),
        abreviatura: String(s.abreviatura ?? ""),
        color: Number(s.color ?? 0),
        opera: s.opera === true,
      };
    }),
    personas: personas.map(personaDeLaBase),
  };
}

export function personaDeLaBase(x: unknown): PersonaColegiada {
  const p = (x ?? {}) as Record<string, unknown>;
  const a = p.acceso as Record<string, unknown> | null | undefined;
  const papel: Papel =
    p.papel === "medico" || p.papel === "asistente" || p.papel === "moderador"
      ? p.papel
      : "asistente";
  const envio: Envio =
    p.envio === "correo" || p.envio === "telegram" || p.envio === "ambos" ? p.envio : "ninguno";
  return {
    personalId: String(p.personal_id),
    fichaId: texto(p.ficha_id),
    conFicha: p.con_ficha === true,
    nombre: String(p.nombre ?? ""),
    papel,
    deFabrica: p.de_fabrica === true,
    cargo: texto(p.cargo),
    servicioHospitalId: texto(p.servicio_hospital_id),
    correo: texto(p.correo),
    telegram: texto(p.telegram),
    envio,
    version: typeof p.version === "number" ? p.version : null,
    acceso: a
      ? {
          estado: (ESTADOS as readonly unknown[]).includes(a.estado)
            ? (a.estado as EstadoAcceso)
            : "falta_pin",
          tienePin: a.tiene_pin === true,
          codigoTipo: a.codigo_tipo === "alta" || a.codigo_tipo === "pin" ? a.codigo_tipo : null,
          codigoVenceEn: texto(a.codigo_vence_en),
          ultimoIngreso: texto(a.ultimo_ingreso),
          telefonoTapado: texto(a.telefono_tapado),
        }
      : null,
  };
}

// ── Correo, Telegram y envío ────────────────────────────────────────────────────────────────────

const CORREO = /^[^@\s]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/;

/** El correo como lo guarda la base (minúsculas, sin espacios) o null si no es válido o está vacío. */
export function correoLimpio(v: string): string | null {
  const c = v.trim().toLowerCase();
  return c && c.length <= 254 && CORREO.test(c) ? c : null;
}

/** «@usuario» de Telegram (acepta sin la arroba) o null. */
export function telegramLimpio(v: string): string | null {
  let t = v.trim();
  if (!t || t === "@") return null;
  if (!t.startsWith("@")) t = `@${t}`;
  return /^@[A-Za-z0-9_]{5,32}$/.test(t) ? t : null;
}

export function recibePorCorreo(e: Envio): boolean {
  return e === "correo" || e === "ambos";
}
export function recibePorTelegram(e: Envio): boolean {
  return e === "telegram" || e === "ambos";
}
export function envioDe(correo: boolean, telegram: boolean): Envio {
  return correo && telegram ? "ambos" : correo ? "correo" : telegram ? "telegram" : "ninguno";
}

/** Lo que le falta para que le llegue el enlace por donde se eligió. */
export function faltantes(p: Pick<PersonaColegiada, "envio" | "correo" | "telegram">): string[] {
  const f: string[] = [];
  if (recibePorCorreo(p.envio) && !p.correo) f.push("falta correo");
  if (recibePorTelegram(p.envio) && !p.telegram) f.push("falta usuario de Telegram");
  return f;
}

/** «Recibe el enlace por correo y Telegram», «No recibe el enlace»… */
export function textoEnvio(p: Pick<PersonaColegiada, "envio" | "correo" | "telegram">): string {
  const c = recibePorCorreo(p.envio) && Boolean(p.correo);
  const t = recibePorTelegram(p.envio) && Boolean(p.telegram);
  const base =
    c && t
      ? "Recibe el enlace por correo y Telegram"
      : c
        ? "Recibe el enlace por correo"
        : t
          ? "Recibe el enlace por Telegram"
          : "No recibe el enlace";
  const f = faltantes(p);
  return f.length ? `${base} · ${f.join(" y ")}` : base;
}

/** Lo que se dice al quitar a alguien. `enlace`: lo que pasó con el enlace público, ya en palabras; null: sigue igual. */
export function avisoAlQuitar(
  nombre: string,
  yaQuitada: { por: QuienCambio | null; en: string | null } | null,
  enlace: string | null,
  zona: string,
  ahora: number = Date.now(),
): { titulo: string; mensaje: string } {
  const antes = yaQuitada && !yaQuitada.por?.tu ? yaQuitada : null;
  const quien = antes ? quienYCuando(antes, zona, ahora) : "";
  return {
    titulo: antes ? `Ya se había quitado a ${nombre}.` : `Se quitó a ${nombre}.`,
    mensaje: [quien ? `${quien}.` : "Ya no entra a la colegiada.", enlace]
      .filter(Boolean)
      .join(" "),
  };
}

/** Estado de un canal para el icono de la lista: recibe, le falta el dato o no recibe. */
export function estadoCanal(
  p: Pick<PersonaColegiada, "envio" | "correo" | "telegram">,
  canal: "correo" | "telegram",
): "si" | "falta" | "no" {
  const pide = canal === "correo" ? recibePorCorreo(p.envio) : recibePorTelegram(p.envio);
  if (!pide) return "no";
  return (canal === "correo" ? p.correo : p.telegram) ? "si" : "falta";
}

// ── Acceso en llano ────────────────────────────────────────────────────────────────────────────

/** «Entra con su PIN», «Sin PIN: le falta su código»… (los moderadores entran con su cuenta). */
export function textoAcceso(p: Pick<PersonaColegiada, "papel" | "acceso">): {
  corto: string;
  largo: string;
  listo: boolean;
} {
  if (!p.acceso)
    return {
      corto: "Cuenta",
      largo: "Entra con cuenta, contraseña y huella.",
      listo: true,
    };
  switch (p.acceso.estado) {
    case "activo":
      return { corto: "Con PIN", largo: "Entra con su nombre y su PIN.", listo: true };
    case "codigo_vencido":
      return {
        corto: "Código vencido",
        largo: "Su código venció sin que creara su PIN. Dale uno nuevo.",
        listo: false,
      };
    case "codigo_anulado":
      return {
        corto: "Código anulado",
        largo: "Su código se anuló por intentos fallidos. Dale uno nuevo.",
        listo: false,
      };
    case "pin_apagado":
      return {
        corto: "PIN apagado",
        largo: "Su PIN se apagó. Dale un código para crear otro.",
        listo: false,
      };
    case "baja":
      return { corto: "De baja", largo: "Ya no entra.", listo: false };
    default:
      return {
        corto: "Sin PIN",
        largo: "Aún no crea su PIN: entra la primera vez con el código de su hoja.",
        listo: false,
      };
  }
}

// ── Lista: orden, filtros y resumen ────────────────────────────────────────────────────────────

export type FiltroPapel = "" | "medico" | "asistente" | "moderador" | "sin_pin" | "falta_dato";

export const FILTROS_PAPEL: readonly { valor: FiltroPapel; texto: string }[] = [
  { valor: "", texto: "Todos los papeles" },
  { valor: "medico", texto: "Programan" },
  { valor: "asistente", texto: "Asisten" },
  { valor: "moderador", texto: "Moderadores" },
  { valor: "sin_pin", texto: "Sin PIN" },
  { valor: "falta_dato", texto: "Con dato faltante" },
];

function normal(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function filtrarPersonas(
  personas: readonly PersonaColegiada[],
  servicios: readonly ServicioDirectorio[],
  q: string,
  servicio: string,
  papel: FiltroPapel,
): PersonaColegiada[] {
  const porId = new Map(servicios.map((s) => [s.id, s]));
  const b = normal(q.trim());
  return personas.filter((p) => {
    if (servicio && p.servicioHospitalId !== servicio) return false;
    if (papel === "medico" || papel === "asistente" || papel === "moderador") {
      if (p.papel !== papel) return false;
    }
    if (papel === "sin_pin" && (!p.acceso || p.acceso.estado === "activo")) return false;
    if (papel === "falta_dato" && !faltantes(p).length && p.servicioHospitalId) return false;
    if (!b) return true;
    const s = p.servicioHospitalId ? porId.get(p.servicioHospitalId) : null;
    return normal(
      [p.nombre, p.cargo, s?.abreviatura, s?.nombre, p.correo, p.telegram]
        .filter(Boolean)
        .join(" "),
    ).includes(b);
  });
}

export interface ResumenPersonas {
  total: number;
  programan: number;
  asisten: number;
  moderadores: number;
  reciben: number;
  porCorreo: number;
  porTelegram: number;
  conFaltante: number;
}

export function resumenPersonas(personas: readonly PersonaColegiada[]): ResumenPersonas {
  const r: ResumenPersonas = {
    total: personas.length,
    programan: 0,
    asisten: 0,
    moderadores: 0,
    reciben: 0,
    porCorreo: 0,
    porTelegram: 0,
    conFaltante: 0,
  };
  for (const p of personas) {
    if (p.papel === "medico") r.programan++;
    else if (p.papel === "asistente") r.asisten++;
    else r.moderadores++;
    const c = estadoCanal(p, "correo") === "si";
    const t = estadoCanal(p, "telegram") === "si";
    if (c) r.porCorreo++;
    if (t) r.porTelegram++;
    if (c || t) r.reciben++;
    if (faltantes(p).length || !p.servicioHospitalId) r.conFaltante++;
  }
  return r;
}

// ── Pegar una lista ────────────────────────────────────────────────────────────────────────────

export interface RenglonPegado {
  renglon: number;
  nombre: string;
  cargo: string | null;
  servicioHospitalId: string | null;
  /** Lo que escribió como servicio y no se encontró. */
  servicioTexto: string | null;
  correo: string | null;
  telegram: string | null;
  /** Qué no está bien del renglón (vacío: se puede agregar). */
  problemas: string[];
}

/**
 * «Agregar varias»: un renglón por persona, «Nombre, Cargo, Servicio[, correo][, @telegram]»
 * (coma, tabulador o punto y coma). El servicio se reconoce por su abreviatura o su nombre (sin
 * acentos). El correo y el usuario de Telegram se reconocen solos en cualquier columna después del
 * servicio.
 */
export function leerListaPegada(
  textoPegado: string,
  servicios: readonly ServicioDirectorio[],
  existentes: readonly Pick<PersonaColegiada, "nombre">[] = [],
): RenglonPegado[] {
  const yaEstan = new Set(existentes.map((p) => normal(p.nombre).replace(/\s+/g, " ")));
  const vistos = new Set<string>();
  const salida: RenglonPegado[] = [];
  textoPegado.split(/\r?\n/).forEach((linea, i) => {
    if (!linea.trim()) return;
    const partes = linea
      .split(/\t|;|,/)
      .map((x) => x.replace(/\s+/g, " ").trim())
      .filter((x, j) => j < 3 || x);
    const [nombre = "", cargo = "", servicio = "", ...resto] = partes;
    const sv = buscarServicio(servicio, servicios);
    const correo = resto.map(correoLimpio).find(Boolean) ?? null;
    const telegram =
      resto
        .filter((x) => !x.includes("@") || x.startsWith("@"))
        .map(telegramLimpio)
        .find(Boolean) ?? null;
    const problemas: string[] = [];
    const clave = normal(nombre).replace(/\s+/g, " ");
    if (nombre.length < 3 || nombre.length > 200) problemas.push("Falta el nombre");
    else if (yaEstan.has(clave)) problemas.push("Ya está en la lista");
    else if (vistos.has(clave)) problemas.push("Repetido");
    if (cargo.length > 120) problemas.push("Cargo muy largo");
    if (!sv) problemas.push(servicio ? `No hay servicio «${servicio}»` : "Falta el servicio");
    vistos.add(clave);
    salida.push({
      renglon: i + 1,
      nombre,
      cargo: cargo || null,
      servicioHospitalId: sv?.id ?? null,
      servicioTexto: sv ? null : servicio || null,
      correo,
      telegram,
      problemas,
    });
  });
  return salida;
}

export function buscarServicio(
  textoServicio: string,
  servicios: readonly ServicioDirectorio[],
): ServicioDirectorio | null {
  const t = normal(textoServicio.trim());
  if (!t) return null;
  return (
    servicios.find((s) => normal(s.abreviatura) === t) ??
    servicios.find((s) => normal(s.nombre) === t) ??
    servicios.find((s) => normal(s.nombre).startsWith(t) && t.length >= 4) ??
    null
  );
}

/** Iniciales para el avatar: «Dra. Ana Chablé Pech» → «AC». */
export function iniciales(nombre: string): string {
  const palabras = nombre
    .replace(/^(dra?|enf|lic|ing|mtr[oa]|c)\.\s*/i, "")
    .split(/\s+/)
    .filter(Boolean);
  return (
    palabras
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** Nombre sin el título: «Dra. Ana Chablé Pech» → «Ana Chablé Pech». */
export function sinTitulo(nombre: string): string {
  return nombre.replace(/^(dra?|enf|lic|ing|mtr[oa])\.\s*/i, "").trim();
}
