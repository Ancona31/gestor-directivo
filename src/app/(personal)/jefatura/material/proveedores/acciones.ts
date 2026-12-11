"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { cambioProveedorDe, type CambioProveedor } from "@/lib/material/cambios";
import { formatearClave, limpiarTexto } from "@/lib/material/claves";
import {
  CLAVES_GRUPO_MAX,
  contratoParaGuardar,
  errorDeContrato,
  errorDeProveedor,
  esFecha,
  fichaEmpresaDe,
  grupoContratoDe,
  grupoDisponibleDe,
  MONTO_MAX,
  mensajeDeErrorContratos,
  NOMBRE_GRUPO_MAX,
  NOTA_EXTENSION_MAX,
  type DatosContrato,
  type DatosProveedor,
  type FichaEmpresa,
  type GrupoContrato,
  type GrupoDisponible,
} from "@/lib/material/contratos";
import { cargaDe } from "@/lib/material/cotejo";
import type { Resultado } from "../../acciones";

/**
 * Proveedores y contratos de material (Jefatura › Configuración › Material de osteosíntesis;
 * 1026). Solo el jefe o el suplente vigente: aquí se comprueba la sesión y se valida lo que
 * llega; la base vuelve a exigir la jefatura del servicio de la SESIÓN y busca cada id solo
 * dentro de ese servicio. Del cliente nunca llega un servicio ni una unidad.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const NO_LEYO = "No se pudo leer. Vuelve a intentarlo.";
const DATOS = "Datos inválidos. Recarga la página.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sesion() {
  const cliente = await clienteServidor();
  const jefe = await jefeVigente(cliente).catch(() => null);
  return jefe ? cliente : null;
}
type Cliente = NonNullable<Awaited<ReturnType<typeof sesion>>>;

const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const esVersion = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;
const textoDe = (v: unknown): string => (typeof v === "string" ? v : "");
const nulo = <T>(v: T | null): T => v as T;

function error42501(e: { code?: string }) {
  return e.code === "42501" ? SIN_SESION : NO_LEYO;
}

async function ficha(cliente: Cliente, id: string): Promise<Resultado<FichaEmpresa>> {
  const app = cliente.schema("app");
  const [empresa, cargas] = await Promise.all([
    app.rpc("empresa_proveedora", { p_id: id }),
    app.rpc("cargas_excel_material", { p_empresa: id }),
  ]);
  const error = empresa.error ?? cargas.error;
  if (error) return { ok: false, error: error42501(error) };
  const fila = empresa.data?.[0];
  if (!fila) return { ok: false, error: "Ese proveedor no existe en tu servicio." };
  return {
    ok: true,
    valor: { ...fichaEmpresaDe(fila), cargas: (cargas.data ?? []).map((c) => cargaDe(c)) },
  };
}

/**
 * Qué cambió de proveedor con la última escritura de un contrato (app.cambios_proveedor_material,
 * 1052). Si no se pudo leer, nada: el aviso de la pantalla lo vuelve a leer al recargarse.
 */
async function cambiosDe(cliente: Cliente, contratoId: string): Promise<CambioProveedor[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("cambios_proveedor_material", { p_contrato: contratoId });
  return error ? [] : (data ?? []).map((f) => cambioProveedorDe(f));
}

async function fichaConCambios(
  cliente: Cliente,
  empresaId: string,
  contratoId: string,
): Promise<Resultado<FichaEmpresa>> {
  const [f, cambios] = await Promise.all([
    ficha(cliente, empresaId),
    cambiosDe(cliente, contratoId),
  ]);
  return f.ok ? { ok: true, valor: { ...f.valor, cambios } } : f;
}

async function grupo(cliente: Cliente, id: string): Promise<Resultado<GrupoContrato | null>> {
  const { data, error } = await cliente.schema("app").rpc("grupo_contrato_material", { p_id: id });
  if (error) return { ok: false, error: error42501(error) };
  const fila = data?.[0];
  return { ok: true, valor: fila ? grupoContratoDe(fila) : null };
}

