import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { equipoDeRama, revisarCambios, revisarEstructura } from "../verificar-migraciones.mjs";

const GUION = fileURLToPath(new URL("../verificar-migraciones.mjs", import.meta.url));
const BASE = [
  "0001_extensiones_y_esquemas.sql",
  "0002_unidades_servicios_config.sql",
  "0003_personal.sql",
];

describe("equipoDeRama", () => {
  it.each([
    ["feat/censo", "a"],
    ["feat/quirurgico", "b"],
    ["feat/administrativo", "c"],
    ["feat/indicadores", "d"],
    ["feat/censo-pendientes", "a"],
    ["feat/quirurgico/cola", "b"],
  ])("%s → %s_", (rama, prefijo) => expect(equipoDeRama(rama)?.prefijo).toBe(prefijo));

  it.each(["foundation", "develop", "f0-calidad-ci", "feat/censorio", "feat/otro"])(
    "%s no es rama de equipo",
    (rama) => expect(equipoDeRama(rama)).toBeNull(),
  );
});

describe("revisarEstructura", () => {
  it("acepta el núcleo actual", () => {
    expect(revisarEstructura([...BASE, ".gitkeep"])).toEqual({ errores: [], avisos: [] });
  });

  it("rechaza nombres que no son NNNN_snake_case.sql", () => {
    const { errores } = revisarEstructura([
      "001_corto.sql",
      "0004_ConMayusculas.sql",
      "0005-guiones.sql",
      "0006_doble__guion.sql",
      "0007_sin_extension",
      "notas.txt",
    ]);
    expect(errores).toHaveLength(6);
  });

  it("rechaza números duplicados y el 0000", () => {
    const { errores } = revisarEstructura([...BASE, "0003_a_otra.sql", "0000_cero.sql"]);
    expect(errores.join("\n")).toMatch(/0003 duplicado/);
    expect(errores.join("\n")).toMatch(/empieza en 0001/);
  });

  it("solo avisa los huecos", () => {
    const r = revisarEstructura([...BASE, "0007_catalogos_cie.sql"]);
    expect(r.errores).toEqual([]);
    expect(r.avisos[0]).toMatch(/0004, 0005, 0006/);
  });
});

describe("revisarCambios", () => {
  const agregar = (nombre) => ({ estado: "A", nombre });

  it("rama de equipo con su prefijo y número posterior: pasa", () => {
    const r = revisarCambios({
      cambios: [agregar("0004_a_pendientes.sql")],
      enBase: BASE,
      rama: "feat/censo",
    });
    expect(r.errores).toEqual([]);
  });

  it("rama de equipo con prefijo ajeno o sin prefijo: falla", () => {
    const r = revisarCambios({
      cambios: [agregar("0004_b_quirofanos.sql"), agregar("0005_pendientes.sql")],
      enBase: BASE,
      rama: "feat/censo",
    });
    expect(r.errores).toHaveLength(2);
    expect(r.errores[0]).toMatch(/prefijo "a_"/);
  });

  it("rama de equipo que modifica, borra o renombra una fusionada: falla", () => {
    const r = revisarCambios({
      cambios: [
        { estado: "M", nombre: "0003_personal.sql" },
        { estado: "D", nombre: "0002_unidades_servicios_config.sql" },
        { estado: "R", anterior: "0001_extensiones_y_esquemas.sql", nombre: "0001_d_otra.sql" },
      ],
      enBase: BASE,
      rama: "feat/indicadores",
    });
    expect(r.errores.filter((e) => /ya fusionada/.test(e))).toHaveLength(3);
  });

  it("otra rama que modifica una fusionada: solo aviso", () => {
    const r = revisarCambios({
      cambios: [{ estado: "M", nombre: "0003_personal.sql" }],
      enBase: BASE,
      rama: "foundation",
    });
    expect(r.errores).toEqual([]);
    expect(r.avisos).toHaveLength(1);
  });

  it("hueco intencional 0006 y 0009–0010 por llegar: solo avisa", () => {
    const actual = [
      ...BASE,
      "0004_acceso.sql",
      "0005_funciones_app_y_rls_base.sql",
      "0007_catalogos.sql",
      "0008_semilla_cie10_ortopedia.sql",
    ];
    const estructura = revisarEstructura([...actual, "0011_incapacidades.sql"]);
    expect(estructura.errores).toEqual([]);
    expect(estructura.avisos[0]).toMatch(/0006, 0009, 0010\.$/);
    // 0009 llega después y la base solo llega a 0008: pasa.
    const r = revisarCambios({
      cambios: [agregar("0009_cirugias_nucleo.sql")],
      enBase: actual,
      rama: "foundation",
    });
    expect(r.errores).toEqual([]);
  });

  it("migración nueva numerada antes de la última fusionada: falla en cualquier rama", () => {
    const enBase = [...BASE, "0007_catalogos_cie.sql"];
    const r = revisarCambios({
      cambios: [agregar("0004_acceso_sesiones_tokens.sql")],
      enBase,
      rama: "foundation",
    });
    expect(r.errores[0]).toMatch(/antes de la última fusionada \(0007\)/);
  });
});

describe("guion contra un repo git sembrado", () => {
  let dir;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  const sh = (args) =>
    execFileSync(
      "git",
      ["-c", "user.name=prueba", "-c", "user.email=prueba@example.invalid", ...args],
      {
        cwd: dir,
        stdio: "ignore",
      },
    );
  const correr = (rama) =>
    spawnSync(process.execPath, [GUION, "--base", "develop", "--rama", rama], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, BASE_REF: "", RAMA: "", GITHUB_HEAD_REF: "", GITHUB_REF_NAME: "" },
    });

  function sembrar(rama) {
    dir = mkdtempSync(join(tmpdir(), "migr-"));
    const migr = join(dir, "supabase/migrations");
    mkdirSync(migr, { recursive: true });
    sh(["init", "-q", "-b", "develop"]);
    for (const n of BASE) writeFileSync(join(migr, n), "select 1;\n");
    sh(["add", "."]);
    sh(["commit", "-qm", "base"]);
    sh(["checkout", "-qb", rama]);
    return migr;
  }

  it("verde: feat/censo agrega 0004_a_*", () => {
    const migr = sembrar("feat/censo");
    writeFileSync(join(migr, "0004_a_pendientes.sql"), "select 1;\n");
    const r = correr("feat/censo");
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it("rojo: feat/censo agrega 0004_b_* y edita 0003", () => {
    const migr = sembrar("feat/censo");
    writeFileSync(join(migr, "0004_b_quirofanos.sql"), "select 1;\n");
    writeFileSync(join(migr, "0003_personal.sql"), "select 2;\n");
    const r = correr("feat/censo");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/prefijo "a_"/);
    expect(r.stderr).toMatch(/0003_personal\.sql: esta rama modifica/);
  });
});
