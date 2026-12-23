import type { ClienteSupabase } from "./cookies";

export interface AvisoProveedor {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  creado: string;
  /** Equipo nuevo: la sesión de ese equipo (para «Cerrar ese equipo»). */
  sesionId: string | null;
}

/**
 * Avisos del proveedor de material (app.avisos_del_proveedor, 0819) con su sesión: sin leer, y
 * nunca el de su propia entrada en este mismo equipo. Lo que la base no deja leer sale vacío.
 */
export async function leerAvisosDelProveedor(cliente: ClienteSupabase): Promise<AvisoProveedor[]> {
  const [avisos, claims] = await Promise.all([
    cliente.schema("app").rpc("avisos_del_proveedor"),
    cliente.auth.getClaims(),
  ]);
  // La sesión de este equipo es la del usuario anónimo (sesiones_dispositivo.id = auth.uid()).
  const este = claims.data?.claims?.sub ?? null;
  return (
    (avisos.data ?? [])
      // Sin leer, y nunca el de su propia entrada en este mismo equipo.
      .filter((a) => !a.leida_en && !(a.tipo === "equipo_nuevo" && a.recurso_id === este))
      .map((a) => ({
        id: a.id,
        tipo: a.tipo,
        titulo: a.titulo,
        cuerpo: a.cuerpo,
        creado: a.creado_en,
        sesionId: a.recurso_tipo === "sesion_dispositivo" ? a.recurso_id : null,
      }))
  );
}
