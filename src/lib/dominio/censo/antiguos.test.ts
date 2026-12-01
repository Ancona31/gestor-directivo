import { describe, expect, it } from "vitest";
import {
  armarAntiguos,
  filtrarAntiguos,
  rutaFichaPendiente,
  type PendienteAntiguoCrudo,
} from "./antiguos";

const H = 3_600_000;
const ahora = "2026-11-30T18:00:00Z";
const hace = (h: number) => new Date(Date.parse(ahora) - h * H).toISOString();
const p = (id: string, horas: number, grupo = "otros"): PendienteAntiguoCrudo => ({
  pendiente_id: id,
  estancia_id: `e-${id}`,
  cama: "301",
  nombre: `Paciente ${id}`,
  tipo: "otro",
  grupo,
  descripcion: `Pendiente ${id}`,
  origen: "manual",
  del_jefe: false,
  creado_en: hace(horas),
  nacio_en: hace(horas),
  nacio_de: null,
  proceso_desde: hace(horas),
  creado_por: { id: "r1", nombre: "Residente Prueba" },
});

describe("pendientes más antiguos del servicio", () => {
  it("'Programar' condicionado no alerta por sí mismo; listo sí; sus faltantes sí", () => {
    const prog = (id: string, condicion: "listo" | "condicionado") => ({
      ...p(id, 200, "programar"),
      tipo: "programar_cirugia" as const,
      condicion,
    });
    const a = armarAntiguos(
      {
        generado_en: ahora,
        umbral_horas: 72,
        pendientes: [prog("pc", "condicionado"), prog("pl", "listo"), p("faltante", 90)],
      },
      ahora,
    );
    expect(Object.fromEntries(a.lista.map((x) => [x.pendiente_id, x.alerta]))).toEqual({
      pc: false,
      pl: true,
      faltante: true,
    });
    expect(a.enAlerta).toBe(2);
  });

  it("del más viejo al más nuevo, con la alerta del umbral y su conteo", () => {
    const a = armarAntiguos(
      {
        generado_en: ahora,
        umbral_horas: 72,
        pendientes: [p("b", 10), p("a", 100, "laboratorios"), p("c", 80), p("d", 72)],
      },
      ahora,
    );
    expect(a.lista.map((x) => x.pendiente_id)).toEqual(["a", "c", "d", "b"]);
    expect(a.lista.map((x) => x.alerta)).toEqual([true, true, false, false]);
    expect(a.enAlerta).toBe(2);
    expect(a.umbralHoras).toBe(72);
    expect(a.grupos).toEqual(["laboratorios", "otros"]);
  });

  it("umbral del jefe; sin umbral, el de fábrica; sin pendientes, vacío", () => {
    expect(
      armarAntiguos({ generado_en: ahora, umbral_horas: 24, pendientes: [p("a", 30)] }).enAlerta,
    ).toBe(1);
    const sin = armarAntiguos({ generado_en: ahora, umbral_horas: null, pendientes: [] });
    expect(sin.umbralHoras).toBe(72);
    expect(sin.lista).toEqual([]);
    expect(sin.enAlerta).toBe(0);
  });

  it("filtra por grupo y arma la ruta a la ficha en ese pendiente", () => {
    const a = armarAntiguos({
      generado_en: ahora,
      umbral_horas: 72,
      pendientes: [p("a", 100, "laboratorios"), p("b", 90)],
    });
    expect(filtrarAntiguos(a.lista, "laboratorios").map((x) => x.pendiente_id)).toEqual(["a"]);
    expect(filtrarAntiguos(a.lista, "todos")).toHaveLength(2);
    expect(rutaFichaPendiente(a.lista[0])).toBe("/censo?paciente=e-a&pendiente=a");
  });
});
