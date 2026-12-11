import { describe, expect, it } from "vitest";
import {
  diasEntre,
  diaSemanaIso,
  esFecha,
  fechaCorta,
  fechaLarga,
  lunesDe,
  sumarDias,
  sumarMeses,
  tituloSemana,
} from "./dia";
import {
  diasDeIncapacidad,
  esProlongada,
  grupoIncapacidad,
  pildoraIncapacidad,
} from "./incapacidad";
import { nombreCirugia, ordenEnTurno, ordinalFemenino } from "./nombre-cirugia";
import {
  esRhNegativo,
  esTipoSangre,
  paquetesValidos,
  textoSangre,
  textoSangreCorto,
  tipoVisible,
} from "./sangre";
import {
  faltasProtocolo,
  proximaAVencer,
  textoVigencia,
  vencenAntesDeLaCirugia,
  venceEl,
  vigenciaPunto,
  vigenciasProtocolo,
} from "./vigencias";

describe("fechas de calendario", () => {
  it("suma días y meses sin zona", () => {
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2028-03-01", -1)).toBe("2028-02-29");
    expect(sumarMeses("2026-11-10", 3)).toBe("2027-02-10");
    expect(sumarMeses("2026-08-31", 6)).toBe("2027-02-28");
    expect(sumarMeses("2027-08-31", 6)).toBe("2028-02-29");
    expect(sumarMeses("2026-03-31", -1)).toBe("2026-02-28");
  });
  it("semana, días y textos", () => {
    expect(diasEntre("2026-12-10", "2027-01-10")).toBe(31);
    expect(diaSemanaIso("2026-12-14")).toBe(1);
    expect(diaSemanaIso("2026-12-20")).toBe(7);
    expect(lunesDe("2026-12-20")).toBe("2026-12-14");
    expect(lunesDe("2026-12-14")).toBe("2026-12-14");
    expect(fechaLarga("2026-12-03")).toBe("jueves 3 de diciembre");
    expect(fechaCorta("2026-12-14")).toBe("lun 14 dic");
    expect(tituloSemana("2026-12-16")).toBe("Semana del 14 al 20 de diciembre");
    expect(tituloSemana("2026-12-30")).toBe("Semana del 28 de diciembre al 3 de enero");
    expect(esFecha("2026-02-30")).toBe(false);
    expect(esFecha("2028-02-29")).toBe(true);
  });
});

describe("incapacidad", () => {
  const hoy = "2026-12-10";
  it("100 días no es prolongada; 101 sí", () => {
    const cien = { tipo: "RT" as const, inicio: sumarDias(hoy, -100) };
    const cientoUno = { tipo: "EG" as const, inicio: sumarDias(hoy, -101) };
    expect(diasDeIncapacidad(cien, hoy)).toBe(100);
    expect(esProlongada(cien, hoy)).toBe(false);
    expect(esProlongada(cientoUno, hoy)).toBe(true);
    expect(grupoIncapacidad(cien, hoy)).toBe("RT");
    expect(grupoIncapacidad(cientoUno, hoy)).toBe("prolongada");
    expect(grupoIncapacidad(null, hoy)).toBe("sin");
  });
  it("píldora: RT o EG con su color, roja si es prolongada", () => {
    expect(pildoraIncapacidad({ tipo: "RT", inicio: "2026-11-30" }, hoy)).toEqual({
      texto: "RT",
      tono: "rt",
      dias: 10,
      descripcion: "Riesgo de trabajo · 10 días",
    });
    expect(pildoraIncapacidad({ tipo: "EG", inicio: "2026-12-09" }, hoy)?.descripcion).toBe(
      "Enfermedad general · 1 día",
    );
    const p = pildoraIncapacidad({ tipo: "EG", inicio: "2026-08-20" }, hoy);
    expect(p?.texto).toBe("EG");
    expect(p?.tono).toBe("prolongada");
    expect(p?.descripcion).toBe("Enfermedad general · 112 días · prolongada");
    expect(pildoraIncapacidad(null, hoy)).toBeNull();
  });
  it("una incapacidad que empieza después de hoy cuenta 0 días", () => {
    expect(diasDeIncapacidad({ tipo: "RT", inicio: "2026-12-20" }, hoy)).toBe(0);
  });
  it("umbral configurable", () => {
    expect(esProlongada({ tipo: "RT", inicio: "2026-11-01" }, hoy, 30)).toBe(true);
  });
});

