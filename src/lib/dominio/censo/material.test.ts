import { describe, expect, it } from "vitest";
import type { SolicitudPendiente } from "./ciclo";
import {
  abreMaterial,
  esperaQueLlegue,
  llevaMaterial,
  materialEscrito,
  textoMaterialGuardado,
} from "./material";
import { textoPendiente } from "./etiquetas";
import { detalleSolicitud } from "./ciclo";
import { MOTIVOS_DETENCION } from "./recomendaciones";

const solicitud: SolicitudPendiente = {
  modo: "impresa",
  folio: 5,
  formato: "material",
  formatoEmitidoId: "f1",
  desde: "2026-12-01T12:00:00Z",
  por: null,
};
const mat = (descripcion: string | null = null, s: SolicitudPendiente | null = null) => ({
  tipo: "material_osteosintesis" as const,
  descripcion,
  solicitud: s,
});

describe("qué abre cada pendiente", () => {
  it("el de material abre el panel; el de antes, ya solicitado, se cierra como siempre", () => {
    expect(abreMaterial(mat())).toBe(true);
    expect(abreMaterial(mat("Placa DCP"))).toBe(true);
    expect(abreMaterial(mat(null, solicitud))).toBe(false);
  });
  it("los demás siguen con lo suyo", () => {
    for (const tipo of ["vpo", "labs_prequirurgicos", "transfundir", "donadores", "otro"] as const)
      expect(abreMaterial({ tipo }), tipo).toBe(false);
  });
});

describe("«Material no disponible»: elegir y luego confirmar que llegó (0451, 1295)", () => {
  const sinHoja: SolicitudPendiente = {
    ...solicitud,
    modo: "sin_imprimir",
    folio: null,
    formatoEmitidoId: null,
    por: { id: "c1", nombre: "Res Uno Prueba", grado: "R2" },
  };
  it("cada paso se lee distinto y nunca es los dos", () => {
    expect(textoPendiente(mat())).toBe("Elegir material de osteosíntesis");
    const espera = { ...mat("DHS", sinHoja), datos: { confirma_llegada: true } };
    expect(textoPendiente(espera)).toBe("Confirmar que llegó el material");
    for (const p of [mat(), espera]) expect(abreMaterial(p)).toBe(!esperaQueLlegue(p));
    expect(esperaQueLlegue({ tipo: "vpo", solicitud: sinHoja })).toBe(false);
  });
  it("debajo dice que ya se eligió; el vale de antes conserva su folio", () => {
    expect(detalleSolicitud(sinHoja, "material_osteosintesis")).toBe("Material guardado · R2 Uno");
    expect(detalleSolicitud(sinHoja, "ecg")).toBe("Entregada sin hoja de Argus · R2 Uno");
    expect(detalleSolicitud(solicitud, "material_osteosintesis")).toContain("folio 000005");
  });
  it("cerrados, en el historial no se confunden", () => {
    expect(textoPendiente({ ...mat(), resultado: { material: { folio: 5 } } })).toBe(
      "Elegir material de osteosíntesis",
    );
    expect(textoPendiente({ ...mat("DHS"), resultado: { llegada: true } })).toBe(
      "Confirmar que llegó el material",
    );
  });
  it("al detener ya no promete el vale", () => {
    expect(MOTIVOS_DETENCION.find((m) => m.motivo === "material")?.sub).toBe(
      "Sigue en Listos · se elige, si falta, y se confirma que llegó",
    );
  });
});

describe("«Se había pedido escrito: …»", () => {
  it("junta lo de todos los abiertos, sin repetir; un solo pedido por paciente", () => {
    expect(materialEscrito([mat(" Placa DCP "), mat("Clavo"), mat("Placa DCP"), mat()])).toBe(
      "Placa DCP · Clavo",
    );
  });
  it("sin texto, o ya solicitado, nada", () => {
    expect(materialEscrito([mat(), mat("  "), mat("Vale viejo", solicitud)])).toBeNull();
    expect(materialEscrito([{ tipo: "otro", descripcion: "Llamar" }])).toBeNull();
  });
});

it("lo hecho: el folio solo cuando se imprimió", () => {
  expect(textoMaterialGuardado({ folio: 5, impresoEn: null })).toBe("Material guardado");
  expect(textoMaterialGuardado({ folio: 5, impresoEn: "2026-12-23T12:00:00Z" })).toBe(
    "Vale impreso · M-000005",
  );
});

describe("el bloque de la tarjeta", () => {
  const nada = { pendientes: [], hechos: [], enProtocolo: false, operado: false };
  const m = { tipo: "material_osteosintesis" as const };
  it("con pendiente, con material ya elegido o camino a cirugía", () => {
    expect(llevaMaterial(nada)).toBe(false);
    expect(llevaMaterial({ ...nada, pendientes: [m] })).toBe(true);
    expect(llevaMaterial({ ...nada, operado: true, hechos: [{ ...m, estado: "resuelto" }] })).toBe(
      true,
    );
    expect(llevaMaterial({ ...nada, enProtocolo: true })).toBe(true);
  });
  it("lo que no aplicó no cuenta, ni el operado que nunca lo tuvo", () => {
    expect(llevaMaterial({ ...nada, hechos: [{ ...m, estado: "cancelado" }] })).toBe(false);
    expect(llevaMaterial({ ...nada, enProtocolo: true, operado: true })).toBe(false);
  });
  describe("lo que dice su cirugía (la externa lo pidió antes de internarse: no hay pendiente)", () => {
    const hecha = (material: boolean) => ({
      ...nada,
      operado: true,
      paciente: {
        cirugia: { estado: "realizada" },
        quirofano: { operaciones: [{ material }], programacion: null, suspension: null },
      },
    });
    it("ya operada y lo requería: se enseña", () => {
      expect(llevaMaterial(hecha(true))).toBe(true);
    });
    it("se operó sin requerirlo (la resección de un ganglión): no", () => {
      expect(llevaMaterial(hecha(false))).toBe(false);
    });
    it("llegó operado de otro lado: no", () => {
      expect(llevaMaterial({ ...nada, operado: true, paciente: { cirugia: null } })).toBe(false);
    });
    it("con una cirugía por hacer, también tras otra ya hecha: sí", () => {
      for (const estado of ["en_cola", "programada", "suspendida"])
        expect(llevaMaterial({ ...nada, paciente: { cirugia: { estado } } }), estado).toBe(true);
      const { cirugia, quirofano } = hecha(false).paciente;
      for (const otra of [{ programacion: {} }, { suspension: { tipo: "suspendida" } }])
        expect(
          llevaMaterial({
            ...hecha(false),
            paciente: { cirugia, quirofano: { ...quirofano, ...otra } },
          }),
        ).toBe(true);
      const cancelada = { ...quirofano, suspension: { tipo: "cancelada" } };
      expect(llevaMaterial({ ...hecha(false), paciente: { cirugia, quirofano: cancelada } })).toBe(
        false,
      );
    });
  });
});
