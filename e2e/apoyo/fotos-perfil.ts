import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { clienteDePruebas, psql } from "./supabase";

/**
 * Foto de perfil vigente (0809) para una persona del servicio, como la deja el flujo real (objeto
 * en el bucket privado «perfiles» y su fila confirmada). La imagen es un retrato DIBUJADO (fondo,
 * cabeza y ropa de colores, como los de la maqueta): nunca la foto de una persona real.
 */
export async function sembrarFoto(servicioId: string, personaId: string, semilla = personaId) {
  if (!/^[0-9a-f-]{36}$/.test(servicioId) || !/^[0-9a-f-]{36}$/.test(personaId))
    throw new Error("id inválido");
  const unidad = psql(`select unidad_id from public.servicios where id = '${servicioId}'`);
  const ruta = `${unidad}/${servicioId}/${personaId}/${randomUUID()}.webp`;
  const h = createHash("sha256").update(semilla).digest();
  const fondo = [
    ["#8fbcff", "#3a6fd8"],
    ["#9fe6c8", "#2a9a6b"],
    ["#ffcf98", "#e0782e"],
    ["#cdb0ff", "#7448d4"],
    ["#ffb3c0", "#d4486a"],
    ["#a6e1f5", "#2b8bb8"],
  ][h[0] % 6];
  const piel = ["#f3cfb0", "#e0ad86", "#c48a62", "#9a6646", "#ecc09c"][h[1] % 5];
  const pelo = ["#2b1d16", "#4a3022", "#161616", "#6b4a2f", "#8d8d92"][h[2] % 5];
  const ropa = ["#ffffff", "#2f6db5", "#3f8f6c"][h[3] % 3];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100">
    <defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fondo[0]}"/><stop offset="1" stop-color="${fondo[1]}"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#f)"/>
    <path d="M12 106c2-21 17-31 38-31s36 10 38 31z" fill="${ropa}"/>
    <path d="M44 62h12v12c0 4-12 4-12 0z" fill="${piel}"/>
    <ellipse cx="50" cy="47" rx="16.5" ry="19.5" fill="${piel}"/>
    <path d="M33 44c0-13 8-21 17-21s17 8 17 21c-2-5-5-8-8-9-3 2-7 3-12 3s-8-1-10-3c-2 2-3 5-4 9z" fill="${pelo}"/>
  </svg>`;
  const imagen = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  const { error } = await clienteDePruebas()
    .storage.from("perfiles")
    .upload(ruta, imagen, { contentType: "image/webp", upsert: true });
  if (error) throw new Error(`foto: ${error.message}`);
  psql(`insert into public.fotos_perfil (unidad_id, servicio_id, personal_id, ruta, bytes,
                                         creado_por_sesion, confirmada_en)
        values ('${unidad}', '${servicioId}', '${personaId}', '${ruta}', ${imagen.length},
                gen_random_uuid(), now())`);
}
