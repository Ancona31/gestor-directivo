import { describe, expect, it } from "vitest";
import { horasDelTurno, hhmm, textoHoras } from "../mesa/cadena";
import { espacioExtra } from "../mesa/extra";
import { HORARIO_DE_FABRICA, aMinutos } from "../mesa/horario";
import { cabe, conNueva, quedanMin, textoNoCabe } from "../mesa/suma";
import { lugarBd } from "../lugar";
import type { Turno } from "../mesa/tipos";
import { CASOS_MS } from "./casos";
import { estadoChip, nombreCorto, textoChip } from "./chip";
import {
  apilar,
  cambiarIdEnPila,
  completarPaso,
  idCreado,
  inverso,
  MAX_DESHACER,
  pasosQueSePueden,
  type PasoDeshacer,
} from "./deshacer";
import { destinosDeTurno, destinosValidos } from "./destinos";
import { textoColocada, textoMarca, textoSubida } from "./fechas";
import { claveDestino, filasMs, type FilaMs } from "./filas";
import { estadoOfrecido } from "./ofrecido";
import {
  AVISO_JUNTA_MS,
  congeladoEnMiServicio,
  estadoPrestamo,
  juntaAbierta,
  pasoPrestar,
  pasoRecuperar,
  puedePrestar,
  puedeRecuperar,
  textoPrestamo,
} from "./prestamos";
import { horasTrasOrden, ordenTrasSoltar } from "./reordenar";
import { esPropia, etiquetaSala, propiaDe } from "./sala-propia";
import type { CirugiaMs, LecturaMiServicio, PrestamoMs, TurnoMs } from "./tipos";

const H = aMinutos(HORARIO_DE_FABRICA.matutino);
const N = 2;
const UMBRAL = 180;
const REGLAS = { espaciosPorTurno: N, extraSiSobranMin: UMBRAL, tiempoSalaMin: 120 };

const cirugia = (
  id: string,
  espacio: number,
  dur: number,
  extra: Partial<CirugiaMs> = {},
): CirugiaMs =>
  ({
    programacionId: id,
    version: 1,
    ref: { tipo: "cirugia", id: `cx-${id}` },
    servicioHospitalId: "tyo",
    paciente: { nombre: "Juan Pérez López", iniciales: "J.P.L.", edad: 40, nss: null },
    codigo: "47.09",
    complemento: "Apendicectomía laparoscópica ficticia",
    cirujano: null,
    duracionMin: dur,
    inicio: "",
    fin: "",
    inicioMin: 480,
    finMin: 480 + dur,
    estado: "confirmado",
    origen: "mi_servicio",
    aceptacion: null,
    porAutorizar: null,
    forzada: false,
    horaFija: false,
    turnoCompleto: false,
    protocolo: {
      completo: true,
      falta: [],
      vpo: true,
      vpa: true,
      labs: true,
      editable: false,
      donadores: 0,
      material: "no_requiere",
    },
    pediatrico: false,
    avisos: [],
    cedidaA: null,
    salaId: "s1",
    fecha: "2027-01-04",
    turno: "matutino",
    espacio,
    cirugiaId: `cx-${id}`,
    estadoChip: "programada",
    origenCola: "externa",
    cama: null,
    subidaEn: null,
    colocadaEn: null,
    colocadaPor: null,
    sinCodigo: false,
    protocoloIncompleto: [],
    hojaImpresa: false,
    publicada: false,
    ...extra,
  }) as CirugiaMs;

const prestamo = (espacio: number, extra: Partial<PrestamoMs> = {}): PrestamoMs => ({
  id: `k${espacio}`,
  version: 1,
  salaId: "s1",
  fecha: "2027-01-04",
  turno: "matutino",
  espacio,
  turnoCompleto: false,
  prestadoEn: "2027-01-01T10:00:00Z",
  prestadoPor: "Jefa",
  tomado: null,
  ...extra,
});

