import { expect, it } from "vitest";
import { ocupacionDeSemana } from "./ocupacion";
import type { LecturaMiServicio } from "./tipos";

const t = (turno: string, quedanMin: number, x: object = {}) => ({
  fecha: "2026-12-23",
  turno,
  abierto: true,
  turnoCompleto: false,
  quedanMin,
  horario: { L: 330 },
  espacios: [{ cirugia: {}, prestamo: null }],
  ...x,
});

it("ocupación por turno: suma las salas que abren; completo cuenta entero", () => {
  const [d] = ocupacionDeSemana({
    dias: ["2026-12-23"],
    festivos: { "2026-12-23": "Prueba" },
    turnos: [
      t("matutino", 330),
      t("matutino", 0),
      t("vespertino", 200, { turnoCompleto: true }),
      t("nocturno", 100, { abierto: false, espacios: [] }),
    ],
  } as unknown as LecturaMiServicio);
  expect(d).toEqual({
    fecha: "2026-12-23",
    cirugias: 3,
    festivo: "Prueba",
    ocupacion: { matutino: 50, vespertino: 100 },
  });
});
