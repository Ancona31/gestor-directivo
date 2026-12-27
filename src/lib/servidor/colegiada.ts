"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { formatearCodigo, type TipoCodigo } from "@/lib/acceso/codigos";
import {
  MAXIMO_ALTA_EN_BLOQUE,
  esDeLaColegiada,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import {
  NO_SE_PUDO_COMPROBAR,
  SIN_COMPROBAR,
  TEXTO_SIN_COMPROBAR,
} from "@/lib/acceso/sin-comprobar";
import { malPorChoque, type Resultado } from "@/lib/datos/jefatura/comun";
import { guardarDatosDeColegiada } from "@/lib/datos/jefatura/datos-personas";
import { clienteServidor } from "@/lib/datos/servidor";
import type { DatosDeColegiadaVistos } from "@/lib/acceso/guardado-datos";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import type { EnlaceDia, EnlaceVisto } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { crearInstalacionSuplente } from "@/lib/servidor/jefatura";
import { CODIGO_SIN_CLAVE } from "@/lib/acceso/configuracion-acceso";
import { comprobarCodigosParaModerador } from "@/lib/servidor/privilegiado/codigos-colegiada";
import { quitarDeModerador } from "@/lib/servidor/privilegiado/enlace-del-dia";
import { SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";
import { ponerVersion } from "@/lib/servidor/privilegiado/version-codigos";

/**
 * Acciones de la pantalla /colegiada (0810, 0813; plan técnico de Acceso §8): las del moderador
 * (estrenar, alta en bloque, códigos, datos, baja y moderadores) y las de la persona de la
 * colegiada (sus avisos). Corren con la sesión de quien llama: la base comprueba al moderador (o
 * a la persona) y su unidad; nada de eso viaja desde el navegador. Los códigos los genera el
 * servidor (privilegiado/codigos-colegiada.ts) y se devuelven en claro una sola vez, aquí.
 */

type Hecho = { ok: true } | { ok: false; error: string };

const SIN_MODERADOR = "Tu sesión de moderador terminó. Vuelve a entrar.";
const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const INTENTOS_23505 = 3;

function mensaje(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO;
  if (error.code === "42501")
    return /huella/i.test(error.message ?? "")
      ? "Confirma con tu huella o cara."
      : "Solo el moderador de la colegiada, para alguien de su colegiada.";
  // «Persona 3: el teléfono lleva 10 números» (0816): el renglón exacto.
  if (error.code === "22023")
    return /^Personas? \d/.test(error.message ?? "")
      ? (error.message as string)
      : "Revisa los datos: hay algo que no es válido.";
  return NO_SE_PUDO;
}

// ── Estrenar ─────────────────────────────────────────────────────────────────

/** El jefe titular hace de su servicio el anfitrión de la colegiada de su hospital. */
export async function estrenarColegiada(): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_estrenar_colegiada");
  if (error?.code === "23505")
    return {
      ok: false,
      error:
        "Este hospital ya tiene colegiada en otro servicio. Pide a su moderador que te nombre.",
    };
  if (error?.code === "42501")
    return { ok: false, error: "Solo el jefe titular del servicio estrena la colegiada." };
  if (error) return { ok: false, error: NO_SE_PUDO };
  refresh();
  return { ok: true };
}

// ── Alta en bloque ───────────────────────────────────────────────────────────

export interface PersonaDeLaHoja {
  /** Renglón de la lista recibida (desde 1). */
  orden: number;
  personaId: string;
  nombre: string;
  grupo: GrupoColegiada;
  servicioOrigen: string | null;
  /** Código en claro («0000»): se ve una sola vez, en la hoja. */
  codigo: string;
  venceEn: string;
}

/**
 * «Agregar personas» de la colegiada: nombres (uno por renglón), grupo y servicio de origen. Cada
 * persona nueva recibe su código de alta (4 números, 7 días) y, si se da, su teléfono (0816).
 * Todo o nada. La referencia que pide la base (la de Quirófano) aquí es nueva para cada nombre: lo
 * que ya está lo marca la vista previa por nombre.
 */
export async function agregarALaColegiada(
  nombres: string[],
  grupo: GrupoColegiada,
  servicioOrigen: string | null,
  telefonos?: (string | null)[],
): Promise<{ ok: true; personas: PersonaDeLaHoja[] } | { ok: false; error: string }> {
  // Con teléfonos (0816), un renglón por persona: no se quitan los vacíos.
  const conTelefonos = Array.isArray(telefonos);
  const limpios = nombres
    .map((n) => String(n).replace(/\s+/g, " ").trim())
    .filter((n) => conTelefonos || Boolean(n));
  if (conTelefonos && telefonos.length !== limpios.length)
    return { ok: false, error: "Un teléfono (o vacío) por persona." };
  if (limpios.length === 0 || limpios.length > MAXIMO_ALTA_EN_BLOQUE)
    return { ok: false, error: "Pega de 1 a 200 nombres, uno por renglón." };
  if (limpios.some((n) => n.length < 3 || n.length > 200))
    return { ok: false, error: "Cada nombre lleva de 3 a 200 letras." };
  if (!esDeLaColegiada(grupo)) return { ok: false, error: "Elige el grupo." };
  const origen = servicioOrigen?.replace(/\s+/g, " ").trim() || null;
  if (origen && origen.length > 120)
    return { ok: false, error: "El servicio de origen lleva hasta 120 letras." };

  const cliente = await clienteServidor();
  const referencias = limpios.map(() => randomUUID());
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await comprobarCodigosParaModerador(cliente, "alta", limpios.length);
    if (codigos === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (codigos === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!codigos) return { ok: false, error: SIN_MODERADOR };
    const { data, error } = await cliente.schema("app").rpc("fn_alta_colegiada_en_bloque", {
      p_personas: limpios.map((nombre, i) => ({
        referencia: referencias[i],
        nombre,
        grupo,
        ...(origen ? { servicio_origen_nombre: origen } : {}),
        ...(conTelefonos && telefonos[i] ? { telefono: String(telefonos[i]).slice(0, 30) } : {}),
        huella: codigos[i].huellaHex,
      })),
    });
    if (error?.code === "23505") continue;
    if (error || !data) return { ok: false, error: mensaje(error) };
    await ponerVersion(cliente, codigos);
    refresh();
    const porReferencia = new Map<string, number>(referencias.map((r, i) => [r, i]));
    return {
      ok: true,
      personas: data
        .filter((f) => !f.ya_existia && f.vence_en)
        .map((f) => {
          const i = porReferencia.get(f.referencia) ?? 0;
          return {
            orden: i + 1,
            personaId: f.personal_id,
            nombre: limpios[i],
            grupo,
            servicioOrigen: origen,
            codigo: formatearCodigo(codigos[i].codigo),
            venceEn: f.vence_en,
          };
        }),
    };
  }
  return { ok: false, error: NO_SE_PUDO };
}

// ── Códigos de una persona ───────────────────────────────────────────────────

export type ResultadoCodigoModerador =
  { ok: true; codigo: string; venceEn: string } | { ok: false; error: string };

async function crearCodigo(personaId: string, tipo: TipoCodigo): Promise<ResultadoCodigoModerador> {
  const cliente = await clienteServidor();
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await comprobarCodigosParaModerador(cliente, tipo);
    if (codigos === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (codigos === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!codigos) return { ok: false, error: SIN_MODERADOR };
    const args = { p_persona: personaId, p_huella: codigos[0].huella };
    const { data, error } =
      tipo === "alta"
        ? await cliente.schema("app").rpc("fn_nuevo_codigo_alta", args)
        : await cliente.schema("app").rpc("fn_dar_codigo_pin", args);
    if (error?.code === "23505") continue;
    if (error?.code === "22023" && /PIN/.test(error.message))
      return { ok: false, error: "Ya creó su PIN. Si lo olvidó, dale un código de 10 minutos." };
    if (error || !data) return { ok: false, error: mensaje(error) };
    refresh();
    return { ok: true, codigo: formatearCodigo(codigos[0].codigo), venceEn: data };
  }
  return { ok: false, error: NO_SE_PUDO };
}

/** Código nuevo de la hoja (alta) para quien aún no crea su PIN (o se le venció el suyo). */
export async function nuevoCodigoAltaColegiada(personaId: string) {
  return crearCodigo(personaId, "alta");
}

/**
 * Código de 10 minutos para crear un PIN nuevo. Antes, la pantalla confirma la huella o cara del
 * moderador (passkeys.ts::verificarCuenta); la base exige que sea de hace menos de 5 minutos.
 */
export async function darCodigoPinColegiada(personaId: string) {
  return crearCodigo(personaId, "pin");
}

/** «Anular este código»: los códigos vigentes de esa persona dejan de servir. */
export async function anularCodigoColegiada(personaId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_anular_codigo", { p_persona: personaId });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

/** «Cerrar sus equipos»: su PIN sigue sirviendo. */
export async function cerrarEquiposColegiada(personaId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_cerrar_equipos_de", { persona: personaId });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

/**
 * «Quitar la espera del PIN» (cuarta auditoría, L): la pausa por intentos fallidos y las esperas
 * por red de esa persona (app.fn_quitar_espera_colegiada, 0825). El conteo hacia el apagado sigue.
 */
export async function quitarEsperaColegiada(personaId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_quitar_espera_colegiada", { persona: personaId });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

/**
 * «Cambiar datos»: nombre, grupo y servicio de origen, sin código nuevo ni cerrar sus equipos. Lo que
 * no venga no cambia; si otra persona cambió antes el mismo dato, contesta con el choque.
 */
export async function cambiarDatosColegiada(
  personaId: string,
  datos: { nombre?: string; grupo?: GrupoColegiada; servicioOrigen?: string },
  proteccion?: Proteccion<DatosDeColegiadaVistos>,
): Promise<Resultado> {
  const cliente = await clienteServidor();
  const r = await guardarDatosDeColegiada(cliente, personaId, datos, proteccion);
  if (r.refrescar) refresh();
  return r.resultado;
}

/** «Dar de baja»: deja de entrar en todos sus equipos; sus códigos dejan de servir. */
export async function bajaColegiada(personaId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_baja_colegiada", { p_persona: personaId });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

// ── Moderadores ──────────────────────────────────────────────────────────────

export interface Candidato {
  personaId: string;
  servicioId: string;
  nombre: string;
  servicio: string;
  grupo: string;
  tieneCuenta: boolean;
}

/** «Nombrar moderador»: desde 3 letras, hasta 6 jefes o médicos de base del hospital. */
export async function buscarCandidatos(
  texto: string,
): Promise<{ ok: true; candidatos: Candidato[] } | { ok: false; error: string }> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("candidatos_a_moderador", { p_texto: texto.slice(0, 120) });
  if (error?.code === "54000")
    return { ok: false, error: "Demasiadas búsquedas. Espera unos minutos." };
  if (error) return { ok: false, error: mensaje(error) };
  return {
    ok: true,
    candidatos: (data ?? []).map((c) => ({
      personaId: c.personal_id,
      servicioId: c.servicio_id,
      nombre: c.nombre,
      servicio: c.servicio_nombre,
      grupo: c.grupo,
      tieneCuenta: c.tiene_cuenta,
    })),
  };
}

/** Nombra moderador a un jefe o médico de base del hospital (sobre su propia fila y cuenta). */
export async function nombrarModerador(personaId: string, servicioId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_nombrar_moderador", { p_persona: personaId, p_servicio: servicioId });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}

/**
 * Quita una membresía de moderador (el jefe titular del anfitrión no se quita). `enlace`: el público de la
 * colegiada que se tenía a la vista, si también se cambia (1489).
 */
export async function quitarModerador(
  membresiaId: string,
  enlace: EnlaceVisto | null = null,
): Promise<{ ok: true; enlace: EnlaceDia | null } | { ok: false; error: string }> {
  const r = await quitarDeModerador(await clienteServidor(), membresiaId, enlace);
  if (r.ok) refresh();
  return r;
}

/**
 * Moderador que no usa la app: persona nueva en el anfitrión, ya nombrada, y el enlace de un solo
 * uso para que instale su cuenta (correo, contraseña y huella). `clave`: repetir el mismo envío
 * contesta la misma persona (app.fn_alta_moderador, 1333) y le da un enlace nuevo.
 */
export async function altaModerador(
  nombre: string,
  clave?: string,
): Promise<{ ok: true; enlace: string } | { ok: false; error: string; viejo?: true }> {
  const limpio = nombre.replace(/\s+/g, " ").trim();
  if (limpio.length < 3 || limpio.length > 200)
    return { ok: false, error: "El nombre lleva de 3 a 200 letras." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_alta_moderador", { p_nombre: limpio, p_clave: clave });
  const cambio = error && malPorChoque(error);
  if (cambio && !cambio.resultado.ok) {
    refresh();
    return cambio.resultado;
  }
  if (error || !data) return { ok: false, error: mensaje(error) };
  refresh();
  return enlaceDeCuentaModerador(data);
}

/**
 * Enlace de un solo uso para instalar (o volver a instalar) la cuenta de un moderador sin cuenta en
 * otro servicio. La base decide quién puede (app.fn_puede_instalar_cuenta, en
 * jefatura.ts::crearInstalacionSuplente) y la huella reciente de quien lo pide.
 */
export async function enlaceDeCuentaModerador(
  personaId: string,
): Promise<{ ok: true; enlace: string } | { ok: false; error: string }> {
  const r = await crearInstalacionSuplente(personaId);
  if (r.ok || r.error === TEXTO_SIN_COMPROBAR) return r;
  return {
    ok: false,
    error: /teléfono, huella o cara/.test(r.error)
      ? "Para crear su cuenta, confirma primero con tu teléfono, huella o cara."
      : /enlace/.test(r.error)
        ? r.error
        : "Solo el moderador crea la cuenta de otro moderador de la colegiada.",
  };
}

// ── La persona de la colegiada ───────────────────────────────────────────────

/** «Fui yo» en uno de sus avisos. */
export async function marcarAvisoColegiada(avisoId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_marcar_aviso_colegiada", { p_aviso: avisoId });
  if (error) return { ok: false, error: NO_SE_PUDO };
  refresh();
  return { ok: true };
}

/** «Cerrar ese equipo» desde el aviso de equipo nuevo: lo cierra y da el aviso por visto. */
export async function cerrarEquipoDelAviso(avisoId: string, sesionId: string): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_mi_dispositivo", { sesion: sesionId });
  if (error) return { ok: false, error: NO_SE_PUDO };
  await cliente.schema("app").rpc("fn_marcar_aviso_colegiada", { p_aviso: avisoId });
  refresh();
  return data === true ? { ok: true } : { ok: false, error: "Ese equipo ya estaba cerrado." };
}
