import { describe, expect, it } from "vitest";
import {
  agregarPieza,
  borradorDePedido,
  cambiarPieza,
  cargaDePedido,
  conSuTerminacion,
  diferenciaConLoMandado,
  opcionAMedida,
  otraMedida,
  pedidoDe,
  piezaRepetida,
} from "./pedido";
import { grupoDisponibleDe } from "./contratos";
import { claveCompleta, terminacionesDe, terminacionEscrita } from "./terminaciones";
import {
  agregarUsada,
  borradorDeUsado,
  cargaDeUsado,
  conUnica,
  elegirTerminacion,
  faltaDeUsado,
  materialUsadoDe,
} from "./usado";

const DOS = "060.725.1642";
const UNA = "060.725.1741";
const filas = [
  { clave: DOS, terminacion: ".00.01", descripcion: "Con tope" },
  { clave: DOS, terminacion: ".00.02", descripcion: null },
  { clave: UNA, terminacion: ".01", descripcion: null },
];
const t = terminacionesDe(filas);

describe("terminaciones de una clave (1458)", () => {
  it.each([
    ["060.725.5338.00.01", ".00.01"],
    ["060 · 725", ""],
    ["060-725-5338-01", ".01"],
    ["060 725 5338 00 02", ".00.02"],
    ["060.725.5338", ""],
  ])("%s → «%s»", (escrita, terminacion) => {
    expect(terminacionEscrita(escrita)).toBe(terminacion);
  });

  it("al pedir: la única se pone sola; entre varias se elige, y se puede pedir sin elegir", () => {
    let o = agregarPieza(opcionAMedida(), { clave: DOS, nombreCorto: "Placa" });
    o = agregarPieza(o, { clave: UNA, nombreCorto: "Otra placa" });
    const manda = (x: typeof o) =>
      cargaDePedido(
        conSuTerminacion({ opciones: [x], observaciones: "" }, t),
      ).opciones[0].renglones.map((r) => ("clave" in r ? claveCompleta(r) : ""));
    expect(manda(o)).toEqual([DOS, `${UNA}.01`]);

    o = cambiarPieza(o, o.piezas[0].uid, { terminacion: ".00.01" });
    const otra = otraMedida(o, o.piezas[0].uid);
    expect(piezaRepetida(otra.opcion)).toBeNull();
    o = cambiarPieza(otra.opcion, otra.uid, { terminacion: ".00.02" });
    expect(piezaRepetida(o)).toBeNull();
    expect(manda(o)).toEqual([`${DOS}.00.01`, `${DOS}.00.02`, `${UNA}.01`]);
    o = cambiarPieza(o, otra.uid, { terminacion: ".00.01" });
    expect(piezaRepetida(o)?.clave).toBe(DOS);
  });

  it("lo ya pedido sin terminación no cambia solo, y lo pedido con una sí se distingue", () => {
    const pedido = (terminacion: string) =>
      pedidoDe({
        opciones: [
          {
            id: "o",
            nombre: "x",
            renglones: [{ tipo: "pieza", clave: UNA, terminacion, nombre: "P" }],
          },
        ],
      });
    const carga = cargaDePedido(conSuTerminacion(borradorDePedido(pedido("")), t));
    expect(diferenciaConLoMandado(pedido(""), carga)).toBeNull();
    expect(diferenciaConLoMandado(pedido(".01"), carga)).toBe("opciones");
  });

  it("lo usado: cada una es su pieza; sin elegir entre varias, falta decirlo", () => {
    const v = materialUsadoDe({
      terminaciones: filas,
      opciones: [
        {
          id: "o",
          nombre: "x",
          piezas: [
            { clave: DOS, nombre: "Placa" },
            { clave: UNA, nombre: "Otra" },
          ],
        },
      ],
    });
    let b = borradorDeUsado(v);
    expect(b.piezas.map(claveCompleta)).toEqual([DOS, `${UNA}.01`]);
    b = { ...b, piezas: b.piezas.map((p) => ({ ...p, usada: true, cantidad: 1 })) };
    expect(faltaDeUsado(b, v.terminaciones)).toEqual(["terminación de Placa"]);
    b = elegirTerminacion(b, b.piezas[0].uid, ".00.01");
    expect(faltaDeUsado(b, v.terminaciones)).toEqual([]);
    // La otra se agrega aparte, y no se puede volver la misma.
    b = agregarUsada(b, conUnica({ ...v.opciones[0].piezas[0] }, v.terminaciones));
    expect(elegirTerminacion(b, b.piezas[2].uid, ".00.01")).toBe(b);
    b = elegirTerminacion(b, b.piezas[2].uid, ".00.02");
    expect(cargaDeUsado(b).renglones.map(claveCompleta)).toEqual([
      `${DOS}.00.01`,
      `${UNA}.01`,
      `${DOS}.00.02`,
    ]);
  });

  it("lo que ya se anotó sin terminación se abre igual, sin otra pieza de más", () => {
    const v = materialUsadoDe({
      version: 1,
      opcion_id: "o",
      terminaciones: filas,
      renglones: [{ clave: UNA, nombre: "Otra", cantidad: 1 }],
      opciones: [{ id: "o", nombre: "x", piezas: [{ clave: UNA, nombre: "Otra" }] }],
    });
    expect(borradorDeUsado(v).piezas.map(claveCompleta)).toEqual([UNA]);
  });

  it("un grupo para otro contrato lleva todas; en la lista, la clave sale una vez", () => {
    const g = grupoDisponibleDe({ nombre: "Placas", claves: filas });
    expect(g.claves.map((c) => c.clave)).toEqual([DOS, UNA]);
    expect(g.completas).toEqual([`${DOS}.00.01`, `${DOS}.00.02`, `${UNA}.01`]);
  });
});
