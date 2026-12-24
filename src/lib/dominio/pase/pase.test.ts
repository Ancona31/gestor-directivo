import { describe, expect, it } from "vitest";
import type { NodoHilo, PendienteAbierto, SiguientePaso } from "@/lib/dominio/censo";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { normalizarConfigLabs } from "@/lib/dominio/historico-labs";
import {
  accionDeRenglon,
  cuandoCorto,
  cupoPendientes,
  filtrarPase,
  filtroInicial,
  franjaDe,
  labsClave,
  leerLecturaPase,
  ordenPase,
  pelotaDe,
  ordenarPendientesDelPase,
  puntoDeRetorno,
  resumirFalta,
  resumenPase,
  textoHecho,
  ultimosDe,
  vistosPorPaciente,
  type PacientePase,
} from "./pase";

const ZONA = ZONA_HORARIA;
const AHORA = "2026-12-03T15:00:00Z"; // 09:00 en la zona de prueba

function pendiente(o: Partial<PendienteAbierto> & Pick<PendienteAbierto, "id" | "tipo">) {
  return {
    descripcion: null,
    origen: "manual",
    datos: {},
    creado_en: "2026-12-01T12:00:00Z",
    anterior_id: null,
    ...o,
  } as PendienteAbierto;
}

const PASO: SiguientePaso = {
  accion: "al_corriente",
  texto: "Al corriente",
  detalle: null,
  accionable: false,
};

function paciente(o: Partial<PacientePase> & { estancia_id: string }): PacientePase {
  return {
    cama: null,
    espera_cama: null,
    grave: false,
    grave_motivo: null,
    medico_tratante: null,
    pendientes: [],
    labs: { hb: null, tp: null, plaquetas: null, glucosa: null, tsh: null },
    vigencia_labs: null,
    valoraciones: { vpo: null, vpa: null },
    comorbilidades: [],
    paciente: { nombre: `Paciente ${o.estancia_id}` },
    siguientePaso: PASO,
    pendientesTexto: [],
    ...o,
  };
}

describe("lectura del pase", () => {
  it("rellena lo que falta y descarta renglones incompletos", () => {
    const l = leerLecturaPase({
      fecha: "2026-12-03",
      vistos: [
        { id: "v1", estancia_id: "e1", persona_id: "p1", visto_en: AHORA, mio: true },
        { id: "v2", estancia_id: null },
      ],
      ultimos: [{ estancia_id: "e1", en: AHORA, clase: "visto", por: "Dr. Prueba" }],
      ayer_sin_ver: ["e2", 3],
    });
    expect(l.vistos).toHaveLength(1);
    expect(l.vistos[0].mio).toBe(true);
    expect(l.ultimos[0].clase).toBe("visto");
    expect(l.ayer_sin_ver).toEqual(["e2"]);
    expect(l.agregados).toBe(0);
    expect(leerLecturaPase(null).vistos).toEqual([]);
  });

  it("separa el visto propio de los de los demás", () => {
    const m = vistosPorPaciente([
      {
        id: "a",
        estancia_id: "e1",
        persona_id: "x",
        nombre: "Dra. Otra",
        visto_en: AHORA,
        mio: false,
      },
      { id: "b", estancia_id: "e1", persona_id: "y", nombre: "Yo", visto_en: AHORA, mio: true },
    ]);
    expect(m.get("e1")?.mio?.id).toBe("b");
    expect(m.get("e1")?.otros.map((v) => v.id)).toEqual(["a"]);
  });
});

