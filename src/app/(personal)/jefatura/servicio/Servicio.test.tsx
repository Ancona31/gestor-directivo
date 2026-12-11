import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// La acción del servidor no se llama al pintar; basta con que exista.
vi.mock("../acciones", () => ({ guardarConfiguracion: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/jefatura/servicio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const { Servicio } = await import("./Servicio");

describe("Jefatura › Servicio", () => {
  it("ya no edita los turnos del quirófano: lleva a Quirófano › Configuración", () => {
    const html = renderToStaticMarkup(
      <Servicio
        config={{ version: 3, camas: 24, umbrales: {} }}
        ocupacion={null}
        versiones={[]}
      />,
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
});
