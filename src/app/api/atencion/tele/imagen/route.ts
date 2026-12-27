import type { NextRequest } from "next/server";
import { ipDelCliente } from "@/lib/servidor/origen";
import { imagenDeLaTele } from "@/lib/servidor/atencion";
import { CABECERAS, esRobot, responder } from "../../../quirofano/dia/leer";
import { imagenJpg } from "../../anuncio/imagen";

/** La imagen de un anuncio que la tele enseña hoy (1627). Como api/atencion/tele: el token va en el cuerpo. */
export async function POST(peticion: NextRequest) {
  const { token, imagen } = ((await peticion.json().catch(() => null)) ?? {}) as {
    token?: unknown;
    imagen?: unknown;
  };
  if (typeof token !== "string" || typeof imagen !== "string" || esRobot(peticion))
    return responder({ error: true }, 404);
  try {
    const jpg = await imagenDeLaTele(token, ipDelCliente(peticion.headers), imagen);
    return jpg ? imagenJpg(jpg, CABECERAS) : responder({ error: true }, 404);
  } catch {
    return responder({ error: true }, 503);
  }
}
