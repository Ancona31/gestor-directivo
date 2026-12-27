/**
 * Proveedores y contratos de material de osteosíntesis (docs/especificacion/
 * material-de-osteosintesis.md §2 y §3; migraciones 1268–1269): lectura de filas, textos de la
 * pantalla, validaciones del lado del cliente y «quién lo trae» de un sistema. Lógica pura: sin
 * red, sin React. Solo la jefatura ve esto (hay precios).
 */
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { quienLoCambio, quienYCuando, type Choque } from "@/lib/dominio/guardado";
import { comparable } from "./claves";
import type { CambioProveedor } from "./cambios";
import type { CargaExcel } from "./cotejo";
import type { BorradorSistema, ClaveDeJuego, JuegoMaterial, RenglonSistema } from "./sistemas";
import { conLoDeAhora, conLoVistoAntes } from "./tras-rechazo";
import { conUid, juegoComoRenglon, NOMBRE_SISTEMA_MAX, piezaComoRenglon } from "./sistemas";

export const NOMBRE_EMPRESA_MAX = 120;
export const NUMERO_CONTRATO_MAX = 60;
export const PARTIDA_MAX = 120;
export const NOMBRE_GRUPO_MAX = 120;
export const NOTA_EXTENSION_MAX = 200;
export const CLAVES_GRUPO_MAX = 300;
/** Un peso por debajo del límite de numeric(14, 2). */
export const MONTO_MAX = 999_999_999_999.99;

/** desactivado: se desactivó desde la pantalla (1270); desde ese día no trae nada. */
export type EstadoContrato = "vigente" | "extension" | "proximo" | "anterior" | "desactivado";

export interface FilaEmpresa {
  id: string;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  /** false: desactivado (no recibe contratos nuevos; su historia se queda). */
  activo: boolean;
  version: number;
  contratos: number;
  /** El contrato que resume la lista (vigente o en extensión; si no, el más reciente). */
  contratoId: string | null;
  anio: number | null;
  estado: EstadoContrato | null;
  grupos: number;
  claves: number;
}

export interface ExtensionContrato {
  id: string;
  desde: string;
  monto: number | null;
  nota: string | null;
  version: number;
}

export interface GrupoResumen {
  id: string;
  nombre: string;
  claves: number;
  sinPrecio: number;
  pasaEn: string | null;
}

export interface ContratoDeEmpresa {
  id: string;
  numero: string;
  anio: number;
  desde: string;
  hasta: string;
  partida: string | null;
  montoMinimo: number | null;
  montoMaximo: number | null;
  estado: EstadoContrato;
  extensionDesde: string | null;
  /** Desde cuándo está desactivado (null = activo). */
  desactivadoEn: string | null;
  version: number;
  /** Claves guardadas en un renglón aunque su Excel traía varias terminaciones: conviene subirlo otra vez (1458). */
  juntadas: number;
  extensiones: ExtensionContrato[];
  grupos: GrupoResumen[];
}

export interface PersonaConAcceso {
  /** Null si no se pudieron leer las cuentas: entonces solo se ven. */
  id: string | null;
  nombre: string;
  activo: boolean;
}
/** Una cuenta de proveedor ya dada de alta en Accesos que no está ligada a esta empresa. */
export interface PersonaPorLigar {
  id: string;
  nombre: string;
  /** La empresa como la escribieron al darla de alta. */
  empresa: string;
  /** La empresa a la que está ligada hoy (null: a ninguna). */
  ligadaA: string | null;
}

export interface FichaEmpresa {
  id: string;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  activo: boolean;
  version: number;
  contratos: ContratoDeEmpresa[];
  personas: PersonaConAcceso[];
  /** Cuentas activas que se pueden ligar a esta empresa. */
  porLigar?: PersonaPorLigar[];
  /** Los Excel aplicados a sus contratos, con sus discrepancias resueltas (etapa 4). */
  cargas?: CargaExcel[];
  /** Quién trae qué cambió con la escritura que devolvió esta ficha (1282). */
  cambios?: CambioProveedor[];
}

