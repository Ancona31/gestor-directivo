import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

/** `MarcoPiso` le dice al en vivo quién mira, según la sesión: también al jefe. */
const capturaDeLaPeticion = vi.fn();
vi.mock("./datos", () => ({
  capturaDeLaPeticion: () => capturaDeLaPeticion(),
  cargarPrioritarios: vi.fn(),
  cargarVersionPrioritarios: vi.fn(),
}));
vi.mock("../jefatura/_componentes/Contadores", () => ({ ContadorEngrane: () => null }));

const { EnVivoDeLaPantalla } = await import("./MarcoPiso");
const pintar = async (captura: object, opciones = {}) => {
  capturaDeLaPeticion.mockResolvedValue({ captura, huellaEnVivo: "h1" });
  const e = (await EnVivoDeLaPantalla({ ...opciones, children: null })) as ReactElement<{
    yo: string | null;
    huella: string | null;
  }>;
  return e.props;
};

describe("quién mira, para el en vivo", () => {
  it("el jefe, aunque la pantalla no lo diga", async () => {
    expect(await pintar({ tipo: "jefe", personalId: "el-jefe" })).toMatchObject({
      yo: "el-jefe",
      huella: "h1",
    });
    expect((await pintar({ tipo: "jefe", personalId: "el-jefe" }, { yo: null })).yo).toBe(
      "el-jefe",
    );
  });
  it("el personal de un dispositivo, y lo que diga la pantalla si lo dice", async () => {
    expect((await pintar({ tipo: "dispositivo", personalId: "residente" })).yo).toBe("residente");
    expect((await pintar({ tipo: "jefe", personalId: "el-jefe" }, { yo: "otro" })).yo).toBe("otro");
  });
});
