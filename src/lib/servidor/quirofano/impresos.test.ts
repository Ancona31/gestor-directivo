import { describe, expect, it } from "vitest";
import { hashTokenCierre, tokenCierreValido } from "@/lib/datos/quirofano/token-cierre";
import { normalizarPedidoQuirofano } from "./impresos";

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

describe("token de cierre", () => {
  it("43 caracteres base64url; el hash es el sha256 como bytea de PostgREST", () => {
    const t = "A".repeat(43);
    expect(tokenCierreValido(t)).toBe(true);
    expect(tokenCierreValido("A".repeat(42))).toBe(false);
    expect(tokenCierreValido("A".repeat(42) + "/")).toBe(false);
    expect(hashTokenCierre("abc")).toBe(
      "\\xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
