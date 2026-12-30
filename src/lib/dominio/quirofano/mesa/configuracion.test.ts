import { describe, expect, it } from "vitest";
import {
  abiertasTrasAlternar,
  chipsTrasTocar,
  edicionRequisitos,
  etiquetaDeSala,
  errorDeHorarios,
  HORAS_MEDIA_HORA,
  horariosCompletos,
  horariosDeSala,
  mismosHorarios,
  opcionesHora,
  porQueNoCierra,
  protocoloTras,
  requisitosDe,
  resumenDias,
  resumenHorario,
  textoAprovechable,
  textoCierre,
  textoExtra,
  textoTiempoSala,
  textoFaltaParaApartar,
  versionDeHorarios,
  type CeldaSala,
} from "./configuracion";
import { HORARIO_DE_FABRICA } from "./horario";
import type { ConfiguracionMesa, ProtocoloMesa, Turno } from "./tipos";

const P: ProtocoloMesa = {
  completo: false,
  falta: ["Valoración preoperatoria", "Valoración de anestesia", "Laboratorios"],
  vpo: false,
  vpa: false,
  labs: false,
  editable: true,
  donadores: 0,
  material: "no_requiere",
};

describe("horarios de la configuración", () => {
  it("selectores de media hora, con la guardada si no cae en media hora", () => {
    expect(HORAS_MEDIA_HORA).toHaveLength(48);
    expect(HORAS_MEDIA_HORA[15]).toBe("07:30");
    expect(opcionesHora("07:30")).toHaveLength(48);
    expect(opcionesHora("07:45")).toContain("07:45");
  });

  it("de fábrica: 5 h 30 en el matutino y 10 h en el nocturno", () => {
    expect(textoAprovechable(HORARIO_DE_FABRICA.matutino)).toBe("5 h 30 aprovechables");
    expect(textoAprovechable(HORARIO_DE_FABRICA.nocturno)).toBe("10 h aprovechables");
    expect(resumenHorario(horariosCompletos([]))).toBe(
      "TM 08:00–13:30 · TV 15:00–20:30 · TN 21:00–07:00",
    );
  });

  it("la sala hereda el del hospital salvo con horario propio", () => {
    const propio = {
      ...HORARIO_DE_FABRICA.matutino,
      primera: "07:00",
      fin: "13:00",
      segundo: "09:00",
    };
    const config: ConfiguracionMesa = {
      puedeEditar: true,
      zona: "America/Mexico_City",
      reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180, version: 1 },
      servicios: [],
      hospital: [
        {
          jornada: "entre_semana",
          turno: "matutino",
          horario: HORARIO_DE_FABRICA.matutino,
          version: 3,
        },
      ],
      salas: [
        { salaId: "s1", nombre: "Sala 1", propio: false, horarios: [] },
        {
          salaId: "s3",
          nombre: "Sala 3",
          propio: true,
          horarios: [{ jornada: "entre_semana", turno: "matutino", horario: propio, version: 2 }],
        },
      ],
    };
    expect(horariosDeSala(config, "s1").entre_semana.matutino.primera).toBe("08:00");
    expect(horariosDeSala(config, "s3").entre_semana.matutino.primera).toBe("07:00");
    expect(horariosDeSala(config, "s3").acumulada.matutino.primera).toBe("08:00");
    expect(versionDeHorarios(config.hospital)).toBe(3);
    expect(versionDeHorarios([])).toBeUndefined();
  });

  it("valida igual que la base y dice qué turno", () => {
    const h = horariosCompletos([]);
    expect(errorDeHorarios(h)).toBeNull();
    h.acumulada.vespertino = { ...h.acumulada.vespertino, segundo: "14:30" };
    expect(errorDeHorarios(h)).toEqual({
      jornada: "acumulada",
      turno: "vespertino",
      texto: "El «2.º no antes de» va después de la primera cirugía y antes del fin aprovechable",
    });
    expect(mismosHorarios(h, horariosCompletos([]))).toBe(false);
    expect(mismosHorarios(horariosCompletos([]), horariosCompletos([]))).toBe(true);
  });

  it("textos del extra", () => {
    expect(textoExtra(180)).toBe("3 h");
    expect(textoExtra(150)).toBe("2 h 30");
    expect(textoExtra(0)).toBe("0 min");
  });
});

