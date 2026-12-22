import { describe, expect, it } from "vitest";
import { aMinutos, HORARIO_DE_FABRICA } from "@/lib/dominio/quirofano/mesa/horario";
import type {
  CirugiaMesa,
  EspacioMesa,
  ItemCola,
  LecturaMesa,
  ProtocoloMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  avisosNaranjas,
  colaPara,
  encaje,
  faltaDe,
  libresDelDia,
  puedeApartarEn,
  semanasDelMes,
  textoEncaje,
  turnoVacio,
} from "./logica";

const PROTOCOLO: ProtocoloMesa = {
  completo: true,
  falta: [],
  vpo: true,
  vpa: true,
  labs: true,
  editable: true,
  donadores: 0,
  material: "no_requiere",
};

function cirugia(sh: string, dur: number, espacio: number, inicio: number): CirugiaMesa {
  return {
    programacionId: `p-${sh}-${espacio}`,
    version: 1,
    ref: { tipo: "pendiente", id: `r-${espacio}` },
    servicioHospitalId: sh,
    paciente: { nombre: null, iniciales: "AB", edad: 30, nss: null },
    codigo: null,
    complemento: "",
    cirujano: null,
    duracionMin: dur,
    inicio: "",
    fin: "",
    inicioMin: inicio,
    finMin: inicio + dur,
    estado: "apartado",
    origen: "apartado",
    aceptacion: null,
    porAutorizar: null,
    forzada: false,
    horaFija: false,
    turnoCompleto: false,
    protocolo: PROTOCOLO,
    pediatrico: false,
    avisos: [],
    cedidaA: null,
    salaId: "s2",
    fecha: "2027-01-11",
    turno: "matutino",
    espacio,
  };
}

const vacio = (espacio: number, extra = false): EspacioMesa => ({
  espacio,
  extra,
  cirugia: null,
  bloqueo: null,
  inicioMin: null,
  finMin: null,
});

function turno(espacios: EspacioMesa[], extra: Partial<TurnoMesa> = {}): TurnoMesa {
  return {
    salaId: "s2",
    fecha: "2027-01-11",
    turno: "matutino",
    jornada: "entre_semana",
    abierto: true,
    soloServicioHospitalId: null,
    permitidos: null,
    horario: aMinutos(HORARIO_DE_FABRICA.matutino),
    espacios,
    extraLibre: null,
    turnoCompleto: false,
    quedanMin: 330,
    ...extra,
  };
}

function lectura(turnos: TurnoMesa[], extra: Partial<LecturaMesa> = {}): LecturaMesa {
  return {
    lunes: "2027-01-11",
    dias: [
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
      "2027-01-17",
    ],
    fase: "carga",
    ciclo: {
      id: "c",
      version: 1,
      juntaEn: "2027-01-07T18:00:00Z",
      limiteEn: "2027-01-07T21:00:00Z",
      cerradaEn: null,
      desde: "2027-01-11",
      hasta: "2027-01-17",
    },
    rol: "jefe",
    miServicioHospitalId: "uro",
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180 },
    salas: [{ id: "s2", nombre: "Sala 2", orden: 2 }],
    turnos,
    servicios: [],
    fueraDeTurno: [],
    peticiones: [],
    porAutorizar: 0,
    presentes: 0,
    generadoEn: "2027-01-05T15:00:00Z",
    ...extra,
  };
}

function item(id: string, extra: Partial<ItemCola> = {}): ItemCola {
  return {
    ref: { tipo: "pendiente", id },
    version: 1,
    servicioHospitalId: "uro",
    paciente: { nombre: null, iniciales: "PF", edad: 40, nss: null },
    codigo: "55.04",
    complemento: "",
    cirujano: null,
    duracionMin: 90,
    duracionSugeridaMin: 120,
    protocolo: PROTOCOLO,
    pediatrico: false,
    urgente: false,
    adelantada: false,
    esperaDias: 0,
    subidaEn: "2027-01-01T10:00:00Z",
    ...extra,
  };
}

describe("mesa en el teléfono · qué cabe", () => {
  it("espacio 1 de un matutino vacío: 08:00–09:29 para 90 min", () => {
    const t = turno([vacio(1), vacio(2)]);
    const x = encaje(t, 2, { espacio: 1 }, 90);
    expect(x.cabe).toBe(true);
    expect(textoEncaje(x)).toBe("Cabe · 08:00–09:29");
  });

  it("espacio 2 con el 1 vacío empieza en el «2.º no antes de»", () => {
    const x = encaje(turno([vacio(1), vacio(2)]), 2, { espacio: 2 }, 120);
    expect(textoEncaje(x)).toBe("Cabe · 10:00–11:59");
  });

  it("no cabe si se pasa del fin aprovechable (caso 5 de la especificación)", () => {
    const t = turno([vacio(1), { ...vacio(2), cirugia: cirugia("cg", 120, 2, 600) }]);
    const x = encaje(t, 2, { espacio: 1 }, 240);
    expect(x.cabe).toBe(false);
    expect(textoEncaje(x)).toBe("No cabe · terminaría 13:59");
  });

  it("turno completo solo con el turno vacío", () => {
    expect(turnoVacio(turno([vacio(1), vacio(2)]))).toBe(true);
    expect(turnoVacio(turno([{ ...vacio(1), cirugia: cirugia("cg", 60, 1, 480) }, vacio(2)]))).toBe(
      false,
    );
    const x = encaje(turno([vacio(1), vacio(2)]), 2, { completo: true }, 300);
    expect(textoEncaje(x)).toBe("Cabe · 08:00–12:59");
  });
});

