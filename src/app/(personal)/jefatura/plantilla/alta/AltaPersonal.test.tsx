import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const visto = vi.hoisted(() => ({ pasos: [] as { id: string; minimo?: unknown }[] }));
vi.mock("../../acciones", () => ({}));
vi.mock("@/componentes/ui", async (original) => ({
  ...(await original<typeof import("@/componentes/ui")>()),
  Embudo: ({ pasos }: { pasos: typeof visto.pasos }) => {
    visto.pasos = pasos;
    return null;
  },
  useNavegar: () => () => {},
}));

const { ProveedorReloj } = await import("@/componentes/RelojDelHospital");
const { AltaPersonal } = await import("./AltaPersonal");

describe("«¿Hasta cuándo rota?»: el primer día que se puede elegir es hoy en el hospital", () => {
  afterEach(() => vi.useRealTimers());

  /** El reloj del aparato va dos días adelantado: manda la hora del servidor. */
  const minimo = (instante: string, zona: string) => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse(instante) + 2 * 24 * 3_600_000);
    renderToStaticMarkup(
      <ProveedorReloj instante={instante} zona={zona}>
        <AltaPersonal
          clase="residentes"
          guardias={[{ id: "g1", nombre: "A", activa: true } as never]}
        />
      </ProveedorReloj>,
    );
    return visto.pasos.find((p) => p.id === "fin_rotacion")?.minimo;
  };

  it("después de las 18:00 sigue siendo hoy", () => {
    const tarde = "2026-12-11T00:30:00Z"; // 18:30 del 10 en Mérida, 16:30 en Tijuana
    expect(minimo(tarde, "America/Mexico_City")).toBe("2026-12-10");
    expect(minimo(tarde, "America/Tijuana")).toBe("2026-12-10");
    const noche = "2026-12-11T07:00:00Z"; // 01:00 del 11 en el centro, 23:00 del 10 en Tijuana
    expect(minimo(noche, "America/Mexico_City")).toBe("2026-12-11");
    expect(minimo(noche, "America/Tijuana")).toBe("2026-12-10");
  });
});
