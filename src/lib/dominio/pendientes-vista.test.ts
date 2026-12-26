import { describe, expect, it } from "vitest";
import type { PacienteDeHoy, PedidoDeHoy } from "./pendientes-de-hoy";
import {
  armarVistaPendientes,
  avanceDe,
  etiquetaDeGrupo,
  grupoDeTipo,
  textoPlegados,
} from "./pendientes-vista";

let n = 0;
function pedido(o: Partial<PedidoDeHoy> = {}): PedidoDeHoy {
  n += 1;
  return {
    pedidoId: `p${n}`,
    id: `p${n}`,
    estanciaId: "e301",
    tipo: "otro",
    descripcion: `Pendiente ${n}`,
    pedidoEn: `2026-12-15T1${n % 10}:00:00Z`,
    pedidoPor: null,
    delJefe: false,
    estado: "abierto",
    decision: null,
    cerradoEn: null,
    cerradoPor: null,
    nota: null,
    reabierto: false,
    solicitud: null,
    dia: "2026-12-15",
    ...o,
  };
}
const hecho = (o: Partial<PedidoDeHoy> = {}) =>
  pedido({ estado: "resuelto", decision: "hecho", cerradoEn: "2026-12-15T15:00:00Z", ...o });
const noAplica = (o: Partial<PedidoDeHoy> = {}) =>
  pedido({ estado: "cancelado", decision: "no_aplica", cerradoEn: "2026-12-15T15:00:00Z", ...o });

function paciente(cama: string, o: Partial<PacienteDeHoy> = {}): PacienteDeHoy {
  return {
    estanciaId: `e${cama}`,
    nombre: `Paciente Ficticio ${cama}`,
    cama,
    espera: null,
    tratanteId: null,
    grave: false,
    egresado: false,
    ...o,
  };
}

describe("grupoDeTipo", () => {
  it("agrupa por el tipo real y manda la preparación y el lab grave a su grupo", () => {
    expect(grupoDeTipo({ tipo: "labs_prequirurgicos" })).toBe("laboratorios");
    expect(grupoDeTipo({ tipo: "rx_control" })).toBe("imagen");
    expect(grupoDeTipo({ tipo: "vpa" })).toBe("valoraciones");
    expect(grupoDeTipo({ tipo: "curacion" })).toBe("curacion");
    expect(grupoDeTipo({ tipo: "programar_cirugia" })).toBe("preparacion");
    // 0974: «Cruzar paquetes» es un «otro» con datos.preparacion; 0970: «Cerrar la cirugía».
    expect(
      grupoDeTipo({ tipo: "otro", datos: { preparacion: { tarea: "cruzar_paquetes" } } }),
    ).toBe("preparacion");
    expect(grupoDeTipo({ tipo: "otro", datos: { cirugia_id: "c1" } })).toBe("preparacion");
    expect(grupoDeTipo({ tipo: "otro", datos: { lab_grave: { clave: "hb" } } })).toBe(
      "laboratorios",
    );
    expect(grupoDeTipo({ tipo: "otro" })).toBe("otros");
    expect(grupoDeTipo({ tipo: "preguntar_alergias" })).toBe("otros");
  });
});

describe("avance", () => {
  it("cuenta hechos entre lo abierto y lo hecho, sin «ya no aplica»", () => {
    expect(avanceDe([pedido(), hecho(), hecho(), noAplica()])).toEqual({
      hechos: 2,
      total: 3,
      porcentaje: 67,
    });
    expect(avanceDe([noAplica()])).toEqual({ hechos: 0, total: 0, porcentaje: 100 });
  });

  it("con un filtro, el avance es el del filtro; sin egresados ni búsqueda", () => {
    const pacientes = [paciente("301"), paciente("302"), paciente("303", { egresado: true })];
    const pedidos = [
      pedido({ estanciaId: "e301", prioritario: true }),
      hecho({ estanciaId: "e301", prioritario: true }),
      pedido({ estanciaId: "e302" }),
      hecho({ estanciaId: "e302" }),
      hecho({ estanciaId: "e302" }),
      hecho({ estanciaId: "e303" }),
    ];
    const todos = armarVistaPendientes({ pacientes, pedidos, yo: null });
    expect(todos.avance).toEqual({ hechos: 3, total: 5, porcentaje: 60 });
    expect(todos.porFiltro).toEqual({ todos: 2, mios: 0, prioritarios: 1 });
    const prioritarios = armarVistaPendientes(
      { pacientes, pedidos, yo: null },
      { filtro: "prioritarios" },
    );
    expect(prioritarios.avance).toEqual({ hechos: 1, total: 2, porcentaje: 50 });
    const buscando = armarVistaPendientes({ pacientes, pedidos, yo: null }, { busqueda: "302" });
    expect(buscando.avance).toEqual(todos.avance);
    expect(buscando.grupos.map((g) => g.paciente?.cama)).toEqual(["302"]);
  });
});

