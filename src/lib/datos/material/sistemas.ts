import { claveDeMaterial, limpiarTexto, normalizarConsulta } from "@/lib/material/claves";
import {
  CLAVES_JUEGO_MAX,
  detalleSistemaDe,
  filaSistemaDe,
  juegoDe,
  mensajeDeErrorSistemas,
  NOMBRE_JUEGO_MAX,
  NOMBRE_SISTEMA_MAX,
  PARA_MAX,
  prefijosCie9Validos,
  REGION_MAX,
  renglonesValidos,
  type DetalleSistema,
  type FilaSistema,
  type JuegoMaterial,
  type VistoJuego,
  type VistoSistema,
} from "@/lib/material/sistemas";
import type { Visto } from "@/lib/dominio/guardado";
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
  textoDe,
  vistoYClave,
  vistoYClaveDe,
  type ClienteSupabase,
  type ConVisto,
  type Resultado,
  type Salida,
} from "./comun";

/**
 * Sistemas de osteosíntesis y juegos completos (Jefatura › Configuración › Material de
 * osteosíntesis; 1273). Solo el jefe o el suplente vigente: la acción comprueba la sesión; aquí se valida
 * lo que llega; la base vuelve a exigir la jefatura del servicio de la SESIÓN y busca cada id solo
 * dentro de ese servicio. Del cliente nunca llega un servicio ni una unidad.
 */

const NO_LEYO = "No se pudieron leer los sistemas. Vuelve a intentarlo.";

/** Búsqueda en el nombre, la región, «para qué se usa» y las piezas (o la clave). */
export async function buscarSistemas(
  cliente: ClienteSupabase,
  texto: unknown,
): Promise<Salida<FilaSistema[]>> {
  const q = normalizarConsulta(texto);
  if (!q) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente.schema("app").rpc("sistemas_material", { p_texto: q });
  if (error) return lectura(errorAlLeer(error, NO_LEYO));
  return lectura({ ok: true, valor: (data ?? []).map((f) => filaSistemaDe(f)) });
}

async function leerDetalle(
  cliente: ClienteSupabase,
  id: string,
): Promise<Resultado<DetalleSistema>> {
  const { data, error } = await cliente.schema("app").rpc("sistema_material", { p_id: id });
  if (error) return errorAlLeer(error, NO_LEYO);
  const fila = data?.[0];
  if (!fila) return { ok: false, error: "Ese sistema no existe en tu servicio." };
  return { ok: true, valor: detalleSistemaDe(fila) };
}

/** Un sistema con sus renglones. */
export async function leerSistema(
  cliente: ClienteSupabase,
  id: unknown,
): Promise<Salida<DetalleSistema>> {
  if (!esId(id)) return mal(DATOS);
  return lectura(await leerDetalle(cliente, id));
}

export interface CambioSistema {
  nombre: string;
  region: string;
  para: string;
  cie9Prefijos: string[];
  /** Lo que da renglonesParaGuardar (src/lib/material/sistemas.ts). */
  renglones: Record<string, unknown>[];
}

/** Lo visto al abrir (nulo al crear) y la clave contra repetidos. */
export interface GuardadoDe<T extends object> {
  visto: Visto<T> | null;
  clave: string;
}

/**
 * Crea (id null) o guarda un sistema. Lo que cada quien agregó, quitó o cambió se aplica a lo de ahora; solo
 * choca el mismo dato o la misma pieza (1382). Devuelve el sistema como quedó.
 */
export async function guardarSistema(
  cliente: ClienteSupabase,
  id: unknown,
  cambio: CambioSistema,
  version: unknown,
  guardado: GuardadoDe<VistoSistema> | null = null,
): Promise<Salida<DetalleSistema>> {
  const g = vistoYClaveDe(id, guardado);
  if (!g) return mal(DATOS);
  if (id !== null && !esId(id)) return mal(DATOS);
  if (!esVersion(version)) return mal(DATOS);
  if (!cambio || typeof cambio !== "object") return mal(DATOS);
  const nombre = typeof cambio.nombre === "string" ? limpiarTexto(cambio.nombre) : "";
  const region = typeof cambio.region === "string" ? limpiarTexto(cambio.region) : "";
  const para = typeof cambio.para === "string" ? limpiarTexto(cambio.para) : "";
  if (nombre.length < 2 || nombre.length > NOMBRE_SISTEMA_MAX)
    return mal(`El nombre corto lleva de 2 a ${NOMBRE_SISTEMA_MAX} letras.`);
  if (region.length < 2 || region.length > REGION_MAX) return mal("Elige la región.");
  if (para.length > PARA_MAX) return mal(`«Para qué se usa» lleva hasta ${PARA_MAX} letras.`);
  if (!prefijosCie9Validos(cambio.cie9Prefijos))
    return mal("Revisa los prefijos CIE-9: 79, 79.3 o 79.35, sin repetir.");
  if (!renglonesValidos(cambio.renglones)) return mal("Prende al menos una pieza o un juego.");
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_sistema_material", {
    // Nulo = sistema nuevo.
    p_id: id as string,
    p_nombre: nombre,
    p_region: region,
    p_para: para || (null as unknown as string),
    p_renglones: cambio.renglones as never,
    p_cie9_prefijos: cambio.cie9Prefijos,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorSistemas(error));
  return escrito(await leerDetalle(cliente, data));
}

