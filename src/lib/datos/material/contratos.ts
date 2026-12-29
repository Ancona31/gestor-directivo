import { empresaElegida, empresasParaAcceso, type EmpresaProveedora } from "@/lib/acceso/proveedor";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { cambioProveedorDe, type CambioProveedor } from "@/lib/material/cambios";
import { formatearClave, limpiarTexto } from "@/lib/material/claves";
import { terminacionEscrita } from "@/lib/material/terminaciones";
import {
  CLAVES_GRUPO_MAX,
  contratoParaGuardar,
  cuentasDeEmpresa,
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
  type VistoContrato,
  type VistoEmpresa,
} from "@/lib/material/contratos";
import { cargaDe } from "@/lib/material/cotejo";
import type { PedidoQueCambia } from "@/lib/material/pedido";
import {
  bien,
  DATOS,
  errorAlLeer,
  escrito,
  esId,
  esVersion,
  fallo,
  lectura,
  mal,
  nulo,
  textoDe,
  vistoYClave,
  type ClienteSupabase,
  type ConVisto,
  type Resultado,
  type Salida,
} from "./comun";
import { pedidosQueCambian } from "./pedido";

/**
 * Proveedores y contratos de material (Configuración › Material;
 * 1269). Solo el jefe o el suplente vigente: la acción comprueba la sesión; aquí se valida lo que
 * llega; la base vuelve a exigir la jefatura del servicio de la SESIÓN y busca cada id solo
 * dentro de ese servicio. Del cliente nunca llega un servicio ni una unidad.
 */

const EXTENSION_QUITADA =
  "Otra persona quitó esta extensión. Para anotarla otra vez, toca «Anotar».";
const NO_LEYO = "No se pudo leer. Vuelve a intentarlo.";

async function ficha(cliente: ClienteSupabase, id: string): Promise<Resultado<FichaEmpresa>> {
  const app = cliente.schema("app");
  const [empresa, cargas, cuentas] = await Promise.all([
    app.rpc("empresa_proveedora", { p_id: id }),
    app.rpc("cargas_excel_material", { p_empresa: id }),
    app.rpc("proveedores_del_servicio"),
  ]);
  const error = empresa.error ?? cargas.error;
  if (error) return errorAlLeer(error, NO_LEYO);
  const fila = empresa.data?.[0];
  if (!fila) return { ok: false, error: "Ese proveedor no existe en tu servicio." };
  return {
    ok: true,
    valor: {
      ...fichaEmpresaDe(fila),
      // Sin las cuentas, la ficha sigue sirviendo: se ven los nombres y no se puede ligar.
      ...(cuentas.data ? cuentasDeEmpresa(cuentas.data, fila) : {}),
      cargas: (cargas.data ?? []).map((c) => cargaDe(c)),
    },
  };
}

/**
 * Liga una cuenta de proveedor (ya dada de alta en Accesos) con esta empresa, o la quita: de ahí sale
 * qué ve en su página. Es la `referencia` de Acceso, que solo la jefatura cambia y solo en personas de
 * su servicio; no toca su nombre, su PIN ni sus equipos. app.fn_ligar_proveedor_material (1357) revisa
 * que siga ligada a la empresa que se vio y se lo pide a la función de Acceso.
 */
export async function ligarPersona(
  cliente: ClienteSupabase,
  empresaId: unknown,
  personaId: unknown,
  ligar: unknown,
  guardado: ConVisto<{ empresa: string | null }>,
): Promise<Salida<FichaEmpresa>> {
  const g = vistoYClave(guardado);
  if (!esId(empresaId) || !esId(personaId) || typeof ligar !== "boolean" || !g) return mal(DATOS);
  // La empresa tiene que ser de este servicio: la base solo busca ahí.
  const antes = await ficha(cliente, empresaId);
  if (!antes.ok) return lectura(antes);
  if (ligar && !antes.valor.activo) return mal("Ese proveedor está desactivado.");
  if (!ligar && !antes.valor.personas.some((p) => p.id === personaId)) return escrito(antes); // Ya no estaba ligada: se ve como quedó.
  const { error } = await cliente.schema("app").rpc("fn_ligar_proveedor_material", {
    p_persona: personaId,
    // Nula = sin empresa ligada.
    p_empresa: nulo(ligar ? empresaId : null),
    ...g,
  });
  if (error)
    return fallo(
      error,
      codigoDeSqlstate(error.code) === "conflicto_version"
        ? mensajeDeErrorContratos(error)
        : "No se guardó. Vuelve a cargar y revisa que siga dada de alta.",
    );
  return escrito(await ficha(cliente, empresaId));
}