function turno(espacios: TurnoMs["espacios"], extra: Partial<TurnoMs> = {}): TurnoMs {
  return {
    salaId: "s1",
    fecha: "2027-01-04",
    turno: "matutino" as Turno,
    jornada: "entre_semana",
    abierto: true,
    soloServicioHospitalId: "tyo",
    permitidos: ["tyo"],
    horario: H,
    espacios,
    extraLibre: null,
    turnoCompleto: false,
    quedanMin: 330,
    noRealizadas: [],
    ofrece: false,
    ...extra,
  };
}
const esp = (espacio: number, c: CirugiaMs | null = null, p: PrestamoMs | null = null) => ({
  espacio,
  extra: espacio > N,
  cirugia: c,
  prestamo: p,
  bloqueo: null,
  inicioMin: null,
  finMin: null,
});

describe("Casos M1–M16 (miservicio-decisiones §4.1)", () => {
  for (const caso of CASOS_MS.filter((c) => !c.soloBase)) {
    it(`${caso.id}: ${caso.titulo}`, () => {
      const filas = caso.filas;
      if (caso.orden) {
        const horas = horasTrasOrden(H, filas, N, caso.orden);
        for (const [id, texto] of Object.entries(caso.esperado.horas ?? {})) {
          const x = horas.get(id)!;
          expect(textoHoras(x.inicio, x.fin)).toBe(texto);
        }
        return;
      }
      if (caso.nueva) {
        const nueva =
          "completo" in caso.nueva ? { completo: true as const } : { espacio: caso.nueva.espacio };
        const r = cabe(H, filas, N, nueva, caso.nueva.duracionMin);
        if (caso.esperado.cabe !== undefined) expect(r.cabe).toBe(caso.esperado.cabe);
        if (caso.esperado.mensaje) expect(textoNoCabe(H, r.terminaMin)).toBe(caso.esperado.mensaje);
        const horas = horasDelTurno(H, conNueva(filas, nueva, caso.nueva.duracionMin), N);
        for (const [e, texto] of Object.entries(caso.esperado.horas ?? {})) {
          const x = horas.get(Number(e))!;
          expect(textoHoras(x.inicio, x.fin)).toBe(texto);
        }
      } else {
        const horas = horasDelTurno(H, filas, N);
        for (const [e, texto] of Object.entries(caso.esperado.horas ?? {})) {
          const x = horas.get(Number(e))!;
          expect(textoHoras(x.inicio, x.fin)).toBe(texto);
        }
      }
      if (caso.esperado.extra !== undefined)
        expect(espacioExtra(H, filas, N, UMBRAL)).toBe(caso.esperado.extra);
      if (caso.esperado.quedan !== undefined)
        expect(quedanMin(H, filas)).toBe(caso.esperado.quedan);
      if (caso.esperado.prestables !== undefined) {
        const t = turno(
          [1, 2].map((e) => {
            const fila = filas.find((x) => x.espacio === e);
            if (!fila) return esp(e);
            return fila.prestamo
              ? esp(e, null, prestamo(e, { turnoCompleto: fila.turnoCompleto }))
              : esp(e, cirugia(`c${e}`, e, fila.duracionMin));
          }),
          { turnoCompleto: filas.some((x) => x.turnoCompleto) },
        );
        expect(prestables(t)).toEqual(caso.esperado.prestables);
      }
    });
  }
  it("M13: el extra empieza a las 10:00", () => {
    const filas: FilaMs[] = CASOS_MS.find((c) => c.id === "M13")!.filas;
    const horas = horasDelTurno(H, filas, N);
    expect(hhmm(horas.get(2)!.fin)).toBe("10:00");
  });
});

