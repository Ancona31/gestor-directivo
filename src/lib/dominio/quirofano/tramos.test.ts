import { describe, expect, it } from "vitest";
import {
  admiteServicio,
  duenoDelTramo,
  etiquetaHueco,
  etiquetaTramo,
  excepcionDeLaBase,
  fijarSala,
  nombreSalaNueva,
  pasarALista,
  quitarPermitido,
  resumenSala,
  salaDeLaBase,
  semanaDeSalaNueva,
  soltarSalaFija,
  tramosDelRango,
  type CasillaSemana,
  type ExcepcionSala,
  type SalaConfig,
  type ServicioNombrado,
} from "./tramos";

// 2026-12-14 es lunes.
const LUNES = "2026-12-14";
const SABADO = "2026-12-19";
const DOMINGO = "2026-12-20";

const SERVICIOS = new Map<string, ServicioNombrado>(
  [
    ["ort", "Traumatología y Ortopedia", "ORT"],
    ["gin", "Ginecología y obstetricia", "GIN"],
    ["oft", "Oftalmología", "OFT"],
    ["orl", "Otorrinolaringología", "ORL"],
    ["cg", "Cirugía general", "CG"],
  ].map(([id, nombre, abreviatura]) => [id, { id, nombre, abreviatura }]),
);

function sala(cambios: Partial<SalaConfig> = {}): SalaConfig {
  return {
    id: "s1",
    nombre: "Sala 1",
    orden: 1,
    fija: null,
    admite: "todos",
    permitidos: [],
    ofreceHuecos: true,
    turnos: ["matutino", "vespertino"],
    operaFinDeSemana: true,
    version: 1,
    semana: semanaDeSalaNueva(),
    ...cambios,
  };
}

const conCasillas = (s: SalaConfig, casillas: Partial<CasillaSemana>[]): SalaConfig => ({
  ...s,
  semana: s.semana.map((c) => {
    const x = casillas.find((k) => k.dia === c.dia && k.turno === c.turno);
    return x ? { ...c, ...x } : c;
  }),
});

const servicio = (dia: number, turno: CasillaSemana["turno"], id: string) => ({
  dia,
  turno,
  asignacion: "servicio" as const,
  servicioHospitalId: id,
});

