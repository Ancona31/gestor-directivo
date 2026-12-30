import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  armarQuirofanoEnPiso,
  detencionDeSuspension,
  lineaOperado,
  lineaSuspension,
  rutaReimprimirHoja,
  textoEstadoProgramado,
  type CirugiaLeida,
} from "./quirofano-en-piso";
import { esFormatoRetirado, FORMATOS_DE_PISO, formatoAlCompletar } from "@/lib/dominio/formatos";

const E = "e1";
const cx = (x: Partial<CirugiaLeida> & { id: string }): CirugiaLeida => ({
  estancia_id: E,
  estado: "realizada",
  origen: "piso",
  entrada_quirofano: null,
  salida_quirofano: null,
  cerrada_en: null,
  procedimiento: null,
  ...x,
});

describe("Quirófano en Piso (E1, Q3B)", () => {
  it("operado tal día (zona de la unidad), tal procedimiento; la más reciente primero", () => {
    const q = armarQuirofanoEnPiso(
      [
        cx({
          id: "a",
          entrada_quirofano: "2026-12-10T15:00:00+00:00",
          procedimiento: "Osteosíntesis de tibia",
        }),
        // 01:30 del 15 en UTC es 19:30 del 14 en Mérida.
        cx({
          id: "b",
          origen: "urgencia",
          entrada_quirofano: "2026-12-15T01:30:00+00:00",
          procedimiento: "Lavado quirúrgico",
        }),
        cx({ id: "c", estado: "en_cola" }),
      ],
      [],
      new Map(),
    ).get(E)!;
    expect(q.operaciones.map((o) => o.cirugia_id)).toEqual(["b", "a"]);
    expect(lineaOperado(q.operaciones[0], ZONA_HORARIA)).toBe(
      "Operado el 14 de diciembre · Lavado quirúrgico · urgencia",
    );
    expect(lineaOperado(q.operaciones[1], null)).toBe(
      "Operado el 10 de diciembre · Osteosíntesis de tibia",
    );
  });

  it("dice si la cirugía hecha requería material (de ahí sale su sección en la ficha)", () => {
    const de = (requiere_material: boolean | null) =>
      armarQuirofanoEnPiso([cx({ id: "a", requiere_material })], [], new Map()).get(E)!;
    expect(de(true).operaciones[0].material).toBe(true);
    expect(de(false).operaciones[0].material).toBeUndefined();
    expect(de(null).operaciones[0].material).toBeUndefined();
  });

  it("programado: día, turno y hora de la programación de Quirófano", () => {
    const programacion = {
      fecha: "2026-12-16",
      turno: "matutino",
      inicio: "2026-12-16T14:00:00+00:00",
      texto: "16 de diciembre, turno matutino, primera hora",
    };
    const q = armarQuirofanoEnPiso([], [], new Map([[E, programacion]])).get(E)!;
    expect(textoEstadoProgramado("Programado", "programado", q, "2026-12-16", new Date())).toBe(
      "Programado · 16 de diciembre, turno matutino, primera hora",
    );
    // Sin programación de Quirófano, como siempre.
    expect(textoEstadoProgramado("En evolución", "en_evolucion", q, null, new Date())).toBe(
      "En evolución",
    );
  });

  it("reimprimir hoja quirúrgica: solo con cirugía programada, por el id de la cirugía", () => {
    const programacion = {
      fecha: "2026-12-16",
      turno: "matutino",
      inicio: "2026-12-16T14:00:00+00:00",
      texto: "16 de diciembre, turno matutino, primera hora",
      cirugia_id: "0f6a3c1e-1111-4222-8333-944455556666",
    };
    const q = armarQuirofanoEnPiso([], [], new Map([[E, programacion]])).get(E)!;
    expect(rutaReimprimirHoja(q)).toBe(
      "/api/quirofano/pdf?tipo=hoja_quirurgica&cirugia=0f6a3c1e-1111-4222-8333-944455556666",
    );
    // Sin programación viva (cerrada, suspendida, cancelada o nunca programada): no hay botón.
    const suspendida = armarQuirofanoEnPiso(
      [cx({ id: "s", estado: "suspendida" })],
      [
        {
          cirugia_id: "s",
          tipo: "suspendida",
          causa: "falta_insumos",
          registrada_en: "2026-12-14",
        },
      ],
      new Map(),
    ).get(E)!;
    expect(rutaReimprimirHoja(suspendida)).toBeNull();
    expect(rutaReimprimirHoja({ programacion: { ...programacion, cirugia_id: null } })).toBeNull();
    expect(rutaReimprimirHoja(null)).toBeNull();
  });

  it("suspendida por causa del paciente: causa oficial y detenida mientras su pendiente siga abierto", () => {
    const s = {
      cirugia_id: "s",
      tipo: "suspendida" as const,
      causa: "no_se_presento",
      registrada_en: "2026-12-14T16:00:00+00:00",
    };
    const q = armarQuirofanoEnPiso([cx({ id: "s", estado: "suspendida" })], [s], new Map()).get(E)!;
    expect(lineaSuspension(q.suspension!, null)).toMatch(
      /^Suspendida el 14 de diciembre · Paciente · /,
    );
    const pendiente = {
      id: "p",
      tipo: "otro",
      datos: { causa: "no_se_presento", detencion_id: "d" },
    };
    expect(detencionDeSuspension(q.suspension, [pendiente])).toEqual({ pendiente_id: "p" });
    expect(detencionDeSuspension(q.suspension, [])).toBeNull();
    // Por material no se detiene; y ya reprogramada, la suspensión deja de ser vigente.
    expect(detencionDeSuspension({ ...s, causa: "falta_insumos" }, [pendiente])).toBeNull();
    const reprogramada = armarQuirofanoEnPiso(
      [cx({ id: "s", estado: "suspendida" })],
      [s],
      new Map([[E, { fecha: "2026-12-18", turno: null, inicio: "", texto: "18 de diciembre" }]]),
    ).get(E)!;
    expect(reprogramada.suspension).toBeNull();
  });

  it("suspendida y luego operada de urgencia (1528): queda la operación, no la suspensión", () => {
    const s = {
      cirugia_id: "s",
      tipo: "suspendida" as const,
      causa: "falta_insumos",
      registrada_en: "2026-12-14T16:00:00+00:00",
    };
    const q = armarQuirofanoEnPiso(
      [cx({ id: "s", estado: "cancelada" }), cx({ id: "u", origen: "urgencia" })],
      [s],
      new Map(),
    ).get(E)!;
    expect(q.suspension).toBeNull();
    expect(q.operaciones.map((o) => o.cirugia_id)).toEqual(["u"]);
  });

  it("la hoja quirúrgica de Piso se retiró: ni se ofrece ni se imprime al completar", () => {
    expect(esFormatoRetirado("hoja_quirurgica")).toBe(true);
    expect(FORMATOS_DE_PISO).not.toContain("hoja_quirurgica");
    expect(formatoAlCompletar("hoja_quirurgica")).toBeNull();
    expect(formatoAlCompletar("vpo")).toBe("servicios");
  });
});
