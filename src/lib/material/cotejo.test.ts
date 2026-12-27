import { describe, expect, it } from "vitest";
import {
  cajaSiguiente,
  cargaDe,
  conteos,
  corta,
  decisionesParaEnviar,
  decisionValida,
  dejarFueraJuntas,
  elementoDe,
  fichas,
  pendientes,
  regresarJuntas,
  resaltar,
  resumenCargaDe,
  sinCatalogoPorDecidir,
  tituloDe,
  vecesPrecio,
  type ElementoCotejo,
  choqueDePrecios,
} from "./cotejo";

/** Filas como las devuelve app.cotejo_excel_material (empresas y precios inventados). */
const fila = (x: Record<string, unknown>) =>
  elementoDe({
    fila: 8,
    grupo: "Grupo 1 · Placas",
    clave_excel: "060.725.1642",
    descripcion: "Placa",
    pendiente: false,
    fuera: false,
    ...x,
  });

const lista: ElementoCotejo[] = [
  fila({ id: "r8", tipo: "cuadra", clave_final: "060.725.1642" }),
  fila({ id: "r9", tipo: "precio", pendiente: true }),
  fila({ id: "r10", tipo: "otra", pendiente: true }),
  fila({ id: "r11", tipo: "noesta", decision: { decision: "fuera" }, fuera: true }),
  fila({
    id: "g:grupo 6",
    tipo: "grupo",
    pendiente: true,
    dueno: {
      empresa: "Implantes Ficticios",
      numero: "LP-1",
      anio: 2026,
      desde_cambio: "2026-01-01",
    },
  }),
];

describe("lectura de las filas del cotejo", () => {
  it("toma lo que viene y no confía en la forma", () => {
    const e = elementoDe({
      id: "r10",
      tipo: "otra",
      fila: 10,
      grupo: "G",
      clave_excel: "060.211.3037",
      clave: "060.211.3037",
      descripcion: "Placa recta semitubular",
      precio: "15000.00",
      catalogo: { clave: "060.211.3037", nombre_corto: "Clavo de húmero", descripcion: "Clavo" },
      parecido: 0.2,
      sugerencia: {
        clave: "060.725.1741",
        nombre_corto: "Placa tercio de tubo",
        digito: false,
        precio: 300,
        empresa: "Ortomédica Ficticia",
      },
      referencia: null,
      decision: { decision: "inventada" },
      pendiente: true,
    });
    expect(e.precio).toBe(15000);
    expect(e.sugerencia).toMatchObject({
      clave: "060.725.1741",
      digito: false,
      empate: false,
      precio: 300,
    });
    expect(e.decision).toBeNull();
    expect(tituloDe(e)).toBe("Clavo de húmero");
    expect(elementoDe({ tipo: "x" }).tipo).toBe("cuadra");
  });

  it("las cargas con sus discrepancias resueltas y el resumen de «Listo»", () => {
    const c = cargaDe({
      id: "i1",
      contrato_id: "c1",
      estado: "aplicada",
      version: 1,
      archivo: "anexo.xlsx",
      creado_en: "2026-12-11T10:00:00Z",
      quien: "Jefa de prueba",
      claves: 8,
      grupos: 3,
      fuera: 3,
      discrepancias: 1,
      decisiones: [
        {
          tipo: "otra",
          fila: 10,
          clave: "060.211.3037",
          decision: "otra_clave",
          clave_corregida: "060.725.1741",
          quien: "Jefa de prueba",
          cuando: "2026-12-11T10:00:00Z",
        },
        { tipo: "cuadra", decision: "fuera" },
      ],
    });
    expect(c.decisiones).toHaveLength(1);
    expect(c.decisiones[0]).toMatchObject({
      decision: "otra_clave",
      claveCorregida: "060.725.1741",
    });
    const r = resumenCargaDe({
      id: "i1",
      sistemas: [{ id: "s", nombre: "DHS", origen: "sugerido", sin_contrato: 2 }],
    });
    expect(r.sistemas[0]).toEqual({ id: "s", nombre: "DHS", origen: "sugerido", sinContrato: 2 });
  });
});

