import { describe, expect, it } from "vitest";
import { diaSemana } from "./dia";
import {
  domingoDePascua,
  FESTIVOS_DE_FABRICA,
  festivoDeFabricaEn,
  festivosDeFabrica,
  festivosEntre,
  hayTransmisionDePoder,
  JORNADA_ELECTORAL_SEMBRADA,
  nEsimoLunes,
} from "./festivos";
import { diasHabilesEntre, esDiaHabil, semaforoEspera, sumarDiasHabiles } from "./dias-habiles";

describe("Pascua", () => {
  it.each([
    [2024, "2024-03-31"],
    [2025, "2025-04-20"],
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2028, "2028-04-16"],
    [2029, "2029-04-01"],
    [2030, "2030-04-21"],
    [2035, "2035-03-25"],
  ])("%i → %s", (anio, fecha) => expect(domingoDePascua(anio)).toBe(fecha));
});

describe("n-ésimo lunes", () => {
  it("cuando el mes empieza en lunes y cuando empieza en domingo", () => {
    expect(nEsimoLunes(2027, 3, 1)).toBe("2027-03-01");
    expect(nEsimoLunes(2027, 3, 3)).toBe("2027-03-15");
    expect(nEsimoLunes(2026, 3, 3)).toBe("2026-03-16");
    expect(nEsimoLunes(2026, 2, 1)).toBe("2026-02-02");
  });
});

const fechas = (anio: number) => festivosDeFabrica(anio).map((f) => f.fecha);

describe("festivos de fábrica del contrato colectivo", () => {
  it("2026", () => {
    expect(fechas(2026)).toEqual([
      "2026-01-01",
      "2026-02-02",
      "2026-03-16",
      "2026-04-02",
      "2026-04-03",
      "2026-04-04",
      "2026-05-01",
      "2026-05-10",
      "2026-09-15",
      "2026-09-16",
      "2026-11-16",
      "2026-12-25",
    ]);
  });
  it("2027 (Pascua en marzo; meses que empiezan en lunes)", () => {
    expect(fechas(2027)).toEqual([
      "2027-01-01",
      "2027-02-01",
      "2027-03-15",
      "2027-03-25",
      "2027-03-26",
      "2027-03-27",
      "2027-05-01",
      "2027-05-10",
      "2027-09-15",
      "2027-09-16",
      "2027-11-15",
      "2027-12-25",
    ]);
  });
  it("1 de octubre solo cada seis años desde 2030", () => {
    expect(hayTransmisionDePoder(2024)).toBe(false);
    expect(hayTransmisionDePoder(2026)).toBe(false);
    expect(hayTransmisionDePoder(2030)).toBe(true);
    expect(hayTransmisionDePoder(2036)).toBe(true);
    expect(fechas(2030)).toContain("2030-10-01");
    expect(fechas(2031)).not.toContain("2031-10-01");
  });
  it("la jornada electoral no se calcula", () => {
    expect(fechas(2027)).not.toContain("2027-06-06");
  });
  it("claves y nombres de la base (0870), en el orden del catálogo", () => {
    expect(festivosDeFabrica(2030).map((f) => f.clave)).toEqual(
      FESTIVOS_DE_FABRICA.map((f) => f.clave),
    );
    expect(festivosDeFabrica(2027).find((f) => f.fecha === "2027-09-15")?.nombre).toBe(
      "Víspera de la Independencia",
    );
    expect(festivoDeFabricaEn("2026-11-16")?.clave).toBe("revolucion");
    expect(festivoDeFabricaEn("2026-11-17")).toBeNull();
    // La jornada electoral sembrada: primer domingo de junio de 2027.
    expect(diaSemana(JORNADA_ELECTORAL_SEMBRADA.fecha)).toBe(0);
    expect(JORNADA_ELECTORAL_SEMBRADA.fecha <= "2027-06-07").toBe(true);
  });
});

describe("festivos de la unidad (cambios sobre los de fábrica)", () => {
  it("quita uno de fábrica y agrega la jornada electoral", () => {
    const m = festivosEntre("2027-01-01", "2027-12-31", [
      { fecha: "2027-05-10", nombre: "Día de las madres", cambio: "quitado" },
      { fecha: "2027-06-06", nombre: "Jornada electoral", cambio: "agregado" },
    ]);
    expect(m.has("2027-05-10")).toBe(false);
    expect(m.get("2027-06-06")).toBe("Jornada electoral");
    expect([...m.keys()]).toEqual([...m.keys()].sort());
  });
  it("cruza de un año al otro", () => {
    const m = festivosEntre("2026-12-20", "2027-01-05");
    expect([...m.keys()]).toEqual(["2026-12-25", "2027-01-01"]);
  });
});

describe("días hábiles", () => {
  const fest = festivosEntre("2026-01-01", "2027-12-31");
  it("lunes a viernes sin festivos", () => {
    expect(esDiaHabil("2026-12-14", fest)).toBe(true);
    expect(esDiaHabil("2026-12-19", fest)).toBe(false);
    expect(esDiaHabil("2026-12-25", fest)).toBe(false);
  });
  it("el día en que se manda no cuenta", () => {
    expect(diasHabilesEntre("2026-12-11", "2026-12-11", fest)).toBe(0);
    expect(diasHabilesEntre("2026-12-11", "2026-12-14", fest)).toBe(1); // viernes → lunes
    expect(diasHabilesEntre("2026-12-14", "2026-12-10", fest)).toBe(0);
  });
  it("salta Navidad y Año nuevo", () => {
    expect(diasHabilesEntre("2026-12-21", "2027-01-04", fest)).toBe(8);
  });
  it("salta la Semana Santa movible de 2027", () => {
    expect(diasHabilesEntre("2027-03-22", "2027-03-29", fest)).toBe(3); // 23, 24 y 29: jueves y viernes santos no cuentan
  });
  it("fecha en que se cumplen n días hábiles", () => {
    expect(sumarDiasHabiles("2026-12-11", 1, fest)).toBe("2026-12-14");
    expect(sumarDiasHabiles("2026-12-21", 8, fest)).toBe("2027-01-04");
  });
  it("semáforo de la espera con 20 días", () => {
    expect(semaforoEspera(0)).toBe("verde");
    expect(semaforoEspera(11)).toBe("verde");
    expect(semaforoEspera(12)).toBe("naranja");
    expect(semaforoEspera(17)).toBe("naranja");
    expect(semaforoEspera(18)).toBe("rojo");
    expect(semaforoEspera(25)).toBe("rojo");
    expect(semaforoEspera(6, 10)).toBe("naranja");
  });
});
