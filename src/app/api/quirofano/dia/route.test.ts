import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProgramacionDelDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";

const programacion = vi.fn<() => Promise<ProgramacionDelDia>>();
const huella = vi.fn<() => Promise<string | null>>();
vi.mock("@/lib/servidor/quirofano/programacion-publica", () => ({
  programacionDelDiaDelEnlace: () => programacion(),
  huellaDelDiaDelEnlace: () => huella(),
}));

import { GET } from "./[token]/route";
import { POST } from "./route";

const TOKEN = "a".repeat(43);
const URL_BASE = "http://localhost:3100/api/quirofano/dia";
const abrir = (agente = "Mozilla/5.0") =>
  GET(new NextRequest(`${URL_BASE}/${TOKEN}`, { headers: { "user-agent": agente } }), {
    params: Promise.resolve({ token: TOKEN }),
  });
const preguntar = (cuerpo: string, agente = "Mozilla/5.0") =>
  POST(
    new NextRequest(URL_BASE, { method: "POST", body: cuerpo, headers: { "user-agent": agente } }),
  );
const conCabeceras = (r: Response, status: number) => {
  expect(r.status).toBe(status);
  expect(r.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
  expect(r.headers.get("x-frame-options")).toBe("DENY");
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(r.headers.get("referrer-policy")).toBe("no-referrer");
};

beforeEach(() => {
  programacion.mockReset().mockResolvedValue({ estado: "no_disponible" });
  huella.mockReset().mockResolvedValue("h1");
});

describe("lo que pide la página del día lleva las mismas cabeceras que ella", () => {
  const robot = "WhatsApp/2.24.6.77 A";

  it("la primera lectura: bien, a un robot y al fallar", async () => {
    conCabeceras(await abrir(), 200);
    conCabeceras(await abrir(robot), 200);
    programacion.mockRejectedValue(new Error("sin respuesta"));
    conCabeceras(await abrir(), 503);
  });

  it("las siguientes: bien, a un robot, con un cuerpo roto y al fallar", async () => {
    const huellaDe = JSON.stringify({ token: TOKEN, que: "huella" });
    const programacionDe = JSON.stringify({ token: TOKEN, que: "programacion" });
    conCabeceras(await preguntar(huellaDe), 200);
    conCabeceras(await preguntar(programacionDe), 200);
    conCabeceras(await preguntar(huellaDe, robot), 200);
    conCabeceras(await preguntar("{"), 200);
    huella.mockRejectedValue(new Error("sin respuesta"));
    programacion.mockRejectedValue(new Error("sin respuesta"));
    conCabeceras(await preguntar(huellaDe), 503);
    conCabeceras(await preguntar(programacionDe), 503);
  });
});
