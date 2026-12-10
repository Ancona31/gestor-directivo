import { fechaMerida, paredMerida } from "@/lib/dominio/fechas";
import { fechaCorta } from "@/lib/dominio/plantilla";

/**
 * Jefatura › Accesos (docs/especificacion/acceso.md §3 y §7; maqueta J, K y F). Reglas puras de la
 * pantalla: textos de estado y grupo, último ingreso relativo, acciones del «⋯» y la lista pegada
 * de «Agregar personas». Las fechas, en el reloj del servicio (fechas.ts).
 */

/** Estados de app.accesos_del_servicio (0807) y de app.personas_de_la_colegiada (0810). */
export type EstadoAcceso =
  "activo" | "falta_pin" | "codigo_vencido" | "pin_apagado" | "termina_rotacion" | "baja";

export type GrupoAcceso = "medico_base" | "residente" | "colegiada";

export type TonoEstado = "verde" | "amarillo" | "naranja" | "rojo" | "azul" | "gris";

export interface PersonaAcceso {
  id: string;
  nombre: string;
  grupo: GrupoAcceso;
  /** Grado del residente («R2») o servicio de origen de la colegiada. */
  detalle: string | null;
  estado: EstadoAcceso;
  /** Su código vigente sin usar (el más reciente), si tiene. */
  codigo: { tipo: "alta" | "pin"; venceEn: string } | null;
  /** Código vencido: cuándo venció su código de alta más reciente (0814); si no, null. */
  vencioEn: string | null;
  /** Fin de rotación (AAAA-MM-DD). */
  fin: string | null;
  ultimoIngreso: string | null;
  equipos: number;
  /** Residente sin foto vigente (0809). */
  faltaFoto: boolean;
  /** Versión de su fila de personal (dar de baja). Nula en la colegiada (solo se lista). */
  version: number | null;
}

/** Estado y su tono, como la maqueta (Activo, Falta crear PIN, Código vencido…). */
export function textoEstado(
  p: Pick<PersonaAcceso, "estado" | "fin">,
  anio?: number,
): { texto: string; tono: TonoEstado } {
  switch (p.estado) {
    case "activo":
      return { texto: "Activo", tono: "verde" };
    case "falta_pin":
      return { texto: "Falta crear PIN", tono: "amarillo" };
    case "codigo_vencido":
      return { texto: "Código vencido", tono: "naranja" };
    case "pin_apagado":
      return { texto: "PIN apagado", tono: "rojo" };
    case "termina_rotacion":
      return {
        texto: p.fin ? `Termina rotación el ${fechaCorta(p.fin, anio)}` : "Termina rotación",
        tono: "azul",
      };
    case "baja":
      return { texto: "Dado de baja", tono: "gris" };
  }
}

/**
 * Las insignias del renglón: el estado y, si falta la foto, «Falta su foto». Un activo sin foto
 * solo lleva «Falta su foto» (maqueta J).
 */
export function insigniasDe(
  p: Pick<PersonaAcceso, "estado" | "fin" | "faltaFoto">,
  anio?: number,
): { texto: string; tono: TonoEstado }[] {
  const foto = { texto: "Falta su foto", tono: "amarillo" as const };
  if (p.faltaFoto && p.estado === "activo") return [foto];
  return p.faltaFoto && p.estado !== "baja" ? [textoEstado(p, anio), foto] : [textoEstado(p, anio)];
}