export interface ClaveDeGrupo {
  /** Id de la fila (contrato_claves). */
  id: string;
  clave: string;
  /** «.00.01»; vacío si no lleva. Con otra es otra pieza, con su precio (1458). */
  terminacion: string;
  nombreCorto: string;
  precio: number | null;
  pasaEn: string | null;
  version: number;
  excluida: boolean;
  /** Se quitó a mano desde pasaEn (nadie la trae desde ese día); si no, pasó a otro proveedor. */
  quitada: boolean;
}

export interface GrupoContrato {
  id: string;
  nombre: string;
  pasaEn: string | null;
  contratoId: string;
  contratoNumero: string;
  contratoAnio: number;
  contratoVersion: number;
  empresaId: string;
  empresa: string;
  otrosGrupos: { id: string; nombre: string }[];
  claves: ClaveDeGrupo[];
}

export interface DuenoDeGrupo {
  tipo: "grupo" | "clave";
  clave: string | null;
  nombre: string;
  empresa: string;
  contratoId: string;
  numero: string;
  anio: number;
  desdeCambio: string;
}

export interface GrupoDisponible {
  nombre: string;
  claves: ClaveDeJuego[];
  /** Las mismas con su terminación, una por renglón: con ellas se arma otro contrato (1458). */
  completas: string[];
  deEmpresa: string;
  enContrato: boolean;
  duenos: DuenoDeGrupo[];
}

export interface ClaveContratada {
  clave: string;
  contratoId: string;
  numero: string;
  anio: number;
  empresaId: string;
  empresa: string;
  enExtension: boolean;
}

export interface RepartoSistema {
  empresas: { empresaId: string; empresa: string; renglones: number }[];
  sinContrato: number;
}

// ── Lectura de filas ─────────────────────────────────────────────────────────────────────────────
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numero = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const numeroONulo = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v)
    ? v
    : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : null;
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    : [];
const ESTADOS: readonly EstadoContrato[] = [
  "vigente",
  "extension",
  "proximo",
  "anterior",
  "desactivado",
];
const estado = (v: unknown): EstadoContrato =>
  ESTADOS.includes(v as EstadoContrato) ? (v as EstadoContrato) : "anterior";

export function filaEmpresaDe(f: Record<string, unknown>): FilaEmpresa {
  return {
    id: texto(f.id),
    nombre: texto(f.nombre),
    contacto: textoONulo(f.contacto),
    telefono: textoONulo(f.telefono),
    correo: textoONulo(f.correo),
    activo: f.activo !== false,
    version: numero(f.version),
    contratos: numero(f.contratos),
    contratoId: textoONulo(f.contrato_id),
    anio: numeroONulo(f.anio),
    estado: f.contrato_id ? estado(f.estado) : null,
    grupos: numero(f.grupos),
    claves: numero(f.claves),
  };
}

export function contratoDe(c: Record<string, unknown>): ContratoDeEmpresa {
  return {
    id: texto(c.id),
    numero: texto(c.numero),
    anio: numero(c.anio),
    desde: texto(c.vigente_desde),
    hasta: texto(c.vigente_hasta),
    partida: textoONulo(c.partida),
    montoMinimo: numeroONulo(c.monto_minimo),
    montoMaximo: numeroONulo(c.monto_maximo),
    estado: estado(c.estado),
    extensionDesde: textoONulo(c.extension_desde),
    desactivadoEn: textoONulo(c.desactivado_en),
    version: numero(c.version),
    juntadas: numero(c.juntadas),
    extensiones: objetos(c.extensiones).map((x) => ({
      id: texto(x.id),
      desde: texto(x.desde),
      monto: numeroONulo(x.monto),
      nota: textoONulo(x.nota),
      version: numero(x.version),
    })),
    grupos: objetos(c.grupos).map((g) => ({
      id: texto(g.id),
      nombre: texto(g.nombre),
      claves: numero(g.claves),
      sinPrecio: numero(g.sin_precio),
      pasaEn: textoONulo(g.pasa_en),
    })),
  };
}

