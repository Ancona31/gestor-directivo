import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { leerCensoCongelado, registrarExportacionCensos } from "@/lib/datos/censo/historial";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { archivoDelDia, esFechaDeCenso, marcaDeCopia } from "@/lib/dominio/historial-censos";
import { ErrorImpreso, generarCensoImpreso } from "@/lib/servidor/censo-impreso";

/**
 * PDF de una copia del historial de censos (0680): la MISMA hoja del censo impreso
 * (`generarCensoImpreso`, plantilla del censo) con los datos congelados de ese día, la guardia de
 * entonces y la hora de la toma; el encabezado dice que es una copia de solo lectura. Del pedido
 * solo llega la fecha: el servicio sale de la sesión y la RLS de `censos_diarios` deja ver solo
 * las del jefe de ese servicio (o su suplente vigente). Nadie más: 403. La impresión queda en la
 * bitácora de lecturas. Nada se guarda en caché ni en la base: el PDF se dibuja al pedirlo.
 *
 * `?descargar=1` (m1, 0691: «Exportar» del día): el mismo PDF como archivo que se baja, con un nombre
 * claro (servicio y fecha), y la exportación queda registrada (public.exportaciones_censos) ANTES de
 * entregarlo: es lo que después deja depurar ese día. Si no se puede registrar, no se entrega.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/censo/historial/[fecha]/impreso">) {
  await connection();
  const { fecha } = await ctx.params;
  const descargar = new URL(req.url).searchParams.get("descargar") === "1";
  if (!esFechaDeCenso(fecha)) return fallo(404, "No hay censo de ese día.");
  const cliente = await clienteServidor();
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!jefe) return fallo(403, "Solo el jefe del servicio consulta los censos anteriores.");
  try {
    const congelado = await leerCensoCongelado(cliente, fecha).catch(() => {
      throw new ErrorImpreso(500, "No se pudo leer la copia del censo. Vuelve a intentarlo.");
    });
    if (!congelado) return fallo(404, "No hay censo de ese día.");
    const r = await generarCensoImpreso(
      cliente,
      undefined,
      new Date(congelado.copia.tomadoEn),
      null,
      null,
      {
        id: congelado.copia.id,
        fecha,
        censo: congelado.censo,
        guardia: congelado.guardia,
        marca: marcaDeCopia(congelado.copia),
      },
    );
    const archivo = descargar ? archivoDelDia(congelado.copia.servicio, fecha) : r.archivo;
    if (descargar) {
      await registrarExportacionCensos(cliente, fecha, fecha, congelado.copia.tomadoEn).catch(
        () => {
          throw new ErrorImpreso(500, "No se pudo registrar la exportación. Vuelve a intentarlo.");
        },
      );
    }
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="${archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Censo-Pacientes": String(r.pacientes),
        "X-Censo-Hojas": String(r.hojas),
      },
    });
  } catch (e) {
    if (e instanceof ErrorImpreso) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar el censo. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
