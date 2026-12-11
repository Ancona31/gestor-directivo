import { describe, expect, it } from "vitest";
import {
  cambioProveedorDe,
  cambiosPorDia,
  deQuienAQuien,
  desdeCuando,
  hastaCuando,
  tituloDelDia,
  type CambioProveedor,
} from "./cambios";

const fila = (o: Record<string, unknown> = {}) => ({
  vigente_desde: "2027-01-01",
  vigente_hasta: null,
  empresa_anterior: "e1",
  anterior: "Ortomédica Ficticia",
  empresa_nueva: "e2",
  nueva: "Traumasur Ficticia",
  claves: [
    { clave: "060.725.1642", nombre_corto: "Placa DCP 3.5" },
    { clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" },
  ],
  motivo: "Contrato nuevo, grupo agregado",
  creado_en: "2026-12-11T10:00:00Z",
  quien: "Jefa de prueba",
  ...o,
});

describe("aviso de cambio de proveedor", () => {
  it("lee la fila de la base", () => {
    const c = cambioProveedorDe(fila());
    expect(c).toMatchObject({
      desde: "2027-01-01",
      hasta: null,
      anterior: "Ortomédica Ficticia",
      nueva: "Traumasur Ficticia",
      quien: "Jefa de prueba",
    });
    expect(c.claves).toEqual([
      { clave: "060.725.1642", nombreCorto: "Placa DCP 3.5" },
      { clave: "060.899.0305", nombreCorto: "Tornillo cortical 3.5" },
    ]);
    expect(cambioProveedorDe({ claves: [{ clave: "060.1" }, null] }).claves).toEqual([
      { clave: "060.1", nombreCorto: "060.1" },
    ]);
  });

  it("junta por día y cuenta claves distintas", () => {
    const a = cambioProveedorDe(fila());
    const b = cambioProveedorDe(
      fila({
        empresa_anterior: null,
        anterior: null,
        claves: [
          { clave: "060.725.1642", nombre_corto: "Placa DCP 3.5" },
          { clave: "060.211.1718", nombre_corto: "Clavo PFN" },
        ],
      }),
    );
    const c = cambioProveedorDe(fila({ vigente_desde: "2026-12-11" }));
    const vacio: CambioProveedor = { ...a, claves: [] };
    const dias = cambiosPorDia([a, b, c, vacio]);
    expect(dias.map((d) => [d.desde, d.claves, d.cambios.length])).toEqual([
      ["2026-12-11", 2, 1],
      ["2027-01-01", 3, 2],
    ]);
    expect(tituloDelDia(dias[0], "2026-12-11")).toBe("2 claves cambian de proveedor desde hoy");
    expect(tituloDelDia({ ...dias[1], claves: 1 }, "2026-12-11")).toBe(
      "1 clave cambia de proveedor desde el 1 ene 2027",
    );
    expect(cambiosPorDia([])).toEqual([]);
  });

  it("de quién a quién y hasta cuándo, en llano", () => {
    const c = cambioProveedorDe(fila());
    expect(deQuienAQuien(c)).toBe("Ortomédica Ficticia → Traumasur Ficticia");
    expect(deQuienAQuien({ ...c, anterior: null })).toBe("Nadie → Traumasur Ficticia");
    expect(deQuienAQuien({ ...c, nueva: null })).toBe("Ortomédica Ficticia → nadie");
    expect(hastaCuando(c)).toBeNull();
    // vigente_hasta es exclusivo: el último día es el anterior.
    expect(hastaCuando({ ...c, hasta: "2027-03-01" })).toBe("hasta el 28 feb 2027");
    expect(desdeCuando("2026-12-11", "2026-12-11")).toBe("desde hoy");
    expect(desdeCuando("2026-11-30", "2026-12-11")).toBe("desde el 30 nov 2026");
  });
});