/**
 * Las cuentas de proveedor del servicio (app.proveedores_del_servicio, de Acceso), vistas desde una
 * empresa: las suyas y las que se le pueden ligar, primero las que se dieron de alta con su nombre.
 */
export function cuentasDeEmpresa(
  filas: readonly Record<string, unknown>[],
  empresa: { id: string; nombre: string },
): { personas: PersonaConAcceso[]; porLigar: PersonaPorLigar[] } {
  const suyas = filas.filter((f) => f.referencia === empresa.id);
  const igual = (n: string) => comparable(n) === comparable(empresa.nombre);
  return {
    personas: suyas.map((f) => ({
      id: texto(f.personal_id),
      nombre: texto(f.nombre),
      activo: f.activo !== false,
    })),
    porLigar: filas
      .filter((f) => f.referencia !== empresa.id && f.activo !== false)
      .map((f) => ({
        id: texto(f.personal_id),
        nombre: texto(f.nombre),
        empresa: texto(f.empresa_nombre),
        ligadaA: textoONulo(f.referencia),
      }))
      .sort((a, b) => Number(igual(b.empresa)) - Number(igual(a.empresa))),
  };
}

export function fichaEmpresaDe(f: Record<string, unknown>): FichaEmpresa {
  return {
    id: texto(f.id),
    nombre: texto(f.nombre),
    contacto: textoONulo(f.contacto),
    telefono: textoONulo(f.telefono),
    correo: textoONulo(f.correo),
    activo: f.activo !== false,
    version: numero(f.version),
    contratos: objetos(f.contratos).map(contratoDe),
    personas: objetos(f.personas).map((p) => ({
      id: null,
      nombre: texto(p.nombre),
      activo: p.activo !== false,
    })),
  };
}

/** Las terminaciones de una clave, seguidas, donde va la primera. */
function juntas(claves: Record<string, unknown>[]): Record<string, unknown>[] {
  const lugar = new Map<unknown, number>();
  claves.forEach((k, i) => lugar.has(k.clave) || lugar.set(k.clave, i));
  return [...claves].sort(
    (a, b) =>
      lugar.get(a.clave)! - lugar.get(b.clave)! ||
      texto(a.terminacion).localeCompare(texto(b.terminacion)),
  );
}

export function grupoContratoDe(f: Record<string, unknown>): GrupoContrato {
  return {
    id: texto(f.id),
    nombre: texto(f.nombre),
    pasaEn: textoONulo(f.pasa_en),
    contratoId: texto(f.contrato_id),
    contratoNumero: texto(f.contrato_numero),
    contratoAnio: numero(f.contrato_anio),
    contratoVersion: numero(f.contrato_version),
    empresaId: texto(f.empresa_id),
    empresa: texto(f.empresa),
    otrosGrupos: objetos(f.otros_grupos).map((g) => ({ id: texto(g.id), nombre: texto(g.nombre) })),
    claves: juntas(objetos(f.claves)).map((k) => ({
      id: texto(k.id),
      clave: texto(k.clave),
      terminacion: texto(k.terminacion),
      nombreCorto: texto(k.nombre_corto) || texto(k.clave),
      precio: numeroONulo(k.precio_unitario),
      pasaEn: textoONulo(k.pasa_en),
      version: numero(k.version),
      excluida: k.excluida === true,
      quitada: k.quitada === true,
    })),
  };
}

export function grupoDisponibleDe(f: Record<string, unknown>): GrupoDisponible {
  const suyas = objetos(f.claves);
  return {
    nombre: texto(f.nombre),
    completas: suyas.map((c) => texto(c.clave) + texto(c.terminacion)),
    claves: [...new Map(suyas.map((c) => [c.clave, c])).values()].map((c) => ({
      clave: texto(c.clave),
      nombreCorto: texto(c.nombre_corto) || texto(c.clave),
      tipoClave: textoONulo(c.tipo_clave),
    })),
    deEmpresa: texto(f.de_empresa),
    enContrato: f.en_contrato === true,
    duenos: objetos(f.duenos).map((d) => ({
      tipo: d.tipo === "grupo" ? "grupo" : "clave",
      clave: textoONulo(d.clave),
      nombre: texto(d.nombre),
      empresa: texto(d.empresa),
      contratoId: texto(d.contrato_id),
      numero: texto(d.numero),
      anio: numero(d.anio),
      desdeCambio: texto(d.desde_cambio),
    })),
  };
}

