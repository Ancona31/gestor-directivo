import type { ClienteSupabase } from "./cookies";
import { leerMisEquipos } from "./mis-equipos";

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

export interface AccesoDeLaColegiada {
  avisos: AvisoColegiada[];
  equipos: Equipo[];
  /** Equipos recordados que admite su servicio (`dispositivos_por_persona`; 2 de fábrica). */
  maximoEquipos: number;
  tienePasskey: boolean;
  recordado: boolean;
}

/**
 * El acceso de la persona de la colegiada (0810): sus avisos sin leer, sus equipos, su tope y si
 * este equipo tiene huella y está recordado. Lo usan /colegiada (la fila «Mi acceso» y los avisos)
 * y /colegiada/mi-acceso (el detalle). La base decide de quién es todo; aquí no se pasa ningún id.
 */
export async function leerAccesoDeLaColegiada(
  cliente: ClienteSupabase,
): Promise<AccesoDeLaColegiada> {
  const app = cliente.schema("app");
  const [avisos, equipos, estado, tope] = await Promise.all([
    app.rpc("avisos_de_la_colegiada"),
    app.rpc("mis_dispositivos"),
    app.rpc("fn_estado_sesion", { p_marcar: false }),
    // Solo por su tope (dispositivos_por_persona del anfitrión, 0814).
    leerMisEquipos(cliente),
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
    maximoEquipos: tope.maximo,
    tienePasskey: Boolean(fila?.tiene_passkey),
    recordado: fila?.recordado !== false,
  };
}
