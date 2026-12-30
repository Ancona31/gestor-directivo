import { describe, expect, it } from "vitest";
import { esDirecta, esLaQueLlega, textoOtraCirugia, textoSinProtocolo } from "./directo";

const directa = { motivo: null, quien: "Dra. Ficticia", falta: ["Falta VPO", "Falta VPA"] };
const marcada = { motivo: "Indicación médica", quien: "Dra. Ficticia", falta: ["Falta VPO"] };

describe("«Programar sin protocolo quirúrgico» en la cola", () => {
  it("se distingue de «Sin protocolo completo», que sí lleva motivo", () => {
    expect([directa, marcada, null].map((sinProtocolo) => esDirecta({ sinProtocolo }))).toEqual([
      true,
      false,
      false,
    ]);
  });
  it("dice quién y qué faltaba, sin motivo", () => {
    expect(textoSinProtocolo(directa)).toBe(
      "Se programa sin protocolo completo, por decisión de Dra. Ficticia. Faltaba: Falta VPO · Falta VPA.",
    );
    expect(textoSinProtocolo(marcada)).toBe(
      "Se programa sin protocolo completo: Indicación médica",
    );
  });
  it("la suspendida se encuentra por su cirugía y por su paciente", () => {
    const i = { ref: { tipo: "cirugia" as const, id: "aa" }, estanciaId: "bb" };
    expect(["AA", "bb", "cc"].map((id) => esLaQueLlega(i, id))).toEqual([true, true, false]);
    expect(esLaQueLlega({ ref: i.ref }, "bb")).toBe(false);
  });
  it("dice que es otra cirugía solo si ya se operó en este internamiento", () => {
    expect(
      [undefined, 0, 1, 2, 5].map((cirugiasPrevias) => textoOtraCirugia({ cirugiasPrevias })),
    ).toEqual([null, null, "Segunda cirugía", "Tercera cirugía", "6.ª cirugía"]);
  });
});