describe("duenoDelTramo (espejo de app.dueno_del_tramo)", () => {
  const s2 = conCasillas(sala({ id: "s2" }), [
    servicio(1, "matutino", "oft"),
    { dia: 3, turno: "matutino", asignacion: "sin_turno", servicioHospitalId: null },
  ]);

  it("semana tipo: de un servicio (ofrecido si la sala ofrece), colegiada o sin turno", () => {
    expect(duenoDelTramo(s2, LUNES, "matutino")).toEqual({
      asignacion: "servicio",
      servicioHospitalId: "oft",
      ofrecido: true,
      excepcionId: null,
    });
    expect(duenoDelTramo(s2, "2026-12-15", "matutino").asignacion).toBe("colegiada");
    expect(duenoDelTramo(s2, "2026-12-16", "matutino").asignacion).toBe("sin_turno");
    expect(duenoDelTramo({ ...s2, ofreceHuecos: false }, LUNES, "matutino").ofrecido).toBe(false);
  });

  it("un turno que la sala no opera es sin turno aunque la semana diga colegiada", () => {
    expect(duenoDelTramo(s2, LUNES, "nocturno")).toMatchObject({
      asignacion: "sin_turno",
      servicioHospitalId: null,
    });
  });

  it("sala fija: su servicio también en fin de semana; sin jornada acumulada, sin turno", () => {
    const fija = fijarSala(sala({ id: "s3" }), "gin");
    expect(duenoDelTramo(fija, SABADO, "matutino")).toMatchObject({
      asignacion: "servicio",
      servicioHospitalId: "gin",
      ofrecido: false,
    });
    const sinFinde = { ...fija, operaFinDeSemana: false };
    expect(duenoDelTramo(sinFinde, DOMINGO, "matutino").asignacion).toBe("sin_turno");
    expect(duenoDelTramo(sinFinde, LUNES, "matutino").asignacion).toBe("servicio");
  });

  it("sala fija: una casilla «sin turno» (cerrada en Colegiada) no abre (1187)", () => {
    const fija = conCasillas(fijarSala(sala({ id: "s3" }), "gin"), [
      { dia: 1, turno: "matutino", asignacion: "sin_turno", servicioHospitalId: null },
    ]);
    expect(duenoDelTramo(fija, LUNES, "matutino")).toMatchObject({
      asignacion: "sin_turno",
      servicioHospitalId: null,
      ofrecido: false,
    });
    expect(duenoDelTramo(fija, LUNES, "vespertino").servicioHospitalId).toBe("gin");
  });

  it("la excepción manda; la del turno sobre la del día completo; abre un turno no operado", () => {
    const ex: ExcepcionSala[] = [
      {
        id: "e1",
        salaId: "s1",
        fecha: LUNES,
        turno: null,
        asignacion: "cerrada",
        servicioHospitalId: null,
        motivo: "Mantenimiento",
      },
      {
        id: "e2",
        salaId: "s1",
        fecha: LUNES,
        turno: "nocturno",
        asignacion: "colegiada",
        servicioHospitalId: null,
        motivo: null,
      },
      {
        id: "e3",
        salaId: "otra",
        fecha: LUNES,
        turno: null,
        asignacion: "cerrada",
        servicioHospitalId: null,
        motivo: null,
      },
    ];
    const s1 = sala();
    expect(duenoDelTramo(s1, LUNES, "vespertino", ex)).toMatchObject({
      asignacion: "cerrada",
      excepcionId: "e1",
    });
    expect(duenoDelTramo(s1, LUNES, "nocturno", ex)).toMatchObject({
      asignacion: "colegiada",
      excepcionId: "e2",
    });
    expect(duenoDelTramo(s1, "2026-12-15", "matutino", ex).asignacion).toBe("colegiada");
    // Préstamo de una sala fija.
    const fija = fijarSala(sala(), "gin");
    const prestamo: ExcepcionSala = {
      id: "e4",
      salaId: "s1",
      fecha: LUNES,
      turno: "vespertino",
      asignacion: "servicio",
      servicioHospitalId: "cg",
      motivo: "Préstamo",
    };
    expect(duenoDelTramo(fija, LUNES, "vespertino", [prestamo])).toMatchObject({
      asignacion: "servicio",
      servicioHospitalId: "cg",
      ofrecido: false,
    });
  });

  it("el rango: salas × días × turnos, en orden de sala", () => {
    const t = tramosDelRango(
      [sala({ id: "b", orden: 2 }), sala({ id: "a", orden: 1 })],
      LUNES,
      DOMINGO,
    );
    expect(t).toHaveLength(2 * 7 * 3);
    expect(t.slice(0, 4).map((x) => `${x.salaId}${x.turno[0]}`)).toEqual(["am", "av", "an", "bm"]);
  });
});

describe("lo que se ve", () => {
  it("dueño del tramo", () => {
    expect(
      etiquetaTramo(
        { asignacion: "servicio", servicioHospitalId: "ort", ofrecido: false },
        SERVICIOS,
      ),
    ).toEqual({
      titulo: "Traumatología y Ortopedia",
      nota: "No se ofrece",
    });
    expect(
      etiquetaTramo(
        { asignacion: "colegiada", servicioHospitalId: null, ofrecido: false },
        SERVICIOS,
      ).titulo,
    ).toBe("Colegiada");
    expect(
      etiquetaTramo({ asignacion: "cerrada", servicioHospitalId: null, ofrecido: false }, SERVICIOS)
        .titulo,
    ).toBe("Cerrada");
  });

  it("el hueco libre para quien mira", () => {
    const deOrt = { asignacion: "servicio" as const, servicioHospitalId: "ort", ofrecido: true };
    expect(etiquetaHueco(deOrt, "ort", SERVICIOS)).toBe("Libre");
    expect(etiquetaHueco(deOrt, "gin", SERVICIOS)).toBe("Disponible");
    expect(etiquetaHueco({ ...deOrt, ofrecido: false }, "gin", SERVICIOS)).toBe("Solo ORT");
    expect(
      etiquetaHueco(
        { asignacion: "colegiada", servicioHospitalId: null, ofrecido: false },
        null,
        SERVICIOS,
      ),
    ).toBe("Libre");
    expect(
      etiquetaHueco(
        { asignacion: "sin_turno", servicioHospitalId: null, ofrecido: false },
        null,
        SERVICIOS,
      ),
    ).toBeNull();
  });
});

