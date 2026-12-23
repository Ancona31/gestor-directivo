import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import type { FilaOficial, OficialMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { logoDePrueba } from "../../logoDePrueba";
import { renderizarPDF } from "../../renderizar";
import { COLOR_CABECERA_CENSO } from "../censo-estilos";
import { MEMBRETE_QUIROFANO_FABRICA, type MembreteQuirofano } from "./hojas";
import { PlantillaProgramacionOficial } from "./programacion-oficial";

/*
 * Programación oficial de la mesa (P4): por día, sala y turno, con horario (minuto 59), servicio,
 * paciente con NSS, código + complemento y cirujano. Datos ficticios.
 */

const MEMBRETE: MembreteQuirofano = {
  ...MEMBRETE_QUIROFANO_FABRICA,
  instituciones: ["Institución de prueba"],
  unidad: "Hospital General de Prueba",
  servicio: "Quirófano · Colegiada",
  logo: logoDePrueba("#1F4E3D"),
  color: COLOR_CABECERA_CENSO,
  zona: "America/Mexico_City",
};

const fila = (x: Partial<FilaOficial>): FilaOficial => ({
  fecha: "2027-01-11",
  salaId: "s1",
  sala: "Sala 1",
  salaOrden: 1,
  turno: "matutino",
  horario: "08:00–09:59",
  inicio: "2027-01-11T14:00:00Z",
  servicio: "URO",
  servicioHospitalId: "h1",
  paciente: "Paciente Prueba Uno",
  nss: "98000011750",
  codigo: "55.04",
  complemento: "Nefrolitotomía ficticia",
  cirujano: "Dr. Cirujano Prueba",
  duracionMin: 120,
  porAutorizar: null,
  ...x,
});

export const OFICIAL_DE_PRUEBA: OficialMesa = {
  semana: "2027-01-11",
  hospital: "Hospital General de Prueba",
  ultimaImpresion: { id: "i1", en: "2027-01-07T20:10:00Z", por: "Dr. Moderador de Prueba" },
  cambiosDesde: 0,
  zona: "America/Mexico_City",
  filas: [
    fila({}),
    fila({
      horario: "10:00–11:29",
      duracionMin: 90,
      servicio: "TyO",
      paciente: "Paciente Prueba Dos Con Nombre Largo De Verdad",
      codigo: "81.54",
      complemento: "Artroplastia total de rodilla derecha por gonartrosis grado cuatro",
    }),
    fila({ fecha: "2027-01-16", turno: "vespertino", horario: "15:00–16:59", sala: "Sala 2" }),
  ],
};

function texto(pdf: Buffer): string {
  const dir = mkdtempSync(path.join(tmpdir(), "oficial-pdf-"));
  try {
    const a = path.join(dir, "x.pdf");
    writeFileSync(a, pdf);
    return execFileSync("pdftotext", ["-raw", a, "-"], { encoding: "utf8" }).replace(/\s+/g, " ");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("programación oficial (PDF)", () => {
  it("por día con horario, servicio, paciente, código + complemento y cirujano", async () => {
    const pdf = await renderizarPDF(
      createElement(PlantillaProgramacionOficial, {
        oficial: OFICIAL_DE_PRUEBA,
        membrete: MEMBRETE,
        impresa: { en: "2027-01-07T20:10:00Z", por: "Dr. Moderador de Prueba", nueva: false },
      }),
    );
    const t = texto(pdf);
    expect(t).toContain("Programación quirúrgica oficial");
    expect(t).toContain("Lunes 11 de enero");
    expect(t).toContain("Sábado 16 de enero");
    expect(t).toContain("08:00–09:59");
    expect(t).toContain("55.04 Nefrolitotomía ficticia");
    expect(t).toContain("98000011750");
    expect(t).toContain("Dr. Cirujano Prueba");
    expect(t).toContain("Tarde");
    expect(t).toContain("Reimpresa");
    expect(t).toContain("jue 7 ene · 14:10");
  }, 30_000);

  it("sin cirugías lo dice", async () => {
    const pdf = await renderizarPDF(
      createElement(PlantillaProgramacionOficial, {
        oficial: { ...OFICIAL_DE_PRUEBA, filas: [] },
        membrete: MEMBRETE,
        impresa: { en: "2027-01-07T20:10:00Z", por: null, nueva: true },
      }),
    );
    expect(texto(pdf)).toContain("Sin cirugías confirmadas esta semana.");
  }, 30_000);
});
