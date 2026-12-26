import { describe, expect, it } from "vitest";
import { filaPrueba, horasAntes, AHORA } from "../censo/fixtura.test-util";
import type { DetencionProgramar, ProgramarCirugia } from "../censo/fila";
import type { SiguientePaso } from "../censo/siguiente-paso";
import {
  fraseDeMiPaciente,
  misPacientes,
  tarjetaAhora,
  type EntradaAhora,
  type PacienteParaAhora,
} from "./ahora";
import {
  buscarPacientes,
  caderasEsperando,
  gruposConPendientes,
  miPapelEnLaEntrega,
  veNoSeEntrego,
  type GuardiaParaHoy,
} from "./piso";
import { lesFaltaAlgo, listoDesde, listosParaProgramar, programadosPorDia } from "./programacion";

// Reloj fijo: 2026-11-29 18:00 UTC = 12:00 de pared en la zona de fábrica (UTC−6).
const ISO = AHORA.toISOString();

function programar(c: Partial<ProgramarCirugia> = {}): ProgramarCirugia {
  return {
    pendiente_id: "pp-1",
    desde: horasAntes(200),
    condicion: "listo",
    motivos: [],
    ahora: { cumple: true, motivos: [] },
    listo_desde: null,
    le_falta_desde: null,
    detenciones: [],
    ...c,
  };
}

function detencion(d: Partial<DetencionProgramar> = {}): DetencionProgramar {
  return {
    id: "d-1",
    motivo: "material",
    texto: null,
    desde: horasAntes(50),
    por: null,
    pendiente_id: "pm",
    bloquea: false,
    puede_deshacer: false,
    ...d,
  };
}

describe("listo desde (misma regla que app.programar_json_de)", () => {
  it("el último nace/listo del linaje", () => {
    expect(listoDesde(programar({ listo_desde: horasAntes(100) }), ISO)).toBe(horasAntes(100));
  });
  it("sin eventos: su nacimiento", () => {
    expect(listoDesde(programar(), ISO)).toBe(horasAntes(200));
  });
  it("guardado «le falta»: no está listo aunque al leer ya cumpla (la base lo pasa sola)", () => {
    const p = programar({ condicion: "le_falta", ahora: { cumple: true, motivos: [] } });
    expect(listoDesde(p, ISO)).toBeNull();
  });
  it("guardado listo pero ya no cumple (vencieron labs): no está listo", () => {
    const p = programar({ ahora: { cumple: false, motivos: ["Labs vencidos"] } });
    expect(listoDesde(p, ISO)).toBeNull();
  });
  it("material o tiempo no lo sacan; piel u otro sí", () => {
    expect(listoDesde(programar({ detenciones: [detencion()] }), ISO)).toBe(horasAntes(200));
    expect(
      listoDesde(
        programar({ detenciones: [detencion({ motivo: "otro", texto: "x", bloquea: true })] }),
        ISO,
      ),
    ).toBeNull();
  });
});

