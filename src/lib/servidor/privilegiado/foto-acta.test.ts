import { describe, expect, it, vi } from "vitest";

vi.mock("./cliente", () => ({
  claveSecreta: () => "clave-secreta-de-prueba",
  clientePrivilegiado: () => {
    throw new Error("No debió usar la clave");
  },
}));

const { archivoDeLaFicha, fichaFotoActa } = await import("./foto-acta");

describe("ficha de la foto del acta (subida directa a Storage)", () => {
  const usuario = "11111111-1111-4111-8111-111111111111";
  const acta = "22222222-2222-4222-8222-222222222222";
  const archivo = "33333333-3333-4333-8333-333333333333";
  const ahora = 1_800_000_000_000;

  it("la misma persona y la misma acta recuperan el archivo reservado", () => {
    const ficha = fichaFotoActa(usuario, acta, archivo, ahora);
    expect(archivoDeLaFicha(ficha, usuario, acta, ahora + 60_000)).toBe(archivo);
  });

  it("un id suelto, otra persona, otra acta, una firma cambiada o una ficha vencida no sirven", () => {
    const ficha = fichaFotoActa(usuario, acta, archivo, ahora);
    const otro = "44444444-4444-4444-8444-444444444444";
    expect(archivoDeLaFicha(archivo, usuario, acta, ahora)).toBeNull();
    expect(archivoDeLaFicha(ficha, otro, acta, ahora)).toBeNull();
    expect(archivoDeLaFicha(ficha, usuario, otro, ahora)).toBeNull();
    expect(archivoDeLaFicha(ficha.replace(archivo, otro), usuario, acta, ahora)).toBeNull();
    expect(archivoDeLaFicha(`${ficha.slice(0, -2)}AA`, usuario, acta, ahora)).toBeNull();
    expect(archivoDeLaFicha(ficha, usuario, acta, ahora + 31 * 60_000)).toBeNull();
  });
});
