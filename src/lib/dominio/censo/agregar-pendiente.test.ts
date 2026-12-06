import { describe, expect, it } from "vitest";
import { puedeExigirFoto, seRepiteTipo } from "@/lib/dominio/pendientes-recurrentes";
import { hbManualDisponible, rapidosDisponibles, residentesDeLaLista } from "./agregar-pendiente";
import { ETIQUETA_RAPIDO, PENDIENTES_RAPIDOS } from "./etiquetas";
import type { TipoPendiente } from "./tipos";

const sinSerie = { activa: false, admite: () => true };
const serie = (exigeFoto: boolean) => ({
  activa: true,
  admite: (t: TipoPendiente) => seRepiteTipo(t) && (!exigeFoto || puedeExigirFoto(t)),
});

describe("los rápidos de «Agregar pendiente» (z1)", () => {
  it("son 8, en el orden que pidió Ángel, y sin hoja quirúrgica, consentimiento ni Hb", () => {
    expect(PENDIENTES_RAPIDOS.map((t) => ETIQUETA_RAPIDO[t])).toEqual([
      "Laboratorios",
      "Estudio de imagen",
      "Valoración o interconsulta",
      "Transfundir",
      "Curación",
      "Material de osteosíntesis",
      "Envío a otra unidad",
      "Donadores",
    ]);
    for (const t of ["hoja_quirurgica", "consentimiento", "hb_posquirurgica"] as const)
      expect(PENDIENTES_RAPIDOS).not.toContain(t);
  });

  it("esconde los que ya están abiertos, salvo la interconsulta", () => {
    const abiertos = [{ tipo: "curacion" as const }, { tipo: "interconsulta" as const }];
    const r = rapidosDisponibles(abiertos, sinSerie);
    expect(r).not.toContain("curacion");
    expect(r).toContain("interconsulta");
    expect(r).toHaveLength(7);
  });

  it("con «Se repite» solo los que admite la serie; con foto, solo los de un paso", () => {
    expect(rapidosDisponibles([], serie(false))).toEqual(
      PENDIENTES_RAPIDOS.filter((t) => seRepiteTipo(t)),
    );
    expect(rapidosDisponibles([], serie(true))).toEqual(["transfundir", "curacion"]);
  });
});

describe("Hb posquirúrgica a mano (dentro de Laboratorio)", () => {
  it("se ofrece si no hay una abierta y la serie la admite", () => {
    expect(hbManualDisponible([], sinSerie)).toBe(true);
    expect(hbManualDisponible([{ tipo: "hb_posquirurgica" }], sinSerie)).toBe(false);
    expect(hbManualDisponible([], serie(false))).toBe(true);
    // Con «Foto en cada vuelta» no: la Hb se cierra con su captura, no con una foto.
    expect(hbManualDisponible([], serie(true))).toBe(false);
  });
});

describe("la lista de «Para»", () => {
  const r = (id: string, deGuardia: boolean) => ({ id, deGuardia });
  const lista = [r("a", false), r("b", true), r("c", false), r("d", true)];

  it("primero la guardia de ahora; los demás tras «Otros residentes · N»", () => {
    expect(residentesDeLaLista(lista, null, false)).toEqual({
      visibles: [r("b", true), r("d", true)],
      otros: 2,
    });
  });

  it("con todos (o con uno elegido de fuera de la guardia), todos, la guardia primero", () => {
    const todos = {
      visibles: [r("b", true), r("d", true), r("a", false), r("c", false)],
      otros: 0,
    };
    expect(residentesDeLaLista(lista, null, true)).toEqual(todos);
    expect(residentesDeLaLista(lista, "a", false)).toEqual(todos);
  });

  it("sin guardia configurada, los primeros seis", () => {
    const sinGuardia = Array.from({ length: 8 }, (_, i) => r(`r${i}`, false));
    const l = residentesDeLaLista(sinGuardia, null, false);
    expect(l.visibles).toHaveLength(6);
    expect(l.otros).toBe(2);
  });
});