describe("orden y filtros", () => {
  const P = [
    paciente({ estancia_id: "urg", espera_cama: { lugar: "urgencias" } as never }),
    paciente({ estancia_id: "301", cama: "301", medico_tratante: { id: "base", nombre: "Dra." } }),
    paciente({ estancia_id: "sin", cama: null }),
    paciente({ estancia_id: "302", cama: "302" }),
  ];

  it("por cama, con los que esperan cama al final y en su orden", () => {
    expect(ordenPase(P).map((p) => p.estancia_id)).toEqual(["301", "302", "urg", "sin"]);
  });

  it("Mis pacientes: los suyos como tratante", () => {
    const r = filtrarPase(P, "mios", { yo: "base", vistoPorMi: () => false });
    expect(r.map((p) => p.estancia_id)).toEqual(["301"]);
  });

  it("Faltan de ver: los no vistos por quien mira; congelados al elegir el filtro", () => {
    const visto = (id: string) => id === "302";
    expect(
      filtrarPase(P, "faltan", { yo: null, vistoPorMi: visto }).map((p) => p.estancia_id),
    ).toEqual(["301", "urg", "sin"]);
    const congelados = new Set(["301", "302"]);
    expect(
      filtrarPase(P, "faltan", { yo: null, vistoPorMi: visto, congelados }).map(
        (p) => p.estancia_id,
      ),
    ).toEqual(["301", "302"]);
  });

  it("el médico de base abre en Mis pacientes si tiene; los demás en todo el piso", () => {
    expect(filtroInicial("medico_base", null, 3)).toBe("mios");
    expect(filtroInicial("medico_base", null, 0)).toBe("todos");
    expect(filtroInicial("residente", null, 0)).toBe("todos");
    expect(filtroInicial("residente", "faltan", 0)).toBe("faltan");
    expect(filtroInicial("jefe", "mios", 0)).toBe("todos");
  });
});

