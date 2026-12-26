import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CirugiaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import type { CirugiaMs, ItemColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { avisosNaranjas, faltaDe } from "./mesa/telefono/logica";
import { marcasDe } from "./mesa/util";
import { marcasChip } from "./mi-servicio/ChipMs";
import { marcasDeItem } from "./mi-servicio/telefono/logica";
import { etiquetaChip } from "./mi-servicio/telefono/Vistas";
import { marcasItem } from "./mi-servicio/util";

const FALTA = ["Falta elegir el material", "Laboratorios alterados en Piso"];
const protocolo = { completo: false, falta: FALTA, material: "sin_confirmar" };
const cirugia = {
  paciente: { nombre: "Paciente Ficticio", iniciales: "PF", edad: 40, nss: null },
  inicioMin: 420,
  finMin: 540,
  codigo: null,
  complemento: "",
  estadoChip: "programada",
  protocolo,
  protocoloIncompleto: FALTA,
  // La base manda el mismo aviso ya armado.
  avisos: ["Ya no está lista: falta elegir el material. Laboratorios alterados en Piso", "Otro"],
};
const enCola = {
  protocolo: { completo: false, falta: ["Falta hemoglobina", FALTA[1]] },
  labsAlterados: true,
} as unknown as ItemColaMs;

describe("lo que falta se dice una sola vez en pantalla", () => {
  it("en la mesa, sin repetir el aviso de la base", () => {
    const c = cirugia as unknown as CirugiaMesa;
    const aviso = "Ya no está lista: falta elegir el material. Laboratorios alterados en Piso";
    expect(marcasDe(c).textos).toEqual([aviso, "Material sin confirmar", "Otro"]);
    expect(avisosNaranjas(c)).toEqual([aviso, "Material sin confirmar", "Otro"]);
    expect(faltaDe(c)).toBe("Falta: Elegir el material. Laboratorios alterados en Piso");
  });

  it("en Mi servicio, en la computadora y en el teléfono", () => {
    const c = cirugia as unknown as CirugiaMs;
    expect(marcasChip(c).map((m) => m.texto)).toContain(
      "Protocolo incompleto: falta elegir el material. Laboratorios alterados en Piso",
    );
    expect(etiquetaChip(c)).toContain(
      " · falta elegir el material. Laboratorios alterados en Piso",
    );
  });

  it("en la cola, los laboratorios alterados solo llevan su propia marca", () => {
    expect(marcasItem(enCola)).toEqual(["Falta hemoglobina", "Laboratorios alterados"]);
    expect(marcasDeItem(enCola).map((m) => m.corto)).toEqual([
      "Falta hemoglobina",
      "Laboratorios alterados",
    ]);
  });

  it("nadie arma la lista por su cuenta", () => {
    const raiz = fileURLToPath(new URL(".", import.meta.url));
    const malos = readdirSync(raiz, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
      .filter((f) =>
        /(protocolo\.falta|protocoloIncompleto|faltaSinMaterial\(\w+\))\s*\.join\(/.test(
          readFileSync(`${raiz}/${f}`, "utf8"),
        ),
      );
    expect(malos).toEqual([]);
  });
});
