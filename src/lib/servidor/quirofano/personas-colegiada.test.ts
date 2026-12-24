import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_SE_PUDO_COMPROBAR } from "@/lib/acceso/sin-comprobar";

/** «Agregar persona» de la colegiada: modera, no modera y no se pudo comprobar. */
const mock = vi.hoisted(() => ({ cliente: {} as unknown }));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => mock.cliente }));
vi.mock("@/lib/servidor/privilegiado/version-codigos", () => ({ ponerVersion: vi.fn() }));

import { ponerVersion } from "@/lib/servidor/privilegiado/version-codigos";
import { agregarPersonasAccion } from "./personas-colegiada";

const ID = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

function sesion(modera: boolean | "falla") {
  const rpc = vi.fn(async (nombre: string, datos?: { p_personas: { referencia: string }[] }) => {
    if (nombre === "es_moderador")
      return modera === "falla"
        ? { data: null, error: { message: "sin respuesta", code: "" } }
        : { data: modera, error: null };
    const data = datos!.p_personas.map((p) => ({
      referencia: p.referencia,
      personal_id: ID,
      vence_en: "2026-12-31T00:00:00Z",
      ya_existia: false,
    }));
    return { data, error: null };
  });
  const claims = { sub: ID, session_id: ID, is_anonymous: false };
  mock.cliente = {
    auth: { getClaims: async () => ({ data: { claims }, error: null }) },
    schema: () => ({ rpc }),
  };
  return () => rpc.mock.calls.map(([n]) => n);
}
const agregar = () =>
  agregarPersonasAccion([{ nombre: "Ana Ruiz", cargo: null, servicioHospitalId: ID }]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ACCESO_PIMIENTA", randomBytes(32).toString("base64"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("agregar personas a la colegiada", () => {
  it("modera: las agrega y entrega su código", async () => {
    const hechas = sesion(true);
    expect(await agregar()).toMatchObject({
      ok: true,
      hoja: [{ personaId: ID, nombre: "Ana Ruiz", codigo: expect.stringMatching(/\d/) }],
    });
    expect(hechas()).toEqual(["es_moderador", "fn_agregar_personas_colegiada"]);
  });

  it("no modera: se le dice que no puede y no se agrega a nadie", async () => {
    const hechas = sesion(false);
    expect(await agregar()).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Solo el moderador de la colegiada/),
    });
    expect(hechas()).toEqual(["es_moderador"]);
    expect(ponerVersion).not.toHaveBeenCalled();
  });

  it("no se pudo comprobar: se dice eso, no que la sesión terminó, y no se agrega a nadie", async () => {
    const hechas = sesion("falla");
    expect(await agregar()).toEqual(NO_SE_PUDO_COMPROBAR);
    expect(hechas()).toEqual(["es_moderador"]);
    expect(ponerVersion).not.toHaveBeenCalled();
  });
});
