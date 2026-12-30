import { describe, expect, it } from "vitest";
import {
  cuandoFranja,
  franjaOficial,
  fraseDeCambio,
  inicialesPaciente,
  laDe,
  msHastaElCambio,
  nombreConIniciales,
} from "./franja";
import type { DiaOficial, LecturaOficial } from "./oficial";
import { filaDePrueba } from "./oficial-de-prueba";

/** Datos ficticios. Enero de 2027: miércoles 13, jueves 14, viernes 15, sábado 16, lunes 18. */
const ZONA = "America/Mexico_City";
const [MIE, JUE, VIE, SAB, DOM, LUN] = [13, 14, 15, 16, 17, 18].map((d) => `2027-01-${d}`);
const cambio = {
  clave: "c:1",
  programacionId: "p1",
  tipo: "nueva" as const,
  paciente: "Prueba",
  de: null,
  a: "Sala 1",
};

function lectura(e: {
  hoy: string;
  /** Hasta qué día deja liberar la base. */
  hasta: string;
  paquete: string[];
  cx: Record<string, number>;
  liberados?: string[];
  cambios?: Record<string, number>;
  sinCama?: string;
}): LecturaOficial {
  const dias = [MIE, JUE, VIE, SAB, DOM, LUN].map((f): DiaOficial => {
    const ya = e.liberados?.includes(f) ?? false;
    return {
      fecha: f,
      festivo: null,
      liberable: !ya && f >= e.hoy && f <= e.hasta,
      filas: Array.from({ length: e.cx[f] ?? 0 }, (_, i) =>
        filaDePrueba({
          inicio: `${String(8 + i).padStart(2, "0")}:00`,
          faltan: e.sinCama === f && i === 0 ? ["cama"] : [],
        }),
      ),
      versiones: ya
        ? [{ version: 1, en: `${MIE}T20:06:00Z`, por: "Dra. Ejemplo", cambios: 0 }]
        : [],
      cambios: Array.from({ length: e.cambios?.[f] ?? 0 }, () => cambio),
    };
  });
  return {
    hospital: "Hospital de Prueba",
    zona: ZONA,
    ahora: `${e.hoy}T20:06:00Z`,
    hoy: e.hoy,
    dia: e.paquete[0],
    horaDeLiberar: "14:00",
    yaEsHora: e.hasta > e.hoy,
    paquete: e.paquete,
    jornada: e.paquete,
    anestesiologos: [],
    dias,
  };
}
const texto = (l: LecturaOficial) => {
  const f = franjaOficial(l);
  return f && [f.estado, f.titulo, f.detalle, f.boton, f.botonCorto];
};

