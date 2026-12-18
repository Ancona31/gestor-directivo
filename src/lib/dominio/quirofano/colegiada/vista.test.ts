import { describe, expect, it } from "vitest";
import { ocupadasDeSala, evaluarSoltar, ventanaEnSala } from "../tablero/ocupacion";
import { tableroDeLaBase } from "./tablero";
import { cuantosFiltros, duenoDe, SIN_FILTROS, vistaColegiado } from "./vista";

const L = "2026-12-14";
const base = {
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
  ],
  servicios: [
    { id: "ort", nombre: "Ortopedia", abreviatura: "ORT", color: 0, opera: true, argus: true },
    { id: "uro", nombre: "Urología", abreviatura: "URO", color: 0, opera: true, argus: false },
    { id: "gin", nombre: "Ginecología", abreviatura: "GIN", color: 2, opera: true, argus: false },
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
      admite: "todos",
      permitidos: [],
      ofrece_huecos: false,
      fija: "gin",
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
      asignacion: "servicio",
      servicio_hospital_id: "gin",
      ofrecido: false,
    },
  ],
  cerrados: {},
  festivos: {},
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
      paciente: "Paciente Prueba Uno",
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
      inicio_min: 690,
      duracion_min: 60,
      estado: "programada",
      autorizada: true,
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
      material: null,
      sangre: null,
      hospitalizado: { cama: "12", dias: 6 },
      labs_alterados: ["Corregir Hb 9.5, menor de 10"],
      cambio_posterior: true,
      compromisos: 0,
      mis_compromisos: false,
      solicitud: { id: "s", tipo: "mover" },
      movible: false,
    },
  ],
};
const t = tableroDeLaBase(base);

