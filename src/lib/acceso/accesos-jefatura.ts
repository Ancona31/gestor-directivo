import { diaYMes, horaDe, hoyOAyer } from "./cuando";
import { diasNaturalesEn, fechaEn } from "@/lib/dominio/fechas";
import type { PeriodoDeFuera } from "@/lib/dominio/agenda";
import { fechaCorta } from "@/lib/dominio/plantilla";
import { etiquetaProveedor } from "./proveedor";

/**
 * Jefatura › Accesos (docs/especificacion/acceso.md §3 y §7; maqueta J, K y F). Reglas puras de la
 * pantalla: textos de estado y grupo, último ingreso relativo, acciones del «⋯» y la lista pegada
 * de «Agregar personas». Las fechas, en el reloj del servicio (fechas.ts).
 */

/** Estados de app.accesos_del_servicio (0807) y de app.personas_de_la_colegiada (0810). */
export type EstadoAcceso =
  | "activo"
  | "falta_pin"
  | "codigo_vencido"
  | "codigo_anulado"
  | "pin_apagado"
  | "termina_rotacion"
  | "baja";

/** Grupos de la lista de Jefatura › Accesos (los proveedores van en su propia lista, debajo). */
export type GrupoAcceso = "medico_base" | "residente" | "colegiada" | "proveedor";

export type TonoEstado = "verde" | "amarillo" | "naranja" | "rojo" | "azul" | "gris";

/** Último envío del código vigente (public.envios_codigo, 0816). */
export interface EnvioDeCodigo {
  canal: "telegram" | "compartido" | "hoja";
  estado: string;
  en: string;
}

export interface PersonaAcceso {
  id: string;
  nombre: string;
  grupo: GrupoAcceso;
  /** Grado del residente («R2»), servicio de origen de la colegiada o empresa del proveedor. */
  detalle: string | null;
  estado: EstadoAcceso;
  /** Su código vigente sin usar (el más reciente), si tiene. */
  codigo: { tipo: "alta" | "pin"; venceEn: string } | null;
  /** Código vencido: cuándo venció su código de alta más reciente (0814); si no, null. */
  vencioEn: string | null;
  /** Fin de rotación (AAAA-MM-DD). */
  fin: string | null;
  /** Suplente de fuera: los días que entra, o nulo si ya no suple a nadie. Sin definir, es del servicio. */
  fuera?: PeriodoDeFuera | null;
  ultimoIngreso: string | null;
  equipos: number;
  /** Residente sin foto vigente (0809). */
  faltaFoto: boolean;
  /** «···· 0177», o null sin teléfono (0816). El completo solo en la ficha (leerTelefono). */
  telefonoTapado: string | null;
  /** Último envío de su código vigente, o null. */
  envio: EnvioDeCodigo | null;
  /** Solo proveedores: su cuenta está ligada con una empresa de Material. */
  ligada?: boolean;
  /** Solo proveedores: el id de esa empresa, la tenga o no activa Material. */
  referencia?: string | null;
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
    case "codigo_anulado":
      return { texto: "Código anulado: mándale otro", tono: "rojo" };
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
  p: Pick<PersonaAcceso, "estado" | "fin" | "faltaFoto" | "fuera">,
  anio?: number,
): { texto: string; tono: TonoEstado }[] {
  if (p.fuera !== undefined && p.estado !== "baja") {
    if (!p.fuera || p.fuera.cuando === "antes")
      return [{ texto: "De fuera, sin acceso", tono: "gris" }];
    const { cuando, desde, hasta } = p.fuera;
    const dias =
      cuando === "ahora"
        ? `hasta el ${fechaCorta(hasta, anio)}`
        : `desde el ${fechaCorta(desde, anio)}`;
    const suyos = { texto: `De fuera, ${dias}`, tono: "azul" as const };
    return p.estado === "activo" || p.estado === "termina_rotacion"
      ? [suyos]
      : [textoEstado(p, anio), suyos];
  }
  const foto = { texto: "Falta su foto", tono: "amarillo" as const };
  if (p.faltaFoto && p.estado === "activo") return [foto];
  return p.faltaFoto && p.estado !== "baja" ? [textoEstado(p, anio), foto] : [textoEstado(p, anio)];
}

