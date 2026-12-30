import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";

const rpcPrivilegiado = vi.fn();
const bajar = vi.fn(async (ruta: string) => ({ data: new Blob([ruta]) }));
vi.mock("./cliente", () => ({
  clientePrivilegiado: () => ({
    schema: () => ({ rpc: rpcPrivilegiado }),
    storage: { from: () => ({ download: bajar }) },
  }),
}));
const {
  direccionParaElPaciente,
  enlaceDeLaTele,
  enlaceDelPaciente,
  imagenDeLaTele,
  leerLaTele,
  tokenDeLaTele,
} = await import("./enlace-de-la-tele");
const { tokenDelDia } = await import("./enlace-del-dia");
const { versionDePimienta } = await import("./pimienta");

const ID = "11111111-1111-4111-8111-111111111111";
const BYTES = Buffer.alloc(32, 7);
const ORIGEN = "https://ejemplo.mx/";

function sesion(data: object) {
  const rpc = vi.fn(async (nombre: string, args: Record<string, unknown>) => {
    void [nombre, args];
    return { data, error: null };
  });
  return { s: { cliente: { schema: () => ({ rpc }) } } as unknown as SesionJefe, rpc };
}

describe("la dirección de la tele (1432)", () => {
  beforeEach(() => {
    rpcPrivilegiado.mockReset();
    vi.stubEnv("ACCESO_PIMIENTA", BYTES.toString("base64"));
    vi.stubEnv("ACCESO_PIMIENTA_ANTERIOR", "");
    return () => vi.unstubAllEnvs();
  });

  it("el token tiene forma fija y no abre otra cosa", () => {
    expect(tokenDeLaTele(ID, BYTES)).toMatch(TOKEN_ENLACE);
    expect(tokenDeLaTele(ID, BYTES)).not.toBe(tokenDelDia(ID, BYTES));
  });

  it("la imagen: solo una que esa tele enseña, y de la ruta que dio la base", async () => {
    const token = tokenDeLaTele(ID, BYTES);
    const ruta = `${ID}/anuncio-${ID}.jpg`;
    const con = (r: string) => ({ data: { anuncios: [{ imagen: ID, ruta: r }] }, error: null });
    rpcPrivilegiado.mockResolvedValue(con(ruta));
    expect(new TextDecoder().decode((await imagenDeLaTele(token, null, ID))!)).toBe(ruta);
    expect(await imagenDeLaTele(token, null, "otra")).toBeNull();
    rpcPrivilegiado.mockResolvedValue(con("otra/cosa.jpg"));
    expect(await imagenDeLaTele(token, null, ID)).toBeNull();
    rpcPrivilegiado.mockResolvedValue({ data: { estado: "no_disponible" }, error: null });
    expect(await imagenDeLaTele(token, null, ID)).toBeNull();
    rpcPrivilegiado.mockClear();
    expect(await imagenDeLaTele("x", null, ID)).toBeNull();
    expect(rpcPrivilegiado).not.toHaveBeenCalled();
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("arma la vigente y a la base solo le manda la huella de la nueva", async () => {
    const version_clave = versionDePimienta(BYTES);
    const { s, rpc } = sesion({ enlace: { id: ID, version_clave } });
    expect((await enlaceDeLaTele(s, "cambiar", ID, ORIGEN)).resultado).toEqual({
      ok: true,
      valor: { id: ID, url: `https://ejemplo.mx/tele/${tokenDeLaTele(ID, BYTES)}` },
    });
    const args = rpc.mock.calls[0][1];
    expect(args).toMatchObject({ p_accion: "cambiar", p_visto: ID, p_version: version_clave });
    expect(JSON.stringify(args)).not.toContain(tokenDeLaTele(String(args.p_id), BYTES));
  });

  it("la del paciente es otra dirección, sin el sello del día", async () => {
    const enlace = { id: ID, version_clave: versionDePimienta(BYTES) };
    const { s, rpc } = sesion({ enlace, hospital: "H", servicio: "S" });
    const { resultado } = await enlaceDelPaciente(s, "leer", null, ORIGEN);
    if (!resultado.ok) throw new Error(resultado.error);
    expect(resultado.valor).toMatchObject({ id: ID, hospital: "H", servicio: "S" });
    expect(resultado.valor.url).toMatch(/^https:\/\/ejemplo\.mx\/atencion\/[\w-]{43}$/);
    expect(resultado.valor.url).not.toContain(tokenDeLaTele(ID, BYTES));
    expect(rpc.mock.calls[0][0]).toBe("fn_enlace_del_paciente");
  });

  it("la del papel es la misma que copia el jefe; sin dirección o sin su clave, null", async () => {
    const enlace = { id: ID, version_clave: versionDePimienta(BYTES) };
    const { resultado } = await enlaceDelPaciente(sesion({ enlace }).s, "leer", null, ORIGEN);
    const { s, rpc } = sesion(enlace);
    expect(await direccionParaElPaciente(s.cliente, ORIGEN)).toBe(
      resultado.ok && resultado.valor.url,
    );
    expect(rpc.mock.calls[0][0]).toBe("fn_direccion_para_el_paciente");
    const otra = sesion({ id: ID, version_clave: 1 }).s.cliente;
    expect(await direccionParaElPaciente(otra, ORIGEN)).toBeNull();
    const nada = sesion(null as unknown as object).s.cliente;
    expect(await direccionParaElPaciente(nada, ORIGEN)).toBeNull();
    vi.stubEnv("ACCESO_PIMIENTA", "");
    expect(await direccionParaElPaciente(s.cliente, ORIGEN)).toBeNull();
  });

  it("mirarla no crea nada; con una clave que ya no está, no hay qué copiar", async () => {
    const { s, rpc } = sesion({ enlace: { id: ID, version_clave: 1 } });
    expect((await enlaceDeLaTele(s, "leer", null, ORIGEN)).resultado).toEqual({
      ok: true,
      valor: { id: ID, url: null },
    });
    expect(rpc.mock.calls[0][1]).toEqual({ p_accion: "leer", p_visto: undefined });
  });

  it("si otro la cambió antes, no la toca y recarga", async () => {
    const { s } = sesion({ enlace: { id: ID, version_clave: 1 }, choque: true });
    expect(await enlaceDeLaTele(s, "cambiar", ID, ORIGEN)).toMatchObject({
      resultado: { ok: false },
      refrescar: true,
    });
  });

  it("sin su clave el servidor no arma direcciones", async () => {
    vi.stubEnv("ACCESO_PIMIENTA", "");
    const { s, rpc } = sesion({ enlace: null });
    expect((await enlaceDeLaTele(s, "abrir", null, ORIGEN)).resultado.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("un token con otra forma no llega a la base; uno bueno va con su huella", async () => {
    expect(await leerLaTele("corto", null, ORIGEN)).toEqual({ estado: "no_disponible" });
    expect(rpcPrivilegiado).not.toHaveBeenCalled();
    rpcPrivilegiado.mockResolvedValue({ data: { estado: "no_disponible" }, error: null });
    const token = tokenDeLaTele(ID, BYTES);
    expect(await leerLaTele(token, "10.0.0.1", ORIGEN)).toEqual({ estado: "no_disponible" });
    expect(JSON.stringify(rpcPrivilegiado.mock.calls)).not.toContain(token);
    rpcPrivilegiado.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(leerLaTele(token, null, ORIGEN)).rejects.toThrow();
  });
});
