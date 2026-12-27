import { describe, expect, it } from "vitest";
import type { EntregaDeGuardiaCrudo, SeccionEntrega } from "@/lib/dominio/censo";
import { filaPrueba } from "@/lib/dominio/censo/fixtura.test-util";
import { parrafosEntrega } from "./flujo-salidas";
import {
  ORDEN_ENTREGA,
  alternarSugerencia,
  pantallasEntrega,
  seccionesEntrega,
  separarPorOperar,
  textoVigilar,
  toquesDeEntrega,
  vigilarConAlgo,
} from "./pantallas-entrega";

type Paciente = EntregaDeGuardiaCrudo["secciones"][number]["pacientes"][number];

const paciente = (id: string, cambios: Partial<Paciente> = {}): Paciente =>
  ({ ...filaPrueba({ estancia_id: id }), ...cambios }) as Paciente;

function entrega(por: Partial<Record<SeccionEntrega, Paciente[]>>): EntregaDeGuardiaCrudo {
  return {
    guardia: { fecha: "2026-12-02", desde: "2026-12-01T13:00:00Z", hasta: "2026-12-02T13:00:00Z" },
    generado_en: "2026-12-02T12:00:00Z",
    secciones: ORDEN_ENTREGA.map((clave) => ({
      clave,
      titulo: clave,
      pacientes: por[clave] ?? [],
    })),
  };
}

describe("entrega sin portadas (entrevista del 2 dic, punto 10)", () => {
  it("una pantalla por paciente, graves primero, sin secciones vacías", () => {
    const e = entrega({
      graves: [paciente("g1"), paciente("g2")],
      ingresos: [paciente("i1")],
      altas: [paciente("a1"), paciente("a2")],
    });
    const p = pantallasEntrega(e);
    expect(p.map((x) => x.paciente.estancia_id)).toEqual(["g1", "g2", "i1", "a1", "a2"]);
    expect(p.map((x) => x.seccion)).toEqual(["graves", "graves", "ingresos", "altas", "altas"]);
    // Un solo avance (k) y la posición dentro de la sección (i de n) para la etiqueta.
    expect(p.map((x) => x.k)).toEqual([0, 1, 2, 3, 4]);
    expect(p[4]).toMatchObject({ i: 1, n: 2 });
    expect(new Set(p.map((x) => x.id)).size).toBe(5);
  });

  it("sin pacientes no hay pantallas; la revisión nombra las secciones (sin «fuera» vacía)", () => {
    const e = entrega({});
    expect(pantallasEntrega(e)).toEqual([]);
    expect(seccionesEntrega(e)).toEqual(
      ORDEN_ENTREGA.filter((s) => s !== "fuera" && s !== "por_operar"),
    );
    expect(seccionesEntrega(entrega({ fuera: [paciente("f1")] }))).toContain("fuera");
  });

  it("conserva el orden que manda la base (y el de Ángel después de graves; programados con recomendaciones tras posoperados)", () => {
    expect(ORDEN_ENTREGA).toEqual([
      "graves",
      "ingresos",
      "posoperados",
      "por_operar",
      "programados",
      "altas",
      "prealtas",
      "detenidos",
      "fuera",
      "laboratorios",
    ]);
  });

  it("quien tiene su cirugía sin cerrar sale como «Por operar», no como posoperado, y sigue saliendo", () => {
    const con = (id: string, ...abiertas: boolean[]) =>
      paciente(id, {
        cirugias_guardia: abiertas.map((sin_cerrar, i) => ({
          cirugia_id: `${id}${i}`,
          sin_cerrar,
        })),
      } as unknown as Partial<Paciente>);
    const base = entrega({ posoperados: [con("a", true), con("b", false, true), paciente("c")] });
    const e = separarPorOperar({
      ...base,
      secciones: base.secciones.filter((s) => s.clave !== "por_operar"),
    });
    expect(pantallasEntrega(e).map((x) => [x.seccion, x.paciente.estancia_id])).toEqual([
      ["posoperados", "b"],
      ["posoperados", "c"],
      ["por_operar", "a"],
    ]);
    const sin = entrega({ posoperados: [con("b", false)] });
    expect(seccionesEntrega(separarPorOperar(sin))).not.toContain("por_operar");
  });

  it("toques: 13 pacientes con pendientes = 16 (antes 24 con portadas)", () => {
    expect(toquesDeEntrega(13, true)).toBe(16);
    expect(toquesDeEntrega(13, false)).toBe(15);
    // Sin pacientes: abrir y entregar.
    expect(toquesDeEntrega(0, false)).toBe(2);
  });
});

describe("qué vigilar (0330)", () => {
  it("se lee junto: sugerencias y texto", () => {
    expect(textoVigilar({ etiquetas: ["Sangrado", "Dolor"], texto: " Hb a las 12 " })).toBe(
      "Sangrado · Dolor · Hb a las 12",
    );
    expect(textoVigilar({ etiquetas: [], texto: null })).toBe("");
    expect(vigilarConAlgo({ etiquetas: [], texto: "  " })).toBe(false);
    expect(vigilarConAlgo(null)).toBe(false);
  });
  it("una sugerencia se pone y se quita con un toque", () => {
    expect(alternarSugerencia([], "Dolor")).toEqual(["Dolor"]);
    expect(alternarSugerencia(["Dolor", "Sangrado"], "Dolor")).toEqual(["Sangrado"]);
  });
});

describe("tarjeta de un grave (0330)", () => {
  it("lo de la sección donde también estaría, sin repetir (el motivo va en la línea roja)", () => {
    const f = paciente("g1", {
      grave: true,
      grave_motivo: "Sangrado activo.",
      tambien: ["ingresos"],
    } as Partial<Paciente>);
    const p = parrafosEntrega(f, "graves");
    expect(p.some((t) => t.startsWith("Grave:"))).toBe(false);
    expect(p.some((t) => t.startsWith("Ingresó por"))).toBe(true);
    expect(new Set(p).size).toBe(p.length);
    expect(p.filter((t) => /años\.$/.test(t))).toHaveLength(1);
  });
  it("un grave que no cae en otra sección: su diagnóstico", () => {
    const f = paciente("g2", {
      grave: true,
      grave_motivo: "Delirium",
      tambien: [],
    } as Partial<Paciente>);
    const p = parrafosEntrega(f, "graves");
    expect(p.length).toBeGreaterThanOrEqual(2);
    expect(p.some((t) => t.startsWith("Grave:"))).toBe(false);
  });
});
