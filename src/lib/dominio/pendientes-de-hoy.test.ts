import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "./fechas";
import {
  armarPendientesDeHoy,
  compararPacientes,
  diaAnterior,
  diaDeGuardia,
  filtroInicialDeHoy,
  horaEnZona,
  leerPendientesDeHoy,
  lugarDelPaciente,
  quienCorto,
  resumenDeHoy,
  situacionDe,
  textoCierre,
  textoPedido,
  textoQuienPidio,
  tiempoDelPedido,
  type LecturaPendientesDeHoy,
  type PacienteDeHoy,
  type PedidoDeHoy,
} from "./pendientes-de-hoy";

const MERIDA = ZONA_HORARIA;
/** Instante de una hora de pared de Mérida (UTC−6 fijo). */
const en = (pared: string) => new Date(Date.parse(`${pared}:00Z`) + 6 * 3_600_000).toISOString();

const RES = { id: "r1", nombre: "Valeria Chi Puc", tipo: "residente" as const, grado: "R4" };
const BASE = {
  id: "b1",
  nombre: "Dra. Ana Cámara Ruiz",
  tipo: "medico_base" as const,
  grado: null,
};

let n = 0;
function pedido(o: Partial<PedidoDeHoy> = {}): PedidoDeHoy {
  n += 1;
  return {
    pedidoId: `p${n}`,
    id: `p${n}`,
    estanciaId: "e1",
    tipo: "curacion",
    descripcion: null,
    pedidoEn: en("2026-12-04T08:00"),
    pedidoPor: BASE,
    delJefe: false,
    estado: "abierto",
    decision: null,
    cerradoEn: null,
    cerradoPor: null,
    nota: null,
    reabierto: false,
    solicitud: null,
    dia: null,
    ...o,
  };
}

function paciente(o: Partial<PacienteDeHoy> = {}): PacienteDeHoy {
  return {
    estanciaId: "e1",
    nombre: "Manuel Prueba Dzul",
    cama: "301",
    espera: null,
    tratanteId: null,
    grave: false,
    egresado: false,
    ...o,
  };
}

function lectura(o: Partial<LecturaPendientesDeHoy> = {}): LecturaPendientesDeHoy {
  return {
    fecha: "2026-12-04",
    generadoEn: en("2026-12-04T12:00"),
    zona: MERIDA,
    yo: "b1",
    servicio: { id: "s1", nombre: "Ortopedia" },
    pacientes: [paciente()],
    pedidos: [],
    ...o,
  };
}

describe("día de guardia (corte de las 07:00, zona de la unidad)", () => {
  it("23:55 y 00:05 son del mismo día; 07:02 ya es el siguiente; 06:55, todavía el anterior", () => {
    expect(diaDeGuardia(en("2026-12-04T23:55"), MERIDA)).toBe("2026-12-04");
    expect(diaDeGuardia(en("2026-12-05T00:05"), MERIDA)).toBe("2026-12-04");
    expect(diaDeGuardia(en("2026-12-05T06:55"), MERIDA)).toBe("2026-12-04");
    expect(diaDeGuardia(en("2026-12-05T07:02"), MERIDA)).toBe("2026-12-05");
    expect(diaDeGuardia(en("2026-12-05T07:00"), MERIDA)).toBe("2026-12-05");
  });

  it("usa la zona de la unidad, no la del aparato", () => {
    // 07:30 de Mérida son las 05:30 de Tijuana (UTC−8): allá todavía es la guardia anterior.
    expect(diaDeGuardia(en("2026-12-05T07:30"), "America/Tijuana")).toBe("2026-12-04");
    expect(horaEnZona(en("2026-12-05T07:30"), "America/Tijuana")).toBe("05:30");
    expect(horaEnZona(en("2026-12-05T07:30"), MERIDA)).toBe("07:30");
  });

  it("el día anterior cruza meses y años", () => {
    expect(diaAnterior("2026-12-01")).toBe("2026-11-30");
    expect(diaAnterior("2027-01-01")).toBe("2026-12-31");
  });
});

