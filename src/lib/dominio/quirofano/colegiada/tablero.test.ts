import { describe, expect, it } from "vitest";
import { agruparCompromisos, panelDeLaBase } from "./panel";
import {
  avisoHospitalizado,
  claseDe,
  coloresDelDia,
  faseDe,
  huecosDeCelda,
  marcaEstado,
  nombreCorto,
  permisoEn,
  primerLibre,
  revisarEn,
  tableroDeLaBase,
  textoDueno,
  type TableroColegiado,
  type TramoSala,
} from "./tablero";

const L = "2026-12-14";
const crudo = {
  hoy: "2026-12-11",
  zona: "UTC",
  desde: L,
  hasta: "2026-12-20",
  estrenado: true,
  sesion: {
    grupo: "colegiada_medico",
    moderador: false,
    servicio_hospital_id: "uro",
    personal_id: "p1",
    listos: false,
  },
  preparacion_min: 45,
  turnos: [
    { turno: "matutino", inicio: "08:00", fin: "14:00" },
    { turno: "vespertino", inicio: "14:00", fin: "20:30" },
    { turno: "nocturno", inicio: "20:30", fin: "07:00" },
  ],
  servicios: [
    { id: "ort", nombre: "Ortopedia", abreviatura: "ORT", color: 0, opera: true, argus: true },
    { id: "uro", nombre: "Urología", abreviatura: "URO", color: 0, opera: true, argus: false },
    { id: "gin", nombre: "Ginecología", abreviatura: "GIN", color: 2, opera: true, argus: false },
    { id: "alm", nombre: "Almacén", abreviatura: "ALM", color: 4, opera: false, argus: false },
  ],
  salas: [
    {
      id: "s2",
      nombre: "Sala 2",
      orden: 2,
      turnos: ["matutino", "vespertino"],
      fin_de_semana: false,
      admite: "todos",
      permitidos: [],
      ofrece_huecos: true,
      fija: null,
    },
    {
      id: "s3",
      nombre: "Sala 3",
      orden: 3,
      turnos: ["matutino"],
      fin_de_semana: false,
      admite: "lista",
      permitidos: ["gin"],
      ofrece_huecos: true,
      fija: null,
    },
  ],
  tramos: [
    {
      sala_id: "s2",
      fecha: L,
      turno: "matutino",
      asignacion: "colegiada",
      servicio_hospital_id: null,
      ofrecido: false,
    },
    {
      sala_id: "s2",
      fecha: L,
      turno: "vespertino",
      asignacion: "servicio",
      servicio_hospital_id: "ort",
      ofrecido: true,
    },
    {
      sala_id: "s3",
      fecha: L,
      turno: "matutino",
      asignacion: "colegiada",
      servicio_hospital_id: null,
      ofrecido: false,
    },
    {
      sala_id: "s2",
      fecha: "2026-12-15",
      turno: "matutino",
      asignacion: "servicio",
      servicio_hospital_id: "uro",
      ofrecido: false,
    },
    {
      sala_id: "s2",
      fecha: "2026-12-15",
      turno: "vespertino",
      asignacion: "servicio",
      servicio_hospital_id: "gin",
      ofrecido: false,
    },
  ],
  cerrados: {},
  festivos: { "2026-12-16": "Prueba" },
  pausada: false,
  ciclos: [
    {
      id: "c1",
      desde: L,
      hasta: "2026-12-20",
      fase: "carga",
      junta_en: "2026-12-10T18:00:00Z",
      version: 1,
    },
  ],
  cirugias: [
    {
      id: "a",
      version: 2,
      sala_id: "s2",
      fecha: L,
      turno: "matutino",
      inicio_min: 480,
      duracion_min: 120,
      estado: "propuesta",
      autorizada: false,
      tramo: "colegiada",
      servicio_hospital_id: "uro",
      tipo: "otro",
      paciente: "Paciente Prueba Uno Dos",
      nss: "9800000054",
      agregado: "1F1980OR",
      edad: 46,
      diagnostico: "Litiasis",
      diagnostico_cie10: "N20.0",
      procedimiento: "Nefrolitotomía",
      procedimiento_cie9: "55.04",
      cirujano: "Dr. X",
      material: null,
      sangre: { paquetes: 2, tipo: "O-" },
      hospitalizado: null,
      cambio_posterior: false,
      compromisos: 1,
      mis_compromisos: false,
      solicitud: null,
      movible: true,
    },
    {
      id: "b",
      version: 1,
      sala_id: "s2",
      fecha: L,
      turno: "matutino",
      inicio_min: 720,
      duracion_min: 60,
      estado: "programada",
      autorizada: false,
      tramo: "colegiada",
      servicio_hospital_id: "ort",
      tipo: "argus",
      paciente: "Paciente Piso",
      nss: "1",
      agregado: "1M",
      edad: 30,
      diagnostico: "Fx",
      diagnostico_cie10: "",
      procedimiento: "",
      procedimiento_cie9: "",
      cirujano: "",
      material: { nombre: "DHS", estado: "confirmado" },
      sangre: null,
      hospitalizado: { cama: "12", dias: 6 },
      cambio_posterior: true,
      compromisos: 0,
      mis_compromisos: false,
      solicitud: { id: "s", tipo: "mover" },
      movible: false,
    },
  ],
};

