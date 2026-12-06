/**
 * Reporte del piso en papel: SIEMPRE una hoja carta vertical, con un piso chico, uno normal y uno
 * de 120 pacientes; las camas se parten por cama (nunca a media cama), la letra se compacta antes
 * de pasar a otra hoja y con muchísimas camas se abrevia «… y N más». Con poppler (pdfinfo,
 * pdftotext), como el resto de las pruebas del impreso. Datos ficticios.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { armarReporteDelPiso } from "@/lib/dominio/reporte-del-piso";
import { pisoDePrueba } from "@/lib/dominio/reporte-del-piso.test-util";
import { contarHojasPDF } from "@/lib/servidor/censo-impreso";
import { anchoTexto } from "../ajustar-texto";
import { logoDePrueba } from "../logoDePrueba";
import { renderizarPDF } from "../renderizar";
import {
  abreviar,
  acomodo,
  fechaDelMembrete,
  ALTO_UTIL,
  PlantillaReporteDelPiso,
  renglonesDeCamas,
  rotuloTramo,
  type DatosReporteImpreso,
} from "./reporte-del-piso";

function datos(n: number, censables = 30): DatosReporteImpreso {
  const p = pisoDePrueba(n, censables);
  return {
    reporte: armarReporteDelPiso({ ...p, servicio: "Traumatología y Ortopedia" }),
    instituciones: ["Institución de prueba"],
    unidad: "Hospital de prueba · Unidad ficticia",
    servicio: "Servicio de Traumatología y Ortopedia",
    logoIzquierdo: logoDePrueba("#1F4E3D"),
    logoDerecho: logoDePrueba("#8A1538"),
    generadoEn: new Date("2026-12-05T13:40:00Z"),
    leyenda: "DATOS DE PRUEBA",
  };
}

function texto(pdf: Buffer): string {
  const dir = mkdtempSync(path.join(tmpdir(), "reporte-piso-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    // «-raw»: los rótulos en mayúsculas espaciadas («MOVIMIENTO») salen como palabra entera.
    return execFileSync("pdftotext", ["-raw", archivo, "-"], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function medidasHoja(pdf: Buffer): number[] {
  const dir = mkdtempSync(path.join(tmpdir(), "reporte-piso-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    const t = execFileSync("pdfinfo", ["-box", archivo], { encoding: "utf8" });
    const m = /MediaBox:\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(t)!;
    return m.slice(1).map(Number);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("una sola hoja carta vertical", () => {
  it.each([
    ["chico", 3],
    ["normal", 52],
    ["de 120 pacientes", 120],
  ])("piso %s", { timeout: 60_000 }, async (_, n) => {
    const d = datos(n as number);
    const pdf = await renderizarPDF(createElement(PlantillaReporteDelPiso, { datos: d }));
    expect(contarHojasPDF(pdf)).toBe(1);
    expect(medidasHoja(pdf)).toEqual([0, 0, 612, 792]);
    const a = acomodo(d);
    expect(a.alto).toBeLessThanOrEqual(ALTO_UTIL);
    const t = texto(pdf);
    for (const x of [
      "REPORTE DEL PISO",
      "PACIENTES A CARGO",
      "CARGA REAL",
      "SOBREOCUPACIÓN",
      "GRAVES",
      "OCUPACIÓN",
      "MOVIMIENTO",
      "QUIRÚRGICO",
      "ESTANCIA PROLONGADA",
      "Balance de camas de hoy",
      "Información directiva",
      "Dr. Jefe de Prueba",
    ])
      // Sin espacios: los rótulos espaciados salen letra por letra según la escala.
      expect(t.replace(/\s+/g, "")).toContain(x.replace(/\s+/g, ""));
    expect(t).toMatch(/Sábado 5 de diciembre de 2026 · corte a las 07:40 h/);
    expect(t).not.toMatch(/Paciente Prueba/);
    if (process.env.MUESTRA_REPORTE_PISO) {
      const dir = path.resolve("docs/capturas/v5-reporte-del-piso");
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, `reporte-del-piso-${n}.pdf`), pdf);
    }
  });

  // Con «Voluntarias de ayer» y «Pendientes que se repiten» (0602, 6 dic) el piso lleno ya no cabe
  // con la letra al 100 %: baja un paso (95 %), sin abreviar camas.
  it("piso lleno sin sobrecupo: casi letra completa, sin abreviar", () => {
    const a = acomodo(datos(30));
    expect(a.m.s).toBeGreaterThanOrEqual(0.95);
    expect(a.tope).toBe(Infinity);
  });

  it("con sobrecupo de 52 en 30 camas: apenas compacta, sin abreviar", () => {
    const a = acomodo(datos(52));
    expect(a.m.s).toBeGreaterThanOrEqual(0.9);
    expect(a.tope).toBe(Infinity);
  });

  it("piso de 120: compacta la letra y abrevia antes que pasar a otra hoja", async () => {
    const d = datos(120);
    const a = acomodo(d);
    expect(a.m.s).toBeLessThan(1);
    const pdf = await renderizarPDF(createElement(PlantillaReporteDelPiso, { datos: d }));
    expect(contarHojasPDF(pdf)).toBe(1);
    if (a.tope !== Infinity) expect(texto(pdf)).toMatch(/… y \d+ más/);
  }, 60_000);

  it("con 400 pacientes, abrevia y sigue en una hoja", async () => {
    const d = datos(400, 120);
    const a = acomodo(d);
    expect(a.tope).toBeLessThan(Infinity);
    const pdf = await renderizarPDF(createElement(PlantillaReporteDelPiso, { datos: d }));
    expect(contarHojasPDF(pdf)).toBe(1);
    expect(texto(pdf)).toMatch(/… y \d+ más/);
  }, 60_000);

  it("sin logos ni camas censables también sale", async () => {
    const d = { ...datos(4, 0), logoIzquierdo: null, logoDerecho: null, instituciones: [] };
    expect(d.reporte.barra).toBeNull();
    const pdf = await renderizarPDF(createElement(PlantillaReporteDelPiso, { datos: d }));
    expect(contarHojasPDF(pdf)).toBe(1);
  }, 60_000);
});

describe("fecha del membrete: el día de guardia", () => {
  const zona = "America/Mexico_City";
  it("de día, la fecha del calendario y la hora del corte", () => {
    expect(fechaDelMembrete("2026-12-05", new Date("2026-12-05T13:40:00Z"), zona)).toBe(
      "Sábado 5 de diciembre de 2026 · corte a las 07:40 h",
    );
  });
  it("de madrugada, la guardia que sigue corriendo y el corte aparte", () => {
    expect(fechaDelMembrete("2026-12-05", new Date("2026-12-06T09:10:00Z"), zona)).toBe(
      "Guardia del sábado 5 de diciembre de 2026 · corte: 6 dic 2026 a las 03:10 h",
    );
  });
  it("sin día, como antes", () => {
    expect(fechaDelMembrete(null, new Date("2026-12-05T13:40:00Z"), zona)).toBe(
      "Sábado 5 de diciembre de 2026 · corte a las 07:40 h",
    );
  });
});

describe("camas partidas con sangría", () => {
  const cs = Array.from({ length: 30 }, (_, i) => ({ cama: String(200 + i) }));
  it("cada renglón cabe en su ancho y ninguna cama se parte", () => {
    const rs = renglonesDeCamas(cs, 120, 7.3);
    expect(rs.length).toBeGreaterThan(1);
    expect(rs.flat().map((c) => c.cama)).toEqual(cs.map((c) => c.cama));
    for (const r of rs)
      expect(anchoTexto(r.map((c) => c.cama).join(" · "), 7.3)).toBeLessThanOrEqual(120);
  });
  it("abreviar deja «… y N más»", () => {
    expect(abreviar(cs, 5).map((c) => c.cama)).toEqual([
      "200",
      "201",
      "202",
      "203",
      "204",
      "… y 25 más",
    ]);
    expect(abreviar(cs, 40)).toHaveLength(30);
  });
  it("el rótulo de un tramo angosto se queda con la cifra o con nada", () => {
    const x = { clave: "otros" as const, n: 14, texto: "en otros servicios" };
    expect(rotuloTramo(x, 200, 6.2)).toBe("14 en otros servicios");
    expect(rotuloTramo(x, 20, 6.2)).toBe("14");
    expect(rotuloTramo(x, 5, 6.2)).toBe("");
  });
});
