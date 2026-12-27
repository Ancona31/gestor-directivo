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
import { elementoDe, terminacionesDelDueno } from "./cotejo";
import { grupoDisponibleDe } from "./contratos";
import {
  claveCompleta,
  faltaTerminacion,
  terminacionesDe,
  terminacionEscrita,
  unicaDe,
} from "./terminaciones";
import {
  agregarUsada,
  borradorDeUsado,
  cambiarUsada,
  cargaDeUsado,
  conUnica,
  elegirOpcion,
  elegirTerminacion,
  faltaDeUsado,
  materialUsadoDe,
  paraAgregar,
  yaAgregada,
} from "./usado";

const DOS = "060.725.1642";
const UNA = "060.725.1741";
const filas = [
  { clave: DOS, terminacion: ".00.01", descripcion: "Con tope" },
  { clave: DOS, terminacion: ".00.02", descripcion: null },
  { clave: UNA, terminacion: ".01", descripcion: null },
];
const t = terminacionesDe(filas);

describe("terminaciones de una clave (1422)", () => {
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

  it("cambiar de opción o volver a abrir conserva lo anotado con su terminación", () => {
    const placa = { clave: DOS, nombre: "Placa", pedida: 3 };
    const opciones = [
      { id: "a", nombre: "A", piezas: [placa] },
      { id: "b", nombre: "B", piezas: [placa] },
      { id: "c", nombre: "C", piezas: [{ ...placa, terminacion: ".00.01", pedida: 1 }] },
    ];
    const v = materialUsadoDe({ terminaciones: filas, opciones });
    let b = elegirOpcion({ opcionId: null, noSeUso: false, piezas: [] }, v.opciones[0]);
    b = cambiarUsada(b, b.piezas[0].uid, { usada: true, cantidad: 3 });
    b = elegirTerminacion(b, b.piezas[0].uid, ".00.02");
    const anotado = (x: typeof b) =>
      x.piezas.map((p) => [p.terminacion, p.usada, p.usada ? p.cantidad : null]);
    expect(anotado(elegirOpcion(b, v.opciones[1]))).toEqual([[".00.02", true, 3]]);
    // La otra opción pidió otra: las dos a la vista, y la usada no se pierde.
    expect(anotado(elegirOpcion(b, v.opciones[2]))).toEqual([
      [".00.01", false, null],
      [".00.02", true, 3],
    ]);
    const guardado = materialUsadoDe({
      version: 1,
      opcion_id: "a",
      terminaciones: filas,
      opciones,
      renglones: [{ clave: DOS, terminacion: ".00.02", nombre: "Placa", cantidad: 3 }],
    });
    expect(anotado(borradorDeUsado(guardado))).toEqual([[".00.02", true, 3]]);
  });

  it("la clave sola junto a otra con terminación también se elige", () => {
    const conSola = terminacionesDe([
      { clave: DOS, terminacion: "", descripcion: null },
      { clave: DOS, terminacion: ".00.01", descripcion: null },
    ]);
    expect(unicaDe(conSola, DOS)).toBe("");
    expect(faltaTerminacion(conSola[DOS], "")).toBe(false);
    expect(faltaTerminacion(t[DOS], "")).toBe(true);
    expect(faltaTerminacion(t[UNA], "")).toBe(false);
    expect(faltaTerminacion(t[UNA], ".02")).toBe(true);
    expect(faltaTerminacion([], ".02")).toBe(false);
    const pieza = {
      clave: DOS,
      terminacion: "",
      nombre: "Placa",
      medida: null,
      pide: null,
      min: null,
      max: null,
    };
    let b = agregarUsada({ opcionId: null, noSeUso: false, piezas: [] }, pieza);
    expect(yaAgregada(b, b.piezas[0], conSola)).toBe(false);
    b = agregarUsada(b, paraAgregar(b, pieza, conSola));
    expect(b.piezas.map((p) => p.terminacion)).toEqual(["", ".00.01"]);
    expect(yaAgregada(b, b.piezas[0], conSola)).toBe(true);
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

  it("al pasar una clave de otro proveedor se dice cuál terminación deja de traerse", () => {
    const de = (terminaciones: string[], trae: string[]) =>
      terminacionesDelDueno(
        elementoDe({ dueno: { empresa: "Empresa A", grupo: "G", terminaciones, trae } }).dueno!,
      );
    expect(de([""], [""])).toBe("");
    expect(de([".00.01"], [".00.02"])).toContain(
      "Empresa A trae .00.01; este Excel, .00.02. Todas",
    );
    expect(de([".00.01"], [".00.02"])).toContain("deja de traerla y nadie traerá .00.01.");
    expect(de([".00.01"], [".00.01", ".00.02"])).toContain("Empresa A deja de traerla. ");
  });
});
