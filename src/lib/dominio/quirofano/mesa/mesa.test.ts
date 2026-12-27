import { describe, expect, it } from "vitest";
import { proponerEspacios } from "./acomodo";
import { deLaCola, ordenarCola, textoDeSuspendida } from "./cola";
import { espaciosDeServicio, libresDeTurno } from "./contadores";
import { equilibrio, ordenarEquilibrio } from "./equilibrio";
import { armarEspacios } from "./espacios";
import { espaciosALaVista, hayLugar, turnoLleno } from "./lleno";
import { aMinutos, HORARIO_DE_FABRICA } from "./horario";
import { diaCorto, lugarTexto } from "./textos";
import type { CirugiaMesa, ItemCola, LecturaMesa, ProtocoloMesa, TurnoMesa } from "./tipos";

const PROTOCOLO: ProtocoloMesa = {
  completo: true,
  falta: [],
  vpo: true,
  vpa: true,
  labs: true,
  editable: true,
  donadores: 0,
  material: "no_requiere",
};

function item(id: string, dur: number, extra: Partial<ItemCola> = {}): ItemCola {
  return {
    ref: { tipo: "pendiente", id },
    version: 1,
    servicioHospitalId: "uro",
    paciente: { nombre: null, iniciales: "PF", edad: 40, nss: null },
    codigo: "55.04",
    complemento: "",
    cirujano: null,
    duracionMin: dur,
    duracionSugeridaMin: 120,
    protocolo: PROTOCOLO,
    pediatrico: false,
    urgente: false,
    adelantada: false,
    esperaDias: 0,
    subidaEn: "2026-12-01T10:00:00Z",
    ...extra,
  };
}

function chip(sh: string, dur: number, completo = false): CirugiaMesa {
  return {
    programacionId: `p-${sh}-${dur}`,
    version: 1,
    ref: { tipo: "pendiente", id: "x" },
    servicioHospitalId: sh,
    paciente: { nombre: null, iniciales: "AB", edad: 30, nss: null },
    codigo: null,
    complemento: "",
    cirujano: null,
    duracionMin: dur,
    inicio: "",
    fin: "",
    inicioMin: 0,
    finMin: 0,
    estado: "apartado",
    origen: "apartado",
    aceptacion: null,
    porAutorizar: null,
    forzada: false,
    horaFija: false,
    turnoCompleto: completo,
    protocolo: PROTOCOLO,
    pediatrico: false,
    avisos: [],
    cedidaA: null,
    salaId: "s1",
    fecha: "2026-12-28",
    turno: "matutino",
    espacio: 1,
  };
}

function turno(
  salaId: string,
  fecha: string,
  t: TurnoMesa["turno"],
  chips: CirugiaMesa[] = [],
  abierto = true,
): TurnoMesa {
  const base = {
    salaId,
    fecha,
    turno: t,
    jornada: "entre_semana" as const,
    abierto,
    soloServicioHospitalId: null,
    permitidos: null,
    horario: aMinutos(HORARIO_DE_FABRICA[t]),
    turnoCompleto: chips.some((c) => c.turnoCompleto),
  };
  const filas = chips.map((c, i) => ({
    espacio: i + 1,
    duracionMin: c.duracionMin,
    turnoCompleto: c.turnoCompleto,
    horaFija: false,
    cirugia: c,
  }));
  return { ...base, ...armarEspacios(base, filas, 2, 180) };
}

function lectura(turnos: TurnoMesa[]): LecturaMesa {
  return {
    lunes: "2026-12-28",
    dias: ["2026-12-28"],
    fase: "en_sesion",
    ciclo: null,
    rol: "moderador",
    miServicioHospitalId: null,
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180 },
    salas: [
      { id: "s1", nombre: "Sala 1", orden: 1 },
      { id: "s2", nombre: "Sala 2", orden: 2 },
    ],
    turnos,
    servicios: [
      {
        id: "uro",
        abreviatura: "URO",
        nombre: "Urología",
        color: 1,
        icono: "rinon",
        opera: true,
        respondeCompromisos: false,
      },
      {
        id: "cg",
        abreviatura: "CG",
        nombre: "Cirugía general",
        color: 2,
        icono: "bisturi",
        opera: true,
        respondeCompromisos: false,
      },
      {
        id: "bs",
        abreviatura: "BS",
        nombre: "Banco de sangre",
        color: 0,
        icono: "bolsa",
        opera: false,
        respondeCompromisos: true,
      },
    ],
    fueraDeTurno: [],
    peticiones: [],
    porAutorizar: 0,
    presentes: 0,
    generadoEn: "2026-12-19T00:00:00Z",
  };
}

