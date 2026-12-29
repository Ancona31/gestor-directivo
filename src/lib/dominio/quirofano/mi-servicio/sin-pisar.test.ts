import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { leerReemplazo, textoLugar, type LugarBd } from "../lugar";
import { completarPaso, inverso, type PasoDeshacer } from "./deshacer";
import { envioDe, textosDeDeshecho, textosDeOp, vistoDe } from "./sin-pisar";
import type { LecturaMiServicio } from "./tipos";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const FECHA = "2027-01-05"; // martes
const cirugia = (id: string, nombre: string, espacio: number) => ({
  espacio,
  extra: false,
  prestamo: null,
  bloqueo: null,
  cirugia: {
    programacionId: id,
    salaId: "s1",
    fecha: FECHA,
    turno: "matutino",
    espacio,
    turnoCompleto: false,
    duracionMin: 60,
    colocadaEn: "2027-01-01T10:00:00+00:00",
    paciente: { nombre, iniciales: "", edad: null, nss: null },
  },
});
const lectura = {
  zona: "America/Mexico_City",
  salas: [{ id: "s1", nombre: "Sala 1" }],
  fueraDeTurno: [],
  turnos: [
    {
      salaId: "s1",
      fecha: FECHA,
      turno: "matutino",
      espacios: [cirugia(A, "Ana Uno", 1), cirugia(B, "Beto Dos", 2)],
    },
  ],
} as unknown as LecturaMiServicio;
const lugar = (espacio: number, turno: "matutino" | "vespertino" = "matutino") => ({
  salaId: "s1",
  fecha: FECHA,
  turno,
  espacio,
});
const enBase = (espacio: number, turno: "matutino" | "vespertino" = "matutino"): LugarBd => ({
  sala_id: "s1",
  fecha: FECHA,
  turno,
  espacio,
  turno_completo: false,
});
const dato = (ahora: unknown, cual = "lugar"): DatoCambiado => ({
  dato: cual,
  ahora,
  por: { nombre: "Beto Dos", tipo: "jefe", grado: null, tu: false },
  en: "2027-01-01T11:00:00Z",
});

describe("lo que se veía", () => {
  it("mover: el lugar y cuándo la pusieron ahí, no la versión", () => {
    expect(
      vistoDe({ op: "mover", programacionId: B, lugar: lugar(1, "vespertino") }, lectura),
    ).toEqual({
      lugar: enBase(2),
      colocada_en: "2027-01-01T10:00:00+00:00",
    });
  });
  it("de la cola, sin lugar; el tiempo y el orden, solos", () => {
    const ref = { tipo: "cirugia", id: "c" } as const;
    expect(vistoDe({ op: "programar", ref, lugar: lugar(1), duracionMin: 60 }, lectura)).toEqual({
      lugar: null,
    });
    expect(vistoDe({ op: "duracion", programacionId: A, duracionMin: 90 }, lectura)).toEqual({
      tiempo: 60,
    });
    expect(
      vistoDe(
        { op: "ordenarTurno", salaId: "s1", fecha: FECHA, turno: "matutino", orden: [B, A] },
        lectura,
      ),
    ).toEqual({ orden: [A, B] });
  });
  it("si no se sabe qué se veía, se guarda como antes", () => {
    expect(vistoDe({ op: "mover", programacionId: "z", lugar: lugar(1) }, lectura)).toBeUndefined();
    expect(vistoDe({ op: "desprogramar", programacionId: A }, null)).toBeUndefined();
  });
  it("confirmar el festivo no lo hace otro envío; otro lugar, sí", () => {
    const op = { op: "mover", programacionId: A, lugar: lugar(2) } as const;
    expect(envioDe({ ...op, festivoOk: true } as typeof op)).toEqual(envioDe(op));
    expect(envioDe({ ...op, lugar: lugar(1) })).not.toEqual(envioDe(op));
  });
});

