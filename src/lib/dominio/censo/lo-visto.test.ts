import { describe, expect, it } from "vitest";
import type { Choque } from "@/lib/dominio/guardado";
import {
  cambioLoVisto,
  camaDelChoque,
  camaVistaValida,
  escribirDatoDeCama,
  esperaVistaValida,
  cirugiaYMaterialVistos,
  cirugiaYMaterialVistosValidos,
  textoCamaVista,
  vistoDelEmbudoValido,
} from "./lo-visto";

describe("la cama en la tarjeta de choque", () => {
  it("dice la cama, la de otro servicio o que espera", () => {
    expect(textoCamaVista({ cama: "S7", ajena: false })).toBe("S7");
    expect(textoCamaVista({ cama: null, ajena: false })).toBe("Espera cama");
    expect(textoCamaVista({ cama: "MI-4", ajena: true, servicio: "Medicina interna" })).toBe(
      "MI-4 · Medicina interna",
    );
    expect(textoCamaVista({ cama: null, ajena: true })).toBe("Sin cama · otro servicio");
  });
  it("escribe los demás datos que puede traer «Deshacer»", () => {
    expect(escribirDatoDeCama("cama_de_fuera", { cama: "S9", ajena: false })).toBe(
      "Quien la tenía: S9",
    );
    expect(escribirDatoDeCama("espera", { lugar: "recuperacion", detalle: null })).toBe(
      "Espera cama · Recuperación",
    );
    expect(escribirDatoDeCama("tratante", "Dra. Ficticia")).toBe("Médico tratante: Dra. Ficticia");
  });
  it("escribe el estado y si está grave", () => {
    expect(escribirDatoDeCama("estado", { estado: "alta_demorada", motivo: "Papeleo" })).toBe(
      "Alta demorada · Papeleo",
    );
    expect(escribirDatoDeCama("grave", { grave: true, motivo: "Choque" })).toBe("Grave: Choque");
    expect(escribirDatoDeCama("grave", { grave: false, motivo: null })).toBe("No está grave");
  });
  it("lee la cama de ahora", () => {
    const de = (ahora: unknown) =>
      camaDelChoque({ tipo: "cambio", datos: [{ dato: "cama", ahora, por: null, en: null }] });
    expect(de({ cama: "S7", ajena: false })).toEqual({ cama: "S7", ajena: false, servicio: null });
    expect(
      camaDelChoque({ tipo: "egresado", egreso: { tipo: "alta", por: null, en: null } }),
    ).toBeNull();
  });
});

describe("lo visto que llega del navegador", () => {
  it("acepta solo la forma que conoce la base, sin nada de más", () => {
    expect(camaVistaValida({ cama: { cama: "S1", ajena: false, otro: 1 } })).toEqual({
      cama: { cama: "S1", ajena: false },
    });
    expect(camaVistaValida({ cama: { cama: null, ajena: true } })).toEqual({
      cama: { cama: null, ajena: true },
    });
    for (const x of [null, {}, { cama: "S1" }, { cama: { cama: 3, ajena: false } }])
      expect(camaVistaValida(x)).toBeNull();
  });
  it("y lo mismo dónde espera", () => {
    const desde = "2026-12-26T12:00:00+00:00";
    expect(esperaVistaValida({ donde: { lugar: "urgencias", detalle: null }, desde })).toEqual({
      donde: { lugar: "urgencias", detalle: null },
      desde,
    });
    expect(esperaVistaValida({ donde: { lugar: "azotea", detalle: null }, desde })).toBeNull();
    expect(
      esperaVistaValida({ donde: { lugar: "otro", detalle: "UCI" }, desde: "ayer" }),
    ).toBeNull();
  });
});

