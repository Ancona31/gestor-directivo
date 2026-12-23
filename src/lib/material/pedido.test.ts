import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  agregarPieza,
  ajustada,
  borradorDePedido,
  buscarEnSistemas,
  cambiarPieza,
  cargaDePedido,
  comoSistema,
  completarConSistema,
  faltaParaPedir,
  notaDePedido,
  opcionAMedida,
  opcionDeSistema,
  otraMedida,
  pedidoDe,
  puestas,
  sinContratoDe,
  sugerenciasDePieza,
  sugeridosPara,
  sugeridosPorDiagnostico,
  textoDePedido,
  valeDe,
} from "./pedido";
import type { DetalleSistema, FilaSistema } from "./sistemas";

const K =
  "Clavillos de Kirschner lisos. Diámetro de 1.0 mm a 2.5 mm y Longitud de 100.0 mm a 350.0 mm.";
const pieza = (clave: string, nombreCorto: string, extra: object = {}) => ({
  tipo: "pieza" as const,
  clave,
  nombreCorto,
  tipoClave: null,
  medida: null,
  opcional: false,
  descripcion: "",
  nota: null,
  excluida: false,
  ...extra,
});
const DHS: DetalleSistema = {
  id: "s1",
  nombre: "DHS",
  region: "cadera y fémur proximal",
  para: null,
  origen: "sugerido",
  porRevisar: false,
  activo: true,
  cie9Prefijos: ["79.35"],
  version: 1,
  renglones: [
    pieza("060.725.6609", "Placa DHS 135°"),
    pieza("060.046.1263", "Clavillo de Kirschner liso 1.0–2.5 mm", {
      medida: "2.0 mm",
      tipoClave: "clavillo o alambre",
      descripcion: K,
    }),
    {
      tipo: "juego",
      juegoId: "j1",
      nombre: "Tornillería 4.5 completa",
      claves: [{ clave: "060.899.1808", nombreCorto: "Cortical 4.5", tipoClave: "tornillo" }],
      opcional: false,
      nota: null,
    },
    pieza("060.725.5338", "Placa DHS 135° estándar", { opcional: true }),
    pieza("060.000.0001", "Excluida", { excluida: true }),
  ],
};

describe("el borrador del pedido", () => {
  it("entra de golpe lo que viene puesto; lo opcional queda a un toque", () => {
    const o = opcionDeSistema(DHS);
    expect(puestas(o).map((x) => x.nombre)).toEqual([
      "Placa DHS 135°",
      "Clavillo de Kirschner liso 2.0 mm",
      "Tornillería 4.5 completa",
    ]);
    expect(o.piezas.filter((x) => x.opcional).map((x) => x.clave)).toEqual(["060.725.5338"]);
    expect(ajustada(o)).toBe(false);
  });

  it("sin número se pide igual, y los juegos van sin campos", () => {
    const b = { opciones: [opcionDeSistema(DHS)], observaciones: "  Arco   en C " };
    expect(faltaParaPedir(b)).toBeNull();
    expect(cargaDePedido(b)).toEqual({
      observaciones: "Arco en C",
      opciones: [
        {
          sistema_id: "s1",
          renglones: [
            {
              tipo: "pieza",
              clave: "060.725.6609",
              medida: null,
              cantidad: null,
              complemento: null,
            },
            {
              tipo: "pieza",
              clave: "060.046.1263",
              medida: "2.0 mm",
              cantidad: null,
              complemento: null,
            },
            { tipo: "juego", juego_id: "j1" },
          ],
        },
      ],
    });
  });

  it("la misma clave cabe con otra medida, no dos veces igual", () => {
    let o = agregarPieza(opcionAMedida(), {
      clave: "060.046.1263",
      nombreCorto: "Kirschner liso",
      descripcion: K,
    });
    o = cambiarPieza(o, o.piezas[0].uid, { complemento: "2.0 mm" });
    const r = otraMedida(o, o.piezas[0].uid);
    const con = (complemento: string) => ({
      opciones: [cambiarPieza(r.opcion, r.uid, { complemento })],
      observaciones: "",
    });
    expect(faltaParaPedir(con("1.6 mm"))).toBeNull();
    expect(faltaParaPedir(con("2 mm"))).toBe("Kirschner liso está dos veces: ponle otra medida");
    // Al guardarlo como sistema, el calibre escrito es la medida fija.
    expect(comoSistema(con("1.6 mm").opciones[0])).toEqual([
      { clave: "060.046.1263", medida: "2.0 mm", opcional: false },
      { clave: "060.046.1263", medida: "1.6 mm", opcional: false },
    ]);
  });

  it("dice qué falta", () => {
    expect(faltaParaPedir({ opciones: [], observaciones: "" })).toBe("Elige el sistema");
    expect(faltaParaPedir({ opciones: [opcionAMedida()], observaciones: "" })).toBe(
      "Deja al menos una pieza en cada opción",
    );
  });

  it("sugiere el largo cuando el calibre ya está fijo", () => {
    const [, k] = opcionDeSistema(DHS).piezas;
    expect(sugerenciasDePieza(k)[0]).toBe("largo 150 mm");
    expect(
      sugerenciasDePieza({
        ...k,
        medida: null,
        nombre: "Tornillo cortical",
        tipoClave: "tornillo",
        descripcion: "Tornillo. Longitud de 30.0 mm a 45.0 mm.",
      }),
    ).toEqual(["todas las medidas", "largo 30 a 45 mm"]);
  });
});