describe("la tarjeta", () => {
  it("mover: dónde está, dónde la quería y dónde estaba al abrir", () => {
    const op = { op: "mover", programacionId: A, lugar: lugar(2, "vespertino") } as const;
    const t = textosDeOp(op, dato(enBase(1, "vespertino")), vistoDe(op, lectura)!, { lectura });
    expect(t).toMatchObject({
      titulo: "Ya la cambiaron de lugar",
      ahora: "Sala 1 · mar 5 · Vespertino · espacio 1",
      tuyo: "Sala 1 · mar 5 · Vespertino · espacio 2",
      alAbrir: "Al abrir estaba en Sala 1 · mar 5 · Matutino · espacio 1",
      textoDejar: "Dejar el de ahora",
      textoPoner: "Poner el mío",
      descripcion: "Ana Uno",
    });
  });
  it("programar una que ya tiene lugar, y regresarla a la cola", () => {
    const ref = { tipo: "cirugia", id: "c" } as const;
    const op = { op: "programar", ref, lugar: lugar(2), duracionMin: 60 } as const;
    expect(
      textosDeOp(op, dato(enBase(1)), { lugar: null }, { lectura, nombre: "Carla" }),
    ).toMatchObject({
      titulo: "Ya tiene lugar",
      alAbrir: "Al abrir estaba en la cola",
      descripcion: "Carla",
    });
    const q = { op: "desprogramar", programacionId: A } as const;
    expect(textosDeOp(q, dato(enBase(2)), vistoDe(q, lectura)!, { lectura })).toMatchObject({
      tuyo: "Regresarla a la cola",
      textoPoner: "Regresarla a la cola",
    });
    expect(textoLugar(null, () => "x")).toBe("En la cola");
  });
  it("el orden, por nombre; la que ya no está en el turno solo se dice dónde quedó", () => {
    const op = {
      op: "ordenarTurno",
      salaId: "s1",
      fecha: FECHA,
      turno: "matutino",
      orden: [B, A],
    } as const;
    const o = { ...op, orden: [...op.orden] };
    const visto = { orden: [A, B] };
    expect(textosDeOp(o, dato([A, B], "orden"), visto, { lectura })).toMatchObject({
      ahora: "1. Ana Uno\n2. Beto Dos",
      tuyo: "1. Beto Dos\n2. Ana Uno",
      descripcion: "Sala 1 · mar 5 · Matutino",
    });
    expect(textosDeOp(o, dato(enBase(1, "vespertino")), visto, { lectura })).toMatchObject({
      sinPoner: "Ya no está en este turno.",
    });
  });
  it("al deshacer: cómo la dejé y cómo está", () => {
    const op = { op: "mover", programacionId: A, lugar: lugar(1) } as const;
    expect(
      textosDeDeshecho(
        op,
        dato(enBase(2, "vespertino")),
        { lugar: enBase(1, "vespertino") },
        { lectura },
      ),
    ).toEqual({
      tuyo: "Sala 1 · mar 5 · Vespertino · espacio 1",
      ahora: "Sala 1 · mar 5 · Vespertino · espacio 2",
      descripcion: "Ana Uno",
    });
  });
});

