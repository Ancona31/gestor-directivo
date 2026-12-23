import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import {
  filaDePrueba,
  filasDeUnDiaCargado,
  papelDeUnDia,
} from "@/lib/dominio/quirofano/mesa/oficial-de-prueba";
import type { PapelDia } from "@/lib/dominio/quirofano/mesa/oficial";
import { renderizarPDF } from "../../renderizar";
import { hojasDelDia, PlantillaProgramacionOficial } from "./programacion-oficial";

/*
 * La programación oficial en papel: se revisa hoja por hoja (pdftotext con posiciones). Nada bajo
 * 8 pt, nada se sale ni se monta con el pie, cada día en hoja nueva y una cirugía nunca se parte.
 * ESCRIBIR_OFICIAL=<carpeta> guarda los PDF para verlos.
 */
const ZONA = "America/Mexico_City";
interface Palabra {
  texto: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

async function hojasDe(nombre: string, dias: PapelDia[]) {
  const pdf = await renderizarPDF(
    createElement(PlantillaProgramacionOficial, {
      papel: { zona: ZONA, dias },
      leyenda: "DATOS DE PRUEBA",
    }),
  );
  if (process.env.ESCRIBIR_OFICIAL)
    writeFileSync(path.join(process.env.ESCRIBIR_OFICIAL, `${nombre}.pdf`), pdf);
  const dir = mkdtempSync(path.join(tmpdir(), "oficial-pdf-"));
  try {
    const a = path.join(dir, "x.pdf");
    writeFileSync(a, pdf);
    const xml = execFileSync("pdftotext", ["-bbox", a, "-"], { encoding: "utf8" });
    return xml
      .split("<page ")
      .slice(1)
      .map((p) => {
        // Carta horizontal, siempre entera.
        expect(p).toMatch(/^width="792\.0+" height="612\.0+"/);
        const palabras: Palabra[] = [
          ...p.matchAll(
            /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g,
          ),
        ].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], texto: m[5] }));
        return { palabras, texto: palabras.map((w) => w.texto).join(" ") };
      });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("programación oficial (PDF)", () => {
  it("un día cargado: encabezado y columnas en cada hoja, sin salirse ni montarse", async () => {
    const hojas = await hojasDe("dia", [papelDeUnDia()]);
    expect(hojas.length).toBe(hojasDelDia(papelDeUnDia().filas).length);
    expect(hojas.length).toBeGreaterThan(1);
    for (const [i, h] of hojas.entries()) {
      expect(h.texto).toContain("Jueves 14 de enero de 2027");
      expect(h.texto).toContain("Versión 1");
      expect(h.texto).toContain("Liberada mié 13 ene, 14:04");
      expect(h.texto).toContain("Diagnóstico (CIE-10)");
      expect(h.texto).toContain(`Hoja ${i + 1} de ${hojas.length}`);
      // Todo dentro de la hoja; el renglón del pie es lo último y nada lo pisa.
      const pie = h.palabras.find(
        (w, k) => w.texto === "Hoja" && h.palabras[k + 2]?.texto === "de",
      )!;
      for (const w of h.palabras) {
        expect(w.x0, w.texto).toBeGreaterThanOrEqual(20);
        expect(w.x1, w.texto).toBeLessThanOrEqual(772.5);
        expect(w.y1 <= pie.y0 + 0.5 || Math.abs(w.y0 - pie.y0) < 2, `${w.texto} sobre el pie`).toBe(
          true,
        );
        // 8 pt: la caja de la palabra mide lo de su letra.
        expect(w.y1 - w.y0, w.texto).toBeGreaterThan(7.9);
      }
    }
    const todo = hojas.map((h) => h.texto).join(" ");
    expect(todo).toContain("Sala 3 (propia de TyO) · Matutino 07:30–14:00 · 4 cirugías");
    expect(todo).toContain("· continúa");
    expect(todo).toContain("Fuera de turno · 1 cirugía");
    expect(todo).toContain("9902 47 8220");
    expect(todo).toContain("N20.0 Litiasis renal derecha");
  }, 30_000);

  it("una cirugía no se parte y ninguna se pierde", () => {
    const filas = Array.from({ length: 6 }, filasDeUnDiaCargado).flat();
    const hojas = hojasDelDia(filas);
    expect(hojas.flat().flatMap((b) => b.filas).length).toBe(filas.length);
    for (const h of hojas) for (const b of h) expect(b.filas.length).toBeGreaterThan(0);
  });

  it("versión 2: lo cambiado marcado con palabras, no solo con color", async () => {
    const [h] = await hojasDe("version-2", [
      papelDeUnDia({
        version: 2,
        cambios: 3,
        filas: [
          filaDePrueba({
            marca: {
              tipo: "cambio",
              de: "Sala 2, vespertino, 15:00–16:29; cirujano Dr. Uno Ficticio",
              a: "Sala 1, matutino, 08:00–09:59; Dr. Luis Muestra Arce",
            },
          }),
          filaDePrueba({ inicio: "10:00", marca: { tipo: "nueva" } }),
          filaDePrueba({ salaId: "s2", sala: "Sala 2", marca: { tipo: "quitada" } }),
          filaDePrueba({ salaId: "s2", sala: "Sala 2", inicio: "11:00" }),
        ],
      }),
    ]);
    expect(h.texto).toContain("CAMBIÓ Antes: Sala 2, vespertino, 15:00–16:29; cirujano Dr. Uno");
    expect(h.texto).toContain("Ahora: Sala 1, matutino, 08:00–09:59; Dr. Luis Muestra Arce.");
    expect(h.texto).toContain("NUEVA");
    expect(h.texto).toContain("YA NO VA");
    expect(h.texto).toContain("3 cambios contra la versión 1");
    expect(h.texto).toContain("3 cirugías");
    expect(h.texto).toContain("Lo marcado cambió contra la versión 1");
  }, 30_000);

  it("cada día en hoja nueva; lo no liberado, borrador; el vacío lo dice", async () => {
    const hojas = await hojasDe("jornada", [
      papelDeUnDia({ fecha: "2027-01-30", acumulada: true, filas: [filaDePrueba()] }),
      papelDeUnDia({ fecha: "2027-01-31", acumulada: true, filas: [] }),
      papelDeUnDia({
        fecha: "2027-02-01",
        festivo: "Constitución",
        version: null,
        por: null,
        filas: [filaDePrueba()],
      }),
    ]);
    expect(hojas).toHaveLength(3);
    expect(hojas[0].texto).toContain("Sala 1 · Mañana");
    expect(hojas[0].texto).toContain("Jornada acumulada");
    expect(hojas[1].texto).toContain("Sin cirugías programadas");
    expect(hojas[2].texto).toContain("BORRADOR");
    expect(hojas[2].texto).toContain("Día festivo");
    expect(hojas[2].texto).not.toContain("Versión");
    expect(hojas[2].texto).toContain("Hoja 3 de 3");
  }, 30_000);
});