describe("pendientes de la tarjeta", () => {
  const lista = [
    pendiente({ id: "viejo", tipo: "curacion" as never, nacio_en: "2026-11-28T12:00:00Z" }),
    pendiente({ id: "proto", tipo: "vpo", nacio_en: "2026-12-02T12:00:00Z" }),
    pendiente({
      id: "prio",
      tipo: "otro",
      nacio_en: "2026-12-03T12:00:00Z",
      prioritario: { id: "x" } as never,
    }),
    pendiente({ id: "nuevo", tipo: "otro", nacio_en: "2026-12-03T13:00:00Z" }),
  ];

  it("n2: la lista completa, prioritarios fijos arriba y luego lo más reciente primero", () => {
    const viejoPrio = pendiente({
      id: "prio-viejo",
      tipo: "otro",
      nacio_en: "2026-11-20T12:00:00Z",
      prioritario: { id: "y" } as never,
    });
    expect(ordenarPendientesDelPase([...lista, viejoPrio]).map((x) => x.id)).toEqual([
      "prio",
      "prio-viejo",
      "nuevo",
      "proto",
      "viejo",
    ]);
    // Sin «nacio_en» cuenta su «creado_en»; la entrada no se toca.
    const sinNacio = pendiente({ id: "s", tipo: "otro", creado_en: "2026-12-04T12:00:00Z" });
    expect(ordenarPendientesDelPase([...lista, sinNacio])[1].id).toBe("s");
    expect(lista.map((x) => x.id)).toEqual(["viejo", "proto", "prio", "nuevo"]);
  });

  it("cupo: 3, 2 con recomendaciones, 1 sin actualizar hoy", () => {
    expect(cupoPendientes({ conRecomendaciones: false, sinActualizar: false })).toBe(3);
    expect(cupoPendientes({ conRecomendaciones: true, sinActualizar: false })).toBe(2);
    expect(cupoPendientes({ conRecomendaciones: true, sinActualizar: true })).toBe(1);
  });

  it("el botón del renglón según el rol y el tiempo del pendiente", () => {
    const pedir = pendiente({ id: "a", tipo: "labs_prequirurgicos" });
    const recabarLabs = pendiente({
      id: "b",
      tipo: "labs_prequirurgicos",
      solicitud: {
        modo: "impresa",
        folio: 1,
        formato: null,
        formatoEmitidoId: null,
        desde: AHORA,
        por: null,
      },
    });
    const recabarRx = { ...recabarLabs, tipo: "rx_torax" as const };
    expect(accionDeRenglon(pedir, "residente", "e").etiqueta).toBe("Imprimir");
    expect(accionDeRenglon(recabarLabs, "residente", "e").etiqueta).toBe("Capturar");
    expect(accionDeRenglon(recabarRx, "residente", "e").etiqueta).toBe("Recabar");
    expect(accionDeRenglon(pendiente({ id: "c", tipo: "otro" }), "residente", "e").etiqueta).toBe(
      "Hecho",
    );
    expect(
      accionDeRenglon(pendiente({ id: "d", tipo: "preguntar_alergias" }), "residente", "e")
        .etiqueta,
    ).toBe("Contestar");
    // Fuera del pase, el médico de base y el jefe asignan primero (completar es secundario).
    expect(accionDeRenglon(pedir, "medico_base", "e")).toEqual({
      etiqueta: "Asignar",
      como: "asignar",
    });
    expect(accionDeRenglon(pedir, "jefe", "e").como).toBe("asignar");
    // El material abre su panel, a quien sea; el de antes, ya solicitado, se recaba como siempre.
    const material = pendiente({ id: "m", tipo: "material_osteosintesis" });
    for (const rol of ["jefe", "medico_base", "residente"] as const)
      expect(accionDeRenglon(material, rol, "e"), rol).toEqual({
        etiqueta: "Elegir",
        como: "resolver",
      });
    const llego = { ...material, solicitud: { ...recabarRx.solicitud! } };
    expect(accionDeRenglon(llego, "residente", "e").etiqueta).toBe("Ya llegó");
    for (const rol of ["jefe", "medico_base", "residente"] as const)
      expect(accionDeRenglon(llego, rol, "e", { enPase: true }).etiqueta, rol).toBe("Ya llegó");
    // La valoración en espera de su hilo no se imprime: se ve qué falta. Asignar sigue igual.
    const enEspera = pendiente({ id: "v", tipo: "vpo", hilo: { fase: "espera" } as NodoHilo });
    expect(accionDeRenglon(enEspera, "residente", "e")).toEqual({
      etiqueta: "Ver",
      como: "resolver",
    });
    expect(accionDeRenglon(enEspera, "jefe", "e", { enPase: true }).etiqueta).toBe("Ver");
    expect(accionDeRenglon(enEspera, "jefe", "e").como).toBe("asignar");
    // Los de embudo van a su pantalla para todos.
    expect(
      accionDeRenglon(pendiente({ id: "f", tipo: "programar_cirugia" }), "jefe", "e9"),
    ).toEqual({
      etiqueta: "Abrir",
      como: "embudo",
      ruta: "/censo/e9/programar",
    });
  });

  it("en el pase completan el jefe, el médico de base y el residente (p16, 1000)", () => {
    const simple = pendiente({ id: "s", tipo: "otro" });
    for (const rol of ["jefe", "medico_base", "residente"] as const)
      expect(accionDeRenglon(simple, rol, "e", { enPase: true })).toMatchObject({
        etiqueta: "Hecho",
        como: "resolver",
      });
    expect(
      accionDeRenglon(pendiente({ id: "p", tipo: "preguntar_alergias" }), "jefe", "e", {
        enPase: true,
      }).etiqueta,
    ).toBe("Contestar");
    // Fuera del pase no cambia: el jefe sigue asignando desde Pendientes.
    expect(accionDeRenglon(simple, "jefe", "e").como).toBe("asignar");
  });
});

