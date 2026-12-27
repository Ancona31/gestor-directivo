import { beforeEach, describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import { pasarCirugia } from "./agenda-captura";
import type { SesionJefe } from "./jefatura/comun";
import { guardarDatos } from "./quirofano/mi-servicio/operaciones";

vi.mock("./quirofano/mi-servicio/operaciones", () => ({
  guardarDatos: vi.fn(async () => ({ ok: true, avisos: [] })),
  mover: vi.fn(),
}));

let cirujano = "a";
const s = {
  cliente: {
    from: (tabla: string) => {
      const data =
        tabla === "cirugias"
          ? { cirujano_id: cirujano, sangre_paquetes: null, sangre_tipo: null, notas: null }
          : { version: 7, cirugia_id: "c1" };
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data, error: null }) };
      return q;
    },
  },
} as unknown as SesionJefe;
const pasar = (a: string) =>
  pasarCirugia(s, "p1", a, {
    visto: congelar<{ cirujano: string | null }>({ cirujano: "a" }),
    clave: "k",
  });

beforeEach(() => {
  cirujano = "a";
  vi.mocked(guardarDatos).mockClear();
});

describe("pasar una cirugía a otro cirujano", () => {
  it("la pasa si sigue con quien se vio", async () => {
    expect((await pasar("c")).resultado.ok).toBe(true);
    expect(guardarDatos).toHaveBeenCalledOnce();
  });

  it("si otra persona ya la pasó, avisa y no guarda", async () => {
    cirujano = "b";
    expect(await pasar("c")).toMatchObject({ resultado: { ok: false }, refrescar: true });
    expect(guardarDatos).not.toHaveBeenCalled();
  });

  it("si ya la tiene quien se pide, no hace nada", async () => {
    cirujano = "c";
    expect((await pasar("c")).resultado.ok).toBe(true);
    expect(guardarDatos).not.toHaveBeenCalled();
  });
});
