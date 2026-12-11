import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  codigosNuevos,
  comoBytea,
  esFaltaDePimienta,
  hmacPin,
  huellaCodigo,
  huellaParaBuscar,
  leerPimienta,
  pimientaActual,
  pimientaAnterior,
  pimientas,
  prehashParaBase,
  problemaDePimienta,
  versionDePimienta,
} from "./pimienta";

const PERSONA = "00000000-0000-0000-0000-0000000000a1";

describe("pimienta del PIN", () => {
  const pimienta = randomBytes(32);
  const base64 = pimienta.toString("base64");

  it("prehash = HMAC-SHA256(pimienta, persona:PIN) en hex de 64", () => {
    const h = hmacPin(pimienta, PERSONA, "246810");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(createHmac("sha256", pimienta).update(`${PERSONA}:246810`).digest("hex"));
  });

  it("cambia con la persona, el PIN y la pimienta", () => {
    const h = hmacPin(pimienta, PERSONA, "246810");
    expect(hmacPin(pimienta, "00000000-0000-0000-0000-0000000000a2", "246810")).not.toBe(h);
    expect(hmacPin(pimienta, PERSONA, "246811")).not.toBe(h);
    expect(hmacPin(randomBytes(32), PERSONA, "246810")).not.toBe(h);
    expect(hmacPin(pimienta, PERSONA.toUpperCase(), "246810")).toBe(h);
  });

  it("solo PIN de 6 y persona con forma de uuid", () => {
    expect(() => hmacPin(pimienta, PERSONA, "2468")).toThrow();
    expect(() => hmacPin(pimienta, "x", "246810")).toThrow();
  });

  it("sin pimienta o mal formada: FaltaPimienta con su problema, y problemaDePimienta no lanza", () => {
    expect(problemaDePimienta({})).toBe("falta");
    expect(problemaDePimienta({ ACCESO_PIMIENTA: "no es base64!" })).toBe("mal_formada");
    expect(problemaDePimienta({ ACCESO_PIMIENTA: randomBytes(16).toString("base64") })).toBe(
      "mal_formada",
    );
    expect(problemaDePimienta({ ACCESO_PIMIENTA: base64, ACCESO_PIMIENTA_ANTERIOR: "x!" })).toBe(
      "anterior_mal_formada",
    );
    expect(problemaDePimienta({ ACCESO_PIMIENTA: base64 })).toBeNull();
    try {
      pimientaActual({});
      throw new Error("debió fallar");
    } catch (e) {
      expect(esFaltaDePimienta(e)).toBe(true);
    }
  });

  it("falla cerrada sin pimienta o con una mal formada", () => {
    expect(() => pimientaActual({})).toThrow(/ACCESO_PIMIENTA/);
    expect(() => pimientaActual({ ACCESO_PIMIENTA: "  " })).toThrow(/ACCESO_PIMIENTA/);
    expect(() => pimientaActual({ ACCESO_PIMIENTA: randomBytes(16).toString("base64") })).toThrow(
      /32 bytes/,
    );
    expect(() => leerPimienta("no es base64!")).toThrow(/base64/);
    expect(pimientaActual({ ACCESO_PIMIENTA: base64 }).equals(pimienta)).toBe(true);
  });

  it("la anterior es opcional", () => {
    expect(pimientaAnterior({})).toBeNull();
    expect(pimientaAnterior({ ACCESO_PIMIENTA_ANTERIOR: base64 })?.equals(pimienta)).toBe(true);
  });

  it("huella del código = HMAC-SHA256(pimienta, 'codigo:' ‖ código) de 32 bytes", () => {
    const h = huellaCodigo(pimienta, "4829");
    expect(h).toHaveLength(32);
    expect(h.equals(createHmac("sha256", pimienta).update("codigo:4829").digest())).toBe(true);
    expect(huellaCodigo(pimienta, "4828").equals(h)).toBe(false);
    expect(huellaCodigo(randomBytes(32), "4829").equals(h)).toBe(false);
    expect(comoBytea(h)).toBe(`\\x${h.toString("hex")}`);
  });

  it("la huella solo acepta códigos normalizados de 4 números", () => {
    expect(() => huellaCodigo(pimienta, "48 29")).toThrow();
    expect(() => huellaCodigo(pimienta, "482A")).toThrow();
    expect(() => huellaCodigo(pimienta, "482")).toThrow();
    expect(() => huellaCodigo(pimienta, "48291735")).toThrow();
  });
});

