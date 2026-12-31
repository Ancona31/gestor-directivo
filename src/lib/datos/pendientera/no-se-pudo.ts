/**
 * «No se pudo», de un pendiente (0491) o de un prioritario del jefe (0380), sin guardarlo dos veces:
 * también cuando la primera vez sí llegó a la base y solo se perdió la respuesta. Si no se guardó, dice
 * cuáles siguen abiertos: solo ahí sirve reintentarlo.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { ErrorCenso, errorCenso } from "@/lib/datos/censo/errores";
import { noSePudoPrioritario } from "@/lib/datos/censo/operaciones";
import type { MotivoNoSePudoModo } from "@/lib/dominio/pendientera/tipos";
import type { MotivoNoSePudo } from "@/lib/dominio/prioritarios";
import { aplazar } from "./index";

/** `abiertos`: los que todavía lo aceptan; null si no se pudo saber. */
export type DesenlaceNoSePudo =
  { guardado: true } | { guardado: false; error: ErrorCenso; abiertos: string[] | null };

async function conAbiertos(
  guardar: () => Promise<void>,
  abiertos: () => Promise<string[] | null>,
): Promise<DesenlaceNoSePudo> {
  try {
    await guardar();
    return { guardado: true };
  } catch (error) {
    if (!(error instanceof ErrorCenso)) throw error;
    return { guardado: false, error, abiertos: await abiertos() };
  }
}

/** De un pendiente o de varios juntos. La clave es la misma al reintentarlo. */
export function decirNoSePudo(
  cliente: ClienteSupabase,
  a: { pendientes: string[]; motivo: MotivoNoSePudoModo; nota: string | null; clave: string },
): Promise<DesenlaceNoSePudo> {
  return conAbiertos(
    async () => {
      try {
        await aplazar(cliente, { ...a, clase: "no_se_pudo" });
      } catch (error) {
        // La base revisa que siga abierto antes que la clave: si ya se cerró, pudo haber entrado antes.
        if (!(error instanceof ErrorCenso) || !(await yaEntro(cliente, a.clave))) throw error;
      }
    },
    () => losAbiertos(cliente, a.pendientes),
  );
}

async function yaEntro(cliente: ClienteSupabase, clave: string): Promise<boolean> {
  const { data, error } = await cliente
    .from("pendiente_aplazamientos")
    .select("id")
    .eq("clave_idempotencia", clave)
    .limit(1);
  if (error) throw errorCenso(error);
  return data.length > 0;
}

async function losAbiertos(cliente: ClienteSupabase, ids: string[]): Promise<string[] | null> {
  const { data, error } = await cliente
    .from("pendientes")
    .select("id")
    .in("id", ids)
    .eq("estado", "abierto");
  return error ? null : data.map((x) => x.id);
}

/**
 * De un prioritario. Su función no lleva clave: mientras el jefe no lo atiende, repetirlo no agrega otro.
 * `desde` (la hora de la lectura que se veía al decirlo) va solo al reintentar: si esta persona ya lo
 * dijo después de esa hora, la primera vez sí entró, aunque el jefe ya lo haya atendido.
 */
export function decirNoSePudoPrioritario(
  cliente: ClienteSupabase,
  /** Quien está en la sesión. */
  personaId: string | null,
  a: {
    prioridadId: string;
    motivo: MotivoNoSePudo;
    nota: string | null;
    desde: string | null;
  },
): Promise<DesenlaceNoSePudo> {
  return conAbiertos(
    async () => {
      if (a.desde && personaId) {
        const { data, error } = await cliente
          .from("prioridad_no_se_pudo")
          .select("id")
          .eq("prioridad_id", a.prioridadId)
          .eq("persona_id", personaId)
          .eq("motivo", a.motivo)
          .gt("registrado_en", a.desde)
          .limit(1);
        if (error) throw errorCenso(error);
        if (data.length > 0) return;
      }
      await noSePudoPrioritario(cliente, a.prioridadId, a.motivo, a.nota);
    },
    async () => {
      // Si el jefe ya quitó la prioridad, tampoco hay a quién decírselo.
      const { data, error } = await cliente
        .from("pendiente_prioridades")
        .select("pendiente_id")
        .eq("id", a.prioridadId)
        .is("retirada_en", null);
      if (error) return null;
      return data.length ? losAbiertos(cliente, [data[0].pendiente_id]) : [];
    },
  );
}
