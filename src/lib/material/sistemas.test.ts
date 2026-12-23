import { describe, expect, it } from "vitest";
import {
  agregarPrefijoCie9,
  agregarRenglon,
  agruparPorRegion,
  alternarRenglon,
  avisoDeRepetido,
  borradorDe,
  borradorVacio,
  cerrarMedida,
  copiaDe,
  detalleSistemaDe,
  erroresDeBorrador,
  filaSistemaDe,
  firmaBorrador,
  juegoComoRenglon,
  juegoDe,
  lineaDelProveedor,
  LLENADO_VACIO,
  medidaComparable,
  mensajeDeErrorSistemas,
  nombreComparable,
  nombreDeRegion,
  nombreDeRenglon,
  nombreOcupado,
  normalizarPrefijoCie9,
  otraMedida,
  piezaComoRenglon,
  ponerMedida,
  ponerOpcional,
  prefijosCie9Validos,
  quitarAgregado,
  regionesDe,
  renglonesParaGuardar,
  renglonesValidos,
  resumenRenglones,
  sacarDelSistema,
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
    medida: null,
    opcional: false,
    descripcion: "Placa clavicular con gancho. Número de orificios: de 6 a 9.",
    nota: null,
    excluida: false,
  },
  {
    tipo: "juego",
    juego_id: "j35",
    nombre: "Tornillería 3.5 completa",
    claves: [{ clave: "060.899.0305", nombre_corto: "Tornillo cortical 3.5" }],
    opcional: false,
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
        medida: null,
        opcional: false,
        descripcion: "Placa clavicular con gancho. Número de orificios: de 6 a 9.",
        nota: null,
        excluida: false,
      },
      {
        tipo: "juego",
        juegoId: "j35",
        nombre: "Tornillería 3.5 completa",
        claves: [{ clave: "060.899.0305", nombreCorto: "Tornillo cortical 3.5", tipoClave: null }],
        opcional: false,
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

/** El clavo Kirschner del catálogo: una clave, muchas medidas. */
const KIRSCHNER = piezaComoRenglon({
  clave: "060.046.1263",
  nombreCorto: "Clavillo de Kirschner liso 1.0–2.5 mm",
  descripcion: "Agujas para hueso, tipo kirschner. Diámetro de 1.0 mm a 2.5 mm.",
});

describe("medida fija", () => {
  it("se compara como la base: sin espacios, coma, ceros de sobra ni «mm»", () => {
    for (const m of ["2.0 mm", "2 mm", "2,0", "2.00MM"]) expect(medidaComparable(m)).toBe("2");
    expect(medidaComparable("1.6 mm")).toBe("1.6");
    expect(medidaComparable("10 mm")).toBe("10");
    expect(medidaComparable("2.50 x 150 mm")).toBe("2.5x150");
    expect(medidaComparable("6 orificios")).toBe("6orificios");
    expect(medidaComparable(null)).toBe("");
  });

  it("en el nombre, sin repetir el rango de la clave", () => {
    expect(nombreDeRenglon({ ...KIRSCHNER, medida: "2.0 mm" })).toBe(
      "Clavillo de Kirschner liso 2.0 mm",
    );
    expect(nombreDeRenglon(KIRSCHNER)).toBe("Clavillo de Kirschner liso 1.0–2.5 mm");
  });

  it("la misma clave cabe varias veces; clave Y medida, no", () => {
    let b = agregarRenglon({ ...borradorVacio(), nombre: "Obenque", region: "codo" }, KIRSCHNER);
    b = cerrarMedida(ponerMedida(b, b.renglones[0].uid, "2.0"), b.renglones[0].uid);
    const otra = otraMedida(b, b.renglones[0].uid);
    b = otra.borrador;
    expect(b.renglones.map((r) => r.uid)).toEqual(["n1", "n2"]);
    expect(b.renglones[1]).toMatchObject({ clave: "060.046.1263", medida: null, agregado: true });
    expect(avisoDeRepetido(b)).toBeNull();
    b = ponerMedida(b, otra.uid, "2");
    expect(avisoDeRepetido(b)).toBe(
      "Clavillo de Kirschner liso 2 está repetida: ponle otra medida.",
    );
    expect(erroresDeBorrador(b).renglones).toMatch(/repetida/);
    b = ponerMedida(b, otra.uid, "1.6");
    expect(sinErrores(erroresDeBorrador(b))).toBe(true);
    expect(renglonesParaGuardar(b)).toEqual([
      { tipo: "pieza", clave: "060.046.1263", medida: "2.0 mm", opcional: false, nota: null },
      { tipo: "pieza", clave: "060.046.1263", medida: "1.6 mm", opcional: false, nota: null },
    ]);
    // Sacar la pieza se lleva todas sus medidas.
    expect(sacarDelSistema(b, (r) => r.tipo === "pieza").renglones).toEqual([]);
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
    const b = alternarRenglon(borradorDe(detalle), "r1");
    expect(renglonesParaGuardar(b)).toEqual([
      { tipo: "pieza", clave: "060.425.2932", medida: null, opcional: false, nota: null },
    ]);
    expect(firmaBorrador(b)).not.toBe(firmaBorrador(borradorDe(detalle)));
  });

  it("viene puesta u opcional; algo tiene que venir puesto", () => {
    let b = ponerOpcional(borradorDe(detalle), "r1", true);
    expect(b.renglones.map((r) => r.opcional)).toEqual([false, true]);
    expect(sinErrores(erroresDeBorrador(b))).toBe(true);
    b = ponerOpcional(b, "r0", true);
    expect(erroresDeBorrador(b).renglones).toMatch(/venir puesto/);
  });

  it("agregar: una pieza nueva al final; una que ya estaba apagada se vuelve a prender", () => {
    let b = alternarRenglon(borradorDe(detalle), "r0");
    b = agregarRenglon(b, piezaComoRenglon({ clave: "060.425.2932", nombreCorto: "x" }));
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
    expect(quitarAgregado(b, b.renglones[2].uid).renglones).toHaveLength(2);
    expect(quitarAgregado(b, "r0").renglones).toHaveLength(3);
  });

  it("duplicar: todo menos el nombre, lo apagado y los juegos desactivados", () => {
    const b = agregarRenglon(alternarRenglon(borradorDe(detalle), "r1"), KIRSCHNER);
    const copia = copiaDe(b, []);
    expect(copia).toMatchObject({
      id: null,
      version: 0,
      nombre: "",
      region: "clavícula y escápula",
      cie9: ["79.39"],
    });
    expect(copia.renglones.map((r) => r.tipo === "pieza" && r.clave)).toEqual([
      "060.425.2932",
      "060.046.1263",
    ]);
    const apagado = { id: "j35", nombre: "T", activo: false, version: 1, claves: [], sistemas: 0 };
    expect(copiaDe(borradorDe(detalle), [apagado]).renglones).toHaveLength(1);
  });

  it("errores: nombre, región, sin renglones, nombre ocupado", () => {
    const b = agregarRenglon(
      borradorVacio(),
      piezaComoRenglon({ clave: "060.725.1642", nombreCorto: "Placa DCP 3.5" }),
    );
    expect(erroresDeBorrador(b)).toEqual({
      nombre: "El nombre corto lleva de 2 a 40 letras.",
      region: "Elige la región.",
    });
    const listo = { ...b, nombre: "Diáfisis de radio", region: "antebrazo" };
    expect(sinErrores(erroresDeBorrador(listo))).toBe(true);
    expect(erroresDeBorrador(listo, [{ id: "x", nombre: "diafisis de RADIO" }]).nombre).toBe(
      "Ya hay un sistema que se llama «diafisis de RADIO». Ponle otro.",
    );
    expect(erroresDeBorrador(alternarRenglon(listo, "n1")).renglones).toMatch(/al menos una/);
    expect(erroresDeBorrador({ ...listo, para: "x".repeat(121) }).para).toBeDefined();
  });

  it("el caso de uso revisa la forma de los renglones", () => {
    expect(renglonesValidos(renglonesParaGuardar(borradorDe(detalle)))).toBe(true);
    expect(renglonesValidos([])).toBe(false);
    expect(renglonesValidos([{ tipo: "pieza", clave: 1, opcional: false }])).toBe(false);
    expect(renglonesValidos([{ tipo: "pieza", clave: "x" }])).toBe(false);
    expect(
      renglonesValidos([{ tipo: "pieza", clave: "x", medida: "y".repeat(21), opcional: false }]),
    ).toBe(false);
    expect(
      renglonesValidos([{ tipo: "juego", juego_id: "j", medida: "2 mm", opcional: false }]),
    ).toBe(false);
    expect(renglonesValidos([{ tipo: "otro", opcional: false }])).toBe(false);
  });
});

describe("vista previa", () => {
  it("la línea del proveedor refleja lo que escribió el médico, sin precios", () => {
    const [pieza, juego] = detalle.renglones;
    expect(lineaDelProveedor(pieza, LLENADO_VACIO)).toBe("Placa clavicular con gancho");
    expect(lineaDelProveedor(pieza, { cuantas: 1, complemento: " 5, 6 y 7  orificios" })).toBe(
      "Placa clavicular con gancho · 5, 6 y 7 orificios · se usará 1",
    );
    expect(lineaDelProveedor(pieza, { cuantas: 2, complemento: "" })).toBe(
      "Placa clavicular con gancho · se usarán 2",
    );
    expect(lineaDelProveedor({ ...KIRSCHNER, medida: "2.0 mm" }, LLENADO_VACIO)).toBe(
      "Clavillo de Kirschner liso 2.0 mm",
    );
    expect(lineaDelProveedor(juego, LLENADO_VACIO)).toBe("Tornillería 3.5 completa");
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
