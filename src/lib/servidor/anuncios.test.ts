import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";

const almacen = {
  upload: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
};
const usadas = vi.fn();
vi.mock("./privilegiado/cliente", () => ({
  clientePrivilegiado: () => ({
    storage: { from: () => almacen },
    from: () => ({
      select: () => ({
        eq: (c: string, v: string) => ({ not: () => ({ or: () => usadas(c, v) }) }),
      }),
    }),
  }),
}));
const { comoAnuncio, leerImagen, RUTA_ANUNCIO } = await import("./anuncios");
const { subirImagen, TOPE_IMAGENES } = await import("./privilegiado/imagen-de-anuncio");

const SERVICIO = "11111111-1111-4111-8111-111111111111";
const png = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 4, background: "#0000" } })
    .png()
    .toBuffer();

const foto = (imagen: string, dias: number) => ({
  name: `anuncio-${imagen}.jpg`,
  created_at: new Date(Date.now() - dias * 86_400_000).toISOString(),
});

function sesion() {
  const download = vi.fn(async (ruta: string) => ({ data: new Blob([ruta]) }));
  const s = {
    cliente: {
      storage: { from: () => ({ download }) },
      // Como si acabara de vencer: la sesión del jefe ya no lee ninguno, y eso no puede borrar las vigentes.
      from: () => {
        throw new Error("las que se usan no se leen con la sesión");
      },
    },
    jefe: { servicioId: SERVICIO },
  } as unknown as SesionJefe;
  return { s, download };
}

beforeEach(() => {
  usadas.mockReset().mockResolvedValue({ data: [], error: null });
  almacen.upload.mockReset().mockResolvedValue({ error: null });
  almacen.list.mockReset().mockResolvedValue({ data: [], error: null });
  almacen.remove.mockReset().mockResolvedValue({ error: null });
});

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
    const { s } = sesion();
    expect(await subirImagen(s, Buffer.from("hola"))).toEqual({ error: "ilegible" });
    expect(almacen.upload).not.toHaveBeenCalled();
  });

  it("siempre en la carpeta del servicio del jefe", async () => {
    const { s, download } = sesion();
    const r = await subirImagen(s, await png());
    if (!("imagen" in r)) throw new Error(r.error);
    expect(almacen.upload.mock.calls[0][0]).toBe(`${SERVICIO}/anuncio-${r.imagen}.jpg`);
    expect(almacen.upload.mock.calls[0][0]).toMatch(RUTA_ANUNCIO);
    expect(await leerImagen(s, `../${r.imagen}`)).toBeNull();
    expect(download).not.toHaveBeenCalled();
    expect(await leerImagen(s, r.imagen)).not.toBeNull();
  });

  it("al subir borra las que nadie usa, con un día de margen", async () => {
    const { s } = sesion();
    usadas.mockResolvedValue({ data: [{ imagen: "usada" }], error: null });
    almacen.list.mockResolvedValue({
      data: [foto("usada", 9), foto("vieja", 2), foto("de-hoy", 0)],
      error: null,
    });
    expect(await subirImagen(s, await png())).toHaveProperty("imagen");
    expect(almacen.list.mock.calls[0][0]).toBe(SERVICIO);
    expect(usadas).toHaveBeenCalledWith("servicio_id", SERVICIO);
    expect(almacen.remove.mock.calls).toEqual([[[`${SERVICIO}/anuncio-vieja.jpg`]]]);
  });

  it("con demasiadas, o sin saber cuáles se usan, no sube ni borra", async () => {
    const { s } = sesion();
    almacen.list.mockResolvedValue({
      data: Array.from({ length: TOPE_IMAGENES }, (_, i) => foto(String(i), 0)),
      error: null,
    });
    expect(await subirImagen(s, await png())).toEqual({ error: "muchas" });
    almacen.list.mockResolvedValue({ data: null, error: {} });
    expect(await subirImagen(s, await png())).toEqual({ error: "sin_subir" });
    almacen.list.mockResolvedValue({ data: [foto("vieja", 2)], error: null });
    usadas.mockResolvedValue({ data: null, error: {} });
    expect(await subirImagen(s, await png())).toEqual({ error: "sin_subir" });
    expect(almacen.upload).not.toHaveBeenCalled();
    expect(almacen.remove).not.toHaveBeenCalled();
  });
});
