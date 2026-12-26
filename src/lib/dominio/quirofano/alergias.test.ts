import { describe, expect, it } from "vitest";
import { alergiasDe, etiquetaAlergias, textosDeAlergias, type AlergiasQx } from "./alergias";

const paciente = (alergias: string[], sin = false) => ({ alergias, sin_alergias_conocidas: sin });

describe("las alergias de una cirugía", () => {
  it("dice cada estado con lo que hay en la base", () => {
    expect(alergiasDe({ internado: true, paciente: paciente(["Penicilina", "Látex"]) })).toEqual([
      "Penicilina",
      "Látex",
    ]);
    expect(alergiasDe({ internado: true, paciente: paciente([], true) })).toEqual([]);
    expect(alergiasDe({ internado: true, paciente: paciente([]) })).toBeNull();
    expect(alergiasDe({ internado: false, paciente: paciente([]) })).toBe("sin_dato");
    expect(alergiasDe({ internado: true, paciente: null })).toBe("no_leido");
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
