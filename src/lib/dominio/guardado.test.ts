import { describe, expect, it } from "vitest";
import {
  choqueDeError,
  claveDe,
  clavesDeGuardado,
  congelar,
  juntarTextos,
  quienLoCambio,
  quienYCuando,
  vistoTrasChoque,
  type Choque,
} from "./guardado";

const EN = "2026-12-25T16:42:00.000Z";
const LUNA = { nombre: "Ana Luna", tipo: "residente", grado: "R3", tu: false };
const error = (hint: string, details: unknown) => ({
  code: "PT409",
  message: "x",
  hint,
  details: typeof details === "string" ? details : JSON.stringify(details),
});

describe("lo visto al abrir", () => {
  it("no cambia aunque cambie el original", () => {
    const datos = { alergias: ["Penicilina"] };
    const visto = congelar(datos);
    datos.alergias.push("Látex");
    expect(visto.alergias).toEqual(["Penicilina"]);
  });

  it("«Poner lo mío» pasa a ver lo que se enseñó, y conserva lo demás", () => {
    const choque: Choque = {
      tipo: "cambio",
      datos: [{ dato: "cama", ahora: "208", por: null, en: null }],
    };
    expect(vistoTrasChoque(congelar({ cama: "201", ajena: false }), choque)).toEqual({
      cama: "208",
      ajena: false,
    });
  });
});

describe("el choque que contesta la base", () => {
  it("lee qué hay, quién y cuándo", () => {
    const datos = [{ dato: "cama", ahora: "208", por: LUNA, en: EN }];
    expect(choqueDeError(error("dato_cambio", { datos }))).toEqual({ tipo: "cambio", datos });
    expect(choqueDeError(error("confirmar_quitar", { datos }))?.tipo).toBe("confirmar");
  });

  it("sin saber quién, sigue siendo choque", () => {
    expect(
      choqueDeError(
        error("dato_cambio", { datos: [{ dato: "cama", ahora: null, por: null, en: null }] }),
      ),
    ).toEqual({ tipo: "cambio", datos: [{ dato: "cama", ahora: null, por: null, en: null }] });
  });

  it("de otro servicio llega solo el nombre: se dice sin tipo ni grado", () => {
    const choque = choqueDeError(
      error("dato_cambio", {
        datos: [{ dato: "sala", ahora: "2", por: { nombre: "Ana Luna", tu: false }, en: null }],
      }),
    );
    const dato = choque?.tipo === "cambio" ? choque.datos[0] : null;
    expect(dato?.por).toEqual({ nombre: "Ana Luna", tipo: null, grado: null, tu: false });
    expect(dato && quienYCuando(dato)).toBe("Luna");
  });

  it("lee el egreso", () => {
    expect(
      choqueDeError(error("egresado", { egreso: { tipo: "alta", por: LUNA, en: EN } })),
    ).toEqual({ tipo: "egresado", egreso: { tipo: "alta", por: LUNA, en: EN } });
  });

  it("lo que no es choque o no se entiende es null: se trata como error común", () => {
    expect(choqueDeError(error("conflicto_version", ""))).toBeNull();
    expect(choqueDeError(error("dato_cambio", "no es json"))).toBeNull();
    expect(choqueDeError(error("dato_cambio", { datos: [] }))).toBeNull();
    expect(choqueDeError(error("dato_cambio", { datos: [{ ahora: 1 }] }))).toBeNull();
    expect(choqueDeError(error("egresado", {}))).toBeNull();
    expect(choqueDeError({ hint: "dato_cambio" })).toBeNull();
  });
});

describe("quién y cuándo", () => {
  const ahora = Date.parse(EN) + 2 * 60_000;
  it("con la hora de la unidad", () => {
    expect(quienYCuando({ por: LUNA, en: EN }, "America/Mexico_City", ahora)).toBe(
      "R3 Luna · 10:42, hace 2 min",
    );
    expect(quienYCuando({ por: LUNA, en: EN }, "America/Tijuana", ahora)).toBe(
      "R3 Luna · 08:42, hace 2 min",
    );
  });
  it("sin zona no inventa la hora; de hace días, tampoco la dice", () => {
    expect(quienYCuando({ por: LUNA, en: EN }, null, ahora)).toBe("R3 Luna · hace 2 min");
    expect(quienYCuando({ por: LUNA, en: EN }, "America/Mexico_City", ahora + 3 * 86_400_000)).toBe(
      "R3 Luna · hace 3 días",
    );
  });
  it("«Tú» si fue la misma persona; sin datos, vacío", () => {
    expect(quienYCuando({ por: { ...LUNA, tu: true }, en: EN }, null, ahora)).toBe(
      "Tú · hace 2 min",
    );
    expect(quienYCuando({ por: null, en: EN }, null, ahora)).toBe("hace 2 min");
    expect(quienYCuando({ por: null, en: null })).toBe("");
  });
});

describe("«Guardar los dos»", () => {
  it("junta sin repetir", () => {
    expect(juntarTextos("Sangrado", "Fiebre ")).toBe("Sangrado\nFiebre");
    expect(juntarTextos("Sangrado", "Sangrado y fiebre")).toBe("Sangrado y fiebre");
    expect(juntarTextos("Sangrado y fiebre", "fiebre")).toBe("Sangrado y fiebre");
    expect(juntarTextos("", "Fiebre")).toBe("Fiebre");
    expect(juntarTextos("Sangrado", "")).toBe("Sangrado");
  });
});

describe("la clave contra repetidos", () => {
  it("es la misma al reintentar lo mismo y otra si cambia el dato", () => {
    let n = 0;
    const nueva = () => `k${++n}`;
    const a = claveDe(null, { cama: "214" }, nueva);
    const b = claveDe(a, { cama: "214" }, nueva);
    const c = claveDe(b, { cama: "215" }, nueva);
    expect([a.clave, b.clave, c.clave]).toEqual(["k1", "k1", "k2"]);
  });

  it("«Poner lo mío» es otro guardado, aunque la otra persona regresó el dato a lo que se vio al abrir", () => {
    let n = 0;
    const { clave, soltar } = clavesDeGuardado(() => `k${++n}`);
    const visto = congelar({ cama: "201" });
    const mandar = (v: object) => clave(["208", v]);
    expect(mandar(visto)).toBe("k1");
    expect(mandar(visto)).toBe("k1"); // se perdió la respuesta y repite
    const regreso: Choque = {
      tipo: "cambio",
      datos: [{ dato: "cama", ahora: "201", por: null, en: EN }],
    };
    const poner = () => {
      soltar(regreso);
      return mandar(vistoTrasChoque(visto, regreso));
    };
    expect(poner()).toBe("k2");
    expect(poner()).toBe("k2"); // también se perdió esta respuesta
    soltar({ ...regreso }); // vuelve a chocar: otra tarjeta
    expect(mandar(visto)).toBe("k3");
    soltar(); // ya se guardó
    expect(mandar(visto)).toBe("k4");
  });
});

describe("quién cambió lo que ya no está", () => {
  it("lo dice si la base lo trae; si no, null", () => {
    const e = error("conflicto_version", { por: LUNA, en: EN });
    expect(quienLoCambio(e)).toEqual({ por: LUNA, en: EN });
    expect(quienLoCambio(error("conflicto_version", { por: null, en: EN }))).toEqual({
      por: null,
      en: EN,
    });
    expect(quienLoCambio(error("conflicto_version", ""))).toBeNull();
    expect(quienLoCambio(error("conflicto_version", "Clave (x)"))).toBeNull();
    expect(quienLoCambio(error("dato_cambio", { por: LUNA, en: EN }))).toBeNull();
  });
});