describe("reglas de la sala (espejo de app.fn_guardar_sala)", () => {
  it("una sala nueva: «Sala N», colegiada para todos", () => {
    expect(nombreSalaNueva([{ nombre: "Sala 1" }, { nombre: "Quirófano 2" }])).toBe("Sala 3");
    expect(nombreSalaNueva([{ nombre: "Sala 2" }])).toBe("Sala 3");
    expect(nombreSalaNueva([])).toBe("Sala 1");
    expect(semanaDeSalaNueva()).toHaveLength(21);
  });

  it("volverse fija llena la semana tipo y apaga los huecos; cambiar de servicio no", () => {
    const f = fijarSala(sala(), "gin");
    expect(
      f.semana.every((c) => c.asignacion === "servicio" && c.servicioHospitalId === "gin"),
    ).toBe(true);
    expect(f.semana).toHaveLength(21);
    expect(f.ofreceHuecos).toBe(false);
    const otra = fijarSala({ ...f, ofreceHuecos: true }, "ort");
    expect(otra.ofreceHuecos).toBe(true);
    expect(otra.semana.every((c) => c.servicioHospitalId === "ort")).toBe(true);
  });

  it("dejar de ser fija: la semana se queda; en lista, el servicio entra", () => {
    const f = fijarSala(sala({ admite: "lista", permitidos: ["oft"] }), "gin");
    const suelta = soltarSalaFija(f);
    expect(suelta.fija).toBeNull();
    expect(suelta.permitidos).toEqual(["oft", "gin"]);
    expect(suelta.semana).toEqual(f.semana);
  });

  it("pasar a lista: entran los que tienen casillas", () => {
    const s = conCasillas(sala(), [servicio(1, "matutino", "oft"), servicio(2, "matutino", "orl")]);
    expect(pasarALista(s).permitidos).toEqual(["oft", "orl"]);
  });

  it("la lista se respeta y quitar uno pasa sus casillas a colegiada", () => {
    const s = pasarALista(
      conCasillas(sala(), [
        servicio(1, "matutino", "oft"),
        servicio(2, "matutino", "orl"),
        servicio(2, "nocturno", "orl"),
      ]),
    );
    expect(admiteServicio(s, "oft")).toBe(true);
    expect(admiteServicio(s, "cg")).toBe(false);
    const { sala: sin, casillas } = quitarPermitido(s, "orl");
    expect(casillas).toBe(1); // el nocturno no lo opera
    expect(sin.permitidos).toEqual(["oft"]);
    expect(sin.semana.filter((c) => c.servicioHospitalId === "orl")).toHaveLength(0);
    expect(duenoDelTramo(sin, "2026-12-15", "matutino").asignacion).toBe("colegiada");
    expect(admiteServicio(fijarSala(s, "gin"), "oft")).toBe(false);
    expect(admiteServicio(sala(), "cg")).toBe(true);
  });

  it("resumen de una línea", () => {
    expect(resumenSala(fijarSala(sala(), "ort"), SERVICIOS)).toBe("Fija · ORT");
    expect(resumenSala({ ...fijarSala(sala(), "gin"), ofreceHuecos: true }, SERVICIOS)).toBe(
      "Fija · GIN · ofrece huecos",
    );
    expect(resumenSala(sala(), SERVICIOS)).toBe("Colegiada · todos");
    expect(
      resumenSala(
        pasarALista(
          conCasillas(sala(), [servicio(1, "matutino", "oft"), servicio(2, "matutino", "orl")]),
        ),
        SERVICIOS,
      ),
    ).toBe("OFT, ORL y colegiada");
    expect(resumenSala(sala({ admite: "lista" }), SERVICIOS)).toBe("Sin servicios elegidos");
    expect(
      resumenSala(
        { ...conCasillas(sala(), [servicio(1, "matutino", "ort")]), ofreceHuecos: false },
        SERVICIOS,
      ),
    ).toBe("ORT y colegiada · todos · no se ofrece");
    expect(resumenSala(sala({ turnos: [] }), SERVICIOS)).toBe("Sin turnos");
  });
});

describe("lectura de la base", () => {
  it("convierte la sala y la excepción", () => {
    const s = salaDeLaBase({
      id: "s1",
      nombre: "Sala 1",
      orden: 1,
      fija: null,
      admite: "todos",
      permitidos: [],
      ofrece_huecos: true,
      turnos: ["matutino"],
      opera_fin_de_semana: false,
      version: 3,
      semana: [{ dia: 1, turno: "matutino", asignacion: "servicio", servicio_hospital_id: "ort" }],
    });
    expect(s).toMatchObject({ ofreceHuecos: true, operaFinDeSemana: false, version: 3 });
    expect(s.semana[0]).toEqual(servicio(1, "matutino", "ort"));
    expect(
      excepcionDeLaBase({
        id: "e",
        sala_id: "s1",
        fecha: LUNES,
        turno: null,
        asignacion: "cerrada",
        servicio_hospital_id: null,
        motivo: "x",
      }),
    ).toMatchObject({ salaId: "s1", turno: null, asignacion: "cerrada" });
  });
});
