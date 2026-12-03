import { describe, expect, it } from "vitest";
import { validarAgregado } from "@/lib/dominio/agregado";
import { validarNss } from "@/lib/dominio/nss";
import { trazoCode128 } from "./CodigoBarras";
import { trazoQR } from "./CodigoQR";
import { logoDePrueba } from "./logoDePrueba";
import { MEMBRETE_DE_FABRICA, aclarar, colorSeguro, textoSobre } from "./membrete";
import { MEMBRETE_CENSO_FABRICA } from "./membrete-censo";
import { PlantillaCenso } from "./plantillas/censo";
import { COLUMNAS_CENSO_FABRICA } from "./plantillas/censo-datos";
import { datosCensoDemo, datosHojaCirugiaDemo, pacientesDemo } from "./plantillas/demo";
import { PlantillaHojaCirugia } from "./plantillas/hoja-cirugia";
import { PlantillaPruebaMotor } from "./plantillas/prueba-motor";
import { paletaImpresion } from "./paleta";
import { renderizarPDF } from "./renderizar";

const texto = (pdf: Buffer) => pdf.toString("latin1");
const paginas = (pdf: Buffer) => texto(pdf).match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0;
/** [ancho, alto] de cada página según su MediaBox. */
const cajas = (pdf: Buffer) =>
  [...texto(pdf).matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);

const GENERADO = new Date("2026-11-28T16:30:00Z");
const FECHA = "2026-11-28";

describe("membrete", () => {
  it("el de fábrica es neutro: sin logo ni institución", () => {
    expect(MEMBRETE_DE_FABRICA.logo).toBeNull();
    expect(JSON.stringify(MEMBRETE_DE_FABRICA)).not.toMatch(/imss|seguro social/i);
  });

  it("colores: valida, contrasta y aclara", () => {
    expect(colorSeguro("rojo")).toBe(MEMBRETE_DE_FABRICA.color);
    expect(textoSobre("#000000")).toBe("#FFFFFF");
    expect(textoSobre("#FFFF00")).toBe("#000000");
    expect(aclarar("#000000", 1)).toBe("#ffffff");
    expect(aclarar("#204060", 0)).toBe("#204060");
  });

  it("el logo de prueba es un PNG en data URI", () => {
    const logo = logoDePrueba("#1F5D50", 32);
    expect(logo.startsWith("data:image/png;base64,")).toBe(true);
    const png = Buffer.from(logo.split(",")[1], "base64");
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
  });
});

describe("tinta de impresión", () => {
  it("monocromo: todo negro sobre blanco y sin grises claros", () => {
    const p = paletaImpresion("monocromo");
    expect(p.monocromo).toBe(true);
    for (const tono of Object.values(p.tono))
      expect(tono).toEqual({ tinta: "#000000", fondo: "#FFFFFF" });
    // Los grises de texto quedan por debajo del 50 % para sobrevivir a un umbral de 1 bit.
    for (const gris of [p.secundaria, p.terciaria])
      expect(parseInt(gris.slice(1, 3), 16)).toBeLessThan(128);
  });

  it("color conserva acentos", () => {
    expect(paletaImpresion("color").tono.rojo.tinta).not.toBe("#000000");
  });
});

describe("códigos", () => {
  it("QR: matriz cuadrada de versión válida", () => {
    const { lado, d } = trazoQR("https://gestor.invalid/x");
    expect((lado - 17) % 4).toBe(0);
    expect(d.startsWith("M0 0h7")).toBe(true); // patrón de posición arriba a la izquierda
  });

  it("Code 128: símbolos de 11 módulos más el paro de 13", () => {
    expect(trazoCode128("ABC-XYZ").modulos).toBe(11 * (7 + 2) + 13);
    expect((trazoCode128("CX-2026-000123").modulos - 13) % 11).toBe(0);
    expect(() => trazoCode128("ñ")).toThrow();
  });
});

describe("motor", () => {
  it("prueba técnica: carta vertical, varias páginas, Inter incrustada", async () => {
    const pdf = await renderizarPDF(<PlantillaPruebaMotor generadoEn={GENERADO} />);
    expect(texto(pdf).startsWith("%PDF-")).toBe(true);
    expect(paginas(pdf)).toBeGreaterThan(1);
    expect(cajas(pdf)[0]).toEqual([612, 792]);
    expect(texto(pdf)).toMatch(/\/FontName\s*\/[A-Z]{6}\+Inter-Regular/);
    expect(texto(pdf)).toMatch(/\/FontFile3/); // CFF incrustada
    expect(texto(pdf)).not.toMatch(/\/BaseFont\s*\/Helvetica/);
  }, 30_000);

  it("oficio horizontal con logo en data URI", async () => {
    const membrete = { ...MEMBRETE_DE_FABRICA, logo: logoDePrueba("#3D5A73") };
    const pdf = await renderizarPDF(
      <PlantillaPruebaMotor
        generadoEn={GENERADO}
        tamano="oficio"
        orientacion="horizontal"
        membrete={membrete}
      />,
    );
    const [ancho, alto] = cajas(pdf)[0];
    expect([ancho, alto]).toEqual([1008, 612]);
    expect(texto(pdf)).toMatch(/\/Subtype\s*\/Image/);
  }, 30_000);
});

