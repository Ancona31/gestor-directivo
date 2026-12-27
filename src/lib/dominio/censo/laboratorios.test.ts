import { describe, expect, it } from "vitest";
import {
  esLaboratorioFijo,
  fechaMerida,
  filtrarSugerencias,
  horaMerida,
  instanteDeToma,
  problemaLaboratorio,
  textoAdjunto,
  textoCorto,
  textoLaboratorio,
  valorNumerico,
} from "./laboratorios";

// Mismos casos que supabase/tests/077_censo_ronda3.sql.
describe("laboratorios personalizados (ronda 3)", () => {
  it("texto corto como app.texto_corto", () => {
    expect(textoCorto("  NT-proBNP ")).toBe("NT-proBNP");
    expect(textoCorto("Anticuerpos   antinucleares")).toBe("Anticuerpos antinucleares");
    expect(textoCorto("   ")).toBeNull();
    expect(textoCorto(null)).toBeNull();
  });

  it("valor numérico solo de números simples (como la columna generada)", () => {
    expect(valorNumerico("1450")).toBe(1450);
    expect(valorNumerico("-2.5")).toBe(-2.5);
    expect(valorNumerico("0.8")).toBe(0.8);
    expect(valorNumerico("1:160")).toBeNull();
    expect(valorNumerico("< 0.01")).toBeNull();
    expect(valorNumerico("Negativo")).toBeNull();
    expect(valorNumerico("1,450")).toBeNull();
    expect(valorNumerico(".5")).toBeNull();
  });

  it("los fijos no se capturan aquí", () => {
    expect(esLaboratorioFijo("Hb")).toBe(true);
    expect(esLaboratorioFijo(" glucosa ")).toBe(true);
    expect(esLaboratorioFijo("Glucosa capilar")).toBe(false);
    expect(esLaboratorioFijo("NT-proBNP")).toBe(false);
    // 0710: los cinco nuevos tienen renglón propio en la batería.
    expect(esLaboratorioFijo("Proteína C reactiva")).toBe(true);
    expect(esLaboratorioFijo("TTPa")).toBe(true);
    expect(esLaboratorioFijo("PCR ultrasensible")).toBe(false);
    // Un resultado que no es número se queda como «otro» (el renglón es numérico).
    expect(esLaboratorioFijo("Procalcitonina", "0.6")).toBe(true);
    expect(esLaboratorioFijo("Procalcitonina", "< 0.05")).toBe(false);
    expect(esLaboratorioFijo("Hb", "< 5")).toBe(true);
  });

  it("lo que la base rechazaría", () => {
    const ingreso = new Date("2026-11-28T10:00:00Z");
    const ahora = new Date("2026-11-30T10:00:00Z");
    expect(
      problemaLaboratorio({ nombre: "NT-proBNP", valor: "1450", unidad: "pg/mL" }, ingreso, ahora),
    ).toBeNull();
    expect(problemaLaboratorio({ nombre: "Hb", valor: "9" }, ingreso, ahora)).toMatch(/su renglón/);
    expect(problemaLaboratorio({ nombre: "PCR", valor: "9" }, ingreso, ahora)).toMatch(/renglón/);
    expect(problemaLaboratorio({ nombre: " ", valor: "9" }, ingreso, ahora)).toMatch(/nombre/);
    expect(problemaLaboratorio({ nombre: "Lactato", valor: "" }, ingreso, ahora)).toMatch(/valor/);
    expect(
      problemaLaboratorio(
        { nombre: "Lactato", valor: "2", unidad: "x".repeat(21) },
        ingreso,
        ahora,
      ),
    ).toMatch(/unidad/);
    expect(
      problemaLaboratorio(
        { nombre: "Lactato", valor: "2", tomadoEn: new Date(ahora.getTime() + 3_600_000) },
        ingreso,
        ahora,
      ),
    ).toMatch(/futura/);
    expect(
      problemaLaboratorio(
        { nombre: "Lactato", valor: "2", tomadoEn: new Date(ingreso.getTime() - 731 * 86_400_000) },
        ingreso,
        ahora,
      ),
    ).toMatch(/dos años/);
    // Tres meses antes del ingreso (consulta externa): se acepta.
    expect(
      problemaLaboratorio(
        { nombre: "Lactato", valor: "2", tomadoEn: new Date(ingreso.getTime() - 92 * 86_400_000) },
        ingreso,
        ahora,
      ),
    ).toBeNull();
  });

  it("corregir sigue la regla de la captura (mismos casos que 1423_corregir_sin_duplicar.sql)", () => {
    const ingreso = new Date("2026-11-28T10:00:00Z");
    const ahora = new Date("2026-11-30T10:00:00Z");
    const corrige = (antes: [string, string], nombre: string, valor: string) =>
      problemaLaboratorio(
        { nombre, valor, antes: { nombre: antes[0], valor: antes[1] } },
        ingreso,
        ahora,
      );
    const sodio: [string, string] = ["Sodio", "140"];
    // Un nombre nuevo contesta lo mismo que uno que se agrega.
    for (const n of ["Hgb", "BH", "Hemoglobina total", "Hb pre", "Glucemia", "Creat", "INR", "PLT"])
      for (const v of ["8", "> 5"]) {
        const alta = problemaLaboratorio({ nombre: n, valor: v }, ingreso, ahora);
        expect(corrige(sodio, n, v), `${n} ${v}`).toBe(alta);
      }
    expect(corrige(sodio, "Glucemia", "260")).toMatch(/ya tiene su renglón/);
    expect(corrige(sodio, "Hemoglobina total", "8")).toMatch(/^Di qué resultado es/);
    expect(corrige(sodio, "Ácido úrico", "7")).toBeNull();
    expect(corrige(sodio, "Glucosa capilar", "160")).toBeNull();
    // Lo de antes conserva su nombre y se corrige.
    expect(corrige(["Hgb", "9"], "Hgb", "9.5")).toBeNull();
    expect(corrige(["PCR", "8"], "pcr", "9")).toBeNull();
    expect(corrige(["Hb pre", "9"], "Hb pre", "9.5")).toBeNull();
    expect(corrige(["Hgb", "9"], "Creat", "1")).toMatch(/ya tiene su renglón/);
    // Un texto no pasa a ser el número de un estudio con renglón.
    expect(corrige(["Trombocitos", "pendiente"], "Trombocitos", "90000")).toMatch(/su renglón/);
    expect(corrige(["Trombocitos", "pendiente"], "Trombocitos", "normales")).toBeNull();
  });

  it("texto para el censo y filtro de sugerencias", () => {
    expect(textoLaboratorio({ nombre: "NT-proBNP", valor: "1450", unidad: "pg/mL" })).toBe(
      "NT-proBNP 1450 pg/mL",
    );
    expect(textoLaboratorio({ nombre: "ANA", valor: "1:160", unidad: null })).toBe("ANA 1:160");
    const s = [
      { nombre: "Procalcitonina", unidad: "ng/mL", usos: 5 },
      { nombre: "NT-proBNP", unidad: "pg/mL", usos: 3 },
      { nombre: "Troponina I", unidad: "ng/mL", usos: 2 },
    ];
    expect(filtrarSugerencias(s, "pro").map((x) => x.nombre)).toEqual([
      "Procalcitonina",
      "NT-proBNP",
    ]);
    expect(filtrarSugerencias(s, "")).toHaveLength(3);
  });

  it("instante de toma: fecha obligatoria, hora opcional (lote 4)", () => {
    const ahora = new Date("2026-11-29T16:30:00Z"); // 10:30 en Mérida
    expect(fechaMerida(ahora)).toBe("2026-11-29");
    expect(horaMerida(ahora)).toBe("10:30");
    // Con hora: la hora real de Mérida, hoy u otro día.
    expect(instanteDeToma("2026-11-29", "07:15", ahora).toISOString()).toBe(
      "2026-11-29T13:15:00.000Z",
    );
    expect(instanteDeToma("2026-11-27", "22:40", ahora).toISOString()).toBe(
      "2026-11-28T04:40:00.000Z",
    );
    // Sin hora: hoy = ahora; otro día = 08:00.
    expect(instanteDeToma("2026-11-29", "", ahora)).toBe(ahora);
    expect(instanteDeToma("2026-11-29", null, ahora)).toBe(ahora);
    expect(instanteDeToma("2026-11-28", undefined, ahora).toISOString()).toBe(
      "2026-11-28T14:00:00.000Z",
    );
    // Una hora de hoy aún no llegada es futura: la regla la rechaza.
    const futura = instanteDeToma("2026-11-29", "18:00", ahora);
    expect(
      problemaLaboratorio({ nombre: "NT-proBNP", valor: "1450", tomadoEn: futura }, ahora, ahora),
    ).toBe("La fecha del laboratorio no puede ser futura");
  });
});

describe("adjuntos (ronda 3)", () => {
  it("nombre corto para la lista", () => {
    expect(
      textoAdjunto({
        tipo: "estudio",
        modalidad: "rx",
        descripcion: "Cadera derecha AP",
        titulo: null,
      }),
    ).toBe("Radiografía · Cadera derecha AP");
    expect(
      textoAdjunto({ tipo: "estudio", modalidad: "tac", descripcion: null, titulo: null }),
    ).toBe("TAC");
    expect(
      textoAdjunto({
        tipo: "documento",
        modalidad: null,
        descripcion: null,
        titulo: "Valoración de Medicina Interna",
      }),
    ).toBe("Valoración de Medicina Interna");
  });
});
