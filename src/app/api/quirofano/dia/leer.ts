import { createElement } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { AvisoDelDia } from "@/app/(publico)/dia/[token]/AvisoDelDia";
import { DiaPublicado } from "@/app/(publico)/dia/[token]/DiaPublicado";
import { CABECERAS_DIA_PUBLICO, CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import {
  esRobotDeVistaPrevia,
  type ProgramacionDelDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ipDelCliente } from "@/lib/servidor/origen";
import { programacionDelDiaDelEnlace } from "@/lib/servidor/quirofano/programacion-publica";

/** El mismo dibujo de la pantalla, ya hecho, para pintarlo antes de que cargue su programa. */
async function dibujar(programacion: ProgramacionDelDia): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(
    programacion.estado === "publicada"
      ? createElement(DiaPublicado, { datos: programacion, elegido: null })
      : createElement(AvisoDelDia, { estado: programacion.estado }),
  );
}

/** Mismas cabeceras que la página, también al fallar. */
export const responder = (cuerpo: object, status = 200) =>
  NextResponse.json(cuerpo, {
    status,
    headers: { ...CABECERAS_SIN_RASTRO, ...CABECERAS_DIA_PUBLICO },
  });
export const esRobot = (peticion: NextRequest) =>
  esRobotDeVistaPrevia(peticion.headers.get("user-agent"));

/** Lo que ve quien abre el enlace del día, solo mientras abre. A un robot, nada. */
export async function leerElDia(peticion: NextRequest, token: string, dibujado: boolean) {
  if (esRobot(peticion)) return responder({ programacion: { estado: "no_disponible" } });
  try {
    const programacion = await programacionDelDiaDelEnlace(token, ipDelCliente(peticion.headers));
    return responder({ programacion, html: dibujado ? await dibujar(programacion) : undefined });
  } catch {
    return responder({ error: true }, 503);
  }
}