export function claveContratadaDe(f: Record<string, unknown>): ClaveContratada {
  return {
    clave: texto(f.clave),
    contratoId: texto(f.contrato_id),
    numero: texto(f.numero),
    anio: numero(f.anio),
    empresaId: texto(f.empresa_id),
    empresa: texto(f.empresa),
    enExtension: f.en_extension === true,
  };
}

export function repartosDe(
  filas: readonly Record<string, unknown>[],
): Record<string, RepartoSistema> {
  const salida: Record<string, RepartoSistema> = {};
  for (const f of filas) {
    const id = texto(f.sistema_id);
    if (!id) continue;
    salida[id] = {
      empresas: objetos(f.empresas).map((e) => ({
        empresaId: texto(e.empresa_id),
        empresa: texto(e.empresa),
        renglones: numero(e.renglones),
      })),
      sinContrato: numero(f.sin_contrato),
    };
  }
  return salida;
}

// ── Fechas y dinero (fechas de calendario AAAA-MM-DD: sin zona horaria) ─────────────────────────
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = [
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
const partes = (iso: string): [number, number, number] | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
/** «1 ene 2026». */
export function fechaCorta(iso: string): string {
  const p = partes(iso);
  return p ? `${p[2]} ${MESES[p[1] - 1]} ${p[0]}` : "sin fecha";
}
/** «1 de junio de 2026». */
export function fechaLarga(iso: string): string {
  const p = partes(iso);
  return p ? `${p[2]} de ${MESES_LARGOS[p[1] - 1]} de ${p[0]}` : "sin fecha";
}
export function esFecha(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const p = partes(v);
  if (!p) return false;
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}
/** El día siguiente (AAAA-MM-DD). */
export function diaSiguiente(iso: string): string {
  const p = partes(iso);
  if (!p) return iso;
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1)).toISOString().slice(0, 10);
}

const PESOS = new Intl.NumberFormat("es-MX", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** «4,520.00» (sin signo: la pantalla pone el «$» aparte). */
export function formatoPrecio(n: number | null): string {
  return n === null ? "" : PESOS.format(n);
}
/** «$400,000.00». */
export function formatoPesos(n: number): string {
  return `$${PESOS.format(n)}`;
}
/**
 * Lo que se tecleó en un precio o monto → número con dos decimales; "" = nulo. «1,180.5», «$ 1180»,
 * «1180,50» (coma decimal si es la única y lleva 1 o 2 dígitos).
 */
export function leerPesos(t: string): { ok: true; valor: number | null } | { ok: false } {
  let s = t.replace(/[\s$]/g, "");
  if (s === "") return { ok: true, valor: null };
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false };
  const n = Math.round(Number(s) * 100) / 100;
  if (!Number.isFinite(n) || n > MONTO_MAX) return { ok: false };
  return { ok: true, valor: n };
}

// ── Textos ───────────────────────────────────────────────────────────────────────────────────────
export const plural = (n: number, uno: string, varios: string): string =>
  `${n.toLocaleString("es-MX")} ${n === 1 ? uno : varios}`;

export const ETIQUETA_ESTADO: Record<
  EstadoContrato,
  { texto: string; tono: "verde" | "naranja" | "acento" | "gris" }
> = {
  vigente: { texto: "Vigente", tono: "verde" },
  extension: { texto: "En extensión", tono: "naranja" },
  proximo: { texto: "Próximo", tono: "acento" },
  anterior: { texto: "Anterior", tono: "gris" },
  desactivado: { texto: "Desactivado", tono: "gris" },
};

