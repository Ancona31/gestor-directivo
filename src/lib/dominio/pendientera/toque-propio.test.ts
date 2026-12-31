import { describe, expect, it } from "vitest";
import { dedos, espera, instanteDelToque, loTrajoSuToque, RECIEN_PROPIO_MS } from "./toque-propio";

describe("la hora del toque", () => {
  it("vale cuándo se tocó, aunque se procese tarde", () => {
    expect(instanteDelToque(1_000, 1_900)).toBe(1_000);
  });
  it("si no hay hora, o es de otro reloj, vale la de ahora", () => {
    for (const rara of [undefined, 0, 1_767_000_000_000, 100])
      expect(instanteDelToque(rara, 9_000)).toBe(9_000);
  });
});

describe("cuándo cayó el dedo", () => {
  const clic = { isTrusted: true, detail: 1, pointerId: 7 };
  const conDedo = (en: number) => {
    const d = dedos();
    d.cayo(7, en);
    return d;
  };
  it("vale cuando cayó: no cuando se levantó ni cuando se atendió", () => {
    expect(conDedo(1_570).hora({ ...clic, timeStamp: 1_640 }, 1_900)).toBe(1_570);
  });
  it("Safari no dice de qué dedo es el clic: es del último", () => {
    const sinDedo = { ...clic, pointerId: undefined, timeStamp: 1_640 };
    expect(conDedo(1_570).hora(sinDedo, 1_900)).toBe(1_570);
  });
  it("una tecla, un clic hecho por programa y el de otro dedo usan su hora", () => {
    const d = conDedo(1_570);
    for (const otro of [{ detail: 0 }, { isTrusted: false }, { pointerId: -1 }])
      expect(d.hora({ ...clic, ...otro, timeStamp: 1_640 }, 1_900)).toBe(1_640);
  });
  it("si el dedo deslizó, o cayó hace mucho, vale la hora del clic", () => {
    const d = conDedo(1_570);
    expect(d.hora({ ...clic, timeStamp: 9_000 }, 9_010)).toBe(9_000);
    d.cancelado();
    expect(d.hora({ ...clic, timeStamp: 1_640 }, 1_900)).toBe(1_640);
  });
  it("con otro reloj, vale la hora en que se atiende", () => {
    const epoca = 1_767_000_000_000;
    expect(conDedo(epoca).hora({ ...clic, timeStamp: epoca + 70 }, 9_000)).toBe(9_000);
    expect(conDedo(0).hora({ ...clic, timeStamp: 0 }, 900)).toBe(900);
    expect(dedos().hora({}, 900)).toBe(900);
  });
});

describe("qué espera", () => {
  const de = (clave: string, mas: object = {}) => ({
    clave,
    boton: "Hecho",
    suelto: false,
    como: "propio" as const,
    ...mas,
  });
  it("el siguiente paciente que trajo su toque", () => {
    expect(loTrajoSuToque(de("a"), de("b"))).toBe(true);
  });
  it("otro botón del mismo pendiente", () => {
    expect(loTrajoSuToque(de("a", { boton: "Voy yo" }), de("a"))).toBe(true);
  });
  it("lo mismo que ya se veía, no", () => {
    expect(loTrajoSuToque(de("a"), de("a"))).toBe(false);
  });
  it("lo que cambió otra persona, lo que volvió, lo que escogió y lo suelto no son de aquí", () => {
    for (const como of ["solo", "vuelve", "escogido"] as const)
      expect(loTrajoSuToque(de("a"), de("b", { como }))).toBe(false);
    expect(loTrajoSuToque(de("a"), de("b", { suelto: true }))).toBe(false);
    expect(loTrajoSuToque(de("a"), de(""))).toBe(false);
  });
});

describe("la espera", () => {
  function armar() {
    const r = { ahora: 0, toque: undefined as number | undefined, pintar: () => {} };
    const e = espera(RECIEN_PROPIO_MS, {
      ahora: () => r.ahora,
      toque: () => r.toque,
      alPintar: (f) => {
        r.pintar = f;
        return () => (r.pintar = () => {});
      },
    });
    /** Un toque dado en `en` y atendido en `atendido`: ¿cuenta? */
    const toca = (en: number, atendido = en) => {
      [r.toque, r.ahora] = [en, atendido];
      return !e.corre();
    };
    return { r, e, toca };
  }

  it("sin nada nuevo, todo toque cuenta", () => expect(armar().toca(5)).toBe(true));
  it("de 0.08 a 0.7 s no cuenta; a los 0.8 s, sí", () => {
    const { e, toca } = armar();
    e.empezar();
    for (const t of [80, 200, 350, 500, 700, 799]) expect(toca(t)).toBe(false);
    expect(toca(800)).toBe(true);
  });
  it("cinco al hilo, cada segundo: los cinco cuentan", () => {
    const { r, e, toca } = armar();
    for (let n = 1; n <= 5; n++) {
      expect(toca(n * 1_000)).toBe(true);
      r.ahora = n * 1_000 + 20;
      e.empezar();
    }
  });
  it("teléfono lento: cuenta desde que se pinta, y por la hora del toque", () => {
    const { r, e, toca } = armar();
    e.empezar();
    r.ahora = 1_000;
    r.pintar();
    expect(toca(500, 2_100)).toBe(false);
    expect(toca(1_700, 2_600)).toBe(false);
    expect(toca(1_800, 2_600)).toBe(true);
  });
  it("al escoger ya no espera, ni porque se pinte después", () => {
    const { r, e, toca } = armar();
    e.empezar();
    e.quitar();
    r.pintar();
    expect(toca(100)).toBe(true);
  });
  it("con la hora del toque en otro reloj, pasado el tiempo sí se puede", () => {
    const { e, toca } = armar();
    e.empezar();
    expect(toca(-60_000, 500)).toBe(false);
    expect(toca(-60_000, 900)).toBe(true);
    expect(toca(1_767_000_000_000, 900)).toBe(true);
  });
});
