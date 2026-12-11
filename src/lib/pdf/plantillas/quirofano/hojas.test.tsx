import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { describe, expect, it } from "vitest";
import { contarHojasPDF } from "@/lib/servidor/censo-impreso";
import { logoDePrueba } from "../../logoDePrueba";
import { renderizarPDF } from "../../renderizar";
import { COLOR_CABECERA_CENSO } from "../censo-estilos";
import { hojaDelDiaDemo, hojasQuirurgicasDemo, RENGLONES_DEMO } from "./demo";
import {
  camposHojaDelDia,
  COLUMNAS_HOJA_DIA,
  gruposHojaDelDia,
  marcaReimpresa,
  MEMBRETE_QUIROFANO_FABRICA,
  paletaQuirofano,
  pieHojaDelDia,
  PlantillaHojaDelDia,
  PlantillaHojasQuirurgicas,
  turnoYHora,
  type MembreteQuirofano,
} from "./hojas";

/*
 * Impresos de Quirófano (Q3A): la estética del censo (cabecera del color de la unidad, grupos
 * verde claro, rejilla gris), el tamaño de hoja de cada uno, lo que llevan y lo que NO llevan (el
 * recuadro «Anotaciones en quirófano», que Ángel pidió quitar). MUESTRA_QUIROFANO=1 deja los PDF en
 * docs/capturas/q3a-publicar-y-hojas/ para compararlos con la maqueta.
 */

const MEMBRETE: MembreteQuirofano = {
  ...MEMBRETE_QUIROFANO_FABRICA,
  instituciones: ["Institución de prueba"],
  unidad: "Hospital General de Prueba",
  servicio: "Ortopedia",
  logo: logoDePrueba("#1F4E3D"),
  zona: ZONA_HORARIA,
};

function conPdf<T>(pdf: Buffer, f: (archivo: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), "quirofano-pdf-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    return f(archivo);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const texto = (pdf: Buffer) =>
  conPdf(pdf, (a) => execFileSync("pdftotext", ["-raw", a, "-"], { encoding: "utf8" }));
const caja = (pdf: Buffer) =>
  conPdf(pdf, (a) => {
    const t = execFileSync("pdfinfo", ["-box", a], { encoding: "utf8" });
    return /MediaBox:\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(t)!.slice(1).map(Number);
  });
const plano = (x: string) => x.replace(/\s+/g, " ");

function guardarMuestra(nombre: string, pdf: Buffer) {
  if (!process.env.MUESTRA_QUIROFANO) return;
  const dir = path.resolve("docs/capturas/q3a-publicar-y-hojas");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, nombre), pdf);
}

describe("paleta: la del censo impreso", () => {
  it("cabecera del color de la unidad y grupos en su versión clara", () => {
    const p = paletaQuirofano(COLOR_CABECERA_CENSO);
    expect(p.inst).toBe("#1F4E3D");
    expect(p.clara).toBe("#e4eae8");
    expect(MEMBRETE_QUIROFANO_FABRICA.color).toBe(COLOR_CABECERA_CENSO);
  });
  it("las columnas de la hoja del día suman el ancho útil", () => {
    expect(COLUMNAS_HOJA_DIA.reduce((s, c) => s + c.ancho, 0)).toBeCloseTo(100, 5);
    expect(COLUMNAS_HOJA_DIA.map((c) => c.titulo)).toEqual([
      "Hora",
      "Paciente",
      "NSS y agregado",
      "Cama u origen",
      "Diagnóstico",
      "Cirugía",
      "Cirujano",
      "Material",
      "Sangre",
      "Avisos",
    ]);
  });
});