describe("Sala propia", () => {
  it("lista de uno: propia; «Todos» o varios: colegiada", () => {
    expect(propiaDe({ admite: "lista", permitidos: ["tyo"] })).toBe("tyo");
    expect(propiaDe({ admite: "lista", permitidos: ["tyo", "tyo"] })).toBe("tyo");
    expect(propiaDe({ admite: "lista", permitidos: ["cg", "uro", "gyo"] })).toBeNull();
    expect(propiaDe({ admite: "todos", permitidos: ["tyo"] })).toBeNull();
    expect(esPropia({ admite: "lista", permitidos: ["uro"] }, "uro")).toBe(true);
    const abrev = (id: string) => id.toUpperCase();
    expect(etiquetaSala({ admite: "lista", permitidos: ["tyo"] }, abrev)).toBe(
      "Sala propia de TYO: se programa directo en Mi servicio",
    );
    expect(etiquetaSala({ admite: "todos", permitidos: [] }, abrev)).toBe(
      "Sala de la colegiada: se reparte en la mesa",
    );
  });
});

describe("Destinos válidos", () => {
  const lectura = (turnos: TurnoMs[]): LecturaMiServicio =>
    ({ hoy: "2027-01-01", reglas: { ...REGLAS }, turnos }) as unknown as LecturaMiServicio;
  it("libre, no cabe, prestado y el extra", () => {
    const t = turno([esp(1, cirugia("a", 1, 150)), esp(2)]);
    const d = destinosDeTurno(t, lectura([t]), 90, "espacio");
    expect(d.get(claveDestino("s1", "2027-01-04", "matutino", 2))).toEqual({ ok: true });
    const d2 = destinosDeTurno(t, lectura([t]), 200, "espacio");
    expect(d2.get(claveDestino("s1", "2027-01-04", "matutino", 2))).toEqual({
      ok: false,
      motivo: "No cabe: terminaría a las 13:49",
    });
    const tp = turno([esp(1, cirugia("a", 1, 150)), esp(2, null, prestamo(2))]);
    expect(
      destinosDeTurno(tp, lectura([tp]), 60, "espacio").get(
        claveDestino("s1", "2027-01-04", "matutino", 2),
      ),
    ).toEqual({
      ok: false,
      motivo: "Prestado",
    });
    const te = turno([esp(1, cirugia("a", 1, 60)), esp(2, cirugia("b", 2, 60))]);
    expect(
      destinosDeTurno(te, lectura([te]), 60, "espacio").get(
        claveDestino("s1", "2027-01-04", "matutino", 3),
      ),
    ).toEqual({
      ok: true,
    });
  });
  it("turno completo solo con el turno vacío; día pasado; sala cerrada; mover excluye la propia", () => {
    const vacio = turno([esp(1), esp(2)]);
    expect(
      destinosDeTurno(vacio, lectura([vacio]), 300, "completo").get(
        claveDestino("s1", "2027-01-04", "matutino", 1),
      ),
    ).toEqual({ ok: true });
    const lleno = turno([esp(1, cirugia("a", 1, 60)), esp(2)]);
    expect(
      destinosDeTurno(lleno, lectura([lleno]), 60, "completo").get(
        claveDestino("s1", "2027-01-04", "matutino", 2),
      ),
    ).toEqual({ ok: false, motivo: "Solo con el turno vacío" });
    expect(
      destinosDeTurno(lleno, lectura([lleno]), 60, "completo", "a").get(
        claveDestino("s1", "2027-01-04", "matutino", 1),
      ),
    ).toEqual({ ok: true });
    const pasado = turno([esp(1), esp(2)], { fecha: "2026-12-01" });
    expect(
      destinosDeTurno(pasado, lectura([pasado]), 60, "espacio").get(
        claveDestino("s1", "2026-12-01", "matutino", 1),
      ),
    ).toEqual({ ok: false, motivo: "Día pasado" });
    const cerrado = turno([esp(1), esp(2)], { abierto: false, cerrado: true });
    expect(
      destinosDeTurno(cerrado, lectura([cerrado]), 60, "espacio").get(
        claveDestino("s1", "2027-01-04", "matutino", 1),
      ),
    ).toEqual({ ok: false, motivo: "Sala cerrada ese día" });
    expect(destinosValidos(lectura([vacio, lleno]), 60, "espacio").size).toBeGreaterThan(0);
  });
});

