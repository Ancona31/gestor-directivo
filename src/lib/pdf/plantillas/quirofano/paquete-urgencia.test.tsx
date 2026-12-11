/**
 * Paquete de urgencia en papel (quirofano-dia.md §2): una hoja por página, carta vertical; tres
 * hojas con sangre (solicitud con QR, laboratorios, banco de sangre con su tabla de cruce) y dos
 * sin sangre; nunca una hoja de más, ni con los textos al tope. Con poppler (pdfinfo, pdftotext),
 * como el resto de las pruebas del impreso. Datos ficticios.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { contarHojasPDF } from "@/lib/servidor/censo-impreso";
import { logoDePrueba } from "../../logoDePrueba";
import { renderizarPDF } from "../../renderizar";
import {
  hojasDePaquete,
  PlantillaPaqueteUrgencia,
  renglonesDeCruce,
  tipoImpreso,
  tope,
  type DatosPaqueteUrgencia,
} from "./paquete-urgencia";

function datos(cambio: Partial<DatosPaqueteUrgencia> = {}): DatosPaqueteUrgencia {
  return {
    identidad: {
      instituciones: ["Institución de prueba"],
      unidad: "Hospital de prueba · Unidad ficticia",
      servicio: "Traumatología y Ortopedia",
      logo: logoDePrueba("#1F4E3D"),
      logoSecundario: logoDePrueba("#7A5A1E"),
    },
    folio: "UR-261210-01",
    urlCierre: "https://argus.ejemplo/q/token-de-prueba-0123456789abcdefghijklmnopq",
    entradaEn: new Date("2026-12-10T09:40:00Z"),
    zona: "America/Mexico_City",
    guardiaTexto: "Guardia del miércoles 9 de diciembre",
    motivo: "Fractura expuesta",
    paciente: {
      nombre: "Paciente Prueba Urgencia",
      nss: "4119903374",
      agregado: "1M1998OR",
      edad: 28,
      sexo: "M",
      cama: "306-B",
      provisional: false,
    },
    diagnostico: { cie10: "S82.2", texto: "Fractura expuesta de diáfisis de tibia derecha" },
    procedimiento: { cie9: "78.17", texto: "Lavado quirúrgico y fijación externa de tibia" },
    cirujano: { nombre: "Dr. Médico de Prueba Uno", matricula: "95000005" },
    solicito: "Residente de Prueba (R4)",
    sangre: { paquetes: 2, tipo: "O+" },
    material: "Fijador externo",
    leyenda: "DATOS DE PRUEBA",
    generadoEn: new Date("2026-12-10T09:45:00Z"),
    ...cambio,
  };
}

async function pdfDe(d: DatosPaqueteUrgencia): Promise<Buffer> {
  return renderizarPDF(createElement(PlantillaPaqueteUrgencia, { datos: d }));
}

function conArchivo<T>(pdf: Buffer, f: (archivo: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), "paquete-urgencia-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    return f(archivo);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** El texto de cada página, por separado (los renglones partidos se unen con un espacio). */
function paginas(pdf: Buffer, n: number): string[] {
  return conArchivo(pdf, (archivo) =>
    Array.from({ length: n }, (_, i) =>
      execFileSync("pdftotext", ["-raw", "-f", String(i + 1), "-l", String(i + 1), archivo, "-"], {
        encoding: "utf8",
      }).replace(/\s+/g, " "),
    ),
  );
}

function medidas(pdf: Buffer): string {
  return conArchivo(pdf, (archivo) => execFileSync("pdfinfo", [archivo], { encoding: "utf8" }));
}

