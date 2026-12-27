import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// La acción del servidor no se llama al pintar; basta con que exista.
vi.mock("../acciones", () => ({ guardarAjustesDelServicio: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/jefatura/servicio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const { ZonaDeLaUnidad } = await import("@/componentes/ui");
const { Servicio } = await import("./Servicio");

describe("Jefatura › Servicio", () => {
  it("ya no edita los turnos del quirófano: lleva a Quirófano › Configuración", () => {
    const html = renderToStaticMarkup(
      <ZonaDeLaUnidad zona="America/Mexico_City">
        <Servicio
          config={{ version: 3, camas: 24, umbrales: {} }}
          ocupacion={null}
          versiones={[]}
        />
      </ZonaDeLaUnidad>,
    );
    // Lo de antes (turnos, tiempo muerto, cirugías por turno) ya no se ve ni se edita aquí.
    expect(html).not.toContain("Turno matutino");
    expect(html).not.toContain("Turno vespertino");
    expect(html).not.toContain("Tiempo muerto");
    expect(html).not.toContain("Cirugías por turno sin aviso");
    // En su lugar, un renglón que lleva a la configuración nueva.
    expect(html).toContain("Configuración del quirófano");
    expect(html).toMatch(/href="\/quirofano\/configuracion"/);
  });

  it("las versiones llevan la hora del hospital", () => {
    const con = (zona: string) =>
      renderToStaticMarkup(
        <ZonaDeLaUnidad zona={zona}>
          <Servicio
            config={{ version: 1, camas: null, umbrales: {} }}
            ocupacion={null}
            versiones={[{ version: 1, desde: "2026-12-11T07:30:00Z", cambios: [] }]}
          />
        </ZonaDeLaUnidad>,
      );
    expect(con("America/Mexico_City")).toContain("11/12/2026 01:30");
    expect(con("America/Tijuana")).toContain("10/12/2026 23:30");
  });
});
