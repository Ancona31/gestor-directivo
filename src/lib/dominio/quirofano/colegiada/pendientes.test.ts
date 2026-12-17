import { describe, expect, it } from "vitest";
import {
  agregadoValido,
  horaPropuesta,
  horasPosibles,
  limpiarAgregado,
  limpiarNss,
  misPendientesDeLaBase,
  nssCompleto,
  ordenarPendientes,
  pendientesDeTodosDeLaBase,
  pistaAgregado,
  pistaNss,
  tonoDias,
  type PendienteColegiada,
} from "./pendientes";

const base = {
  id: "p1",
  version: 2,
  servicio_hospital_id: "s1",
  paciente: "Paciente Prueba Uno",
  nss: "9800001121",
  agregado: "1F1980OR",
  edad: 46,
  diagnostico_cie10: "N20.0",
  diagnostico_catalogo: "Cálculo del riñón",
  diagnostico: "Litiasis renal",
  procedimiento_cie9: "55.04",
  procedimiento_catalogo: "Nefrostomía percutánea con fragmentación",
  procedimiento: "Nefrolitotomía percutánea",
  cirujano: "Dr. Prueba",
  duracion_min: 90,
  material: true,
  material_texto: "Asa",
  sangre: { paquetes: 2, tipo: "O-" },
  solicitada: false,
  dias: 12,
  anotada_en: "2026-12-01T10:00:00Z",
  anotada_por: "Urología Uno",
};

describe("pendientes de la colegiada: lo que llega de la base", () => {
  it("adapta la lista del médico", () => {
    const m = misPendientesDeLaBase({
      hoy: "2026-12-17",
      servicio: { id: "s1", nombre: "Urología", abreviatura: "URO", color: 5 },
      anotadas_hoy: 2,
      pendientes: [base, { nada: true }],
      en_tablero: [
        {
          programacion_id: "g1",
          version: 1,
          fecha: "2026-12-21",
          inicio_min: 480,
          duracion_min: 120,
          sala: "Sala 3",
          estado: "programada",
          tramo: "propio",
          paciente: "Paciente Prueba Dos",
          edad: 50,
          diagnostico: "Litiasis",
          procedimiento: "RTUP",
          pendiente_id: null,
        },
      ],
    });
    expect(m.servicio?.abreviatura).toBe("URO");
    expect(m.anotadasHoy).toBe(2);
    expect(m.pendientes).toHaveLength(1);
    expect(m.pendientes[0].sangre).toEqual({ paquetes: 2, tipo: "O-" });
    expect(m.enTablero[0]).toMatchObject({
      programacionId: "g1",
      inicioMin: 480,
      pendienteId: null,
    });
  });

  it("adapta lo que ve el moderador, por servicio", () => {
    const l = pendientesDeTodosDeLaBase([
      {
        servicio: { id: "s1", nombre: "Urología", abreviatura: "URO", color: 5 },
        pendientes: [base],
      },
      { servicio: null, pendientes: [] },
    ]);
    expect(l).toHaveLength(1);
    expect(l[0].pendientes[0].paciente).toBe("Paciente Prueba Uno");
  });

  it("vacía y mal formada no truena", () => {
    expect(misPendientesDeLaBase(null)).toMatchObject({
      pendientes: [],
      enTablero: [],
      servicio: null,
    });
    expect(pendientesDeTodosDeLaBase("x")).toEqual([]);
  });
});

describe("orden y días", () => {
  const p = (id: string, dias: number, duracionMin: number) =>
    ({ id, dias, duracionMin, anotadaEn: "2026-12-01" }) as PendienteColegiada;
  const L = [p("a", 3, 60), p("b", 41, 90), p("c", 15, 240)];
  it("ordena por días, recientes y largas", () => {
    expect(ordenarPendientes(L, "dias").map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(ordenarPendientes(L, "recientes").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(ordenarPendientes(L, "largas").map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
  it("colorea los días de espera", () => {
    expect(tonoDias(41)).toBe("rojo");
    expect(tonoDias(30)).toBe("naranja");
    expect(tonoDias(15)).toBe("naranja");
    expect(tonoDias(14)).toBeNull();
  });
});

describe("NSS y agregado: las reglas de Piso", () => {
  it("el NSS son 10 dígitos", () => {
    expect(limpiarNss("98-000 0112 17")).toBe("9800001121");
    expect(nssCompleto("9800001121")).toBe(true);
    expect(nssCompleto("980000112")).toBe(false);
    expect(pistaNss("98000")).toEqual({ tono: null, texto: "Van 5 de 10." });
    expect(pistaNss("9800001121")).toEqual({ tono: "ok", texto: "NSS completo." });
    expect(pistaNss("")).toEqual({ tono: null, texto: null });
  });

  it("el agregado valida al momento y calcula la edad", () => {
    expect(limpiarAgregado("1f 1990-or")).toBe("1F1990OR");
    const ok = pistaAgregado("1F1990OR", "2026-12-17");
    expect(ok).toEqual({ tono: "ok", texto: "Mujer · nació en 1990 · 36 años aprox.", edad: 36 });
    expect(pistaAgregado("1M2000PE", "2026-12-17").texto).toBe(
      "Hombre · nació en 2000 · 26 años aprox.",
    );
    // A medias: sin pista; un tramo imposible o los 8 mal: el mensaje de Piso.
    expect(pistaAgregado("1F19", "2026-12-17").tono).toBeNull();
    expect(pistaAgregado("1X", "2026-12-17").texto).toBe("No coincide con el formato 1M1990OR.");
    expect(pistaAgregado("1F1990XX", "2026-12-17").tono).toBe("error");
    expect(pistaAgregado("1F2030OR", "2026-12-17").tono).toBe("error");
    expect(agregadoValido("1F2030OR", "2026-12-17")).toBe(false);
    expect(agregadoValido("1F1990OR", "2026-12-17")).toBe(true);
  });
});

describe("la hora al programar", () => {
  const t = {
    preparacionMin: 45,
    turnos: [{ turno: "matutino", inicio: "08:00", fin: "14:00" }],
    cirugias: [{ id: "x", salaId: "s1", fecha: "2026-12-21", inicioMin: 600, duracionMin: 120 }],
  } as unknown as Parameters<typeof horasPosibles>[0];
  it("solo las horas en que cabe sin encimarse, con sus avisos", () => {
    const h = horasPosibles(t, "s1", "2026-12-21", "matutino", 90);
    expect(h.map((x) => x.inicio)).not.toContain(540); // 09:00 a 10:30 se encima
    expect(h.find((x) => x.inicio === 480)?.avisos).toEqual(["preparacion"]);
    expect(h.find((x) => x.inicio === 765)?.avisos).toEqual(["turno"]);
  });
  it("propone la hora pedida o el primer momento libre con su preparación", () => {
    const h = horasPosibles(t, "s1", "2026-12-21", "matutino", 60);
    expect(horaPropuesta(h, null)).toBe(480);
    expect(horaPropuesta(h, 540)).toBe(765); // 09:00 deja la sala sin preparar
    // Sin ninguna limpia: la pedida si cabe.
    const sucias = horasPosibles(t, "s1", "2026-12-21", "matutino", 90);
    expect(horaPropuesta(sucias, 765)).toBe(765);
    expect(horaPropuesta([], null)).toBeNull();
  });
});