const t = tableroDeLaBase(crudo);
const tramo = (sala: string, fecha: string, turno: string): TramoSala | undefined =>
  t.tramos.find((x) => x.salaId === sala && x.fecha === fecha && x.turno === turno);
const como = (cambios: Partial<TableroColegiado["sesion"]>, fase?: string): TableroColegiado => ({
  ...t,
  sesion: { ...t.sesion, ...cambios },
  ciclos: fase ? t.ciclos.map((c) => ({ ...c, fase: fase as never })) : t.ciclos,
});

describe("tableroDeLaBase", () => {
  it("lee la sesión, las salas, los tramos y las cirugías", () => {
    expect(t.sesion.servicioHospitalId).toBe("uro");
    expect(t.salas[1].admite).toBe("lista");
    expect(t.cirugias[0].sangre).toEqual({ paquetes: 2, tipo: "O-" });
    expect(t.cirugias[1].hospitalizado).toEqual({ cama: "12", dias: 6 });
    expect(t.cirugias[1].solicitud).toEqual({ id: "s", tipo: "mover" });
  });
  it("tolera la base vacía", () => {
    const v = tableroDeLaBase(null);
    expect(v.cirugias).toEqual([]);
    expect(v.sesion.moderador).toBe(false);
  });
});

describe("tramos y permisos (espejo de app.colegiada_lugar)", () => {
  it("clase del tramo para el servicio que opera", () => {
    expect(claseDe(tramo("s2", L, "matutino"), "uro")).toBe("colegiada");
    expect(claseDe(tramo("s2", L, "vespertino"), "uro")).toBe("disponible");
    expect(claseDe(tramo("s2", L, "vespertino"), "ort")).toBe("propio");
    expect(claseDe(tramo("s2", "2026-12-15", "vespertino"), "uro")).toBe("ajeno");
    expect(claseDe(undefined, "uro")).toBe("sin_turno");
  });
  it("dueño a la vista", () => {
    expect(textoDueno(t, tramo("s2", L, "matutino"))).toBe("Colegiada");
    expect(textoDueno(t, tramo("s2", L, "vespertino"))).toBe("Ortopedia");
    expect(textoDueno(t, tramo("s2", "2026-12-15", "vespertino"))).toBe(
      "Ginecología · no se ofrece",
    );
    expect(textoDueno(t, undefined)).toBe("Sin turno");
  });
  it("en la carga, el servicio carga en colegiada y en hueco disponible; no en ajeno", () => {
    expect(permisoEn(t, tramo("s2", L, "matutino"), "uro")).toMatchObject({
      ok: true,
      estado: "propuesta",
    });
    expect(permisoEn(t, tramo("s2", L, "vespertino"), "uro")).toMatchObject({
      ok: true,
      estado: "propuesta",
    });
    expect(permisoEn(t, tramo("s2", "2026-12-15", "vespertino"), "uro").ok).toBe(false);
    expect(permisoEn(t, tramo("s2", "2026-12-15", "matutino"), "uro")).toMatchObject({
      ok: true,
      estado: "programada",
    });
    // Sala de lista: solo Ginecología.
    expect(permisoEn(t, tramo("s3", L, "matutino"), "uro").ok).toBe(false);
    // Lo de otro servicio, no.
    expect(permisoEn(t, tramo("s2", L, "matutino"), "gin").ok).toBe(false);
  });
  it("en sesión solo el moderador; después del cierre, el servicio solicita y el moderador pone motivo", () => {
    expect(permisoEn(como({}, "en_sesion"), tramo("s2", L, "matutino"), "uro")).toMatchObject({
      ok: false,
      motivo: "Durante la junta solo el moderador agrega y mueve en salas colegiadas.",
    });
    expect(permisoEn(como({}, "cerrada"), tramo("s2", L, "matutino"), "uro")).toMatchObject({
      ok: false,
      solicitud: true,
    });
    const mod = como({ moderador: true, servicioHospitalId: null }, "cerrada");
    expect(permisoEn(mod, tramo("s2", L, "matutino"), "uro")).toMatchObject({
      ok: true,
      estado: "programada",
      trasCierre: true,
    });
    // El moderador también en lo ajeno y en lista, con aviso.
    const r = permisoEn(
      como({ moderador: true }, "en_sesion"),
      tramo("s2", "2026-12-15", "vespertino"),
      "uro",
    );
    expect(r.ok).toBe(true);
    expect(r.motivo).toMatch(/como moderador/);
    // El hospitalizado no pasa por la junta.
    expect(
      permisoEn(
        como({ servicioHospitalId: "ort" }, "en_sesion"),
        tramo("s2", L, "matutino"),
        "ort",
        true,
      ),
    ).toMatchObject({
      ok: true,
      estado: "programada",
    });
  });
  it("la asistente no carga", () => {
    expect(
      permisoEn(como({ servicioHospitalId: null }), tramo("s2", L, "matutino"), "uro").ok,
    ).toBe(false);
  });
  it("fase del día: la del ciclo; sin ciclo, por abrir o pausada", () => {
    expect(faseDe(t, L)).toBe("carga");
    expect(faseDe(t, "2026-12-22")).toBe("por_abrir");
    expect(faseDe({ ...t, pausada: true }, "2026-12-22")).toBe("pausada");
  });
});