describe("Reordenar", () => {
  it("el chip soltado ocupa el espacio destino; los demás conservan su orden", () => {
    const t = turno([
      esp(1, cirugia("a", 1, 150)),
      esp(2, cirugia("b", 2, 90)),
      esp(3, cirugia("c", 3, 30)),
    ]);
    expect(ordenTrasSoltar(t, "b", 1)).toEqual(["b", "a", "c"]);
    expect(ordenTrasSoltar(t, "a", 3)).toEqual(["b", "c", "a"]);
    expect(ordenTrasSoltar(t, "zz", 1)).toEqual(["a", "b", "c"]);
  });
  it("los préstamos conservan su espacio y la hora fija no tocada no se mueve", () => {
    const filas: FilaMs[] = [
      {
        id: "f",
        espacio: 1,
        duracionMin: 30,
        turnoCompleto: false,
        horaFija: true,
        inicioMin: 540,
        finMin: 570,
      },
      { id: "x", espacio: 2, duracionMin: 30, turnoCompleto: false, horaFija: false },
      { id: "y", espacio: 3, duracionMin: 30, turnoCompleto: false, horaFija: false },
    ];
    const h = horasTrasOrden(H, filas, N, ["f", "y", "x"]);
    expect(textoHoras(h.get("f")!.inicio, h.get("f")!.fin)).toBe("09:00–09:29");
    expect(textoHoras(h.get("y")!.inicio, h.get("y")!.fin)).toBe("09:30–09:59");
    expect(textoHoras(h.get("x")!.inicio, h.get("x")!.fin)).toBe("10:00–10:29");
    const conPrestamo: FilaMs[] = [
      { id: "a", espacio: 1, duracionMin: 60, turnoCompleto: false, horaFija: false },
      { espacio: 2, duracionMin: 120, turnoCompleto: false, horaFija: false, prestamo: true },
      { id: "b", espacio: 3, duracionMin: 30, turnoCompleto: false, horaFija: false },
    ];
    const h2 = horasTrasOrden(H, conPrestamo, N, ["b", "a"]);
    expect(textoHoras(h2.get("b")!.inicio, h2.get("b")!.fin)).toBe("08:00–08:29");
    expect(textoHoras(h2.get("a")!.inicio, h2.get("a")!.fin)).toBe("10:30–11:29");
  });
});

/** Los espacios del turno que se pueden prestar. */
function prestables(t: TurnoMs): number[] {
  return [1, 2].filter((e) => puedePrestar(t, "carga", e, REGLAS) === null);
}

