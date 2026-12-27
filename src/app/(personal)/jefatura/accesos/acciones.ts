"use server";

import { refresh } from "next/cache";
import { MAXIMO_PERSONAS } from "@/lib/acceso/accesos-jefatura";
import { comprobar, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { diaYHora } from "@/lib/acceso/cuando";

/**
 * Lecturas que Jefatura › Accesos pide al tocar: la vista previa de «Agregar personas»
 * (app.revisar_personas_nuevas, 0807) y la ficha de una persona (sus equipos y su registro). Con la
 * sesión del jefe o del suplente: la RLS de su servicio decide qué ve; nunca llega del cliente un
 * servicio ni una unidad, solo el id de la persona, que la base filtra por el servicio de la sesión.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RenglonPrevia {
  orden: number;
  nombre: string;
  /** La persona activa del servicio con ese nombre, o null si es nueva. */
  persona: string | null;
}

/** Vista previa: quién de la lista ya está en la plantilla (sin acentos ni mayúsculas). */
export async function revisarPersonasNuevas(
  nombres: string[],
): Promise<{ ok: true; renglones: RenglonPrevia[] } | { ok: false; error: string }> {
  if (!Array.isArray(nombres) || nombres.length === 0 || nombres.length > MAXIMO_PERSONAS)
    return { ok: false, error: "Pega de 1 a 200 nombres, uno por renglón." };
  const limpios = nombres.map((n) => (typeof n === "string" ? n.slice(0, 200) : ""));
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("revisar_personas_nuevas", { p_nombres: limpios });
  if (error || !data)
    return {
      ok: false,
      error:
        error?.code === "42501" ? SIN_SESION : "No se pudo revisar la lista. Vuelve a intentarlo.",
    };
  return {
    ok: true,
    renglones: data.map((r) => ({ orden: r.orden, nombre: r.nombre, persona: r.persona })),
  };
}

export interface EquipoDePersona {
  id: string;
  navegador: string | null;
  etiqueta: string | null;
  ultimoUso: string;
  compartida: boolean;
}

export interface EventoDePersona {
  tipo: string;
  en: string;
}

/** Tipos del registro que la ficha cuenta (los demás son ruido para el jefe). */
const TIPOS_REGISTRO = [
  "equipo_nuevo",
  "entrada_pin",
  "entrada_passkey",
  "codigo_usado",
  "pin_definido",
  "codigo_alta_creado",
  "codigo_pin_dado",
  "codigo_enviado",
  "codigo_anulado_fallos",
  "telefono_cambiado",
  "telefono_quitado",
  "pin_pausado",
  "pin_apagado",
  "passkey_registrada",
  "foto_cambiada",
  "foto_quitada",
  "accesos_cerrados_por_persona",
  "dispositivo_cerrado_por_persona",
  "enlace_migrado",
  "acceso_vencido",
  "proveedor_alta",
  "proveedor_cambio",
  "solicitud_autorizada",
];

/** Ficha de una persona del servicio: sus equipos abiertos y lo último de su registro. */
export async function fichaDeAcceso(
  personaId: string,
): Promise<
  | { ok: true; equipos: EquipoDePersona[]; registro: EventoDePersona[] }
  | { ok: false; error: string }
> {
  if (typeof personaId !== "string" || !UUID.test(personaId))
    return { ok: false, error: "Persona no válida." };
  const cliente = await clienteServidor();
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!jefe) return { ok: false, error: SIN_SESION };
  const [sesiones, eventos] = await Promise.all([
    cliente
      .from("sesiones_dispositivo")
      .select("id, navegador, etiqueta, ultimo_uso_en, compartida")
      .eq("personal_declarado_id", personaId)
      .is("revocada_en", null)
      .order("ultimo_uso_en", { ascending: false })
      .limit(20),
    cliente
      .from("eventos_acceso")
      .select("tipo, ocurrido_en")
      .eq("personal_id", personaId)
      .in("tipo", TIPOS_REGISTRO)
      .order("ocurrido_en", { ascending: false })
      .limit(8),
  ]);
  if (sesiones.error || eventos.error)
    return { ok: false, error: "No se pudo leer su acceso. Vuelve a intentarlo." };
  return {
    ok: true,
    equipos: (sesiones.data ?? []).map((s) => ({
      id: s.id,
      navegador: s.navegador,
      etiqueta: s.etiqueta,
      ultimoUso: s.ultimo_uso_en,
      compartida: s.compartida,
    })),
    registro: (eventos.data ?? []).map((e) => ({ tipo: e.tipo, en: e.ocurrido_en })),
  };
}

/**
 * «Cambiar dirección» (auditoría de arranque, G4): el jefe TITULAR revoca la dirección del hospital
 * y la base crea otra al azar (app.fn_cambiar_direccion_hospital, 0822). Sin ids: la unidad sale
 * de la sesión. La anterior deja de servir: hay que volver a compartir la nueva.
 */
export async function cambiarDireccionHospital(): Promise<
  { ok: true; codigo: string } | { ok: false; error: string }
> {
  const cliente = await clienteServidor();
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!jefe) return { ok: false, error: SIN_SESION };
  if (!jefe.titular) return { ok: false, error: "Solo el jefe titular cambia la dirección." };
  const { data, error } = await cliente.schema("app").rpc("fn_cambiar_direccion_hospital");
  if (error || !data)
    return {
      ok: false,
      error:
        error?.code === "42501"
          ? "Solo el jefe titular cambia la dirección."
          : error?.code === "55000"
            ? `La dirección ya se cambió en las últimas 24 horas. Se puede cambiar otra vez${
                error.hint && !Number.isNaN(Date.parse(error.hint))
                  ? ` desde el ${diaYHora(error.hint, jefe.zonaHoraria)}`
                  : " mañana"
              }.`
            : "No se pudo cambiar la dirección. Vuelve a intentarlo.",
    };
  refresh();
  return { ok: true, codigo: data };
}
