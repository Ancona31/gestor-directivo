import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fechaDos, leerZip, ZipPorPartes } from "./zip";

function armar(archivos: { nombre: string; datos: Uint8Array }[]): Uint8Array {
  const z = new ZipPorPartes();
  const partes: Uint8Array[] = [];
  const fecha = new Date(Date.UTC(2026, 11, 6, 7, 0, 0));
  for (const a of archivos) partes.push(...z.archivo(a.nombre, a.datos, fecha));
  partes.push(...z.cerrar());
  return Buffer.concat(partes);
}

const hayUnzip = (() => {
  try {
    execFileSync("unzip", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("ZIP por partes", () => {
  const pdf = (n: number) => Buffer.from(`%PDF-1.3\n% censo ${n}\n${"x".repeat(n * 100)}\n%%EOF`);

  it("guarda cada archivo tal cual, con su nombre y su CRC", () => {
    const archivos = [1, 2, 3].map((n) => ({
      nombre: `censo-ortopedia-2026-12-0${n}.pdf`,
      datos: pdf(n),
    }));
    const leido = leerZip(armar(archivos));
    expect(leido.map((x) => x.nombre)).toEqual(archivos.map((a) => a.nombre));
    for (const [i, x] of leido.entries()) {
      expect(x.crcBien).toBe(true);
      expect(Buffer.from(x.datos).equals(archivos[i].datos)).toBe(true);
    }
  });

  it.skipIf(!hayUnzip)(
    "lo abre la herramienta de siempre (unzip) y los nombres con acento salen bien",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "zip-"));
      try {
        const ruta = join(dir, "censos.zip");
        writeFileSync(ruta, armar([{ nombre: "censo-diciembre-año.pdf", datos: pdf(4) }]));
        const salida = execFileSync("unzip", ["-t", ruta], { encoding: "utf8" });
        expect(salida).toContain("No errors detected");
        expect(execFileSync("unzip", ["-Z1", ruta], { encoding: "utf8" }).trim()).toBe(
          "censo-diciembre-año.pdf",
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  it("un ZIP vacío también es válido", () => {
    expect(leerZip(armar([]))).toEqual([]);
  });

  it("no deja agregar después de cerrar", () => {
    const z = new ZipPorPartes();
    z.cerrar();
    expect(() => z.archivo("a.pdf", pdf(1), new Date())).toThrow();
  });

  it("la fecha de MS-DOS", () => {
    const { hora, fecha } = fechaDos(new Date(Date.UTC(2026, 11, 6, 7, 30, 10)));
    expect(hora).toBe((7 << 11) | (30 << 5) | 5);
    expect(fecha).toBe(((2026 - 1980) << 9) | (12 << 5) | 6);
  });
});
