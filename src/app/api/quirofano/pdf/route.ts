import { headers } from "next/headers";
import { connection } from "next/server";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { origenPublico } from "@/lib/servidor/origen";
import {
  ErrorImpresoQuirofano,
  generarHojaDelDia,
  generarHojasQuirurgicas,
  normalizarPedidoQuirofano,
} from "@/lib/servidor/quirofano/impresos";

/**
 * PDF de los impresos de Quirófano (Q3A; plan técnico §4.1): un POST (o GET) por tipo, como
 * `api/formatos`. Cuerpo: `{ tipo: "hoja_dia" | "hoja_quirurgica", fecha: "AAAA-MM-DD",
 * programaciones?: uuid[] (solo hoja_quirurgica: «reimprimir su hoja»), clave?: uuid }`. Todo se
 * normaliza contra listas cerradas; el servicio y la unidad salen de la sesión (la base), nunca del
 * cuerpo. Nada se guarda en caché (`no-store`). Paquete de urgencia, acta, anexo, vale y
 * concentrado llegan con sus paquetes.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
export async function POST(peticion: Request) {
  await connection();
  let cuerpo: unknown;
  try {
    const texto = await peticion.text();
    if (texto.length > 8_192) return fallo(413, "El pedido es demasiado grande.");
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    return fallo(400, "No se entendió qué imprimir.");
  }
  return imprimir(cuerpo);
}

/**
 * Lo mismo por GET (`?tipo=&fecha=&programaciones=a,b&clave=`): la vista previa de impresión de
 * siempre (`HojaImprimirPDF`) pide su PDF así. Igual de cerrado que el POST.
 */
export async function GET(peticion: Request) {
  await connection();
  const q = new URL(peticion.url).searchParams;
  const programaciones = q.get("programaciones");
  return imprimir({
    tipo: q.get("tipo"),
    fecha: q.get("fecha"),
    programaciones: programaciones ? programaciones.split(",") : null,
    clave: q.get("clave"),
  });
}

async function imprimir(cuerpo: unknown): Promise<Response> {
  const pedido = normalizarPedidoQuirofano(cuerpo);
  if (!pedido) return fallo(400, "No se entendió qué imprimir.");
  const quien = await capturaVigente();
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  try {
    const r =
      pedido.tipo === "hoja_dia"
        ? await generarHojaDelDia(quien.cliente, pedido.fecha, pedido.clave)
        : await generarHojasQuirurgicas(
            quien.cliente,
            pedido.fecha,
            pedido.programaciones,
            pedido.clave,
            origenPublico(await headers()),
          );
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Quirofano-Hojas": String(r.hojas),
      },
    });
  } catch (e) {
    if (e instanceof ErrorImpresoQuirofano) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar la hoja. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
