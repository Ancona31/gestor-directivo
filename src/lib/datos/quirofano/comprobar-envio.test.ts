import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { comprobarEnvio, NO_SE_PUDO } from "./solicitud-externa-operaciones";

const YO = "00000000-0000-0000-0000-000000000001";
const OTRA = "00000000-0000-0000-0000-000000000002";
const CLAVE = "00000000-0000-0000-0000-000000000003";
const fila = vi.fn();
const rpc = vi.fn();
const eq = vi.fn(() => ({ maybeSingle: fila }));
const cliente = {
  from: () => ({ select: () => ({ eq }) }),
  schema: () => ({ rpc }),
} as unknown as ClienteSupabase;

beforeEach(() => {
  fila.mockReset();
  rpc.mockReset();
  eq.mockClear();
});

describe("comprobarEnvio: ¿quedó la solicitud cuya respuesta se perdió?", () => {
  it("una clave que no es un identificador no va a la base", async () => {
    expect(await comprobarEnvio(cliente, "x", YO)).toEqual({ ok: false, error: NO_SE_PUDO });
    expect(eq).not.toHaveBeenCalled();
  });

  it("si quedó y es mía, dice de quién es", async () => {
    fila.mockResolvedValue({ data: { id: "s1", declarado_por: YO }, error: null });
    rpc.mockResolvedValue({ data: [{ solicitud_id: "s1", paciente: "Ficticio" }], error: null });
    expect(await comprobarEnvio(cliente, CLAVE, YO)).toEqual({
      ok: true,
      valor: { estado: "quedo", paciente: "Ficticio" },
    });
    expect(eq).toHaveBeenCalledWith("clave_idempotencia", CLAVE);
  });

  it("si la mandó otra persona, no da ningún dato", async () => {
    fila.mockResolvedValue({ data: { id: "s1", declarado_por: OTRA }, error: null });
    expect(await comprobarEnvio(cliente, CLAVE, YO)).toEqual({
      ok: true,
      valor: { estado: "ajeno" },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("«no quedó» solo cuando la base contestó; un error nunca se lee como «no quedó»", async () => {
    fila.mockResolvedValueOnce({ data: null, error: null });
    expect(await comprobarEnvio(cliente, CLAVE, YO)).toEqual({
      ok: true,
      valor: { estado: "no_quedo" },
    });
    fila.mockResolvedValueOnce({ data: null, error: { message: "fetch failed" } });
    expect(await comprobarEnvio(cliente, CLAVE, YO)).toMatchObject({ ok: false });
  });
});