/** ¿Este contrato le impide desactivar a su proveedor? (vigente, en extensión o por empezar). */
export const contratoVivo = (c: ContratoDeEmpresa): boolean =>
  c.estado === "vigente" || c.estado === "extension" || c.estado === "proximo";

/** «Contrato 2026 · 7 grupos · 26 claves · en extensión» o «Sin contrato». */
export function resumenEmpresa(e: FilaEmpresa): string {
  if (!e.activo) return "Desactivado";
  if (!e.contratoId || e.anio === null) return "Sin contrato";
  const base = `Contrato ${e.anio} · ${plural(e.grupos, "grupo", "grupos")} · ${plural(e.claves, "clave", "claves")}`;
  if (e.estado === "extension") return `${base} · en extensión`;
  if (e.estado === "anterior") return `${base} · terminado`;
  if (e.estado === "proximo") return `${base} · próximo`;
  if (e.estado === "desactivado") return `Contrato ${e.anio} · desactivado`;
  return base;
}

/**
 * «Grupo 3 · Placas y tornillos…» → «Placas y tornillos…», para proponer el nombre del sistema
 * (hasta 40 letras, cortado en una palabra completa; jefatura lo corrige).
 */
export function nombreCortoDeGrupo(nombre: string): string {
  const sin = nombre.replace(/^\s*grupo\s+[\w.-]+\s*[·:.\-–—]\s*/i, "").trim() || nombre.trim();
  if (sin.length <= NOMBRE_SISTEMA_MAX) return sin;
  const corte = sin.slice(0, NOMBRE_SISTEMA_MAX + 1);
  const espacio = corte.lastIndexOf(" ");
  return (espacio > 10 ? corte.slice(0, espacio) : sin.slice(0, NOMBRE_SISTEMA_MAX)).trim();
}

// ── Validaciones (la base vuelve a validar) ──────────────────────────────────────────────────────
export interface DatosProveedor {
  nombre: string;
  contacto: string;
  telefono: string;
  correo: string;
}
export interface DatosContrato {
  numero: string;
  anio: string;
  desde: string;
  hasta: string;
  partida: string;
  montoMinimo: string;
  montoMaximo: string;
}

/** Lo que se vio al abrir, con los nombres de la base (1357). */
export type VistoEmpresa = Pick<FichaEmpresa, "nombre" | "contacto" | "telefono" | "correo">;
export type VistoContrato = ReturnType<typeof contratoParaGuardar>;

export const vistoDeEmpresa = (f: VistoEmpresa): VistoEmpresa => ({
  nombre: f.nombre,
  contacto: f.contacto,
  telefono: f.telefono,
  correo: f.correo,
});
/** Lo visto, como se escribe en el formulario. */
export const formaDeEmpresa = (v: VistoEmpresa): DatosProveedor => ({
  nombre: v.nombre,
  contacto: v.contacto ?? "",
  telefono: v.telefono ?? "",
  correo: v.correo ?? "",
});
export const vistoDeContrato = (c: ContratoDeEmpresa): VistoContrato => ({
  numero: c.numero,
  anio: c.anio,
  vigente_desde: c.desde,
  vigente_hasta: c.hasta,
  partida: c.partida,
  monto_minimo: c.montoMinimo,
  monto_maximo: c.montoMaximo,
});
export const formaDeContrato = (v: VistoContrato): DatosContrato => ({
  numero: v.numero,
  anio: String(v.anio),
  desde: v.vigente_desde,
  hasta: v.vigente_hasta,
  partida: v.partida ?? "",
  montoMinimo: formatoPrecio(v.monto_minimo),
  montoMaximo: formatoPrecio(v.monto_maximo),
});

/**
 * Al salir del campo del precio: pasar por él sin cambiarlo no guarda nada, aunque otra persona ya haya
 * puesto otro. `visto`: el que había al empezar a escribir.
 */
export function precioPorGuardar(
  escrito: string,
  visto: number | null,
): { que: "invalido" | "nada" } | { que: "guardar"; precio: number | null } {
  const v = leerPesos(escrito);
  if (!v.ok) return { que: "invalido" };
  return v.valor === visto ? { que: "nada" } : { que: "guardar", precio: v.valor };
}