/** La ficha de un proveedor: sus contratos con grupos y extensiones, y quién tiene acceso. */
export async function leerFichaEmpresa(id: unknown): Promise<Resultado<FichaEmpresa>> {
  if (!esId(id)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  return ficha(cliente, id);
}

/** Un grupo del contrato con sus claves y precios (null si ya no está). */
export async function leerGrupo(id: unknown): Promise<Resultado<GrupoContrato | null>> {
  if (!esId(id)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  return grupo(cliente, id);
}

/**
 * Los grupos que ya existen en algún contrato, con quién los trae en esas fechas (para «Agregar
 * grupos a mano» y el aviso «Ese grupo ya tiene proveedor»). Sin fechas: las del contrato.
 */
export async function leerGruposDisponibles(
  desde: unknown,
  hasta: unknown,
  contratoId: unknown,
): Promise<Resultado<GrupoDisponible[]>> {
  if ((desde !== null && !esFecha(desde)) || (hasta !== null && !esFecha(hasta)))
    return { ok: false, error: DATOS };
  if (contratoId !== null && !esId(contratoId)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("grupos_material_disponibles", {
    p_desde: (desde ?? undefined) as string | undefined,
    p_hasta: (hasta ?? undefined) as string | undefined,
    p_contrato: (contratoId ?? undefined) as string | undefined,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  return { ok: true, valor: (data ?? []).map((f) => grupoDisponibleDe(f)) };
}

export interface GrupoParaContrato {
  nombre: string;
  claves: string[];
  /** «Pasarlo a este proveedor»: el otro deja de traerlo desde el inicio de este contrato. */
  pasar: boolean;
}

function gruposValidos(v: unknown): GrupoParaContrato[] | null {
  if (!Array.isArray(v) || v.length > 80) return null;
  const salida: GrupoParaContrato[] = [];
  for (const g of v) {
    if (!g || typeof g !== "object") return null;
    const x = g as Record<string, unknown>;
    const nombre = limpiarTexto(textoDe(x.nombre));
    if (nombre.length < 2 || nombre.length > NOMBRE_GRUPO_MAX) return null;
    if (!Array.isArray(x.claves) || x.claves.length > CLAVES_GRUPO_MAX) return null;
    const claves = x.claves.map((c) => formatearClave(c));
    if (claves.some((c) => c === null)) return null;
    salida.push({ nombre, claves: claves as string[], pasar: x.pasar === true });
  }
  return salida;
}

/**
 * El embudo completo, todo o nada: proveedor nuevo (empresaId null) o uno que ya existe, su
 * contrato y los grupos a mano. Devuelve la ficha del proveedor como quedó.
 */
export async function agregarContrato(
  empresaId: unknown,
  proveedor: DatosProveedor | null,
  contrato: DatosContrato,
  grupos: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (empresaId !== null && !esId(empresaId)) return { ok: false, error: DATOS };
  if (empresaId === null) {
    if (!proveedor || typeof proveedor !== "object") return { ok: false, error: DATOS };
    const e = errorDeProveedor(proveedor);
    if (e) return { ok: false, error: e };
  }
  if (!contrato || typeof contrato !== "object") return { ok: false, error: DATOS };
  const ec = errorDeContrato(contrato);
  if (ec) return { ok: false, error: ec };
  const lista = gruposValidos(grupos);
  if (!lista) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("fn_agregar_contrato_material", {
    p_empresa: nulo(empresaId as string | null),
    p_proveedor: (empresaId === null && proveedor
      ? {
          nombre: limpiarTexto(proveedor.nombre),
          contacto: limpiarTexto(proveedor.contacto) || null,
          telefono: limpiarTexto(proveedor.telefono) || null,
          correo: limpiarTexto(proveedor.correo) || null,
        }
      : null) as never,
    p_contrato: contratoParaGuardar(contrato) as never,
    p_grupos: lista as never,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  const empresa = data?.[0]?.empresa_id;
  const contratoId = data?.[0]?.contrato_id;
  if (!empresa || !contratoId) return { ok: false, error: NO_LEYO };
  refresh();
  return fichaConCambios(cliente, empresa, contratoId);
}

/** Nombre y contacto del proveedor. */
export async function guardarEmpresa(
  id: unknown,
  datos: DatosProveedor,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(id) || !esVersion(version) || !datos || typeof datos !== "object")
    return { ok: false, error: DATOS };
  const e = errorDeProveedor(datos);
  if (e) return { ok: false, error: e };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_guardar_empresa_proveedora", {
    p_id: id,
    p_nombre: limpiarTexto(datos.nombre),
    p_contacto: nulo(limpiarTexto(datos.contacto) || null),
    p_telefono: nulo(limpiarTexto(datos.telefono) || null),
    p_correo: nulo(limpiarTexto(datos.correo) || null),
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return ficha(cliente, id);
}

/** Número, año, vigencia, partida y montos de un contrato. */
export async function guardarContrato(
  id: unknown,
  empresaId: unknown,
  datos: DatosContrato,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(id) || !esId(empresaId) || !esVersion(version) || !datos || typeof datos !== "object")
    return { ok: false, error: DATOS };
  const e = errorDeContrato(datos);
  if (e) return { ok: false, error: e };
  const c = contratoParaGuardar(datos);
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_guardar_contrato_material", {
    p_id: id,
    p_numero: c.numero,
    p_anio: c.anio,
    p_desde: c.vigente_desde,
    p_hasta: c.vigente_hasta,
    p_partida: nulo(c.partida),
    p_monto_minimo: nulo(c.monto_minimo),
    p_monto_maximo: nulo(c.monto_maximo),
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return ficha(cliente, empresaId);
}

/** Grupos a mano en un contrato que ya existe (o piezas a un grupo que ya está, por su nombre). */
export async function agregarGrupos(
  contratoId: unknown,
  empresaId: unknown,
  grupos: unknown,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(contratoId) || !esId(empresaId) || !esVersion(version))
    return { ok: false, error: DATOS };
  const lista = gruposValidos(grupos);
  if (!lista || lista.length === 0) return { ok: false, error: "Elige al menos un grupo." };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_agregar_grupos_contrato", {
    p_contrato: contratoId,
    p_grupos: lista as never,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return fichaConCambios(cliente, empresaId, contratoId);
}

/** Agrega claves (sin precio) a un grupo; devuelve el grupo como quedó. */
export async function agregarClavesAGrupo(
  grupoId: unknown,
  claves: unknown,
): Promise<Resultado<GrupoContrato | null>> {
  if (!esId(grupoId) || !Array.isArray(claves) || claves.length === 0 || claves.length > 50)
    return { ok: false, error: DATOS };
  const lista = claves.map((c) => formatearClave(c));
  if (lista.some((c) => c === null)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const actual = await grupo(cliente, grupoId);
  if (!actual.ok) return actual;
  if (!actual.valor) return { ok: false, error: "Ese grupo ya no está en el contrato." };
  const g = actual.valor;
  const { error } = await cliente.schema("app").rpc("fn_agregar_grupos_contrato", {
    p_contrato: g.contratoId,
    p_grupos: [{ nombre: g.nombre, claves: lista, pasar: false }] as never,
    p_version: g.contratoVersion,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return grupo(cliente, grupoId);
}

/** Quitar un grupo del contrato (sus claves dejan de estar; nada se borra). */
export async function quitarGrupo(
  grupoId: unknown,
  empresaId: unknown,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(grupoId) || !esId(empresaId) || !esVersion(version)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_quitar_grupo_contrato", {
    p_grupo: grupoId,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return ficha(cliente, empresaId);
}

/** Mover una pieza a otro grupo del mismo contrato. Devuelve el grupo de donde salió. */
export async function moverClave(
  filaId: unknown,
  grupoDestino: unknown,
  grupoActual: unknown,
  version: unknown,
): Promise<Resultado<GrupoContrato | null>> {
  if (!esId(filaId) || !esId(grupoDestino) || !esId(grupoActual) || !esVersion(version))
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_mover_clave_contrato", {
    p_fila: filaId,
    p_grupo: grupoDestino,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return grupo(cliente, grupoActual);
}

/** Precio unitario sin IVA de una clave contratada (null = sin precio). */
export async function ponerPrecio(
  filaId: unknown,
  precio: unknown,
  version: unknown,
): Promise<Resultado<number>> {
  if (!esId(filaId) || !esVersion(version)) return { ok: false, error: DATOS };
  if (
    precio !== null &&
    (typeof precio !== "number" || !Number.isFinite(precio) || precio < 0 || precio > MONTO_MAX)
  )
    return { ok: false, error: "El precio no es válido." };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("fn_poner_precio_contrato", {
    p_fila: filaId,
    p_precio: nulo(precio as number | null),
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  return { ok: true, valor: data };
}

/** Anotar una extensión (desde, dinero autorizado sin IVA, nota). */
export async function anotarExtension(
  contratoId: unknown,
  empresaId: unknown,
  desde: unknown,
  monto: unknown,
  nota: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(contratoId) || !esId(empresaId) || !esFecha(desde)) return { ok: false, error: DATOS };
  if (
    monto !== null &&
    (typeof monto !== "number" || !Number.isFinite(monto) || monto <= 0 || monto > MONTO_MAX)
  )
    return { ok: false, error: "El dinero autorizado no es válido." };
  const n = limpiarTexto(textoDe(nota));
  if (n.length > NOTA_EXTENSION_MAX)
    return { ok: false, error: `La nota lleva hasta ${NOTA_EXTENSION_MAX} letras.` };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_anotar_extension_contrato", {
    p_contrato: contratoId,
    p_desde: desde,
    p_monto: nulo(monto as number | null),
    p_nota: nulo(n || null),
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return ficha(cliente, empresaId);
}

/** Quitar una extensión anotada por error (queda anulada, no se borra). */
export async function anularExtension(
  id: unknown,
  empresaId: unknown,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(id) || !esId(empresaId) || !esVersion(version)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_anular_extension_contrato", {
    p_id: id,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return ficha(cliente, empresaId);
}

/**
 * Desactivar o reactivar un proveedor (nada se borra). La base no lo desactiva si tiene un contrato
 * vigente, en extensión o por empezar.
 */
export async function activarEmpresa(
  id: unknown,
  activo: unknown,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(id) || typeof activo !== "boolean" || !esVersion(version))
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_activar_empresa_proveedora", {
    p_id: id,
    p_activo: activo,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return ficha(cliente, id);
}

/**
 * Desactivar un contrato (desde hoy ya no trae nada; lo de antes se queda) o reactivarlo. Devuelve
 * la ficha con lo que cambió de proveedor.
 */
export async function activarContrato(
  contratoId: unknown,
  empresaId: unknown,
  activo: unknown,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  if (!esId(contratoId) || !esId(empresaId) || typeof activo !== "boolean" || !esVersion(version))
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_activar_contrato_material", {
    p_id: contratoId,
    p_activo: activo,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  return fichaConCambios(cliente, empresaId, contratoId);
}

export interface GrupoConCambios {
  grupo: GrupoContrato | null;
  cambios: CambioProveedor[];
}

/**
 * Quitar una sola clave del grupo desde hoy (quitar = true) o volver a ponerla. version: la del
 * CONTRATO. Devuelve el grupo como quedó y lo que cambió de proveedor.
 */
export async function quitarClave(
  filaId: unknown,
  grupoId: unknown,
  quitar: unknown,
  version: unknown,
): Promise<Resultado<GrupoConCambios>> {
  if (!esId(filaId) || !esId(grupoId) || typeof quitar !== "boolean" || !esVersion(version))
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente
    .schema("app")
    .rpc(quitar ? "fn_quitar_clave_contrato" : "fn_reponer_clave_contrato", {
      p_fila: filaId,
      p_version: version,
    });
  if (error) return { ok: false, error: mensajeDeErrorContratos(error) };
  refresh();
  const g = await grupo(cliente, grupoId);
  if (!g.ok) return g;
  return {
    ok: true,
    valor: { grupo: g.valor, cambios: g.valor ? await cambiosDe(cliente, g.valor.contratoId) : [] },
  };
}