describe("listos para programar (sin pregunta: con su evidencia)", () => {
  const filas = [
    filaPrueba({
      estancia_id: "a",
      cama: "306",
      programar: programar({
        desde: horasAntes(6 * 24 + 1),
        detenciones: [detencion({ desde: "2026-11-26T15:00:00Z" })],
      }),
      valoraciones: {
        vpo: {
          valoracion_id: "v1",
          resultado: "apto",
          fecha: "2026-11-25",
          riesgo: null,
          nota: null,
        },
        vpa: {
          valoracion_id: "v2",
          resultado: "apto_con_recomendaciones",
          fecha: "2026-11-26",
          riesgo: null,
          nota: "Reservar 2 paquetes globulares",
        },
      },
    }),
    filaPrueba({
      estancia_id: "b",
      cama: null,
      espera_cama: { lugar: "urgencias", detalle: null, desde: horasAntes(3) } as never,
      programar: programar({ desde: horasAntes(2) }),
    }),
    // Con fecha: no está en listos.
    filaPrueba({
      estancia_id: "c",
      programar: programar(),
      cirugia: {
        id: "cx",
        estado: "programada",
        entrada_quirofano: null,
        salida_quirofano: null,
        sangrado_ml: null,
        procedimiento: "RAFI",
        fecha_programada: "2026-12-01",
        salida: null,
      },
    }),
    // Le falta algo: no.
    filaPrueba({ estancia_id: "d", programar: programar({ condicion: "le_falta" }) }),
    // Sin «Programar»: no.
    filaPrueba({ estancia_id: "e" }),
  ];
  it("solo los listos sin fecha, con días de calendario, el más antiguo primero", () => {
    const l = listosParaProgramar(filas, ISO);
    expect(l.map((x) => x.estanciaId)).toEqual(["a", "b"]);
    expect(l[0]).toMatchObject({
      dias: 6,
      cama: "306",
      evidencia: "VPO apto 25 nov · VPA apto c/rec. 26 nov",
      leyendas: ["Espera material · 3 d"],
    });
    expect(l[0].recomendaciones.map((r) => r.texto)).toEqual(["Reservar 2 paquetes globulares"]);
    expect(l[1]).toMatchObject({ dias: 0, enEspera: true, recomendaciones: [], leyendas: [] });
    expect(l[0].diagnostico).toMatch(/^S72\.0 - /);
  });
});

describe("les falta algo (Resumen de piso)", () => {
  const filas = [
    // Detenido por «Otro» hace 80 h; su pendiente pasa de 72 h.
    filaPrueba({
      estancia_id: "a",
      cama: "301",
      programar: programar({
        pendiente_id: "pa",
        condicion: "le_falta",
        motivos: ["Valoración por otro servicio"],
        le_falta_desde: horasAntes(80),
        detenciones: [
          detencion({
            motivo: "otro",
            texto: "Valoración por otro servicio",
            bloquea: true,
            desde: horasAntes(80),
          }),
        ],
      }),
    }),
    // Guardado listo pero vencieron los labs: le falta desde ahora, sin alerta.
    filaPrueba({
      estancia_id: "b",
      cama: "302",
      programar: programar({
        pendiente_id: "pb",
        ahora: { cumple: false, motivos: ["Faltan laboratorios actualizados"] },
      }),
    }),
    // Listo: sale en «Listos para programar», no aquí.
    filaPrueba({ estancia_id: "c", programar: programar({ pendiente_id: "pc" }) }),
    // Le falta pero ya con fecha: está en «Programados».
    filaPrueba({
      estancia_id: "d",
      programar: programar({ pendiente_id: "pd", condicion: "le_falta" }),
      cirugia: {
        id: "cx",
        estado: "programada",
        entrada_quirofano: null,
        salida_quirofano: null,
        sangrado_ml: null,
        procedimiento: null,
        fecha_programada: "2026-12-01",
        salida: null,
      },
    }),
  ];
  it("los no listos sin fecha, con qué falta, desde cuándo y su alerta", () => {
    const r = lesFaltaAlgo(filas, ISO, 72);
    expect(r.map((x) => x.estanciaId)).toEqual(["a", "b"]);
    expect(r[0]).toMatchObject({
      falta: "Valoración por otro servicio",
      desde: horasAntes(80),
      faltanteEnAlerta: true,
      ruta: "/censo?paciente=a&pendiente=pa",
    });
    expect(r[1]).toMatchObject({
      falta: "Faltan laboratorios actualizados",
      desde: ISO,
      faltanteEnAlerta: false,
    });
  });
  it("con un umbral mayor, lo que lo detiene ya no alerta", () => {
    expect(lesFaltaAlgo(filas, ISO, 96)[0].faltanteEnAlerta).toBe(false);
  });
  it("listos y les falta algo se reparten lo que espera fecha, sin repetir", () => {
    const listos = listosParaProgramar(filas, ISO).map((x) => x.estanciaId);
    const faltan = lesFaltaAlgo(filas, ISO).map((x) => x.estanciaId);
    expect(listos).toEqual(["c"]);
    expect(listos.filter((x) => faltan.includes(x))).toEqual([]);
  });
  it("entrega 6: se agrupan por quién tiene la pelota; la decisión de jefatura va primero", () => {
    const madreJefatura = {
      id: "mj",
      tipo: "vpo" as const,
      descripcion: null,
      creado_en: horasAntes(150),
      nacio_en: horasAntes(150),
      hilo: {
        pendienteId: "mj",
        estanciaId: "j",
        tipo: "vpo" as const,
        madre: true,
        madreId: "mj",
        madreTipo: "vpo" as const,
        nivel: 0,
        padreId: null,
        fase: "jefatura" as const,
        quien: "Medicina interna",
        dueno: "Medicina interna",
        pelota: { pelota: "jefatura" as const, quien: null, desde: horasAntes(20) },
        ultima: null,
        espera: [],
        vueltas: [
          {
            vueltaId: "v",
            quien: "Medicina interna",
            respuesta: "no_apto" as const,
            motivo: "Cardiopatía descompensada",
            siguiente: "no_candidato" as const,
            pasaA: null,
            en: horasAntes(20),
            porId: null,
            valoracionId: null,
            interconsulta: false,
          },
        ],
        pedidoPor: null,
        valora: false,
        nacioEn: horasAntes(150),
      },
    };
    // Sin «Programar» abierto (lo cerró el «no apto»): también espera fecha.
    const jefatura = filaPrueba({
      estancia_id: "j",
      cama: "309",
      pendientes: [madreJefatura] as never,
    });
    const r = lesFaltaAlgo([...filas, jefatura], ISO, 72);
    expect(r.map((x) => [x.estanciaId, x.grupo])).toEqual([
      ["j", "Decisión de jefatura"],
      ["a", "Falta que pidamos"],
      ["b", "Falta que pidamos"],
    ]);
    expect(r[0]).toMatchObject({ pelota: "jefatura", pelotaDesde: horasAntes(20) });
  });
});

