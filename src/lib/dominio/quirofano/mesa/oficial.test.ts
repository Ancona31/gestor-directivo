import { describe, expect, it } from "vitest";
import {
  alcancesOficial,
  anestesiologoDeGrupo,
  archivoOficial,
  diaLargo,
  faltantes,
  gruposOficial,
  momentoOficial,
  nssOficial,
  rangoDias,
  semanaCorta,
  situacionOficial,
  tiraOficial,
  turnoOficial,
  type DiaOficial,
  type LecturaOficial,
} from "./oficial";
import { filaDePrueba } from "./oficial-de-prueba";

const dia = (fecha: string, x: Partial<DiaOficial> = {}): DiaOficial => ({
  fecha,
  festivo: null,
  liberable: false,
  filas: [],
  versiones: [],
  cambios: [],
  ...x,
});
const v1 = { version: 1, en: "2027-01-13T20:04:00Z", por: "Dra. Ejemplo", cambios: 0 };
const lectura = (x: Partial<LecturaOficial> = {}): LecturaOficial => ({
  hospital: "Hospital de Prueba",
  zona: "America/Mexico_City",
  ahora: "2027-01-15T20:02:00Z",
  hoy: "2027-01-15",
  dia: "2027-01-16",
  horaDeLiberar: "14:00",
  yaEsHora: true,
  paquete: ["2027-01-16", "2027-01-17", "2027-01-18"],
  jornada: ["2027-01-16", "2027-01-17", "2027-01-18"],
  anestesiologos: [],
  dias: ["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18"].map((f) =>
    dia(f, { liberable: f !== "2027-01-15" }),
  ),
  ...x,
});

describe("programación oficial", () => {
  it("textos", () => {
    expect(semanaCorta("2026-12-28")).toBe("28 dic – 3 ene");
    expect(diaLargo("2027-01-13")).toBe("Miércoles 13 de enero");
    expect(rangoDias(["2027-01-16", "2027-01-17", "2027-01-18"])).toBe("sáb 16 – lun 18 ene");
    expect(rangoDias(["2027-01-30", "2027-02-02"])).toBe("sáb 30 ene – mar 2 feb");
    expect(rangoDias(["2027-01-14"])).toBe("jue 14 ene");
    expect(momentoOficial("2027-01-13T20:04:00Z", "America/Mexico_City")).toBe("mié 13 ene, 14:04");
    expect(momentoOficial("2027-01-13T20:04:00Z", "America/Tijuana")).toBe("mié 13 ene, 12:04");
    expect(nssOficial("9902330398")).toBe("9902 33 0398");
    expect(turnoOficial("2027-01-14", "matutino")).toBe("Matutino");
    expect(turnoOficial("2027-01-16", "nocturno")).toBe("Noche");
    expect(turnoOficial("2027-01-16", null)).toBe("Fuera de turno");
    expect(archivoOficial(["2027-01-14"], 2)).toBe("programacion-oficial-2027-01-14-v2.pdf");
    expect(archivoOficial(["2027-01-16", "2027-01-18"])).toBe(
      "programacion-oficial-2027-01-16-a-2027-01-18.pdf",
    );
  });

  it("por sala y turno, con el anestesiólogo del grupo", () => {
    const g = gruposOficial([
      filaDePrueba({ anestesiologo: "Dra. A" }),
      filaDePrueba({}),
      filaDePrueba({ turno: "vespertino", anestesiologo: "Dra. A" }),
      filaDePrueba({ turno: "vespertino", anestesiologo: "Dr. B" }),
      filaDePrueba({ salaId: "s2" }),
    ]);
    expect(g.map((x) => x.filas.length)).toEqual([2, 2, 1]);
    expect(g.map(anestesiologoDeGrupo)).toEqual(["Dra. A (1 de 2)", "Varios", ""]);
  });

  it("lo que falta, de más a menos", () => {
    const f = faltantes([
      dia("2027-01-16", { filas: [filaDePrueba({ faltan: ["cama"] })] }),
      dia("2027-01-17", { filas: [filaDePrueba({ faltan: ["cirujano", "cama"] })] }),
    ]);
    expect(f.map((x) => [x.que, x.filas.length])).toEqual([
      ["cama", 2],
      ["cirujano", 1],
    ]);
  });

  it("viernes: sábado, domingo y lunes se liberan juntos; el viernes va solo", () => {
    const s = situacionOficial(lectura(), "2027-01-17");
    expect(s.porLiberar).toEqual(["2027-01-16", "2027-01-17", "2027-01-18"]);
    expect(s.espera).toBe(false);
    expect(situacionOficial(lectura(), "2027-01-15").ambito.map((d) => d.fecha)).toEqual([
      "2027-01-15",
    ]);
    // El paquete llega al lunes: la tira arranca hoy.
    expect(tiraOficial(lectura(), "2027-01-16")[0]).toBe("2027-01-15");
    expect(tiraOficial(lectura(), "2027-01-13")[0]).toBe("2027-01-11");
  });

  it("antes de las 14:00 espera; liberada, ya no pide nada; con cambios, los señala", () => {
    const antes = lectura({
      yaEsHora: false,
      dias: lectura().dias.map((d) => ({ ...d, liberable: false })),
    });
    expect(situacionOficial(antes, "2027-01-16")).toMatchObject({ espera: true, porLiberar: [] });
    const lista = lectura({
      dias: lectura().dias.map((d) => ({
        ...d,
        liberable: false,
        versiones: [v1],
        cambios:
          d.fecha === "2027-01-17"
            ? [{ clave: "x", programacionId: "x", tipo: "nueva", paciente: "P", de: null, a: "S" }]
            : [],
      })),
    });
    const s = situacionOficial(lista, "2027-01-16");
    expect(s.liberada).toBe(true);
    expect(s.conCambios.map((d) => d.fecha)).toEqual(["2027-01-17"]);
  });

  it("alcances para imprimir", () => {
    expect(alcancesOficial(lectura(), "2027-01-16").map((a) => [a.alcance, a.dias.length])).toEqual(
      [
        ["dia", 1],
        ["jornada", 3],
        ["semana", 7],
      ],
    );
  });
});
