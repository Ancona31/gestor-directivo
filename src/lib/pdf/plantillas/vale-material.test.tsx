import { describe, expect, it } from "vitest";
import { folioDeVale, valeDe } from "@/lib/material/pedido";
import { renderizarPDF } from "../renderizar";
import { IDENTIDAD_DEMO, PIE_DEMO } from "./formatos/demo";
import { PlantillaValeMaterial } from "./vale-material";

const vale = (piezas: number) => {
  const v = valeDe({
    folio: 128,
    solicitada_en: "2026-12-23T16:20:00Z",
    paciente: "Ana Prueba",
    observaciones: "Prueba",
    opciones: [1, 2, 3].map((orden) => ({
      orden,
      nombre: "DHS",
      renglones: Array.from({ length: piezas }, (_, i) => ({
        tipo: "pieza",
        clave: "060.725.6609",
        nombre: `Placa ${i}`,
        cantidad: i ? null : 1,
      })),
    })),
  });
  if (!v) throw new Error("vale");
  return (
    <PlantillaValeMaterial
      vale={v}
      identidad={IDENTIDAD_DEMO}
      pedido="23/12/2026 10:20"
      firma="Dra. Prueba"
      pie={PIE_DEMO}
      marca="Argus"
    />
  );
};
const hojas = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

describe("vale de material", () => {
  it("tres opciones normales caben en una hoja; un pedido enorme sigue en otra", async () => {
    expect(folioDeVale(128)).toBe("M-000128");
    expect(hojas(await renderizarPDF(vale(6)))).toBe(1);
    expect(hojas(await renderizarPDF(vale(40)))).toBeGreaterThan(1);
  }, 30_000);
});