/**
 * La empresa con la que queda cada cuenta al darle acceso o cambiar sus datos (Accesos). Se busca
 * entre las activas de Material del servicio de la sesión (app.empresas_proveedoras): por su id si
 * viene, y si no por su nombre. Un id que no está ahí no pasa; un nombre que no está queda como se
 * escribió y sin referencia (la cuenta existe, pero no ve cirugías).
 */
export async function empresasDeCuentas(
  cliente: ClienteSupabase,
  pedidas: readonly { nombre: string; referencia: string | null }[],
): Promise<Resultado<EmpresaProveedora[]>> {
  const { data, error } = await cliente.schema("app").rpc("empresas_proveedoras");
  if (error) return errorAlLeer(error, NO_LEYO);
  const activas = (data ?? []).filter((e) => e.activo);
  const porNombre = empresasParaAcceso(activas, []);
  const valor: EmpresaProveedora[] = [];
  for (const p of pedidas) {
    const id = p.referencia?.toLowerCase();
    const fila = id ? activas.find((e) => e.id === id) : null;
    if (id && !fila)
      return {
        ok: false,
        error: "Esa empresa no está activa en Material. Vuelve a cargar y elígela otra vez.",
      };
    valor.push(
      fila ? { nombre: fila.nombre, referencia: fila.id } : empresaElegida(porNombre, p.nombre),
    );
  }
  return { ok: true, valor };
}

/**
 * Qué cambió de proveedor con la última escritura de un contrato (app.cambios_proveedor_material,
 * 1282). Si no se pudo leer, nada: el aviso de la pantalla lo vuelve a leer al recargarse.
 */
async function cambiosDe(cliente: ClienteSupabase, contratoId: string): Promise<CambioProveedor[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("cambios_proveedor_material", { p_contrato: contratoId });
  return error ? [] : (data ?? []).map((f) => cambioProveedorDe(f));
}

async function fichaConCambios(
  cliente: ClienteSupabase,
  empresaId: string,
  contratoId: string,
): Promise<Resultado<FichaEmpresa>> {
  const [f, cambios] = await Promise.all([
    ficha(cliente, empresaId),
    cambiosDe(cliente, contratoId),
  ]);
  return f.ok ? { ok: true, valor: { ...f.valor, cambios } } : f;
}

async function grupo(
  cliente: ClienteSupabase,
  id: string,
): Promise<Resultado<GrupoContrato | null>> {
  const { data, error } = await cliente.schema("app").rpc("grupo_contrato_material", { p_id: id });
  if (error) return errorAlLeer(error, NO_LEYO);
  const fila = data?.[0];
  return { ok: true, valor: fila ? grupoContratoDe(fila) : null };
}

/** La ficha de un proveedor: sus contratos con grupos y extensiones, y quién tiene acceso. */
export async function leerFichaEmpresa(
  cliente: ClienteSupabase,
  id: unknown,
): Promise<Salida<FichaEmpresa>> {
  if (!esId(id)) return mal(DATOS);
  return lectura(await ficha(cliente, id));
}

/** Un grupo del contrato con sus claves y precios (null si ya no está). */
export async function leerGrupo(
  cliente: ClienteSupabase,
  id: unknown,
): Promise<Salida<GrupoContrato | null>> {
  if (!esId(id)) return mal(DATOS);
  return lectura(await grupo(cliente, id));
}

/**
 * Los grupos que ya existen en algún contrato, con quién los trae en esas fechas (para «Agregar
 * grupos a mano» y el aviso «Ese grupo ya tiene proveedor»). Sin fechas: las del contrato.
 */
