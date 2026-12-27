import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CAUSAS_CANCELACION,
  CAUSAS_DE_EGRESO,
  CAUSAS_INHERENTES,
  CAUSAS_OFICIALES,
  GRUPOS_SUSPENSION,
  causaConGrupo,
  causasDe,
  grupoDeCausa,
  regresaACola,
} from "./causas";

/** Los renglones de `app.causas_oficiales()` tal como están en la migración 0940. */
function causasDeLaMigracion() {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/0940_quirofano_cierre_modelo.sql"),
    "utf8",
  );
  const renglon = /\('(suspendida|cancelada)', (null|'[a-z_]+'), '([a-z_]+)', '([^']+)', (\d+)\)/g;
  return [...sql.matchAll(renglon)].map((m) => ({
    tipo: m[1],
    grupo: m[2] === "null" ? null : m[2].slice(1, -1),
    clave: m[3],
    texto: m[4],
    orden: Number(m[5]),
  }));
}

describe("causas oficiales del IMSS", () => {
  it("19 de suspensión en cinco grupos y 5 de cancelación", () => {
    expect(causasDe("suspendida")).toHaveLength(19);
    expect(GRUPOS_SUSPENSION.map((g) => g.nombre)).toEqual([
      "Material",
      "Paciente",
      "Valoración",
      "Recursos del hospital",
      "Fuerza mayor",
    ]);
    expect(causasDe("cancelada")).toHaveLength(5);
    expect(CAUSAS_CANCELACION.map((c) => c.texto)).toContain("Negativa del paciente");
  });

  it("es el espejo exacto de app.causas_oficiales() (claves, textos, grupos y orden)", () => {
    const base = causasDeLaMigracion();
    expect(base).toHaveLength(24);
    expect(base.map((c) => c.orden)).toEqual(base.map((_, i) => i + 1));
    expect(
      CAUSAS_OFICIALES.map(({ tipo, grupo, clave, texto }) => ({ tipo, grupo, clave, texto })),
    ).toEqual(base.map(({ tipo, grupo, clave, texto }) => ({ tipo, grupo, clave, texto })));
  });

  it("claves únicas", () => {
    const claves = CAUSAS_OFICIALES.map((c) => c.clave);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("texto con su grupo, como la base", () => {
    expect(causaConGrupo("falta_insumos")).toBe("Material · falta de insumos");
    expect(causaConGrupo("patologia_agregada")).toBe("Paciente · patología agregada");
    expect(causaConGrupo("por_urgencia")).toBe("Fuerza mayor · por urgencia");
    expect(causaConGrupo("negativa_paciente")).toBe("Negativa del paciente");
    expect(causaConGrupo("inventada")).toBeNull();
    expect(grupoDeCausa("falta_camas")?.clave).toBe("recursos");
    expect(grupoDeCausa("defuncion")).toBeNull();
  });

  it("los motivos del egreso van aparte y son los de app.causas_de_egreso() (1475)", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/1475_quirofano_registro_por_error.sql"),
      "utf8",
    );
    const base = [...sql.matchAll(/\('(egreso_[a-z_]+)', '((?:Egresó: |Registro )[^']+)'\)/g)];
    expect(base.map((m) => ({ clave: m[1], texto: m[2] }))).toEqual(CAUSAS_DE_EGRESO);
    expect(causaConGrupo("egreso_traslado")).toBe("Egresó: traslado a otra unidad");
    for (const c of CAUSAS_DE_EGRESO)
      expect(CAUSAS_OFICIALES.some((x) => x.clave === c.clave)).toBe(false);
  });

  it("las inherentes al paciente son las de app.causa_inherente (0941)", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/0941_quirofano_cerrar_y_suspender.sql"),
      "utf8",
    );
    const lista = /p_causa = any \(array\[([^\]]+)\]\)/.exec(sql)?.[1] ?? "";
    expect([...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(CAUSAS_INHERENTES);
    for (const c of CAUSAS_INHERENTES)
      expect(CAUSAS_OFICIALES.some((x) => x.clave === c)).toBe(true);
    // Material, recursos del hospital, urgencia y «mal programado» no son del paciente.
    expect(CAUSAS_INHERENTES).not.toContain("falta_tiempo_quirurgico");
    expect(CAUSAS_INHERENTES).not.toContain("mal_programado");
    expect(CAUSAS_INHERENTES).not.toContain("falta_osteosintesis");
  });

  it("clasificación confirmada por el jefe (11-dic) y la cancelación definitiva (0953)", () => {
    // Del paciente: también «No se presentó» y «Sin vigencia de derechos».
    expect(CAUSAS_INHERENTES).toContain("no_se_presento");
    expect(CAUSAS_INHERENTES).toContain("sin_vigencia_derechos");
    // Hemocomponentes es del banco de sangre: vuelve listo.
    expect(CAUSAS_INHERENTES).not.toContain("falta_hemocomponentes");
    // Solo la suspendida regresa a una cola; la cancelada no, sea cual sea su causa.
    expect(regresaACola("suspendida")).toBe(true);
    expect(regresaACola("cancelada")).toBe(false);
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/0953_quirofano_costura_urgencias_cierre.sql"),
      "utf8",
    );
    expect(sql).toMatch(/0953: cancelada = definitiva/);
  });
});
