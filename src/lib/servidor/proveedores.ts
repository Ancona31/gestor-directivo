"use server";

import { refresh } from "next/cache";
import { formatearCodigo } from "@/lib/acceso/codigos";
import { MAXIMO_ALTA_EN_BLOQUE } from "@/lib/acceso/colegiada";
import {
  comoEstadoProveedor,
  esReferencia,
  MAXIMO_EMPRESA,
  type EstadoProveedor,
} from "@/lib/acceso/proveedor";
import { empresasDeCuentas } from "@/lib/datos/material/contratos";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { CODIGO_SIN_CLAVE } from "@/lib/acceso/configuracion-acceso";
import { codigosParaJefatura, SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";
import { ponerVersion } from "@/lib/servidor/privilegiado/version-codigos";

/**
 * Acciones del grupo «Proveedores» (0818–0819; plan técnico de Acceso §9.2).
 *
 * De la jefatura (jefe titular o suplente del servicio de la sesión; la base lo comprueba y toma
 * el servicio de la sesión, nunca del navegador). Listas para Jefatura › Accesos (la pantalla es de
 * la tanda siguiente):
 *  - agregarProveedores(personas)          alta en bloque con su código de alta (4 números, 7 días)
 *                                           y, si se da, su teléfono; el código en claro se devuelve
 *                                           UNA sola vez, aquí (para la hoja o para mandarlo).
 *  - cambiarDatosProveedor(persona, datos) nombre y empresa.
 *    En las dos, la empresa se busca en Material (empresasDeCuentas): si está, la cuenta queda ligada.
 *  - bajaProveedor(persona)                cierra sus equipos, apaga sus huellas y anula sus códigos.
 *  - leerProveedores()                     la lista con su estado (app.proveedores_del_servicio).
 * Los demás pasos usan las acciones de siempre, que ya incluyen a los proveedores del servicio:
 * nuevoCodigoAlta, darCodigoPin y anularCodigos (codigos-jefatura.ts); teléfono y envíos
 * (envio-codigos.ts); cerrar sus equipos (fn_cerrar_equipos_de).
 *
 * Del proveedor, desde su propio teléfono: marcarAvisoProveedor y cerrarEquipoDelAvisoProveedor.
 */

type Hecho = { ok: true } | { ok: false; error: string };

const SIN_JEFATURA = "Tu sesión de jefe terminó. Vuelve a entrar.";
const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const INTENTOS_23505 = 3;

function mensaje(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO;
  if (error.code === "42501")
    return "Solo el jefe del servicio o su suplente, para sus proveedores.";
  // «Persona 3: el teléfono lleva 10 números» (como 0816): el renglón exacto.
  if (error.code === "22023")
    return /^Personas? \d/.test(error.message ?? "")
      ? (error.message as string)
      : "Revisa los datos: hay algo que no es válido.";
  return NO_SE_PUDO;
}

function limpio(texto: unknown): string {
  return String(texto ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Alta en bloque ───────────────────────────────────────────────────────────

export interface ProveedorNuevo {
  nombre: string;
  /** Empresa proveedora (texto libre, hasta 120 letras). */
  empresa: string;
  /** 10 números (acepta espacios, guiones y +52); vacío = sin teléfono. */
  telefono?: string | null;
  /** El id de su empresa en Material; opcional (sin él, se busca por el nombre). */
  referencia?: string | null;
}

export interface ProveedorAgregado {
  /** Renglón de la lista recibida (desde 1). */
  orden: number;
  personaId: string;
  nombre: string;
  empresa: string;
  /** Ya era proveedor activo del servicio (mismo nombre): sin código nuevo ni cambio de datos. */
  yaEstaba: boolean;
  /** Código de la hoja en claro («0000»): se ve una sola vez. Nulo si ya estaba. */
  codigo: string | null;
  venceEn: string | null;
}

/**
 * «Agregar proveedores»: uno o varios (hasta 200), cada uno con su empresa. Cada persona nueva
 * recibe su código de alta y, si se da, su teléfono. Todo o nada.
 */
export async function agregarProveedores(
  personas: ProveedorNuevo[],
): Promise<{ ok: true; personas: ProveedorAgregado[] } | { ok: false; error: string }> {
  if (!Array.isArray(personas) || personas.length === 0 || personas.length > MAXIMO_ALTA_EN_BLOQUE)
    return { ok: false, error: "Agrega de 1 a 200 proveedores." };
  const lista = personas.map((p) => ({
    nombre: limpio(p?.nombre),
    empresa: limpio(p?.empresa),
    telefono: limpio(p?.telefono).slice(0, 30),
    referencia: limpio(p?.referencia),
  }));
  for (const [i, p] of lista.entries()) {
    if (p.nombre.length < 3 || p.nombre.length > 200)
      return { ok: false, error: `Persona ${i + 1}: el nombre lleva de 3 a 200 letras.` };
    if (!p.empresa || p.empresa.length > MAXIMO_EMPRESA)
      return { ok: false, error: `Persona ${i + 1}: la empresa lleva de 1 a 120 letras.` };
    if (p.referencia && !esReferencia(p.referencia))
      return { ok: false, error: `Persona ${i + 1}: la referencia no es válida.` };
  }

  const cliente = await clienteServidor();
  const empresas = await empresasDeCuentas(
    cliente,
    lista.map((p) => ({ nombre: p.empresa, referencia: p.referencia || null })),
  );
  if (!empresas.ok) return empresas;
  for (const [i, e] of empresas.valor.entries()) {
    lista[i].empresa = e.nombre;
    lista[i].referencia = e.referencia ?? "";
  }
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await codigosParaJefatura(cliente, lista.length);
    if (codigos === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (codigos === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!codigos) return { ok: false, error: SIN_JEFATURA };
    const { data, error } = await cliente.schema("app").rpc("fn_alta_proveedores_en_bloque", {
      p_personas: lista.map((p, i) => ({
        nombre: p.nombre,
        empresa_nombre: p.empresa,
        huella: codigos[i].huellaHex,
        ...(p.telefono ? { telefono: p.telefono } : {}),
        ...(p.referencia ? { referencia: p.referencia.toLowerCase() } : {}),
      })),
    });
    if (error?.code === "23505") continue;
    if (error || !data) return { ok: false, error: mensaje(error) };
    await ponerVersion(cliente, codigos);
    refresh();
    return {
      ok: true,
      personas: data.map((f) => ({
        orden: f.orden,
        personaId: f.personal_id,
        nombre: f.nombre,
        empresa: lista[f.orden - 1].empresa,
        yaEstaba: f.ya_estaba,
        codigo: f.ya_estaba ? null : formatearCodigo(codigos[f.orden - 1].codigo),
        venceEn: f.vence_en,
      })),
    };
  }
  return { ok: false, error: NO_SE_PUDO };
}

// ── Cambiar datos y baja ─────────────────────────────────────────────────────

/**
 * «Cambiar datos»: lo que no venga no cambia. Si viene la empresa, la liga la sigue: la de Material
 * si está ahí; si no, ninguna. Sin código nuevo ni cerrar sus equipos (su próxima pantalla ya trae
 * lo nuevo).
 */
export async function cambiarDatosProveedor(
  personaId: string,
  datos: { nombre?: string; empresa?: { nombre: string; referencia: string | null } },
): Promise<Hecho> {
  const nombre = datos.nombre === undefined ? null : limpio(datos.nombre);
  let empresa = datos.empresa === undefined ? null : limpio(datos.empresa?.nombre);
  // Nula = no cambia; '' = sin ligar (la base lo entiende así).
  let referencia = datos.empresa === undefined ? null : limpio(datos.empresa?.referencia);
  if (nombre !== null && (nombre.length < 3 || nombre.length > 200))
    return { ok: false, error: "El nombre lleva de 3 a 200 letras." };
  if (empresa !== null && (!empresa || empresa.length > MAXIMO_EMPRESA))
    return { ok: false, error: "La empresa lleva de 1 a 120 letras." };
  if (referencia && !esReferencia(referencia))
    return { ok: false, error: "La referencia no es válida." };
  const cliente = await clienteServidor();
  if (empresa !== null) {
    const r = await empresasDeCuentas(cliente, [
      { nombre: empresa, referencia: referencia || null },
    ]);
    if (!r.ok) return r;
    empresa = r.valor[0].nombre;
    referencia = r.valor[0].referencia ?? "";
  }
  const { error } = await cliente.schema("app").rpc("fn_cambiar_datos_proveedor", {
    p_persona: personaId,
    p_nombre: nombre as string,
    p_empresa_nombre: empresa as string,
    p_referencia: referencia as string,
  });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

/** «Dar de baja»: deja de entrar en todos sus equipos; sus códigos dejan de servir. */
export async function bajaProveedor(personaId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_baja_proveedor", { p_persona: personaId });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

// ── Lista ────────────────────────────────────────────────────────────────────

export interface ProveedorDelServicio {
  personaId: string;
  nombre: string;
  empresa: string;
  referencia: string | null;
  activo: boolean;
  estado: EstadoProveedor;
  tienePin: boolean;
  codigoTipo: string | null;
  codigoVence: string | null;
  vencioEn: string | null;
  ultimoIngreso: string | null;
  equipos: number;
  telefonoTapado: string | null;
  envio: { canal: string; estado: string; en: string } | null;
}

/** Los proveedores del servicio de la sesión (los de baja al final). */
export async function leerProveedores(): Promise<
  { ok: true; proveedores: ProveedorDelServicio[] } | { ok: false; error: string }
> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("proveedores_del_servicio");
  if (error || !data) return { ok: false, error: mensaje(error) };
  return {
    ok: true,
    proveedores: data.map((p) => ({
      personaId: p.personal_id,
      nombre: p.nombre,
      empresa: p.empresa_nombre,
      referencia: p.referencia ?? null,
      activo: p.activo,
      estado: comoEstadoProveedor(p.estado),
      tienePin: p.tiene_pin,
      codigoTipo: p.codigo_tipo ?? null,
      codigoVence: p.codigo_vence_en ?? null,
      vencioEn: p.codigo_vencio_en ?? null,
      ultimoIngreso: p.ultimo_ingreso ?? null,
      equipos: p.equipos ?? 0,
      telefonoTapado: p.tiene_telefono ? (p.telefono_tapado ?? null) : null,
      envio:
        p.envio_canal && p.envio_estado && p.envio_en
          ? { canal: p.envio_canal, estado: p.envio_estado, en: p.envio_en }
          : null,
    })),
  };
}

// ── El proveedor, desde su teléfono ──────────────────────────────────────────

/** «Fui yo» en uno de sus avisos. */
export async function marcarAvisoProveedor(avisoId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_marcar_aviso_proveedor", { p_aviso: avisoId });
  if (error) return { ok: false, error: NO_SE_PUDO };
  refresh();
  return { ok: true };
}

/** «Cerrar ese equipo» desde el aviso de equipo nuevo: lo cierra y da el aviso por visto. */
export async function cerrarEquipoDelAvisoProveedor(
  avisoId: string,
  sesionId: string,
): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_mi_dispositivo", { sesion: sesionId });
  if (error) return { ok: false, error: NO_SE_PUDO };
  await cliente.schema("app").rpc("fn_marcar_aviso_proveedor", { p_aviso: avisoId });
  refresh();
  return data === true ? { ok: true } : { ok: false, error: "Ese equipo ya estaba cerrado." };
}
