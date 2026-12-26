import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const clienteServidor = vi.fn();
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: () => clienteServidor() }));

import { GET } from "./route";

const TOKEN = "a".repeat(64);
const abrir = async () => {
  const contexto = { params: Promise.resolve({ token: TOKEN }) };
  const r = await GET({} as NextRequest, contexto);
  return [r.status, r.headers.get("Location")];
};

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  clienteServidor.mockResolvedValue({
    schema: () => ({ rpc }),
    auth: { getClaims: async () => ({ data: null, error: null }) },
  });
});

describe("/q/<token> cuando la lectura falla", () => {
  it("la base no contesta, o ni siquiera hay cliente: a reintentar, no a identificarse", async () => {
    const reintentar = [303, `/q/entrar?r=sin_comprobar#t=${TOKEN}`];
    rpc.mockResolvedValue({ data: null, error: { code: "", message: "fetch failed" } });
    expect(await abrir()).toEqual(reintentar);
    rpc.mockRejectedValue(new Error("fetch failed"));
    expect(await abrir()).toEqual(reintentar);
    clienteServidor.mockRejectedValue(new Error("sin cookies"));
    expect(await abrir()).toEqual(reintentar);
  });

  it("sin sesión, a identificarse; con ella, al cierre", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "x" } });
    expect(await abrir()).toEqual([303, `/q/entrar?r=identificarse#t=${TOKEN}`]);
    rpc.mockResolvedValue({ data: "id-de-la-cirugia", error: null });
    expect(await abrir()).toEqual([303, "/quirofano/cierre/id-de-la-cirugia?via=qr"]);
  });
});
