import type { ClienteSupabase } from "@/lib/datos/cookies";
import { identidadDeLaColegiadaEnLaBase } from "@/lib/datos/quirofano/colegiada-enlace";
import { normalizarIdentidad, type Identidad } from "@/lib/dominio/identidad";
import { clientePrivilegiado } from "./cliente";

/**
 * Los logos de la unidad para el acta de la colegiada (E4G, 1002; decisión del jefe del 17-dic: «el
 * logo es global de la unidad y solo lo pone el jefe; el moderador lo hereda»). El almacén
 * «identidad» solo deja leer a la sesión de su propio servicio (0390, sin tocar), y el moderador sin
 * jefatura (o el jefe de otro servicio) no lo es. Sin ids libres:
 *   1. la SESIÓN pregunta (app.identidad_de_la_colegiada: quien ve la colegiada; la unidad y el
 *      anfitrión salen de la sesión y la base revisa la forma de cada ruta con el anfitrión);
 *   2. solo entonces la clave descarga ESAS rutas (las que devolvió la base, nunca una del cliente).
 * Un logo que no se pudo leer sale vacío: nunca detiene la impresión. Solo lectura.
 */

const BUCKET = "identidad";
const RUTA = /^[0-9a-f-]{36}\/logo-(principal|secundario)-[0-9a-f-]{36}\.png$/;

export interface IdentidadColegiada {
  identidad: Identidad;
  logo: string | null;
  logoSecundario: string | null;
}

export async function identidadParaActa(
  cliente: ClienteSupabase,
): Promise<IdentidadColegiada | null> {
  const { data, error } = await identidadDeLaColegiadaEnLaBase(cliente);
  if (error || !data) return null;
  const identidad = normalizarIdentidad(data);
  const uno = async (l: { ruta: string } | null): Promise<string | null> => {
    if (!l || !RUTA.test(l.ruta)) return null;
    try {
      const { data: archivo, error: e } = await clientePrivilegiado()
        .storage.from(BUCKET)
        .download(l.ruta);
      if (e || !archivo) return null;
      const png = Buffer.from(await archivo.arrayBuffer());
      return `data:image/png;base64,${png.toString("base64")}`;
    } catch {
      return null;
    }
  };
  const [logo, logoSecundario] = await Promise.all([
    uno(identidad.logo),
    uno(identidad.logoSecundario),
  ]);
  return { identidad, logo, logoSecundario };
}