describe("hoy y «Quedó de ayer»", () => {
  const casos = [
    { pared: "2026-12-04T06:55", dia: "ayer" },
    { pared: "2026-12-04T07:02", dia: "hoy" },
    { pared: "2026-12-04T23:55", dia: "hoy" },
    { pared: "2026-12-05T00:05", dia: "hoy" },
  ];
  it.each(casos)("pedido a las $pared → $dia", ({ pared, dia }) => {
    const abierto = pedido({ pedidoEn: en(pared) });
    const r = armarPendientesDeHoy(lectura({ pedidos: [abierto] }));
    expect(r.hoy.length).toBe(dia === "hoy" ? 1 : 0);
    expect(r.quedoDeAyer.length).toBe(dia === "ayer" ? 1 : 0);
  });

  it("a las 07:02 del día siguiente lo de hoy pasa a «Quedó de ayer», solo lo abierto", () => {
    const pedidos = [
      pedido({ pedidoEn: en("2026-12-04T08:00") }),
      pedido({
        pedidoEn: en("2026-12-04T09:00"),
        estado: "resuelto",
        decision: "hecho",
        cerradoEn: en("2026-12-04T10:00"),
        cerradoPor: RES,
      }),
      pedido({ pedidoEn: en("2026-12-05T07:02") }),
      // De anteayer: ya no sale.
      pedido({ pedidoEn: en("2026-12-03T22:00") }),
    ];
    const r = armarPendientesDeHoy(lectura({ fecha: "2026-12-05", pedidos }));
    expect(r.hoy.flatMap((g) => g.pedidos.map((p) => p.pedidoId))).toEqual([pedidos[2].pedidoId]);
    expect(r.quedoDeAyer.flatMap((g) => g.pedidos.map((p) => p.pedidoId))).toEqual([
      pedidos[0].pedidoId,
    ]);
    expect(r.cuentas.deAyer).toBe(1);
  });
});

describe("orden y grupos", () => {
  it("agrupa por paciente; lo no hecho arriba, luego lo hecho y al final lo cancelado", () => {
    const hecho = pedido({
      pedidoEn: en("2026-12-04T08:00"),
      estado: "resuelto",
      decision: "hecho",
      cerradoEn: en("2026-12-04T09:30"),
      cerradoPor: RES,
    });
    const anulado = pedido({
      pedidoEn: en("2026-12-04T08:05"),
      estado: "cancelado",
      decision: "anulado",
      cerradoEn: en("2026-12-04T08:06"),
    });
    const noAplica = pedido({
      pedidoEn: en("2026-12-04T08:07"),
      estado: "cancelado",
      decision: "no_aplica",
      cerradoEn: en("2026-12-04T08:09"),
    });
    const tarde = pedido({ pedidoEn: en("2026-12-04T11:00") });
    const temprano = pedido({ pedidoEn: en("2026-12-04T08:30") });
    const r = armarPendientesDeHoy(
      lectura({ pedidos: [hecho, anulado, noAplica, tarde, temprano] }),
    );
    expect(r.hoy).toHaveLength(1);
    expect(r.hoy[0].pedidos.map((p) => situacionDe(p))).toEqual([
      "pendiente",
      "pendiente",
      "hecho",
      "no_aplica",
      "anulado",
    ]);
    expect(r.hoy[0].pedidos[0].pedidoId).toBe(temprano.pedidoId);
    expect(r.hoy[0].pendientes).toBe(2);
    expect(r.cuentas).toEqual({ pedidos: 5, hechos: 1, faltan: 2, cancelados: 2, deAyer: 0 });
    expect(resumenDeHoy(r.cuentas)).toBe("5 pedidos · 1 hecho · faltan 2 · 2 cancelados");
  });

  it("primero los pacientes con algo sin hacer; cada parte por cama (orden natural), espera y egreso al final", () => {
    const pacientes = [
      paciente({ estanciaId: "a", cama: "1010" }),
      paciente({ estanciaId: "b", cama: "302" }),
      paciente({ estanciaId: "c", cama: null, espera: { lugar: "urgencias", detalle: null } }),
      paciente({ estanciaId: "d", cama: "301", egresado: true }),
      paciente({ estanciaId: "e", cama: "305" }),
    ];
    const hecho = {
      estado: "resuelto" as const,
      decision: "hecho" as const,
      cerradoEn: en("2026-12-04T09:00"),
    };
    const pedidos = [
      pedido({ estanciaId: "a" }),
      pedido({ estanciaId: "b" }),
      pedido({ estanciaId: "c" }),
      pedido({ estanciaId: "d" }),
      pedido({ estanciaId: "e", ...hecho }),
    ];
    const r = armarPendientesDeHoy(lectura({ pacientes, pedidos }));
    expect(r.hoy.map((g) => g.paciente.estanciaId)).toEqual(["b", "a", "c", "d", "e"]);
    expect(lugarDelPaciente(pacientes[2])).toBe("URG");
    expect(lugarDelPaciente(pacientes[3])).toBe("Egresó");
    expect(lugarDelPaciente(paciente({ cama: null }))).toBe("Sin cama");
    expect(compararPacientes(pacientes[1], pacientes[0])).toBeLessThan(0);
  });

  it("un paciente que no viene en la lectura no rompe la lista", () => {
    const r = armarPendientesDeHoy(
      lectura({ pacientes: [], pedidos: [pedido({ estanciaId: "x" })] }),
    );
    expect(r.hoy[0].paciente).toMatchObject({ estanciaId: "x", nombre: "Paciente", cama: null });
  });
});