describe("censo", () => {
  it("datos de demostración ficticios y variados", () => {
    const pacientes = pacientesDemo(FECHA);
    expect(pacientes).toHaveLength(24);
    for (const p of pacientes) {
      expect(p.nombre).toMatch(/^Paciente Prueba \d{2}$/);
      if (p.nss) expect(validarNss(p.nss, { verificadorOpcional: true }).valido).toBe(true);
      if (p.agregado) expect(validarAgregado(p.agregado, 2026).valido).toBe(true);
    }
    expect(pacientes.filter((p) => p.grave).length).toBeGreaterThan(0);
    expect(pacientes.filter((p) => p.alergias.length > 0).length).toBeGreaterThan(0);
    expect(pacientes.filter((p) => p.tercerNivel).length).toBeGreaterThan(0);
    expect(pacientes.filter((p) => p.cama === null).length).toBeGreaterThan(0);
    expect(pacientes.filter((p) => p.nss?.length === 10).length).toBeGreaterThan(0);
    expect(
      pacientes.filter((p) => p.viaIngreso === "otro_servicio" && p.otroServicio).length,
    ).toBeGreaterThan(0);
    expect(datosCensoDemo(FECHA).cirugiasDiaPrevio).toHaveLength(4);
  });

  it("de fábrica: carta horizontal, a color, con membrete; 24 pacientes caben en la 1.ª hoja", async () => {
    const datos = datosCensoDemo(FECHA, GENERADO);
    const pdf = await renderizarPDF(<PlantillaCenso datos={datos} />);
    expect(texto(pdf).startsWith("%PDF-")).toBe(true);
    expect(cajas(pdf)[0]).toEqual([792, 612]);
    expect(texto(pdf)).toMatch(/\/Subtype\s*\/Image/); // logos del membrete (data URI)
    expect(paginas(pdf)).toBe(2); // 24 pacientes en la 1.ª; las cirugías del día previo en la 2.ª
    // 48 pacientes + 4 cirugías en 2 hojas: 24 o más por hoja, a color y en monocromo.
    const doble = {
      ...datos,
      pacientes: [0, 1].flatMap((c) =>
        datos.pacientes.map((p) => ({ ...p, id: `${c}-${p.id}`, grave: c === 0 && p.grave })),
      ),
    };
    expect(paginas(await renderizarPDF(<PlantillaCenso datos={doble} />))).toBe(2);
    expect(
      paginas(
        await renderizarPDF(<PlantillaCenso datos={doble} opciones={{ tinta: "monocromo" }} />),
      ),
    ).toBe(2);
  }, 30_000);

  it("membrete de fábrica neutro: sin imágenes ni nombres institucionales", () => {
    expect(MEMBRETE_CENSO_FABRICA.imagenIzquierda).toBeNull();
    expect(MEMBRETE_CENSO_FABRICA.imagenDerecha).toBeNull();
    expect(JSON.stringify(MEMBRETE_CENSO_FABRICA)).not.toMatch(/imss|seguro social|gobierno/i);
  });

  it("membrete vacío también renderiza", async () => {
    const datos = { ...datosCensoDemo(FECHA, GENERADO), membrete: {} };
    expect(paginas(await renderizarPDF(<PlantillaCenso datos={datos} />))).toBeGreaterThanOrEqual(
      1,
    );
  }, 30_000);

  it("densidad cómoda, oficio y columnas configurables (incluidas las opcionales)", async () => {
    const datos = datosCensoDemo(FECHA, GENERADO);
    const comoda = await renderizarPDF(
      <PlantillaCenso datos={datos} opciones={{ densidad: "comoda" }} />,
    );
    expect(cajas(comoda)[0]).toEqual([792, 612]);
    expect(paginas(comoda)).toBeGreaterThan(1); // cómoda: más aire, más hojas
    const oficio = await renderizarPDF(
      <PlantillaCenso datos={datos} opciones={{ tamano: "oficio" }} />,
    );
    expect(cajas(oficio)[0]).toEqual([1008, 612]);
    const pocas = [
      ...COLUMNAS_CENSO_FABRICA.filter((c) => c !== "laboratorios" && c !== "valoraciones"),
      "tipoSangre",
      "estudiosImagen",
      "viaIngreso",
    ] as const;
    const compacto = await renderizarPDF(
      <PlantillaCenso datos={datos} opciones={{ columnas: pocas }} />,
    );
    expect(paginas(compacto)).toBeGreaterThanOrEqual(1);
  }, 30_000);

  it("sin pacientes ni cirugías no truena", async () => {
    const datos = { ...datosCensoDemo(FECHA, GENERADO), pacientes: [], cirugiasDiaPrevio: [] };
    const pdf = await renderizarPDF(<PlantillaCenso datos={datos} />);
    expect(paginas(pdf)).toBe(1);
  }, 30_000);
});

describe("hoja de cirugía", () => {
  it("carta vertical en una sola hoja", async () => {
    const pdf = await renderizarPDF(
      <PlantillaHojaCirugia datos={datosHojaCirugiaDemo("2026-11-30", GENERADO)} />,
    );
    expect(texto(pdf).startsWith("%PDF-")).toBe(true);
    expect(cajas(pdf)[0]).toEqual([612, 792]);
    expect(paginas(pdf)).toBe(1);
  }, 30_000);

  it("a color también en una hoja", async () => {
    const pdf = await renderizarPDF(
      <PlantillaHojaCirugia
        datos={datosHojaCirugiaDemo("2026-11-30", GENERADO)}
        opciones={{ tinta: "color" }}
      />,
    );
    expect(paginas(pdf)).toBe(1);
  }, 30_000);

  it("sin alergias, anticoagulado y sin material sigue en una hoja", async () => {
    const base = datosHojaCirugiaDemo("2026-11-30", GENERADO);
    const datos = {
      ...base,
      alergias: [],
      sinAlergiasConocidas: true,
      anticoagulante: "Rivaroxabán 20 mg",
      material: [],
      ayudantes: [],
    };
    const pdf = await renderizarPDF(<PlantillaHojaCirugia datos={datos} />);
    expect(paginas(pdf)).toBe(1);
  }, 30_000);
});