export async function leerGruposDisponibles(
  cliente: ClienteSupabase,
  desde: unknown,
  hasta: unknown,
  contratoId: unknown,
): Promise<Salida<GrupoDisponible[]>> {
  if ((desde !== null && !esFecha(desde)) || (hasta !== null && !esFecha(hasta))) return mal(DATOS);
  if (contratoId !== null && !esId(contratoId)) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("grupos_material_disponibles", {
    p_desde: (desde ?? undefined) as string | undefined,
    p_hasta: (hasta ?? undefined) as string | undefined,
    p_contrato: (contratoId ?? undefined) as string | undefined,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return lectura({ ok: true, valor: (data ?? []).map((f) => grupoDisponibleDe(f)) });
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
    const claves = x.claves.map((c) => {
      const t = typeof c === "string" ? terminacionEscrita(c) : "";
      const clave = formatearClave(t ? (c as string).trim().slice(0, 12) : c);
      return clave && clave + t;
    });
    if (claves.some((c) => c === null)) return null;
    salida.push({ nombre, claves: claves as string[], pasar: x.pasar === true });
  }
  return salida;
}

/** Lo que recibe app.fn_agregar_contrato_material, ya validado (o por qué no). */
function datosDeContrato(
  empresaId: unknown,
  proveedor: DatosProveedor | null,
  contrato: DatosContrato,
  grupos: unknown,
) {
  if (empresaId !== null && !esId(empresaId)) return { error: DATOS };
  if (empresaId === null) {
    if (!proveedor || typeof proveedor !== "object") return { error: DATOS };
    const e = errorDeProveedor(proveedor);
    if (e) return { error: e };
  }
  if (!contrato || typeof contrato !== "object") return { error: DATOS };
  const ec = errorDeContrato(contrato);
  if (ec) return { error: ec };
  const lista = gruposValidos(grupos);
  if (!lista) return { error: DATOS };
  return {
    empresa_id: empresaId as string | null,
    proveedor:
      empresaId === null && proveedor
        ? {
            nombre: limpiarTexto(proveedor.nombre),
            contacto: limpiarTexto(proveedor.contacto) || null,
            telefono: limpiarTexto(proveedor.telefono) || null,
            correo: limpiarTexto(proveedor.correo) || null,
          }
        : null,
    contrato: contratoParaGuardar(contrato),
    grupos: lista,
  };
}

/**
 * El embudo completo, todo o nada: proveedor nuevo (empresaId null) o uno que ya existe, su
 * contrato y los grupos a mano. Devuelve la ficha del proveedor como quedó. `clave`: una por intento;
 * repetirlo por mala señal no lo agrega dos veces (1387).
 */
export async function agregarContrato(
  cliente: ClienteSupabase,
  empresaId: unknown,
  proveedor: DatosProveedor | null,
  contrato: DatosContrato,
  grupos: unknown,
  clave?: unknown,
): Promise<Salida<FichaEmpresa>> {
  if (clave !== undefined && !esId(clave)) return mal(DATOS);
  const d = datosDeContrato(empresaId, proveedor, contrato, grupos);
  if (d.error !== undefined) return mal(d.error);
  const { data, error } = await cliente.schema("app").rpc("fn_agregar_contrato_material", {
    p_empresa: nulo(d.empresa_id),
    p_proveedor: d.proveedor as never,
    p_contrato: d.contrato as never,
    p_grupos: d.grupos as never,
    p_clave: clave,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  const empresa = data?.[0]?.empresa_id;
  const contratoId = data?.[0]?.contrato_id;
  if (!empresa || !contratoId) return mal(NO_LEYO);
  return escrito(await fichaConCambios(cliente, empresa, contratoId));
}

/** Qué pedidos abiertos cambiarían con ese contrato (1286); no queda nada hecho. */
export async function ensayarContrato(
  cliente: ClienteSupabase,
  empresaId: unknown,
  proveedor: DatosProveedor | null,
  contrato: DatosContrato,
  grupos: unknown,
): Promise<Salida<PedidoQueCambia[]>> {
  const d = datosDeContrato(empresaId, proveedor, contrato, grupos);
  if (d.error !== undefined) return mal(d.error);
  const r = await pedidosQueCambian(cliente, { accion: "contrato", datos: d });
  if (r.error) return fallo(r.error, mensajeDeErrorContratos(r.error));
  return lectura({ ok: true, valor: r.pedidos });
}

/** Nombre y contacto del proveedor. La base guarda solo lo que cambió respecto a lo visto (1357). */
export async function guardarEmpresa(
  cliente: ClienteSupabase,
  id: unknown,
  datos: DatosProveedor,
  version: unknown,
  guardado: ConVisto<VistoEmpresa>,
): Promise<Salida<FichaEmpresa>> {
  const g = vistoYClave(guardado);
  if (!esId(id) || !esVersion(version) || !g || !datos || typeof datos !== "object")
    return mal(DATOS);
  const e = errorDeProveedor(datos);
  if (e) return mal(e);
  const { error } = await cliente.schema("app").rpc("fn_guardar_empresa_proveedora", {
    p_id: id,
    p_nombre: limpiarTexto(datos.nombre),
    p_contacto: nulo(limpiarTexto(datos.contacto) || null),
    p_telefono: nulo(limpiarTexto(datos.telefono) || null),
    p_correo: nulo(limpiarTexto(datos.correo) || null),
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await ficha(cliente, id));
}

/** Número, año, vigencia, partida y montos de un contrato. */
export async function guardarContrato(
  cliente: ClienteSupabase,
  id: unknown,
  empresaId: unknown,
  datos: DatosContrato,
  version: unknown,
  guardado: ConVisto<VistoContrato>,
): Promise<Salida<FichaEmpresa>> {
  const g = vistoYClave(guardado);
  if (!esId(id) || !esId(empresaId) || !esVersion(version) || !g) return mal(DATOS);
  if (!datos || typeof datos !== "object") return mal(DATOS);
  const e = errorDeContrato(datos);
  if (e) return mal(e);
  const c = contratoParaGuardar(datos);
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
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await ficha(cliente, empresaId));
}

/** Grupos a mano en un contrato que ya existe (o piezas a un grupo que ya está, por su nombre). */
export async function agregarGrupos(
  cliente: ClienteSupabase,
  contratoId: unknown,
  empresaId: unknown,
  grupos: unknown,
  version: unknown,
  clave?: unknown,
): Promise<Salida<FichaEmpresa>> {
  if (!esId(contratoId) || !esId(empresaId) || !esVersion(version)) return mal(DATOS);
  if (clave !== undefined && !esId(clave)) return mal(DATOS);
  const lista = gruposValidos(grupos);
  if (!lista || lista.length === 0) return mal("Elige al menos un grupo.");
  const { error } = await cliente.schema("app").rpc("fn_agregar_grupos_contrato", {
    p_contrato: contratoId,
    p_grupos: lista as never,
    p_version: version,
    p_clave: clave,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await fichaConCambios(cliente, empresaId, contratoId));
}

/** Qué pedidos abiertos cambiarían con esos grupos (1286); no queda nada hecho. */
export async function ensayarGrupos(
  cliente: ClienteSupabase,
  contratoId: unknown,
  grupos: unknown,
  version: unknown,
): Promise<Salida<PedidoQueCambia[]>> {
  if (!esId(contratoId) || !esVersion(version)) return mal(DATOS);
  const lista = gruposValidos(grupos);
  if (!lista || lista.length === 0) return mal("Elige al menos un grupo.");
  const r = await pedidosQueCambian(cliente, {
    accion: "grupos",
    datos: { contrato_id: contratoId, version, grupos: lista },
  });
  if (r.error) return fallo(r.error, mensajeDeErrorContratos(r.error));
  return lectura({ ok: true, valor: r.pedidos });
}

const YA_NO_ESTA =
  "No quedó en este grupo: la quitaron de este contrato o está en otro de sus grupos.";

/**
 * Agrega claves (sin precio) a un grupo; devuelve el grupo como quedó. `clave`: una por intento. Si se repite y otra persona
 * ya las quitó, la base lo rechaza y dice quién; en un intento nuevo, las regresa (1412). Al releer se ve lo que la base da por
 * bueno sin ponerlo en este grupo: la que ya está en otro del mismo contrato.
 */
export async function agregarClavesAGrupo(
  cliente: ClienteSupabase,
  grupoId: unknown,
  claves: unknown,
  clave: unknown,
): Promise<Salida<GrupoContrato | null>> {
  if (!esId(grupoId) || !Array.isArray(claves) || claves.length === 0 || claves.length > 50)
    return mal(DATOS);
  if (!esId(clave)) return mal(DATOS);
  const lista = claves.map((c) => formatearClave(c));
  if (lista.some((c) => c === null)) return mal(DATOS);
  const actual = await grupo(cliente, grupoId);
  if (!actual.ok) return lectura(actual);
  if (!actual.valor) return mal("Ese grupo ya no está en el contrato.");
  const g = actual.valor;
  const { error } = await cliente.schema("app").rpc("fn_agregar_grupos_contrato", {
    p_contrato: g.contratoId,
    p_grupos: [{ nombre: g.nombre, claves: lista, pasar: false }] as never,
    p_version: g.contratoVersion,
    p_clave: clave,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  const quedo = await grupo(cliente, grupoId);
  const estan = new Set(
    quedo.ok ? quedo.valor?.claves.filter((k) => !k.quitada).map((k) => k.clave) : [],
  );
  if (quedo.ok && lista.some((c) => c !== null && !estan.has(c)))
    return escrito({ ok: false, error: YA_NO_ESTA, viejo: true });
  return escrito(quedo);
}

/** Quitar un grupo del contrato (sus claves dejan de estar; nada se borra). Avisa si trae claves que no se vieron. */
export async function quitarGrupo(
  cliente: ClienteSupabase,
  grupoId: unknown,
  empresaId: unknown,
  version: unknown,
  guardado: ConVisto<{ claves: string[] }>,
): Promise<Salida<FichaEmpresa>> {
  const g = vistoYClave(guardado);
  if (!esId(grupoId) || !esId(empresaId) || !esVersion(version) || !g) return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_quitar_grupo_contrato", {
    p_grupo: grupoId,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await ficha(cliente, empresaId));
}

/** Mover una pieza a otro grupo del mismo contrato. Devuelve el grupo de donde salió. */
export async function moverClave(
  cliente: ClienteSupabase,
  filaId: unknown,
  grupoDestino: unknown,
  grupoActual: unknown,
  version: unknown,
  guardado: ConVisto<{ grupo: string }>,
): Promise<Salida<GrupoContrato | null>> {
  const g = vistoYClave(guardado);
  if (!esId(filaId) || !esId(grupoDestino) || !esId(grupoActual) || !esVersion(version) || !g)
    return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_mover_clave_contrato", {
    p_fila: filaId,
    p_grupo: grupoDestino,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await grupo(cliente, grupoActual));
}

/** Precio unitario sin IVA de una clave contratada (null = sin precio). */
export async function ponerPrecio(
  cliente: ClienteSupabase,
  filaId: unknown,
  precio: unknown,
  version: unknown,
  guardado: ConVisto<{ precio: number | null }>,
): Promise<Salida<number>> {
  const g = vistoYClave(guardado);
  if (!esId(filaId) || !esVersion(version) || !g) return mal(DATOS);
  if (
    precio !== null &&
    (typeof precio !== "number" || !Number.isFinite(precio) || precio < 0 || precio > MONTO_MAX)
  )
    return mal("El precio no es válido.");
  const { data, error } = await cliente.schema("app").rpc("fn_poner_precio_contrato", {
    p_fila: filaId,
    p_precio: nulo(precio as number | null),
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return lectura({ ok: true, valor: data });
}

/**
 * Anotar una extensión (desde, dinero autorizado sin IVA, nota). `clave`: la de useVisto; repetirla por
 * mala señal no suma el dinero dos veces (1357).
 */
export async function anotarExtension(
  cliente: ClienteSupabase,
  contratoId: unknown,
  empresaId: unknown,
  desde: unknown,
  monto: unknown,
  nota: unknown,
  clave: unknown,
): Promise<Salida<FichaEmpresa>> {
  if (!esId(contratoId) || !esId(empresaId) || !esFecha(desde) || !esId(clave)) return mal(DATOS);
  if (
    monto !== null &&
    (typeof monto !== "number" || !Number.isFinite(monto) || monto <= 0 || monto > MONTO_MAX)
  )
    return mal("El dinero autorizado no es válido.");
  const n = limpiarTexto(textoDe(nota));
  if (n.length > NOTA_EXTENSION_MAX)
    return mal(`La nota lleva hasta ${NOTA_EXTENSION_MAX} letras.`);
  const { error } = await cliente.schema("app").rpc("fn_anotar_extension_contrato", {
    p_contrato: contratoId,
    p_desde: desde,
    p_monto: nulo(monto as number | null),
    p_nota: nulo(n || null),
    p_clave: clave,
  });
  if (error) {
    const f = fallo(error, mensajeDeErrorContratos(error));
    // Se había anotado, se perdió la respuesta y alguien la quitó: no se vuelve a anotar sola.
    return f.resultado.ok || !(f.resultado.choque || f.resultado.viejo)
      ? f
      : { ...f, resultado: { ...f.resultado, error: EXTENSION_QUITADA } };
  }
  return escrito(await ficha(cliente, empresaId));
}

/** Quitar una extensión anotada por error (queda anulada, no se borra). */
export async function anularExtension(
  cliente: ClienteSupabase,
  id: unknown,
  empresaId: unknown,
  version: unknown,
): Promise<Salida<FichaEmpresa>> {
  if (!esId(id) || !esId(empresaId) || !esVersion(version)) return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_anular_extension_contrato", {
    p_id: id,
    p_version: version,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await ficha(cliente, empresaId));
}

/**
 * Desactivar o reactivar un proveedor (nada se borra). La base no lo desactiva si tiene un contrato
 * vigente, en extensión o por empezar.
 */
export async function activarEmpresa(
  cliente: ClienteSupabase,
  id: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Salida<FichaEmpresa>> {
  const g = vistoYClave(guardado);
  if (!esId(id) || typeof activo !== "boolean" || !esVersion(version) || !g) return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_activar_empresa_proveedora", {
    p_id: id,
    p_activo: activo,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await ficha(cliente, id));
}

/**
 * Desactivar un contrato (desde hoy ya no trae nada; lo de antes se queda) o reactivarlo. Devuelve
 * la ficha con lo que cambió de proveedor.
 */
export async function activarContrato(
  cliente: ClienteSupabase,
  contratoId: unknown,
  empresaId: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Salida<FichaEmpresa>> {
  const g = vistoYClave(guardado);
  if (
    !esId(contratoId) ||
    !esId(empresaId) ||
    typeof activo !== "boolean" ||
    !esVersion(version) ||
    !g
  )
    return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_activar_contrato_material", {
    p_id: contratoId,
    p_activo: activo,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  return escrito(await fichaConCambios(cliente, empresaId, contratoId));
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
  cliente: ClienteSupabase,
  filaId: unknown,
  grupoId: unknown,
  quitar: unknown,
  version: unknown,
  guardado: ConVisto<{ en_contrato: boolean }>,
): Promise<Salida<GrupoConCambios>> {
  const v = vistoYClave(guardado);
  if (!esId(filaId) || !esId(grupoId) || typeof quitar !== "boolean" || !esVersion(version) || !v)
    return mal(DATOS);
  const { error } = await cliente
    .schema("app")
    .rpc(quitar ? "fn_quitar_clave_contrato" : "fn_reponer_clave_contrato", {
      p_fila: filaId,
      p_version: version,
      ...v,
    });
  if (error) return fallo(error, mensajeDeErrorContratos(error));
  const g = await grupo(cliente, grupoId);
  if (!g.ok) return escrito(g);
  return bien({
    grupo: g.valor,
    cambios: g.valor ? await cambiosDe(cliente, g.valor.contratoId) : [],
  });
}