describe("«Mis pacientes»", () => {
  const pacientes = [
    paciente({ estanciaId: "mio", tratanteId: "b1", cama: "301" }),
    paciente({ estanciaId: "otro", tratanteId: "b2", cama: "302" }),
  ];
  const pedidos = [pedido({ estanciaId: "mio" }), pedido({ estanciaId: "otro" })];

  it("deja los de quien mira como tratante; sin pacientes suyos, todo", () => {
    const r = armarPendientesDeHoy(lectura({ pacientes, pedidos }), { filtro: "mios" });
    expect(r.misPacientes).toBe(1);
    expect(r.hoy.map((g) => g.paciente.estanciaId)).toEqual(["mio"]);
    const ajeno = armarPendientesDeHoy(lectura({ pacientes, pedidos, yo: "r9" }), {
      filtro: "mios",
    });
    expect(ajeno.misPacientes).toBe(0);
    expect(ajeno.hoy).toHaveLength(2);
  });

  it("el médico de base abre en «Mis pacientes» si tiene alguno; los demás en todo", () => {
    expect(filtroInicialDeHoy("medico_base", null, 1)).toBe("mios");
    expect(filtroInicialDeHoy("medico_base", null, 0)).toBe("todos");
    expect(filtroInicialDeHoy("jefe", null, 3)).toBe("todos");
    expect(filtroInicialDeHoy("residente", "mios", 2)).toBe("mios");
    expect(filtroInicialDeHoy("medico_base", "todos", 2)).toBe("todos");
    expect(filtroInicialDeHoy("residente", "mios", 0)).toBe("todos");
  });
});

