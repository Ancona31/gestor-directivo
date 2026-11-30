import { describe, expect, it } from "vitest";
import {
  armarProgramacion,
  rutaProgramar,
  textoFaltante,
  textoQuienPidio,
  type ProgramarCrudo,
} from "./programacion";

const H = 3_600_000;
const ahora = "2026-11-30T18:00:00Z";
const hace = (h: number) => new Date(Date.parse(ahora) - h * H).toISOString();
const fila = (id: string, x: Partial<ProgramarCrudo>): ProgramarCrudo => ({
  pendiente_id: `p-${id}`,
  estancia_id: `e-${id}`,
  cama: "301-A",
  cama_ajena: false,
  nombre: `Paciente ${id}`,
  diagnostico: {
    cie10: "S82.2",
    texto: "Fractura de tibia derecha",
    lado: "derecho",
    descripcion: null,
  },
  nacio_en: hace(100),
  condicion: "listo",
  motivos: [],
  confirmado_en: null,
  listo_desde: hace(10),
  condicionado_desde: null,
  pidio: null,
  pidio_otro: null,
  faltantes: [],
  ...x,
});

describe("programación del tablero (app.programacion_servicio)", () => {
  it("separa listos y condicionados, del más antiguo al más nuevo", () => {
    const p = armarProgramacion(
      {
        generado_en: ahora,
        umbral_horas: 72,
        programar: [
          fila("a", { listo_desde: hace(2) }),
          fila("b", { listo_desde: hace(30), confirmado_en: hace(29) }),
          fila("c", { condicion: "condicionado", listo_desde: null, condicionado_desde: hace(5) }),
          fila("d", { condicion: "condicionado", listo_desde: null, condicionado_desde: hace(50) }),
        ],
      },
      ahora,
    );
    expect(p.listos.map((x) => x.pendienteId)).toEqual(["p-b", "p-a"]);
    expect(p.condicionados.map((x) => x.pendienteId)).toEqual(["p-d", "p-c"]);
    expect(p.listos[0]).toMatchObject({
      diagnostico: "S82.2 - Fractura de tibia derecha",
      desde: hace(30),
      confirmado: true,
      falta: null,
      ruta: "/censo?paciente=e-b&pendiente=p-b",
    });
  });

  it("condicionado: lo que falta resumido, quién lo pidió y si un faltante pasa del umbral", () => {
    const p = armarProgramacion(
      {
        generado_en: ahora,
        umbral_horas: 72,
        programar: [
          fila("c", {
            condicion: "condicionado",
            condicionado_desde: hace(80),
            motivos: [
              "Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)",
              "Faltan laboratorios actualizados",
            ],
            pidio: "anestesiologia",
            faltantes: [
              {
                id: "f1",
                tipo: "otro",
                descripcion: "Para programar: valoración por otro servicio (pidió Anestesiología)",
                faltante: "valoracion_otro_servicio",
                nacio_en: hace(80),
              },
              {
                id: "f2",
                tipo: "actualizar_labs",
                descripcion: null,
                faltante: "mas_laboratorios",
                nacio_en: hace(10),
              },
            ],
          }),
        ],
      },
      ahora,
    );
    const c = p.condicionados[0];
    expect(c.falta).toBe(
      "Valoración por otro servicio · Más laboratorios · Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)",
    );
    expect(c.pidio).toBe("Anestesiología");
    expect(c.faltanteEnAlerta).toBe(true);
    expect(c.desde).toBe(hace(80));
    expect(c.nacioEn).toBe(hace(100));
  });

  it("sin faltantes viejos no señala; solo motivos automáticos también cuentan", () => {
    const p = armarProgramacion(
      {
        generado_en: ahora,
        umbral_horas: 72,
        programar: [
          fila("v", {
            condicion: "condicionado",
            condicionado_desde: hace(3),
            motivos: ["Laboratorios vencidos: TP (más de 30 días)"],
          }),
        ],
      },
      ahora,
    );
    expect(p.condicionados[0]).toMatchObject({
      falta: "Laboratorios vencidos: TP (más de 30 días)",
      faltanteEnAlerta: false,
      pidio: null,
    });
  });

  it("textos de apoyo", () => {
    expect(
      textoFaltante({
        faltante: "otro",
        descripcion: "Para programar: ecocardiograma (pidió el cirujano)",
      }),
    ).toBe("Ecocardiograma");
    expect(textoQuienPidio("otro", "Cardiología")).toBe("Cardiología");
    expect(textoQuienPidio("cirujano")).toBe("El cirujano");
    expect(textoQuienPidio(null)).toBeNull();
    expect(rutaProgramar({ estancia_id: "e", pendiente_id: "p" })).toBe(
      "/censo?paciente=e&pendiente=p",
    );
  });
});
