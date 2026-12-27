import { describe, expect, it } from "vitest";
import { alergiasDe, etiquetaAlergias, textosDeAlergias, type AlergiasQx } from "./alergias";

const paciente = (alergias: string[], sin = false) => ({ alergias, sin_alergias_conocidas: sin });

const contestada = { internado: true, preguntaAbierta: false };

describe("las alergias de una cirugía", () => {
  it("con la pregunta abierta otra vez, lo de antes sale por confirmar, como en Piso", () => {
    const abierta = { internado: true, preguntaAbierta: true };
    const ninguna = alergiasDe({ ...abierta, paciente: paciente([], true) });
    expect(ninguna).toEqual({ porConfirmar: [] });
    expect(textosDeAlergias(ninguna)).toMatchObject({
      estado: "por-confirmar",
      titulo: "Por confirmar: Sin alergias conocidas",
    });
    expect(textosDeAlergias(ninguna).texto).not.toContain("Ya se preguntó");
    const una = alergiasDe({ ...abierta, paciente: paciente(["Penicilina"]) });
    expect(textosDeAlergias(una).estado).toBe("tiene");
    expect(etiquetaAlergias(una)).toBe("Alergia por confirmar: Penicilina");
    expect(alergiasDe({ ...abierta, paciente: paciente([]) })).toBeNull();
    // Internado y sin poder leer su pregunta: no se da por contestada.
    expect(alergiasDe({ internado: true, paciente: paciente([], true) })).toBe("no_leido");
  });

  it("dice cada estado con lo que hay en la base", () => {
    expect(alergiasDe({ ...contestada, paciente: paciente(["Penicilina", "Látex"]) })).toEqual([
      "Penicilina",
      "Látex",
    ]);
    expect(alergiasDe({ ...contestada, paciente: paciente([], true) })).toEqual([]);
    expect(alergiasDe({ ...contestada, paciente: paciente([]) })).toBeNull();
    expect(alergiasDe({ internado: false, paciente: paciente([]) })).toBe("sin_dato");
    expect(alergiasDe({ ...contestada, paciente: null })).toBe("no_leido");
  });

  it("sin internamiento, lo que ya se sabía de antes sí se dice", () => {
    expect(alergiasDe({ internado: false, paciente: paciente(["Sulfas"]) })).toEqual(["Sulfas"]);
    expect(alergiasDe({ internado: false, paciente: paciente([], true) })).toEqual([]);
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
