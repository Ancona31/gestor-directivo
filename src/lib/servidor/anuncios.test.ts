import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";
import { comoAnuncio, leerImagen, RUTA_ANUNCIO, subirImagen } from "./anuncios";

const SERVICIO = "11111111-1111-4111-8111-111111111111";
const png = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 4, background: "#0000" } })
    .png()
    .toBuffer();

function sesion() {
  const upload = vi.fn(async (ruta: string, foto: Buffer) => (void [ruta, foto], { error: null }));
  const download = vi.fn(async (ruta: string) => ({ data: new Blob([ruta]) }));
  const s = {
    cliente: { storage: { from: () => ({ upload, download }) } },
    jefe: { servicioId: SERVICIO },
  } as unknown as SesionJefe;
  return { s, upload, download };
}

describe("la imagen de un anuncio", () => {
  it("queda en JPG, cabe en la tele y lo transparente es blanco", async () => {
    const jpg = await comoAnuncio(await png());
    expect(await sharp(jpg!).metadata()).toMatchObject({
      format: "jpeg",
      width: 1600,
      height: 800,
    });
    expect([...(await sharp(jpg!).raw().toBuffer()).subarray(0, 3)]).toEqual([255, 255, 255]);
  });

  it("lo que no es una foto no pasa", async () => {
    expect(await comoAnuncio(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(await comoAnuncio(new Uint8Array())).toBeNull();
    const { s, upload } = sesion();
    expect(await subirImagen(s, Buffer.from("hola"))).toEqual({ error: "ilegible" });
    expect(upload).not.toHaveBeenCalled();
  });

  it("siempre en la carpeta del servicio del jefe", async () => {
    const { s, upload, download } = sesion();
    const r = await subirImagen(s, await png());
    if (!("imagen" in r)) throw new Error(r.error);
    expect(upload.mock.calls[0][0]).toBe(`${SERVICIO}/anuncio-${r.imagen}.jpg`);
    expect(upload.mock.calls[0][0]).toMatch(RUTA_ANUNCIO);
    expect(await leerImagen(s, `../${r.imagen}`)).toBeNull();
    expect(download).not.toHaveBeenCalled();
    expect(await leerImagen(s, r.imagen)).not.toBeNull();
  });
});