describe("días y turnos de una sala", () => {
  const celdas: CeldaSala[] = [
    { dia: 1, turno: "matutino", abierto: true, servicioHospitalId: null, cirugias: 0 },
    { dia: 1, turno: "vespertino", abierto: true, servicioHospitalId: null, cirugias: 2 },
    { dia: 1, turno: "nocturno", abierto: false, servicioHospitalId: null, cirugias: 0 },
  ];
  it("alternar abre o cierra solo esa casilla", () => {
    expect(abiertasTrasAlternar(celdas, 1, "nocturno")).toEqual([
      { dia: 1, turno: "matutino" },
      { dia: 1, turno: "vespertino" },
      { dia: 1, turno: "nocturno" },
    ]);
    expect(abiertasTrasAlternar(celdas, 1, "matutino")).toEqual([{ dia: 1, turno: "vespertino" }]);
  });
  it("no se cierra con cirugías", () => {
    expect(porQueNoCierra(celdas[0])).toBeNull();
    expect(porQueNoCierra(celdas[1])).toMatch(/^Tiene 2 cirugías/);
    expect(porQueNoCierra(celdas[2])).toBeNull();
  });
});

describe("requisitos de la cirugía", () => {
  it("la donación no bloquea ni cuenta para el protocolo", () => {
    const listo = protocoloTras(P, { vpo: true, vpa: true, labs: true });
    expect(listo.completo).toBe(true);
    expect(listo.donadores).toBe(0);
    const r = requisitosDe({ tipo: "pendiente", id: "x" }, listo);
    expect(r.map((x) => x.clave)).toEqual(["vpo", "vpa", "labs", "material", "donacion"]);
    expect(r.find((x) => x.clave === "donacion")).toMatchObject({
      cumplido: false,
      bloquea: false,
    });
    expect(textoFaltaParaApartar(listo)).toBeNull();
    // Donadores sin protocolo: sigue sin poder apartarse.
    const solo = protocoloTras(P, { donadores: 2 });
    expect(solo.completo).toBe(false);
    expect(requisitosDe({ tipo: "pendiente", id: "x" }, solo)[4].cumplido).toBe(true);
    expect(textoFaltaParaApartar(solo)).toBe(
      "Falta: Valoración preoperatoria, Valoración de anestesia, Laboratorios",
    );
  });

  it("lo de Piso se lee de su juicio", () => {
    const piso: ProtocoloMesa = {
      ...P,
      vpo: null,
      vpa: null,
      labs: null,
      editable: false,
      falta: ["Falta biometría"],
    };
    const r = requisitosDe({ tipo: "estancia", id: "x" }, piso);
    expect(r[0].cumplido).toBeNull();
    expect(r[0].fuente).toMatch(/Piso/);
    expect(
      requisitosDe({ tipo: "estancia", id: "x" }, { ...piso, completo: true, falta: [] })[0]
        .cumplido,
    ).toBe(true);
    expect(
      textoFaltaParaApartar({
        ...piso,
        falta: ["Falta la valoración de anestesia", "Laboratorios alterados en Piso"],
      }),
    ).toBe("Falta: Valoración de anestesia. Laboratorios alterados en Piso");
    // Piso no cambia con palomitas de la mesa.
    expect(protocoloTras(piso, { donadores: 1 }).falta).toEqual(["Falta biometría"]);
  });

  it("material sin confirmar avisa sin bloquear", () => {
    const r = requisitosDe({ tipo: "pendiente", id: "x" }, { ...P, material: "sin_confirmar" });
    expect(r[3]).toMatchObject({ cumplido: false, bloquea: false });
  });

  it("quién palomea", () => {
    expect(edicionRequisitos({ rol: "jefe", miServicioHospitalId: "uro" }, "uro", P)).toEqual({
      protocolo: true,
      donadores: true,
    });
    expect(edicionRequisitos({ rol: "jefe", miServicioHospitalId: "cg" }, "uro", P)).toEqual({
      protocolo: false,
      donadores: false,
    });
    expect(edicionRequisitos({ rol: "moderador", miServicioHospitalId: "ane" }, "uro", P)).toEqual({
      protocolo: false,
      donadores: true,
    });
    expect(
      edicionRequisitos({ rol: "jefe", miServicioHospitalId: "uro" }, "uro", {
        ...P,
        editable: false,
      }),
    ).toEqual({ protocolo: false, donadores: true });
    expect(edicionRequisitos({ rol: "lector", miServicioHospitalId: "uro" }, "uro", P)).toEqual({
      protocolo: false,
      donadores: false,
    });
  });
});