describe("listos: urgencia por decisión de jefatura y aviso de valoración antigua", () => {
  it("«Se opera aceptando el riesgo» lleva su leyenda; la valoración de 30 días avisa sin sacarlo", () => {
    const conRiesgo = filaPrueba({
      estancia_id: "u",
      programar: programar({ pendiente_id: "pu" }),
      semaforo: {
        urgencia: { tipo: "vpo", nota: "Fractura expuesta", en: ISO, decision_id: "d", por: null },
      } as never,
    });
    const antigua = filaPrueba({
      estancia_id: "v",
      programar: programar({ pendiente_id: "pv" }),
      valoraciones: {
        vpo: { resultado: "apto", fecha: "2026-10-20", riesgo: null, nota: null },
        vpa: null,
      } as never,
    });
    const [u, v] = listosParaProgramar([conRiesgo, antigua], ISO);
    expect(u).toMatchObject({
      estanciaId: "u",
      urgencia: "Urgencia · se opera aceptando el riesgo: Fractura expuesta",
      valoracionAntigua: [],
    });
    expect(v!.urgencia).toBeNull();
    expect(v!.valoracionAntigua).toEqual([{ tipo: "vpo", dias: 40, texto: "VPO de hace 40 días" }]);
  });
});

describe("programados por día", () => {
  const cx = (fecha: string, estado: "programada" | "realizada" = "programada") => ({
    id: `cx-${fecha}`,
    estado,
    entrada_quirofano: null,
    salida_quirofano: null,
    sangrado_ml: null,
    procedimiento: "RAFI de fémur",
    fecha_programada: fecha,
    salida: null,
  });
  it("hoy, mañana (remite), días posteriores; sin las realizadas", () => {
    const filas = [
      filaPrueba({ estancia_id: "1", cama: "310", cirugia: cx("2026-12-02") }),
      filaPrueba({ estancia_id: "2", cama: "303", cirugia: cx("2026-11-29") }),
      filaPrueba({ estancia_id: "3", cama: "312", cirugia: cx("2026-11-30") }),
      filaPrueba({ estancia_id: "4", cama: "315", cirugia: cx("2026-11-29", "realizada") }),
      filaPrueba({ estancia_id: "5", cama: "301", cirugia: cx("2026-12-02") }),
    ];
    const r = programadosPorDia(filas, ISO);
    expect(r.total).toBe(4);
    expect(r.dias.map((d) => [d.etiqueta, d.sub, d.remiteAManana])).toEqual([
      ["Hoy", "por operar", false],
      ["Mañana", "lun 30", true],
      ["Miércoles", "2 dic", false],
    ]);
    expect(r.dias[2].pacientes.map((p) => p.cama)).toEqual(["301", "310"]);
  });
});

