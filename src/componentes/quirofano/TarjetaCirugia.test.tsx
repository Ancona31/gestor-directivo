import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CirugiaTablero } from "@/lib/dominio/quirofano/tablero/tipos";
import { TarjetaCirugia } from "./TarjetaCirugia";

const base: CirugiaTablero = {
  id: "prog-1",
  salaId: "sala-1",
  fecha: "2026-12-09",
  inicioMin: 480,
  duracionMin: 90,
  estado: "programada",
  origen: "piso",
  paciente: "Paciente Prueba Uno",
  edad: 50,
  nss: "9900000001",
  agregado: "1M1976OR",
  diagnostico: "Fractura de radio distal",
  diagnosticoCie10: "S52.5",
  procedimiento: "Reducción abierta con placa",
  procedimientoCie9: "79.32",
  cirujano: "Dr. Prueba",
  cama: "301",
  version: 1,
};
const nada = () => {};
const html = (c: Partial<CirugiaTablero>) =>
  renderToStaticMarkup(
    <TarjetaCirugia cirugia={{ ...base, ...c }} movible={false} alTocar={nada} />,
  );

describe("TarjetaCirugia (QC1: el color del evento es el de su estado)", () => {
  it("programada: azul de piso o turquesa de consulta externa, sin marca de resultado", () => {
    expect(html({})).toContain('data-tono-evento="piso"');
    expect(html({ origen: "externa", cama: undefined })).toContain('data-tono-evento="externa"');
    expect(html({})).not.toContain("data-resultado");
  });

  it("operada, suspendida y cancelada: su tono, su icono con palabra y la palabra en la etiqueta", () => {
    for (const [estado, tono, palabra] of [
      ["realizada", "operada", "Operada"],
      ["suspendida", "suspendida", "Suspendida"],
      ["cancelada", "cancelada", "Cancelada"],
    ] as const) {
      const h = html({ estado });
      expect(h).toContain(`data-tono-evento="${tono}"`);
      expect(h).toContain(`data-resultado="${tono}"`);
      expect(h).toContain(`aria-label="${palabra}"`);
      expect(h).toMatch(
        new RegExp(`aria-label="[^"]*Reducción abierta con placa\\. ${palabra}\\. Ver detalle"`),
      );
    }
  });

  it("colegiado: el evento por estado y el servicio en su chip con su color", () => {
    const colegiada = {
      servicioId: "s-gin",
      abreviatura: "GIN",
      servicio: "Ginecología",
      claro: "#b8186a",
      oscuro: "#ff86bd",
    };
    const prog = html({ colegiada });
    expect(prog).toContain('data-tono-evento="programada"');
    expect(prog).toContain('data-chip-servicio="GIN"');
    expect(prog).toContain("--qc-serv:light-dark(#b8186a, #ff86bd)");
    // El servicio ya no pinta el evento.
    expect(prog).not.toContain("--oc:");
    expect(html({ colegiada, estado: "propuesta" })).toContain('data-tono-evento="propuesta"');
    expect(html({ colegiada, estado: "autorizada" })).toContain('data-tono-evento="programada"');
    expect(html({ colegiada, estado: "realizada" })).toContain('data-tono-evento="operada"');
  });
});