describe("Salas y horario (S5): sala propia o de la colegiada", () => {
  const siglas: Record<string, string> = { t: "TyO", c: "CG", u: "URO" };
  const de = (id: string) => siglas[id];

  it("un solo servicio en los chips es su sala propia; varios o «Todos», de la colegiada", () => {
    const propia = etiquetaDeSala({ admite: "lista", permitidos: ["t"] }, de);
    expect(propia.propia).toBe("t");
    expect(propia.titulo).toBe("Sala propia de TyO");
    expect(propia.texto).toBe(
      "Se programa directo en «Mi servicio» de TyO, sin junta. En la mesa sale ocupada, en lectura.",
    );
    const varios = etiquetaDeSala({ admite: "lista", permitidos: ["c", "u"] }, de);
    expect(varios.propia).toBeNull();
    expect(varios.titulo).toBe("Sala de la colegiada");
    expect(varios.texto).toContain("entre CG, URO");
    const todos = etiquetaDeSala({ admite: "todos", permitidos: [] }, de);
    expect(todos.propia).toBeNull();
    expect(todos.texto).toContain("entre todos los servicios");
  });

  it("tocar chips: de «Todos» a uno, agregar, quitar y sin ninguno vuelve a «Todos»", () => {
    expect(chipsTrasTocar({ admite: "todos", permitidos: [] }, "t")).toEqual({
      todos: false,
      servicios: ["t"],
      quitado: null,
    });
    expect(chipsTrasTocar({ admite: "lista", permitidos: ["t"] }, "c")).toEqual({
      todos: false,
      servicios: ["t", "c"],
      quitado: null,
    });
    expect(chipsTrasTocar({ admite: "lista", permitidos: ["t", "c"] }, "c")).toEqual({
      todos: false,
      servicios: ["t"],
      quitado: "c",
    });
    expect(chipsTrasTocar({ admite: "lista", permitidos: ["t"] }, "t")).toEqual({
      todos: true,
      servicios: [],
      quitado: null,
    });
    expect(chipsTrasTocar({ admite: "lista", permitidos: ["t"] }, "todos").todos).toBe(true);
  });

  it("cierres por fecha y tiempo de sala en llano", () => {
    expect(textoCierre({ fecha: "2026-12-25", turno: "vespertino" })).toBe(
      "vie 25 dic · Vespertino",
    );
    expect(textoCierre({ fecha: "2027-01-04", turno: null })).toBe("lun 4 ene · Todo el día");
    expect(textoCierre({ fecha: "2026-12-26", turno: "matutino" })).toBe("sáb 26 dic · Mañana");
    expect(textoTiempoSala(120)).toBe("2 h");
    expect(textoTiempoSala(135)).toBe("2 h 15");
  });
});

describe("lo que abre una sala, en un renglón", () => {
  const celdas = (abre: (dia: number, turno: Turno) => boolean): CeldaSala[] =>
    [1, 2, 3, 4, 5, 6, 7].flatMap((dia) =>
      (["matutino", "vespertino", "nocturno"] as const).map((turno) => ({
        dia,
        turno,
        abierto: abre(dia, turno),
        servicioHospitalId: null,
        cirugias: 0,
      })),
    );
  it("lo dice en llano y, si es irregular, cuenta los turnos", () => {
    expect(resumenDias(celdas(() => true))).toBe("Todos los días");
    expect(resumenDias(celdas(() => false))).toBe("Cerrada");
    expect(resumenDias(celdas((_, t) => t !== "nocturno"))).toBe("Sin nocturno");
    expect(resumenDias(celdas((_, t) => t === "matutino"))).toBe("Solo matutino");
    expect(resumenDias(celdas((d) => d <= 5))).toBe("De lunes a viernes");
    expect(resumenDias(celdas((d, t) => d <= 5 && t === "matutino"))).toBe(
      "De lunes a viernes, solo matutino",
    );
    expect(resumenDias(celdas((d, t) => t !== "nocturno" || d <= 5))).toBe("19 turnos a la semana");
  });
});