describe("pendientes por tipo", () => {
  it("los tipos en cero no se muestran", () => {
    const g = gruposConPendientes([
      { grupo: "laboratorios", conteo: 2 },
      { grupo: "tercer_nivel", conteo: 0 },
      { grupo: "rayos_x", conteo: 5 },
    ]);
    expect(g.map((x) => x.grupo)).toEqual(["rayos_x", "laboratorios"]);
  });
});

describe("caderas esperando cirugía", () => {
  it("solo relojes corriendo, del que más lleva al que menos", () => {
    const base = { paciente: { nombre: "X" }, cama: "1" };
    const c = caderasEsperando([
      { ...base, estancia_id: "a", relojMeta: { horas: 30.6, nivel: "amarillo", detenido: false } },
      { ...base, estancia_id: "b", relojMeta: { horas: 50, nivel: "rojo", detenido: false } },
      { ...base, estancia_id: "c", relojMeta: { horas: 70, nivel: "rojo", detenido: true } },
      { ...base, estancia_id: "d", relojMeta: null },
    ]);
    expect(c.map((x) => [x.estanciaId, x.horas])).toEqual([
      ["b", 50],
      ["a", 30],
    ]);
  });
});

// ── «No se entregó» y papel en la entrega ──────────────────────────────────────
function guardia(c: Partial<NonNullable<GuardiaParaHoy["entrega"]>> = {}): GuardiaParaHoy {
  return {
    relevo: {
      entrega: {
        guardia: { id: "gA", nombre: "A" },
        cubren: [{ id: "ana" }],
        faltan: [{ id: "aus" }],
      },
      recibe: { guardia: { id: "gB", nombre: "B" }, cubren: [{ id: "beto" }], faltan: [] },
    },
    entrega: {
      entrega: { id: "gA", nombre: "A" },
      recibe: { id: "gB", nombre: "B" },
      cierra: "entrega",
      puedo_cerrar: false,
      vencida: true,
      cerrada: null,
      ...c,
    },
  };
}

describe("visibilidad de «No se entregó»", () => {
  it("el jefe siempre", () => {
    expect(veNoSeEntrego(guardia(), { esJefe: true, miId: null })).toBe(true);
  });
  it("la guardia a la que le tocaba (presentes y ausentes)", () => {
    expect(veNoSeEntrego(guardia(), { esJefe: false, miId: "ana" })).toBe(true);
    expect(veNoSeEntrego(guardia(), { esJefe: false, miId: "aus" })).toBe(true);
  });
  it("nadie más: ni la que recibía ni otra persona", () => {
    expect(veNoSeEntrego(guardia(), { esJefe: false, miId: "beto" })).toBe(false);
    expect(veNoSeEntrego(guardia(), { esJefe: false, miId: "otro" })).toBe(false);
    expect(veNoSeEntrego(guardia(), { esJefe: false, miId: null })).toBe(false);
  });
  it("si le tocaba cerrarla a la que recibía, es ella quien lo ve", () => {
    const g = guardia({ cierra: "recibe" });
    expect(veNoSeEntrego(g, { esJefe: false, miId: "beto" })).toBe(true);
    expect(veNoSeEntrego(g, { esJefe: false, miId: "ana" })).toBe(false);
  });
});

describe("papel en la entrega", () => {
  it("entregar si puedo cerrarla; recibir si soy de la que recibe; nada si ya se cerró", () => {
    expect(miPapelEnLaEntrega(guardia({ puedo_cerrar: true }), "ana")).toBe("entregar");
    expect(miPapelEnLaEntrega(guardia(), "beto")).toBe("recibir");
    expect(miPapelEnLaEntrega(guardia(), "otro")).toBeNull();
    expect(miPapelEnLaEntrega(guardia({ cerrada: {} }), "beto")).toBeNull();
  });
});