/** Un renglón del pedido, tal como lo ve quien lo guarda como sistema. */
export type RenglonDeSistemaNuevo =
  | { clave: string; medida?: string | null; opcional?: boolean }
  | { juegoId: string; opcional?: boolean };

/**
 * «Guardar como sistema» (atajo del panel de pedir, etapa B): crea un sistema de la jefatura con lo
 * que ya está en el pedido. Solo el jefe o su suplente vigente, y lo impone la base
 * (app.fn_guardar_sistema_material → 42501 para médicos y residentes): ocultar el botón es cortesía.
 */
export async function guardarComoSistema(
  cliente: ClienteSupabase,
  nuevo: { nombre: string; region: string; para?: string; renglones: RenglonDeSistemaNuevo[] },
): Promise<Salida<DetalleSistema>> {
  if (!nuevo || !Array.isArray(nuevo.renglones)) return mal(DATOS);
  return guardarSistema(
    cliente,
    null,
    {
      nombre: nuevo.nombre,
      region: nuevo.region,
      para: nuevo.para ?? "",
      cie9Prefijos: [],
      renglones: nuevo.renglones.map((r) =>
        "clave" in r
          ? {
              tipo: "pieza",
              clave: r.clave,
              medida: limpiarTexto(textoDe(r.medida)) || null,
              opcional: r.opcional === true,
              nota: null,
            }
          : { tipo: "juego", juego_id: r.juegoId, opcional: r.opcional === true, nota: null },
      ),
    },
    0,
  );
}

/** Desactivar (los médicos dejan de verlo) o reactivar. Devuelve el sistema como quedó. */
export async function activarSistema(
  cliente: ClienteSupabase,
  id: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Salida<DetalleSistema>> {
  const g = vistoYClave(guardado);
  if (!esId(id) || typeof activo !== "boolean" || !esVersion(version) || !g) return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_activar_sistema_material", {
    p_id: id,
    p_activo: activo,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorSistemas(error));
  return escrito(await leerDetalle(cliente, id));
}

/** Crea (id null) o guarda un juego completo, con la misma regla. Devuelve el juego como quedó. */
export async function guardarJuego(
  cliente: ClienteSupabase,
  id: unknown,
  nombre: unknown,
  claves: unknown,
  version: unknown,
  guardado: GuardadoDe<VistoJuego> | null = null,
): Promise<Salida<JuegoMaterial>> {
  const g = vistoYClaveDe(id, guardado);
  if (!g) return mal(DATOS);
  if (id !== null && !esId(id)) return mal(DATOS);
  if (!esVersion(version)) return mal(DATOS);
  const n = typeof nombre === "string" ? limpiarTexto(nombre) : "";
  if (n.length < 2 || n.length > NOMBRE_JUEGO_MAX)
    return mal(`El nombre del juego lleva de 2 a ${NOMBRE_JUEGO_MAX} letras.`);
  if (!Array.isArray(claves) || claves.length === 0)
    return mal("Un juego completo no puede quedar vacío: agrégale al menos una pieza.");
  if (claves.length > CLAVES_JUEGO_MAX)
    return mal(`Caben hasta ${CLAVES_JUEGO_MAX} piezas por juego.`);
  const lista = claves.map((c) => claveDeMaterial(c));
  if (lista.some((c) => c === null)) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_juego_material", {
    p_id: id as string,
    p_nombre: n,
    p_claves: lista as string[],
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorSistemas(error, "juego"));
  const juegos = await cliente.schema("app").rpc("juegos_material");
  const juego = juegos.data?.map((f) => juegoDe(f)).find((j) => j.id === data);
  if (juegos.error || !juego) return escrito({ ok: false, error: NO_LEYO });
  return bien(juego);
}

/**
 * Desactivar un juego completo (ya no se ofrece para sistemas nuevos; los que lo llevan lo siguen
 * llevando) o reactivarlo. Devuelve el juego como quedó.
 */
export async function activarJuego(
  cliente: ClienteSupabase,
  id: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Salida<JuegoMaterial>> {
  const g = vistoYClave(guardado);
  if (!esId(id) || typeof activo !== "boolean" || !esVersion(version) || !g) return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_activar_juego_material", {
    p_id: id,
    p_activo: activo,
    p_version: version,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorSistemas(error, "juego"));
  const juegos = await cliente.schema("app").rpc("juegos_material");
  const juego = juegos.data?.map((f) => juegoDe(f)).find((j) => j.id === id);
  if (juegos.error || !juego) return escrito({ ok: false, error: NO_LEYO });
  return bien(juego);
}
