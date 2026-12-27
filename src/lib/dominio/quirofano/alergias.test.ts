import { describe, expect, it } from "vitest";
import {
  alergiasDe,
  etiquetaAlergias,
  textosDeAlergias,
  type AlergiasQx,
  type InternamientoConPregunta,
} from "./alergias";

type Pregunta = InternamientoConPregunta["pendientes"][number];
const abierta: Pregunta = { estado: "abierto", cerrado_en: null };
const resuelta = (cerrado_en: string): Pregunta => ({ estado: "resuelto", cerrado_en });
const estancia = (x: Partial<InternamientoConPregunta> = {}): InternamientoConPregunta => ({
  id: "e",
  creado_en: "2026-12-20T18:00:00Z",
  egreso_en: null,
  invalidada_en: null,
  pendientes: [],
  ...x,
});
const egresada = (x: Partial<InternamientoConPregunta> = {}) =>
  estancia({
    id: "vieja",
    creado_en: "2026-11-04T03:00:00Z",
    egreso_en: "2026-11-09T18:00:00Z",
    ...x,
  });
const paciente = (
  alergias: string[],
  sin = false,
  estancias: InternamientoConPregunta[] | null = [estancia()],
) => ({
  alergias,
  sin_alergias_conocidas: sin,
  estancias,
  unidades: { zona_horaria: "America/Tijuana" },
});
const de = (...x: Parameters<typeof paciente>) => alergiasDe({ paciente: paciente(...x) });

describe("las alergias de una cirugía", () => {
  it("dice cada estado con lo que hay en la base", () => {
    expect(de(["Penicilina", "Látex"])).toEqual(["Penicilina", "Látex"]);
    expect(de([], true)).toEqual([]);
    expect(de([])).toBeNull();
    expect(de([], false, [])).toBe("sin_dato");
    expect(alergiasDe({ paciente: null })).toBe("no_leido");
    expect(de([], true, null)).toBe("no_leido");
  });

  it("con la pregunta abierta otra vez, lo de antes sale por confirmar, como en Piso", () => {
    const aqui = [
      egresada({ pendientes: [resuelta("2026-11-04T03:00:00Z")] }),
      estancia({ pendientes: [abierta] }),
    ];
    const ninguna = de([], true, aqui);
    // Las 3:00 UTC del 4 son las 19:00 del 3 en la zona del hospital.
    expect(ninguna).toEqual({ porConfirmar: [], internado: true, el: "2026-11-03" });
    expect(textosDeAlergias(ninguna)).toEqual({
      estado: "por-confirmar",
      titulo: "Por confirmar: Sin alergias conocidas",
      texto:
        "Se preguntó por última vez el 3 de noviembre de 2026. Falta confirmarlo en Piso, en su ficha.",
    });
    const una = de(["Penicilina"], false, aqui);
    expect(textosDeAlergias(una).estado).toBe("tiene");
    expect(etiquetaAlergias(una)).toBe("Alergia por confirmar: Penicilina");
    expect(de([], false, aqui)).toBeNull();
  });

  it("sin internamiento, un «sin alergias» de antes está por confirmar; las anotadas se ven", () => {
    const antes = [egresada({ pendientes: [resuelta("2026-11-06T18:00:00Z")] })];
    const ninguna = de([], true, antes);
    expect(ninguna).toEqual({ porConfirmar: [], internado: false, el: "2026-11-06" });
    expect(textosDeAlergias(ninguna).texto).toBe(
      "Se preguntó por última vez el 6 de noviembre de 2026. Falta confirmarlo al internarse.",
    );
    expect(de(["Sulfas"], false, antes)).toEqual(["Sulfas"]);
    // Sin saber cuándo, no se inventa la fecha.
    expect(textosDeAlergias(de([], true, [])).texto).toMatch(/^Se preguntó antes\./);
    // Un ingreso sin su pregunta pudo solo traer lo de antes: su día no es el día en que se preguntó.
    expect(de([], true, [egresada()])).toEqual({ porConfirmar: [], internado: false });
    const despues = estancia({ id: "otra", egreso_en: "2026-12-21T18:00:00Z" });
    expect(de([], true, [...antes, despues])).toEqual({ porConfirmar: [], internado: false });
    // Un internamiento anulado no cuenta.
    expect(de([], true, [estancia({ invalidada_en: "2026-12-21T00:00:00Z" })])).toEqual({
      porConfirmar: [],
      internado: false,
    });
  });

  it("la ya operada conserva lo que se contestó en su internamiento", () => {
    const p = paciente([], true, [egresada()]);
    expect(alergiasDe({ paciente: p, operadaEn: "vieja" })).toEqual([]);
    expect(alergiasDe({ paciente: p, operadaEn: null })).toMatchObject({ porConfirmar: [] });
    // Si egresó sin contestar su pregunta, ahí no se preguntó nada.
    const cancelada: Pregunta = { estado: "cancelado", cerrado_en: "2026-11-09T18:00:00Z" };
    const sin = (...pendientes: Pregunta[]) =>
      alergiasDe({ paciente: paciente([], true, [egresada({ pendientes })]), operadaEn: "vieja" });
    expect(sin(cancelada)).toEqual({ porConfirmar: [], internado: false });
    expect(sin(resuelta("2026-11-05T18:00:00Z"), cancelada)).toMatchObject({ porConfirmar: [] });
    expect(sin(cancelada, resuelta("2026-11-10T18:00:00Z"))).toEqual([]);
  });

  it("solo «Sin alergias conocidas» puede leerse como que no tiene", () => {
    const dudosas: AlergiasQx[] = [null, "sin_dato", "no_leido"];
    for (const a of dudosas) {
      const t = textosDeAlergias(a);
      expect(t.estado).not.toBe("ninguna");
      expect(t.titulo).not.toMatch(/^sin alergias/i);
      expect(t.texto).toMatch(/Nadie lo ha contestado|No quiere decir que no tenga/);
    }
    expect(textosDeAlergias([])).toMatchObject({
      estado: "ninguna",
      titulo: "Sin alergias conocidas",
    });
  });

  it("la etiqueta las dice todas; la de otro servicio no dice nada", () => {
    expect(etiquetaAlergias(["Penicilina", "Metamizol", "Látex"])).toBe(
      "Alergia: Penicilina, Metamizol, Látex",
    );
    expect(etiquetaAlergias(null)).toBe("Alergias sin preguntar");
    expect(etiquetaAlergias("no_leido")).toBe("Alergias: no se pudieron leer");
    expect(etiquetaAlergias(undefined)).toBeNull();
  });
});