describe("Paquete de urgencia", () => {
  it("con sangre: tres hojas carta vertical, una por página, en su orden", async () => {
    const pdf = await pdfDe(datos());
    expect(contarHojasPDF(pdf)).toBe(3);
    expect(medidas(pdf)).toMatch(/Page size:\s+612 x 792 pts/);
    const [h1, h2, h3] = paginas(pdf, 3);
    expect(h1).toContain("Solicitud quirúrgica de urgencia");
    expect(h1).toContain("Escanea para registrar cómo terminó la cirugía");
    expect(h1).toContain(
      "Urgencia · Fractura expuesta · entró 03:40 · Guardia del miércoles 9 de diciembre",
    );
    expect(h1).toContain("Hoja 1 de 3");
    expect(h1).toContain("UR-261210-01");
    expect(h1).not.toContain("Anotaciones en quirófano");
    expect(h2).toContain("Laboratorios de urgencia");
    expect(h2).toContain("Biometría hemática completa");
    expect(h2).toContain("Tiempos de coagulación: TP, TTPa e INR");
    expect(h2).toContain("UR-261210-01-L");
    expect(h2).toContain("Hoja 2 de 3");
    expect(h3).toContain("Solicitud al banco de sangre");
    // Según la versión de pdftotext, el texto en negrita dentro de un renglón sale con o sin
    // espacios entre palabras: se compara sin espacios.
    expect(h3.replace(/\s+/g, "")).toContain("Incluyepruebascruzadas.");
    expect(h3).toContain("Quién cruzó");
    expect(h3).toContain("UR-261210-01-B");
    expect(h3).toContain("Hoja 3 de 3");
    // Todas con la identidad de la unidad y la leyenda de prueba.
    for (const h of [h1, h2, h3]) {
      expect(h).toContain("Hospital de prueba · Unidad ficticia");
      expect(h).toContain("DATOS DE PRUEBA");
    }
  });

  it("sin sangre: dos hojas (no hay hoja aparte de pruebas cruzadas)", async () => {
    const d = datos({ sangre: null });
    expect(hojasDePaquete(d)).toBe(2);
    const pdf = await pdfDe(d);
    expect(contarHojasPDF(pdf)).toBe(2);
    const [h1, h2] = paginas(pdf, 2);
    expect(h1).toContain("No se solicitan");
    expect(h1).toContain("No requiere sangre");
    expect(h1).toContain("Hoja 1 de 2");
    expect(h2).toContain("Hoja 2 de 2");
    expect(h1 + h2).not.toContain("banco de sangre hace el cruce");
  });

  it("paciente provisional sin NSS y urgencia ya cerrada (sin QR)", async () => {
    const pdf = await pdfDe(
      datos({
        urlCierre: null,
        sangre: { paquetes: 1, tipo: "sin_tipificar" },
        paciente: {
          nombre: "Paciente Sin NSS",
          nss: null,
          agregado: null,
          edad: null,
          sexo: null,
          cama: null,
          provisional: true,
        },
      }),
    );
    expect(contarHojasPDF(pdf)).toBe(3);
    const [h1, , h3] = paginas(pdf, 3);
    expect(h1).toContain("Sin NSS por ahora");
    expect(h1).toContain("Paciente sin NSS por ahora: se completa después.");
    expect(h1).toContain("esta copia no lleva código de cierre");
    expect(h1).not.toContain("Escanea para registrar");
    expect(h3).toContain("Sin tipificar: tipificar antes de cruzar");
  });

  it("nunca pasa de una hoja por página, ni con todo al tope", async () => {
    const largo = (n: number) => "Texto muy largo de prueba ".repeat(40).slice(0, n);
    const pdf = await pdfDe(
      datos({
        identidad: {
          instituciones: [largo(200), largo(200), largo(200)],
          unidad: largo(200),
          servicio: largo(120),
          logo: logoDePrueba("#1F4E3D"),
          logoSecundario: logoDePrueba("#7A5A1E"),
        },
        motivo: largo(120),
        paciente: {
          nombre: largo(120),
          nss: "4119903374",
          agregado: "1M1998OR",
          edad: 120,
          sexo: "F",
          cama: "12345678",
          provisional: false,
        },
        diagnostico: { cie10: "S82.2", texto: largo(500) },
        procedimiento: { cie9: "78.17", texto: largo(300) },
        cirujano: { nombre: largo(120), matricula: "123456789012" },
        solicito: largo(120),
        sangre: { paquetes: 10, tipo: "AB-" },
        material: largo(200),
      }),
    );
    expect(contarHojasPDF(pdf)).toBe(3);
  });

  it("reglas puras", () => {
    expect(renglonesDeCruce(2)).toBe(4);
    expect(renglonesDeCruce(6)).toBe(7);
    expect(tipoImpreso("O-")).toBe("O−");
    expect(tipoImpreso("sin_tipificar")).toBe("Sin tipificar");
    expect(tope("  uno   dos  ", 20)).toBe("uno dos");
    expect(tope("abcdefghij", 5)).toBe("abcd…");
  });
});
