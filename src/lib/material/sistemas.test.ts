import { describe, expect, it } from "vitest";
import {
  agregarPrefijoCie9,
  agregarRenglon,
  agruparPorRegion,
  alternarComplemento,
  alternarPrincipal,
  alternarRenglon,
  borradorDe,
  borradorNuevo,
  detalleSistemaDe,
  erroresDeBorrador,
  filaSistemaDe,
  firmaBorrador,
  juegoComoRenglon,
  juegoDe,
  lineaDelProveedor,
  llenadoInicial,
  mensajeDeErrorSistemas,
  nombreComparable,
  nombreDeRegion,
  nombreOcupado,
  normalizarPrefijoCie9,
  prefijosCie9Validos,
  quitarAgregado,
  regionesDe,
  renglonesParaGuardar,
  renglonesValidos,
  resumenRenglones,
  sinErrores,
  type DetalleSistema,
  type FilaSistema,
} from "./sistemas";

/** Datos del catálogo nacional público (sin pacientes). */
const filaBase = {
  id: "s1",
  nombre: "Clavícula placa gancho",
  region: "clavícula y escápula",
  para: "fractura de clavícula distal",
  origen: "sugerido",
  por_revisar: false,
  activo: true,
  piezas: 1,
  juegos: 1,
  cie9_prefijos: ["79.39"],
  version: 3,
};
const renglonesBase = [
  {
    tipo: "pieza",
    clave: "060.425.2932",
    nombre_corto: "Placa clavicular con gancho",
    tipo_clave: "placa",
    principal: true,
    complemento: false,
    nota: null,
    excluida: false,
  },
  {
    tipo: "juego",
    juego_id: "j35",
    nombre: "Tornillería 3.5 completa",
    claves: [{ clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" }],
    principal: false,
    complemento: false,
    nota: null,
  },
];
const detalle: DetalleSistema = detalleSistemaDe({ ...filaBase, renglones: renglonesBase });

describe("lectura de filas", () => {
  it("la fila de la lista", () => {
    expect(filaSistemaDe(filaBase)).toEqual({
      id: "s1",
      nombre: "Clavícula placa gancho",
      region: "clavícula y escápula",
      para: "fractura de clavícula distal",
      origen: "sugerido",
      porRevisar: false,
      activo: true,
      piezas: 1,
      juegos: 1,
      cie9Prefijos: ["79.39"],
      version: 3,
    });
    expect(filaSistemaDe({ origen: "propio", para: "" })).toMatchObject({
      origen: "propio",
      para: null,
      cie9Prefijos: [],
      version: 0,
    });
  });

  it("el detalle con sus renglones (pieza y juego), ignorando lo roto", () => {
    expect(detalle.renglones).toEqual([
      {
        tipo: "pieza",
        clave: "060.425.2932",
        nombreCorto: "Placa clavicular con gancho",
        tipoClave: "placa",
        principal: true,
        complemento: false,
        nota: null,
        excluida: false,
      },
      {
        tipo: "juego",
        juegoId: "j35",
        nombre: "Tornillería 3.5 completa",
        claves: [{ clave: "060.899.0305", nombreCorto: "Tornillo cortical 3.5", tipoClave: null }],
        principal: false,
        complemento: false,
        nota: null,
      },
    ]);
    expect(detalleSistemaDe({ renglones: [{ tipo: "otro" }, null, "x"] }).renglones).toEqual([]);
  });

  it("juegos y regiones", () => {
    expect(
      juegoDe({ id: "j", nombre: "T", activo: true, version: 2, sistemas: 4, claves: [] }),
    ).toEqual({ id: "j", nombre: "T", activo: true, version: 2, claves: [], sistemas: 4 });
    expect(
      regionesDe([
        { region: "general", sistemas: 3 },
        { region: "mano", sistemas: 2 },
        { region: "clavícula y escápula", sistemas: 4 },
        { region: "zona nueva", sistemas: 1 },
      ]).map((r) => r.region),
    ).toEqual(["clavícula y escápula", "mano", "general", "zona nueva"]);
  });
});

describe("regiones y lista", () => {
  const f = (id: string, nombre: string, region: string): FilaSistema => ({
    ...filaSistemaDe(filaBase),
    id,
    nombre,
    region,
  });

  it("agrupa por región en orden anatómico y por nombre", () => {
    const g = agruparPorRegion([
      f("1", "Tobillo", "tibia distal y tobillo"),
      f("2", "DHS", "cadera y fémur proximal"),
      f("3", "Clavo PFN", "cadera y fémur proximal"),
    ]);
    expect(g.map((x) => x.region)).toEqual(["cadera y fémur proximal", "tibia distal y tobillo"]);
    expect(g[0].sistemas.map((s) => s.nombre)).toEqual(["Clavo PFN", "DHS"]);
  });

  it("nombre de región con mayúscula y resumen de renglones", () => {
    expect(nombreDeRegion("clavícula y escápula")).toBe("Clavícula y escápula");
    expect(resumenRenglones(1, 0)).toBe("1 pieza");
    expect(resumenRenglones(3, 1)).toBe("3 piezas · 1 juego");
    expect(resumenRenglones(2, 2)).toBe("2 piezas · 2 juegos");
  });
});

describe("un nombre, un sistema", () => {
  it("compara como la base", () => {
    expect(nombreComparable(" Clavícula, placa  GANCHO ")).toBe("clavicula placa gancho");
    expect(nombreComparable("Tornillería 3,5")).toBe(nombreComparable("tornilleria 3.5"));
    expect(nombreComparable("Rodilla con estabilizador")).not.toBe(
      nombreComparable("Rodilla sin estabilizador"),
    );
  });

  it("avisa el que choca, sin contarse a sí mismo", () => {
    const existentes = [
      { id: "a", nombre: "DHS" },
      { id: "b", nombre: "Clavo PFN" },
    ];
    expect(nombreOcupado("dhs", existentes, null)).toBe("DHS");
    expect(nombreOcupado("DHS", existentes, "a")).toBeNull();
    expect(nombreOcupado("DHS 2", existentes, null)).toBeNull();
    expect(nombreOcupado("", existentes, null)).toBeNull();
  });
});

describe("prefijos CIE-9", () => {
  it("normaliza espacios y coma", () => {
    expect(normalizarPrefijoCie9(" 79. 3")).toEqual({ ok: true, valor: "79.3" });
    expect(normalizarPrefijoCie9("79,35")).toEqual({ ok: true, valor: "79.35" });
    expect(normalizarPrefijoCie9("81")).toEqual({ ok: true, valor: "81" });
    expect(normalizarPrefijoCie9("7").ok).toBe(false);
    expect(normalizarPrefijoCie9("79.123").ok).toBe(false);
    expect(normalizarPrefijoCie9("S72").ok).toBe(false);
  });

  it("sin repetir y hasta 20", () => {
    expect(agregarPrefijoCie9(["79.3"], "79.3")).toEqual({
      ok: false,
      error: "79.3 ya está en la lista.",
    });
    expect(agregarPrefijoCie9(["79.3"], "81.5")).toEqual({ ok: true, lista: ["79.3", "81.5"] });
    const veinte = Array.from({ length: 20 }, (_, i) => String(10 + i));
    expect(agregarPrefijoCie9(veinte, "99").ok).toBe(false);
    expect(prefijosCie9Validos(["79.3", "81"])).toBe(true);
    expect(prefijosCie9Validos(["79.3", "79.3"])).toBe(false);
    expect(prefijosCie9Validos(["7"])).toBe(false);
    expect(prefijosCie9Validos("79.3")).toBe(false);
  });
});

describe("borrador del editor", () => {
  it("parte del detalle con todo encendido y no cambia si no se toca", () => {
    const b = borradorDe(detalle);
    expect(b.renglones.every((r) => r.encendido)).toBe(true);
    expect(b.para).toBe("fractura de clavícula distal");
    expect(firmaBorrador(b)).toBe(firmaBorrador(borradorDe(detalle)));
  });

  it("interruptores: lo apagado no se manda a guardar", () => {
    const b = alternarRenglon(borradorDe(detalle), 1);
    expect(renglonesParaGuardar(b)).toEqual([
      {
        tipo: "pieza",
        clave: "060.425.2932",
        principal: true,
        complemento: false,
        nota: null,
      },
    ]);
    expect(firmaBorrador(b)).not.toBe(firmaBorrador(borradorDe(detalle)));
  });

  it("principal y complemento se excluyen", () => {
    let b = borradorDe(detalle);
    b = alternarComplemento(b, 0);
    expect(b.renglones[0]).toMatchObject({ principal: false, complemento: true });
    b = alternarPrincipal(b, 0);
    expect(b.renglones[0]).toMatchObject({ principal: true, complemento: false });
    b = alternarPrincipal(b, 0);
    expect(b.renglones[0]).toMatchObject({ principal: false, complemento: false });
  });

  it("agregar: una pieza nueva al final; una que ya estaba apagada se vuelve a prender", () => {
    let b = alternarRenglon(borradorDe(detalle), 0);
    b = agregarRenglon(b, {
      tipo: "pieza",
      clave: "060.425.2932",
      nombreCorto: "x",
      tipoClave: null,
      principal: false,
      complemento: false,
      nota: null,
      excluida: false,
    });
    expect(b.renglones).toHaveLength(2);
    expect(b.renglones[0].encendido).toBe(true);
    b = agregarRenglon(
      b,
      juegoComoRenglon({
        id: "j45",
        nombre: "Tornillería 4.5 completa",
        activo: true,
        version: 1,
        claves: [],
        sistemas: 0,
      }),
    );
    expect(b.renglones).toHaveLength(3);
    expect(b.renglones[2]).toMatchObject({ tipo: "juego", agregado: true, encendido: true });
    expect(quitarAgregado(b, 2).renglones).toHaveLength(2);
    expect(quitarAgregado(b, 0).renglones).toHaveLength(3);
  });

  it("nuevo desde el catálogo: la primera pieza es la principal", () => {
    const b = borradorNuevo([
      { clave: "060.725.1642", nombreCorto: "Placa DCP 3.5" },
      { clave: "060.899.0305", nombreCorto: "Tornillo cortical 3.5", tipoClave: "tornillo" },
    ]);
    expect(b.id).toBeNull();
    expect(b.renglones.map((r) => r.principal)).toEqual([true, false]);
  });

  it("errores: nombre, región, sin renglones, sin principal, nombre ocupado", () => {
    const b = borradorNuevo([{ clave: "060.725.1642", nombreCorto: "Placa DCP 3.5" }]);
    expect(erroresDeBorrador(b)).toEqual({
      nombre: "El nombre corto lleva de 2 a 40 letras.",
      region: "Elige la región.",
    });
    const listo = { ...b, nombre: "Diáfisis de radio", region: "antebrazo" };
    expect(sinErrores(erroresDeBorrador(listo))).toBe(true);
    expect(erroresDeBorrador(listo, [{ id: "x", nombre: "diafisis de RADIO" }]).nombre).toBe(
      "Ya hay un sistema que se llama «diafisis de RADIO». Ponle otro.",
    );
    expect(erroresDeBorrador(alternarPrincipal(listo, 0)).renglones).toMatch(/principal/);
    expect(erroresDeBorrador(alternarRenglon(listo, 0)).renglones).toMatch(/al menos una/);
    expect(erroresDeBorrador({ ...listo, para: "x".repeat(121) }).para).toBeDefined();
  });

  it("la acción revisa la forma de los renglones", () => {
    expect(renglonesValidos(renglonesParaGuardar(borradorDe(detalle)))).toBe(true);
    expect(renglonesValidos([])).toBe(false);
    expect(
      renglonesValidos([{ tipo: "pieza", clave: 1, principal: true, complemento: false }]),
    ).toBe(false);
    expect(renglonesValidos([{ tipo: "otro", principal: true, complemento: false }])).toBe(false);
  });
});

describe("vista previa", () => {
  it("¿Cuántas? y complemento vacíos; los complementos opcionales llegan apagados", () => {
    const [pieza] = detalle.renglones;
    expect(llenadoInicial(pieza)).toEqual({ cuantas: null, complemento: "", pedir: true });
    expect(llenadoInicial({ ...pieza, complemento: true }).pedir).toBe(false);
  });

  it("la línea del proveedor refleja lo que escribió el médico, sin precios", () => {
    const [pieza, juego] = detalle.renglones;
    expect(lineaDelProveedor(pieza, llenadoInicial(pieza))).toBe("Placa clavicular con gancho");
    expect(
      lineaDelProveedor(pieza, { cuantas: 1, complemento: " 5, 6 y 7  orificios", pedir: true }),
    ).toBe("Placa clavicular con gancho · 5, 6 y 7 orificios · se usará 1");
    expect(lineaDelProveedor(pieza, { cuantas: 2, complemento: "", pedir: true })).toBe(
      "Placa clavicular con gancho · se usarán 2",
    );
    expect(lineaDelProveedor(juego, llenadoInicial(juego))).toBe("Tornillería 3.5 completa");
  });
});

describe("errores de la base", () => {
  it("en llano", () => {
    expect(mensajeDeErrorSistemas({ code: "42501" })).toMatch(/jefe del servicio/);
    expect(mensajeDeErrorSistemas({ code: "40001" }, "juego")).toMatch(/este juego/);
    expect(
      mensajeDeErrorSistemas({
        code: "22023",
        message: "Ya hay un sistema con ese nombre: «DHS». Ponle otro",
      }),
    ).toBe("Ya hay un sistema con ese nombre: «DHS». Ponle otro.");
    expect(mensajeDeErrorSistemas({ code: "XX000" })).toBe(
      "No se pudo guardar. Vuelve a intentarlo.",
    );
  });
});