/** «Médico de base», «Residente R2», «Colegiada · Anestesiología». */
export function textoGrupo(p: Pick<PersonaAcceso, "grupo" | "detalle">): string {
  if (p.grupo === "medico_base") return "Médico de base";
  if (p.grupo === "residente") return p.detalle ? `Residente ${p.detalle}` : "Residente";
  return p.detalle ? `Colegiada · ${p.detalle}` : "Colegiada";
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «16 dic» (con año si no es el de `ahora`). */
export function diaCorto(iso: string, ahora: Date): string {
  const dia = fechaMerida(new Date(iso));
  const [a, m, d] = dia.split("-").map(Number);
  const anio = Number(fechaMerida(ahora).slice(0, 4));
  return `${d} ${MESES[m - 1]}${a !== anio ? ` ${a}` : ""}`;
}

/**
 * Último ingreso como lo pinta la maqueta: «Hoy 10:42», «Ayer», «Hace 3 días», «5 dic». Código
 * vencido: «Venció el 5 dic». Sin ingreso: si tiene código de la hoja vigente, «Código hasta el
 * 16 dic»; si no, «—».
 */
export function textoUltimoIngreso(
  p: Pick<PersonaAcceso, "ultimoIngreso" | "codigo" | "estado" | "vencioEn">,
  ahora: Date,
): string {
  if (p.estado === "baja") return "—";
  if (p.estado === "codigo_vencido" && p.vencioEn)
    return `Venció el ${diaCorto(p.vencioEn, ahora)}`;
  if (p.ultimoIngreso) return cuandoFue(p.ultimoIngreso, ahora);
  if (p.codigo?.tipo === "alta") return `Código hasta el ${diaCorto(p.codigo.venceEn, ahora)}`;
  return "—";
}

/** «Hoy 10:42», «Ayer», «Hace 3 días» (hasta 6) o «5 dic». */
export function cuandoFue(iso: string, ahora: Date): string {
  const instante = new Date(iso);
  const dias = Math.round(
    (Date.parse(fechaMerida(ahora)) - Date.parse(fechaMerida(instante))) / 86_400_000,
  );
  if (dias <= 0) return `Hoy ${paredMerida(instante).slice(11, 16)}`;
  if (dias === 1) return "Ayer";
  if (dias < 7) return `Hace ${dias} días`;
  return diaCorto(iso, ahora);
}

/** Nombre corto de la maqueta («Dr. Kevin Borrador»): las tres primeras palabras. */
export function nombreTres(nombre: string): string {
  return nombre.trim().split(/\s+/).slice(0, 3).join(" ");
}

export type AccionAcceso =
  | "reimprimir"
  | "codigo_nuevo"
  | "codigo_pin"
  | "fecha_fin"
  | "cerrar_equipos"
  | "anular_codigo"
  | "ver_equipos";

/** Etiquetas del «⋯» (maqueta J), en su orden. */
export const ETIQUETA_ACCION: Readonly<Record<AccionAcceso, string>> = {
  reimprimir: "Reimprimir su código",
  codigo_nuevo: "Imprimir código nuevo",
  codigo_pin: "Dar código para crear PIN nuevo",
  fecha_fin: "Cambiar fecha de fin",
  cerrar_equipos: "Cerrar sus equipos",
  anular_codigo: "Anular su código",
  ver_equipos: "Ver sus equipos",
};

/**
 * Acciones del «⋯» por estado (maqueta J, accionesDe) más «Anular su código» si tiene uno vigente y
 * «Ver sus equipos» si tiene alguno. «Quitar foto» y «Dar de baja» las agrega la pantalla.
 */
export function accionesDe(
  p: Pick<PersonaAcceso, "estado" | "codigo" | "equipos" | "grupo">,
): AccionAcceso[] {
  if (p.grupo === "colegiada" || p.estado === "baja") return [];
  const base: AccionAcceso[] = {
    falta_pin: ["reimprimir"] as AccionAcceso[],
    codigo_vencido: ["codigo_nuevo"] as AccionAcceso[],
    pin_apagado: ["codigo_pin"] as AccionAcceso[],
    termina_rotacion: ["codigo_pin", "fecha_fin", "cerrar_equipos"] as AccionAcceso[],
    activo: ["codigo_pin", "cerrar_equipos"] as AccionAcceso[],
  }[p.estado];
  const extra: AccionAcceso[] = [];
  if (p.codigo) extra.push("anular_codigo");
  if (p.equipos > 0) extra.push("ver_equipos");
  return [...base, ...extra];
}

/** Sin acentos, minúsculas y un espacio entre palabras (app.nombre_normalizado, 0805). */
export function nombreNormalizado(nombre: string): string {
  return nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export const MAXIMO_PERSONAS = 200;

/**
 * Renglones de la lista pegada: sin espacios de más, sin vacíos y sin repetidos (el mismo nombre
 * escrito dos veces cuenta una). Acepta lo que se copia de Excel (tabuladores) o de WhatsApp.
 */
export function lineasDeNombres(texto: string): string[] {
  const vistos = new Set<string>();
  const lineas: string[] = [];
  for (const crudo of texto.split(/\r?\n/)) {
    const limpio = crudo.replace(/\s+/g, " ").trim();
    const clave = nombreNormalizado(limpio);
    if (!limpio || vistos.has(clave)) continue;
    vistos.add(clave);
    lineas.push(limpio);
  }
  return lineas;
}

/** Un nombre que la base acepta: al menos 3 letras. */
export function nombreSuficiente(nombre: string): boolean {
  return (nombre.match(/\p{L}/gu) ?? []).length >= 3;
}

/** Cuántos renglones son nuevos frente a la lista que ya se ve (antes de preguntar a la base). */
export function cuantasNuevas(lineas: readonly string[], existentes: readonly string[]): number {
  const ya = new Set(existentes.map(nombreNormalizado));
  return lineas.filter((l) => nombreSuficiente(l) && !ya.has(nombreNormalizado(l))).length;
}

/** «Se agregarán 5 personas. Cada una recibe un código de un solo uso, válido hasta el 16 dic.» */
export function resumenPrevia(nuevas: number, hasta: string): string {
  if (nuevas === 0) return "No hay nadie nuevo que agregar.";
  return `Se agregarán ${nuevas} ${nuevas === 1 ? "persona" : "personas"}. Cada una recibe un código de un solo uso, válido hasta el ${hasta}.`;
}

/** Renglón del registro de la ficha (maqueta F1: «Entró desde un equipo nuevo»). */
export const TEXTO_EVENTO: Readonly<Record<string, string>> = {
  equipo_nuevo: "Entró desde un equipo nuevo",
  entrada_pin: "Entró con su nombre y PIN",
  entrada_passkey: "Entró con su huella o cara",
  codigo_usado: "Usó un código de un solo uso",
  pin_definido: "Creó su PIN",
  codigo_alta_creado: "Recibió un código de la hoja",
  codigo_pin_dado: "Recibió un código para crear PIN nuevo",
  pin_pausado: "Su PIN se pausó por intentos fallidos",
  pin_apagado: "Su PIN se apagó por intentos fallidos",
  passkey_registrada: "Activó su huella o cara",
  foto_cambiada: "Cambió su foto",
  foto_quitada: "Se quitó su foto",
  accesos_cerrados_por_persona: "Cerró todos sus accesos",
  dispositivo_cerrado_por_persona: "Cerró uno de sus equipos",
  enlace_migrado: "Dejó su enlace y entra con PIN",
  acceso_vencido: "Terminó su acceso",
};

/** «iPhone · Safari», «Mac · Chrome»…: lo justo para reconocer el aparato. */
export function aparato(navegador: string | null): {
  nombre: string;
  icono: "telefono" | "barra-lateral";
} {
  const ua = navegador ?? "";
  const movil = /iPhone|Android|Mobile/i.test(ua);
  const sistema = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "Dispositivo";
  const programa = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : null;
  return {
    nombre: programa ? `${sistema} · ${programa}` : sistema,
    icono: movil || /iPad/.test(ua) ? "telefono" : "barra-lateral",
  };
}

/** Busca por nombre o grupo, sin acentos ni mayúsculas. */
export function coincideBusqueda(p: Pick<PersonaAcceso, "nombre">, texto: string): boolean {
  const q = nombreNormalizado(texto);
  if (!q) return true;
  const nombre = nombreNormalizado(p.nombre);
  return q.split(" ").every((t) => nombre.includes(t));
}
