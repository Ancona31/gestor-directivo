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
import { actaMesaDeLaBase } from "@/lib/dominio/quirofano/mesa/acta";
import {
  ACTA_CON_ANEXO_DE_PRUEBA,
  ACTA_MESA_DE_PRUEBA,
} from "@/lib/dominio/quirofano/mesa/acta-de-prueba";
import { PlantillaActaColegiada } from "./acta";
import { PlantillaActaConAnexo } from "./acta-con-anexo";
import { PlantillaActaMesa } from "./acta-mesa";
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

  it("el acta de la mesa (P4): asistentes y cómo se registraron, cirugías, semana, compromisos por responsable, fuera; sin suspendidas", async () => {
    const acta = actaDeLaBase({
      id: "a2",
      tipo: "acta",
      numero: "2/2027",
      generada_en: "2027-01-07T19:40:00Z",
      contenido: {
        ...ENCABEZADO,
        tablero: null,
        junta: {
          asistentes: [],
          revision: [],
          compromisos: [],
          suspendidas: [{ paciente: "No debe salir" }],
        },
        formato: "mesa",
        mesa: ACTA_MESA_DE_PRUEBA,
      },
    });
    expect(acta.mesa).not.toBeNull();
    const pdf = await renderizarPDF(
      createElement(PlantillaActaMesa, {
        acta: acta.mesa!,
        numero: acta.numero,
        generadaEn: acta.generadaEn,
        membrete: MEMBRETE,
      }),
    );
    const t = texto(pdf);
    expect(t).toContain("2/2027");
    expect(t).toContain("Alta en la junta");
    expect(t).toContain("En la app");
    expect(t).toContain("No cumplido");
    expect(t).toContain("Urología (URO) · 2");
    expect(t).toContain("55.04 Nefrolitotomía ficticia");
    expect(t).toContain("URO cedió a CG");
    expect(t).toContain("Desacuerdo: URO prefería otro lugar; decidió el moderador");
    expect(t).toContain("Banco de Sangre · 1");
    expect(t).toContain("Sangre disponible");
    expect(t).toContain("Almacén · 1");
    expect(t).toContain("PT · 55.04");
    expect(t).toContain("URO (completo)");
    expect(t).toContain("Firmas");
    expect(t).not.toContain("No debe salir");
    expect(t).not.toContain("Paciente Uno");
  }, 30_000);

  it("desde la versión 2 termina en firmas y sigue el anexo semanal, en hoja aparte", async () => {
    const pdf = await renderizarPDF(
      createElement(PlantillaActaConAnexo, {
        acta: actaMesaDeLaBase(ACTA_CON_ANEXO_DE_PRUEBA),
        numero: "2/2027",
        generadaEn: "2027-01-07T19:40:00Z",
        membrete: MEMBRETE,
      }),
    );
    const t = texto(pdf);
    expect(t).toContain("anexo semanal «La semana como quedó» (1 hoja)");
    expect(t.indexOf("7. Firmas")).toBeGreaterThan(t.indexOf("6. Compromisos nuevos"));
    expect(t.indexOf("Anexo semanal: la semana como quedó")).toBeGreaterThan(
      t.indexOf("7. Firmas"),
    );
    expect(t).toContain("Lunes 11 de enero · 1 cirugía");
    expect(t).toContain("Nefrolitotomía ficticia (55.04)");
    expect(t).toContain("PU 60 a");
    expect(t).toContain("Dr. Cirujano Ficticio");
    expect(t).toContain("Cirujano sin asignar");
    expect(t).toContain("turno completo");
    expect(t).toContain("Sin salas abiertas: mar 12, mié 13, jue 14 y vie 15.");
    // Ni el nombre del paciente ni el nombre del anexo de los cambios posteriores.
    expect(t).not.toContain("Paciente Uno");
    expect(t).not.toContain("Anexo al acta");
  }, 30_000);
});
