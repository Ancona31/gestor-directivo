import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bd = vi.hoisted(() => ({ fila: {} as object, contenido: new Uint8Array(), rpc: vi.fn() }));
vi.mock("./cliente", () => ({
  clientePrivilegiado: () => ({
    schema: () => ({ rpc: bd.rpc }),
    from: () => ({
      // La clave del servidor solo lee estas columnas de `archivos` (0102; guarda 16 de 999).
      select: (columnas: string) => {
        for (const c of columnas.split(", ")) expect(["id", "bucket", "ruta"]).toContain(c);
        return { eq: () => ({ maybeSingle: async () => ({ data: bd.fila }) }) };
      },
    }),
    storage: { from: () => ({ download: bajar }) },
  }),
}));
const bajar = vi.fn(async () => ({ data: new Blob([bd.contenido as BlobPart]) }));

const { confirmarArchivoSubido } = await import("./archivos");
const { hacerMiniaturasFaltantes } = await import("./miniaturas");

const FOTO = { id: "foto", bucket: "evidencia", ruta: "servicio/estudio/2026/12/foto.jpg" };
const llamadas = () => bd.rpc.mock.calls.map(([fn]) => fn);

beforeEach(async () => {
  bajar.mockClear();
  bd.fila = FOTO;
  bd.rpc.mockReset().mockResolvedValue({ data: { id: "foto" }, error: null });
  bd.contenido = await sharp({
    create: { width: 800, height: 600, channels: 3, background: "#446688" },
  })
    .jpeg()
    .toBuffer();
});

describe("al confirmar una subida", () => {
  it("una foto adjunta queda con su miniatura antes de confirmarse", async () => {
    await confirmarArchivoSubido("foto");
    expect(llamadas()).toEqual([
      "fn_guardar_miniatura",
      "fn_confirmar_archivo",
      "objetos_sin_confirmar",
    ]);
    const { p_contenido } = bd.rpc.mock.calls[0][1];
    const mini = await sharp(Buffer.from(p_contenido.slice(2), "hex")).metadata();
    expect([mini.format, mini.width]).toEqual(["webp", 320]);
  });

  it("dañada, o si la base no la guarda, el archivo se confirma igual", async () => {
    bd.contenido = new Uint8Array([1, 2, 3]);
    bd.rpc.mockResolvedValueOnce({ data: null, error: { message: "sin espacio" } });
    const callar = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(confirmarArchivoSubido("foto")).resolves.toEqual({ id: "foto" });
    expect(bd.rpc.mock.calls[0][1].p_contenido).toBeNull();
    expect(callar).toHaveBeenCalledOnce();
    callar.mockRestore();
  });

  it("ni un PDF ni la foto de una cartilla llevan miniatura", async () => {
    for (const ruta of ["s/documento/2026/12/a.pdf", "s/cartilla/2026/12/a.jpg"]) {
      bd.fila = { ...FOTO, ruta };
      await confirmarArchivoSubido("foto");
    }
    expect(llamadas()).not.toContain("fn_guardar_miniatura");
    expect(llamadas().filter((f) => f === "fn_confirmar_archivo")).toHaveLength(2);
  });
});

describe("las de fotos de antes", () => {
  /** La sesión solo ve lo que hay en `visibles` (RLS). */
  const sesion = (visibles: object[]) => {
    const pedidos = vi.fn();
    const consulta = {
      select: () => consulta,
      in: (_: string, ids: string[]) => (pedidos(ids), consulta),
      not: () => consulta,
      is: async () => ({ data: visibles }),
    };
    return { pedidos, c: { from: () => consulta } as never };
  };

  it("primero decide la sesión: lo que no puede ver ni se baja", async () => {
    const { pedidos, c } = sesion([FOTO]);
    await hacerMiniaturasFaltantes(c, ["foto", "ajena"]);
    expect(pedidos.mock.calls).toEqual([[["foto", "ajena"]]]);
    expect(bajar).toHaveBeenCalledTimes(1);
    expect(bd.rpc.mock.calls.map(([, a]) => a.p_archivo)).toEqual(["foto"]);
  });

  it("sin nada visible no se usa la clave; dos a la vez no la hacen doble", async () => {
    await hacerMiniaturasFaltantes(sesion([]).c, ["ajena"]);
    expect(bajar).not.toHaveBeenCalled();
    await Promise.all([
      hacerMiniaturasFaltantes(sesion([FOTO]).c, ["foto"]),
      hacerMiniaturasFaltantes(sesion([FOTO]).c, ["foto"]),
    ]);
    expect(bajar).toHaveBeenCalledTimes(1);
  });
});