const CAMPO_DE_CONTRATO: Record<keyof VistoContrato, keyof DatosContrato> = {
  numero: "numero",
  anio: "anio",
  vigente_desde: "desde",
  vigente_hasta: "hasta",
  partida: "partida",
  monto_minimo: "montoMinimo",
  monto_maximo: "montoMaximo",
};
const datosDelChoque = (c: Choque): string[] =>
  c.tipo === "egresado" ? [] : c.datos.map((d) => d.dato);

/** «Dejar lo de ahora»: el dato que chocó toma lo que hay; lo demás que se escribió se queda. */
export function dejarEnEmpresa(
  escrito: DatosProveedor,
  visto: VistoEmpresa,
  choque: Choque,
): DatosProveedor {
  const ahora = formaDeEmpresa(visto);
  const suyos = datosDelChoque(choque);
  return Object.fromEntries(
    Object.entries(escrito).map(([k, v]) => [
      k,
      suyos.includes(k) ? ahora[k as keyof DatosProveedor] : v,
    ]),
  ) as unknown as DatosProveedor;
}
/** Igual, en los datos del contrato. `visto`: el de después del choque. */
export function dejarEnContrato(
  escrito: DatosContrato,
  visto: VistoContrato,
  choque: Choque,
): DatosContrato {
  const ahora = formaDeContrato(visto);
  const salida = { ...escrito };
  for (const d of datosDelChoque(choque)) {
    const campo = CAMPO_DE_CONTRATO[d as keyof VistoContrato];
    if (campo) salida[campo] = ahora[campo];
  }
  return salida;
}

/**
 * Llega una ficha más nueva con el formulario abierto: lo que no se ha tocado se pone al día; lo escrito se
 * queda, con lo que se vio al escribirlo.
 */
export function empresaAlDia(
  escrito: DatosProveedor,
  visto: VistoEmpresa,
  nuevo: VistoEmpresa,
): { datos: DatosProveedor; visto: VistoEmpresa } {
  const antes = formaDeEmpresa(visto);
  const datos = formaDeEmpresa(nuevo);
  const queda = vistoDeEmpresa(nuevo);
  if (escrito.nombre !== antes.nombre) {
    datos.nombre = escrito.nombre;
    queda.nombre = visto.nombre;
  }
  for (const k of ["contacto", "telefono", "correo"] as const)
    if (escrito[k] !== antes[k]) {
      datos[k] = escrito[k];
      queda[k] = visto[k];
    }
  return { datos, visto: queda };
}

/**
 * Se rechazó porque otra persona ya lo había cambiado, sin decir qué (protección apagada): donde hay algo distinto de lo que se
 * vio, se enseña lo de ahora; lo demás que se escribió se queda. Lo que se escribió después de mandarlo (`mandado`) también se
 * queda, con lo que se vio entonces: no llegó a ver lo de ahora y al guardarlo no puede pisarlo.
 */
export function empresaTrasRechazo(
  escrito: DatosProveedor,
  visto: VistoEmpresa,
  nuevo: VistoEmpresa,
  mandado = escrito,
): { datos: DatosProveedor; visto: VistoEmpresa } {
  const r = conLoDeAhora(escrito, formaDeEmpresa(visto), formaDeEmpresa(nuevo), mandado);
  return { datos: r.datos, visto: conLoVistoAntes(vistoDeEmpresa(nuevo), visto, r.despues) };
}
/** Igual, en los datos del contrato. */
export function contratoTrasRechazo(
  escrito: DatosContrato,
  visto: VistoContrato,
  nuevo: VistoContrato,
  mandado = escrito,
): { datos: DatosContrato; visto: VistoContrato } {
  const r = conLoDeAhora(escrito, formaDeContrato(visto), formaDeContrato(nuevo), mandado);
  const campos = Object.keys(CAMPO_DE_CONTRATO) as (keyof VistoContrato)[];
  return {
    datos: r.datos,
    visto: conLoVistoAntes(
      nuevo,
      visto,
      campos.filter((k) => r.despues.includes(CAMPO_DE_CONTRATO[k])),
    ),
  };
}

