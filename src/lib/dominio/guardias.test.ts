import { describe, expect, it } from "vitest";
import {
  cobertura,
  detalleResidente,
  diaDeGuardia,
  diasDelRelevo,
  guardiaDelDia,
  gruposPorGuardia,
  guardiaPorAncla,
  ordenDesdeAncla,
  ordenQueEmpiezaEn,
  quienCubre,
  rotarOrden,
  siguienteNombreGuardia,
  type AsignacionGuardia,
  type ResidenteGuardia,
} from "./guardias";

// Mismos casos que supabase/tests/170_residentes_guardias.sql (Mérida, UTC−6).
describe("día de guardia (07:00 a 07:00)", () => {
  it.each([
    ["2026-11-30T06:59:59-06:00", "2026-11-29"],
    ["2026-11-30T07:00:00-06:00", "2026-11-30"],
    ["2026-11-30T23:59:00-06:00", "2026-11-30"],
    ["2026-12-01T00:10:00-06:00", "2026-11-30"],
    ["2026-12-01T06:00:00-06:00", "2026-11-30"],
    ["2026-12-01T07:05:00-06:00", "2026-12-01"],
    ["2027-01-01T06:59:00-06:00", "2026-12-31"],
    ["2027-01-01T07:00:00-06:00", "2027-01-01"],
    ["2026-12-01T05:30:00Z", "2026-11-30"],
  ])("%s → %s", (instante, dia) => {
    expect(diaDeGuardia(new Date(instante))).toBe(dia);
  });
});

describe("rotación en orden fijo", () => {
  const rot = [{ desde: "2026-12-30", orden: ["A", "B", "C", "D"] }];
  it("una por día, sin saltar, cruza el año y vuelve a empezar", () => {
    const dias = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
    expect(dias.map((d) => guardiaDelDia(rot, d))).toEqual(["A", "B", "C", "D", "A"]);
  });
  it("antes de la primera fila, el ciclo sigue hacia atrás (0186)", () => {
    expect(guardiaDelDia(rot, "2026-12-29")).toBe("D");
    expect(guardiaDelDia(rot, "2026-12-26")).toBe("A");
    expect(guardiaDelDia([], "2026-12-29")).toBeNull();
  });
  it("un cambio rige desde su fecha y el pasado conserva su rotación", () => {
    const dos = [...rot, { desde: "2027-01-02", orden: ["B", "A"] }];
    expect(guardiaDelDia(dos, "2027-01-01")).toBe("C");
    expect(["2027-01-02", "2027-01-03", "2027-01-04"].map((d) => guardiaDelDia(dos, d))).toEqual([
      "B",
      "A",
      "B",
    ]);
  });
  it("el ancla es la fase: «arrancan el 1 dic con la B» (fila que rige desde el 30 nov)", () => {
    const ancla = [{ desde: "2026-11-30", ancla: "2026-12-01", orden: ["B", "C", "D", "A"] }];
    expect(guardiaDelDia(ancla, "2026-12-01")).toBe("B");
    expect(guardiaDelDia(ancla, "2026-12-02")).toBe("C");
    expect(guardiaDelDia(ancla, "2026-11-30")).toBe("A");
    // Fin de mes y fin de año (31 dic: 30 días después del ancla → D; 1 ene → A).
    expect(guardiaDelDia(ancla, "2026-12-31")).toBe("D");
    expect(guardiaDelDia(ancla, "2027-01-01")).toBe("A");
    expect(guardiaDelDia(ancla, "2026-10-01")).toBe(
      guardiaPorAncla(["B", "C", "D", "A"], "2026-12-01", "2026-10-01"),
    );
  });
  it("girar el orden y reanclar conservan el ciclo", () => {
    expect(rotarOrden(["A", "B", "C"], 1)).toEqual(["B", "C", "A"]);
    expect(rotarOrden(["A", "B", "C"], -1)).toEqual(["C", "A", "B"]);
    expect(rotarOrden([], 2)).toEqual([]);
    // Hoy (1 dic) cubre la C y el ancla sigue en el 25 nov: el orden guardado empieza ese día.
    const o = ordenDesdeAncla(["C", "D", "A", "B"], "2026-12-01", "2026-11-25");
    expect(guardiaPorAncla(o, "2026-11-25", "2026-12-01")).toBe("C");
    expect(guardiaPorAncla(o, "2026-11-25", "2026-12-02")).toBe("D");
  });
  it("hoy cubre la elegida conservando el ciclo", () => {
    expect(ordenQueEmpiezaEn(["A", "B", "C", "D"], "C")).toEqual(["C", "D", "A", "B"]);
  });
});

