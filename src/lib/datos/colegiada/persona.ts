import type { ClienteSupabase } from "@/lib/datos/cookies";

export interface AvisoColegiada {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  creado: string;
  /** Equipo nuevo: la sesión de ese equipo (para «Cerrar ese equipo»). */
  sesionId: string | null;
}

export interface Equipo {
  id: string;
  navegador: string | null;
  creado: string;
  ultimoUso: string | null;
  esEste: boolean;
}

export interface CuentaDeLaColegiada {
  /** Sin leer, y nunca el de su propia entrada en este mismo equipo. */
  avisos: AvisoColegiada[];
  equipos: Equipo[];
  tienePasskey: boolean;
  /** El equipo es recordado (salvo que la base diga expresamente que no). */
  recordado: boolean;
}

/**
 * Lo de la cuenta de una persona de la colegiada (0810), con su sesión: sus avisos, sus equipos y
 * el estado de su sesión (app.avisos_de_la_colegiada, app.mis_dispositivos,
 * app.fn_estado_sesion sin marcar). Lo que la base no deja leer sale vacío.
 */
export async function leerCuentaDeLaColegiada(
  cliente: ClienteSupabase,
): Promise<CuentaDeLaColegiada> {
  const app = cliente.schema("app");
  const [avisos, equipos, estado] = await Promise.all([
    app.rpc("avisos_de_la_colegiada"),
    app.rpc("mis_dispositivos"),
    app.rpc("fn_estado_sesion", { p_marcar: false }),
  ]);
  const mios: Equipo[] = (equipos.data ?? []).map((d) => ({
    id: d.sesion_id,
    navegador: d.navegador,
    creado: d.creado_en,
    ultimoUso: d.ultimo_uso,
    esEste: d.es_este,
  }));
  const este = mios.find((d) => d.esEste)?.id ?? null;
  const lista: AvisoColegiada[] = (avisos.data ?? [])
    // Sin leer, y nunca el de su propia entrada en este mismo equipo.
    .filter((a) => !a.leida_en && !(a.tipo === "equipo_nuevo" && a.recurso_id === este))
    .map((a) => ({
      id: a.id,
      tipo: a.tipo,
      titulo: a.titulo,
      cuerpo: a.cuerpo,
      creado: a.creado_en,
      sesionId: a.recurso_tipo === "sesion_dispositivo" ? a.recurso_id : null,
    }));
  const fila = estado.data?.[0];
  return {
    avisos: lista,
    equipos: mios,
    tienePasskey: Boolean(fila?.tiene_passkey),
    recordado: fila?.recordado !== false,
  };
}