const limpio = (t: string) => t.replace(/\s+/g, " ").trim();

export function errorDeProveedor(p: DatosProveedor): string | null {
  const n = limpio(p.nombre);
  if (n.length < 2 || n.length > NOMBRE_EMPRESA_MAX)
    return `El nombre de la empresa lleva de 2 a ${NOMBRE_EMPRESA_MAX} letras.`;
  if (limpio(p.contacto).length > 120) return "La persona de contacto lleva hasta 120 letras.";
  if (limpio(p.telefono).length > 40) return "El teléfono lleva hasta 40 caracteres.";
  const c = limpio(p.correo);
  if (c && (c.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)))
    return "El correo no es válido.";
  return null;
}

export function errorDeContrato(c: DatosContrato): string | null {
  const n = limpio(c.numero);
  if (!n || n.length > NUMERO_CONTRATO_MAX) return "Escribe el número de contrato.";
  const anio = Number(c.anio);
  if (!/^\d{4}$/.test(c.anio.trim()) || anio < 2000 || anio > 2100)
    return "El año del contrato no es válido.";
  if (!esFecha(c.desde) || !esFecha(c.hasta)) return "Pon desde cuándo y hasta cuándo es vigente.";
  if (c.desde > c.hasta) return "La vigencia termina antes de empezar.";
  if (limpio(c.partida).length > PARTIDA_MAX)
    return `La partida lleva hasta ${PARTIDA_MAX} letras.`;
  const min = leerPesos(c.montoMinimo);
  const max = leerPesos(c.montoMaximo);
  if (!min.ok || !max.ok) return "Los montos no son válidos.";
  if (min.valor !== null && max.valor !== null && min.valor > max.valor)
    return "El monto mínimo es mayor que el máximo.";
  return null;
}

/** Contrato para la base (los opcionales vacíos van nulos). Supone errorDeContrato(c) === null. */
export function contratoParaGuardar(c: DatosContrato) {
  const min = leerPesos(c.montoMinimo);
  const max = leerPesos(c.montoMaximo);
  return {
    numero: limpio(c.numero),
    anio: Number(c.anio),
    vigente_desde: c.desde,
    vigente_hasta: c.hasta,
    partida: limpio(c.partida) || null,
    monto_minimo: min.ok ? min.valor : null,
    monto_maximo: max.ok ? max.valor : null,
  };
}

export function mensajeDeErrorContratos(error: {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
  details?: string | null;
}): string {
  const cambio = quienLoCambio(error);
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return "Solo el jefe del servicio o su suplente cambian los contratos. Si lo eres, vuelve a entrar.";
    case "conflicto_version":
      return `Alguien cambió esto al mismo tiempo${cambio ? ` (${quienYCuando(cambio)})` : ""}. Se recargó: revisa y vuelve a intentarlo.`;
    case "dato_invalido":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : "Revisa los datos.";
    default:
      return "No se pudo guardar. Vuelve a intentarlo.";
  }
}

// ── Quién lo trae (sistemas) ─────────────────────────────────────────────────────────────────────
export type MapaContratadas = ReadonlyMap<string, ClaveContratada>;

export function mapaContratadas(filas: readonly ClaveContratada[]): MapaContratadas {
  return new Map(filas.map((f) => [f.clave, f]));
}

const clavesDeRenglon = (r: RenglonSistema): string[] =>
  r.tipo === "pieza" ? [r.clave] : r.claves.map((c) => c.clave);

/** Quién trae un renglón: las empresas de sus claves y si alguna clave no está contratada. */
export function empresasDeRenglon(
  r: RenglonSistema,
  mapa: MapaContratadas,
): { empresas: string[]; falta: boolean } {
  const empresas = new Set<string>();
  let falta = false;
  for (const k of clavesDeRenglon(r)) {
    const c = mapa.get(k);
    if (c) empresas.add(c.empresa);
    else falta = true;
  }
  return { empresas: [...empresas], falta };
}

