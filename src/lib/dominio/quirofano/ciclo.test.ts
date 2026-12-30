import { describe, expect, it } from "vitest";
import {
  cuando,
  instanteEnZona,
  encabezadoCiclo,
  estadoDeLaBase,
  faseCiclo,
  MOTIVO_FASE,
  permisosColegiada,
  rangoAlMover,
  rangoDiasValido,
  sieteQueSiguen,
  textoApertura,
  textoDias,
  textoJunta,
  textoRango,
  textoSiete,
  validarJunta,
  type EstadoColegiada,
} from "./ciclo";

// Los mismos casos que supabase/tests/981_colegiada_ciclo.sql (§4).
const t0 = new Date("2026-12-07T14:00:00Z");
const hora = (h: number) => new Date(t0.getTime() + h * 3_600_000);
const c = { cargaDesde: t0, juntaEn: hora(72), limiteEn: hora(75), cerradaEn: null };

describe("faseCiclo (espejo de app.fase_ciclo)", () => {
  it("por abrir, carga, en sesión, congelada", () => {
    expect(faseCiclo(c, false, hora(-0.01))).toBe("por_abrir");
    expect(faseCiclo(c, false, t0)).toBe("carga");
    expect(faseCiclo(c, false, hora(72))).toBe("en_sesion");
    expect(faseCiclo(c, false, hora(75))).toBe("congelada");
  });
  it("la pausa congela lo abierto; cerrada manda", () => {
    expect(faseCiclo(c, true, hora(24))).toBe("pausada");
    expect(faseCiclo({ ...c, cerradaEn: t0 }, true, hora(200))).toBe("cerrada");
  });
});

describe("permisosColegiada (espejo de app.colegiada_permisos_de)", () => {
  it("el moderador todo, en cualquier fase", () => {
    for (const f of ["carga", "en_sesion", "congelada", "cerrada", "pausada"] as const)
      expect(permisosColegiada(f, true, "jefe", null)).toEqual({
        cargar: true,
        mover: true,
        solicitarCambio: false,
        soloVe: false,
        motivo: null,
      });
  });
  it("el jefe o el médico de la colegiada con su servicio: solo en la carga; al cierre, solicita", () => {
    expect(permisosColegiada("carga", false, "suplente", "s")).toMatchObject({
      cargar: true,
      mover: true,
      soloVe: false,
      motivo: null,
    });
    expect(permisosColegiada("en_sesion", false, "jefe", "s")).toMatchObject({
      cargar: false,
      soloVe: true,
      motivo: "Durante la junta solo el moderador agrega y mueve en salas colegiadas.",
    });
    expect(permisosColegiada("congelada", false, "colegiada_medico", "s").motivo).toBe(
      "La carga está congelada hasta que el moderador cierre la colegiada.",
    );
    expect(permisosColegiada("cerrada", false, "jefe", "s")).toMatchObject({
      solicitarCambio: true,
      soloVe: false,
      cargar: false,
    });
    expect(permisosColegiada("pausada", false, "jefe", "s").motivo).toMatch(
      /^La colegiada está en pausa/,
    );
  });
  it("sin servicio del hospital o asistente: solo ve", () => {
    expect(permisosColegiada("carga", false, "colegiada_medico", null)).toMatchObject({
      soloVe: true,
      motivo: "Aún no tienes un servicio del hospital en la colegiada.",
    });
    expect(permisosColegiada("carga", false, "jefe", null).motivo).toBe(
      "Tu servicio no está en el catálogo del hospital.",
    );
    expect(permisosColegiada("carga", false, "colegiada_asistente", "s").cargar).toBe(false);
    expect(permisosColegiada("carga", false, null, null).soloVe).toBe(true);
  });
  it("un motivo por fase, nulo solo en la carga", () => {
    expect(
      Object.entries(MOTIVO_FASE)
        .filter(([, m]) => m === null)
        .map(([f]) => f),
    ).toEqual(["carga"]);
  });
});

