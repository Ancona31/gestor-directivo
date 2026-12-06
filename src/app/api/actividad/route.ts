import { NextResponse } from "next/server";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo, usoSegundoFactor } from "@/lib/datos/sesion";

/**
 * Latido del dispositivo (0080): el cliente lo llama al interactuar (como mucho una vez por
 * minuto) para que el bloqueo por inactividad cuente desde el último toque y no solo desde la
 * última página. Responde el estado para que la pantalla sepa si ya se bloqueó y, en la
 * computadora del piso, quién la desbloqueó. Nunca despierta una sesión bloqueada.
 *
 * La cuenta del jefe (0603) no tiene dispositivo: responde cuánto le queda a su confirmación
 * (12 h desde el último uso, tope de 7 días) y, con el latido, registra el uso. La base toma la
 * cuenta y la sesión del JWT y escribe como mucho cada 5 min; una confirmación vencida no revive.
 */
async function responder(marcar: boolean) {
  const cliente = await clienteServidor();
  const estado = await estadoDispositivo(cliente, { marcar }).catch(() => null);
  if (!estado) {
    const uso = await usoSegundoFactor(cliente, { renovar: marcar }).catch(() => null);
    if (uso?.requerido)
      return NextResponse.json(
        { estado: "cuenta", restanteS: uso.restanteS, porTope: uso.porTope },
        { headers: { "Cache-Control": "private, no-store" } },
      );
  }
  // Avisos "se registró un dispositivo nuevo con tu enlace": solo de OTROS dispositivos suyos
  // que siguen abiertos y que entraron DESPUÉS que este (al nuevo no se le avisa de los viejos).
  let avisos: { id: string; sesionId: string | null; creado: string }[] = [];
  if (estado?.nombreFijo && estado.estado === "vigente") {
    const [notificaciones, dispositivos] = await Promise.all([
      cliente
        .from("notificaciones")
        .select("id, recurso_id, creado_en")
        .eq("tipo", "dispositivo_nuevo")
        .is("leida_en", null)
        .order("creado_en", { ascending: false })
        .limit(3),
      cliente.schema("app").rpc("mis_dispositivos"),
    ]);
    const mios = dispositivos.data ?? [];
    const este = mios.find((d) => d.es_este);
    const posteriores = new Set(
      mios
        .filter((d) => !d.es_este && este && d.creado_en > este.creado_en)
        .map((d) => d.sesion_id),
    );
    avisos = (notificaciones.data ?? [])
      .filter((n) => n.recurso_id !== null && posteriores.has(n.recurso_id))
      .map((n) => ({ id: n.id, sesionId: n.recurso_id, creado: n.creado_en }));
  }
  return NextResponse.json(
    estado
      ? {
          estado: estado.estado,
          compartida: estado.compartida,
          nombreFijo: estado.nombreFijo,
          bloqueoMin: estado.bloqueoMin,
          avisos,
        }
      : { estado: "sin_dispositivo" },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

/** Lectura del estado al cambiar de pantalla: no es uso, no marca actividad (0216). */
export async function GET() {
  return responder(false);
}

/** Latido tras un toque o una tecla: esto sí es uso. */
export async function POST() {
  return responder(true);
}
