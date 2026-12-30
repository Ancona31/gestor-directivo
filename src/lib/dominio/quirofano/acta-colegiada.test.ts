import { describe, expect, it } from "vitest";
import {
  actaDeLaBase,
  apellidos,
  datosParaCopiar,
  estadoCaptura,
  huellaCaptura,
  problemaFotoActa,
  programacionPublicaDeLaBase,
  semanaCorta,
  tableroPorDia,
  textoCambio,
  textoCopiarTodo,
  textoSemana,
  TOKEN_ENLACE,
} from "./acta-colegiada";

const CIRUGIA = {
  id: "p1",
  sala_id: "s1",
  fecha: "2026-12-15",
  turno: "matutino",
  hora_inicio: "09:00",
  hora_fin: "10:30",
  duracion_min: 90,
  estado: "programada",
  cancelada: false,
  servicio: { abreviatura: "URO", nombre: "Urología", color: 3 },
  paciente: "Paciente Prueba Once",
  nss: "12345678903",
  agregado: "1M1990OR",
  edad: 60,
  diagnostico: "Hiperplasia de la próstata",
  diagnostico_cie10: "N40",
  procedimiento: "Resección transuretral",
  procedimiento_cie9: "60.29",
  cirujano: "Dr. Cirujano Once",
  sangre: { paquetes: 2, tipo: "O-" },
  hospitalizado: { cama: "12" },
};

describe("acta", () => {
  it("lee el contenido congelado y arma el tablero por día, sala y turno", () => {
    const a = actaDeLaBase({
      id: "a1",
      tipo: "acta",
      numero: "51/2026",
      generada_en: "2026-12-10T19:42:00Z",
      contenido: {
        unidad: "Hospital de prueba",
        zona: "America/Mexico_City",
        desde: "2026-12-14",
        hasta: "2026-12-20",
        junta_en: "2026-12-10T18:00:00Z",
        moderador: { nombre: "Jefe", cargo: "Jefe de Ortopedia" },
        tablero: {
          desde: "2026-12-14",
          hasta: "2026-12-20",
          salas: [{ id: "s1", nombre: "Sala 1" }],
          turnos: [{ turno: "matutino", inicio: "08:00", fin: "14:00" }],
          cirugias: [CIRUGIA, { ...CIRUGIA, id: "p2", hora_inicio: "08:00", turno: null }],
        },
        junta: { asistentes: [{ nombre: "Ana", cargo: "Jefa" }], compromisos: [] },
      },
    });
    expect(a.tipo).toBe("acta");
    expect(a.encabezado.moderador.cargo).toBe("Jefe de Ortopedia");
    expect(a.tablero!.cirugias[0]).toMatchObject({
      cama: "12",
      sangre: { paquetes: 2, tipo: "O-" },
    });
    const dias = tableroPorDia(a.tablero!);
    expect(dias).toHaveLength(7);
    expect(dias[1].titulo).toBe("Martes 15 de diciembre");
    expect(dias[1].salas[0].turnos.map((t) => t.turno)).toEqual(["matutino", null]);
    expect(dias[0].salas).toEqual([]);
    expect(a.junta!.asistentes[0]).toEqual({ nombre: "Ana", cargo: "Jefa", servicio: null });
  });
  it("pone la semana y los cambios en llano", () => {
    expect(textoSemana("2026-12-14", "2026-12-20")).toBe(
      "semana del lunes 14 al domingo 20 de diciembre de 2026",
    );
    expect(textoSemana("2026-12-28", "2027-01-03")).toBe(
      "semana del lunes 28 de diciembre al domingo 3 de enero de 2027",
    );
    const k = {
      programacionId: "p",
      tipo: "movida",
      en: "2026-12-15T16:30:00Z",
      motivo: "Acuerdo",
      por: null,
      solicito: null,
      paciente: "P",
      servicio: "URO",
      antes: { sala: "Sala 1", fecha: "2026-12-15", horaInicio: "09:00", horaFin: "10:00" },
      despues: { sala: "Sala 2", fecha: "2026-12-16", horaInicio: "10:00", horaFin: "11:00" },
    };
    expect(textoCambio(k, "America/Mexico_City")).toBe(
      "Cambió el martes 15 a las 10:30: pasó del martes 15 al miércoles 16, de Sala 1 a Sala 2 y de las 09:00 a las 10:00",
    );
    expect(textoCambio({ ...k, tipo: "cancelada", despues: null }, "America/Mexico_City")).toBe(
      "Cambió el martes 15 a las 10:30: se canceló",
    );
    expect(apellidos("Paciente Prueba Once")).toBe("Prueba Once");
  });
});