describe("cobertura y ausencias", () => {
  const residentes: ResidenteGuardia[] = [
    { id: "uno", nombre: "Res Uno", grado: "R1", activo: true, finRotacion: null },
    { id: "dos", nombre: "Res Dos", grado: "R2", activo: true, finRotacion: null },
    { id: "cuatro", nombre: "Res Cuatro", grado: "R4", activo: true, finRotacion: null },
    { id: "rot", nombre: "Res Rotante", grado: "R2", activo: true, finRotacion: "2027-01-01" },
    { id: "baja", nombre: "Res Inactivo", grado: "R3", activo: false, finRotacion: null },
  ];
  const asignaciones: AsignacionGuardia[] = [
    { residenteId: "uno", guardiaId: "A", desde: "2026-12-01", hasta: "2027-01-01" },
    { residenteId: "uno", guardiaId: "C", desde: "2027-01-02", hasta: null },
    { residenteId: "dos", guardiaId: "A", desde: "2026-12-01", hasta: null },
    { residenteId: "cuatro", guardiaId: "A", desde: "2026-12-01", hasta: null },
    { residenteId: "rot", guardiaId: "B", desde: "2026-12-01", hasta: null },
    { residenteId: "baja", guardiaId: "A", desde: "2026-12-01", hasta: null },
  ];
  const ausencias = [
    { personaId: "cuatro", tipo: "vacaciones", desde: "2026-12-30", hasta: "2027-01-05" },
  ];
  const nombres = (x: { nombre: string }[]) => x.map((r) => r.nombre);

  it("cubren de mayor a menor grado; el de vacaciones falta; el inactivo no aparece", () => {
    const c = cobertura("A", "2026-12-30", asignaciones, residentes, ausencias);
    expect(nombres(c.cubren)).toEqual(["Res Dos", "Res Uno"]);
    expect(c.faltan).toEqual([
      expect.objectContaining({ nombre: "Res Cuatro", motivo: "vacaciones", hasta: "2027-01-05" }),
    ]);
  });
  it("al volver de vacaciones cubre otra vez", () => {
    expect(
      nombres(cobertura("A", "2027-01-07", asignaciones, residentes, ausencias).cubren),
    ).toEqual(["Res Cuatro", "Res Dos"]);
  });
  it("el rotante deja de cubrir tras su fecha de fin", () => {
    expect(
      nombres(cobertura("B", "2026-12-31", asignaciones, residentes, ausencias).cubren),
    ).toEqual(["Res Rotante"]);
    expect(cobertura("B", "2027-01-04", asignaciones, residentes, ausencias).cubren).toEqual([]);
  });
  it("el cambio de guardia rige desde su fecha", () => {
    expect(
      nombres(cobertura("C", "2027-01-05", asignaciones, residentes, ausencias).cubren),
    ).toEqual(["Res Uno"]);
  });
});

describe("relevo de las 07:00", () => {
  it.each([
    ["2026-12-31T06:40:00-06:00", "2026-12-30", "2026-12-31"],
    ["2026-12-31T08:15:00-06:00", "2026-12-30", "2026-12-31"],
    ["2026-12-31T20:00:00-06:00", "2026-12-31", "2027-01-01"],
    ["2027-01-01T00:10:00-06:00", "2026-12-31", "2027-01-01"],
  ])("%s: entrega %s, recibe %s", (instante, entrega, recibe) => {
    expect(diasDelRelevo(new Date(instante))).toEqual({ entrega, recibe });
  });
});

describe("etiquetas", () => {
  it("R2 · Guardia A", () => {
    expect(detalleResidente("R2", "A")).toBe("R2 · Guardia A");
    expect(detalleResidente("R2", null)).toBe("R2");
    expect(detalleResidente(null, null)).toBeNull();
  });
  it("siguiente nombre libre", () => {
    expect(siguienteNombreGuardia(["A", "b", "D"])).toBe("C");
  });
});

describe("residentes por guardia", () => {
  const A = { id: "a", activa: true };
  const B = { id: "b", activa: true };
  const C = { id: "c", activa: false };
  const p = (
    id: string,
    guardia: { id: string } | null,
    proximaGuardia: { id: string } | null,
  ) => ({
    id,
    guardia,
    proximaGuardia,
  });

  it("cada quien sigue en la de hoy; quien no tiene, en la que entra; «Sin guardia» solo si falta", () => {
    const pasa = p("pasa", A, B);
    const entra = p("entra", null, B);
    const fija = p("fija", B, null);
    const falta = p("falta", null, null);
    expect(gruposPorGuardia([entra, pasa, fija, falta], [A, B, C])).toEqual([
      { guardia: null, personas: [falta], cuenta: 1 },
      { guardia: A, personas: [pasa], cuenta: 1 },
      { guardia: B, personas: [fija, entra], cuenta: 1 },
    ]);
    expect(gruposPorGuardia([fija], [A, B, C]).map((g) => g.guardia)).toEqual([A, B]);
  });

  it("una desactivada solo sale con integrantes; al buscar no salen las vacías", () => {
    const suya = p("x", C, null);
    expect(gruposPorGuardia([suya], [A, C]).map((g) => g.guardia)).toEqual([A, C]);
    expect(gruposPorGuardia([suya], [A, C], false).map((g) => g.guardia)).toEqual([C]);
  });

  it("dice quién cubre y quién recibe, también antes de las 07:00", () => {
    expect(quienCubre("A", "B", false)).toBe("Hoy cubre la A; mañana, la B");
    expect(quienCubre("A", "B", true)).toBe("Cubre la A; hoy a las 07:00, la B");
    expect(quienCubre(null, null, false)).toBe("Sin rotación");
  });
});
