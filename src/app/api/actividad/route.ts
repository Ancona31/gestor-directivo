import { NextResponse } from "next/server";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo, usoSegundoFactor } from "@/lib/datos/sesion";

const SIN_CACHE = { "Cache-Control": "private, no-store" };

/**
 * Latido del dispositivo (0080): el cliente lo llama al interactuar (como mucho cada 30 s) para que el bloqueo por inactividad cuente desde el último toque y no solo desde la
 * última página. Responde el estado para que la pantalla sepa si ya se bloqueó y, en la
 * computadora del piso, quién la desbloqueó. Nunca despierta una sesión bloqueada.
 *
 * La cuenta del jefe (0603) no tiene dispositivo: responde cuánto le queda a su confirmación
 * (12 h desde el último uso, tope de 7 días) y, con el latido, registra el uso. La base toma la
 * cuenta y la sesión del JWT y escribe como mucho cada 5 min; una confirmación vencida no revive.
 *
 * Si no se pudo leer, 503: no es lo mismo que «sin dispositivo» (el vigilante lo reintenta).
 */
async function responder(marcar: boolean) {
  const cliente = await clienteServidor();
  let estado: Awaited<ReturnType<typeof estadoDispositivo>>;
  try {
    estado = await estadoDispositivo(cliente, { marcar });
    const uso = estado ? null : await usoSegundoFactor(cliente, { renovar: marcar });
    if (uso?.requerido)
      return NextResponse.json(
        { estado: "cuenta", restanteS: uso.restanteS, porTope: uso.porTope },
        { headers: SIN_CACHE },
      );
  } catch (e) {
    console.error("actividad: no se pudo leer la sesión", e);
    return NextResponse.json({ estado: "sin_leer" }, { status: 503, headers: SIN_CACHE });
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
    { headers: SIN_CACHE },
  );
}

/** Lectura del estado al cambiar de pantalla: no es uso, no marca actividad (0216). */
export async function GET() {
  return responder(false);
}

/** Latido tras un toque, una tecla o un desplazamiento de la persona: esto sí es uso. */
export async function POST() {
  return responder(true);
}