describe("regla de oro: nada se encima; lo demás solo avisa", () => {
  it("huecos con preparación de sala", () => {
    expect(huecosDeCelda(t, "s2", L, "matutino")).toEqual(
      [
        { inicio: 645, fin: 675 },
        { inicio: 825, fin: 840 },
      ].filter((h) => h.fin - h.inicio >= 30),
    );
  });
  it("encima bloquea; preparación corta y fin de turno avisan; festivo avisa", () => {
    expect(revisarEn(t, "s2", L, 540, 60).encima?.id).toBe("a");
    const r = revisarEn(t, "s2", L, 600, 60);
    expect(r.encima).toBeNull();
    expect(r.avisos.join(" ")).toMatch(/preparación de sala/);
    expect(revisarEn(t, "s2", L, 800, 90).avisos.join(" ")).toMatch(/después del fin del turno/);
    expect(revisarEn(t, "s2", "2026-12-16", 480, 60).avisos).toContain("Es día festivo: Prueba.");
    // Excluir la propia al moverla.
    expect(revisarEn(t, "s2", L, 540, 60, "a").encima).toBeNull();
  });
  it("primer libre del tramo", () => {
    expect(primerLibre(t, "s2", L, "matutino", 30)).toBe(645);
    expect(primerLibre(t, "s2", L, "matutino", 120)).toBe(600);
    // Pasarse del turno solo avisa: cabe después de la última.
    expect(primerLibre(t, "s2", L, "matutino", 400)).toBe(780);
  });
});

