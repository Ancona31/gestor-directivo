import { describe, expect, it } from "vitest";
import {
  anuncioDelDia,
  cuandoFue,
  errorDelHorario,
  esRutaTele,
  diaCompleto,
  esperaDe,
  filtroDe,
  leerAtencion,
  leerSuspendidos,
  porMedico,
  leerTele,
  limpiarAnuncio,
  mensajeDeFabrica,
  resumenDeTurnos,
  type TurnosDeHoy,
  horaHablada,
} from "./atencion";

const config = { dias: [1, 2, 3, 4, 5], abre: "08:00", cierra: "11:00", cupo: 20 };
// Lunes 28 de diciembre de 2026.
const lunes: TurnosDeHoy = {
  hoy: "2026-12-28",
  config,
  mensaje: null,
  cerrados: [],
  cupo: 20,
  dados: 14,
  quedan: 6,
  porAbrir: false,
};

describe("lo que dice la tele", () => {
  it("cuántos quedan y a qué hora", () => {
    expect(anuncioDelDia(lunes)).toEqual({
      dibujo: "reloj",
      titulo: "Quedan 6 de 20 turnos",
      texto: "Sáquelo con el QR, de 8:00 a 11:00.",
      imagen: null,
    });
    expect(anuncioDelDia(lunes, false).texto).toMatch("Pida el suyo en jefatura");
    expect(anuncioDelDia({ ...lunes, quedan: 1 }).titulo).toBe("Queda 1 de 20 turnos");
  });

  it("cuando se acaban, lo que escribió el jefe o cuándo regresar", () => {
    const sin = { ...lunes, dados: 20, quedan: 0 };
    expect(anuncioDelDia(sin)).toEqual({
      dibujo: "aviso",
      titulo: "Ya no hay turnos hoy",
      texto: "Regrese mañana desde las 8:00.",
      imagen: null,
    });
    expect(anuncioDelDia({ ...sin, mensaje: "Vuelva el lunes." }).texto).toBe("Vuelva el lunes.");
  });

  it("si nunca hubo, todavía no abre o ya pasó la hora, no dice que se acabaron", () => {
    const hoyNo = { ...lunes, cupo: 0, dados: 0, quedan: 0 };
    for (const t of [hoyNo, { ...hoyNo, config: null }, { ...hoyNo, mensaje: "Vuelva el lunes." }])
      expect(anuncioDelDia(t).titulo).toBe("Hoy no hay turnos");
    expect(anuncioDelDia({ ...hoyNo, dados: 3 }).titulo).toBe("Ya no hay turnos hoy");
    expect(anuncioDelDia({ ...lunes, quedan: 0 })).toMatchObject({
      titulo: "La hora de turnos ya pasó",
      texto: "Regrese mañana desde las 8:00.",
    });
    const temprano = { ...lunes, dados: 0, quedan: 20, porAbrir: true };
    expect(anuncioDelDia(temprano)).toMatchObject({
      titulo: "Hoy hay 20 turnos",
      texto: "Se dan de 8:00 a 11:00, con el QR.",
    });
    expect(anuncioDelDia(temprano, false).texto).toBe("Se dan de 8:00 a 11:00, en jefatura.");
  });

  it("el de fábrica nunca manda a un día en que no se atiende", () => {
    const viernes = { ...lunes, hoy: "2027-01-01" };
    expect(mensajeDeFabrica(viernes)).toBe("Regrese el lunes desde las 8:00.");
    expect(mensajeDeFabrica({ ...lunes, cerrados: ["2026-12-29"] })).toBe(
      "Regrese el miércoles desde las 8:00.",
    );
    const soloLunes = { ...config, dias: [1], abre: "13:00" };
    expect(mensajeDeFabrica({ ...lunes, config: soloLunes })).toBe(
      "Regrese el lunes 4 de enero desde las 13:00.",
    );
    expect(mensajeDeFabrica({ ...lunes, config: null })).toBe(
      "Pregunte en jefatura cuándo hay turnos.",
    );
  });

  const QR = { lado: 1, d: "M0 0h1v1h-1z" };
  it("a la tele solo sale lo de la lista, aunque la base mande de más", () => {
    const tele = leerTele(
      {
        estado: "abierta",
        ...lunes,
        ahora: { numero: 11, quien: "Rosa M.", nombre: "Rosa Marea Sol", motivo: "conflicto" },
        siguen: [{ numero: 12, quien: "Iván C.", nss: "0" }],
        quedan: 6,
        anuncios: [{ dibujo: "cama", titulo: null, imagen: "i1", ruta: "servicio/anuncio-i1.jpg" }],
      },
      QR,
    );
    expect(tele).toEqual({
      estado: "abierta",
      ahora: { numero: 11, quien: "Rosa M." },
      siguen: [{ numero: 12, quien: "Iván C." }],
      anuncios: [
        anuncioDelDia(lunes),
        { dibujo: "aviso", titulo: null, texto: null, imagen: "i1" },
      ],
      sinTurnos: null,
      qr: QR,
      quedan: true,
    });
    expect(leerTele(null, null)).toEqual({ estado: "no_disponible" });
    expect(leerTele({ estado: "espera", ahora: {} }, null)).toEqual({ estado: "espera" });
  });

  it("con el del día apagado y sin turnos, lo dice junto al QR", () => {
    const base = {
      estado: "abierta",
      ...lunes,
      dados: 20,
      quedan: 0,
      siguen: [],
      anuncio_del_dia: false,
    };
    expect(leerTele(base, QR)).toMatchObject({
      anuncios: [],
      sinTurnos: "Por hoy ya no hay turnos. Regrese mañana desde las 8:00.",
    });
    expect(leerTele({ ...base, quedan: 2 }, QR)).toMatchObject({ sinTurnos: null, quedan: true });
    expect(leerTele({ ...base, dados: 0, quedan: 20, abre: true }, QR)).toMatchObject({
      sinTurnos: "Los turnos se dan de 8:00 a 11:00. Vuelva a las 8:00.",
      quedan: false,
    });
    expect(leerTele({ ...base, cupo: 0, dados: 0 }, QR)).toMatchObject({
      sinTurnos: "Hoy no hay turnos. Regrese mañana desde las 8:00.",
    });
    expect(leerTele({ ...base, anuncio_del_dia: true }, QR)).toMatchObject({ sinTurnos: null });
  });

  it("su ruta", () => {
    expect(["/tele/x", "/tele", "/telefono", "/"].map(esRutaTele)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe("el jefe", () => {
  it("lee los turnos de hoy", () => {
    const a = leerAtencion({
      ...lunes,
      dias: { "2026-12-29": 5 },
      aviso_min: 30,
      turnos: [
        {
          id: "x",
          numero: 1,
          nombre: "Rosa Marea",
          motivo: "piso",
          fuera_de_cupo: true,
          tomado_en: "2026-12-28T14:00:00Z",
          llamado_en: null,
        },
      ],
    });
    expect(a).toMatchObject({
      avisoMin: 30,
      dias: { "2026-12-29": 5 },
      turnos: [{ numero: 1, fueraDeCupo: true, llamado: null }],
    });
    expect(leerAtencion({ ...lunes }).avisoMin).toBe(20);
  });

  it("las quejas: folio, cuántas de cada médico y la solicitud mientras abre", () => {
    const q = (numero: number, m: string, x: object = {}) => ({
      ...{
        id: `q${numero}`,
        numero,
        fecha: "2026-12-28",
        texto: "x",
        medico: m,
        medico_id: m,
      },
      ...{ nombre: "María Prueba Sol", nss: "0000000014", agregado: null, telefono: null, ...x },
    });
    const { quejas } = leerAtencion(
      {
        quejas: {
          anio: 2026,
          total: 40,
          desde: "2026-12-01",
          primera: null,
          mes: [
            q(3, "Beto", { motivo: "Otra opinión", version_clave: 1 }),
            q(2, "Ana", { motivo: "Otra opinión", version_clave: null }),
            q(1, "Beto"),
          ],
        },
      },
      (id) => `t-${id}`,
    );
    expect(quejas.mes.map((x) => [x.folio, x.solicitud])).toEqual([
      ["2026-3", "t-q3"],
      ["2026-2", null],
      ["2026-1", null],
    ]);
    expect([quejas.desde, quejas.primera]).toEqual(["2026-12-01", null]);
    expect(porMedico(quejas.mes).map((m) => [m.medico, m.cuantas])).toEqual([
      ["Beto", 2],
      ["Ana", 1],
    ]);
  });

  it("quien busca su fecha: cuánto lleva, si está listo y cuántas veces la pidió", () => {
    const caso = (cirugia: object | null, veces = 1) =>
      leerAtencion({
        ...lunes,
        casa: [{ id: "x", motivo: "fecha_cirugia", nss: "0000000014", veces, cirugia }],
      }).casa[0];
    const cirugia = { id: "c", estado: "espera", desde: "2026-12-26", faltan: [] };
    expect(filtroDe("fecha_cirugia")).toBe("fecha_cirugia");
    expect(esperaDe(caso(cirugia, 2))).toBe("2 días · está listo · la pidió 2 veces");
    expect(esperaDe(caso({ ...cirugia, desde: "2026-12-27", faltan: ["val"] }))).toBe(
      "1 día · le falta algo · la pidió 1 vez",
    );
    expect(esperaDe(caso(null))).toBe("la pidió 1 vez");
    expect(diaCompleto("2027-01-12")).toBe("Martes 12 de enero");
  });

  it("los suspendidos: los de Quirófano, primero los de hoy, y a quién se le puede contestar", () => {
    const r = (id: string, fecha: string, x: object = {}, s: object = {}) => ({
      ...{ cirugia_id: id, origen: "piso" as const, paciente: `Prueba ${id}`, nss: null },
      ...{ agregado: null, cama: "7", ...x },
      suspension: { fecha, causa_texto: "Sin insumos", que_falta: null, motivo: null, ...s },
    });
    const cola = [
      r("a", "2026-12-26", { origen: "externa", cama: null, colegiada: true }),
      r("b", "2026-12-28", {}, { que_falta: "Placa", motivo: "Todavía no está listo" }),
    ];
    const p = { persona: "p", telefono: "5550000014", respuesta: "Le llamamos hoy" };
    const suyos = [{ id: "b", entradas: [p] }];
    const [b, a] = leerSuspendidos(cola, suyos, lunes.hoy);
    expect([b.id, b.telefono, b.respuesta, b.motivo]).toEqual([
      "b",
      "5550000014",
      "Le llamamos hoy",
      "suspendida",
    ]);
    expect(b.suspension).toEqual({
      ...{ fecha: "2026-12-28", de: "Piso, cama 7", causa: "Sin insumos\nPlaca" },
      ...{ detiene: "Todavía no está listo", persona: "p", entradas: [], colegiada: false },
    });
    expect(a).toMatchObject({ telefono: null, nombre: "Prueba a" });
    expect(a.suspension).toMatchObject({ de: "Consulta externa", detiene: null, colegiada: true });
    // Entró más de una persona con sus datos: no se toma a ninguna; cada una trae lo suyo.
    const q = { ...p, persona: "q", nombre: "Prueba B", telefono: "5550000066", respuesta: null };
    const [dos] = leerSuspendidos(cola, [{ id: "b", entradas: [q, p] }], lunes.hoy);
    expect(dos).toMatchObject({ telefono: null, respuesta: null, suspension: { persona: null } });
    expect(dos.suspension!.entradas.map((e) => e.persona)).toEqual(["q", "p"]);
    expect(dos.suspension!.entradas[0].caso).toMatchObject({
      ...{ id: "b", telefono: "5550000066", respuesta: null },
      suspension: { persona: "q", entradas: [] },
    });
    expect(filtroDe("suspendida")).toBe("suspendida");
    expect([cuandoFue("2026-12-28", lunes.hoy), cuandoFue("2026-12-26", lunes.hoy)]).toEqual([
      "hoy",
      "el 26 dic",
    ]);
  });

  it("resume el horario", () => {
    expect(resumenDeTurnos(lunes)).toBe("8:00 a 11:00 · quedan 6 de 20");
    expect(resumenDeTurnos({ ...lunes, quedan: 0 })).toBe("Ya no hay turnos · 14 de 20");
    expect(resumenDeTurnos({ ...lunes, cupo: 0, quedan: 0 })).toBe("Hoy no hay turnos");
    expect(resumenDeTurnos({ ...lunes, config: null })).toBe("Sin horario de turnos");
  });

  it("revisa el horario antes de guardarlo", () => {
    const bien = { config, dias: { "2026-12-29": 0 }, mensaje: "" };
    expect(errorDelHorario(bien)).toBeNull();
    expect(errorDelHorario({ ...bien, dias: { "2026-12-29": 501 } })).toMatch("0 a 500");
    expect(errorDelHorario({ ...bien, mensaje: "ab" })).toMatch("3 a 80");
    expect(errorDelHorario({ ...bien, config: { ...config, cupo: Number.NaN } })).toMatch("cupo");
  });
});

describe("los anuncios", () => {
  it("con imagen no llevan letras, y vacío es nada", () => {
    const a = { dibujo: "aviso", titulo: " Hoy no ", texto: "  ", imagen: null } as const;
    expect(limpiarAnuncio(a)).toEqual({ ...a, titulo: "Hoy no", texto: null });
    expect(limpiarAnuncio({ ...a, imagen: "i1" })).toMatchObject({ titulo: null, imagen: "i1" });
  });
});

describe("la hora que lee el paciente", () => {
  it.each([
    ["00:15", "12:15 de la madrugada"],
    ["08:00", "8:00 de la mañana"],
    ["12:30", "12:30 de la tarde"],
    ["18:45", "6:45 de la tarde"],
    ["19:00", "7:00 de la noche"],
  ])("%s → %s", (hora, dicha) => expect(horaHablada(hora)).toBe(dicha));
});