// ── Tarjeta «Ahora» ────────────────────────────────────────────────────────────
const paso = (c: Partial<SiguientePaso>): SiguientePaso => ({
  accion: "al_corriente",
  texto: "Al corriente",
  detalle: null,
  accionable: false,
  ...c,
});
function pac(c: Partial<PacienteParaAhora>): PacienteParaAhora {
  return {
    estanciaId: "x",
    cama: "300",
    nombre: "Paciente Prueba",
    enEspera: false,
    diasEstancia: 1,
    grave: false,
    esperaFecha: false,
    tratanteId: null,
    siguientePaso: paso({}),
    faltaProtocolo: [],
    ...c,
  };
}
const protocolo1 = pac({
  estanciaId: "p312",
  cama: "312",
  siguientePaso: paso({
    accion: "completar_protocolo",
    texto: "Completar protocolo · falta 1",
    accionable: true,
  }),
  faltaProtocolo: ["electrocardiograma"],
});
const egreso = pac({
  estanciaId: "e308",
  cama: "308",
  siguientePaso: paso({ accion: "egresar", texto: "Egresar", accionable: true }),
});
const pendiente = pac({
  estanciaId: "r301",
  cama: "301",
  siguientePaso: paso({
    accion: "resolver_pendientes",
    texto: "Resolver: curación",
    accionable: true,
  }),
});
// Lo que el modo pendientes propone (su cálculo se prueba en dominio/pendientera).
const modoPropone = {
  enCurso: null,
  propuesta: {
    titulo: "Pedir electrocardiograma",
    donde: "Cama 312",
    razon: "A la 312 solo le falta esto para estar lista para programar.",
    estanciaId: "p312",
  },
};
const entrada = (c: Partial<EntradaAhora> = {}): EntradaAhora => ({
  rol: "residente",
  miId: "ana",
  prioritario: null,
  borrador: null,
  entrega: null,
  pacientes: [pendiente, egreso, protocolo1],
  modo: modoPropone,
  ...c,
});
const enVentana = {
  enVentana: true,
  cerrada: false,
  meToca: "entregar" as const,
  entrega: "A",
  recibe: "B",
  limite: "09:00",
};
const borrador = {
  titulo: "Borrador · Egreso",
  detalle: "Paciente Prueba",
  href: "/censo/e1/egreso",
  reanudar: { ruta: "/censo/e1/egreso", id: "egreso:e1" },
  actualizado: 1,
};