describe("cajas y decisiones", () => {
  it("cuenta por tipo y lo que falta; «Cuadran» siempre", () => {
    expect(conteos(lista)).toEqual([
      { tipo: "cuadra", total: 1, faltan: 0 },
      { tipo: "otra", total: 1, faltan: 1 },
      { tipo: "noesta", total: 1, faltan: 0 },
      { tipo: "precio", total: 1, faltan: 1 },
      { tipo: "grupo", total: 1, faltan: 1 },
    ]);
    expect(pendientes(lista)).toBe(3);
    expect(conteos([lista[0]])).toEqual([{ tipo: "cuadra", total: 1, faltan: 0 }]);
  });

  it("tras decidir, salta a la siguiente caja con algo pendiente", () => {
    expect(cajaSiguiente(lista, null)).toBe("otra");
    expect(cajaSiguiente(lista, "otra")).toBe("otra");
    expect(cajaSiguiente(lista, "noesta")).toBe("precio");
    expect(cajaSiguiente(lista, "grupo")).toBe("grupo");
    const listos = lista.map((e) => ({ ...e, pendiente: false }));
    expect(cajaSiguiente(listos, "precio")).toBe("precio");
    expect(cajaSiguiente([lista[0]], null)).toBe("cuadra");
  });

  it("cada tipo acepta solo sus decisiones", () => {
    expect(decisionValida("otra", { decision: "homologar" })).toBe(true);
    expect(decisionValida("precio", { decision: "homologar" })).toBe(false);
    expect(decisionValida("noesta", { decision: "excepcion", nota: "x" })).toBe(false);
    expect(decisionValida("otra", { decision: "excepcion", nota: "   " })).toBe(false);
    expect(decisionValida("otra", { decision: "excepcion", nota: "Así viene en el fallo" })).toBe(
      true,
    );
    expect(decisionValida("noesta", { decision: "otra_clave", clave: "060.725.1873" })).toBe(true);
    expect(decisionValida("noesta", { decision: "otra_clave", clave: "0607251873" })).toBe(false);
    expect(decisionValida("grupo", { decision: "pasar" })).toBe(true);
    expect(decisionValida("repetida", { decision: "fuera" })).toBe(true);
    expect(decisionValida("cuadra", { decision: "fuera" })).toBe(false);
  });

  it("solo se envían decisiones válidas de lo que existe", () => {
    expect(
      decisionesParaEnviar(
        {
          r9: { decision: "excepcion", nota: "Así viene" },
          r10: { decision: "fuera" },
          r99: { decision: "fuera" },
          "g:grupo 6": { decision: "homologar" },
        },
        lista,
      ),
    ).toEqual({ r9: { decision: "excepcion", nota: "Así viene" }, r10: { decision: "fuera" } });
  });
});

