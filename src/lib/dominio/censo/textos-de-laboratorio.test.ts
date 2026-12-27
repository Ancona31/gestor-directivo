import { describe, expect, it } from "vitest";
import {
  diasDelTexto,
  entradaDelTexto,
  partesDelTexto,
  problemaDelTexto,
  resultadosDeParte,
  type LabEnTexto,
} from "./textos-de-laboratorio";

const texto = (partes: string[], mas: Partial<LabEnTexto> = {}): LabEnTexto => ({
  pendiente_id: "p",
  pedido: "Labs de control",
  para: null,
  anotado_en: "2026-12-24T18:00:00Z",
  por: "Persona Prueba",
  solo_foto: false,
  partes,
  fotos: [],
  ...mas,
});
const zona = "America/Mexico_City";
const o = {
  anotadoEn: "2026-12-24T18:00:00Z",
  ingresoEn: "2026-12-20T18:00:00Z",
  ahora: new Date("2026-12-26T18:00:00Z"),
  zona,
};
/** «glucosa=260» o «Troponina=0.8 ng/mL». */
const leido = (parte: string, pedido: string | null = null, foto = false) =>
  resultadosDeParte(parte, pedido, foto).map((r) =>
    r.clase === "fijo"
      ? `${r.clave}=${r.valor}`
      : `${r.otro.nombre}=${[r.otro.valor, r.otro.unidad].filter(Boolean).join(" ")}`,
  );

describe("lo que se propone de cada parte", () => {
  it.each<[string, string | null, string[]]>([
    ["Glucosa 260 mg/dL", null, ["glucosa=260"]],
    ["Hb 6.5", null, ["hb=6.5"]],
    ["Hb: 8,5 g/dL", null, ["hb=8.5"]],
    ["plaquetas 95000", null, ["plaquetas=95"]],
    ["Glucosa 260 Hb 8.5", null, ["hb=8.5", "glucosa=260"]],
    ["Troponina 0.8 ng/mL", null, ["Troponina=0.8 ng/mL"]],
    ["proBNP: 1450", null, ["proBNP=1450 pg/mL"]],
    ["Ferritina <5 ng/mL", null, ["Ferritina=<5 ng/mL"]],
    ["Glucosa capilar 260", null, ["Glucosa capilar=260 mg/dL"]],
    // Solo el número: el nombre es el de lo pedido.
    ["260 mg/dL", "Glucosa central", ["glucosa=260"]],
    ["0.8 ng/mL", "Troponina", ["Troponina=0.8 ng/mL"]],
    ["Negativo", "Prueba de embarazo", ["Prueba de embarazo=Negativo"]],
    // Lo que no se lee sin duda se queda vacío.
    ["Glucosa 14 mmol/L", null, ["glucosa="]],
    ["14 mmol/L", "Glucosa", ["glucosa="]],
    ["TP 12 seg 98%", null, ["tp="]],
  ])("%s (pidieron %s)", (parte, pedido, sale) => expect(leido(parte, pedido)).toEqual(sale));

  it("con pura foto, el renglón de lo pedido, vacío", () => {
    expect(leido("glucosa", null, true)).toEqual(["glucosa="]);
    expect(leido("Sodio", null, true)).toEqual(["Sodio=mEq/L"]);
    expect(leido("Laboratorio", null, true)).toEqual(["="]);
  });

  it("dice si trae más números de los que se proponen", () => {
    expect(partesDelTexto(texto(["Glucosa 260 proBNP 900"]))[0].masNumeros).toBe(true);
    expect(partesDelTexto(texto(["Glucosa 260 mg/dL"]))[0].masNumeros).toBe(false);
  });
});

describe("pasar", () => {
  it("con uno solo no hay nada más que confirmar; con varios, uno por uno", () => {
    expect(partesDelTexto(texto(["Hb 6.5"])).map((p) => p.confirmada)).toEqual([true]);
    const ps = partesDelTexto(texto(["Glucosa 260 mg/dL", "Hb 6.5", "proBNP 1450 pg/mL"]));
    expect(ps.map((p) => p.confirmada)).toEqual([false, false, false]);
    expect(problemaDelTexto(ps, "2026-12-24", o)).toBe("Confirma al menos un resultado");
    ps[0].confirmada = ps[2].confirmada = true;
    expect(problemaDelTexto(ps, "2026-12-24", o)).toBeNull();
    const e = entradaDelTexto(ps, "2026-12-24", o);
    expect(e.fijos).toEqual({ glucosa: 260, de: { glucosa: "Glucosa 260 mg/dL" } });
    expect(e.otros).toEqual([
      { nombre: "proBNP", valor: "1450", unidad: "pg/mL", de: "proBNP 1450 pg/mL" },
    ]);
  });

  it("el día se elige siempre y no es después de anotarlo", () => {
    const ps = partesDelTexto(texto(["Hb 6.5"]));
    expect(problemaDelTexto(ps, null, o)).toMatch(/Elige el día/);
    expect(problemaDelTexto(ps, "2026-12-25", o)).toMatch(/no puede ser después/);
    expect(diasDelTexto({ anotado_en: "2026-12-25T03:00:00Z" }, zona)).toEqual([
      "2026-12-24",
      "2026-12-23",
      "2026-12-22",
    ]);
  });

  it("no pierde nada: un número vacío o el mismo estudio dos veces se dicen", () => {
    const falta = partesDelTexto(texto(["Glucosa 14 mmol/L"]));
    expect(problemaDelTexto(falta, "2026-12-24", o)).toBe("Falta el número de Glucosa");
    const dos = partesDelTexto(texto(["Glucosa 260", "glucosa 180"])).map((p) => ({
      ...p,
      confirmada: true,
    }));
    expect(problemaDelTexto(dos, "2026-12-24", o)).toMatch(/dos veces/);
  });

  it("lo que se parece a uno que avisa se pregunta", () => {
    const qs = partesDelTexto(texto(["QS 260"]));
    expect(problemaDelTexto(qs, "2026-12-24", o)).toMatch(/qué resultado es «QS»/);
  });
});

describe("con hora, orina o capilar en la misma parte", () => {
  it("propone el número de la sangre y deja lo demás con su nombre", () => {
    const de = (t: string) =>
      resultadosDeParte(t, null).map((r) =>
        r.clase === "fijo" ? `${r.clave} ${r.valor}` : `${r.otro.nombre}=${r.otro.valor}`,
      );
    expect(de("Hb 8.5 a las 10:30")).toEqual(["hb 8.5"]);
    expect(de("Hb 7.9 LCR claro")).toEqual(["hb 7.9"]);
    expect(de("glucosa capilar 260")).toEqual(["glucosa capilar=260"]);
    expect(de("Hb 8.5 proBNP 1450")).toEqual(["hb "]);
  });
});
