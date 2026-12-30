import { describe, expect, it } from "vitest";
import { normalizarPedidoQuirofano } from "./impresos";
import { esTokenConForma } from "./qr";

const ID = "8b0a3c3e-1f2a-4b5c-9d6e-7f8091a2b3c4";

describe("pedido de api/quirofano/pdf (listas cerradas)", () => {
  it("acepta hoja del día y hojas quirúrgicas con su fecha", () => {
    expect(normalizarPedidoQuirofano({ tipo: "hoja_dia", fecha: "2026-12-11" })).toEqual({
      tipo: "hoja_dia",
      fecha: "2026-12-11",
      programaciones: null,
      clave: null,
    });
    expect(
      normalizarPedidoQuirofano({
        tipo: "hoja_quirurgica",
        fecha: "2026-12-11",
        programaciones: [ID, ID],
        clave: ID,
      }),
    ).toEqual({ tipo: "hoja_quirurgica", fecha: "2026-12-11", programaciones: [ID], clave: ID });
  });
  it("el comprobante del paciente, por su solicitud (1491)", () => {
    const tipo = "comprobante";
    expect(normalizarPedidoQuirofano({ tipo, solicitud: ID })).toEqual({ tipo, solicitud: ID });
    for (const solicitud of [undefined, null, "", "otra", [ID]])
      expect(normalizarPedidoQuirofano({ tipo, solicitud })).toBeNull();
  });
  it("programación oficial: uno o varios días, o una versión de un solo día", () => {
    const tipo = "programacion_oficial";
    expect(normalizarPedidoQuirofano({ tipo, dias: "2027-01-17,2027-01-16", ver: "1" })).toEqual({
      tipo,
      dias: ["2027-01-16", "2027-01-17"],
      version: null,
      ver: true,
    });
    expect(normalizarPedidoQuirofano({ tipo, dias: ["2027-01-14"], version: "2" })).toEqual({
      tipo,
      dias: ["2027-01-14"],
      version: 2,
      ver: false,
    });
    for (const x of [
      {},
      { dias: "14/01/2027" },
      { dias: "" },
      { dias: "2027-01-14", version: "0" },
      { dias: "2027-01-14,2027-01-15", version: "1" },
      { dias: Array(21).fill("2027-01-14") },
    ])
      expect(normalizarPedidoQuirofano({ tipo, ...x })).toBeNull();
  });
  it("rechaza lo que no está en la lista (tipo, fecha, ids, servicio)", () => {
    for (const x of [
      null,
      [],
      { tipo: "acta", fecha: "2026-12-11" },
      { tipo: "hoja_dia", fecha: "11/12/2026" },
      { tipo: "hoja_dia", fecha: "2026-12-11", programaciones: [ID] },
      { tipo: "hoja_quirurgica", fecha: "2026-12-11", programaciones: ["x"] },
      { tipo: "hoja_quirurgica", fecha: "2026-12-11", programaciones: [] },
    ])
      expect(normalizarPedidoQuirofano(x)).toBeNull();
    // Lo que no es del pedido se ignora: el servicio y la unidad salen de la sesión.
    expect(
      normalizarPedidoQuirofano({ tipo: "hoja_dia", fecha: "2026-12-11", servicio_id: ID }),
    ).not.toHaveProperty("servicio_id");
  });
});

describe("paquete de urgencia por la misma ruta (I4)", () => {
  it("solo con el id de la cirugía; nada de fecha, servicio ni unidad", () => {
    expect(normalizarPedidoQuirofano({ tipo: "paquete_urgencia", cirugia: ID })).toEqual({
      tipo: "paquete_urgencia",
      cirugia: ID,
    });
    expect(
      normalizarPedidoQuirofano({ tipo: "paquete_urgencia", cirugia: ID, unidad_id: ID }),
    ).not.toHaveProperty("unidad_id");
    for (const x of [
      { tipo: "paquete_urgencia" },
      { tipo: "paquete_urgencia", cirugia: "x" },
      { tipo: "paquete_urgencia", fecha: "2026-12-11" },
    ])
      expect(normalizarPedidoQuirofano(x)).toBeNull();
  });
});

describe("reimprimir la hoja de una cirugía (0966)", () => {
  it("solo con el id de la cirugía; sin fecha ni programaciones", () => {
    expect(normalizarPedidoQuirofano({ tipo: "hoja_quirurgica", cirugia: ID })).toEqual({
      tipo: "hoja_de_cirugia",
      cirugia: ID,
    });
    for (const x of [
      { tipo: "hoja_quirurgica", cirugia: "x" },
      { tipo: "hoja_quirurgica", cirugia: ID, fecha: "2026-12-11" },
      { tipo: "hoja_quirurgica", cirugia: ID, programaciones: [ID] },
      { tipo: "hoja_dia", cirugia: ID },
    ])
      expect(normalizarPedidoQuirofano(x)).toBeNull();
  });
});

describe("QR de la hoja", () => {
  it("el de la cirugía (64 hex) y los impresos antes (43 base64url) tienen forma de QR", () => {
    expect(esTokenConForma("0123456789abcdef".repeat(4))).toBe(true);
    expect(esTokenConForma("A".repeat(42) + "_")).toBe(true);
    expect(esTokenConForma("A".repeat(42) + "/")).toBe(false);
  });
});
