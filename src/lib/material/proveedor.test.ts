import { describe, expect, it } from "vitest";
import {
  alternarRenglon,
  alternarTodo,
  avisosDeSolicitud,
  cambioAlgo,
  canceladasDe,
  choqueDeRespuesta,
  concentradoDe,
  firmaDe,
  horario,
  loQueNoChoco,
  loQueQueda,
  loQueVe,
  lunesDe,
  marcarNinguna,
  marcasConLoSuyo,
  marcasDe,
  nssEnGrupos,
  rangoDeSemana,
  respuestaDe,
  sinTocar,
  textoDeCancelada,
  solicitudesDe,
  tieneTodo,
} from "./proveedor";

/** Datos inventados, con la forma de app.solicitudes_del_proveedor. */
const clave = (id: string, x: Record<string, unknown> = {}) => ({
  id,
  clave: "060.725.1642",
  estado: "pendiente",
  contestada: false,
  marcada: false,
  ...x,
});
const pieza = (id: string, x: Record<string, unknown> = {}) => ({
  tipo: "pieza",
  nombre: `Pieza ${id}`,
  cantidad: 1,
  claves: [clave(id, x)],
});
const una = (x: Record<string, unknown> = {}, opciones?: unknown[]) =>
  solicitudesDe([
    {
      solicitud_id: "s1",
      paciente: "Ficticio Uno",
      nss: "0000000121",
      fecha: "2026-06-17",
      turno: "matutino",
      inicio: "2026-06-17T14:00:00+00:00",
      fin: "2026-06-17T15:30:00+00:00",
      estado: "por_confirmar",
      respondible: true,
      opciones_en_total: 2,
      opciones: opciones ?? [
        { opcion_id: "o1", orden: 1, nombre: "DHS", renglones: [pieza("a"), pieza("b")] },
        {
          opcion_id: "o2",
          orden: 2,
          nombre: "PFN",
          renglones: [{ tipo: "juego", nombre: "Tornillería", claves: [clave("c"), clave("d")] }],
        },
      ],
      ...x,
    },
  ])[0];

describe("marcas del proveedor", () => {
  it("nada viene marcado la primera vez y falta tocar las dos opciones", () => {
    const s = una();
    expect(sinTocar(s, marcasDe(s)).map((o) => o.orden)).toEqual([1, 2]);
    expect(cambioAlgo(s, marcasDe(s))).toBe(false);
  });

  it("«Tengo todo» y «No la tengo»: entre las dos listas van todas las claves", () => {
    const s = una();
    let m = alternarTodo(marcasDe(s), s.opciones[0]);
    expect(tieneTodo(m, s.opciones[0])).toBe(true);
    m = marcarNinguna(m, s.opciones[1]);
    expect(sinTocar(s, m)).toEqual([]);
    expect(respuestaDe(s, m)).toEqual({ tengo: ["a", "b"], noTengo: ["c", "d"] });
    // Quitar una casilla: esa cuenta como que no la tiene. Quitar todas: vuelve a faltar.
    m = alternarRenglon(m, "o1", "a");
    expect(respuestaDe(s, m)).toEqual({ tengo: ["b"], noTengo: ["a", "c", "d"] });
    expect(sinTocar(s, alternarRenglon(m, "o1", "b")).map((o) => o.orden)).toEqual([1]);
    // Un juego completo es una sola casilla y manda todas sus claves.
    expect(respuestaDe(s, alternarRenglon(m, "o2", "c")).tengo).toEqual(["b", "c", "d"]);
  });

  it("al reconfirmar vienen puestas, también «No la tengo»", () => {
    const antes = { contestada: true };
    const s = una({ estado: "otra_vez", dia_antes: "2026-06-15", nota: "Llega temprano" }, [
      {
        opcion_id: "o1",
        orden: 1,
        nombre: "DHS",
        renglones: [pieza("a", { ...antes, marcada: true }), pieza("b", antes)],
      },
      { opcion_id: "o2", orden: 2, nombre: "PFN", renglones: [pieza("c", antes)] },
    ]);
    const m = marcasDe(s);
    expect(m).toEqual({
      nota: "Llega temprano",
      opciones: { o1: { si: ["a"], no: false }, o2: { si: [], no: true } },
    });
    expect(sinTocar(s, m)).toEqual([]);
  });

  it("lo que estaba marcando deja de valer si cambia el pedido o el día, no si cambia la hora", () => {
    expect(firmaDe(una({ inicio: "2026-06-17T18:00:00+00:00" }))).toBe(firmaDe(una()));
    expect(firmaDe(una({ fecha: "2026-06-18" }))).not.toBe(firmaDe(una()));
    expect(
      firmaDe(una({}, [{ opcion_id: "o9", orden: 1, nombre: "DHS", renglones: [pieza("z")] }])),
    ).not.toBe(firmaDe(una()));
  });
});

