import { describe, expect, it } from "vitest";
import { puedeExigirFoto, seRepiteTipo } from "@/lib/dominio/pendientes-recurrentes";
import { porQueNoSePide, residentesDeLaLista, tiposDeLaLista } from "./agregar-pendiente";
import type { TipoPendiente } from "./tipos";

const sinSerie = { activa: false, admite: () => true };
const serie = (exigeFoto: boolean) => ({
  activa: true,
  exigeFoto,
  admite: (t: TipoPendiente) => seRepiteTipo(t) && (!exigeFoto || puedeExigirFoto(t)),
});

describe("«Tipo»: la lista completa, sin rápidos (n1, Ángel 6-dic)", () => {
  it("son los 10 en el orden de Ángel, con «Pendiente simple» primero", () => {
    expect(tiposDeLaLista([], sinSerie).map((t) => t.titulo)).toEqual([
      "Pendiente simple",
      "Laboratorio",
      "Hb posquirúrgica",
      "Estudio de imagen",
      "Valoración o interconsulta",
      "Transfundir",
      "Curación",
      "Material de osteosíntesis",
      "Envío a otra unidad",
      "Donadores",
    ]);
    expect(tiposDeLaLista([], sinSerie).every((t) => t.noVa === null)).toBe(true);
  });

  it("apaga los que solo admiten uno abierto (como cuando eran rápidos); los de texto, no", () => {
    const abiertos: { tipo: TipoPendiente }[] = [
      { tipo: "curacion" },
      { tipo: "hb_posquirurgica" },
      { tipo: "interconsulta" },
      { tipo: "lab_especial" },
      { tipo: "otro" },
    ];
    expect(porQueNoSePide("curacion", abiertos, sinSerie)).toBe("Ya hay uno abierto");
    expect(porQueNoSePide("hb_posquirurgica", abiertos, sinSerie)).toBe("Ya hay uno abierto");
    expect(porQueNoSePide("interconsulta", abiertos, sinSerie)).toBeNull();
    expect(porQueNoSePide("laboratorio", abiertos, sinSerie)).toBeNull();
    expect(porQueNoSePide("simple", abiertos, sinSerie)).toBeNull();
    expect(porQueNoSePide("transfundir", abiertos, sinSerie)).toBeNull();
  });

  it("con «Se repite», solo los que admite la serie; con foto, solo los de un paso", () => {
    const repite = tiposDeLaLista([], serie(false));
    expect(repite.filter((t) => t.noVa).map((t) => t.valor)).toEqual(["material"]);
    expect(repite.find((t) => t.valor === "material")?.noVa).toBe("No se repite");
    const conFoto = tiposDeLaLista([], serie(true));
    expect(conFoto.filter((t) => !t.noVa).map((t) => t.valor)).toEqual([
      "simple",
      "transfundir",
      "curacion",
    ]);
    // La Hb se cierra con su captura, no con una foto.
    expect(porQueNoSePide("hb_posquirurgica", [], serie(true))).toBe("No pide foto en cada vuelta");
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