describe("orden y plegado", () => {
  it("por cama: en orden de cama, lo pendiente arriba, lo cerrado plegado y los egresados aparte", () => {
    const pacientes = [
      paciente("312"),
      paciente("301"),
      paciente("305"),
      paciente("303", { egresado: true }),
    ];
    const pedidos = [
      hecho({ estanciaId: "e301", descripcion: "Hecho antes" }),
      pedido({ estanciaId: "e301", descripcion: "Sin hacer" }),
      noAplica({ estanciaId: "e301", descripcion: "Retirado" }),
      pedido({ estanciaId: "e301", descripcion: "Urgente", prioritario: true }),
      hecho({ estanciaId: "e305" }),
      pedido({ estanciaId: "e312" }),
      hecho({ estanciaId: "e303" }),
    ];
    const v = armarVistaPendientes({ pacientes, pedidos, yo: null });
    expect(v.grupos.map((g) => g.paciente?.cama)).toEqual(["301", "305", "312"]);
    const g301 = v.grupos[0];
    expect(g301.abiertos.map((p) => p.descripcion)).toEqual(["Urgente", "Sin hacer"]);
    expect(g301.cerrados.map((p) => p.descripcion)).toEqual(["Hecho antes", "Retirado"]);
    expect(textoPlegados(g301)).toBe("1 hecho · 1 ya no aplica");
    expect(g301.prioritario).toBe(true);
    expect(v.grupos[1].completo).toBe(true);
    expect(v.egresados.map((g) => g.paciente?.cama)).toEqual(["303"]);
    expect(v.camas).toBe(3);
  });

  it("por tipo: los grupos en su orden, y dentro por cama", () => {
    const pacientes = [paciente("304"), paciente("301")];
    const pedidos = [
      pedido({ estanciaId: "e304", tipo: "curacion" }),
      pedido({ estanciaId: "e304", tipo: "tomar_tsh" }),
      pedido({ estanciaId: "e301", tipo: "labs_prequirurgicos" }),
      pedido({ estanciaId: "e301", tipo: "otro", datos: { preparacion: { tarea: "ayuno" } } }),
    ];
    const v = armarVistaPendientes({ pacientes, pedidos, yo: null }, { vista: "tipo" });
    expect(v.grupos.map((g) => g.tipo)).toEqual(["preparacion", "laboratorios", "curacion"]);
    const labs = v.grupos[1];
    expect(labs.abiertos.map((p) => p.estanciaId)).toEqual(["e301", "e304"]);
    expect(labs.camas).toEqual(["301", "304"]);
  });
});

describe("etiquetaDeGrupo", () => {
  const avance = { hechos: 2, total: 5, porcentaje: 40 };
  it("cama: número, nombre completo y avance", () => {
    const p = paciente("304", { nombre: "Maria Enendina Vazquez Ficticia" });
    expect(
      etiquetaDeGrupo({
        paciente: p,
        titulo: p.nombre,
        avance,
        completo: false,
        prioritario: true,
      }),
    ).toBe("Cama 304, Maria Enendina Vazquez Ficticia, 2 de 5 hechos, prioritario");
    expect(
      etiquetaDeGrupo({
        paciente: p,
        titulo: p.nombre,
        avance,
        completo: true,
        prioritario: false,
      }),
    ).toBe("Cama 304, Maria Enendina Vazquez Ficticia, completo");
  });
  it("sin cama: el lugar tal cual; por tipo: solo el título", () => {
    const p = paciente("", { cama: null, nombre: "Sin Cama Ficticio" });
    expect(
      etiquetaDeGrupo({
        paciente: p,
        titulo: p.nombre,
        avance,
        completo: false,
        prioritario: false,
      }),
    ).toBe("Sin cama, Sin Cama Ficticio, 2 de 5 hechos");
    expect(
      etiquetaDeGrupo({
        paciente: null,
        titulo: "Laboratorios",
        avance,
        completo: false,
        prioritario: false,
      }),
    ).toBe("Laboratorios, 2 de 5 hechos");
  });
});

describe("lo recién hecho se queda en su lugar (1411)", () => {
  it("sigue entre los abiertos, en su orden, y ya cuenta como hecho", () => {
    const [a, b, c] = [
      pedido({ pedidoEn: "2026-12-15T08:00:00Z" }),
      hecho({ pedidoEn: "2026-12-15T09:00:00Z", cerradoEn: "2026-12-15T15:00:00Z" }),
      pedido({ pedidoEn: "2026-12-15T10:00:00Z" }),
    ];
    const lectura = { pacientes: [paciente("301")], pedidos: [c, b, a], yo: null };
    for (const vista of ["cama", "tipo"] as const) {
      const quieta = armarVistaPendientes(lectura, { vista, enSuLugar: new Set([b.id]) });
      expect(quieta.grupos[0].abiertos.map((p) => p.id)).toEqual([a.id, b.id, c.id]);
      expect(quieta.grupos[0].cerrados).toEqual([]);
      expect(quieta.avance).toMatchObject({ hechos: 1, total: 3 });
      expect(quieta.porFiltro.todos).toBe(2);
      const asentada = armarVistaPendientes(lectura, { vista });
      expect(asentada.grupos[0].abiertos.map((p) => p.id)).toEqual([a.id, c.id]);
      expect(asentada.grupos[0].cerrados.map((p) => p.id)).toEqual([b.id]);
    }
  });
});
