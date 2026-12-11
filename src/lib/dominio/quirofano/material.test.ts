import { describe, expect, it } from "vitest";
import {
  agregarPieza,
  borradorDePedido,
  cantidadDeTexto,
  cargaPedido,
  detalleRenglon,
  faltasPedido,
  leerPedido,
  opcionAMedida,
  opcionDeSistema,
  ordenarSugeridos,
  pedidoVacio,
  resumenPedido,
  textoEstadoPedido,
  type SistemaDetalle,
  type SistemaResumen,
} from "./material";

const DHS: SistemaDetalle = {
  id: "s1",
  nombre: "DHS",
  region: "cadera",
  renglones: [
    { tipo: "pieza", clave: "060.725.1642", nombre: "Placa DHS", principal: true, opcional: false },
    {
      tipo: "juego",
      juegoId: "j1",
      nombre: "Tornillería 4.5",
      claves: [{ clave: "060.899.0305", nombre: "Cortical 4.5" }],
      opcional: false,
    },
    {
      tipo: "pieza",
      clave: "060.725.1741",
      nombre: "Tornillo antirrotatorio",
      principal: false,
      opcional: true,
    },
  ],
};

describe("opciones del pedido", () => {
  it("un sistema llega con lo principal prendido y lo opcional apagado, sin cantidades", () => {
    const o = opcionDeSistema(DHS);
    expect(o.sistemaId).toBe("s1");
    expect(o.renglones.map((r) => r.prendida)).toEqual([true, true, false]);
    expect(o.renglones[0]).toMatchObject({ cantidad: null, complemento: "" });
  });

  it("a medida empieza vacía; una pieza suelta se agrega prendida y no se repite", () => {
    let o = opcionAMedida();
    expect(o.nombre).toBe("Material a medida");
    const placa = { clave: "060.725.1642", nombre: "Placa DCP 3.5", descripcion: "Placa" };
    o = agregarPieza(o, placa);
    o = agregarPieza(o, placa);
    expect(o.renglones).toHaveLength(1);
    expect(o.renglones[0].prendida).toBe(true);
  });

  it("«¿Cuántas vas a ocupar?» va de 1 a 99 o vacía", () => {
    expect(cantidadDeTexto("3")).toBe(3);
    expect(cantidadDeTexto("")).toBeNull();
    expect(cantidadDeTexto("0")).toBeNull();
    expect(cantidadDeTexto("150")).toBe(15);
  });
});

describe("lo que falta y lo que se manda", () => {
  it("sin opciones o con una opción sin piezas, no se guarda", () => {
    expect(faltasPedido(pedidoVacio())).toEqual(["Elige al menos la primera opción"]);
    expect(faltasPedido({ opciones: [opcionAMedida()], observaciones: "" })).toEqual([
      "Primera opción: elige al menos una pieza",
    ]);
  });

  it("solo lo prendido; complemento y observaciones limpios; nunca proveedor ni precio", () => {
    const o = opcionDeSistema(DHS);
    o.renglones[0] = { ...o.renglones[0], cantidad: 1, complemento: "  4   orificios " } as never;
    const c = cargaPedido({ opciones: [o, opcionDeSistema(DHS)], observaciones: "  urge  " });
    expect(c.observaciones).toBe("urge");
    expect(c.opciones).toHaveLength(2);
    expect(c.opciones[0]).toEqual({
      sistema_id: "s1",
      renglones: [
        { tipo: "pieza", clave: "060.725.1642", cantidad: 1, complemento: "4 orificios" },
        { tipo: "juego", juego_id: "j1" },
      ],
    });
    expect(JSON.stringify(c)).not.toMatch(/proveedor|empresa|precio/);
  });

  it("resumen corto: el sistema de la primera y cuántas opciones", () => {
    expect(resumenPedido(pedidoVacio())).toBe("");
    expect(resumenPedido({ opciones: [opcionDeSistema(DHS)], observaciones: "" })).toBe("DHS");
    expect(
      resumenPedido({ opciones: [opcionDeSistema(DHS), opcionAMedida()], observaciones: "" }),
    ).toBe("DHS · 2 opciones");
  });

  it("sugeridos por la operación (prefijo CIE-9) primero", () => {
    const l: SistemaResumen[] = [
      {
        id: "a",
        nombre: "DHS",
        region: "cadera",
        para: null,
        piezas: 3,
        juegos: 1,
        cie9Prefijos: ["79.35"],
      },
      {
        id: "b",
        nombre: "Radio",
        region: "antebrazo",
        para: null,
        piezas: 2,
        juegos: 1,
        cie9Prefijos: ["79.32"],
      },
    ];
    expect(ordenarSugeridos(l, "79.35").sugeridos.map((s) => s.id)).toEqual(["a"]);
    expect(ordenarSugeridos(l, null).sugeridos).toEqual([]);
  });
});

describe("el pedido guardado", () => {
  const bd = {
    solicitud_id: "m1",
    version: 3,
    estado: "confirmado",
    nombre: "DHS",
    opcion_confirmada: 2,
    observaciones: "Arco en C",
    solicitada_en: "2026-12-11T10:00:00Z",
    solicitada_por: "Dra. Prueba",
    fecha: "2026-12-15",
    legado: false,
    opciones: [
      {
        id: "o1",
        orden: 1,
        sistema_id: "s1",
        nombre: "DHS",
        estado: "sin_existencia",
        renglones: [
          {
            tipo: "pieza",
            clave: "060.725.1642",
            nombre: "Placa DHS",
            cantidad: 1,
            complemento: "4 orificios",
          },
        ],
      },
      {
        id: "o2",
        orden: 2,
        sistema_id: "s2",
        nombre: "DCS",
        estado: "confirmada",
        renglones: [{ tipo: "juego", juego_id: "j1", nombre: "Tornillería" }],
        proveedores: [{ empresa: "Ortomédica Ficticia", estado: "confirmada" }],
        sin_proveedor: false,
      },
    ],
  };

  it("se lee tolerante y dice «Confirmado · opción 2: DCS»", () => {
    const p = leerPedido(bd)!;
    expect(p.opciones[1].proveedores).toEqual([
      { empresa: "Ortomédica Ficticia", estado: "confirmada" },
    ]);
    expect(p.opciones[0].proveedores).toBeUndefined();
    expect(textoEstadoPedido(p)).toBe("Confirmado · opción 2: DCS");
    expect(textoEstadoPedido({ ...p, opcionConfirmada: 1 })).toBe("Confirmado");
    expect(textoEstadoPedido({ ...p, estado: "sin_existencia" })).toBe("Sin existencia");
    expect(detalleRenglon(p.opciones[0].renglones[0])).toBe("1 · 4 orificios");
    expect(detalleRenglon(p.opciones[1].renglones[0])).toBe("Juego completo");
    expect(leerPedido(null)).toBeNull();
  });

  it("para cambiarlo, todo lo pedido llega prendido; el pedido de antes (texto) empieza vacío", () => {
    const b = borradorDePedido(leerPedido(bd));
    expect(b.observaciones).toBe("Arco en C");
    expect(b.opciones.map((o) => o.nombre)).toEqual(["DHS", "DCS"]);
    expect(b.opciones[0].renglones[0]).toMatchObject({
      prendida: true,
      cantidad: 1,
      complemento: "4 orificios",
    });
    expect(borradorDePedido(leerPedido({ ...bd, legado: true, opciones: [] }))).toEqual(
      pedidoVacio(),
    );
  });
});