describe("la franja «Liberar la de mañana»", () => {
  const base = { hoy: MIE, paquete: [JUE], cx: { [MIE]: 2, [JUE]: 6 }, liberados: [MIE] };

  it("antes de las 14:00 dice a qué hora; a las 14:00, que falta", () => {
    expect(texto(lectura({ ...base, hasta: MIE, sinCama: JUE }))).toEqual([
      "espera",
      "La de mañana se libera a las 14:00",
      "Jueves 14 · 6 cirugías · 1 sin cama",
      "Ver borrador",
      "Ver",
    ]);
    expect(texto(lectura({ ...base, hasta: JUE, sinCama: JUE }))).toEqual([
      "lista",
      "Falta liberar la de mañana",
      "Jueves 14 · 6 cirugías · 1 sin cama",
      "Liberar la de mañana",
      "Liberar",
    ]);
  });

  it("ya liberada, con su versión y su hora", () => {
    expect(texto(lectura({ ...base, hasta: JUE, liberados: [MIE, JUE] }))).toEqual([
      "hecha",
      "La de mañana ya está liberada",
      "Versión 1 · hoy 14:06",
      "Compartir",
      "Compartir",
    ]);
  });

  it("lo que cambió desde que se liberó, también lo de hoy", () => {
    const l = { ...base, hasta: JUE, liberados: [MIE, JUE] };
    expect(texto(lectura({ ...l, cambios: { [JUE]: 3 } }))).toEqual([
      "cambio",
      "La de mañana tiene 3 cambios sin publicar",
      "Se agregó P. y 2 cambios más. Sigue publicada la versión 1.",
      "Publicar versión 2",
      "Publicar",
    ]);
    const dos = franjaOficial(lectura({ ...l, cambios: { [MIE]: 1, [JUE]: 1 } }));
    expect(dos?.boton).toBe("Publicar versiones nuevas");
    expect(dos?.titulo).toBe("Hoy a jueves tienen 2 cambios sin publicar");
    expect(dos?.detalle).toContain("Siguen publicadas las versiones de antes.");
    expect(dos?.dias.map((d) => d.fecha)).toEqual([MIE, JUE]);
  });

  it("qué cambió, en una frase", () => {
    const c = (de: string, a: string) =>
      fraseDeCambio(
        { ...cambio, tipo: "cambio", paciente: "Rosa May Kú", de, a },
        nombreConIniciales,
      );
    const antes = "Sala 1, matutino, 08:00–09:30";
    expect(c(antes, "Sala 2, matutino, 08:00–09:30")).toBe("Rosa M. K. pasó de Sala 1 a Sala 2");
    expect(c(antes, "Sala 1, vespertino, 15:00–16:30")).toBe(
      "Rosa M. K. pasó de matutino a vespertino",
    );
    expect(c(antes, "Sala 1, matutino, 08:15–09:45")).toBe(
      "Rosa M. K. pasó de las 08:00 a las 08:15",
    );
    expect(c(antes, "Sala 1, matutino, 08:00–10:00")).toBe("Rosa M. K. cambió de duración");
    expect(c("cirujano Dr. Uno", "Dra. Dos")).toBe("Cambiaron datos de Rosa M. K.");
    expect(c(`${antes}; cirujano Dr. Uno`, "Sala 2, matutino, 08:00–09:30; Dra. Dos")).toBe(
      "Cambiaron datos de Rosa M. K.",
    );
    const sin = { ...cambio, paciente: null };
    expect(fraseDeCambio({ ...sin, tipo: "quitada" }, inicialesPaciente)).toBe(
      "Ya no va una cirugía sin nombre",
    );
  });

  it("atrasada: ya empezó el día sin liberar", () => {
    expect(texto(lectura({ hoy: JUE, hasta: JUE, paquete: [VIE], cx: { [JUE]: 6 } }))).toEqual([
      "tarde",
      "La de hoy no se liberó",
      "Jueves 14 · 6 cirugías · la primera, a las 08:00",
      "Liberar la de hoy",
      "Liberar",
    ]);
  });

  it("desde las 14:00, si faltan las dos, la de mañana; la de hoy se libera aparte", () => {
    const f = franjaOficial(
      lectura({ hoy: JUE, hasta: VIE, paquete: [VIE], cx: { [JUE]: 2, [VIE]: 1 } }),
    );
    expect(f).toMatchObject({
      estado: "lista",
      titulo: "Falta liberar la de mañana",
      detalle: "Viernes 15 · 1 cirugía · la de hoy también falta",
    });
    expect(f?.dias.map((d) => d.fecha)).toEqual([VIE]);
    expect(f?.hoyAparte.map((d) => d.fecha)).toEqual([JUE]);
  });

  it("viernes: sábado a lunes, juntas; y el sábado, atrasadas", () => {
    const cx = { [SAB]: 3, [DOM]: 1, [LUN]: 5 };
    const paquete = [SAB, DOM, LUN];
    const viernes = lectura({ hoy: VIE, hasta: LUN, paquete, cx });
    expect(texto(viernes)).toEqual([
      "lista",
      "Falta liberar sábado a lunes",
      "16 al 18 de enero · 9 cirugías juntas",
      "Liberar las tres",
      "Liberar",
    ]);
    expect(franjaOficial(viernes)?.tituloHoja).toBe("Liberar sábado a lunes");
    expect(texto(lectura({ hoy: SAB, hasta: LUN, paquete, cx }))?.slice(0, 2)).toEqual([
      "tarde",
      "De hoy a lunes no se liberó",
    ]);
    expect(texto(lectura({ hoy: VIE, hasta: LUN, paquete, cx, liberados: paquete }))?.[1]).toBe(
      "Sábado a lunes ya está liberado",
    );
  });

  it("sin cirugías por delante no hay franja", () => {
    expect(franjaOficial(lectura({ ...base, hasta: JUE, cx: {} }))).toBeNull();
    expect(franjaOficial(lectura({ ...base, hasta: MIE, cx: { [MIE]: 2 } }))).toBeNull();
  });

  it("las iniciales, como las de la mesa", () => {
    const de = ["Guadalupe Concepción Prueba de la Fuente", "Rosa May Kú", "Ana Sofía Pech Tzuc"];
    expect([...de, "Óscar"].map(inicialesPaciente)).toEqual(["G.P.F.", "R.M.K.", "A.P.T.", "O."]);
  });

  it("el primer nombre con las iniciales de los apellidos", () => {
    const de = ["Guadalupe Concepción Prueba de la Fuente", "Rosa May Kú", "Óscar", ""];
    expect(de.map(nombreConIniciales)).toEqual(["Guadalupe P. F.", "Rosa M. K.", "Óscar", ""]);
  });

  it("los días, en llano", () => {
    expect(laDe([LUN], VIE)).toBe("la del lunes");
    expect(cuandoFranja(["2027-01-30", "2027-02-01"])).toBe("sáb 30 ene – lun 1 feb");
  });

  it("cambia sola a las 14:00 y a la medianoche de la unidad, no a las de otra zona", () => {
    const min = (iso: string, zona: string) =>
      Math.round(msHastaElCambio(new Date(iso), zona) / 6e4);
    expect(min("2027-01-13T19:00:00Z", ZONA)).toBe(60);
    expect(min("2027-01-14T05:30:00Z", ZONA)).toBe(30);
    expect(min("2027-01-13T19:00:00Z", "America/Tijuana")).toBe(180);
  });
});