describe("Préstamos", () => {
  it("cualquiera de los espacios, el 1 o el 2; turno completo solo vacío; junta abierta no", () => {
    expect(prestables(turno([esp(1), esp(2)]))).toEqual([1, 2]);
    expect(prestables(turno([esp(1, null, prestamo(1)), esp(2)]))).toEqual([2]);
    expect(prestables(turno([esp(1), esp(2, null, prestamo(2))]))).toEqual([1]);
    expect(prestables(turno([esp(1), esp(2, cirugia("a", 2, 60))]))).toEqual([1]);
    expect(prestables(turno([esp(1, cirugia("a", 1, 60)), esp(2, null, prestamo(2))]))).toEqual([]);
    const vacio = turno([esp(1), esp(2)]);
    expect(puedePrestar(vacio, "carga", 3, REGLAS)).toBe("Solo se prestan los espacios del turno");
    expect(puedePrestar(turno([esp(1, null, prestamo(1)), esp(2)]), "carga", 1, REGLAS)).toBe(
      "Ese espacio ya está ocupado",
    );
    expect(puedePrestar(vacio, "carga", "completo")).toBeNull();
    expect(puedePrestar(turno([esp(1, cirugia("a", 1, 60)), esp(2)]), "carga", "completo")).toBe(
      "Solo con el turno vacío",
    );
    expect(puedePrestar(vacio, "en_sesion", 1)).toMatch(/^Junta abierta/);
    expect(puedePrestar(turno([esp(1, cirugia("a", 1, 300)), esp(2)]), "carga", 2, REGLAS)).toBe(
      "No cabe: terminaría a las 14:59",
    );
    expect(puedeRecuperar({ tomado: null }, "carga")).toBeNull();
    expect(puedeRecuperar({ tomado: {} }, "carga")).toBe("Ya lo apartó otro servicio");
    expect(puedeRecuperar({ tomado: null }, "congelada")).toMatch(/^Junta abierta/);
  });
  it("las filas cuentan el préstamo libre como tiempo de sala", () => {
    const t = turno([esp(1, cirugia("a", 1, 60)), esp(2, null, prestamo(2))]);
    expect(filasMs(t, 120).map((f) => [f.espacio, f.duracionMin])).toEqual([
      [1, 60],
      [2, 120],
    ]);
    expect(quedanMin(H, filasMs(t, 120))).toBe(150);
  });
});

describe("Ofrecido", () => {
  it("candado antes de la junta, moderador en junta, extemporáneo después", () => {
    expect(estadoOfrecido({ ofreceLibres: false }, "en_sesion", true)).toBe("no");
    expect(estadoOfrecido({ ofreceLibres: true }, "en_sesion", false)).toBe("no");
    expect(estadoOfrecido({ ofreceLibres: true }, "carga", true)).toBe("candado");
    expect(estadoOfrecido({ ofreceLibres: true }, "por_abrir", true)).toBe("candado");
    expect(estadoOfrecido({ ofreceLibres: true }, "en_sesion", true)).toBe("moderador");
    expect(estadoOfrecido({ ofreceLibres: true }, "congelada", true)).toBe("moderador");
    expect(estadoOfrecido({ ofreceLibres: true }, "cerrada", true)).toBe("extemporaneo");
  });
});

