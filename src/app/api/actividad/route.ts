import { NextResponse } from "next/server";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo } from "@/lib/datos/sesion";

/**
 * Latido del dispositivo (0080): el cliente lo llama al interactuar (como mucho una vez por
 * minuto) para que el bloqueo por inactividad cuente desde el último toque y no solo desde la
 * última página. Responde el estado para que la pantalla sepa si ya se bloqueó y, en la
 * computadora del piso, quién la desbloqueó. Nunca despierta una sesión bloqueada.
 */
async function responder() {
  const cliente = await clienteServidor();
  const estado = await estadoDispositivo(cliente).catch(() => null);
  // Avisos "se registró un dispositivo nuevo con tu enlace" de OTROS dispositivos suyos.
  let avisos: { id: string; sesionId: string | null; creado: string }[] = [];
  if (estado?.nombreFijo && estado.estado === "vigente") {
    const { data: claims } = await cliente.auth.getClaims();
    const { data } = await cliente
      .from("notificaciones")
      .select("id, recurso_id, creado_en")
      .eq("tipo", "dispositivo_nuevo")
      .is("leida_en", null)
      .order("creado_en", { ascending: false })
      .limit(3);
    avisos = (data ?? [])
      .filter((n) => n.recurso_id !== claims?.claims?.sub)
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

export async function GET() {
  return responder();
}

export async function POST() {
  return responder();
}
