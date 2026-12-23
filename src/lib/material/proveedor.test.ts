import { describe, expect, it } from "vitest";
import {
  alternarRenglon,
  alternarTodo,
  avisosDeSolicitud,
  cambioAlgo,
  concentradoDe,
  firmaDe,
  horario,
  lunesDe,
  marcarNinguna,
  marcasDe,
  nssEnGrupos,
  rangoDeSemana,
  respuestaDe,
  sinTocar,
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
    ).toEqual(["Hora nueva: matutino, 08:00 a 09:30. No tienes que confirmar de nuevo."]);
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
  expect(horario(una(), "America/Tijuana")).toBe("07:00 a 08:30");
  expect(horario({ inicio: null, fin: null }, "America/Tijuana")).toBe("");
  expect(nssEnGrupos("0000000121")).toBe("0000 00 0121");
  expect(
    concentradoDe([{ tipo: "pieza", nombre: "Clavo", claves: ["1"], cantidad: 0, sin_numero: 2 }]),
  ).toMatchObject([{ cantidad: 0, sinNumero: 2, complementos: [] }]);
});
