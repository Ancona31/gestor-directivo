import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_MATERIAL,
  CATEGORIA_PROPIA,
  agregarOtroNombre,
  claveDeMaterial,
  comparable,
  consultaSuficiente,
  contarClaves,
  esCategoria,
  formatearClave,
  mensajeDeErrorMaterial,
  normalizarConsulta,
  otrosNombresValidos,
  quitarOtroNombre,
  validarNombreCorto,
} from "./claves";

describe("lo que teclea el usuario", () => {
  it("normaliza la consulta sin cambiar su sentido", () => {
    expect(normalizarConsulta("  tornillo   cortical  4.5 ")).toBe("tornillo cortical 4.5");
    expect(normalizarConsulta(null)).toBe("");
    expect(normalizarConsulta("x".repeat(300))).toHaveLength(200);
  });

  it("pregunta desde dos letras o tres dígitos de clave", () => {
    expect(consultaSuficiente("t")).toBe(false);
    expect(consultaSuficiente("dc")).toBe(true);
    expect(consultaSuficiente(" . ")).toBe(false);
    expect(consultaSuficiente("06")).toBe(false);
    expect(consultaSuficiente("060")).toBe(true);
    expect(consultaSuficiente("060.8")).toBe(true);
    expect(consultaSuficiente("4.5")).toBe(true);
  });

  it("compara sin acentos ni mayúsculas", () => {
    expect(comparable("  Prótesis  de CADERA ")).toBe("protesis de cadera");
  });
});

describe("clave de 10 dígitos", () => {
  it("se escribe con o sin puntos", () => {
    expect(formatearClave("0608991808")).toBe("060.899.1808");
    expect(formatearClave("060.899.1808")).toBe("060.899.1808");
    expect(formatearClave(" 060 899 1808 ")).toBe("060.899.1808");
    expect(formatearClave("537.077.0116")).toBe("537.077.0116");
  });

  it("rechaza lo que no son 10 dígitos", () => {
    expect(formatearClave("060.899")).toBeNull();
    expect(formatearClave("06089918081")).toBeNull();
    expect(formatearClave(42)).toBeNull();
  });
});

describe("nombre corto", () => {
  it("vacío vuelve al de fábrica", () => {
    expect(validarNombreCorto("   ")).toEqual({ ok: true, valor: null });
  });

  it("limpia espacios y respeta los límites", () => {
    expect(validarNombreCorto("  Cortical   4.5 ")).toEqual({ ok: true, valor: "Cortical 4.5" });
    expect(validarNombreCorto("X")).toMatchObject({ ok: false });
    expect(validarNombreCorto("x".repeat(81))).toMatchObject({ ok: false });
    expect(validarNombreCorto("x".repeat(80))).toMatchObject({ ok: true });
  });
});

describe("otros nombres (chips)", () => {
  it("agrega limpio y sin repetir sin acentos ni mayúsculas", () => {
    expect(agregarOtroNombre(["DCP 3.5"], "  placa   recta ")).toEqual({
      ok: true,
      lista: ["DCP 3.5", "placa recta"],
    });
    const r = agregarOtroNombre(["Esponjosa"], "ESPÓNJOSA");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("ya está");
  });

  it("rechaza vacíos, muy cortos, muy largos y más de 20", () => {
    expect(agregarOtroNombre([], " ").ok).toBe(false);
    expect(agregarOtroNombre([], "x").ok).toBe(false);
    expect(agregarOtroNombre([], "x".repeat(61)).ok).toBe(false);
    const veinte = Array.from({ length: 20 }, (_, i) => `nombre ${i}`);
    expect(agregarOtroNombre(veinte, "otro más").ok).toBe(false);
  });

  it("quita solo el elegido", () => {
    expect(quitarOtroNombre(["a1", "b2", "c3"], "b2")).toEqual(["a1", "c3"]);
  });

  it("valida la lista completa que llega del cliente", () => {
    expect(otrosNombresValidos([])).toBe(true);
    expect(otrosNombresValidos(["tornillo 4.5", "el gordo"])).toBe(true);
    expect(otrosNombresValidos(["uno", "Úno"])).toBe(false);
    expect(otrosNombresValidos(["ok", 3])).toBe(false);
    expect(otrosNombresValidos("uno")).toBe(false);
    expect(otrosNombresValidos(Array.from({ length: 21 }, (_, i) => `n ${i}`))).toBe(false);
  });
});

describe("la clave como la guarda la base", () => {
  it.each([
    ["060.899.1808", "060.899.1808"],
    ["0608991808", "060.899.1808"],
    [" ort-001 ", "ORT-001"],
    ["ort  001/a", "ORT 001/A"],
    ["12", "12"],
  ])("%j → %s", (texto, clave) => expect(claveDeMaterial(texto)).toBe(clave));

  it.each([null, 5, "", "A", "-A1", "A1-", "Ñ-01", "A_1", "A".repeat(21)])("%j no lo es", (texto) =>
    expect(claveDeMaterial(texto)).toBeNull(),
  );
});

describe("categorías y textos", () => {
  it("son las 14 de la maqueta, y antes las propias del servicio", () => {
    expect(CATEGORIAS_MATERIAL).toHaveLength(15);
    expect(CATEGORIAS_MATERIAL[0]).toBe(CATEGORIA_PROPIA);
    expect(esCategoria("Placas")).toBe(true);
    expect(esCategoria("Cardiología")).toBe(false);
    expect(esCategoria(null)).toBe(false);
  });

  it("cuenta claves en español", () => {
    expect(contarClaves(1)).toBe("1 clave");
    expect(contarClaves(548)).toBe("548 claves");
  });

  it("traduce los errores de la base a mensajes llanos", () => {
    expect(mensajeDeErrorMaterial({ code: "42501" })).toContain("jefe del servicio");
    expect(mensajeDeErrorMaterial({ code: "PT409" })).toContain("al mismo tiempo");
    expect(
      mensajeDeErrorMaterial({
        code: "22023",
        message: "Ese nombre corto ya es de la clave 060.899.0305",
      }),
    ).toBe("Ese nombre corto ya es de la clave 060.899.0305.");
    expect(mensajeDeErrorMaterial({ code: "XX000", message: "boom" })).toBe(
      "No se pudo guardar. Vuelve a intentarlo.",
    );
  });
});
