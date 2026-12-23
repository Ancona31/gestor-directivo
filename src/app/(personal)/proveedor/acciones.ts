"use server";

import { refresh } from "next/cache";
import { contextoAcceso } from "@/lib/datos/acceso";
import {
  responderMaterial,
  sinSesionDeProveedor,
  type RespuestaDelProveedor,
  type ResultadoRespuesta,
} from "@/lib/datos/material/proveedor";
import { clienteServidor } from "@/lib/datos/servidor";

/** «Confirmar»: exige la sesión del proveedor y llama al caso de uso; la base decide lo demás. */
export async function confirmarMaterial(r: RespuestaDelProveedor): Promise<ResultadoRespuesta> {
  const cliente = await clienteServidor();
  if ((await contextoAcceso(cliente))?.grupo !== "proveedor") return sinSesionDeProveedor();
  const { resultado, refrescar } = await responderMaterial(cliente, r);
  if (refrescar) refresh();
  return resultado;
}