/** Como app.reparto_sistemas_material, pero sobre el borrador que se está editando. */
export function repartoDeRenglones(
  renglones: readonly RenglonSistema[],
  mapa: MapaContratadas,
): RepartoSistema {
  const cuenta = new Map<string, number>();
  let sinContrato = 0;
  for (const r of renglones) {
    const { empresas, falta } = empresasDeRenglon(r, mapa);
    for (const e of empresas) cuenta.set(e, (cuenta.get(e) ?? 0) + 1);
    if (falta) sinContrato++;
  }
  return {
    empresas: [...cuenta.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
      .map(([empresa, renglones]) => ({ empresaId: empresa, empresa, renglones })),
    sinContrato,
  };
}

const yLista = (a: readonly string[]): string =>
  a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} y ${a[a.length - 1]}`;

/** Lo que dice el editor del sistema: «Este año lo trae: X», «Lo traen: X (3 piezas) y Y (1 pieza)». */
export function loTrae(r: RepartoSistema): { texto: string; empresas: string[] } {
  const e = r.empresas;
  if (e.length === 0) return { texto: "Este año nadie lo trae", empresas: [] };
  if (e.length === 1)
    return { texto: `Este año lo trae: ${e[0].empresa}`, empresas: [e[0].empresa] };
  return {
    texto: `Lo traen: ${yLista(e.map((x) => `${x.empresa} (${plural(x.renglones, "pieza", "piezas")})`))} · cada uno confirma su parte`,
    empresas: e.map((x) => x.empresa),
  };
}

/** Lo que dice la lista: «X», «Repartido entre 2 proveedores», «Sin proveedor este año» (+ «· 1 sin contrato»). */
export function loTraeCorto(r: RepartoSistema | undefined): string {
  if (!r || r.empresas.length === 0) return "Sin proveedor este año";
  const base =
    r.empresas.length === 1
      ? r.empresas[0].empresa
      : `Repartido entre ${r.empresas.length} proveedores`;
  return r.sinContrato ? `${base} · ${r.sinContrato} sin contrato` : base;
}

/**
 * Un sistema nuevo «De un grupo del contrato» (maqueta: llega armado con las piezas del grupo).
 * Los juegos completos cuyas claves vienen TODAS en el grupo se proponen prendidos y sus piezas
 * no se repiten (ya van en el juego); las demás piezas, sueltas. Todo viene puesto. Nombre
 * propuesto: el del grupo sin «Grupo N ·».
 */
export function borradorDeGrupo(
  grupo: GrupoDisponible,
  juegos: readonly JuegoMaterial[],
): BorradorSistema {
  const claves = new Set(grupo.claves.map((c) => c.clave));
  const propuestos = juegos.filter(
    (j) => j.activo && j.claves.length > 0 && j.claves.every((c) => claves.has(c.clave)),
  );
  const enJuego = new Set(propuestos.flatMap((j) => j.claves.map((c) => c.clave)));
  const sueltas = grupo.claves.filter((c) => !enJuego.has(c.clave));
  const renglones = conUid([
    ...sueltas.map((c) => piezaComoRenglon(c)),
    ...propuestos.map((j) => juegoComoRenglon(j)),
  ]);
  return {
    id: null,
    version: 0,
    nombre: nombreCortoDeGrupo(grupo.nombre),
    region: "",
    para: "",
    cie9: [],
    renglones,
  };
}

/** Quién trae hoy un grupo (por sus claves): el texto de la fila «lo trae X». */
export function quienTraeGrupo(grupo: GrupoDisponible, mapa: MapaContratadas): string {
  const empresas = new Set<string>();
  for (const c of grupo.claves) {
    const k = mapa.get(c.clave);
    if (k) empresas.add(k.empresa);
  }
  if (empresas.size === 0) return "sin proveedor este año";
  if (empresas.size === 1) return `lo trae ${[...empresas][0]}`;
  return `repartido entre ${empresas.size} proveedores`;
}
