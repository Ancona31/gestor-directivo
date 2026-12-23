import { describe, expect, it } from "vitest";
import { cirugiasDelDia, cirugiasFueraDeTurno } from "./fuera-de-turno";
import type { CirugiaMs, LecturaMiServicio, TurnoMs } from "./tipos";

const cx = (id: string, fecha: string, inicioMin: number) =>
  ({ programacionId: id, fecha, inicioMin }) as CirugiaMs;
const turno = (fecha: string, abierto: boolean, cirugias: CirugiaMs[], prestada?: CirugiaMs) =>
  ({
    fecha,
    abierto,
    espacios: [
      ...cirugias.map((cirugia) => ({ cirugia, prestamo: null })),
      ...(prestada ? [{ cirugia: prestada, prestamo: { id: "p" } }] : []),
      { cirugia: null, prestamo: null },
    ],
  }) as unknown as TurnoMs;

const LUN = "2026-12-21";
const MAR = "2026-12-22";
const l = {
  turnos: [
    turno(LUN, true, [cx("abierta", LUN, 480)]),
    turno(LUN, false, [cx("cerrada", LUN, 900)], cx("ajena", LUN, 960)),
    turno(MAR, false, []),
  ],
  fueraDeTurno: [cx("martes", MAR, 435), cx("temprano", LUN, 435)],
} as unknown as LecturaMiServicio;
const ids = (cs: CirugiaMs[]) => cs.map((c) => c.programacionId);

describe("Mi servicio: fuera de turno", () => {
  it("las que no tienen turno y las de un turno que ya no abre, por fecha y hora; lo prestado no", () => {
    expect(ids(cirugiasFueraDeTurno(l))).toEqual(["temprano", "cerrada", "martes"]);
    expect(ids(cirugiasFueraDeTurno(l, LUN))).toEqual(["temprano", "cerrada"]);
    expect(cirugiasFueraDeTurno(l, "2026-12-23")).toEqual([]);
  });

  it("el día cuenta cada cirugía una sola vez", () => {
    expect(ids(cirugiasDelDia(l, LUN)).sort()).toEqual(["abierta", "cerrada", "temprano"]);
    expect(ids(cirugiasDelDia(l, MAR))).toEqual(["martes"]);
  });
});