describe("escalera de la tarjeta «Ahora»", () => {
  it("1 · el prioritario del jefe gana a todo, con su botón («Voy yo» o «Hecho»)", () => {
    const t = tarjetaAhora(
      entrada({
        prioritario: { pendienteId: "p", estanciaId: "e", texto: "Interconsulta", cama: "308" },
        borrador,
        entrega: enVentana,
      }),
    );
    expect(t).toMatchObject({ escalon: "prioritario", boton: { texto: "Voy yo" } });
    const mio = tarjetaAhora(
      entrada({
        prioritario: { pendienteId: "p", estanciaId: "e", texto: "x", cama: null, boton: "Hecho" },
      }),
    );
    expect(mio.boton?.texto).toBe("Hecho");
  });
  it("2 · lo que dejé a medias, antes que la entrega", () => {
    const t = tarjetaAhora(entrada({ borrador, entrega: enVentana }));
    expect(t).toMatchObject({ escalon: "a_medias", boton: { texto: "Continuar" } });
    expect(t.boton!.destino).toEqual({
      tipo: "ruta",
      href: borrador.href,
      reanudar: borrador.reanudar,
    });
  });
  it("3 · la entrega si estoy en la ventana y me toca", () => {
    const t = tarjetaAhora(entrada({ entrega: enVentana }));
    expect(t).toMatchObject({ escalon: "entrega", titulo: "Toca entregar la guardia" });
    expect(t.boton).toMatchObject({ texto: "Entregar guardia", destino: { href: "/hoy/entrega" } });
    expect(t.detalle).toContain("hasta las 09:00");
    const r = tarjetaAhora(entrada({ entrega: { ...enVentana, meToca: "recibir" } }));
    expect(r.boton?.texto).toBe("Ver la entrega");
  });
  it("3 · la tardía de la guardia anterior (1371): no quita «Entregar guardia»; sin nada que entregar, «Recibido»", () => {
    const otraPorRecibir = {
      entregaId: "ent-9",
      titulo: "La Guardia C entregó tarde, a las 05:30",
      detalle: "Guardia C → Guardia A · guardia del 25 dic 07:00 al 26 dic 07:00",
    };
    expect(tarjetaAhora(entrada({ entrega: enVentana, otraPorRecibir })).boton?.texto).toBe(
      "Entregar guardia",
    );
    for (const g of [
      { ...enVentana, meToca: "recibir" as const },
      { ...enVentana, meToca: null },
      { ...enVentana, cerrada: true },
      null,
    ])
      expect(tarjetaAhora(entrada({ entrega: g, otraPorRecibir }))).toMatchObject({
        escalon: "entrega",
        titulo: otraPorRecibir.titulo,
        detalle: otraPorRecibir.detalle,
        boton: { texto: "Recibido", destino: { tipo: "recibir", entregaId: "ent-9" } },
      });
  });
  it("3 · «Recibido» de la guardia que entra cuando la base lo permite (0330), aun fuera de la ventana", () => {
    const porRecibir = { entregaId: "ent1", hora: "07:42" };
    const t = tarjetaAhora(
      entrada({
        entrega: { ...enVentana, enVentana: false, cerrada: true, meToca: null, porRecibir },
      }),
    );
    expect(t).toMatchObject({
      escalon: "entrega",
      titulo: "La Guardia A entregó el piso a las 07:42",
      boton: { texto: "Recibido", destino: { tipo: "recibir", entregaId: "ent1" } },
    });
    // Lo dejado a medias sigue antes.
    expect(
      tarjetaAhora(entrada({ borrador, entrega: { ...enVentana, cerrada: true, porRecibir } }))
        .escalon,
    ).toBe("a_medias");
  });
  it("3 · no, fuera de la ventana, ya cerrada o si no me toca", () => {
    for (const g of [
      { ...enVentana, enVentana: false },
      { ...enVentana, cerrada: true },
      { ...enVentana, meToca: null },
    ])
      expect(tarjetaAhora(entrada({ entrega: g })).escalon).toBe("sugerencia");
  });
  it("4 · la sugerencia es lo que propone el modo pendientes: el residente entra al modo", () => {
    const t = tarjetaAhora(entrada());
    expect(t).toMatchObject({
      escalon: "sugerencia",
      rotulo: "Ahora",
      titulo: "Pedir electrocardiograma",
      detalle: "Cama 312 · A la 312 solo le falta esto para estar lista para programar.",
    });
    expect(t.boton).toEqual({
      texto: "Entrar a modo pendientes",
      destino: { tipo: "ruta", href: "/pendientes?vista=modo" },
    });
  });
  it("4 · con una tanda a medias: «Volver al modo», en el paso donde iba", () => {
    const t = tarjetaAhora(
      entrada({ modo: { ...modoPropone, enCurso: { titulo: "Curaciones", hechas: 1, total: 2 } } }),
    );
    expect(t).toMatchObject({
      rotulo: "Modo pendientes",
      titulo: "Curaciones · 2 de 2",
      boton: { texto: "Volver al modo", destino: { tipo: "ruta", href: "/pendientes?vista=modo" } },
    });
  });
  it("4 · quien no es residente no entra al modo: abre la ficha", () => {
    const t = tarjetaAhora(entrada({ rol: null }));
    expect(t.boton).toEqual({ texto: "Empezar", destino: { tipo: "ficha", estanciaId: "p312" } });
  });
  it("5 · al corriente, sin botón", () => {
    const t = tarjetaAhora(
      entrada({ pacientes: [pac({})], modo: { enCurso: null, propuesta: null } }),
    );
    expect(t).toMatchObject({ escalon: "al_corriente", boton: null });
  });
  it("médico de base: «Tus pacientes» con cuántos necesitan algo", () => {
    const mios = [
      { ...egreso, tratanteId: "dr" },
      { ...pac({ estanciaId: "ok" }), tratanteId: "dr" },
      { ...pendiente, tratanteId: "otro" },
    ];
    const t = tarjetaAhora(
      entrada({ rol: "medico_base", miId: "dr", pacientes: mios, entrega: enVentana }),
    );
    expect(t).toMatchObject({
      escalon: "mis_pacientes",
      rotulo: "Tus pacientes",
      titulo: "2 pacientes · 1 necesita algo",
      boton: { texto: "Ver mis pacientes", destino: { tipo: "mis_pacientes" } },
    });
    expect(misPacientes(mios, "dr").mios).toHaveLength(2);
    expect(t.detalle).toBe("La 308 puede egresar");
  });
  it("médico de base: el detalle es una frase llana, nunca la etiqueta del paso", () => {
    const leFalta = pac({
      estanciaId: "c220",
      cama: "220",
      tratanteId: "dr",
      siguientePaso: paso({
        accion: "programar",
        texto: "Completar protocolo",
        detalle: "Falta: valoración",
        accionable: true,
      }),
      faltaParaProgramar: ["Valoración por otro servicio", "Faltan laboratorios actualizados"],
    });
    const protocolo = pac({
      estanciaId: "p221",
      cama: "221",
      tratanteId: "dr",
      siguientePaso: paso({ accion: "completar_protocolo", texto: "x", accionable: true }),
      faltaProtocolo: ["electrocardiograma", "Rx de tórax"],
    });
    const t = tarjetaAhora(
      entrada({
        rol: "medico_base",
        miId: "dr",
        pacientes: [leFalta, protocolo, { ...pendiente, tratanteId: "dr" }],
      }),
    );
    expect(t.detalle).toBe(
      "A la 220 le faltan 2 cosas para programar: valoración por otro servicio; faltan laboratorios actualizados" +
        " · A la 221 le falta electrocardiograma y Rx de tórax · A la 301 le falta curación",
    );
    expect(t.detalle).not.toMatch(/completar protocolo|: programar/i);
    expect(
      fraseDeMiPaciente({ ...leFalta, faltaParaProgramar: ["Valoración preoperatoria"] }),
    ).toBe("A la 220 le falta valoración preoperatoria para programar");
    expect(fraseDeMiPaciente({ ...leFalta, faltaParaProgramar: [] })).toBe(
      "A la 220 le falta lo que se pidió para programar",
    );
  });
});