describe("qué se le avisa", () => {
  const textos = (s: ReturnType<typeof una>) =>
    avisosDeSolicitud(s, "America/Mexico_City").map((a) => a.texto);
  it("hoy y urgencias: solo informativo", () => {
    expect(textos(una({ respondible: false, estado: "no_se_confirma" }))).toEqual([
      "Es para hoy: no se confirma. Solo informativo.",
    ]);
    expect(textos(una({ respondible: false, estado: "confirmado" }))).toEqual([
      "Es para hoy: ya no se cambia la respuesta.",
    ]);
  });
  it("otro día: dice cuál era", () => {
    expect(textos(una({ estado: "otra_vez", dia_antes: "2026-06-15" }))).toEqual([
      "Cambió de día: era el lunes 15 de junio. Confirma otra vez.",
    ]);
  });
  it("otra hora el mismo día: solo se avisa", () => {
    expect(
      textos(una({ estado: "confirmado", inicio_antes: "2026-06-17T13:00:00+00:00" })),
    ).toEqual(["Hora nueva: matutino, 08:00–09:30. No tienes que confirmar de nuevo."]);
  });
  it("una opción nueva entre las que ya contestó", () => {
    const s = una({}, [
      {
        opcion_id: "o1",
        orden: 1,
        nombre: "DHS",
        renglones: [pieza("a", { contestada: true, marcada: true })],
      },
      { opcion_id: "o2", orden: 2, nombre: "PFN", renglones: [pieza("c")] },
    ]);
    expect(textos(s)[0]).toMatch(/^Material nuevo: opción 2\./);
  });
  it("la primera vez, nada que avisar", () => expect(textos(una())).toEqual([]));
});

it("días, horas, NSS y concentrado", () => {
  expect(lunesDe("2026-06-21")).toBe("2026-06-15");
  expect(lunesDe("2026-06-15")).toBe("2026-06-15");
  expect(rangoDeSemana("2026-06-29")).toBe("29 de junio al 5 de julio");
  expect(horario(una(), "America/Tijuana")).toBe("07:00–08:30");
  expect(horario({ inicio: null, fin: null }, "America/Tijuana")).toBe("");
  expect(nssEnGrupos("0000000121")).toBe("0000 00 0121");
  expect(
    concentradoDe([{ tipo: "pieza", nombre: "Clavo", claves: ["1"], cantidad: 0, sin_numero: 2 }]),
  ).toMatchObject([{ cantidad: 0, sinNumero: 2, complementos: [] }]);
});

