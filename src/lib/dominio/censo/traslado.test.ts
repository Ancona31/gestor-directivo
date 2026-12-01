import { describe, expect, it } from "vitest";
import {
  ETIQUETA_GRUPO,
  ETIQUETA_PENDIENTE,
  MOTIVOS_EN_EVOLUCION,
  motivoVigente,
  textoPendiente,
} from "./etiquetas";

describe("traslados a otra unidad (antes «envíos a tercer nivel»)", () => {
  it("las etiquetas visibles ya no dicen tercer nivel", () => {
    expect(ETIQUETA_GRUPO.tercer_nivel).toBe("Traslados a otra unidad");
    expect(ETIQUETA_PENDIENTE.envio_tercer_nivel).toBe("Traslado a otra unidad");
    expect(MOTIVOS_EN_EVOLUCION).toContain("Espera de traslado a otra unidad");
    expect(MOTIVOS_EN_EVOLUCION.join(" ")).not.toMatch(/tercer nivel/i);
  });

  it("el motivo guardado con el texto anterior se lee con el nuevo", () => {
    expect(motivoVigente("Espera de envío a tercer nivel")).toBe(
      "Espera de traslado a otra unidad",
    );
    expect(motivoVigente("Manejo médico")).toBe("Manejo médico");
    expect(motivoVigente(null)).toBeNull();
  });

  // Confirmado por el dueño (1 dic, cierre de Piso 3): los pendientes escritos antes del cambio de
  // nombre conservan su texto; son datos escritos, no etiquetas.
  it("los pendientes escritos antes conservan su texto («tercer nivel»)", () => {
    expect(textoPendiente({ tipo: "otro", descripcion: "Capturar folio de tercer nivel" })).toBe(
      "Capturar folio de tercer nivel",
    );
    expect(textoPendiente({ tipo: "lab_especial", descripcion: "Solicitud de tercer nivel" })).toBe(
      `${ETIQUETA_PENDIENTE.lab_especial}: Solicitud de tercer nivel`,
    );
  });
});
