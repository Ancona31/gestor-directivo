import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import {
  leerCensoCongelado,
  leerCopiasDelPeriodo,
  registrarExportacionCensos,
  type CopiaDeCenso,
} from "@/lib/datos/censo/historial";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  archivoDelDia,
  archivoDelMes,
  marcaDeCopia,
  mesDePeriodo,
  rangoDelMes,
} from "@/lib/dominio/historial-censos";
import { generarCensoImpreso, leerBaseImpreso } from "@/lib/servidor/censo-impreso";
import { ZipPorPartes } from "@/lib/servidor/zip";

/**
 * «Exportar el mes» de Censos anteriores (m1, 0691; Ángel, 8 dic: «ZIP por mes o año»): un ZIP con
 * un PDF por día (la misma hoja del censo impreso de cada copia, como «Exportar» del día).
 *
 * Por partes para no reventar los límites de la función: el ZIP sale mientras se arma, un día a la
 * vez y solo cuando el navegador pide más (`pull`); en memoria vive solo el PDF del día en curso y
 * el índice del ZIP. El ZIP no comprime (los PDF ya vienen comprimidos). Un año se baja mes por mes
 * (un ZIP por mes): medido en docs/estado/reportes/m1-censos-exportar-depurar-limite.md.
 *
 * Del pedido solo llega el mes: el servicio sale de la sesión y la RLS de `censos_diarios` solo deja
 * leer las del jefe de ese servicio (o su suplente vigente). Cada PDF queda en la bitácora de
 * lecturas (`censo_historico`, «exportar»). La exportación se registra AL FINAL, cuando ya se
 * armaron todos los días: si algo falla a medias, el ZIP llega roto y no queda registrada.
 */
export const maxDuration = 300;

export async function GET(_: Request, ctx: RouteContext<"/api/censo/historial/mes/[periodo]/zip">) {
  await connection();
  const { periodo } = await ctx.params;
  const m = mesDePeriodo(periodo);
  if (!m) return fallo(404, "No hay censos de ese mes.");
  const cliente = await clienteServidor();
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!jefe) return fallo(403, "Solo el jefe del servicio exporta los censos anteriores.");
  const { desde, hasta } = rangoDelMes(m.anio, m.mes);
  let copias: CopiaDeCenso[];
  try {
    copias = await leerCopiasDelPeriodo(cliente, desde, hasta);
  } catch {
    return fallo(500, "No se pudieron leer los censos del mes. Vuelve a intentarlo.");
  }
  if (!copias.length) return fallo(404, "No hay censos guardados en ese mes.");
  const base = await leerBaseImpreso(cliente);
  const zip = new ZipPorPartes();
  let i = 0;
  let cerrado = false;
  const inicio = performance.now();

  const flujo = new ReadableStream<Uint8Array>({
    async pull(control) {
      if (cerrado) return;
      try {
        if (i < copias.length) {
          const c = copias[i++];
          const congelado = await leerCensoCongelado(cliente, c.fecha);
          if (!congelado) throw new Error(`Falta la copia del ${c.fecha}`);
          const r = await generarCensoImpreso(
            cliente,
            undefined,
            new Date(congelado.copia.tomadoEn),
            null,
            null,
            {
              id: congelado.copia.id,
              fecha: c.fecha,
              censo: congelado.censo,
              guardia: congelado.guardia,
              marca: marcaDeCopia(congelado.copia),
            },
            base,
          );
          // La hora del archivo en el ZIP: la de la toma, en la hora de pared de la unidad.
          const pared = new Date(`${paredEnZona(new Date(c.tomadoEn), c.zonaHoraria)}Z`);
          for (const parte of zip.archivo(archivoDelDia(c.servicio, c.fecha), r.pdf, pared))
            control.enqueue(parte);
          return;
        }
        // Todos los días armados: se registra la exportación y se cierra el ZIP.
        const tomadoHasta = copias.reduce(
          (max, c) => (c.tomadoEn > max ? c.tomadoEn : max),
          copias[0].tomadoEn,
        );
        await registrarExportacionCensos(cliente, desde, hasta, tomadoHasta);
        for (const parte of zip.cerrar()) control.enqueue(parte);
        cerrado = true;
        control.close();
        console.info(
          `[censos] ZIP ${periodo}: ${copias.length} días en ${Math.round(performance.now() - inicio)} ms`,
        );
      } catch (e) {
        cerrado = true;
        console.error(`[censos] ZIP ${periodo} falló:`, e instanceof Error ? e.message : e);
        control.error(new Error("No se pudo armar el ZIP del mes."));
      }
    },
  });

  return new Response(flujo, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${archivoDelMes(copias[0].servicio, m.anio, m.mes)}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "X-Censos-Dias": String(copias.length),
    },
  });
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
