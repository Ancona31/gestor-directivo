import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { actaDeLaBase } from "@/lib/dominio/quirofano/acta-colegiada";
import { logoDePrueba } from "../../logoDePrueba";
import { renderizarPDF } from "../../renderizar";
import { COLOR_CABECERA_CENSO } from "../censo-estilos";
import { PlantillaActaColegiada } from "./acta";
import { MEMBRETE_QUIROFANO_FABRICA, type MembreteQuirofano } from "./hojas";

/*
 * Acta de la colegiada y su anexo (E4C): se imprimen del contenido congelado con la estética del
 * censo (cabecera, logo, rejilla); llevan el tablero de la semana y los renglones de firma (en
 * blanco mientras la asistencia no se registre en la app). Datos ficticios.
 */

const MEMBRETE: MembreteQuirofano = {
  ...MEMBRETE_QUIROFANO_FABRICA,
  instituciones: ["Institución de prueba"],
  unidad: "Hospital General de Prueba",
  servicio: "Quirófano · Colegiada",
  logo: logoDePrueba("#1F4E3D"),
  color: COLOR_CABECERA_CENSO,
  zona: ZONA_HORARIA,
};

const CIRUGIA = {
  id: "p1",
  sala_id: "s1",
  fecha: "2026-12-15",
  turno: "matutino",
  hora_inicio: "09:00",
  hora_fin: "10:30",
  duracion_min: 90,
  estado: "programada",
  cancelada: false,
  servicio: { abreviatura: "URO", nombre: "Urología", color: 3 },
  paciente: "Paciente Prueba Once",
  nss: "12345678903",
  agregado: "1M1990OR",
  edad: 60,
  diagnostico: "Hiperplasia de la próstata",
  diagnostico_cie10: "N40",
  procedimiento: "Resección transuretral de próstata",
  procedimiento_cie9: "60.29",
  cirujano: "Dr. Cirujano Once",
  sangre: { paquetes: 2, tipo: "O-" },
};

const ENCABEZADO = {
  unidad: "Hospital General de Prueba",
  zona: ZONA_HORARIA,
  desde: "2026-12-14",
  hasta: "2026-12-20",
  junta_en: "2026-12-10T18:00:00Z",
  cerrada_en: "2026-12-10T19:42:00Z",
  moderador: { nombre: "Dr. Moderador de Prueba", cargo: "Jefe de Ortopedia" },
};

function texto(pdf: Buffer): string {
  const dir = mkdtempSync(path.join(tmpdir(), "acta-pdf-"));
  try {
    const a = path.join(dir, "x.pdf");
    writeFileSync(a, pdf);
    return execFileSync("pdftotext", ["-raw", a, "-"], { encoding: "utf8" }).replace(/\s+/g, " ");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("acta de la colegiada (PDF)", () => {
  it("lleva el tablero de la semana, los datos de cada cirugía y renglones de firma", async () => {
    const acta = actaDeLaBase({
      id: "a1",
      tipo: "acta",
      numero: "51/2026",
      generada_en: "2026-12-10T19:42:00Z",
      contenido: {
        ...ENCABEZADO,
        tablero: {
          desde: "2026-12-14",
          hasta: "2026-12-20",
          salas: [{ id: "s1", nombre: "Sala 1" }],
          turnos: [{ turno: "matutino", inicio: "08:00", fin: "14:00" }],
          cirugias: [CIRUGIA],
        },
        junta: { asistentes: [], revision: [], compromisos: [], suspendidas: [] },
      },
    });
    const pdf = await renderizarPDF(
      createElement(PlantillaActaColegiada, { acta, membrete: MEMBRETE }),
    );
    const t = texto(pdf);
    expect(t).toContain("51/2026");
    expect(t).toContain("Paciente Prueba Once");
    expect(t).toContain("12345678903");
    expect(t).toContain("N40");
    expect(t).toContain("60.29");
    expect(t).toContain("Dr. Cirujano Once");
    expect(t).toContain("Sala 1");
    expect(t).toMatch(/Nombre y firma/);
  }, 30_000);

  it("el anexo lleva los cambios posteriores con su motivo", async () => {
    const anexo = actaDeLaBase({
      id: "n1",
      tipo: "anexo",
      numero: "51/2026-A1",
      generada_en: "2026-12-11T16:00:00Z",
      contenido: {
        ...ENCABEZADO,
        acta_numero: "51/2026",
        anexo: 1,
        cambios: [
          {
            programacion_id: "p1",
            tipo: "movida",
            en: "2026-12-11T15:30:00Z",
            motivo: "Acuerdo con el servicio",
            por: "Dr. Moderador de Prueba",
            solicito: "Dra. Jefa de Prueba",
            paciente: "Paciente Prueba Once",
            servicio: "URO",
            antes: { sala: "Sala 1", fecha: "2026-12-15", hora_inicio: "09:00", hora_fin: "10:30" },
            despues: {
              sala: "Sala 2",
              fecha: "2026-12-15",
              hora_inicio: "10:00",
              hora_fin: "11:30",
            },
          },
        ],
        generado_por: { nombre: "Dr. Moderador de Prueba", cargo: "Jefe de Ortopedia" },
      },
    });
    const pdf = await renderizarPDF(
      createElement(PlantillaActaColegiada, { acta: anexo, membrete: MEMBRETE }),
    );
    const t = texto(pdf);
    expect(t).toContain("51/2026-A1");
    expect(t).toContain("Acuerdo con el servicio");
    expect(t).toContain("Pidió: Dra. Jefa de Prueba");
    expect(t).toContain("Aprobó: Dr. Moderador de Prueba");
    expect(t).toContain("Paciente Prueba Once");
  }, 30_000);
});
