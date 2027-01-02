import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { cargarMesa, semanaInicial } from "./carga";

vi.mock("@/lib/datos/quirofano/colegiada", () => ({ leerEstadoColegiada: vi.fn() }));

describe("semanaInicial (la semana con que abre la mesa)", () => {
  it("la pedida manda (su lunes)", () => {
    expect(semanaInicial("2027-01-14", "2026-12-19", null)).toBe("2027-01-11");
  });
  it("sin pedir: la que reparte la colegiada vigente", () => {
    expect(semanaInicial(null, "2026-12-19", { desde: "2026-12-21", hasta: "2026-12-27" })).toBe(
      "2026-12-21",
    );
  });
  it("ciclo ya terminado: la de hoy; en domingo, la que empieza mañana", () => {
    expect(semanaInicial(null, "2026-12-16", { desde: "2026-12-07", hasta: "2026-12-13" })).toBe(
      "2026-12-14",
    );
    expect(semanaInicial(null, "2026-12-20", null)).toBe("2026-12-21");
  });
  it("una fecha inválida se ignora", () => {
    expect(semanaInicial("2026-02-31", "2026-12-16", null)).toBe("2026-12-14");
  });
});

describe("«Todas las cirugías» se lee con la mesa, sin esperarla", () => {
  const LISTA = { lunes: "2027-01-11", alcance: "todos", cirugias: [], generadoEn: "x" };
  function preparar(estado: { moderador: boolean; servicioHospitalId: string | null }) {
    vi.mocked(leerEstadoColegiada).mockResolvedValue({
      estrenado: true,
      hoy: "2027-01-12",
      zona: "UTC",
      vigente: null,
      ...estado,
    } as never);
    const pedidas: string[] = [];
    let soltar = () => {};
    const rpc = (f: string) => {
      pedidas.push(f);
      if (f === "mesa_semana") return Promise.resolve({ data: { turnos: [] }, error: null });
      if (f === "mesa_cirugias")
        return new Promise((r) => {
          soltar = () => r({ data: LISTA, error: null });
        });
      return Promise.resolve({ data: null, error: { code: "x" } });
    };
    return {
      cliente: { schema: () => ({ rpc }) } as unknown as ClienteSupabase,
      pedidas,
      soltar: () => soltar(),
    };
  }

  it("la mesa llega aunque la lista siga en camino; la lista llega detrás", async () => {
    const b = preparar({ moderador: true, servicioHospitalId: null });
    const c = await cargarMesa(b.cliente, { semana: "2027-01-11" });
    expect(c?.lectura).toBeTruthy();
    expect(b.pedidas).toContain("mesa_cirugias");
    // La huella, antes que cualquier dato (también el de la lista).
    expect(b.pedidas[0]).toBe("huella_de_quirofano");
    b.soltar();
    await expect(c!.cirugias).resolves.toEqual(LISTA);
  });

  it("quien no tiene esa lista (ni modera ni tiene servicio) no la pide", async () => {
    const b = preparar({ moderador: false, servicioHospitalId: null });
    const c = await cargarMesa(b.cliente, { semana: "2027-01-11" });
    expect(c?.cirugias).toBeNull();
    expect(b.pedidas).not.toContain("mesa_cirugias");
  });
});
