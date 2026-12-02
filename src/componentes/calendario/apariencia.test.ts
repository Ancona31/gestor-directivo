import { describe, expect, it } from "vitest";
import { aparienciaDeEvento, descripcionDeEvento, esMovible } from "./apariencia";
import type { EventoAusencia, EventoCirugia, EventoServicio } from "./tipos";

const cirugia: EventoCirugia = {
  id: "e1",
  tipo: "cirugia",
  titulo: "Paciente Prueba 07",
  inicio: "2026-12-01T08:00:00",
  estado: "programada",
  paciente: "Paciente Prueba 07",
  procedimiento: "Osteosíntesis de tobillo",
  cirujano: "Dr. Prueba Uno",
  quirofano: "Quirófano 1",
  turno: "matutino",
};

const ausencia: EventoAusencia = {
  id: "e2",
  tipo: "ausencia",
  titulo: "Dr. Prueba Dos",
  inicio: "2026-12-01",
  todoElDia: true,
  estado: "sin_suplente",
  persona: "Dr. Prueba Dos",
  motivo: "vacaciones",
};

const servicio: EventoServicio = {
  id: "e3",
  tipo: "evento_servicio",
  titulo: "Sesión COCOIT",
  inicio: "2026-12-02T13:00:00",
  estado: "tentativo",
  categoria: "cocoit",
};

describe("aparienciaDeEvento", () => {
  it("clases por tipo y por estado", () => {
    expect(aparienciaDeEvento(cirugia).clases).toEqual([
      "cal-ev",
      "cal-ev--cirugia",
      "cal-ev--programada",
    ]);
    expect(aparienciaDeEvento(ausencia).clases).toContain("cal-ev--sin_suplente");
  });

  it("falta de material y suspendida piden atención", () => {
    expect(aparienciaDeEvento({ ...cirugia, estado: "falta_material" })).toMatchObject({
      atencion: true,
      iconoEstado: "alerta",
    });
    expect(aparienciaDeEvento({ ...cirugia, estado: "suspendida" }).iconoEstado).toBe("cruz");
    expect(aparienciaDeEvento({ ...cirugia, estado: "lista" }).atencion).toBe(false);
  });

  it("ausencia sin suplente avisa; con suplente nombra a quien cubre", () => {
    expect(aparienciaDeEvento(ausencia)).toMatchObject({
      atencion: true,
      etiquetaEstado: "Vacaciones, sin suplente",
    });
    expect(
      aparienciaDeEvento({ ...ausencia, estado: "con_suplente", suplente: "Dra. Prueba Tres" })
        .etiquetaEstado,
    ).toBe("Vacaciones, cubre Dra. Prueba Tres");
  });

  it("ausencia ajena sin motivo (quien mira no es el jefe ni la persona): solo «Ausente»", () => {
    expect(aparienciaDeEvento({ ...ausencia, motivo: null }).etiquetaEstado).toBe(
      "Ausente, sin suplente",
    );
  });

  it("tono de insignia por estado", () => {
    expect(aparienciaDeEvento({ ...cirugia, estado: "falta_material" }).tono).toBe("rojo");
    expect(aparienciaDeEvento({ ...cirugia, estado: "lista" }).tono).toBe("verde");
    expect(aparienciaDeEvento({ ...cirugia, estado: "suspendida" }).tono).toBe("gris");
    expect(aparienciaDeEvento(ausencia).tono).toBe("amarillo");
  });

  it("evento tentativo lleva marca de pregunta", () => {
    expect(aparienciaDeEvento(servicio).iconoEstado).toBe("interrogacion");
  });
});

describe("esMovible", () => {
  it("solo cirugías pendientes por omisión", () => {
    expect(esMovible(cirugia)).toBe(true);
    expect(esMovible({ ...cirugia, estado: "realizada" })).toBe(false);
    expect(esMovible({ ...cirugia, estado: "suspendida" })).toBe(false);
    expect(esMovible(ausencia)).toBe(false);
    expect(esMovible(servicio)).toBe(false);
  });

  it("la bandera explícita manda", () => {
    expect(esMovible({ ...servicio, movible: true })).toBe(true);
    expect(esMovible({ ...cirugia, movible: false })).toBe(false);
  });
});

describe("descripcionDeEvento", () => {
  it("incluye estado legible", () => {
    expect(descripcionDeEvento(cirugia)).toContain("Programada");
    expect(descripcionDeEvento(ausencia)).toBe(
      "Ausencia: Dr. Prueba Dos. Vacaciones, sin suplente.",
    );
  });
});