describe("franja «Le falta»", () => {
  it("sin pelota, dice lo que le falta del siguiente paso", () => {
    const f = franjaDe(
      paciente({
        estancia_id: "e",
        siguientePaso: {
          accion: "programar",
          texto: "Completar protocolo",
          detalle: "Falta: Hb vigente, VPO",
          accionable: true,
        },
      }),
    );
    expect(f).toMatchObject({ tono: "naranja", rotulo: "Le falta", titulo: "Hb vigente, VPO" });
  });

  it("la lista larga se compacta: las dos primeras y «y N más»", () => {
    expect(resumirFalta("Hb vigente, VPO")).toEqual({ texto: "Hb vigente, VPO", mas: 0 });
    expect(resumirFalta("Laboratorios prequirúrgicos, ECG, Rx de tórax, VPO")).toEqual({
      texto: "Laboratorios prequirúrgicos, ECG",
      mas: 2,
    });
    expect(resumirFalta("Completar protocolo")).toEqual({ texto: "Completar protocolo", mas: 0 });
    expect(resumirFalta("A, B, C", 3)).toEqual({ texto: "A, B, C", mas: 0 });
  });

  it("si la pelota no es nuestra, la franja dice quién la tiene (gancho pelotaDe)", () => {
    const vpo = pendiente({
      id: "m",
      tipo: "vpo",
      nacio_en: "2026-11-27T15:00:00Z",
      hilo: {
        pendienteId: "m",
        estanciaId: "e",
        tipo: "vpo",
        madre: true,
        madreId: "m",
        madreTipo: "vpo",
        nivel: 0,
        padreId: null,
        fase: "revisar",
        quien: "Cardiología",
        dueno: "Cardiología",
        pelota: { pelota: "interconsultante", quien: "Cardiología", desde: "2026-11-30T15:00:00Z" },
        ultima: null,
        espera: [],
        vueltas: [],
        pedidoPor: null,
        valora: false,
        nacioEn: "2026-11-27T15:00:00Z",
      },
    } as Partial<PendienteAbierto> & Pick<PendienteAbierto, "id" | "tipo">);
    const p = paciente({ estancia_id: "e", pendientes: [vpo] });
    expect(pelotaDe(p, AHORA)).toMatchObject({
      tono: "gris",
      rotulo: "Esperando interconsultante",
      titulo: "Lo tiene Cardiología · 3 días",
      detalle: "VPO con Cardiología",
    });
    expect(franjaDe(p, AHORA).rotulo).toBe("Esperando interconsultante");
    // El grave manda sobre la pelota; y si nos toca, cae a «Le falta».
    expect(franjaDe({ ...p, grave: true, grave_motivo: "TCE" }, AHORA).tono).toBe("rojo");
    expect(pelotaDe(paciente({ estancia_id: "e" }), AHORA)).toBeNull();
  });

  it("grave va en rojo con su motivo", () => {
    const f = franjaDe(paciente({ estancia_id: "e", grave: true, grave_motivo: "TCE" }));
    expect(f).toMatchObject({ tono: "rojo", titulo: "TCE" });
  });

  it("listo con recomendaciones lleva su texto", () => {
    const f = franjaDe(
      paciente({
        estancia_id: "e",
        valoraciones: {
          vpo: {
            valoracion_id: "v",
            resultado: "apto_con_recomendaciones",
            fecha: "2026-12-02",
            riesgo: null,
            nota: "Control de glucosa",
          },
          vpa: null,
        },
        siguientePaso: {
          accion: "programar",
          texto: "Listo para programar",
          detalle: "Con recomendaciones · espera la fecha",
          accionable: true,
        },
      }),
    );
    expect(f.tono).toBe("acento");
    expect(f.recomendaciones).toBe("VPO: Control de glucosa");
  });
});

