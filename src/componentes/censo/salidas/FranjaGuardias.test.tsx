import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FranjaGuardias } from "./FranjaGuardias";
import { ConcentradoPendientes } from "./ConcentradoPendientes";
import { concentradoDePendientes } from "@/lib/dominio/entrega";

/**
 * Ronda de correcciones del 2 dic, datos ficticios. Punto 30: en lugar de las dos tablas de
 * nombres, una franja «Guardia B → Guardia C» con iniciales (gris el ausente) que se despliega.
 * Punto 28: el concentrado de pendientes por tipo, con cama y nombre.
 */
const B = {
  id: "gB",
  guardia: "B",
  presentes: [
    { id: "r1", nombre: "Ana López Pérez", grado: "R3" },
    { id: "r2", nombre: "Luis Ortega Mar", grado: "R1" },
  ],
  ausentes: [{ id: "r3", nombre: "Eva Sosa Paz", grado: "R2", motivo: "vacaciones" }],
};
const C = {
  id: "gC",
  guardia: "C",
  presentes: [{ id: "r4", nombre: "Iris Díaz Luna", grado: "R2" }],
  ausentes: [{ id: "r5", nombre: "Raúl Cano Gil", grado: "R1", motivo: null }],
};

describe("franja de guardias (punto 30)", () => {
  const html = renderToStaticMarkup(<FranjaGuardias entrega={B} recibe={C} />);

  it("dice «Guardia B → Guardia C» y nace plegada", () => {
    expect(html).toContain("Guardia B");
    expect(html).toContain("Guardia C");
    expect(html).toContain('data-franja-guardias="plegada"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/aria-label="Guardia B entrega a Guardia C\. Ver los nombres"/);
  });

  it("un círculo de iniciales por residente; el ausente, en gris", () => {
    const circulos = html.match(/data-circulo=""/g) ?? [];
    expect(circulos).toHaveLength(5);
    expect(html.match(/data-ausente=""[^>]*>[A-Z?]{1,2}</g)).toHaveLength(2);
    expect(html).toContain(">AL<");
    expect(html).toContain(">ES<");
    // Gris opaco (el relleno sobre la superficie) para que no se vea el círculo de atrás.
    expect(html).toMatch(/data-ausente=""[^>]*var\(--color-relleno\)[^"]*text-texto-cuaternario/);
    // Separados: sin encimarse (antes -space-x-1) y con anillo del color del fondo.
    expect(html).not.toContain("-space-x-1");
    expect(html).toMatch(/data-circulo=""[^>]*ring-2 ring-superficie/);
  });

  it("ya no hay tablas: los nombres completos van en el desplegable, con su ausencia", () => {
    expect(html).not.toContain("<table");
    expect(html).toContain("Ana López Pérez");
    expect(html).toContain("Falta · Vacaciones");
    // Sin permiso para ver el motivo (0270), solo «Ausente».
    expect(html).toContain("Ausente");
    expect(html.match(/data-equipo="(entrega|recibe)"/g)).toEqual([
      'data-equipo="entrega"',
      'data-equipo="recibe"',
    ]);
  });
});

describe("franja de guardias con fotos de perfil (Acceso, 0809)", () => {
  // URL firmada de mentira: en pruebas nunca fotos de personas reales.
  const html = renderToStaticMarkup(
    <FranjaGuardias
      entrega={B}
      recibe={C}
      fotos={{
        r1: "https://ejemplo.invalid/r1.webp?token=t",
        r3: "https://ejemplo.invalid/r3.webp",
      }}
    />,
  );

  it("la foto va sobre las iniciales de quien la tiene; los demás, iniciales", () => {
    expect(html.match(/data-avatar="foto"/g)).toHaveLength(2);
    expect(html.match(/data-avatar="iniciales"/g)).toHaveLength(3);
    expect(html).toMatch(/AL<img[^>]+src="https:\/\/ejemplo\.invalid\/r1\.webp\?token=t"/);
    expect(html).toMatch(/<img[^>]+alt=""/);
    expect(html).toContain('="no-referrer"');
  });

  it("el ausente con foto sigue en gris", () => {
    expect(html).toMatch(/ES<img[^>]+class="[^"]*grayscale/);
  });
});

describe("concentrado de pendientes (punto 28)", () => {
  it("por tipo con su conteo y, dentro, cama y nombre", () => {
    const c = concentradoDePendientes([
      {
        estancia_id: "e1",
        cama: "312",
        paciente: { nombre: "López Ruiz Ana" },
        pendientes: [{ id: "a", tipo: "labs_prequirurgicos", descripcion: null }],
      },
      {
        estancia_id: "e2",
        cama: "305",
        paciente: { nombre: "Pérez Gómez Luis" },
        pendientes: [{ id: "b", tipo: "actualizar_labs", descripcion: null }],
      },
    ]);
    const html = renderToStaticMarkup(<ConcentradoPendientes concentrado={c} />);
    expect(html).toContain('aria-label="Laboratorios: 2"');
    expect(html.indexOf("305")).toBeLessThan(html.indexOf("312"));
    expect(html).toContain("Pérez Gómez Luis");
    // Dos pendientes distintos del mismo tipo: cada renglón dice cuál.
    expect(html).toContain("Actualizar laboratorios");
  });
});
