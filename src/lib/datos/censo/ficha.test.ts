import { describe, expect, it, vi } from "vitest";
import { PARTES_DE_FICHA, partesDeLista } from "@/lib/dominio/censo/lectura-ficha";
import { leerFicha, MINIATURAS_AL_ABRIR } from "./ficha";

const foto = (id: string, vista: string) => ({
  id,
  archivo_id: `archivo-${id}`,
  tipo: "estudio",
  modalidad: "rx",
  vista,
  creado_en: "2026-12-20T10:00:00Z",
  subido_en: "2026-12-20T10:00:00Z",
});
const FOTOS = [
  { pendiente_id: "p1", tipo: "rx_lesion", creado_en: "1", fotos: [foto("les", "ap")] },
  {
    pendiente_id: "p2",
    tipo: "rx_control",
    creado_en: "2",
    fotos: [foto("con", "ap"), foto("con-lat", "lateral")],
  },
];

/** Cliente de mentira: contesta por nombre de función y anota el orden en que se llamaron. */
function cliente(fallan: string[] = []) {
  const llamadas: string[] = [];
  const rpc = vi.fn(async (nombre: string) => {
    llamadas.push(nombre);
    await Promise.resolve();
    if (fallan.includes(nombre))
      return { data: null, error: { code: "P0001", message: `falló ${nombre}` } };
    if (nombre === "huella_de_la_pantalla") return { data: "h1", error: null };
    return { data: nombre === "fotos_de_pendientes" ? FOTOS : [], error: null };
  });
  return { llamadas, c: { schema: () => ({ rpc }) } as never };
}

describe("leerFicha", () => {
  it("lee todo, y las series se ponen al día antes del historial y la evolución", async () => {
    const { llamadas, c } = cliente();
    const llegaron: string[] = [];
    await leerFicha(c, "e", { partes: PARTES_DE_FICHA, alLlegar: (l) => llegaron.push(l.parte) });
    expect(llegaron.sort()).toEqual([...PARTES_DE_FICHA].sort());
    const lugar = (f: string) => llamadas.indexOf(f);
    for (const f of ["historial_pendientes", "evolucion_de_fotos", "series_de_estancia"])
      expect(lugar(f)).toBeGreaterThan(lugar("fn_series_al_dia"));
    expect(llamadas.filter((f) => f === "fn_series_al_dia")).toHaveLength(1);
  });

  it("si una parte falla, solo esa lo dice; sin sugerencias, los laboratorios se ven igual", async () => {
    const { c } = cliente(["adjuntos_de_estancia", "sugerencias_laboratorio"]);
    const lineas = new Map<string, boolean>();
    await leerFicha(c, "e", {
      partes: PARTES_DE_FICHA,
      alLlegar: (l) => {
        lineas.set(l.parte, l.ok);
        expect(l.estancia).toBe("e");
        if (!l.ok) expect(l.error).toBe("falló adjuntos_de_estancia");
      },
    });
    expect([...lineas].filter(([, ok]) => !ok)).toEqual([["adjuntos", false]]);
  });

  it("firma solo las placas que se abren solas, y si no se pueden firmar las fotos llegan igual", async () => {
    const { c } = cliente();
    const firmar = vi.fn(async (ids: string[]) =>
      Object.fromEntries(
        ids.map((id) => [id, { url: `https://prueba/${id}`, mime: "image/jpeg" }]),
      ),
    );
    const alLlegar = vi.fn();
    await leerFicha(c, "e", { partes: ["fotos"], alLlegar, firmar });
    expect(firmar.mock.calls).toEqual([[["archivo-les", "archivo-con"]]]);
    expect(Object.keys(alLlegar.mock.calls[0][0].direcciones)).toEqual([
      "archivo-les",
      "archivo-con",
    ]);
    firmar.mockRejectedValueOnce(new Error("Storage"));
    await leerFicha(c, "e", { partes: ["fotos"], alLlegar, firmar });
    expect(alLlegar.mock.calls[1][0]).toMatchObject({ ok: true, valor: FOTOS });
  });
});

describe("la huella del en vivo", () => {
  it("se lee antes que los datos y va con cada parte leída; la que falló no la lleva", async () => {
    const { llamadas, c } = cliente(["adjuntos_de_estancia"]);
    const huellas = new Map<string, unknown>();
    await leerFicha(c, "e", {
      partes: PARTES_DE_FICHA,
      alLlegar: (l) => huellas.set(l.parte, l.ok ? l.huella : "falló"),
    });
    for (const f of ["fotos_de_pendientes", "baterias_de", "historial_pendientes"])
      expect(llamadas.indexOf(f)).toBeGreaterThan(llamadas.indexOf("huella_de_la_pantalla"));
    expect(huellas.get("adjuntos")).toBe("falló");
    expect(huellas.get("fotos")).toBe("h1");
  });
});

describe("las miniaturas al abrir", () => {
  const adjunto = (id: string, mime = "image/jpeg", anulado_en: string | null = null) => ({
    ...foto(id, "ap"),
    mime,
    anulado_en,
  });
  const LISTA = [
    adjunto("les"),
    adjunto("a"),
    adjunto("pdf", "application/pdf"),
    adjunto("anulada", "image/jpeg", "2026-12-21T10:00:00Z"),
    ...Array.from({ length: 20 }, (_, i) => adjunto(`n${i}`)),
  ];
  const conLista = (fallaFotos = false) => {
    const rpc = async (nombre: string) =>
      nombre === "fotos_de_pendientes" && fallaFotos
        ? { data: null, error: { code: "P0001", message: "falló" } }
        : { data: nombre === "fotos_de_pendientes" ? FOTOS : LISTA, error: null };
    return { schema: () => ({ rpc }) } as never;
  };
  const verMiniaturas = () =>
    vi.fn(async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, `mini-${id}`])));

  it("van con su parte, sin repetir las de las placas ni pedir PDF o anuladas, y con tope", async () => {
    const ver = verMiniaturas();
    const alLlegar = vi.fn();
    await leerFicha(conLista(), "e", {
      partes: ["adjuntos", "fotos"],
      alLlegar,
      verMiniaturas: ver,
    });
    const de = Object.fromEntries(
      alLlegar.mock.calls.map(([l]) => [l.parte, Object.keys(l.miniaturas)]),
    );
    expect(de.fotos).toEqual(["archivo-les", "archivo-con"]);
    expect(de.adjuntos).toHaveLength(MINIATURAS_AL_ABRIR);
    expect(de.adjuntos.slice(0, 2)).toEqual(["archivo-a", "archivo-n0"]);
    expect(ver).toHaveBeenCalledTimes(2);
  });

  it("si las placas o las miniaturas fallan, la lista llega igual", async () => {
    const alLlegar = vi.fn();
    const ver = verMiniaturas().mockRejectedValue(new Error("sin base"));
    await leerFicha(conLista(true), "e", {
      partes: ["adjuntos", "fotos"],
      alLlegar,
      verMiniaturas: ver,
    });
    const lista = alLlegar.mock.calls.map(([l]) => l).find((l) => l.parte === "adjuntos");
    expect(lista).toMatchObject({ ok: true, valor: LISTA });
  });
});

describe("partesDeLista", () => {
  it("todas si no se dice cuáles; nada inventado", () => {
    expect(partesDeLista(null)).toEqual(PARTES_DE_FICHA);
    expect(partesDeLista("series,historial,series")).toEqual(["historial", "series"]);
    expect(partesDeLista("historial,personal")).toBeNull();
    expect(partesDeLista("")).toBeNull();
  });
});