describe("laboratorios y lo último", () => {
  it("cinco valores, en rojo lo fuera de corte y «—» lo que no hay", () => {
    const l = labsClave({
      labs: {
        hb: {
          valor: 9.4,
          tomado_en: AHORA,
          contexto: "prequirurgico" as never,
          laboratorio_id: "1",
        },
        tp: null,
        plaquetas: {
          valor: 236000,
          tomado_en: AHORA,
          contexto: "prequirurgico" as never,
          laboratorio_id: "1",
        },
        glucosa: {
          valor: 212,
          tomado_en: AHORA,
          contexto: "prequirurgico" as never,
          laboratorio_id: "1",
        },
        tsh: null,
      },
    });
    // De fábrica (9 dic): Hb, TP, plaquetas, glucosa y creatinina; la TSH sale de la tarjeta.
    expect(l.map((x) => x.valor)).toEqual(["9.4", "—", "236k", "212", "—"]);
    expect(l.map((x) => x.clave)).toEqual(["hb", "tp", "plaquetas", "glucosa", "creatinina"]);
    expect(l.filter((x) => x.fuera).map((x) => x.clave)).toEqual(["hb", "glucosa"]);
  });

  it("glucosa en tres bandas (0711): 86 normal, 150 amarillo, 195 y 59 rojo", () => {
    const con = (valor: number, cfg?: Parameters<typeof labsClave>[1]) =>
      labsClave(
        {
          labs: {
            hb: null,
            tp: null,
            plaquetas: null,
            glucosa: {
              valor,
              tomado_en: AHORA,
              contexto: "prequirurgico" as never,
              laboratorio_id: "1",
            },
            tsh: null,
          },
        },
        cfg,
      ).find((x) => x.clave === "glucosa")!;
    expect([86, 150, 195, 59].map((v) => [con(v).fuera, con(v).alerta])).toEqual([
      [false, false],
      [false, true],
      [true, false],
      [true, false],
    ]);
    // Con el corte del servicio (Jefatura): 195 ya es alerta si el corte es 250.
    const cfg = normalizarConfigLabs({ cortes: { glucosa_no_operable: 250 } });
    expect([con(195, cfg).fuera, con(195, cfg).alerta]).toEqual([false, true]);
  });

  it("los cinco que eligió el jefe, con su tendencia y la PCR en la unidad del servicio", () => {
    const cfg = normalizarConfigLabs({
      pase: ["pcr", "hb", "creatinina", "procalcitonina", "tsh"],
      pcr_unidad: "mg/dL",
    });
    const l = labsClave(
      {
        labs: {
          hb: { valor: 10.6, tomado_en: AHORA, contexto: "control" as never, laboratorio_id: "1" },
          tp: null,
          plaquetas: null,
          glucosa: null,
          tsh: null,
        },
        labs_ultimos: {
          hb: [
            { valor: 10.6, unidad: null, tomado_en: AHORA, otro: false },
            { valor: 10.2, unidad: null, tomado_en: AHORA, otro: false },
          ],
          pcr: [
            { valor: 61, unidad: "mg/L", tomado_en: AHORA, otro: false },
            { valor: 9.8, unidad: "mg/dL", tomado_en: AHORA, otro: true },
          ],
          creatinina: [{ valor: 1.4, unidad: "mg/dL", tomado_en: AHORA, otro: false }],
        },
      },
      cfg,
    );
    expect(l.map((x) => [x.clave, x.valor, x.fuera, x.tendencia])).toEqual([
      ["pcr", "6.1", true, "baja"],
      ["hb", "10.6", false, "sube"],
      ["creatinina", "1.4", true, null],
      ["procalcitonina", "—", false, null],
      ["tsh", "—", false, null],
    ]);
  });

  it("hoy, ayer o la fecha, en la zona de la unidad", () => {
    expect(cuandoCorto("2026-12-03T12:40:00Z", AHORA, ZONA)).toBe("Hoy 06:40");
    expect(cuandoCorto("2026-12-02T19:15:00Z", AHORA, ZONA)).toBe("Ayer 13:15");
    expect(cuandoCorto("2026-11-28T19:15:00Z", AHORA, ZONA)).toBe("28 nov 13:15");
  });

  it("los dos más recientes del paciente, con quién (todos con tope, n2)", () => {
    const hechos: Parameters<typeof ultimosDe>[0] = [
      {
        estancia_id: "e",
        en: "2026-12-01T15:00:00Z",
        clase: "pendiente",
        tipo: "ecg",
        descripcion: null,
        decision: "hecho",
        por: "Dr. Ku",
      },
      {
        estancia_id: "e",
        en: "2026-12-03T14:00:00Z",
        clase: "visto",
        tipo: null,
        descripcion: null,
        decision: null,
        por: "Dra. Pech",
      },
      {
        estancia_id: "e",
        en: "2026-12-02T15:00:00Z",
        clase: "pendiente",
        tipo: "otro",
        descripcion: "Hablar con familiar",
        decision: "no_aplica",
        por: null,
      },
      {
        estancia_id: "otra",
        en: AHORA,
        clase: "visto",
        tipo: null,
        descripcion: null,
        decision: null,
        por: "X",
      },
    ];
    const r = ultimosDe(hechos, "e", AHORA, ZONA);
    expect(r).toEqual([
      "Hoy 08:00 · Visto en pase de visita · Dra. Pech",
      "Ayer 09:00 · Hablar con familiar · ya no aplica",
    ]);
    // En el iPad, todos los que trae la lectura (del paciente), el más reciente primero.
    const todos = ultimosDe(hechos, "e", AHORA, ZONA, 10);
    expect(todos).toHaveLength(3);
    expect(todos[2]).toMatch(/Electrocardiograma · hecho · Dr\. Ku$/);
    expect(
      textoHecho({
        estancia_id: "e",
        en: AHORA,
        clase: "pendiente",
        tipo: "ecg",
        descripcion: null,
        decision: null,
        por: null,
      }),
    ).toMatch(/ hecho$/);
  });

  it("lo escrito se lee por su texto (n1); la interconsulta de antes, por su tipo", () => {
    const h = {
      estancia_id: "e",
      en: AHORA,
      clase: "pendiente" as const,
      decision: "hecho" as const,
      por: null,
    };
    expect(textoHecho({ ...h, tipo: "curacion", descripcion: "Curación de herida" })).toBe(
      "Curación de herida · hecho",
    );
    expect(textoHecho({ ...h, tipo: "curacion", descripcion: null })).toBe("Curación · hecho");
    expect(textoHecho({ ...h, tipo: "interconsulta", descripcion: "Cardiología" })).toBe(
      "Valoración o interconsulta · hecho",
    );
  });
});