describe("Deshacer", () => {
  const lugar = { salaId: "s1", fecha: "2027-01-04", turno: "matutino" as Turno, espacio: 1 };
  it("una recién programada para hoy se ofrece solo mientras sale su aviso", () => {
    const paso = (fecha: string): PasoDeshacer => ({
      tipo: "programar",
      programacionId: fecha,
      ref: { tipo: "cirugia", id: "c" },
      lugar: { salaId: "s", fecha, turno: "matutino", espacio: 1, completo: false },
      duracionMin: 60,
    });
    const pila = [paso("2027-01-12"), paso("2027-01-11")];
    expect(pasosQueSePueden(pila, "2027-01-11", true)).toBe(pila);
    expect(pasosQueSePueden(pila, "2027-01-11", false)).toEqual([pila[0]]);
  });
  it("cada paso tiene su inverso", () => {
    const ref = { tipo: "cirugia" as const, id: "c1" };
    const enLaBase = lugarBd(lugar);
    expect(
      inverso({ tipo: "programar", programacionId: "p", ref, lugar, duracionMin: 60 }),
    ).toEqual({
      op: "desprogramar",
      programacionId: "p",
      visto: { lugar: enLaBase },
    });
    expect(
      inverso({ tipo: "desprogramar", programacionId: "p", ref, lugar, duracionMin: 60 }),
    ).toEqual({
      op: "programar",
      ref,
      lugar,
      duracionMin: 60,
      visto: { lugar: null },
    });
    expect(
      inverso({
        tipo: "mover",
        programacionId: "p",
        desde: lugar,
        hacia: { ...lugar, espacio: 2 },
      }),
    ).toEqual({
      op: "mover",
      programacionId: "p",
      lugar,
      visto: { lugar: { ...enLaBase, espacio: 2 } },
    });
    expect(
      inverso({
        tipo: "ordenar",
        salaId: "s1",
        fecha: "2027-01-04",
        turno: "matutino",
        antes: ["a", "b"],
        despues: ["b", "a"],
      }),
    ).toEqual({
      op: "ordenarTurno",
      salaId: "s1",
      fecha: "2027-01-04",
      turno: "matutino",
      orden: ["a", "b"],
      visto: ["b", "a"],
    });
    expect(
      inverso({
        tipo: "prestar",
        prestamoId: "k",
        salaId: "s1",
        fecha: "2027-01-04",
        turno: "matutino",
        espacio: 1,
        completo: false,
      }),
    ).toEqual({ op: "recuperar", prestamoId: "k" });
    expect(
      inverso({
        tipo: "recuperar",
        prestamoId: "k",
        salaId: "s1",
        fecha: "2027-01-04",
        turno: "matutino",
        espacio: 1,
        completo: true,
      }),
    ).toEqual({
      op: "prestar",
      salaId: "s1",
      fecha: "2027-01-04",
      turno: "matutino",
      espacio: 1,
      completo: true,
    });
  });
  it("la pila guarda los últimos 10", () => {
    let pila: PasoDeshacer[] = [];
    for (let i = 0; i < 12; i++)
      pila = apilar(pila, {
        tipo: "prestar",
        prestamoId: `k${i}`,
        salaId: "s",
        fecha: "f",
        turno: "matutino",
        espacio: 1,
        completo: false,
      });
    expect(pila).toHaveLength(MAX_DESHACER);
    expect(pila[0]).toMatchObject({ prestamoId: "k2" });
  });
});

describe("Fechas y chip", () => {
  it("«mar 22 · 18:10» en la zona de la unidad", () => {
    expect(textoMarca("2026-12-23T00:10:00Z", "America/Mexico_City")).toBe("mar 22 · 18:10");
    expect(textoMarca(null, "America/Mexico_City")).toBe("");
    expect(textoMarca("no es fecha", "America/Mexico_City")).toBe("");
    expect(textoSubida("2026-12-23T00:10:00Z", "America/Mexico_City")).toBe(
      "Subida mar 22 · 18:10",
    );
    expect(textoColocada("2026-12-23T00:10:00Z", "Dra. Prueba", "America/Mexico_City")).toBe(
      "Programada mar 22 · 18:10 por Dra. Prueba",
    );
  });
  it("textos del chip y su estado", () => {
    const c = cirugia("a", 1, 90);
    expect(nombreCorto(c)).toBe("Juan P.");
    expect(textoChip(c, "semana")).toBe("08:00 · Juan P. · Apendicectomía laparoscópic…");
    expect(textoChip(c, "dia")).toBe(
      "Juan Pérez López · 40 a · 47.09 · Apendicectomía laparoscópica ficticia · 08:00–09:29",
    );
    expect(textoChip(c, "ini")).toBe("J.P.L.");
    expect(nombreCorto({ paciente: { ...c.paciente, nombre: null } })).toBe("J.P.L.");
    expect(estadoChip({ estadoChip: "cancelada" })).toEqual({
      etiqueta: "Cancelada",
      atenuada: true,
      tachada: true,
    });
    expect(estadoChip({ estadoChip: "operada" })).toEqual({
      etiqueta: "Operada",
      atenuada: false,
      tachada: false,
    });
  });
});