describe("hoja del día", () => {
  it("por sala y turno, en orden; los turnos sin cirugías lo dicen", () => {
    const g = gruposHojaDelDia(hojaDelDiaDemo());
    expect(g.map((x) => `${x.titulo}|${x.filas.length}`)).toEqual([
      "Sala 1 · Turno matutino|2",
      "Sala 1 · Turno vespertino|2",
      "Sala 1 · Turno nocturno|1",
      "Sala 2 · Turno matutino|1",
      "Sala 2 · Turno vespertino|0",
      "Sala 2 · Turno nocturno|0",
    ]);
    expect(g[4].detalle).toBe("14:00–20:30 · sin cirugías");
  });

  it("campos de la cabecera: tentativa o publicada con su versión", () => {
    expect(Object.fromEntries(camposHojaDelDia(hojaDelDiaDemo()))).toEqual({
      Fecha: "11/12/2026",
      Salas: "Sala 1, Sala 2",
      Cirugías: "6",
      "Piso / externa": "3 / 3",
      "Material confirmado": "3 de 6",
      "Con sangre": "3",
      Programación: "Publicada · v2",
    });
    expect(Object.fromEntries(camposHojaDelDia(hojaDelDiaDemo(false))).Programación).toBe(
      "Tentativa",
    );
    expect(pieHojaDelDia(hojaDelDiaDemo(), ZONA_HORARIA)).toBe(
      "Hoja del día · viernes 11 de diciembre · Publicada el jue 10 dic 13:05 por Dr. Julio César Chan Medina · Generada el 10/12/2026 13:20 (hora local)",
    );
  });

  it(
    "carta horizontal, una hoja, con todas sus columnas y avisos",
    { timeout: 60_000 },
    async () => {
      const pdf = await renderizarPDF(
        createElement(PlantillaHojaDelDia, { hoja: hojaDelDiaDemo(), membrete: MEMBRETE }),
      );
      guardarMuestra("hoja-del-dia.pdf", pdf);
      expect(caja(pdf)).toEqual([0, 0, 792, 612]);
      expect(contarHojasPDF(pdf)).toBe(1);
      const t = plano(texto(pdf));
      for (const x of [
        "Hospital General de Prueba",
        "Ortopedia · Hoja del día",
        "DATOS DE PRUEBA",
        "Sala 1 · Turno matutino",
        "Sala 2 · Turno vespertino",
        "Rodolfo Canché Pech",
        "4108236517",
        "Consulta externa",
        "Cama 305",
        "CIE-10 M17.1",
        "CIE-9 81.54",
        "Prótesis total de rodilla",
        "Confirmado",
        "Sin existencia",
        "Alergia: penicilina",
        "Rh negativo: cruzar 2 paquetes O−",
        "Cambió después de publicar: antes 10:30",
        "Publicada · v2",
        "Argus · Hoja 1 de 1",
      ])
        expect(t).toContain(x);
    },
  );

  it(
    "un día largo se reparte en varias hojas con su cabecera y su encabezado",
    { timeout: 60_000 },
    async () => {
      const h = hojaDelDiaDemo();
      const muchas = Array.from({ length: 40 }, (_, i) => ({
        ...RENGLONES_DEMO[i % RENGLONES_DEMO.length],
        id: `x${i}`,
        cirugiaId: `cx${i}`,
      }));
      const pdf = await renderizarPDF(
        createElement(PlantillaHojaDelDia, {
          hoja: { ...h, cirugias: muchas },
          membrete: MEMBRETE,
        }),
      );
      const n = contarHojasPDF(pdf);
      expect(n).toBeGreaterThan(1);
      const t = texto(pdf);
      expect(t.match(/Ortopedia · Hoja del día/g)?.length).toBe(n);
      expect(t.match(/NSS y agregado/g)?.length).toBe(n);
      expect(t).toContain(`Argus · Hoja ${n} de ${n}`);
    },
  );
});

describe("hojas quirúrgicas", () => {
  it(
    "una carta vertical por cirugía, con QR, folio y firmas; SIN «Anotaciones en quirófano»",
    { timeout: 60_000 },
    async () => {
      const hojas = hojasQuirurgicasDemo();
      const pdf = await renderizarPDF(
        createElement(PlantillaHojasQuirurgicas, {
          hojas,
          membrete: MEMBRETE,
          origen: "https://argus.ejemplo",
        }),
      );
      guardarMuestra("hojas-quirurgicas.pdf", pdf);
      expect(caja(pdf)).toEqual([0, 0, 612, 792]);
      expect(contarHojasPDF(pdf)).toBe(6);
      const t = plano(texto(pdf));
      for (const x of [
        "Ortopedia · Hoja quirúrgica",
        "Rodolfo Canché Pech",
        "Diagnóstico preoperatorio",
        "Cirugía planeada",
        "Turno matutino, primera hora · 08:00",
        "Escanea para registrar cómo terminó la cirugía",
        "ORT-000001",
        "Hoja de consumo de enfermería",
        "Matrícula 99112233",
        "Paquetes globulares",
        "Material de osteosíntesis",
        "Avisos y notas para quirófano",
        "Decúbito supino, torniquete neumático",
        "Cirujano · matrícula y firma",
        "Anestesiología · nombre y firma",
        "Reimpresa · cambió después de publicar (antes 10:30) · sustituye a la anterior",
        "Argus · Hoja 1 de 6",
        "Argus · Hoja 6 de 6",
      ])
        expect(t).toContain(x);
      expect(t).not.toMatch(/Anotaciones/i);
      // El token nunca se imprime como texto: solo va dentro del QR.
      expect(t).not.toContain("TokenDePrueba");
    },
  );

  it("marca de reimpresa y turno y hora", () => {
    const c = hojasQuirurgicasDemo().hojas[1].cambio;
    expect(marcaReimpresa(c)).toBe(
      "Reimpresa · cambió después de publicar (antes 10:30) · sustituye a la anterior",
    );
    expect(marcaReimpresa(null)).toBeNull();
    expect(marcaReimpresa({ ...c!, tipo: "nueva", antes: null })).toBe(
      "Se agregó después de publicar · sustituye a la lista anterior",
    );
    expect(turnoYHora(RENGLONES_DEMO[1])).toBe("Turno matutino, segunda cirugía, 11:15");
    expect(turnoYHora(RENGLONES_DEMO[0])).toBe("Turno matutino, primera hora · 08:00");
  });
});