describe("vistaColegiado: el tablero colegiado con las piezas de «Mi servicio»", () => {
  it("cada cirugía lleva su servicio (abreviatura, colores claro y oscuro) y su estado", () => {
    const v = vistaColegiado(t, SIN_FILTROS);
    const a = v.cirugias.find((c) => c.id === "a")!;
    expect(a.estado).toBe("propuesta");
    expect(a.colegiada).toMatchObject({ abreviatura: "URO", servicio: "Urología", compromisos: 1 });
    expect(a.colegiada!.claro).toMatch(/^#/);
    expect(a.colegiada!.oscuro).toMatch(/^#/);
    // ORT y URO tienen el mismo color de catálogo y comparten la Sala 2 ese día: no repiten.
    const b = v.cirugias.find((c) => c.id === "b")!;
    expect(b.colegiada!.claro).not.toBe(a.colegiada!.claro);
    // El hospitalizado: Piso, cama y días; autorizado no aplica (va «Programado»), letrero rojo.
    expect(b.origen).toBe("piso");
    expect(b.cama).toBe("12");
    expect(b.labsAlterados).toEqual(["Corregir Hb 9.5, menor de 10"]);
    expect(b.colegiada).toMatchObject({ cambioPosterior: true, solicitud: true });
  });

  it("los tramos que operan abren su ventana (todas las salas, no solo las propias)", () => {
    const v = vistaColegiado(t, SIN_FILTROS);
    const s3 = v.salas.find((s) => s.id === "s3")!;
    expect(ventanaEnSala(v.contexto, s3, L, "matutino")).not.toBeNull();
    expect(ventanaEnSala(v.contexto, s3, L, "vespertino")).toBeNull();
  });

  it("dueño de cada tramo y qué hueco se toca: colegiada y disponible sí; sala ajena no", () => {
    const v = vistaColegiado(t, SIN_FILTROS);
    const col = v.contexto.colegiado!;
    expect(col.dueno("s2", L, "matutino")).toMatchObject({
      corto: "Col.",
      clase: "colegiada",
      hueco: "Libre",
    });
    expect(col.dueno("s2", L, "vespertino")).toMatchObject({
      corto: "ORT",
      clase: "disponible",
      hueco: "Disponible",
    });
    expect(col.dueno("s3", L, "matutino")).toMatchObject({
      corto: "GIN",
      clase: "ajeno",
      hueco: "Solo GIN",
    });
    expect(col.huecoActivo({ salaId: "s2", fecha: L, turno: "matutino", inicioMin: 750 })).toBe(
      true,
    );
    expect(col.huecoActivo({ salaId: "s2", fecha: L, turno: "vespertino", inicioMin: 840 })).toBe(
      true,
    );
    expect(col.huecoActivo({ salaId: "s3", fecha: L, turno: "matutino", inicioMin: 480 })).toBe(
      false,
    );
    // El moderador sí, en cualquier tramo que opere.
    const m = vistaColegiado({ ...t, sesion: { ...t.sesion, moderador: true } }, SIN_FILTROS);
    expect(
      m.contexto.colegiado!.huecoActivo({
        salaId: "s3",
        fecha: L,
        turno: "matutino",
        inicioMin: 480,
      }),
    ).toBe(true);
    // Quien solo asiste no toca nada.
    const asis = vistaColegiado(
      { ...t, sesion: { ...t.sesion, grupo: "colegiada_asistente", servicioHospitalId: null } },
      SIN_FILTROS,
    );
    expect(asis.contexto.puedeProgramar).toBe(false);
    expect(duenoDe(t, null)).toBeNull();
  });

  it("tras el cierre, el hueco de una sala colegiada se toca para solicitar (de mañana en adelante)", () => {
    const cerrada = tableroDeLaBase({
      ...base,
      ciclos: [{ ...base.ciclos[0], fase: "cerrada" }],
    });
    const col = vistaColegiado(cerrada, SIN_FILTROS).contexto.colegiado!;
    expect(col.huecoActivo({ salaId: "s2", fecha: L, turno: "matutino", inicioMin: 750 })).toBe(
      true,
    );
    // Una sala de otro servicio no se pide.
    expect(col.huecoActivo({ salaId: "s3", fecha: L, turno: "matutino", inicioMin: 480 })).toBe(
      false,
    );
    // Hoy ya no se pide nada.
    const hoy = vistaColegiado({ ...cerrada, hoy: L }, SIN_FILTROS).contexto.colegiado!;
    expect(hoy.huecoActivo({ salaId: "s2", fecha: L, turno: "matutino", inicioMin: 750 })).toBe(
      false,
    );
  });

  it("filtros: servicio y «mis cirugías» atenúan; «resaltar» pone lo ajeno en gris; sala recorta", () => {
    const v1 = vistaColegiado(t, { ...SIN_FILTROS, servicio: "uro" });
    expect(v1.cirugias.find((c) => c.id === "b")!.colegiada!.atenuada).toBe(true);
    expect(v1.cirugias.find((c) => c.id === "a")!.colegiada!.atenuada).toBe(false);
    const v2 = vistaColegiado(t, { ...SIN_FILTROS, resaltar: true });
    expect(v2.cirugias.find((c) => c.id === "b")!.colegiada!.gris).toBe(true);
    const v3 = vistaColegiado(t, { ...SIN_FILTROS, sala: "s3" });
    expect(v3.salas.map((s) => s.id)).toEqual(["s3"]);
    expect(v3.cirugias).toHaveLength(0);
    expect(cuantosFiltros({ servicio: "x", sala: null, mias: true, resaltar: false })).toBe(2);
  });

  it("nada se encima: soltar donde hay otra cirugía de otro servicio no cabe", () => {
    const v = vistaColegiado(t, SIN_FILTROS);
    const a = v.cirugias.find((c) => c.id === "a")!;
    expect(ocupadasDeSala(v.cirugias, "s2", L, "a")).toHaveLength(1);
    const r = evaluarSoltar(
      { ...v.contexto, hoy: "2026-12-11" },
      v.salas,
      v.cirugias,
      { tipo: "hueco", fecha: L, salaId: "s2", turno: "matutino", inicioMin: 660 },
      { tipo: "cirugia", cirugia: { ...a, duracionMin: 120 } },
      () => "",
    );
    // A las 11:00 con 2 h se encima con la de las 11:30: busca otro lugar del turno o no cabe.
    if (r.ok) expect(r.inicioMin).not.toBe(660);
  });
});

describe("1139 · suspendidas y canceladas en el tablero colegiado", () => {
  const conNr = tableroDeLaBase({
    ...base,
    no_realizadas: [
      {
        ...base.cirugias[1],
        id: "nr",
        inicio_min: 900,
        estado: "suspendida",
        movible: true,
        no_realizada: {
          tipo: "suspendida",
          causa: "falta_insumos",
          causa_texto: "Material · falta de insumos",
          detalle: null,
          que_falta: null,
          quien: "Jefe Ortopedia",
          cuando: "2026-12-14T15:40:00Z",
          cirugia_id: "c-nr",
          reprogramable: true,
          del_servicio: false,
        },
      },
      // Sin su causa no se muestra.
      { ...base.cirugias[0], id: "sin", estado: "cancelada", no_realizada: null },
    ],
  });

  it("van aparte de las cirugías, nunca movibles, con su servicio y su causa", () => {
    expect(conNr.cirugias.map((c) => c.id)).toEqual(["a", "b"]);
    expect(conNr.noRealizadas?.map((n) => n.cirugia.id)).toEqual(["nr"]);
    expect(conNr.noRealizadas?.[0].cirugia.movible).toBe(false);
    const v = vistaColegiado(conNr, SIN_FILTROS);
    expect(v.cirugias.map((c) => c.id)).toEqual(["a", "b"]);
    const [nr] = v.noRealizadas;
    expect(nr).toMatchObject({
      id: "nr",
      estado: "suspendida",
      noRealizada: { causa: "Material · falta de insumos", delServicio: false, cirugiaId: "c-nr" },
      colegiada: { abreviatura: "ORT", servicio: "Ortopedia" },
    });
  });

  it("los filtros también las alcanzan (sala recorta; servicio atenúa)", () => {
    expect(vistaColegiado(conNr, { ...SIN_FILTROS, sala: "s3" }).noRealizadas).toHaveLength(0);
    const v = vistaColegiado(conNr, { ...SIN_FILTROS, servicio: "uro" });
    expect(v.noRealizadas[0].colegiada?.atenuada).toBe(true);
  });

  it("sin el campo (una lectura de antes), ninguna", () => {
    expect(vistaColegiado(t, SIN_FILTROS).noRealizadas).toEqual([]);
  });
});