describe("buscador de paciente", () => {
  const ps = [
    filaPrueba({
      estancia_id: "1",
      cama: "312",
      paciente: {
        ...filaPrueba().paciente,
        nombre: "Carmela Yam Cocom",
        nss: "9912345678",
        nss_completo: "99123456781",
      },
    }),
    filaPrueba({
      estancia_id: "2",
      cama: "3",
      paciente: {
        ...filaPrueba().paciente,
        nombre: "José Ángel Pérez",
        nss: "9900000002",
        nss_completo: null,
      },
    }),
    filaPrueba({
      estancia_id: "3",
      cama: null,
      paciente: { ...filaPrueba().paciente, nombre: "Ramón Canul", nss: null, nss_completo: null },
    }),
  ];
  it("por cama: la exacta primero", () => {
    expect(buscarPacientes(ps, "3").map((p) => p.estancia_id)).toEqual(["2", "1"]);
  });
  it("por nombre, sin acentos y en cualquier orden", () => {
    expect(buscarPacientes(ps, "angel perez").map((p) => p.estancia_id)).toEqual(["2"]);
    expect(buscarPacientes(ps, "RAMON").map((p) => p.estancia_id)).toEqual(["3"]);
  });
  it("por NSS con 4 dígitos o más", () => {
    expect(buscarPacientes(ps, "1234").map((p) => p.estancia_id)).toEqual(["1"]);
  });
  it("vacío: nada", () => {
    expect(buscarPacientes(ps, "  ")).toEqual([]);
  });
});