describe("comparar textos como la base", () => {
  it("misma regla que app.fichas_material", () => {
    expect(
      [
        ...fichas("Placas rectas, 3,50 mm; Tornillos de 100.0 mm. Incluye medidas intermedias"),
      ].sort(),
    ).toEqual(["100", "3.5", "placa", "recta", "tornillo"]);
    expect(fichas("Placa DHS 135°").has("grado")).toBe(true);
    expect(fichas("Placa recta semitubular de 1/3 de tubo").has("1/3")).toBe(true);
    expect([...fichas("Tornillo de 3.5mm x40, 1/3 y 135°")].sort()).toEqual([
      "1/3",
      "135",
      "3.5",
      "40",
      "grado",
      "tornillo",
      "x",
    ]);
  });

  it("marca las palabras que el otro texto no trae", () => {
    const t = resaltar(
      "Placas rectas semitubular de 1/3 de tubo, para tornillos de 3.5 mm.",
      "Placas rectas con orificios de compresión dinámica para tornillos de 3.5 y 4.0 mm de diámetro.",
    );
    expect(t.filter((x) => x.marca).map((x) => x.texto.trim())).toEqual([
      "semitubular",
      "1/3",
      "tubo,",
    ]);
    expect(
      resaltar("Clavo intramedular para húmero", "Placa recta").filter((x) => x.marca)[0].texto,
    ).toBe("Clavo intramedular");
    // La medida pegada a su unidad es la misma medida.
    expect(resaltar("Placa de 3.5mm", "Placa de 3.5 mm").some((x) => x.marca)).toBe(false);
    expect(resaltar("Placa de 4.5mm", "Placa de 3.5 mm").filter((x) => x.marca)).toEqual([
      { texto: "4.5mm", marca: true },
    ]);
    expect(t.map((x) => x.texto).join("")).toBe(
      "Placas rectas semitubular de 1/3 de tubo, para tornillos de 3.5 mm.",
    );
  });

  it("cortar y comparar precios", () => {
    expect(corta("uno dos tres cuatro", 9)).toBe("uno dos…");
    expect(corta("corto", 9)).toBe("corto");
    expect(vecesPrecio(400, 50)).toBe("8 veces más caro");
    expect(vecesPrecio(100, 350)).toBe("3.5 veces más barato");
    expect(vecesPrecio(0, 50)).toBe("Sin costo; antes sí se pagaba");
    expect(vecesPrecio(10, null)).toBeNull();
  });
});

it("un precio que cambió después del cotejo: el de ahora y el del Excel, con su pieza", () => {
  const e = elementoDe({
    id: "r2",
    tipo: "cuadra",
    fila: 2,
    clave: "060.725.1642",
    clave_final: "060.725.1642",
    precio: 180,
    catalogo: { clave: "060.725.1642", nombre_corto: "Placa DCP 3.5", descripcion: "" },
  });
  const datos = ["060.725.1642", ...Array.from({ length: 7 }, (_, i) => `060.000.000${i}`)].map(
    (dato) => ({ dato, ahora: 250, por: null, en: null }),
  );
  const r = choqueDePrecios([e], { tipo: "cambio", datos });
  const [fila] = r.choque.tipo === "egresado" ? [] : r.choque.datos;
  expect(String(fila.ahora)).toMatch(/^Placa DCP 3\.5: \$250[\s\S]*\ny 2 precios más$/);
  expect(r.tuyo).toMatch(/^Placa DCP 3\.5: \$180/);
});

describe("dejar fuera juntas las que no están en el catálogo", () => {
  const de = (id: string, tipo: string, fila: number, pendiente = true) =>
    elementoDe({ id, tipo, fila, pendiente });
  const lista = [
    de("r9", "noesta", 9),
    de("r4", "otra", 4),
    de("r5", "noesta", 5),
    de("r6", "noesta", 6, false),
    de("r7", "precio", 7),
  ];
  it("solo las que no están en el catálogo y faltan, en el orden del Excel", () => {
    expect(sinCatalogoPorDecidir(lista).map((e) => e.id)).toEqual(["r5", "r9"]);
  });
  it("«Deshacer» regresa solo esas, y respeta las demás decisiones", () => {
    const antes = {
      r6: { decision: "fuera" as const },
      r7: { decision: "excepcion" as const, nota: "x" },
    };
    const juntas = dejarFueraJuntas(antes, ["r5", "r9"]);
    expect(juntas).toEqual({
      ...antes,
      r5: { decision: "fuera" },
      r9: { decision: "fuera" },
    });
    expect(Object.keys(decisionesParaEnviar(juntas, lista))).toHaveLength(4);
    expect(regresarJuntas(juntas, ["r5", "r9"])).toEqual(antes);
    const corregida = { ...juntas, r5: { decision: "otra_clave" as const, clave: "060.725.1642" } };
    expect(regresarJuntas(corregida, ["r5", "r9"])).toEqual({ ...antes, r5: corregida.r5 });
  });
});
