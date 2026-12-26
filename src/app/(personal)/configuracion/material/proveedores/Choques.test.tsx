import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Choque } from "@/lib/dominio/guardado";
import { grupoContratoDe } from "@/lib/material/contratos";

vi.mock("./acciones", () => ({}));
vi.mock("../acciones", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { TarjetaDeChoque } = await import("./TarjetaDeChoque");
const { GrupoDelContrato } = await import("./GrupoDelContrato");
const nada = () => {};

const choque: Choque = {
  tipo: "cambio",
  datos: [
    {
      dato: "precio",
      ahora: 250,
      por: { nombre: "Beto Ficticio", tipo: "jefe", grado: null, tu: false },
      en: new Date(Date.now() - 120_000).toISOString(),
    },
  ],
};
const tarjeta = (c: Choque | null) =>
  renderToStaticMarkup(
    <TarjetaDeChoque
      choque={c}
      mio={{ precio: 300 }}
      visto={{ precio: 100 }}
      descripcion="Placa de prueba"
      alCerrar={nada}
      alDejar={nada}
      alPoner={nada}
    />,
  );

describe("cuando otra persona ya cambió el precio", () => {
  it("enseña lo que hay, quién lo puso y lo mío, sin perderlo", () => {
    const html = tarjeta(choque);
    for (const t of [
      "El precio ya cambió",
      "Placa de prueba",
      "$250.00",
      "Ficticio",
      "$300.00",
      "Al abrir decía $100.00",
      "Dejar $250.00",
      "Poner $300.00",
    ])
      expect(html).toContain(t);
  });
  it("sin choque no pinta nada: hay una por renglón", () => {
    expect(tarjeta(null)).toBe("");
  });
});

describe("el grupo del contrato", () => {
  it("cada campo enseña el precio que hay", () => {
    const html = renderToStaticMarkup(
      <GrupoDelContrato
        id="g1"
        empresaId="e1"
        empresa="Ficticia"
        escritorio
        hoy="2026-06-15"
        inicial={grupoContratoDe({
          id: "g1",
          nombre: "Grupo uno",
          contrato_id: "c1",
          claves: [
            { id: "k1", clave: "060.725.1642", nombre_corto: "Placa", precio_unitario: 1180 },
            { id: "k2", clave: "060.899.0305", nombre_corto: "Clavo", precio_unitario: null },
          ],
        })}
        alVolver={nada}
        alCambiarFicha={nada}
      />,
    );
    expect(html).toContain('value="1,180.00"');
    expect(html).toContain("Precio de Clavo");
    expect(html).not.toContain("choque-de-guardado");
  });
});
