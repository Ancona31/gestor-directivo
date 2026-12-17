import { describe, expect, it, vi } from "vitest";
import { compartirEnlace } from "./compartir-enlace";

const datos = { titulo: "Programación quirúrgica", url: "https://ejemplo.test/programacion/x" };

describe("compartirEnlace", () => {
  it("abre la hoja de compartir con título y dirección", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const copiar = vi.fn();
    expect(await compartirEnlace(datos, { share }, copiar)).toBe("compartido");
    expect(share).toHaveBeenCalledWith({ title: datos.titulo, url: datos.url });
    expect(copiar).not.toHaveBeenCalled();
  });

  it("si la persona la cierra, no copia nada", async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" }));
    const copiar = vi.fn();
    expect(await compartirEnlace(datos, { share }, copiar)).toBe("cancelado");
    expect(copiar).not.toHaveBeenCalled();
  });

  it("sin hoja de compartir (computadora) copia el enlace", async () => {
    const copiar = vi.fn().mockResolvedValue(true);
    expect(await compartirEnlace(datos, {}, copiar)).toBe("copiado");
    expect(copiar).toHaveBeenCalledWith(datos.url);
    expect(await compartirEnlace(datos, null, copiar)).toBe("copiado");
  });

  it("si el navegador no puede compartirlo o falla por otra cosa, copia", async () => {
    const copiar = vi.fn().mockResolvedValue(true);
    const share = vi.fn();
    expect(await compartirEnlace(datos, { share, canShare: () => false }, copiar)).toBe("copiado");
    expect(share).not.toHaveBeenCalled();
    const falla = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("x"), { name: "NotAllowedError" }));
    expect(await compartirEnlace(datos, { share: falla }, copiar)).toBe("copiado");
  });

  it("si tampoco se puede copiar, lo dice", async () => {
    expect(await compartirEnlace(datos, null, vi.fn().mockResolvedValue(false))).toBe("fallo");
  });
});