describe("rotación de la pimienta (0815)", () => {
  const vieja = randomBytes(32);
  const nueva = randomBytes(32);
  const sinRotar = { ACCESO_PIMIENTA: vieja.toString("base64") };
  const rotando = {
    ACCESO_PIMIENTA: nueva.toString("base64"),
    ACCESO_PIMIENTA_ANTERIOR: vieja.toString("base64"),
  };

  it("la versión sale de la pimienta: 2…32767, estable y sin revelarla", () => {
    for (let i = 0; i < 200; i++) {
      const v = versionDePimienta(randomBytes(32));
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(32767);
    }
    expect(versionDePimienta(vieja)).toBe(versionDePimienta(Buffer.from(vieja)));
  });

  it("sin rotación: «<hex>:<v>» con la vigente", () => {
    const p = prehashParaBase(PERSONA, "246810", sinRotar);
    expect(p).toBe(`${hmacPin(vieja, PERSONA, "246810")}:${versionDePimienta(vieja)}`);
    // La forma que acepta app.prehash_partes (0815).
    expect(p).toMatch(/^[0-9a-f]{64}:[0-9]{1,5}$/);
  });

  it("rotando: la vigente y luego la anterior, con sus versiones", () => {
    const p = prehashParaBase(PERSONA, "246810", rotando);
    expect(p).toBe(
      `${hmacPin(nueva, PERSONA, "246810")}:${versionDePimienta(nueva)},` +
        `${hmacPin(vieja, PERSONA, "246810")}:${versionDePimienta(vieja)}`,
    );
    expect(p).toMatch(/^[0-9a-f]{64}:[0-9]{1,5},[0-9a-f]{64}:[0-9]{1,5}$/);
  });

  it("la anterior igual a la vigente no cuenta; dos con la misma versión fallan cerrado", () => {
    expect(
      pimientas({
        ACCESO_PIMIENTA: vieja.toString("base64"),
        ACCESO_PIMIENTA_ANTERIOR: vieja.toString("base64"),
      }).anterior,
    ).toBeNull();
    // Busca dos pimientas que choquen de versión (pasa ~1 de cada 32766): falla cerrado.
    const porVersion = new Map<number, Buffer>();
    let choque: [Buffer, Buffer] | null = null;
    for (let i = 0; i < 100_000 && !choque; i++) {
      const p = randomBytes(32);
      const v = versionDePimienta(p);
      const otra = porVersion.get(v);
      if (otra) choque = [otra, p];
      else porVersion.set(v, p);
    }
    expect(choque).not.toBeNull();
    const [a, b] = choque!;
    expect(() =>
      pimientas({
        ACCESO_PIMIENTA: a.toString("base64"),
        ACCESO_PIMIENTA_ANTERIOR: b.toString("base64"),
      }),
    ).toThrow(/misma versión/);
    expect(() => prehashParaBase(PERSONA, "246810", {})).toThrow(/ACCESO_PIMIENTA/);
  });

  it("huella para buscar un código, con la versión de cada pimienta (0824): 34 bytes, o 68 rotando", () => {
    const sola = huellaParaBuscar("4829", sinRotar);
    expect(sola).toHaveLength(34);
    expect(sola.subarray(0, 32).equals(huellaCodigo(vieja, "4829"))).toBe(true);
    expect(sola.readUInt16BE(32)).toBe(versionDePimienta(vieja));
    const doble = huellaParaBuscar("4829", rotando);
    expect(doble).toHaveLength(68);
    expect(doble.subarray(0, 32).equals(huellaCodigo(nueva, "4829"))).toBe(true);
    expect(doble.readUInt16BE(32)).toBe(versionDePimienta(nueva));
    expect(doble.subarray(34, 66).equals(huellaCodigo(vieja, "4829"))).toBe(true);
    expect(doble.readUInt16BE(66)).toBe(versionDePimienta(vieja));
  });
});

describe("códigos nuevos con su versión (0824)", () => {
  it("huella de 34 bytes: HMAC de la vigente y su versión; 64 hex sin versión para el alta en bloque", () => {
    const pimienta = randomBytes(32);
    const antes = process.env.ACCESO_PIMIENTA;
    process.env.ACCESO_PIMIENTA = pimienta.toString("base64");
    try {
      const [c] = codigosNuevos(1);
      // Para las altas en bloque (contrato con Quirófano): 64 hex, sin versión.
      expect(c.huellaHex).toBe(huellaCodigo(pimienta, c.codigo).toString("hex"));
      const bytes = Buffer.from(c.huella.slice(2), "hex");
      expect(bytes).toHaveLength(34);
      expect(bytes.subarray(0, 32).equals(huellaCodigo(pimienta, c.codigo))).toBe(true);
      expect(bytes.readUInt16BE(32)).toBe(versionDePimienta(pimienta));
      delete process.env.ACCESO_PIMIENTA;
      expect(() => codigosNuevos(1)).toThrow(/ACCESO_PIMIENTA/);
    } finally {
      if (antes === undefined) delete process.env.ACCESO_PIMIENTA;
      else process.env.ACCESO_PIMIENTA = antes;
    }
  });
});