describe("si requiere cirugía y material (1474)", () => {
  const f = {
    requiere_protocolo: false,
    estado: "en_evolucion" as const,
    estado_motivo: "Manejo médico",
    pendientes: [] as { tipo: string }[],
    material: null,
  };
  const estado = { estado: "en_evolucion", motivo: "Manejo médico" };
  it("la pregunta abierta es sin contestar; un pendiente de material ya es un «Sí»", () => {
    expect(cirugiaYMaterialVistos(f)).toEqual({ cirugia: false, material: null, estado });
    expect(
      cirugiaYMaterialVistos({
        ...f,
        pendientes: [{ tipo: "preguntar_cirugia" }, { tipo: "material_osteosintesis" }],
      }),
    ).toEqual({ cirugia: null, material: true, estado });
    expect(cirugiaYMaterialVistos({ ...f, requiere_protocolo: true, material: false })).toEqual({
      cirugia: true,
      material: false,
      estado,
    });
  });
  it("acepta solo la forma que conoce la base", () => {
    const visto = cirugiaYMaterialVistos(f);
    expect(cirugiaYMaterialVistosValidos({ ...visto, otro: 1 })).toEqual(visto);
    for (const x of [null, {}, { ...visto, cirugia: "si" }, { ...visto, estado: null }])
      expect(cirugiaYMaterialVistosValidos(x)).toBeNull();
  });
  it("lo escribe en la tarjeta", () => {
    expect(escribirDatoDeCama("cirugia", true)).toBe("Sí requiere cirugía");
    expect(escribirDatoDeCama("material", false)).toBe("No requiere material");
    expect(escribirDatoDeCama("material", null)).toBe("Material sin contestar");
  });
});

describe("lo que enseña un embudo, para la base (1459)", () => {
  const completo = {
    cama: { cama: "S7", ajena: false },
    estado: { estado: "en_evolucion", motivo: "Fiebre" },
    grave: { grave: false, motivo: null },
    pendientes: ["a", "b"],
    hoy: { id: "h", valor: "mejoro", texto: "Sin fiebre" },
    valoracion: null,
  };
  it("manda lo que la base compara; de la actualización y la respuesta, cuál es", () => {
    expect(vistoDelEmbudoValido(completo)).toEqual({
      cama: completo.cama,
      estado: completo.estado,
      pendientes: ["a", "b"],
      hoy: { id: "h" },
      valoracion: null,
    });
  });
  it("solo lo que viene, y nada si no viene nada: una versión anterior guarda como antes", () => {
    expect(vistoDelEmbudoValido({ pendientes: [] })).toEqual({ pendientes: [] });
    for (const x of [undefined, null, {}, "x", { otra: 1 }, { cama: 1, estado: {} }])
      expect(vistoDelEmbudoValido(x)).toBeUndefined();
  });
  it("de «Completar protocolo», cuál se vio y si estaba pedido (1502)", () => {
    expect(
      vistoDelEmbudoValido({
        vpo: { id: "v", resultado: "no_apto", nota: "Tos" },
        vpa: null,
        labs: { valores: { hb: { id: "l", valor: 9 }, otro: { id: "x" }, tp: {} }, pedido: "raro" },
        estudios: [{ id: "e", tipo: "ecg", pedido: true }, { id: "f" }, {}],
      }),
    ).toEqual({
      vpo: { id: "v" },
      vpa: null,
      labs: { valores: { hb: { id: "l" } }, pedido: null },
      estudios: [{ id: "e", pedido: true }, { id: "f" }],
    });
    expect(vistoDelEmbudoValido({ labs: {}, estudios: "x" })).toBeUndefined();
  });
  it("reconoce que cambió algo del embudo; el motivo corregido y el egreso se dicen aparte", () => {
    const cambio = (dato: string): Choque => ({
      tipo: "cambio",
      datos: [{ dato, ahora: null, por: null, en: null }],
    });
    expect(cambioLoVisto(cambio("pendientes"))).toBe(true);
    expect(cambioLoVisto(cambio("motivo"))).toBe(false);
    expect(cambioLoVisto({ tipo: "egresado", egreso: { tipo: "alta", por: null, en: null } })).toBe(
      false,
    );
    expect(cambioLoVisto(undefined)).toBe(false);
  });
});
