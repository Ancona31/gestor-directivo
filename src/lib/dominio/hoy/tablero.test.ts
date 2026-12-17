import { describe, expect, it } from "vitest";
import {
  avisosDeSuspension,
  camasEnLinea,
  cuentaDelDia,
  fraccionDeGuardia,
  marcasDeGuardia,
  motivoDeSuspension,
  ocupacionCompacta,
  pestanaInicial,
  programadosConSuspendidas,
  sucesosEnLaRegla,
  textoReprogramada,
  type SuspensionDelPiso,
} from "./tablero";
import { diaProgramado } from "./programacion";

const DESDE = "2026-12-16T13:00:00.000Z"; // 07:00 en el servicio de prueba
const HASTA = "2026-12-17T13:00:00.000Z";

describe("avance de la guardia", () => {
  it("va de 0 a 1 entre las 07:00 y las 07:00 siguientes", () => {
    expect(fraccionDeGuardia(DESDE, HASTA, DESDE)).toBe(0);
    expect(fraccionDeGuardia(DESDE, HASTA, "2026-12-17T01:00:00.000Z")).toBe(0.5);
    expect(fraccionDeGuardia(DESDE, HASTA, HASTA)).toBe(1);
  });
  it("no se sale de la regla antes ni después", () => {
    expect(fraccionDeGuardia(DESDE, HASTA, "2026-12-16T10:00:00.000Z")).toBe(0);
    expect(fraccionDeGuardia(DESDE, HASTA, "2026-12-18T10:00:00.000Z")).toBe(1);
  });
  it("sin fin válido, la guardia dura 24 h; sin instante, 0", () => {
    expect(fraccionDeGuardia(DESDE, "", "2026-12-16T19:00:00.000Z")).toBe(0.25);
    expect(fraccionDeGuardia(DESDE, HASTA, "no")).toBe(0);
  });
});