/** «Médico de base», «Residente R2», «Colegiada · Anestesiología», «Proveedor · Implantes». */
export function textoGrupo(p: Pick<PersonaAcceso, "grupo" | "detalle">): string {
  if (p.grupo === "medico_base") return "Médico de base";
  if (p.grupo === "residente") return p.detalle ? `Residente ${p.detalle}` : "Residente";
  if (p.grupo === "proveedor") return etiquetaProveedor(p.detalle);
  return p.detalle ? `Colegiada · ${p.detalle}` : "Colegiada";
}

/** «16 dic» (con año si no es el de `ahora`). */
export function diaCorto(iso: string, ahora: Date, zona: string): string {
  const anio = fechaEn(new Date(iso), zona).slice(0, 4);
  return `${diaYMes(iso, zona)}${anio !== fechaEn(ahora, zona).slice(0, 4) ? ` ${anio}` : ""}`;
}

/**
 * Último ingreso como lo pinta la maqueta: «Hoy 10:42», «Ayer», «Hace 3 días», «5 dic». Código
 * vencido: «Venció el 5 dic». Código anulado por intentos: «Mándale otro código». Sin ingreso y con
 * código de alta vigente: cómo va su entrega (textoEnvio); si no, «—».
 */
export function textoUltimoIngreso(
  p: Pick<PersonaAcceso, "ultimoIngreso" | "codigo" | "estado" | "vencioEn" | "envio">,
  ahora: Date,
  zona: string,
): string {
  if (p.estado === "baja") return "—";
  if (p.estado === "codigo_vencido" && p.vencioEn)
    return `Venció el ${diaCorto(p.vencioEn, ahora, zona)}`;
  if (p.estado === "codigo_anulado") return "Mándale otro código";
  if (p.ultimoIngreso) return cuandoFue(p.ultimoIngreso, ahora, zona);
  return textoEnvio(p, ahora, zona) ?? "—";
}

/** Todavía no hay un PIN que sirva: ni lo ha creado, ni su código sigue en pie. */
export function sinPin(p: Pick<PersonaAcceso, "estado"> | null | undefined): boolean {
  return p ? tipoDeCodigoPara(p) === "alta" : false;
}

/** Nunca ha entrado: está en la lista y le toca crear su PIN con su código. */
export function aunNoEntra(
  p: Pick<PersonaAcceso, "estado" | "ultimoIngreso"> | null | undefined,
): boolean {
  return sinPin(p) && !p?.ultimoIngreso;
}

/** «su código sirve hasta el 3 ene», «su código venció el 17 dic», «su código se anuló» o «sin código». */
export function textoDeSuCodigo(
  p: Pick<PersonaAcceso, "estado" | "codigo" | "vencioEn">,
  ahora: Date,
  zona: string,
): string {
  if (p.codigo) return `su código sirve hasta el ${diaCorto(p.codigo.venceEn, ahora, zona)}`;
  if (p.estado === "codigo_anulado") return "su código se anuló";
  if (p.vencioEn) return `su código venció el ${diaCorto(p.vencioEn, ahora, zona)}`;
  return "sin código";
}

/** «10:42» si fue hoy; si no, «5 dic». */
function horaODia(iso: string, ahora: Date, zona: string): string {
  return hoyOAyer(iso, ahora, zona) === "hoy" ? horaDe(iso, zona) : diaCorto(iso, ahora, zona);
}

/**
 * Cómo va la entrega de su código de alta vigente (maqueta acceso-telegram.html, sección 5; donde
 * antes iba «Código hasta el…»): «Entregado por Telegram · 10:42», «Enviado por Telegram · 10:42»
 * (sin confirmar), «Lo compartiste tú · 10:45», «Hoja entregada · 10:45» o «Falta entregar su
 * código». Null si no tiene código de alta vigente.
 */
export function textoEnvio(
  p: Pick<PersonaAcceso, "codigo" | "envio">,
  ahora: Date,
  zona: string,
): string | null {
  if (p.codigo?.tipo !== "alta") return null;
  const e = p.envio;
  if (!e) return "Falta entregar su código";
  const cuando = horaODia(e.en, ahora, zona);
  if (e.canal === "telegram" && e.estado === "entregado")
    return `Entregado por Telegram ·\u00a0${cuando}`;
  if (e.canal === "telegram" && e.estado === "pendiente")
    return `Enviado por Telegram ·\u00a0${cuando}`;
  if (e.canal === "compartido") return `Lo compartiste tú ·\u00a0${cuando}`;
  if (e.canal === "hoja") return `Hoja entregada ·\u00a0${cuando}`;
  return "Falta entregar su código";
}