describe("colores y textos", () => {
  it("dos servicios del mismo color que comparten sala ese día no se pintan igual", () => {
    const c = coloresDelDia(t, L);
    expect(c.get("ort")).not.toBe(c.get("uro"));
    // Otro día, cada uno el suyo.
    expect(coloresDelDia(t, "2026-12-16").get("uro")).toBe(0);
  });
  it("aviso del hospitalizado", () => {
    expect(avisoHospitalizado(t.cirugias[1])).toBe(
      "Este paciente lleva 6 días hospitalizado y está en la cama 12. ¿Desea moverlo?",
    );
    expect(avisoHospitalizado(t.cirugias[0])).toBeNull();
  });
  it("marca de estado", () => {
    expect(marcaEstado(t.cirugias[0]).texto).toBe("Propuesta");
    expect(marcaEstado(t.cirugias[1]).texto).toBe("Programado");
    expect(marcaEstado({ ...t.cirugias[0], estado: "programada", autorizada: true }).texto).toBe(
      "Autorizada",
    );
  });
  it("nombre corto", () => {
    expect(nombreCorto("Paciente Prueba Uno Dos")).toBe("Uno Dos");
    expect(nombreCorto("Ana Ruiz")).toBe("Ana Ruiz");
  });
});

describe("panel", () => {
  const p = panelDeLaBase({
    ciclo: {
      id: "c1",
      desde: L,
      hasta: "2026-12-20",
      junta_en: "x",
      fase: "en_sesion",
      version: 3,
    },
    anterior: { id: "c0", desde: "2026-12-07", hasta: "2026-12-13", junta_en: "y", cerrada: true },
    directorio: [{ personal_id: "p1", nombre: "Ana", cargo: "Asistente", presente: true }],
    compromisos: [
      {
        id: "k2",
        texto: "Equipo",
        para_fecha: "2026-12-16",
        estado: "pendiente",
        responsable: "Bruno",
      },
      {
        id: "k1",
        texto: "Material listo",
        para_fecha: "2026-12-15",
        estado: "cumplido",
        responsable: "Ana",
      },
    ],
    revision: [],
    suspendidas: {
      app: [{ id: "x", servicio_hospital_id: "ort", paciente: "P", causa: "C" }],
      mano: [{ id: "y", servicio_hospital_id: "gin", paciente: "Q", causa: "D" }],
    },
    solicitudes: [
      {
        id: "s",
        tipo: "agregar",
        estado: "pendiente",
        motivo: "M",
        propuesta: { fecha: L, sala: "Sala 2", inicio_min: 480, paciente: "Z" },
      },
    ],
    resumen: { autorizar: 4, compromisos: 2, por_revisar: 0, presentes: [{ nombre: "Ana" }] },
  });
  it("lee el panel", () => {
    expect(p.ciclo.fase).toBe("en_sesion");
    expect(p.suspendidas.map((s) => s.deLaApp)).toEqual([true, false]);
    expect(p.solicitudes[0].propuesta?.paciente).toBe("Z");
    expect(p.resumen.presentes).toEqual(["Ana"]);
  });
  it("agrupa por responsable y por fecha", () => {
    expect(agruparCompromisos(p.compromisos, "responsable").map((g) => g.titulo)).toEqual([
      "Ana",
      "Bruno",
    ]);
    expect(agruparCompromisos(p.compromisos, "fecha").map((g) => g.clave)).toEqual([
      "2026-12-15",
      "2026-12-16",
    ]);
  });
});