describe("espacios de un turno", () => {
  it("vacío: dos «+»; lleno con sobra > 180: el extra a la hora que toca", () => {
    const vacio = turno("s1", "2026-12-28", "matutino");
    expect(vacio.espacios.map((e) => e.espacio)).toEqual([1, 2]);
    expect(vacio.extraLibre).toBeNull();
    const lleno = turno("s1", "2026-12-28", "matutino", [chip("uro", 60), chip("cg", 60)]);
    expect(lleno.extraLibre).toBe(3);
    expect(lleno.espacios.at(-1)).toMatchObject({ espacio: 3, extra: true, inicioMin: 600 });
    expect(lleno.quedanMin).toBe(210);
  });

  it("turno completo: un solo espacio, sin extra", () => {
    const t = turno("s1", "2026-12-28", "matutino", [chip("uro", 300, true)]);
    expect(t.espacios).toHaveLength(1);
    expect(t.extraLibre).toBeNull();
    expect(libresDeTurno(t, 2)).toBe(0);
  });
});

describe("turno lleno (1234)", () => {
  const F = "2026-12-28";
  it("una sola que llena el tiempo cuenta como completo; acortada, ya no", () => {
    const lleno = turno("s1", F, "matutino", [chip("uro", 330)]);
    expect(
      turnoLleno(lleno.horario, [
        { espacio: 1, duracionMin: 330, turnoCompleto: false, horaFija: false },
      ]),
    ).toBe(true);
    expect(lleno.espacios).toHaveLength(1);
    expect(libresDeTurno({ ...lleno, turnoCompleto: true }, 2)).toBe(0);
    expect(espaciosDeServicio(lectura([{ ...lleno, turnoCompleto: true }]), "uro")).toBe(2);
    const corta = turno("s1", F, "matutino", [chip("uro", 315)]);
    expect(corta.espacios).toHaveLength(2);
    expect(libresDeTurno(corta, 2)).toBe(1);
  });
  it("marcado a mano: completo dure lo que dure", () => {
    const t = turno("s1", F, "matutino", [chip("uro", 60, true)]);
    expect(t.espacios).toHaveLength(1);
    expect(libresDeTurno(t, 2)).toBe(0);
  });
  it("con 0 minutos no hay lugar aunque sobren espacios; un bloqueo solo no es turno completo", () => {
    const h = aMinutos(HORARIO_DE_FABRICA.matutino);
    const f = (espacio: number, duracionMin: number) => ({
      espacio,
      duracionMin,
      turnoCompleto: false,
      horaFija: false,
    });
    const a = armarEspacios({ horario: h } as never, [f(1, 150), f(2, 180)], 3, 180);
    expect(a).toMatchObject({ quedanMin: 0, extraLibre: null });
    expect(a.espacios).toHaveLength(2);
    expect(turnoLleno(h, [f(1, 150), f(2, 180)])).toBe(false);
    expect(turnoLleno(h, [{ ...f(1, 330), bloqueo: {} }])).toBe(false);
    expect(hayLugar({ abierto: true, turnoCompleto: false, quedanMin: 0 })).toBe(false);
  });
  it("sin minutos se pinta lo puesto y lo prestado libre (su tiempo ya está reservado)", () => {
    const t = {
      abierto: true,
      turnoCompleto: false,
      quedanMin: 0,
      espacios: [{ cirugia: {} }, { prestamo: {} }, {}],
    };
    expect(espaciosALaVista(t)).toHaveLength(2);
    expect(espaciosALaVista({ ...t, quedanMin: 15 })).toHaveLength(3);
  });
});

describe("cola", () => {
  it("urgente o pediátrico, luego adelantada, luego la que más espera", () => {
    const orden = ordenarCola([
      item("a", 60, { esperaDias: 9 }),
      item("b", 60, { adelantada: true }),
      item("c", 60, { pediatrico: true }),
      item("d", 60, { esperaDias: 20 }),
    ]);
    expect(orden.map((i) => i.ref.id)).toEqual(["c", "b", "d", "a"]);
  });
});