describe("vigencias del protocolo de consulta externa", () => {
  const hoy = "2026-12-10";
  it("de fábrica: VPO 6 meses, VPA y laboratorios 3", () => {
    const p = { laboratorios: "2026-10-03", vpo: "2026-10-20", vpa: "2026-11-02" };
    expect(vigenciasProtocolo(p, hoy).map((v) => v.vence)).toEqual([
      "2027-01-03",
      "2027-04-20",
      "2027-02-02",
    ]);
    expect(proximaAVencer(p, hoy).punto).toBe("laboratorios");
  });
  it("en el borde: el día del vencimiento ya está vencido; el anterior, vigente", () => {
    expect(vigenciaPunto("vpa", "2026-09-10", hoy).estado).toBe("vencida");
    expect(vigenciaPunto("vpa", "2026-09-10", hoy).dias).toBe(0);
    expect(vigenciaPunto("vpa", "2026-09-11", hoy).estado).toBe("por_vencer");
    expect(vigenciaPunto("vpa", "2026-09-11", hoy).dias).toBe(1);
  });
  it("por vencer a 30 días o menos; vigente a 31", () => {
    expect(vigenciaPunto("laboratorios", "2026-10-09", hoy).dias).toBe(30);
    expect(vigenciaPunto("laboratorios", "2026-10-09", hoy).estado).toBe("por_vencer");
    expect(vigenciaPunto("laboratorios", "2026-10-10", hoy).estado).toBe("vigente");
  });
  it("texto de la cola", () => {
    expect(textoVigencia(vigenciaPunto("vpa", "2026-09-22", hoy))).toBe(
      "Vence VPA en 12 días (22 de diciembre)",
    );
    expect(textoVigencia(vigenciaPunto("vpo", "2026-06-03", hoy))).toBe(
      "Venció VPO el 3 de diciembre",
    );
    expect(textoVigencia(vigenciaPunto("vpa", "2026-09-11", hoy))).toBe(
      "Vence VPA en 1 día (11 de diciembre)",
    );
  });
  it("vence antes de la cirugía (o el mismo día): aviso", () => {
    const p = { laboratorios: "2026-10-03", vpo: "2026-10-20", vpa: "2026-11-02" };
    expect(vencenAntesDeLaCirugia(p, "2027-01-02")).toEqual([]);
    expect(vencenAntesDeLaCirugia(p, "2027-01-03")).toEqual([
      "Los laboratorios vencen el 3 de enero, antes de la cirugía.",
    ]);
    expect(vencenAntesDeLaCirugia(p, "2027-02-02")).toHaveLength(2);
  });
  it("configurable por el jefe", () => {
    expect(venceEl("2026-10-03", 1)).toBe("2026-11-03");
    expect(
      vigenciaPunto("laboratorios", "2026-10-03", hoy, { laboratorios: 1, vpo: 6, vpa: 3 }).estado,
    ).toBe("vencida");
  });
  it("faltas para enviar, en llano", () => {
    expect(
      faltasProtocolo({ laboratorios: "2026-12-01", vpo: "2026-12-01", vpa: "2026-12-01" }, hoy),
    ).toEqual([]);
    expect(faltasProtocolo({ vpo: "2026-06-10", vpa: "2026-12-11" }, hoy)).toEqual([
      "Falta la fecha de laboratorios.",
      "Valoración preoperatoria venció el 10 de diciembre.",
      "La fecha de valoración preanestésica es futura.",
    ]);
  });
});

describe("nombre de la cirugía", () => {
  it("primera hora del turno", () => {
    expect(
      nombreCirugia({
        fecha: "2026-12-03",
        turno: "matutino",
        inicioMin: 480,
        orden: 0,
        inicioTurnoMin: 480,
      }),
    ).toBe("3 de diciembre, turno matutino, primera hora");
  });
  it("orden y hora si no es la primera hora", () => {
    expect(
      nombreCirugia({
        fecha: "2026-12-03",
        turno: "matutino",
        inicioMin: 675,
        orden: 1,
        inicioTurnoMin: 480,
      }),
    ).toBe("3 de diciembre, turno matutino, segunda cirugía, 11:15");
    expect(
      nombreCirugia({
        fecha: "2026-12-03",
        turno: "vespertino",
        inicioMin: 900,
        orden: 0,
        inicioTurnoMin: 840,
      }),
    ).toBe("3 de diciembre, turno vespertino, primera cirugía, 15:00");
  });
  it("el nocturno de madrugada se nombra con el día en que empezó el turno", () => {
    expect(
      nombreCirugia({
        fecha: "2026-12-14",
        turno: "nocturno",
        inicioMin: 1500,
        orden: 1,
        inicioTurnoMin: 1230,
        conDiaSemana: true,
      }),
    ).toBe("lunes 14 de diciembre, turno nocturno, segunda cirugía, 01:00");
  });
  it("fuera de turno y sala colegiada", () => {
    expect(nombreCirugia({ fecha: "2026-12-15", turno: null, inicioMin: 435, orden: 0 })).toBe(
      "15 de diciembre, fuera de turno, 07:15",
    );
    expect(
      nombreCirugia({
        fecha: "2026-12-14",
        turno: "matutino",
        inicioMin: 540,
        orden: 0,
        salaColegiada: "Sala 5",
      }),
    ).toBe("14 de diciembre, Sala 5 (colegiada), 09:00");
  });
  it("ordinales y posición en el turno", () => {
    expect(ordinalFemenino(2)).toBe("tercera");
    expect(ordinalFemenino(10)).toBe("11.ª");
    const L = [
      { id: "b", inicioMin: 600 },
      { id: "a", inicioMin: 480 },
    ];
    expect(ordenEnTurno(L, "b")).toBe(1);
    expect(ordenEnTurno(L, "x")).toBe(-1);
  });
});

describe("sangre", () => {
  it("tipo visible con signo menos y Rh negativo", () => {
    expect(tipoVisible("O-")).toBe("O−");
    expect(tipoVisible("AB+")).toBe("AB+");
    expect(tipoVisible("sin_tipificar")).toBe("¿?");
    expect(esRhNegativo("O-")).toBe(true);
    expect(esRhNegativo("A+")).toBe(false);
    expect(esRhNegativo("sin_tipificar")).toBe(false);
  });
  it("textos", () => {
    expect(textoSangreCorto({ paquetes: 2, tipo: "O-" })).toBe("2 · O−");
    expect(textoSangre({ paquetes: 1, tipo: "sin_tipificar" })).toBe(
      "Sangre: 1 paquete sin tipificar",
    );
    expect(textoSangre({ paquetes: 2, tipo: "B-" })).toBe("Sangre: 2 paquetes B−");
  });
  it("validación", () => {
    expect(esTipoSangre("O-")).toBe(true);
    expect(esTipoSangre("O−")).toBe(false);
    expect(paquetesValidos(0)).toBe(false);
    expect(paquetesValidos(10)).toBe(true);
    expect(paquetesValidos(11)).toBe(false);
    expect(paquetesValidos(1.5)).toBe(false);
  });
});
