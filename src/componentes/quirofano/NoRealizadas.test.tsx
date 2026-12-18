import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CirugiaTablero } from "@/lib/dominio/quirofano/tablero/tipos";
import { LeyendaColores } from "./LeyendaColores";
import { DetalleNoRealizadas, FranjaNoRealizadas, tituloNoRealizadas } from "./NoRealizadas";

const base = (id: string, tipo: "suspendida" | "cancelada", inicioMin = 480): CirugiaTablero => ({
  id,
  salaId: "sala-1",
  fecha: "2026-12-18",
  inicioMin,
  duracionMin: 120,
  estado: tipo,
  origen: "externa",
  paciente: `Paciente ${id}`,
  edad: 50,
  nss: "9900000001",
  agregado: "1M1976OR",
  diagnostico: "Fractura",
  diagnosticoCie10: "S52.5",
  procedimiento: "Reducción abierta",
  procedimientoCie9: "79.32",
  cirujano: "Dr. Prueba",
  version: 1,
  noRealizada: {
    tipo,
    causa: tipo === "suspendida" ? "Material · falta de insumos" : "Negativa del paciente",
    detalle: null,
    queFalta: tipo === "suspendida" ? "Gasas" : null,
    quien: "Jefe Ortopedia",
    cuando: "18 dic 09:40",
    cirugiaId: `c-${id}`,
    reprogramable: tipo === "suspendida",
    delServicio: true,
  },
});
const nada = () => {};

describe("FranjaNoRealizadas (1139: atenuadas en su lugar)", () => {
  it("suspendida: su tipo, icono de pausa con su palabra y la palabra en la etiqueta", () => {
    const h = renderToStaticMarkup(
      <FranjaNoRealizadas lista={[base("a", "suspendida")]} alTocar={nada} />,
    );
    expect(h).toContain('data-no-realizada="suspendida"');
    expect(h).toContain('aria-label="Suspendida"');
    expect(h).toMatch(/aria-label="Suspendida: 08:00 a 10:00, Paciente a\. No ocupa el lugar/);
    expect(h).toContain("Paciente a");
    expect(h).not.toContain("+");
  });

  it("cancelada: su tipo (el nombre va tachado) y su palabra; con más, «+N» y «mixta»", () => {
    const h = renderToStaticMarkup(
      <FranjaNoRealizadas
        lista={[base("a", "cancelada"), base("b", "suspendida", 540)]}
        alTocar={nada}
      />,
    );
    expect(h).toContain('data-tipo-primera="cancelada"');
    expect(h).toContain('data-no-realizada="mixta"');
    expect(h).toContain('aria-label="Cancelada"');
    expect(h).toContain("+1");
    expect(h).toContain('data-cuantas="2"');
  });

  it("nunca se arrastra ni es una cirugía del tablero", () => {
    const h = renderToStaticMarkup(
      <FranjaNoRealizadas lista={[base("a", "suspendida")]} alTocar={nada} />,
    );
    expect(h).not.toContain("data-arrastre");
    expect(h).not.toContain('data-cirugia="');
  });

  it("el detalle: causa, qué falta, quién y cuándo; la cancelada tachada", () => {
    const h = renderToStaticMarkup(
      <DetalleNoRealizadas lista={[base("a", "suspendida"), base("b", "cancelada")]} salas={[]} />,
    );
    expect(h).toContain("Suspendida · Material · falta de insumos");
    expect(h).toContain("Falta: Gasas");
    expect(h).toContain("Jefe Ortopedia · 18 dic 09:40");
    expect(h).toContain("Cancelada · Negativa del paciente");
    expect(h).toContain('class="qx-tachado">Paciente b');
    expect(tituloNoRealizadas([base("a", "suspendida")]).titulo).toBe("Suspendida");
    expect(tituloNoRealizadas([base("a", "suspendida"), base("b", "cancelada")]).titulo).toBe(
      "2 que no se realizaron",
    );
  });
});

describe("LeyendaColores", () => {
  it("«Mi servicio» y el colegiado dicen suspendida, cancelada y libre", () => {
    for (const modo of ["servicio", "colegiado"] as const) {
      const h = renderToStaticMarkup(<LeyendaColores modo={modo} />);
      for (const k of ["operada", "suspendida", "cancelada", "libre"])
        expect(h).toContain(`data-leyenda="${k}"`);
    }
    expect(renderToStaticMarkup(<LeyendaColores modo="servicio" />)).toContain(
      "Programada de piso",
    );
  });
});