describe("«Deshacer» con lo que contestó la base", () => {
  const reemplazo = (antes: LugarBd | null, mas: object = {}) =>
    leerReemplazo({
      cambio: true,
      antes: { lugar: antes, tiempo: 75, ...mas },
      quedo: { lugar: enBase(2, "vespertino"), colocada_en: "2027-01-01T12:00:00Z" },
    });
  const mover: PasoDeshacer = {
    tipo: "mover",
    programacionId: "a",
    desde: { ...lugar(1), completo: false },
    hacia: { ...lugar(2, "vespertino"), completo: false },
  };
  it("regresa a lo que ese guardado reemplazó, no a lo que se veía, y manda cómo quedó", () => {
    const paso = completarPaso(mover, {
      reemplazo: reemplazo(enBase(2), { hora_fija: "2027-01-05T15:15:00Z" }),
    })!;
    expect(inverso(paso)).toMatchObject({
      op: "mover",
      lugar: { espacio: 2, turno: "matutino" },
      visto: { lugar: enBase(2, "vespertino"), colocada_en: "2027-01-01T12:00:00Z" },
      deshacer: { hora_fija: "2027-01-05T15:15:00Z" },
    });
  });
  it("si ya estaba igual, no hay nada que deshacer", () => {
    expect(completarPaso(mover, { reemplazo: leerReemplazo({ cambio: false }) })).toBeNull();
    expect(completarPaso(mover, { cambio: false })).toBeNull();
  });
  it("si se perdió la respuesta, con lo que se mandó", () => {
    const paso = completarPaso(mover, { programacionId: "a" })!;
    expect(inverso(paso)).toMatchObject({
      lugar: { espacio: 1 },
      visto: { lugar: enBase(2, "vespertino") },
    });
  });
  it("quitar una reprogramada: deshacerlo la reprograma, con su cirugía y no con su estancia", () => {
    const paso: PasoDeshacer = {
      tipo: "desprogramar",
      programacionId: "p",
      ref: { tipo: "estancia", id: "e" },
      lugar: { ...lugar(1), completo: false },
      duracionMin: 60,
    };
    const de = (suspendida: boolean) =>
      inverso(
        completarPaso(paso, { suspendida, cirugiaId: "c", reemplazo: reemplazo(enBase(1)) })!,
      );
    expect(de(true)).toMatchObject({
      op: "programar",
      suspendida: true,
      ref: { tipo: "cirugia", id: "c" },
      visto: { lugar: null },
    });
    expect(de(false)).toMatchObject({ op: "programar", ref: { tipo: "estancia", id: "e" } });
    expect(de(false)).not.toMatchObject({ suspendida: true });
  });
  it("programar: a la cola (o a Suspendidas); encima de donde otra persona la tenía, a ese lugar", () => {
    const paso: PasoDeshacer = {
      tipo: "programar",
      programacionId: "",
      ref: { tipo: "cirugia", id: "c" },
      lugar: { ...lugar(2, "vespertino"), completo: false },
      duracionMin: 60,
    };
    expect(
      inverso(
        completarPaso(paso, {
          programacionId: "p",
          reemplazo: reemplazo(null, { suspension_id: "s" }),
        })!,
      ),
    ).toMatchObject({
      op: "desprogramar",
      programacionId: "p",
      deshacer: { suspension_id: "s" },
    });
    expect(
      inverso(completarPaso(paso, { programacionId: "p", reemplazo: reemplazo(enBase(1)) })!),
    ).toMatchObject({
      op: "mover",
      lugar: { espacio: 1 },
    });
  });
  it("quitar la fecha: vuelve a su lugar y con su tiempo; ordenar, cada una a su espacio", () => {
    const paso: PasoDeshacer = {
      tipo: "desprogramar",
      programacionId: "a",
      ref: { tipo: "cirugia", id: "c" },
      lugar: { ...lugar(1), completo: false },
      duracionMin: 60,
    };
    expect(inverso(completarPaso(paso, { reemplazo: reemplazo(enBase(2)) })!)).toMatchObject({
      op: "programar",
      lugar: { espacio: 2 },
      duracionMin: 75,
      visto: { lugar: null },
    });
    const orden: PasoDeshacer = {
      tipo: "ordenar",
      ...lugar(1),
      antes: ["a", "b"],
      despues: ["b", "a"],
    };
    expect(
      inverso(
        completarPaso(orden, {
          cambio: true,
          espacios: [
            { id: "a", espacio: 1 },
            { id: "b", espacio: 3 },
          ],
          turno: [{ programacionId: "b" }, { programacionId: "c" }, { programacionId: "a" }],
        })!,
      ),
    ).toMatchObject({
      orden: ["a", "b"],
      visto: ["b", "c", "a"],
      espacios: [
        { id: "a", espacio: 1 },
        { id: "b", espacio: 3 },
      ],
    });
  });
});
