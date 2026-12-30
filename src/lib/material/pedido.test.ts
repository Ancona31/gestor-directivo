import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  agregarPieza,
  ajustada,
  borradorDePedido,
  buscarEnSistemas,
  cambiarPieza,
  cargaDePedido,
  diferenciaConLoMandado,
  comoSistema,
  completarConSistema,
  faltaParaPedir,
  notaDePedido,
  porQueDe,
  opcionAMedida,
  opcionDeSistema,
  otraMedida,
  pedidoDe,
  puestas,
  sugerenciasDePieza,
  sugeridosPara,
  sugeridosPorDiagnostico,
  textoDePedido,
  valeDe,
  choqueDeMarca,
  choqueDePedido,
  marcasVistas,
  pedidoVisto,
  dejarPedidoDeAhora,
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
    },
    {
      id: "o2",
      orden: 2,
      nombre: "DCS",
      estado: "confirmada",
      renglones: [],
    },
  ],
});

describe("el pedido guardado", () => {
  it("dice la opción confirmada", () => {
    expect(textoDePedido(PEDIDO)).toBe("Confirmado · opción 2: DCS");
  });

  it("dice por qué volvió a «Solicitado» o no se sabe de cuál cirugía es, solo si la base lo dice", () => {
    const de = (x: object) => porQueDe(pedidoDe(x));
    expect(de({})).toEqual([]);
    expect(de({ estado: "solicitado", reconfirmar: true, dia_antes: "2026-12-27" })).toEqual([]);
    expect(de({ vuelve_por: "cirugia", dia: "2026-12-30" })).toEqual([
      "Vuelve a Solicitado: cambió de cirugía.",
    ]);
    const fecha = { vuelve_por: "fecha", dia: "2026-12-30", dia_antes: "2026-12-27" };
    expect(de(fecha)).toEqual(["Vuelve a Solicitado: cambió la fecha."]);
    expect(de({ ...fecha, dia_antes: null })).toEqual(["Vuelve a Solicitado: ya tiene fecha."]);
    expect(de({ ...fecha, dia: null })).toEqual(["Vuelve a Solicitado: se quedó sin fecha."]);
    // Sin decir dos veces que se quedó sin fecha.
    const sinDia = { estado: "solicitado", reconfirmar: true, dia_antes: "2026-12-27" };
    expect(notaDePedido(pedidoDe(sinDia))?.texto).toMatch(/^Se quedó sin fecha/);
    expect(notaDePedido(pedidoDe({ ...sinDia, vuelve_por: "fecha" }))).toBeNull();
    expect(de({ sin_hora: true })).toEqual([
      "Falta la hora de quirófano: no se sabe de cuál cirugía es.",
    ]);
    // Ya se operó: solo se ve.
    expect(de({ vuelve_por: "cirugia", operada: true })).toEqual([]);
    const [otro] = pedidoDe({ otros: [{ solicitud_id: "m2", ...fecha }] }).otros;
    expect(porQueDe(otro)).toEqual(["Vuelve a Solicitado: cambió la fecha."]);
  });

  it("explica el momento del pedido", () => {
    const con = (x: object) => notaDePedido({ ...PEDIDO, ...x })?.texto ?? null;
    expect(con({})).toBeNull();
    expect(con({ cambioDeHora: true })).toMatch(/sigue confirmado/);
    expect(con({ estado: "solicitado", sinConfirmar: true })).toMatch(/Es para hoy/);
    // Ya pasó su día: ni «es para hoy» ni que el proveedor vaya a contestar.
    const paso = { estado: "solicitado", sinConfirmar: true, paraHoy: false };
    expect(con(paso)).toBeNull();
    expect(con({ ...paso, reconfirmar: true, diaAntes: "2026-12-27" })).toBeNull();
    expect(pedidoDe({ para_hoy: false }).paraHoy).toBe(false);
    expect(pedidoDe({}).paraHoy).toBe(true);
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
    expect(v?.solicita).toMatchObject({ nombre: "Dra. X", matricula: null, suplente: false });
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

describe("dos personas cambian el pedido (1387)", () => {
  const pieza = (nombre: string, cantidad: number | null = 1) => ({
    tipo: "pieza",
    clave: "060.725.1642",
    nombre,
    cantidad,
    complemento: null,
  });
  const p = pedidoDe({
    estado: "confirmado",
    solicitud_id: "m1",
    version: 3,
    observaciones: "Traer motor",
    opciones: [
      { id: "o1", orden: 1, nombre: "DHS", estado: "confirmada", renglones: [pieza("Placa")] },
      {
        id: "o2",
        orden: 2,
        nombre: "PFN",
        estado: "sin_existencia",
        a_mano: "Jefa Ficticia",
        renglones: [],
      },
    ],
  });
  const por = { nombre: "Ana Luna", tipo: "residente", grado: "R3", tu: false };
  const cambio = (dato: string, ahora: unknown) => ({ dato, ahora, por, en: null });

  it("lo visto: qué opciones, qué estaba confirmado y qué se marcó a mano", () => {
    expect(pedidoVisto(p)).toEqual({
      opciones: [{ id: "o1" }, { id: "o2" }],
      observaciones: "Traer motor",
      confirmadas: [{ id: "o1" }],
    });
    expect(pedidoVisto(null)).toEqual({ opciones: [], observaciones: null, confirmadas: [] });
    expect(marcasVistas(p)).toEqual({ o1: null, o2: "sin_existencia" });
  });

  it("con el mismo sistema, dice en qué se distinguen", () => {
    const b = borradorDePedido(p);
    const r = choqueDePedido(b, {
      tipo: "cambio",
      datos: [
        cambio("opciones", [
          { id: "o3", nombre: "DHS", piezas: [pieza("Placa"), pieza("Tornillo", 4)] },
          { id: "o4", nombre: "Clavo", piezas: [] },
        ]),
      ],
    });
    expect(r.choque).toMatchObject({ datos: [{ ahora: "1. DHS con Tornillo ×4\n2. Clavo", por }] });
    expect(r.tuyo).toBe("1. DHS sin Tornillo ×4\n2. PFN");
    expect(r.junto).toBeNull();
  });

  it("si los dos cambian la misma opción, solo qué cambió cada quien, no las listas completas", () => {
    const original = pedidoDe({
      opciones: [
        {
          id: "o1",
          orden: 1,
          nombre: "DHS",
          renglones: [pieza("Placa"), pieza("Tornillo", 4), pieza("Rondana", 2)],
        },
        { id: "o2", orden: 2, nombre: "PFN", renglones: [pieza("Clavo")] },
      ],
    });
    const b = borradorDePedido(original);
    const [placa, tornillo] = b.opciones[0].piezas;
    const mio = {
      ...b,
      opciones: [{ ...b.opciones[0], piezas: [placa, { ...tornillo, cantidad: 6 }] }],
    };
    const chocan = (suyas: unknown[]) => ({
      tipo: "cambio" as const,
      datos: [cambio("opciones", suyas)],
    });
    const dhs = [pieza("Placa"), pieza("Tornillo", 5), pieza("Rondana", 2), pieza("Alambre")];
    const r = choqueDePedido(
      mio,
      chocan([
        { id: "o3", nombre: "DHS", piezas: dhs },
        { id: "o2", nombre: "PFN", piezas: [pieza("Clavo")] },
        { id: "o4", nombre: "Clavo largo", piezas: [] },
      ]),
      original,
    );
    expect(r.choque).toMatchObject({
      datos: [
        {
          ahora: [
            "DHS · Tornillo ×5, antes ×4",
            "DHS · se agregó Alambre ×1",
            "Se agregó Clavo largo",
          ].join("\n"),
        },
      ],
    });
    expect(r.tuyo).toBe(
      ["DHS · Tornillo ×6, antes ×4", "DHS · quitas Rondana", "Quitas PFN"].join("\n"),
    );
    // Quien quitó todo, y quien lo abrió vacío: ahí sí, lo que hay.
    expect(choqueDePedido(mio, chocan([]), original).choque).toMatchObject({
      datos: [{ ahora: "Sin material pedido" }],
    });
    expect(
      choqueDePedido(mio, chocan([{ id: "o3", nombre: "DHS", piezas: dhs }]), pedidoDe({})).tuyo,
    ).toMatch(/^1\. DHS con Tornillo ×6/);
  });

  it("lo confirmado que se iba a cambiar; y solo las observaciones se pueden juntar", () => {
    const b = { ...borradorDePedido(p), observaciones: "Llevar gancho" };
    const confirmado = choqueDePedido(b, {
      tipo: "cambio",
      datos: [cambio("confirmadas", [{ id: "o1", nombre: "DHS" }])],
    });
    expect(confirmado).toMatchObject({
      titulo: "Ya confirmaron lo que cambiaste",
      choque: { datos: [{ ahora: "Confirmado: DHS" }] },
      tuyo: "1. DHS\n2. PFN",
    });
    const texto = choqueDePedido(b, {
      tipo: "cambio",
      datos: [cambio("observaciones", "Sin DHS")],
    });
    expect(texto).toMatchObject({
      tuyo: "Observaciones: «Llevar gancho»",
      junto: "Sin DHS\nLlevar gancho",
    });
  });

  it("lo confirmado que cambiaste: qué pieza y cuántas, con lo de antes", () => {
    const original = pedidoDe({
      opciones: [
        {
          id: "o1",
          orden: 1,
          nombre: "DHS",
          renglones: [pieza("Placa"), pieza("Tornillo", 3), pieza("Rondana", null)],
        },
        { id: "o2", orden: 2, nombre: "PFN", renglones: [pieza("Clavo")] },
      ],
    });
    const b = borradorDePedido(original);
    const [placa, tornillo, rondana] = b.opciones[0].piezas;
    const lo = {
      ...b,
      opciones: [
        {
          ...b.opciones[0],
          piezas: [
            { ...placa, puesta: false },
            { ...tornillo, cantidad: 5 },
            { ...rondana, cantidad: 2 },
            { ...placa, uid: "x", nombre: "Alambre", cantidad: 1 },
          ],
        },
      ],
    };
    const choque = (ids: string[]) => ({
      tipo: "cambio" as const,
      datos: [
        cambio(
          "confirmadas",
          ids.map((id) => ({ id, nombre: id })),
        ),
      ],
    });
    expect(choqueDePedido(lo, choque(["o1", "o2"]), original).tuyo).toBe(
      [
        "DHS · Tornillo ×5, antes ×3",
        "DHS · Rondana ×2, antes sin número",
        "DHS · agregas Alambre ×1",
        "DHS · quitas Placa",
        "Quitas PFN",
      ].join("\n"),
    );
    const otro = { ...b, opciones: [{ ...b.opciones[0], nombre: "DCS", sistemaId: "s9" }] };
    expect(choqueDePedido(otro, choque(["o1"]), original).tuyo).toBe("DCS en lugar de DHS");
  });

  it("«Dejar el de ahora» toma solo lo que chocó y conserva lo demás, con lo que se vio de ello", () => {
    const nuevo = pedidoDe({
      version: 9,
      observaciones: "Sin motor",
      opciones: [
        { id: "o9", orden: 1, nombre: "DCS", estado: "confirmada", renglones: [pieza("X")] },
      ],
    });
    const visto = pedidoVisto(p);
    const lo = { ...borradorDePedido(p), observaciones: "Traer dos motores" };
    lo.opciones = [lo.opciones[1]];

    const porOpciones = dejarPedidoDeAhora(lo, p, visto, nuevo, {
      tipo: "cambio",
      datos: [cambio("opciones", [])],
    });
    expect(porOpciones.borrador.opciones.map((o) => o.nombre)).toEqual(["DCS"]);
    expect(porOpciones.borrador.observaciones).toBe("Traer dos motores");
    expect(porOpciones.visto).toEqual({
      opciones: [{ id: "o9" }],
      confirmadas: [{ id: "o9" }],
      observaciones: "Traer motor",
    });
    expect(porOpciones).toMatchObject({ queda: true, original: { version: 9 } });

    const porObservaciones = dejarPedidoDeAhora(lo, p, visto, nuevo, {
      tipo: "cambio",
      datos: [cambio("observaciones", "Sin motor")],
    });
    expect(porObservaciones.borrador.opciones).toBe(lo.opciones);
    expect(porObservaciones.borrador.observaciones).toBe("Sin motor");
    expect(porObservaciones.visto).toEqual({ ...visto, observaciones: "Sin motor" });

    // Sin nada suyo aparte de lo que chocó, queda el pedido de ahora completo.
    const solo = dejarPedidoDeAhora(
      { ...borradorDePedido(p), opciones: lo.opciones },
      p,
      visto,
      nuevo,
      { tipo: "cambio", datos: [cambio("confirmadas", [{ id: "o1", nombre: "DHS" }])] },
    );
    expect(solo).toMatchObject({ queda: false, borrador: { observaciones: "Sin motor" } });
    expect(solo.visto).toEqual(pedidoVisto(nuevo));
  });

  it("la marca de otra persona, por el nombre de su opción", () => {
    const r = choqueDeMarca(p, "o1", "confirmada", {
      tipo: "cambio",
      datos: [cambio("o2", "confirmada")],
    });
    expect(r.choque).toMatchObject({ datos: [{ ahora: "2. PFN: confirmada" }] });
    expect(r.tuyo).toBe("1. DHS: confirmada");
  });
});

describe("lo que se armó en un formulario contra el pedido que hay", () => {
  const pieza = (clave: string, mas: object = {}) => ({
    tipo: "pieza" as const,
    clave,
    medida: null,
    cantidad: 1,
    complemento: null,
    ...mas,
  });
  const [A, B] = ["060.725.6609", "060.899.1808"];
  const carga = {
    opciones: [
      { sistema_id: "s1", renglones: [pieza(A), pieza(B, { complemento: "36,0 mm" })] },
      { sistema_id: null, renglones: [{ tipo: "juego" as const, juego_id: "j1" }] },
    ],
    observaciones: "Traer motor",
  };
  const hay = (renglones: object[], mas: object = {}) =>
    pedidoDe({
      observaciones: "Traer  motor ",
      opciones: [
        { id: "1", orden: 1, sistema_id: "s1", renglones },
        { id: "2", orden: 2, renglones: [{ tipo: "juego", juego_id: "j1" }] },
      ],
      ...mas,
    });
  const mismas = [pieza(B, { complemento: "36.0mm" }), pieza(A)];

  it("es el mismo aunque cambie el orden de las piezas o cómo se escribió la medida", () => {
    expect(diferenciaConLoMandado(hay(mismas), carga)).toBeNull();
  });
  it.each([
    ["una pieza menos", [mismas[0]]],
    ["otra cantidad", [mismas[0], pieza(A, { cantidad: 2 })]],
    ["sin cantidad", [mismas[0], pieza(A, { cantidad: null })]],
    ["otra medida", [pieza(B, { complemento: "38 mm" }), mismas[1]]],
  ])("es otro con %s", (_, renglones) => {
    expect(diferenciaConLoMandado(hay(renglones), carga)).toBe("opciones");
  });
  it("es otro con otro sistema, otro orden de opciones u otras observaciones", () => {
    const p = hay(mismas);
    const [una, dos] = p.opciones;
    expect(
      diferenciaConLoMandado({ ...p, opciones: [{ ...una, sistemaId: "s2" }, dos] }, carga),
    ).toBe("opciones");
    expect(diferenciaConLoMandado({ ...p, opciones: [dos, una] }, carga)).toBe("opciones");
    expect(diferenciaConLoMandado({ ...p, observaciones: null }, carga)).toBe("observaciones");
  });
});