describe("S4 · piezas de préstamo para Mi servicio", () => {
  const p = {
    id: "k1",
    version: 1,
    salaId: "s1",
    fecha: "2027-01-11",
    turno: "vespertino" as Turno,
    espacio: 2,
    turnoCompleto: false,
    prestadoEn: "2027-01-06T17:20:00Z",
    prestadoPor: "Dr. Ficticio",
    tomado: null,
  } satisfies PrestamoMs;
  it("«Prestado · libre en la mesa» y «Prestado a CG»", () => {
    expect(textoPrestamo(p)).toBe("Prestado · libre en la mesa");
    const tomado = {
      ...p,
      tomado: {
        servicioHospitalId: "cg",
        abreviatura: "CG",
        cirugia: {
          paciente: { nombre: null, iniciales: "P.F.U.", edad: null, nss: null },
          codigo: "51.23",
          complemento: "Colecistectomía",
          inicio: "",
          fin: "",
        },
        apartadoEn: "",
        apartadoPor: "",
      },
    };
    expect(textoPrestamo(tomado)).toBe("Prestado a CG");
    expect(estadoPrestamo(tomado)).toBe("tomado");
    expect(puedeRecuperar(tomado, "carga")).toBe("Ya lo apartó otro servicio");
  });
  it("junta abierta: no se presta ni recupera; lo demás sigue normal", () => {
    expect(congeladoEnMiServicio("en_sesion")).toMatchObject({
      prestar: true,
      recuperar: true,
      programar: false,
      mover: false,
    });
    expect(congeladoEnMiServicio("cerrada").motivo).toBeNull();
    expect(juntaAbierta("congelada")).toBe(true);
    expect(AVISO_JUNTA_MS).toBe("Junta abierta · Tus salas propias siguen normales");
  });
  it("«Deshacer»: prestar → recuperar con el id que dio la base; recuperar → prestar", () => {
    const paso = pasoPrestar({ salaId: "s1", fecha: "2027-01-11", turno: "vespertino" }, 1, "");
    const lleno = completarPaso(paso, { prestamoId: "k9" })!;
    expect(inverso(lleno)).toEqual({ op: "recuperar", prestamoId: "k9" });
    expect(inverso(pasoRecuperar(p))).toEqual({
      op: "prestar",
      salaId: "s1",
      fecha: "2027-01-11",
      turno: "vespertino",
      espacio: p.espacio,
      completo: false,
    });
    // Un paso que ya trae su id no se toca.
    expect(completarPaso(lleno, { prestamoId: "otro" })).toEqual(lleno);
  });
  it("no se presta un día pasado", () => {
    const t = {
      salaId: "s1",
      fecha: "2027-01-11",
      turno: "matutino",
      abierto: true,
      turnoCompleto: false,
      espacios: [],
    } as unknown as TurnoMs;
    expect(puedePrestar(t, "carga", 1, undefined, "2027-01-12")).toBe("Día pasado");
  });
});

describe("Deshacer varias veces (S6)", () => {
  const L = { salaId: "s", fecha: "2026-12-28", turno: "matutino" as const, espacio: 1 };
  const ref = { tipo: "cirugia" as const, id: "c" };
  it("lo que vuelve a programarse trae otra fila: los pasos anteriores la siguen", () => {
    const desprogramar = {
      tipo: "desprogramar" as const,
      programacionId: "p1",
      ref,
      lugar: L,
      duracionMin: 90,
    };
    const x = idCreado(desprogramar, { programacionId: "p2" });
    expect(x).toEqual({ viejo: "p1", nuevo: "p2" });
    const pila = cambiarIdEnPila(
      [
        { tipo: "programar", programacionId: "p1", ref, lugar: L, duracionMin: 90 },
        {
          tipo: "ordenar",
          salaId: "s",
          fecha: L.fecha,
          turno: L.turno,
          antes: ["p1", "z"],
          despues: ["z", "p1"],
        },
      ],
      x!.viejo,
      x!.nuevo,
    );
    expect(pila[0]).toMatchObject({ programacionId: "p2" });
    expect(pila[1]).toMatchObject({ antes: ["p2", "z"], despues: ["z", "p2"] });
    expect(idCreado({ ...desprogramar, tipo: "programar" }, { programacionId: "p3" })).toBeNull();
  });
});