describe("«Ahora» con el ciclo de los pendientes (0401)", () => {
  const entrada = (e: Partial<EntradaAhora>): EntradaAhora => ({
    rol: "residente",
    miId: "r1",
    borrador: null,
    entrega: null,
    pacientes: [],
    ...e,
  });
  const pedir = pac({
    estanciaId: "p305",
    cama: "305",
    siguientePaso: paso({
      accion: "completar_protocolo",
      texto: "Completar protocolo · falta 1",
      accionable: true,
    }),
    faltaProtocolo: ["pedir laboratorios prequirúrgicos"],
    tiempos: { pedir: 1, recabar: 0 },
  });

  it("el jefe ve lo atorado (no «Empezar»): solicitudes sin recabar y prioritarios sin tomar", () => {
    const ahora = Date.parse("2026-12-03T20:00:00Z");
    const t = tarjetaAhora(
      entrada({
        rol: "jefe",
        miId: null,
        pacientes: [pedir],
        ahora,
        atorados: {
          horas: 12,
          solicitudes: [
            {
              estanciaId: "p201",
              pendienteId: "x201",
              tipo: "rx_torax",
              cama: "201",
              nombre: "Paciente",
              texto: "Recabar tele de tórax",
              desde: "2026-12-03T02:00:00Z",
            },
          ],
          prioritariosSinTomar: [
            {
              estanciaId: "p305",
              pendienteId: "x305",
              tipo: "transfundir",
              cama: "305",
              nombre: "Otro paciente",
              texto: "Transfundir",
            },
          ],
        },
      }),
    );
    expect(t.escalon).toBe("atorado");
    expect(t.titulo).toBe("1 solicitud sin recabar hace más de 12 h · 1 prioritario sin tomar");
    expect(t.detalle).toBe(
      "305 · Transfundir · sin tomar · 201 · Recabar tele de tórax · hace 18 h",
    );
    expect(t.boton?.texto).toBe("Ver y asignar");
    // Abre la lista de todo lo atorado, no la ficha del primero (a1-ver-y-asignar).
    expect(t.boton?.destino).toEqual({ tipo: "lista", clave: "atorado" });
    const nada = tarjetaAhora(
      entrada({
        rol: "jefe",
        miId: null,
        pacientes: [pedir],
        ahora,
        atorados: { horas: 12, solicitudes: [], prioritariosSinTomar: [] },
      }),
    );
    expect(nada.escalon).toBe("al_corriente");
    expect(nada.titulo).toBe("Nada atorado");
    expect(nada.boton).toBeNull();
  });

  it("entregas 5 y 6: las decisiones de cirugía y las valoraciones detenidas van primero", () => {
    const ahora = Date.parse("2026-12-03T20:00:00Z");
    const t = tarjetaAhora(
      entrada({
        rol: "jefe",
        miId: null,
        pacientes: [pedir],
        ahora,
        atorados: {
          horas: 12,
          solicitudes: [],
          prioritariosSinTomar: [],
          valoraciones: [
            {
              estanciaId: "p309",
              pendienteId: "m309",
              tipo: "vpo",
              cama: "309",
              nombre: "Paciente",
              razon: "decision",
              texto: "VPO: no es candidato a cirugía",
              desde: "2026-12-03T08:00:00Z",
              modo: "decidir",
            },
            {
              estanciaId: "p310",
              pendienteId: "m310",
              tipo: "vpa",
              cama: "310",
              nombre: "Otro",
              razon: "sin_mandar",
              texto: "Solicitar revaloración a Anestesiología (VPA)",
              desde: "2026-12-03T02:00:00Z",
              modo: null,
            },
          ],
        },
      }),
    );
    expect(t.escalon).toBe("atorado");
    expect(t.titulo).toBe("1 decisión de cirugía · 1 valoración detenida");
    expect(t.detalle).toBe("309 · VPO: no es candidato a cirugía");
    expect(t.boton?.destino).toEqual({ tipo: "lista", clave: "atorado" });
  });
});