const PEDIDO = pedidoDe({
  estado: "confirmado",
  es_jefe: true,
  abierto: true,
  solicitud_id: "m1",
  version: 3,
  nombre: "DHS",
  opcion_confirmada: 2,
  dia: "2026-12-30",
  opciones: [
    {
      id: "o1",
      orden: 1,
      sistema_id: "s1",
      nombre: "DHS",
      estado: "sin_existencia",
      renglones: [
        { tipo: "pieza", clave: "060.725.6609", nombre: "Placa DHS 135°", cantidad: 1 },
        { tipo: "juego", juego_id: "j1", nombre: "Tornillería 4.5 completa", claves: [] },
      ],
      respuestas: [
        { empresa: "Ficticia", estado: "sin_existencia", completa: false, faltan: ["x"] },
      ],
      sin_contrato: [{ clave: "060.899.1030", nombre: "Esponjosa 6.5", juego: "Tornillería 4.5" }],
    },
    {
      id: "o2",
      orden: 2,
      nombre: "DCS",
      estado: "confirmada",
      renglones: [],
      sin_contrato: [{ clave: "060.899.1030", nombre: "Esponjosa 6.5", juego: null }],
    },
  ],
});

describe("el pedido guardado", () => {
  it("dice la opción confirmada y dónde va lo que nadie trae", () => {
    expect(textoDePedido(PEDIDO)).toBe("Confirmado · opción 2: DCS");
    expect(sinContratoDe(PEDIDO)).toEqual([
      {
        clave: "060.899.1030",
        nombre: "Esponjosa 6.5",
        donde: "opción 1, en Tornillería 4.5; opción 2",
      },
    ]);
  });

  it("explica el momento del pedido", () => {
    const con = (x: object) => notaDePedido({ ...PEDIDO, ...x })?.texto ?? null;
    expect(con({})).toBeNull();
    expect(con({ cambioDeHora: true })).toMatch(/sigue confirmado/);
    expect(con({ estado: "solicitado", sinConfirmar: true })).toMatch(/Es para hoy/);
    expect(con({ estado: "solicitado", reconfirmar: true, diaAntes: "2026-12-27" })).toBe(
      "Cambió de día (era 27 dic 2026): el proveedor confirma otra vez.",
    );
  });

  it("al cambiarlo ofrece lo que su sistema tiene y no se pidió, sin ponerlo", () => {
    const [o] = borradorDePedido(PEDIDO).opciones;
    const c = completarConSistema(o, DHS);
    expect(puestas(c).map((x) => x.clave ?? x.juegoId)).toEqual(["060.725.6609", "j1"]);
    expect(c.piezas.filter((x) => !x.puesta).length).toBe(3);
  });

  it("lee el vale", () => {
    expect(valeDe({})).toBeNull();
    const v = valeDe({ folio: 7, paciente: "Ana Prueba", solicita: { nombre: "Dra. X" } });
    expect(v?.solicita?.nombre).toBe("Dra. X");
  });
});

describe("elegir sistema", () => {
  const f = (id: string, nombre: string, para: string, extra: object = {}): FilaSistema => ({
    id,
    nombre,
    region: "cadera",
    para,
    origen: "sugerido",
    porRevisar: false,
    activo: true,
    piezas: 1,
    juegos: 0,
    cie9Prefijos: ["79.35"],
    version: 1,
    ...extra,
  });
  const L = [
    f("a", "Fémur distal", "fractura supracondílea"),
    f("b", "DHS", "fractura intertrocantérica"),
    f("c", "Tibia", "tibia", { cie9Prefijos: ["79.36"] }),
    f("d", "Viejo", "intertrocantérica", { activo: false }),
  ];
  it("primero los de esa operación y ese hueso; nunca los desactivados", () => {
    expect(sugeridosPara(L, "79.35", "Fractura Intertrocanterica").map((s) => s.id)).toEqual([
      "b",
      "a",
    ]);
    expect(sugeridosPara(L, null)).toEqual([]);
    expect(buscarEnSistemas(L, "SUPRACONDILEA").map((s) => s.id)).toEqual(["a"]);
  });
  it("sin código de operación, por el diagnóstico (con los sistemas de fábrica)", () => {
    const sql = readFileSync("supabase/migrations/1272_material_sistemas_datos.sql", "utf8");
    const fabrica = [
      ...sql.matchAll(/^ {6}\('([^']+)', '([^']+)', '([^']*)', (?:true|false)\)/gm),
    ].map(([, nombre, region, para]) => f(nombre, nombre, para, { region, cie9Prefijos: [] }));
    expect(fabrica.length).toBe(141);
    const primeros = (dx: string) =>
      sugeridosPorDiagnostico(fabrica, dx)
        .slice(0, 4)
        .map((s) => s.nombre);
    expect(primeros("Fractura transtrocantérica izquierda")[0]).toBe("DHS");
    expect(primeros("Fractura de cuello femoral derecho")).toContain(
      "Cuello femoral canulados 7.0",
    );
    expect(primeros("Fractura de diáfisis femoral izquierda")[0]).toBe(
      "Clavo de fémur anterógrado",
    );
    expect(primeros("FRACTURA DE LA EPIFISIS INFERIOR DEL RADIO")[0]).toBe(
      "Radio distal placa volar",
    );
    expect(primeros("Fractura de peroné distal, Weber B")).toContain("Tobillo tercio de tubo");
    // Lo que no dice dónde no sugiere nada.
    for (const dx of [
      "",
      "Fractura expuesta, tercio medio",
      "Fractura de C6 estable, con collarín",
    ])
      expect(primeros(dx), dx).toEqual([]);
    expect(sugeridosPorDiagnostico(L, "Fractura transtrocantérica").map((s) => s.id)).toEqual([
      "b",
    ]);
  });
});
