import { describe, expect, it } from "vitest";
import {
  faltaDelPrimerTiempo,
  hojasRegresadasPorPendiente,
  impresionQueRegresa,
  recienImpresa,
  solicitudesPorPendiente,
  type SolicitudPendiente,
} from "./ciclo";

const por = { id: "r1", nombre: "Residente Prueba", grado: "R2" };
const impresa: SolicitudPendiente = {
  id: "s-1",
  regresa: true,
  modo: "impresa",
  folio: 12,
  formato: "estudios",
  formatoEmitidoId: "f-1",
  desde: "2026-12-26T10:00:00Z",
  por,
};
const a = (minutos: number) => new Date(Date.parse(impresa.desde) + minutos * 60_000);

describe("«No se imprimió»", () => {
  it("solo de lo que se imprimió con Argus y si la base dice que le toca", () => {
    expect(impresionQueRegresa(impresa)).toEqual({ solicitudId: "s-1", hojaId: "f-1" });
    expect(impresionQueRegresa({ ...impresa, regresa: false })).toBeNull();
    expect(impresionQueRegresa({ ...impresa, modo: "sin_imprimir" })).toBeNull();
    expect(impresionQueRegresa(null)).toBeNull();
  });

  it("el círculo pregunta los primeros diez minutos y después ya no", () => {
    expect(recienImpresa(impresa, a(0))).not.toBeNull();
    expect(recienImpresa(impresa, a(9.9))).not.toBeNull();
    expect(recienImpresa(impresa, a(10))).toBeNull();
    expect(recienImpresa({ ...impresa, regresa: false }, a(1))).toBeNull();
  });

  it("la fila regresada da su hoja al pendiente, y no cuenta como pedida", () => {
    const filas = [
      {
        pendiente_id: "p-1",
        modo: "regresada",
        formato_emitido_id: "f-1",
        formato: "estudios",
        folio: 12,
        desde: "2026-12-26T10:05:00Z",
        por,
      },
      { pendiente_id: "p-2", modo: "regresada", formato: "estudios", desde: "x" },
    ];
    const hojas = hojasRegresadasPorPendiente(filas);
    expect([...hojas.keys()]).toEqual(["p-1"]);
    expect(hojas.get("p-1")).toMatchObject({ id: "f-1", folio: 12, en: "2026-12-26T10:05:00Z" });
    expect(solicitudesPorPendiente(filas).size).toBe(0);
    expect(hojasRegresadasPorPendiente(null).size).toBe(0);
    expect(
      faltaDelPrimerTiempo({ tipo: "actualizar_labs", hojaRegresada: hojas.get("p-1") }),
    ).toMatch(/^Falta pedir · la hoja ya tiene folio .*12/);
    expect(faltaDelPrimerTiempo({ tipo: "actualizar_labs" })).toBe("Falta pedir");
  });
});