describe("dos personas de la misma empresa", () => {
  const por = { nombre: "Proveedora Uno", tipo: "proveedor", grado: null, tu: false };
  const cambio = (dato: string, ahora: unknown, en = "2026-06-16T15:00:00Z") => ({
    dato,
    ahora,
    por,
    en,
  });
  const envio = { tengo: ["a", "c", "d"], noTengo: ["b"], nota: "" };

  it("lo que vio: el estado de cada clave y la nota", () => {
    const s = una();
    expect(loQueVe(s)).toEqual({
      a: "pendiente",
      b: "pendiente",
      c: "pendiente",
      d: "pendiente",
      nota: null,
    });
    // Hay que confirmarla otra vez: aunque venga marcada, sigue pendiente.
    const otra = una({}, [
      {
        opcion_id: "o1",
        orden: 1,
        nombre: "DHS",
        renglones: [pieza("a", { contestada: true, marcada: true })],
      },
    ]);
    expect(loQueVe(otra).a).toBe("pendiente");
    expect(loQueQueda({ ...envio, nota: " Sí " })).toEqual({
      a: "confirmada",
      b: "sin_existencia",
      c: "confirmada",
      d: "confirmada",
      nota: "Sí",
    });
  });

  it("enseña las piezas por su nombre, juntas, con el último momento; un juego sale una vez", () => {
    const s = una();
    const r = choqueDeRespuesta(s, envio, loQueVe(s), {
      tipo: "cambio",
      datos: [
        cambio("a", "sin_existencia"),
        cambio("c", "sin_existencia", "2026-06-16T15:01:00Z"),
        cambio("d", "sin_existencia"),
        cambio("b", "confirmada"),
      ],
    });
    expect(r.choque).toMatchObject({
      datos: [
        { ahora: "No tenemos: Pieza a, Tornillería", en: "2026-06-16T15:01:00Z", por },
        { ahora: "Tenemos: Pieza b" },
      ],
    });
    expect(r.tuyo).toBe("Tenemos: Pieza a, Tornillería\nNo tenemos: Pieza b");
    expect(r.alAbrir).toBe("Al abrir estaba sin contestar");
    expect(r.notaJunta).toBeNull();
  });

  it("las dos notas se pueden juntar solo si chocó nada más la nota y caben", () => {
    const s = una();
    const nota = (mia: string, mas: object[] = []) =>
      choqueDeRespuesta(s, { ...envio, nota: mia }, loQueVe(s), {
        tipo: "cambio",
        datos: [...(mas as never[]), cambio("nota", "Llega el lunes")],
      });
    expect(nota("Falta el motor")).toMatchObject({
      choque: { datos: [{ ahora: "Nota: «Llega el lunes»" }] },
      tuyo: "Nota: «Falta el motor»",
      notaJunta: "Llega el lunes\nFalta el motor",
    });
    expect(nota("Falta el motor", [cambio("a", "sin_existencia")]).notaJunta).toBeNull();
    expect(nota("x".repeat(295)).notaJunta).toBeNull();
    expect(nota("")).toMatchObject({ tuyo: "Sin nota", notaJunta: null });
  });

  it("«Dejar lo de ahora» suelta solo lo que chocó: lo demás marcado y la nota siguen", () => {
    const s = una();
    const m = { tengo: ["b"], nota: "Llega el lunes" };
    const suyo = loQueNoChoco(s, m, loQueVe(s), {
      tipo: "cambio",
      datos: [cambio("a", "confirmada"), cambio("d", "confirmada")],
    });
    expect(suyo).toMatchObject({ renglones: { b: true }, nota: "Llega el lunes" });
    // Al volver a leer: su compañera tiene la «a» y el juego; la «b» sigue sin contestar.
    const si = { estado: "confirmada", contestada: true, marcada: true };
    const leida = (b: Record<string, unknown>, x: Record<string, unknown> = {}) =>
      una(x, [
        { opcion_id: "o1", orden: 1, nombre: "DHS", renglones: [pieza("a", si), pieza("b", b)] },
        {
          opcion_id: "o2",
          orden: 2,
          nombre: "PFN",
          renglones: [{ tipo: "juego", nombre: "J", claves: [clave("c", si), clave("d", si)] }],
        },
      ]);
    expect(marcasConLoSuyo(leida({}), suyo)).toEqual({
      nota: "Llega el lunes",
      opciones: { o1: { si: ["a", "b"], no: false }, o2: { si: ["c"], no: false } },
    });
    // Alguien contestó la «b» o la nota mientras tanto: eso ya no se pisa.
    const no = { estado: "sin_existencia", contestada: true, marcada: false };
    const otra = marcasConLoSuyo(leida(no, { nota: "Sin motor" }), suyo);
    expect(otra.opciones.o1.si).toEqual(["a"]);
    expect(otra.nota).toBe("Sin motor");
  });

  it("lo que no se tocó no se guarda como suyo", () => {
    const s = una({}, [
      {
        opcion_id: "o1",
        orden: 1,
        nombre: "DHS",
        renglones: [pieza("a", { estado: "confirmada", contestada: true, marcada: true })],
      },
    ]);
    const nada = loQueNoChoco(s, { tengo: ["a"], nota: " " }, loQueVe(s), {
      tipo: "cambio",
      datos: [],
    });
    expect(nada).toMatchObject({ renglones: {}, nota: undefined });
    expect(marcasConLoSuyo(s, nada)).toEqual(marcasDe(s));
  });
});

describe("cirugías canceladas", () => {
  const fila = {
    solicitud_id: "s1",
    paciente: "Ficticio Uno",
    fecha: "2026-06-17",
    turno: "vespertino",
    urgencia: false,
    motivo: "no debe pasar",
  };
  it("solo pasa cuál era; sin fecha no se avisa", () => {
    expect(canceladasDe([fila, { ...fila, fecha: null }])).toEqual([
      {
        id: "s1",
        paciente: "Ficticio Uno",
        fecha: "2026-06-17",
        turno: "vespertino",
        urgencia: false,
      },
    ]);
    expect(canceladasDe(null)).toEqual([]);
  });
  it.each([
    [{}, "Se canceló la cirugía del miércoles 17 de junio, turno vespertino."],
    [{ turno: null }, "Se canceló la cirugía del miércoles 17 de junio."],
    [{ urgencia: true }, "Se canceló la urgencia del miércoles 17 de junio."],
  ])("%o → %s", (x, esperado) => {
    expect(textoDeCancelada(canceladasDe([{ ...fila, ...x }])[0]!)).toBe(esperado);
  });
});
