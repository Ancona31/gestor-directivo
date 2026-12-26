import { esDeLaColegiada, type GrupoColegiada } from "@/lib/acceso/colegiada";
import { revisarTelefono } from "@/lib/acceso/mensaje-codigo";
import { esReferencia, MAXIMO_EMPRESA } from "@/lib/acceso/proveedor";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { empresasDeCuentas } from "@/lib/datos/material/contratos";
import type {
  DatosDeColegiadaVistos,
  DatosDeProveedorVistos,
  TelefonoVisto,
} from "@/lib/acceso/guardado-datos";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import { bien, CHOQUE, mal, malPorChoque, type Salida } from "./comun";

/**
 * Datos y teléfono de una persona con la regla «esto es lo que vi» (1327 a 1329). La base toma la
 * unidad y el servicio de la sesión y comprueba quién puede; aquí se limpia lo escrito, se manda
 * solo lo que cambió y se da el mensaje.
 */

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const REVISA = "Revisa los datos: hay algo que no es válido.";

const limpio = (texto: unknown): string =>
  String(texto ?? "")
    .replace(/\s+/g, " ")
    .trim();
/** Los tipos generados no admiten null en el argumento; la base lo entiende como «no cambia». */
const nulo = (texto: string | null) => texto as string;

function mensaje(error: { code?: string }, sinPermiso: string): string {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return sinPermiso;
    case "dato_invalido":
      return REVISA;
    default:
      return NO_SE_PUDO;
  }
}

/** «Cambiar datos» de la colegiada: lo que no venga no cambia; sin servicio de origen, vacío. */
export async function guardarDatosDeColegiada(
  cliente: ClienteSupabase,
  personaId: string,
  datos: { nombre?: string; grupo?: GrupoColegiada; servicioOrigen?: string },
  p?: Proteccion<DatosDeColegiadaVistos>,
): Promise<Salida> {
  const nombre = datos.nombre === undefined ? null : limpio(datos.nombre);
  const origen = datos.servicioOrigen === undefined ? null : limpio(datos.servicioOrigen);
  if (nombre !== null && (nombre.length < 3 || nombre.length > 200))
    return mal("El nombre lleva de 3 a 200 letras.");
  if (origen !== null && origen.length > 120)
    return mal("El servicio de origen lleva hasta 120 letras.");
  if (datos.grupo !== undefined && !esDeLaColegiada(datos.grupo)) return mal("Elige el grupo.");
  const { error } = await cliente.schema("app").rpc("fn_cambiar_datos_colegiada", {
    p_persona: personaId,
    p_nombre: nulo(nombre),
    p_grupo: nulo(datos.grupo ?? null),
    p_servicio_origen_nombre: nulo(origen),
    p_visto: p?.visto,
    p_clave: p?.clave,
  });
  if (!error) return bien(undefined);
  return (
    malPorChoque(error) ??
    mal(mensaje(error, "Solo el moderador de la colegiada, para alguien de su colegiada."))
  );
}

/**
 * «Cambiar datos» de un proveedor: lo que no venga no cambia. Si viene la empresa, la liga la sigue:
 * la de Material si está ahí; si no, ninguna.
 */
export async function guardarDatosDeProveedor(
  cliente: ClienteSupabase,
  personaId: string,
  datos: { nombre?: string; empresa?: { nombre: string; referencia: string | null } },
  p?: Proteccion<DatosDeProveedorVistos>,
): Promise<Salida> {
  const nombre = datos.nombre === undefined ? null : limpio(datos.nombre);
  let empresa = datos.empresa === undefined ? null : limpio(datos.empresa?.nombre);
  // Nula = no cambia; '' = sin ligar (la base lo entiende así).
  let referencia = datos.empresa === undefined ? null : limpio(datos.empresa?.referencia);
  if (nombre !== null && (nombre.length < 3 || nombre.length > 200))
    return mal("El nombre lleva de 3 a 200 letras.");
  if (empresa !== null && (!empresa || empresa.length > MAXIMO_EMPRESA))
    return mal("La empresa lleva de 1 a 120 letras.");
  if (referencia && !esReferencia(referencia)) return mal("La referencia no es válida.");
  if (empresa !== null) {
    const r = await empresasDeCuentas(cliente, [
      { nombre: empresa, referencia: referencia || null },
    ]);
    if (!r.ok) return mal(r.error);
    empresa = r.valor[0].nombre;
    referencia = r.valor[0].referencia ?? "";
  }
  const { error } = await cliente.schema("app").rpc("fn_cambiar_datos_proveedor", {
    p_persona: personaId,
    p_nombre: nulo(nombre),
    p_empresa_nombre: nulo(empresa),
    p_referencia: nulo(referencia),
    p_visto: p?.visto,
    p_clave: p?.clave,
  });
  if (!error) return bien(undefined);
  return (
    malPorChoque(error) ??
    mal(mensaje(error, "Solo el jefe del servicio o su suplente, para sus proveedores."))
  );
}

/**
 * Pone, cambia o (vacío) quita el teléfono. Devuelve el tapado. En un choque la base lo avisa tapado:
 * el completo se lee aparte, con el permiso de siempre, para enseñar lo que hay y poder compararlo.
 */
export async function guardarTelefono(
  cliente: ClienteSupabase,
  personaId: string,
  telefono: string | null,
  p?: Proteccion<TelefonoVisto>,
): Promise<Salida<string | null>> {
  const revisado = revisarTelefono(String(telefono ?? ""));
  if (!revisado.ok) return mal(revisado.error);
  const { data, error } = await cliente.schema("app").rpc("fn_poner_telefono", {
    p_persona: personaId,
    p_telefono: revisado.telefono ?? "",
    p_visto: p?.visto,
    p_clave: p?.clave,
  });
  if (!error) return bien(data ?? null);
  const choque = malPorChoque(error);
  if (choque && !choque.resultado.ok && choque.resultado.choque?.tipo === "cambio") {
    const ahora = await cliente.schema("app").rpc("telefono_de", { p_persona: personaId });
    if (ahora.error) return { resultado: { ok: false, error: CHOQUE }, refrescar: true };
    const datos = choque.resultado.choque.datos.map((d) => ({ ...d, ahora: ahora.data ?? null }));
    return {
      resultado: { ok: false, error: CHOQUE, choque: { tipo: "cambio", datos } },
      refrescar: true,
    };
  }
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return mal("Solo el jefe, su suplente o el moderador, para alguien a su cargo.");
    case "repetido":
      return mal("Ese teléfono ya es de otra persona del servicio.");
    case "dato_invalido":
      return mal(/teléfono/i.test(error.message ?? "") ? error.message : REVISA);
    default:
      return mal(NO_SE_PUDO);
  }
}