describe("juntas", () => {
  it("rangoDiasValido (espejo de app.rango_dias_valido)", () => {
    expect(rangoDiasValido([0, 1, 2, 3, 4, 5, 6])).toBe(true);
    expect(rangoDiasValido([3, 4, 5, 6])).toBe(true);
    expect(rangoDiasValido([6])).toBe(true);
    for (const malo of [[0, 2], [], [6, 7], [2, 1], [1, 1]])
      expect(rangoDiasValido(malo)).toBe(false);
  });
  const base = {
    dia: 4,
    hora: "12:00",
    rango: [0, 1, 2, 3, 4, 5, 6],
    apertura: "dia" as const,
    aperturaDia: 1,
    aperturaHora: "08:00",
    limiteHora: "15:00",
  };
  it("validarJunta: las reglas de app.fn_guardar_junta", () => {
    expect(validarJunta(base, [])).toBeNull();
    expect(validarJunta({ ...base, dia: 6 }, [])).toBe("La junta es de lunes a viernes.");
    expect(validarJunta({ ...base, rango: [0, 2] }, [])).toMatch(/seguidos/);
    expect(validarJunta({ ...base, aperturaDia: 4, aperturaHora: "12:00" }, [])).toBe(
      "La carga debe abrir antes de la junta.",
    );
    expect(validarJunta({ ...base, aperturaDia: 5 }, [])).toBe(
      "La carga debe abrir antes de la junta.",
    );
    expect(validarJunta({ ...base, limiteHora: "12:00" }, [])).toBe(
      "La hora límite debe ser después de la hora de la junta.",
    );
    expect(validarJunta(base, [{ rango: [5, 6] }])).toMatch(/otra junta/);
    expect(validarJunta({ ...base, apertura: "al_cerrar", aperturaDia: null }, [])).toBeNull();
  });
  it("los siete que siguen a la junta cruzan dos semanas y se recorren con ella", () => {
    expect(sieteQueSiguen(4)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
    expect(sieteQueSiguen(1)).toEqual([-6, -5, -4, -3, -2, -1, 0]);
    for (const d of [1, 2, 3, 4, 5]) {
      expect(rangoDiasValido(sieteQueSiguen(d))).toBe(true);
      expect(validarJunta({ ...base, dia: d, rango: sieteQueSiguen(d) }, [])).toBeNull();
    }
    expect(rangoDiasValido([-7, -6])).toBe(false);
    expect(rangoAlMover({ dia: 4, rango: sieteQueSiguen(4) }, 2)).toEqual(sieteQueSiguen(2));
    expect(rangoAlMover(base, 2)).toEqual(base.rango);
    expect(validarJunta({ ...base, rango: [-4, -3] }, [])).toBe(
      "Los días que reparte van después de la junta.",
    );
    // El viernes de una y el de la otra son el mismo, aunque se cuenten desde lunes distintos.
    expect(validarJunta({ ...base, rango: [-3, -2] }, [{ rango: [4] }])).toMatch(/otra junta/);
    expect(validarJunta({ ...base, rango: [-3, -2] }, [{ rango: [0, 1] }])).toBeNull();
    expect(textoSiete(4)).toBe("De viernes a jueves");
    expect(textoRango(sieteQueSiguen(4))).toBe(
      "De viernes a jueves, desde el día siguiente a la junta",
    );
    expect(textoRango([-3, -2, -1])).toBe("De viernes a domingo");
    expect(textoRango([-1])).toBe("Solo el domingo que sigue a la junta");
  });
  it("textos", () => {
    expect(textoRango([0, 1, 2, 3, 4, 5, 6])).toBe("La semana siguiente, de lunes a domingo");
    expect(textoRango([1, 2, 3])).toBe("Martes a jueves de la semana siguiente");
    expect(textoRango([2])).toBe("Solo el miércoles de la semana siguiente");
    expect(textoJunta({ dia: 4, hora: "12:00" })).toBe("Jueves 12:00");
    expect(textoApertura(base)).toBe("El lunes a las 08:00");
    expect(textoApertura({ ...base, apertura: "al_cerrar" })).toBe("Al cerrar la junta anterior");
    expect(textoDias("2026-12-14", "2026-12-20")).toBe("lunes 14 a domingo 20 de diciembre");
    expect(textoDias("2026-12-28", "2027-01-03")).toBe(
      "lunes 28 de diciembre a domingo 3 de enero",
    );
  });
  it("cuando: en la zona de la unidad, no la del navegador", () => {
    // 18:00 UTC = 12:00 en la Ciudad de México y 10:00 en Tijuana.
    expect(cuando("2026-12-17T18:00:00Z", "America/Mexico_City", "2026-12-11")).toBe(
      "el jueves 17 de diciembre a las 12:00",
    );
    expect(cuando("2026-12-17T18:00:00Z", "America/Tijuana", "2026-12-17")).toBe("hoy a las 10:00");
    expect(cuando("2026-12-17T18:00:00Z", "America/Tijuana", "2026-12-16")).toBe(
      "mañana a las 10:00",
    );
  });
});

const crudo = {
  estrenado: true,
  ahora: "2026-12-15T16:00:00Z",
  hoy: "2026-12-15",
  zona: "America/Mexico_City",
  grupo: "suplente",
  moderador: false,
  servicio_hospital_id: "sh",
  pausa: null,
  juntas: [
    {
      id: "j",
      dia: 4,
      hora: "12:00",
      rango: [0, 1, 2, 3, 4, 5, 6],
      apertura: "dia",
      apertura_dia: 1,
      apertura_hora: "08:00",
      limite_hora: "15:00",
      orden: 1,
      version: 1,
    },
  ],
  vigente: {
    id: "c",
    junta_id: "j",
    semana: "2026-12-21",
    desde: "2026-12-21",
    hasta: "2026-12-27",
    carga_desde: "2026-12-14T14:00:00Z",
    junta_en: "2026-12-17T18:00:00Z",
    limite_en: "2026-12-17T21:00:00Z",
    fase: "carga",
    abierta_manual: false,
    cerrada_en: null,
    cerrada_por: null,
    junta_movida: false,
    propuestas: 3,
    version: 2,
    permisos: { cargar: true, mover: true, solicitar_cambio: false, solo_ve: false, motivo: null },
  },
  ciclos: [],
  proximo: null,
  siguiente_cambio_en: "2026-12-17T18:00:00Z",
  fase: "carga",
  permisos: {
    cargar: true,
    mover: true,
    solicitar_cambio: false,
    solo_ve: false,
    motivo: null,
    configurar: false,
    pausar: false,
    abrir: false,
    iniciar: false,
    mover_junta: false,
    cerrar: false,
  },
};

describe("estadoDeLaBase y encabezado", () => {
  it("lee app.estado_colegiada", () => {
    const e = estadoDeLaBase(crudo);
    expect(e.grupo).toBe("suplente");
    expect(e.juntas[0]).toMatchObject({ dia: 4, aperturaDia: 1, limiteHora: "15:00" });
    expect(e.vigente).toMatchObject({ fase: "carga", propuestas: 3, version: 2 });
    expect(e.permisos).toMatchObject({ cargar: true, configurar: false, cerrar: false });
  });
  it("el encabezado dice el momento y la semana", () => {
    const e = estadoDeLaBase(crudo);
    expect(encabezadoCiclo(e)).toMatchObject({
      fase: "carga",
      pildora: "Carga preliminar",
      titulo: "La junta es el jueves 17 de diciembre a las 12:00",
      semana: "lunes 21 a domingo 27 de diciembre",
    });
    const enSesion: EstadoColegiada = { ...e, vigente: { ...e.vigente!, fase: "en_sesion" } };
    expect(encabezadoCiclo(enSesion).titulo).toBe("Junta en curso desde las 12:00");
    const sinCerrar: EstadoColegiada = { ...e, vigente: { ...e.vigente!, fase: "congelada" } };
    expect(encabezadoCiclo(sinCerrar)).toMatchObject({
      pildora: "Sin cerrar",
      titulo: "La junta pasó de las 15:00 sin cerrarse",
    });
    const pausa: EstadoColegiada = { ...e, pausa: { desde: e.ahora, por: "X" } };
    expect(encabezadoCiclo(pausa).fase).toBe("pausada");
    expect(encabezadoCiclo({ ...e, estrenado: false }).pildora).toBe("Sin configurar");
    expect(encabezadoCiclo({ ...e, vigente: null, juntas: [] }).titulo).toBe(
      "No hay juntas configuradas",
    );
  });
});

describe("instanteEnZona", () => {
  it("es el inverso de pared en la zona de la unidad", () => {
    expect(instanteEnZona("2026-12-17", "12:00", "America/Mexico_City").toISOString()).toBe(
      "2026-12-17T18:00:00.000Z",
    );
    expect(instanteEnZona("2026-12-17", "12:00", "America/Tijuana").toISOString()).toBe(
      "2026-12-17T20:00:00.000Z",
    );
    // Con horario de verano (Tijuana, julio).
    expect(instanteEnZona("2027-07-01", "09:30", "America/Tijuana").toISOString()).toBe(
      "2027-07-01T16:30:00.000Z",
    );
  });
});