describe("marcas de la regla", () => {
  it("cinco marcas cada 6 h", () => {
    const m = marcasDeGuardia(DESDE, HASTA);
    expect(m.map((x) => x.fraccion)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(m[1].iso).toBe("2026-12-16T19:00:00.000Z");
    expect(m[4].iso).toBe(HASTA);
  });
});

describe("sucesos sobre la regla", () => {
  it("solo los de la guardia que ya ocurrieron, en orden", () => {
    const s = sucesosEnLaRegla(
      [
        { en: "2026-12-16T19:00:00.000Z", id: "b" },
        { en: "2026-12-16T14:00:00.000Z", id: "a" },
        { en: "2026-12-16T12:00:00.000Z", id: "antes" },
        { en: "2026-12-17T03:00:00.000Z", id: "despues-de-la-lectura" },
      ],
      DESDE,
      HASTA,
      "2026-12-16T20:00:00.000Z",
    );
    expect(s.map((x) => x.id)).toEqual(["a", "b"]);
    expect(s[1].fraccion).toBe(0.25);
  });
});

describe("pestaña de Quirófano al entrar", () => {
  const p = (rojo: boolean, vacia: boolean) => ({ rojo, vacia });
  it("la primera con algo urgente", () => {
    expect(
      pestanaInicial([
        { clave: "manana", ...p(false, false) },
        { clave: "programados", ...p(false, false) },
        { clave: "listos", ...p(true, false) },
        { clave: "les-falta", ...p(true, false) },
      ]),
    ).toBe("listos");
  });
  it("sin urgencias, la primera que tiene algo", () => {
    expect(
      pestanaInicial([
        { clave: "manana", ...p(false, true) },
        { clave: "programados", ...p(false, false) },
        { clave: "listos", ...p(false, false) },
        { clave: "les-falta", ...p(false, true) },
      ]),
    ).toBe("programados");
  });
  it("todas vacías: Mañana", () => {
    expect(pestanaInicial([{ clave: "listos", ...p(false, true) }])).toBe("listos");
    expect(pestanaInicial([])).toBe("manana");
  });
});

describe("camas en una línea", () => {
  it("corta con «y N más»", () => {
    expect(camasEnLinea(["312", "322"])).toBe("312 · 322");
    expect(camasEnLinea(["1", "2", "3", "4", "5", null], 4)).toBe("1 · 2 · 3 · 4 y 2 más");
    expect(camasEnLinea([null])).toBe("s/c");
  });
});

describe("ocupación compacta", () => {
  it("porcentaje de la base y carga/camas", () => {
    expect(ocupacionCompacta({ carga: 33, camas: 30, porcentaje: 110 })).toEqual({
      porcentaje: 110,
      detalle: "33/30",
    });
  });
  it("sin porcentaje de la base, se calcula", () => {
    expect(ocupacionCompacta({ carga: 3, camas: 30, porcentaje: null }).porcentaje).toBe(10);
  });
  it("sin camas, solo pacientes", () => {
    expect(ocupacionCompacta({ carga: 1, camas: null, porcentaje: null })).toEqual({
      porcentaje: null,
      detalle: "paciente",
    });
  });
});

// ── Suspendidas y canceladas en el bloque de Quirófano ─────────────────────────
// 11:00 del jueves 17 dic en la zona de fábrica; la guardia empezó a las 07:00.
const AHORA = "2026-12-17T17:00:00.000Z";
const GUARDIA = "2026-12-17T13:00:00.000Z";
const HOY = "2026-12-17";

const sus = (o: Partial<SuspensionDelPiso> = {}): SuspensionDelPiso => ({
  suspensionId: "s1",
  cirugiaId: "c1",
  estanciaId: "e1",
  tipo: "suspendida",
  fecha: HOY,
  cama: "302",
  nombre: "Paciente Prueba Uno",
  procedimiento: "Osteosíntesis de tibia",
  causa: "falta_insumos",
  detalle: null,
  queFalta: null,
  por: "Dr. Prueba",
  registradaEn: "2026-12-17T15:30:00.000Z",
  reprogramadaPara: null,
  ...o,
});

const vigente = (cama: string) => ({
  estanciaId: `v${cama}`,
  cama,
  nombre: `Vigente ${cama}`,
  procedimiento: "Artroplastia",
});

describe("motivo y reprogramación", () => {
  it("la causa oficial con su grupo, la nota y lo que falta", () => {
    expect(motivoDeSuspension(sus())).toBe("Material · falta de insumos");
    expect(motivoDeSuspension(sus({ detalle: " Llega el lunes ", queFalta: "placa DCP" }))).toBe(
      "Material · falta de insumos · Llega el lunes · falta: placa DCP",
    );
    expect(motivoDeSuspension(sus({ tipo: "cancelada", causa: "defuncion" }))).toBe("Defunción");
    expect(motivoDeSuspension(sus({ causa: "desconocida" }))).toBe("desconocida");
  });
  it("«→ reprogramada para …» solo en la suspendida ya reprogramada", () => {
    expect(textoReprogramada(sus(), HOY)).toBeNull();
    expect(textoReprogramada(sus({ reprogramadaPara: "2026-12-18" }), HOY)).toBe(
      "→ reprogramada para mañana",
    );
    expect(textoReprogramada(sus({ reprogramadaPara: "2026-12-21" }), HOY)).toBe(
      "→ reprogramada para el lun 21 dic",
    );
    expect(
      textoReprogramada(sus({ tipo: "cancelada", reprogramadaPara: "2026-12-18" }), HOY),
    ).toBeNull();
  });
});

describe("programados con sus suspendidas", () => {
  const base = {
    total: 2,
    dias: [diaProgramado(HOY, HOY, [vigente("305"), vigente("301")])],
  };
  it("se quedan en su día, aparte de las vigentes, y no cuentan en el total", () => {
    const r = programadosConSuspendidas(
      base,
      [sus(), sus({ suspensionId: "s2", cama: "201", tipo: "cancelada", causa: "defuncion" })],
      AHORA,
    );
    expect(r.total).toBe(2);
    expect(r.dias).toHaveLength(1);
    expect(r.dias[0].pacientes.map((p) => p.cama)).toEqual(["301", "305"]);
    expect(r.dias[0].suspendidas?.map((x) => x.cama)).toEqual(["201", "302"]);
    expect(cuentaDelDia(r.dias[0])).toBe("2 programadas · 1 suspendida · 1 cancelada");
  });
  it("un día con todas suspendidas aparece solo con ellas, en su orden", () => {
    const r = programadosConSuspendidas(base, [sus({ fecha: "2026-12-18" })], AHORA);
    expect(r.dias.map((d) => [d.fecha, d.etiqueta])).toEqual([
      [HOY, "Hoy"],
      ["2026-12-18", "Mañana"],
    ]);
    expect(r.dias[1].pacientes).toEqual([]);
    expect(r.dias[1].remiteAManana).toBe(true);
    expect(cuentaDelDia(r.dias[1])).toBe("Ninguna vigente · 1 suspendida");
    expect(cuentaDelDia(r.dias[0])).toBeNull();
  });
  it("las de días ya pasados no se agregan; sin suspendidas, todo igual", () => {
    const r = programadosConSuspendidas(base, [sus({ fecha: "2026-12-16" })], AHORA);
    expect(r).toEqual({ total: 2, dias: base.dias });
    expect(r.dias[0].suspendidas).toBeUndefined();
  });
  it("una suspensión repetida se pinta una vez", () => {
    const r = programadosConSuspendidas(base, [sus(), sus()], AHORA);
    expect(r.dias[0].suspendidas).toHaveLength(1);
    expect(cuentaDelDia(r.dias[0])).toBe("2 programadas · 1 suspendida");
  });
});

describe("avisos de suspendidas en «Requiere atención»", () => {
  it("de hoy o mañana, registradas hoy, con el motivo; la más reciente primero", () => {
    const r = avisosDeSuspension(
      [
        sus(),
        sus({
          suspensionId: "s2",
          tipo: "cancelada",
          causa: "negativa_paciente",
          fecha: "2026-12-18",
          cama: "410",
          registradaEn: "2026-12-17T16:00:00.000Z",
        }),
      ],
      AHORA,
      GUARDIA,
    );
    expect(r.map((x) => x.texto)).toEqual([
      "Se canceló la cirugía de la 410 (mañana): Negativa del paciente",
      "Se suspendió la cirugía de la 302 (hoy): Material · falta de insumos",
    ]);
    expect(r[1].titulo).toBe("Se suspendió la cirugía de la 302 (hoy)");
    expect(r[1].motivo).toBe("Material · falta de insumos");
  });
  it("sin cama, el nombre", () => {
    expect(avisosDeSuspension([sus({ cama: null })], AHORA, GUARDIA)[0].titulo).toBe(
      "Se suspendió la cirugía de Paciente Prueba Uno (hoy)",
    );
  });
  it("no avisa lo de pasado mañana ni lo registrado otro día fuera de la guardia", () => {
    expect(avisosDeSuspension([sus({ fecha: "2026-12-19" })], AHORA, GUARDIA)).toEqual([]);
    expect(
      avisosDeSuspension([sus({ registradaEn: "2026-12-15T18:00:00.000Z" })], AHORA, GUARDIA),
    ).toEqual([]);
  });
  it("lo registrado anoche, dentro de la guardia en curso, sí avisa", () => {
    // Guardia de 07:00 del 16 a 07:00 del 17 (lectura a las 05:00 del 17).
    const r = avisosDeSuspension(
      [sus({ registradaEn: "2026-12-17T03:00:00.000Z", fecha: HOY })],
      "2026-12-17T11:00:00.000Z",
      "2026-12-16T13:00:00.000Z",
    );
    expect(r).toHaveLength(1);
  });
});
