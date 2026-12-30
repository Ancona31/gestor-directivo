import { randomUUID } from "node:crypto";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";
import { BYTES_DE_LA_IMAGEN } from "@/lib/dominio/atencion";
import { ALMACEN, comoAnuncio, rutaDe } from "../anuncios";
import { clientePrivilegiado } from "./cliente";

/**
 * Sube la imagen de un anuncio de la tele (1447) con la clave de servicio: en su almacén la app no tiene permiso de subir, así
 * nada entra sin rehacerse. Sin ids libres: recibe la sesión del jefe ya comprobada, la carpeta es la de su servicio y el
 * nombre se inventa aquí.
 *
 * De paso borra las que ya nadie usa en esa carpeta: las de anuncios borrados, las cambiadas y las que se subieron sin guardar.
 * Con un día de margen, para quien la acaba de subir o regresa el anuncio que borró.
 */
export type ImagenSubida =
  { imagen: string } | { error: "pesada" | "ilegible" | "muchas" | "sin_subir" };

const DIA = 86_400_000;
/** Cuántas puede haber en la carpeta de un servicio. */
export const TOPE_IMAGENES = 60;

export async function subirImagen(s: SesionJefe, bytes: Uint8Array): Promise<ImagenSubida> {
  if (bytes.byteLength > BYTES_DE_LA_IMAGEN) return { error: "pesada" };
  const jpg = await comoAnuncio(bytes);
  if (!jpg) return { error: "ilegible" };
  const clave = clientePrivilegiado();
  const almacen = clave.storage.from(ALMACEN);
  const ayer = new Date(Date.now() - DIA).toISOString();
  const [hay, usadas] = await Promise.all([
    almacen.list(s.jefe.servicioId, { limit: 1000 }),
    // Con la clave y solo las de su servicio: si la sesión del jefe vence a la mitad, leería cero y se borrarían las vigentes.
    clave
      .from("atencion_anuncios")
      .select("imagen")
      .eq("servicio_id", s.jefe.servicioId)
      .not("imagen", "is", null)
      .or(`retirado.eq.false,actualizado_en.gt.${ayer}`),
  ]);
  if (hay.error || usadas.error) return { error: "sin_subir" };
  const enUso = new Set(usadas.data.map((a) => rutaDe(s, a.imagen!)));
  const sobran = hay.data
    .filter((o) => o.created_at && Date.parse(o.created_at) < Date.parse(ayer))
    .map((o) => `${s.jefe.servicioId}/${o.name}`)
    .filter((ruta) => !enUso.has(ruta));
  // Si no se pudieron borrar, siguen contando: la próxima vez se vuelve a intentar.
  const borradas = sobran.length > 0 && !(await almacen.remove(sobran)).error ? sobran.length : 0;
  if (hay.data.length - borradas >= TOPE_IMAGENES) return { error: "muchas" };
  const imagen = randomUUID();
  const { error } = await almacen.upload(rutaDe(s, imagen), jpg, {
    contentType: "image/jpeg",
    upsert: false,
  });
  return error ? { error: "sin_subir" } : { imagen };
}