describe("mesa en el teléfono · dónde se puede tocar «+»", () => {
  const t = turno([vacio(1), vacio(2)]);
  it("el jefe en la carga, en un turno abierto del ciclo", () => {
    expect(puedeApartarEn(lectura([t]), t, "2027-01-05")).toBe(true);
  });
  it("no en la junta, ni en días pasados, ni si los chips de la sala no lo admiten", () => {
    expect(puedeApartarEn(lectura([t], { fase: "en_sesion" }), t, "2027-01-05")).toBe(false);
    expect(puedeApartarEn(lectura([t]), t, "2027-01-12")).toBe(false);
    const lista = { ...t, permitidos: ["cg"] };
    expect(puedeApartarEn(lectura([lista]), lista, "2027-01-05")).toBe(false);
  });
  it("apoyo y lector nunca", () => {
    expect(puedeApartarEn(lectura([t], { rol: "apoyo" }), t, "2027-01-05")).toBe(false);
    expect(puedeApartarEn(lectura([t], { rol: "lector" }), t, "2027-01-05")).toBe(false);
  });
  it("1186: la sala fija de otro servicio ya no lo cierra; mandan los chips (Todos)", () => {
    const fija = { ...t, soloServicioHospitalId: "cg" };
    expect(puedeApartarEn(lectura([fija]), fija, "2027-01-05")).toBe(true);
    const fijaSoloCg = { ...fija, permitidos: ["cg"] };
    expect(puedeApartarEn(lectura([fijaSoloCg]), fijaSoloCg, "2027-01-05")).toBe(false);
  });
  it("S4: ya no hay «propio tramo»; la sala propia del jefe se programa en Mi servicio", () => {
    const suya = { ...t, soloServicioHospitalId: "uro", permitidos: ["uro"], propiaDe: "uro" };
    expect(puedeApartarEn(lectura([suya], { fase: "por_abrir" }), suya, "2027-01-05", 1)).toBe(
      false,
    );
    expect(puedeApartarEn(lectura([suya]), suya, "2027-01-05", 1)).toBe(false);
  });
  it("S4: de una sala propia ajena solo lo prestado (aunque los chips no lo admitan)", () => {
    const prestado = {
      ...vacio(2),
      prestamo: { id: "k", servicioHospitalId: "cg", completo: false, tomado: false },
    };
    const propia = {
      ...turno([vacio(1), prestado]),
      permitidos: ["cg"],
      propiaDe: "cg",
      prestados: [{ espacio: 2, completo: false, tomado: false }],
    };
    expect(puedeApartarEn(lectura([propia]), propia, "2027-01-05", 1)).toBe(false);
    expect(puedeApartarEn(lectura([propia]), propia, "2027-01-05", 2)).toBe(true);
    // Junta abierta: el jefe, congelado; el moderador, sí.
    expect(puedeApartarEn(lectura([propia], { fase: "en_sesion" }), propia, "2027-01-05", 2)).toBe(
      false,
    );
    expect(
      puedeApartarEn(
        lectura([propia], { fase: "en_sesion", rol: "moderador" }),
        propia,
        "2027-01-05",
        2,
      ),
    ).toBe(true);
    // La cola del moderador para ese espacio: no la del dueño.
    const cola = [item("a", { servicioHospitalId: "cg" }), item("b")];
    const mod = lectura([propia], { rol: "moderador" });
    expect(colaPara(mod, cola, propia, 2).map((i) => i.ref.id)).toEqual(["b"]);
    expect(colaPara(mod, cola, propia, 1)).toEqual([]);
  });
  it("S4: lo ofrecido, solo con la junta iniciada", () => {
    const ofrece = { ...t, permitidos: ["cg"], propiaDe: "cg", ofrecido: true };
    expect(puedeApartarEn(lectura([ofrece]), ofrece, "2027-01-05", 1)).toBe(false);
    const abierto = { ...ofrece, ofrecidoAbierto: true };
    expect(puedeApartarEn(lectura([abierto], { fase: "cerrada" }), abierto, "2027-01-05", 1)).toBe(
      true,
    );
  });
});

describe("mesa en el teléfono · cuentas", () => {
  it("libres del día: base vacíos más el extra que se ofrece; turno cerrado no cuenta", () => {
    const a = turno([{ ...vacio(1), cirugia: cirugia("cg", 60, 1, 480) }, vacio(2)]);
    const b = turno([vacio(1), vacio(2)], { turno: "vespertino", abierto: false });
    expect(libresDelDia(lectura([a, b]), "2027-01-11")).toBe(1);
  });
  it("la cola del jefe es solo la suya; el moderador ve lo que la sala admite", () => {
    const cola = [item("a"), item("b", { servicioHospitalId: "cg" })];
    expect(colaPara(lectura([]), cola, null).map((i) => i.ref.id)).toEqual(["a"]);
    const t = turno([vacio(1)], { permitidos: ["cg"] });
    const mod = lectura([], { rol: "moderador", miServicioHospitalId: null });
    expect(colaPara(mod, cola, t).map((i) => i.ref.id)).toEqual(["b"]);
  });
  it("falta y avisos naranjas", () => {
    expect(faltaDe(item("a"))).toBeNull();
    expect(
      faltaDe(item("a", { protocolo: { ...PROTOCOLO, completo: false, falta: ["VPO"] } })),
    ).toBe("Falta: VPO");
    const c = { ...cirugia("uro", 60, 1, 480), forzada: true };
    expect(avisosNaranjas(c)).toEqual(["Puede no caber en el turno"]);
  });
  it("el mes en semanas de lunes a domingo", () => {
    const s = semanasDelMes("2027-02-01");
    expect(s[0][0]).toBe("2027-02-01");
    expect(s.flat().filter(Boolean)).toHaveLength(28);
    expect(s.every((w) => w.length === 7)).toBe(true);
  });
});