/** «Hoy 10:42», «Ayer», «Hace 3 días» (hasta 6) o «5 dic». */
export function cuandoFue(iso: string, ahora: Date, zona: string): string {
  const dias = diasNaturalesEn(new Date(iso), ahora, zona);
  if (dias <= 0) return `Hoy ${horaDe(iso, zona)}`;
  if (dias === 1) return "Ayer";
  if (dias < 7) return `Hace ${dias} días`;
  return diaCorto(iso, ahora, zona);
}

/** Nombre corto de la maqueta («Dr. Kevin Borrador»): las tres primeras palabras. */
export function nombreTres(nombre: string): string {
  // «de», «los»… no cuentan: «Dra. María de los Ángeles Fernández…» → «Dra. María de los Ángeles».
  const salida: string[] = [];
  let cuenta = 0;
  for (const palabra of nombre.trim().split(/\s+/).filter(Boolean)) {
    salida.push(palabra);
    if (!PARTICULAS.has(palabra.toLowerCase())) cuenta += 1;
    if (cuenta === 3) break;
  }
  return salida.join(" ");
}

const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "e"]);

/**
 * nombreTres para un título: el tratamiento va pegado al nombre con un espacio que no se parte
 * («Código para Dr. / Héctor…» nunca deja «Dr.» solo al final del renglón).
 */
export function nombreParaTitulo(nombre: string): string {
  return nombreTres(nombre).replace(/^([\p{L}]{1,5}\.)\s+/u, "$1 ");
}

export type AccionAcceso =
  | "codigo_alta"
  | "codigo_pin"
  | "telefono"
  | "fecha_fin"
  | "cerrar_equipos"
  | "anular_codigo"
  | "ver_equipos"
  | "cambiar_datos";

/**
 * Etiquetas del «⋯» (maqueta J y acceso-telegram.html, secciones 4 y 5), en su orden. La del
 * teléfono lleva el número tapado (etiquetaAccion).
 */
export const ETIQUETA_ACCION: Readonly<Record<AccionAcceso, string>> = {
  codigo_alta: "Mandar otro código de alta",
  codigo_pin: "Mandar código para crear PIN nuevo",
  telefono: "Agregar teléfono",
  fecha_fin: "Cambiar fecha de fin",
  cerrar_equipos: "Cerrar sus equipos",
  anular_codigo: "Anular su código",
  ver_equipos: "Ver sus equipos",
  cambiar_datos: "Cambiar datos",
};

/** «Teléfono: ···· 0134» (tapado en el menú; el completo solo en la ficha) o «Agregar teléfono». */
export function etiquetaAccion(
  accion: AccionAcceso,
  p: Pick<PersonaAcceso, "telefonoTapado">,
): string {
  if (accion === "telefono" && p.telefonoTapado) return `Teléfono: ${p.telefonoTapado}`;
  return ETIQUETA_ACCION[accion];
}

/** ¿Le toca un código de alta (aún no tiene un PIN que sirva) o uno para crear PIN nuevo? */
export function tipoDeCodigoPara(p: Pick<PersonaAcceso, "estado">): "alta" | "pin" {
  return p.estado === "falta_pin" || p.estado === "codigo_vencido" || p.estado === "codigo_anulado"
    ? "alta"
    : "pin";
}

/**
 * Desde qué día se le puede dar un código al de fuera: el de alta, que dura 7 días, desde unos días
 * antes de entrar; el de PIN nuevo, que dura minutos, desde su primer día.
 */
const codigoDesde = (fuera: PeriodoDeFuera, estado?: EstadoAcceso): string =>
  estado && tipoDeCodigoPara({ estado }) === "pin" ? fuera.desde : fuera.codigoDesde;

/** ¿Se le puede dar un código hoy? Al de fuera, solo cerca de sus días y hasta que termina. */
export const recibeCodigo = (
  { fuera, estado }: Pick<PersonaAcceso, "fuera"> & { estado?: EstadoAcceso },
  hoy: string,
): boolean =>
  fuera === undefined || (!!fuera && fuera.cuando !== "antes" && codigoDesde(fuera, estado) <= hoy);

