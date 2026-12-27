import { describe, expect, it } from "vitest";
import type { Contenido } from "./formatos";
import { cubreAlPendiente, queAvanza } from "./formatos-pendiente";

const estudios = (regiones: string[], lab: string[] = [], otros?: string) =>
  ({
    ...(regiones.length ? { rayos: { regiones } } : {}),
    ...(lab.length || otros ? { laboratorio: { estudios: lab, otros } } : {}),
  }) as unknown as Contenido;
const para = (x: string) => ({ para: x }) as unknown as Contenido;

describe("de qué pendiente es la hoja impresa desde «Formatos»", () => {
  it("cumple el pendiente si trae todo lo que pide, aunque lleve más", () => {
    expect(
      cubreAlPendiente("estudios", estudios(["torax"], ["bh", "tp"]), estudios([], ["bh"])),
    ).toBe("todo");
    expect(cubreAlPendiente("estudios", estudios([], ["bh"]), estudios([], ["bh", "tp"]))).toBe(
      "parte",
    );
    expect(cubreAlPendiente("estudios", estudios(["torax"]), estudios([], ["bh"]))).toBeNull();
  });

  it("los estudios escritos a mano se comparan sin acentos ni mayúsculas", () => {
    expect(
      cubreAlPendiente(
        "estudios",
        estudios([], [], "Procalcitonina, Dímero D"),
        estudios([], [], "dimero d"),
      ),
    ).toBe("todo");
  });

  it("la valoración va por el servicio; si el texto solo se parece, hay duda", () => {
    expect(cubreAlPendiente("servicios", para("Cardiología"), para("cardiologia"))).toBe("todo");
    expect(cubreAlPendiente("servicios", para("Cardiología"), para("Medicina Interna"))).toBeNull();
    expect(
      cubreAlPendiente("servicios", para("Cardiología · electrocardiograma"), para("Cardiología")),
    ).toBe("parte");
    expect(cubreAlPendiente("servicios", para(""), para("Cardiología"))).toBe("parte");
  });

  it("la de donación no cumple la de transfundir", () => {
    const donacion = { donacion: true } as unknown as Contenido;
    const transfundir = {} as Contenido;
    expect(cubreAlPendiente("transfusion", donacion, transfundir)).toBeNull();
    expect(cubreAlPendiente("transfusion", transfundir, transfundir)).toBe("todo");
  });

  it("uno completo avanza solo; varios o a medias, se pregunta; ninguno, nada", () => {
    const [a, b] = [{ id: "a" }, { id: "b" }];
    const implica = { a: estudios([], ["bh"]), b: estudios(["torax"]) };
    const elegir = (hoja: Contenido) => queAvanza("estudios", hoja, [a, b], implica);
    expect(elegir(estudios([], ["bh"]))).toEqual({ avanza: a });
    expect(elegir(estudios(["torax"], ["bh"]))).toEqual({ pregunta: [a, b] });
    expect(elegir(estudios(["mano"]))).toBeNull();
    expect(
      queAvanza("estudios", estudios([], ["bh"]), [a], { a: estudios([], ["bh", "tp"]) }),
    ).toEqual({ pregunta: [a] });
    expect(queAvanza("estudios", estudios([], ["bh"]), [a], {})).toBeNull();
  });
});