describe("programación pública", () => {
  it("nunca deja pasar la cama y reconoce los estados sin datos", () => {
    const p = programacionPublicaDeLaBase({
      estado: "publicada",
      zona: "America/Tijuana",
      huella: "h1",
      faltan_ms: 5000,
      unidad: "H",
      semanas: [
        {
          desde: "2026-12-14",
          hasta: "2026-12-20",
          salas: [{ id: "s1", nombre: "Sala 1" }],
          turnos: [],
          cirugias: [CIRUGIA],
          cambios: [],
        },
        { desde: "2026-12-21", hasta: "2026-12-27" },
      ],
    });
    expect(p).toMatchObject({ estado: "publicada", huella: "h1", faltanMs: 5000 });
    if (p.estado === "publicada") {
      expect(p.semanas.map((s) => [s.unidad, s.desde])).toEqual([
        ["H", "2026-12-14"],
        ["H", "2026-12-21"],
      ]);
      expect(p.semanas[0].cirugias[0].cama).toBeNull();
    }
    expect(
      programacionPublicaDeLaBase({ estado: "sin_autorizar", huella: "h0", semanas: [CIRUGIA] }),
    ).toEqual({ estado: "sin_autorizar", huella: "h0" });
    expect(programacionPublicaDeLaBase({ estado: "otra" })).toEqual({ estado: "no_disponible" });
    expect(programacionPublicaDeLaBase(null)).toEqual({ estado: "no_disponible" });
  });
  it("sin la zona del hospital no se supone una: no se enseña", () => {
    expect(programacionPublicaDeLaBase({ estado: "publicada", semanas: [] })).toEqual({
      estado: "no_disponible",
    });
  });

  it("da cada dato para copiar y la palomita se invalida si cambia", () => {
    const p = programacionPublicaDeLaBase({
      estado: "publicada",
      zona: "America/Tijuana",
      semanas: [{ desde: "2026-12-14", hasta: "2026-12-20", cirugias: [CIRUGIA] }],
    });
    if (p.estado !== "publicada") throw new Error("no");
    expect(p.semanas[0].zona).toBe("America/Tijuana");
    const c = p.semanas[0].cirugias[0];
    const datos = datosParaCopiar(c, "Sala 1");
    // El botón del NSS lleva solo el número, aunque se vea separado.
    expect(datosParaCopiar({ ...c, nss: "9801 46 0001" }, "Sala 1")[1]).toMatchObject({
      valor: "9801 46 0001",
      copia: "9801460001",
    });
    expect(datos.map((d) => d.etiqueta)).toEqual([
      "Nombre completo",
      "NSS",
      "Agregado",
      "Edad",
      "Diagnóstico",
      "Código CIE-10",
      "Operación",
      "Código CIE-9",
      "Cirujano",
      "Sala",
      "Fecha",
      "Hora",
      "Duración",
      "Sangre",
    ]);
    expect(datos.find((d) => d.etiqueta === "Fecha")).toMatchObject({
      valor: "15/12/2026",
      detalle: "Martes",
    });
    expect(datos.find((d) => d.etiqueta === "Sangre")!.valor).toBe("2 paquetes O−");
    expect(textoCopiarTodo(datos.slice(0, 2))).toBe(
      "Nombre completo: Paciente Prueba Once\nNSS: 12345678903",
    );
    const marcas = { p1: huellaCaptura(c) };
    expect(estadoCaptura(c, marcas)).toBe("ok");
    expect(estadoCaptura({ ...c, horaInicio: "10:00" }, marcas)).toBe("revisar");
    expect(estadoCaptura(c, {})).toBe("");
  });
  it("lee la forma sin ids de la página (clave opaca y sala por nombre)", () => {
    const sinIds = Object.fromEntries(
      Object.entries(CIRUGIA).filter(([k]) => !["id", "sala_id", "hospitalizado"].includes(k)),
    );
    const p = programacionPublicaDeLaBase({
      estado: "publicada",
      zona: "America/Tijuana",
      semanas: [
        {
          desde: "2026-12-14",
          hasta: "2026-12-20",
          salas: ["Sala 1"],
          cirugias: [{ ...sinIds, clave: "0123456789abcdef", sala: "Sala 1" }],
          cambios: [{ clave: "0123456789abcdef", tipo: "movida", en: "2026-12-15T16:30:00Z" }],
        },
      ],
    });
    if (p.estado !== "publicada") throw new Error("no");
    const [s] = p.semanas;
    expect(s.salas).toEqual([{ id: "Sala 1", nombre: "Sala 1" }]);
    expect(s.cirugias[0]).toMatchObject({ id: "0123456789abcdef", salaId: "Sala 1", cama: null });
    expect(s.cambios[0].programacionId).toBe("0123456789abcdef");
    expect(tableroPorDia(s)[1].salas[0].sala.nombre).toBe("Sala 1");
  });
  it("nombra la semana para elegirla", () => {
    expect(semanaCorta("2026-12-14", "2026-12-20")).toBe("14 al 20 dic");
    expect(semanaCorta("2026-12-28", "2027-01-03")).toBe("28 dic al 3 ene");
  });
  it("el token tiene forma fija", () => {
    expect(TOKEN_ENLACE.test("a".repeat(43))).toBe(true);
    expect(TOKEN_ENLACE.test("a".repeat(42))).toBe(false);
    expect(TOKEN_ENLACE.test(`${"a".repeat(42)}/`)).toBe(false);
  });
});

describe("problemaFotoActa", () => {
  const MB = 1024 * 1024;
  it("un PDF de 2 MB pasa (ya no topa con el límite de 1 MB de una acción de servidor)", () => {
    expect(problemaFotoActa("application/pdf", 2 * MB)).toBeNull();
    expect(problemaFotoActa("image/jpeg", 300_000)).toBeNull();
  });
  it("más de 20 MB: dice cuánto pesa y el máximo", () => {
    expect(problemaFotoActa("application/pdf", 21.5 * MB)).toBe(
      "El PDF pesa 21.5 MB y el máximo es 20 MB.",
    );
    expect(problemaFotoActa("image/png", 25 * MB)).toBe("La foto pesa 25 MB y el máximo es 20 MB.");
    expect(problemaFotoActa("application/pdf", 20 * MB)).toBeNull();
  });
  it("otro tipo o vacío", () => {
    expect(problemaFotoActa("image/heic", 1000)).toBe("La foto va en JPG, PNG, WEBP o PDF.");
    expect(problemaFotoActa("application/pdf", 0)).toBe("El archivo está vacío. Elige otro.");
  });
});