/** Aún no tiene un PIN que sirva y hoy se le puede dar su código: lo que se le reclama al jefe. */
export const leFaltaSuPin = (
  p: Pick<PersonaAcceso, "estado" | "fuera"> | null | undefined,
  hoy: string,
): boolean => !!p && tipoDeCodigoPara(p) === "alta" && recibeCodigo(p, hoy);

/** ¿Cuenta en «X de Y ya crearon su PIN»? El de fuera, solo en sus días (como la base, 1441). */
export const cuentaParaElPin = (p: Pick<PersonaAcceso, "fuera"> | null | undefined): boolean =>
  p?.fuera === undefined || p.fuera?.cuando === "ahora";

/** Los días que lleva la hoja de códigos: hasta cuándo entra y, si aún no empieza, desde cuándo. */
export const diasDeLaHoja = (
  p: Pick<PersonaAcceso, "fin" | "fuera"> | null | undefined,
): { fin: string | null; desde: string | null } => ({
  fin: p?.fuera?.hasta ?? p?.fin ?? null,
  desde: p?.fuera?.cuando === "despues" ? p.fuera.desde : null,
});

/** Por qué no se le puede dar un código todavía; nulo si sí se puede. */
export function textoSinCodigo(
  p: Pick<PersonaAcceso, "fuera"> & { estado?: EstadoAcceso },
  hoy: string,
  anio?: number,
): string | null {
  if (recibeCodigo(p, hoy)) return null;
  return p.fuera?.cuando === "despues"
    ? `Su código se manda desde el ${fechaCorta(codigoDesde(p.fuera, p.estado), anio)}`
    : "Ya no suple a nadie: no tiene acceso";
}

/**
 * Acciones del «⋯» por estado (maqueta J y acceso-telegram.html 5A: quien ya tiene PIN ve «Mandar
 * código para crear PIN nuevo» en lugar de «Mandar otro código de alta»), el teléfono, más «Anular
 * su código» si tiene uno vigente y «Ver sus equipos» si tiene alguno. «Quitar foto» y «Dar de baja»
 * las agrega la pantalla. El proveedor tiene el MISMO menú (todos entran igual), más «Cambiar datos»
 * (nombre y empresa) después del teléfono (maqueta acceso-telegram.html, 9A).
 */
export function accionesDe(
  p: Pick<PersonaAcceso, "estado" | "codigo" | "equipos" | "grupo" | "fuera">,
  hoy = "",
): AccionAcceso[] {
  if (p.grupo === "colegiada" || p.estado === "baja") return [];
  const codigo: AccionAcceso = tipoDeCodigoPara(p) === "alta" ? "codigo_alta" : "codigo_pin";
  const resto: AccionAcceso[] =
    p.estado === "termina_rotacion"
      ? p.fuera === undefined
        ? ["fecha_fin", "cerrar_equipos"]
        : ["cerrar_equipos"]
      : p.estado === "activo"
        ? ["cerrar_equipos"]
        : [];
  const extra: AccionAcceso[] = [];
  if (p.codigo) extra.push("anular_codigo");
  if (p.equipos > 0) extra.push("ver_equipos");
  const datos: AccionAcceso[] = p.grupo === "proveedor" ? ["cambiar_datos"] : [];
  return [...(recibeCodigo(p, hoy) ? [codigo] : []), "telefono", ...datos, ...resto, ...extra];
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
  codigo_enviado: "Se le mandó su código",
  codigo_anulado_fallos: "Su código se anuló por 5 intentos fallidos",
  telefono_cambiado: "Se guardó su teléfono",
  telefono_quitado: "Se quitó su teléfono",
  pin_pausado: "Su PIN se pausó por intentos fallidos",
  pin_apagado: "Su PIN se apagó por intentos fallidos",
  passkey_registrada: "Activó su huella o cara",
  foto_cambiada: "Cambió su foto",
  foto_quitada: "Se quitó su foto",
  accesos_cerrados_por_persona: "Cerró todos sus accesos",
  dispositivo_cerrado_por_persona: "Cerró uno de sus equipos",
  enlace_migrado: "Dejó su enlace y entra con PIN",
  acceso_vencido: "Terminó su acceso",
  proveedor_alta: "Se le dio acceso como proveedor",
  proveedor_cambio: "Se cambiaron sus datos",
  solicitud_autorizada: "Pidió acceso con el enlace y se autorizó",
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