describe("textos del renglón", () => {
  it("lo que se pidió con sus palabras, sin el texto del segundo tiempo", () => {
    expect(textoPedido({ tipo: "otro", descripcion: "Hablar con la familia" })).toBe(
      "Hablar con la familia",
    );
    expect(textoPedido({ tipo: "rx_torax", descripcion: null })).toMatch(/t[oó]rax/i);
  });

  it("dos tiempos en el mismo renglón: falta la solicitud o ya se pidió y falta recabar", () => {
    const rx = pedido({ tipo: "rx_torax" });
    expect(tiempoDelPedido(rx, MERIDA)).toEqual({ paso: "pedir", texto: "Falta la solicitud" });
    const pedida = pedido({
      tipo: "rx_torax",
      solicitud: {
        modo: "impresa",
        folio: 12,
        formato: null,
        formatoEmitidoId: null,
        desde: en("2026-12-04T09:12"),
        por: { id: "r1", nombre: "Luis Felipe Tun Cauich", grado: "R1" },
      },
    });
    expect(tiempoDelPedido(pedida, MERIDA)).toEqual({
      paso: "recabar",
      texto: "Solicitud impresa · folio 000012 · R1 Tun · 09:12 · falta recabar",
    });
    expect(tiempoDelPedido(pedido({ tipo: "curacion" }), MERIDA)).toBeNull();
    expect(
      tiempoDelPedido({ ...pedida, estado: "resuelto", decision: "hecho" } as PedidoDeHoy, MERIDA),
    ).toBeNull();
  });

  it("quién lo pidió y quién lo hizo, cortos y con la hora de la unidad", () => {
    expect(quienCorto(RES)).toBe("R4 Chi");
    expect(quienCorto(BASE)).toBe("Dra. Cámara");
    expect(textoQuienPidio(pedido({ pedidoEn: en("2026-12-04T08:12") }), MERIDA)).toBe(
      "Pidió Dra. Cámara · 08:12",
    );
    expect(
      textoQuienPidio(pedido({ pedidoPor: null, pedidoEn: en("2026-12-04T08:12") }), MERIDA),
    ).toBe("Pedido · 08:12");
    const hecho = pedido({
      estado: "resuelto",
      decision: "hecho",
      cerradoEn: en("2026-12-04T09:40"),
      cerradoPor: RES,
    });
    expect(textoCierre(hecho, MERIDA, "2026-12-04")).toBe("Hecho · R4 Chi · 09:40");
    expect(textoCierre({ ...hecho, cerradoEn: en("2026-12-05T08:10") }, MERIDA, "2026-12-04")).toBe(
      "Hecho · R4 Chi · 05/12 08:10",
    );
    expect(
      textoCierre(
        {
          estado: "cancelado",
          decision: "no_aplica",
          cerradoEn: en("2026-12-04T10:02"),
          cerradoPor: BASE,
        },
        MERIDA,
      ),
    ).toBe("Ya no aplica · Dra. Cámara · 10:02");
    expect(
      textoCierre(
        { estado: "cancelado", decision: "anulado", cerradoEn: null, cerradoPor: null },
        MERIDA,
      ),
    ).toBe("Anulado");
    expect(textoCierre(pedido(), MERIDA)).toBeNull();
  });
});

describe("lectura de la base", () => {
  it("descarta lo mal formado y nunca falla", () => {
    expect(leerPendientesDeHoy(null).pedidos).toEqual([]);
    expect(leerPendientesDeHoy("x").fecha).toBe("");
    const r = leerPendientesDeHoy({
      fecha: "2026-12-04",
      generado_en: "2026-12-04T18:00:00Z",
      zona: MERIDA,
      yo: "b1",
      servicio: { id: "s1", nombre: "Ortopedia" },
      pacientes: [
        {
          estancia_id: "e1",
          nombre: "P",
          cama: "301",
          espera: null,
          tratante_id: "b1",
          egresado: false,
        },
        { estancia_id: "e2", espera: { lugar: "recuperacion", detalle: "Cubículo 2" } },
        { nombre: "sin id" },
      ],
      pedidos: [
        {
          pedido_id: "p1",
          id: "p1b",
          estancia_id: "e1",
          tipo: "rx_torax",
          pedido_en: "2026-12-04T14:00:00Z",
          estado: "abierto",
          reabierto: true,
          pedido_por: { id: "b1", nombre: "Dra. Ana Cámara Ruiz", tipo: "medico_base" },
          solicitud: { modo: "sin_imprimir", desde: "2026-12-04T15:00:00Z", por: null },
        },
        {
          pedido_id: "p2",
          id: "p2",
          estancia_id: "e1",
          tipo: "otro",
          pedido_en: "x",
          estado: "raro",
        },
        "basura",
      ],
    });
    expect(r.servicio).toEqual({ id: "s1", nombre: "Ortopedia" });
    expect(r.pacientes.map((p) => p.estanciaId)).toEqual(["e1", "e2"]);
    expect(r.pacientes[1].espera).toEqual({ lugar: "recuperacion", detalle: "Cubículo 2" });
    expect(r.pedidos).toHaveLength(1);
    expect(r.pedidos[0]).toMatchObject({
      pedidoId: "p1",
      id: "p1b",
      reabierto: true,
      pedidoPor: { nombre: "Dra. Ana Cámara Ruiz", tipo: "medico_base", grado: null },
      solicitud: { modo: "sin_imprimir", por: null },
    });
  });
});
