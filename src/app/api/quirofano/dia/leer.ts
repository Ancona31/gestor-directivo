import { createElement } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { AvisoPublico } from "@/app/(publico)/_publico/AvisoPublico";
import { DiaPublicado, INICIO } from "@/app/(publico)/dia/[token]/DiaPublicado";
import { CABECERAS_SIN_MARCO, CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import {
  esRobotDeVistaPrevia,
  type ProgramacionDelDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ipDelCliente } from "@/lib/servidor/origen";
import { programacionDelDiaDelEnlace } from "@/lib/servidor/quirofano/programacion-publica";

/** El mismo dibujo de la pantalla, ya hecho, para pintarlo antes de que cargue su programa. */
async function dibujar(programacion: ProgramacionDelDia, token: string): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(
    programacion.estado === "publicada"
      ? createElement(DiaPublicado, { datos: programacion, token, vista: INICIO })
      : createElement(AvisoPublico, { clase: "dp-vacio", estado: programacion.estado }),
  );
}

/** Las mismas que el proxy le pone a la página, también al fallar: por aquí no pasa (su `matcher` deja fuera la API). */
export const CABECERAS = { ...CABECERAS_SIN_RASTRO, ...CABECERAS_SIN_MARCO };
export const responder = (cuerpo: object, status = 200) =>
  NextResponse.json(cuerpo, { status, headers: CABECERAS });
export const esRobot = (peticion: NextRequest) =>
  esRobotDeVistaPrevia(peticion.headers.get("user-agent"));

/** Lo que ve quien abre el enlace del día, solo mientras abre. A un robot, nada. */
export async function leerElDia(peticion: NextRequest, token: string, dibujado: boolean) {
  if (esRobot(peticion)) return responder({ programacion: { estado: "no_disponible" } });
  try {
    const programacion = await programacionDelDiaDelEnlace(token, ipDelCliente(peticion.headers));
    return responder({
      programacion,
      html: dibujado ? await dibujar(programacion, token) : undefined,
    });
  } catch {
    return responder({ error: true }, 503);
  }
}
