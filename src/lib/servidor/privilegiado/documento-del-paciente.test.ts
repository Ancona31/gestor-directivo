import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";

const rpc = vi.fn();
const download = vi.fn();
vi.mock("./cliente", () => ({
  clientePrivilegiado: () => ({
    schema: () => ({ rpc }),
    storage: { from: () => ({ download }) },
  }),
}));
const { direccionDelDocumento, direccionNueva, leerDocumento, logoDelDocumento } =
  await import("./documento-del-paciente");

const ID = "11111111-1111-4111-8111-111111111111";
const RUTA = `${ID}/logo-principal-${ID}.png`;

describe("la hoja del paciente, por su dirección (1440)", () => {
  beforeEach(() => {
    vi.stubEnv("ACCESO_PIMIENTA", Buffer.alloc(32, 7).toString("base64"));
    vi.stubEnv("ACCESO_PIMIENTA_ANTERIOR", "");
    rpc.mockReset().mockResolvedValue({ data: { estado: "no_disponible" }, error: null });
    download.mockReset().mockResolvedValue({ data: new Blob(["png"]) });
    return () => vi.unstubAllEnvs();
  });

  it("a la base va solo la huella; sin su clave no se arma", async () => {
    const { hash, version } = direccionNueva(ID);
    const token = direccionDelDocumento(ID, version)!;
    expect(token).toHaveLength(43);
    expect(direccionDelDocumento(ID, version + 1)).toBeNull();
    await leerDocumento(token, "10.0.0.1", "https://ejemplo.mx/");
    expect(rpc).toHaveBeenCalledWith("atencion_documento", { p_hash: hash, p_ip: "10.0.0.1" });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(token);
  });

  it("con otra forma no llega a la base", async () => {
    for (const t of ["", "corto", "x".repeat(44), `${"x".repeat(42)}/`])
      expect(await leerDocumento(t, null, "https://ejemplo.mx")).toEqual({
        estado: "no_disponible",
      });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("apagada, el paciente lee que no se puede; la jefatura la abre con su sesión y sin la clave", async () => {
    const token = "x".repeat(43);
    rpc.mockResolvedValue({ data: { estado: "apagada" }, error: null });
    expect(await leerDocumento(token, null, "https://ejemplo.mx")).toEqual({ estado: "apagada" });
    expect(await logoDelDocumento(token, null, "principal")).toBeNull();
    rpc.mockClear();
    const suya = vi.fn(async () => ({
      data: { estado: "abierta", identidad: { logo: RUTA } },
      error: null as { code: string } | null,
    }));
    const jefe = { cliente: { schema: () => ({ rpc: suya }) } } as unknown as SesionJefe;
    expect((await logoDelDocumento(token, null, "principal", jefe))?.byteLength).toBe(3);
    expect(suya).toHaveBeenCalledExactlyOnceWith("fn_hoja_del_paciente", {
      p_hash: expect.stringMatching(/^\\x[0-9a-f]{64}$/),
    });
    expect(rpc).not.toHaveBeenCalled();
    suya.mockResolvedValue({ data: null as never, error: { code: "42501" } });
    await expect(leerDocumento(token, null, "https://ejemplo.mx", jefe)).rejects.toThrow();
  });

  it("los logos, solo mientras abre y solo la ruta de un logo", async () => {
    const token = "x".repeat(43);
    expect(await logoDelDocumento(token, null, "principal")).toBeNull();
    const con = (logo: string) =>
      rpc.mockResolvedValue({ data: { estado: "abierta", identidad: { logo } }, error: null });
    con(`${ID}/otra-cosa.png`);
    expect(await logoDelDocumento(token, null, "principal")).toBeNull();
    expect(download).not.toHaveBeenCalled();
    con(RUTA);
    expect(await logoDelDocumento(token, null, "secundario")).toBeNull();
    expect((await logoDelDocumento(token, null, "principal"))?.byteLength).toBe(3);
    expect(download).toHaveBeenCalledExactlyOnceWith(RUTA);
  });
});