describe("retomar", () => {
  const orden = ["301", "302", "303", "304"].map((c) => paciente({ estancia_id: c, cama: c }));

  it("el primero sin ver después del último visto", () => {
    const vistos = new Map([
      ["301", "2026-12-03T14:00:00Z"],
      ["302", "2026-12-03T14:05:00Z"],
    ]);
    expect(puntoDeRetorno(orden, vistos)?.estancia_id).toBe("303");
  });

  it("si después ya no queda, vuelve al primero sin ver; null si los vio a todos", () => {
    const vistos = new Map([
      ["304", "2026-12-03T14:10:00Z"],
      ["302", "2026-12-03T14:00:00Z"],
    ]);
    expect(puntoDeRetorno(orden, vistos)?.estancia_id).toBe("301");
    const todos = new Map(orden.map((p) => [p.estancia_id, AHORA]));
    expect(puntoDeRetorno(orden, todos)).toBeNull();
  });

  it("Resumen de piso solo ofrece continuar si hoy empezó", () => {
    const sinEmpezar = resumenPase(orden, { vistos: [], mi_inicio: null });
    expect(sinEmpezar.empezado).toBe(false);
    expect(sinEmpezar.retomar).toBeNull();
    const r = resumenPase(orden, {
      mi_inicio: "2026-12-03T14:00:00Z",
      vistos: [
        {
          id: "v",
          estancia_id: "301",
          persona_id: "y",
          nombre: null,
          visto_en: "2026-12-03T14:00:00Z",
          mio: true,
        },
        {
          id: "w",
          estancia_id: "302",
          persona_id: "o",
          nombre: null,
          visto_en: "2026-12-03T14:01:00Z",
          mio: false,
        },
      ],
    });
    expect(r).toMatchObject({ total: 4, vistosPorMi: 1, faltan: 3, empezado: true });
    expect(r.retomar).toMatchObject({ estancia_id: "302", cama: "302", indice: 1 });
  });
});
