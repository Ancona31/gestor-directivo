import { connection, NextResponse, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { ErrorCenso } from "@/lib/datos/censo/errores";
import { buscarDiagnosticosIngreso, diagnosticosFrecuentes } from "@/lib/datos/censo/ingreso";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Buscador de diagnósticos CIE-10 de Piso (embudo de ingreso y «Corregir diagnóstico»).
 *   GET ?q=texto  → los 8 primeros (app.buscar_diagnosticos_ingreso)
 *   GET sin q     → «Frecuentes» del servicio (app.diagnosticos_frecuentes_ingreso)
 *
 * Es una ruta y no una acción del servidor porque las acciones se despachan de una en una por
 * cliente: al escribir, la búsqueda vieja hacía fila delante de la nueva. Aquí el navegador
 * cancela la vieja (AbortController) y cada tecla va sola.
 *
 * La sesión se comprueba una sola vez, en la base: las dos funciones empiezan con
 * app.exigir_captura() (dispositivo del personal con nombre elegido, o el jefe) y el servicio sale
 * de ella, nunca de la petición. Sin sesión → 401. Nada se guarda en caché.
 */
export async function GET(peticion: NextRequest) {
  await connection();
  const q = peticion.nextUrl.searchParams.get("q") ?? "";
  const cliente = await clienteServidor();
  try {
    const valor = q.trim()
      ? await buscarDiagnosticosIngreso(cliente, q)
      : await diagnosticosFrecuentes(cliente);
    return NextResponse.json({ ok: true, valor }, { headers: CABECERAS_SIN_RASTRO });
  } catch (e) {
    const sesion = e instanceof ErrorCenso && e.codigo === "sin_permiso";
    return NextResponse.json(
      { ok: false, codigo: sesion ? "sesion" : "otro" },
      { status: sesion ? 401 : 502, headers: CABECERAS_SIN_RASTRO },
    );
  }
}
