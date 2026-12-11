import { describe, expect, it } from "vitest";
import { normalizarPedidoQuirofano } from "./impresos";
import { esTokenConForma, huellaToken } from "./qr";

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

describe("token de cierre", () => {
  it("el de la hoja (43 caracteres base64url) lo canjea el QR de Q3B; el hash es el sha256 como bytea", () => {
    expect(esTokenConForma("A".repeat(42) + "_")).toBe(true);
    expect(esTokenConForma("A".repeat(42) + "/")).toBe(false);
    expect(huellaToken("abc")).toBe(
      "\\xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