describe("Proponer espacios", () => {
  it("pone cada una en el primer espacio donde cabe, sin pasarse", () => {
    const l = lectura([
      turno("s1", "2026-12-28", "matutino", [chip("cg", 300)]),
      turno("s2", "2026-12-28", "matutino"),
      turno("s1", "2026-12-28", "vespertino"),
    ]);
    const p = proponerEspacios(
      l,
      [item("u1", 60), item("u2", 120), item("u3", 300), item("u4", 400)],
      "uro",
    );
    // Orden: día → sala → turno. u1: la Sala 1 matutino ya no cabe (300 + 60 > 330) → su vespertino.
    expect(p[0]).toMatchObject({
      ref: { id: "u1" },
      salaId: "s1",
      turno: "vespertino",
      espacio: 1,
    });
    expect(p[1]).toMatchObject({
      ref: { id: "u2" },
      salaId: "s1",
      turno: "vespertino",
      espacio: 2,
    });
    expect(p[2]).toMatchObject({
      ref: { id: "u3" },
      salaId: "s2",
      turno: "matutino",
      espacio: 1,
      completo: false,
    });
    // 400 no cabe en ningún espacio ni como turno completo (L = 330).
    expect(p.find((x) => x.ref.id === "u4")).toBeUndefined();
  });

  it("no propone lo que no tiene protocolo ni lo de otro servicio", () => {
    const l = lectura([turno("s2", "2026-12-28", "matutino")]);
    const p = proponerEspacios(
      l,
      [
        item("x", 60, { protocolo: { ...PROTOCOLO, completo: false } }),
        item("y", 60, { servicioHospitalId: "cg" }),
      ],
      "uro",
    );
    expect(p).toEqual([]);
  });

  it("la larga va al primer turno donde cabe sin pasarse (en un turno vacío, su espacio 1)", () => {
    const l = lectura([
      turno("s1", "2026-12-28", "matutino", [chip("cg", 60)]),
      turno("s2", "2026-12-28", "matutino"),
    ]);
    // Sala 1: 60 + 300 = 360 > 330 → no; Sala 2 vacía: espacio 1.
    expect(proponerEspacios(l, [item("larga", 300)], "uro")).toEqual([
      expect.objectContaining({ salaId: "s2", espacio: 1, completo: false }),
    ]);
  });
});

describe("equilibrio y contadores", () => {
  it("espacios por servicio (turno completo = N) y porcentajes", () => {
    const l = lectura([
      turno("s1", "2026-12-28", "matutino", [chip("uro", 60), chip("cg", 60)]),
      turno("s2", "2026-12-28", "matutino", [chip("uro", 300, true)]),
    ]);
    expect(espaciosDeServicio(l, "uro")).toBe(3);
    const filas = equilibrio(l, { uro: 3, cg: 1 });
    const uro = filas.find((f) => f.servicioHospitalId === "uro")!;
    // capacidad: 4 ocupados + 1 extra libre (Sala 1) = 5
    expect(uro).toMatchObject({ espacios: 3, pendientes: 3, pctEspacios: 60, pctPendientes: 75 });
    expect(ordenarEquilibrio(filas, "pendientes")[0].servicioHospitalId).toBe("uro");
    expect(filas.some((f) => f.servicioHospitalId === "bs")).toBe(false);
  });
});

describe("textos", () => {
  it("lugar", () => {
    expect(diaCorto("2026-12-30")).toBe("mié 30");
    expect(lugarTexto("Sala 1", "2026-12-30", "matutino", "entre_semana", 2, false, false)).toBe(
      "Sala 1 · mié 30 · TM · espacio 2",
    );
    expect(lugarTexto("Sala 2", "2027-01-02", "vespertino", "acumulada", 1, false, true)).toBe(
      "Sala 2 · sáb 2 · Tarde · turno completo",
    );
    expect(lugarTexto("Sala 1", "2026-12-30", "matutino", "entre_semana", 3, true, false)).toMatch(
      /extra/,
    );
  });
});

describe("reprogramar", () => {
  const suspendida = {
    fecha: "2026-12-24",
    causa: "Falta de insumos",
    falta: "Conseguir la placa",
  };
  it("dice la fecha, la causa y lo que falta; si no se sabe la causa, no la inventa", () => {
    expect(textoDeSuspendida(suspendida)).toMatch(
      /^Suspendida .*24 dic · Falta de insumos · Falta: Conseguir la placa$/,
    );
    expect(textoDeSuspendida({ ...suspendida, causa: null, falta: null })).toMatch(
      /^Suspendida [^·]*24 dic$/,
    );
    expect(textoDeSuspendida({ fecha: null, causa: null, falta: null })).toBe("Suspendida");
  });
  it("encuentra en la cola a la que se llegó a programar, sin importar mayúsculas", () => {
    const cola = [item("a1b2", 60), item("c3d4", 60)];
    expect(deLaCola(cola, "C3D4")?.ref.id).toBe("c3d4");
    expect(deLaCola(cola, "e5f6")).toBeUndefined();
  });
});
