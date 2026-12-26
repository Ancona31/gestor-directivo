import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Sin base: un psql de mentira que falla con el archivo de ROMPE (y con MATA tumba a quien lo llamó).
const PSQL = `#!/bin/bash
f=""
while [ $# -gt 0 ]; do
  case "$1" in -f) f="$2" ;; -c) [ -n "$SIN_COPIA" ] && [[ "$2" == *template* ]] && exit 1 ;; esac
  shift
done
[ -n "$ROMPE" ] && [ "$(basename "$f")" = "$ROMPE" ] || exit 0
[ -n "$MATA" ] && kill -9 $PPID
exit 3
`;

describe("bd-local.sh", () => {
  let raiz;
  const escribir = (nombre, texto) => writeFileSync(join(raiz, "supabase/tests", nombre), texto);
  const probar = (entorno, accion = "probar") => {
    const { status, stdout } = spawnSync("bash", [join(raiz, "scripts/bd-local.sh"), accion], {
      env: { ...process.env, PATH: `${raiz}/bin:${process.env.PATH}`, BD_APARTE: "1", ...entorno },
      encoding: "utf8",
    });
    return { estado: status, salida: stdout };
  };

  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), "bd-local-"));
    for (const c of ["bin", "scripts", "supabase/tests", "supabase/migrations"])
      mkdirSync(join(raiz, c), { recursive: true });
    cpSync(
      fileURLToPath(new URL("../bd-local.sh", import.meta.url)),
      join(raiz, "scripts/bd-local.sh"),
    );
    writeFileSync(join(raiz, "bin/psql"), PSQL, { mode: 0o755 });
    for (const n of ["1.sql", "2.sql", "lenta.sql"]) escribir(n, "select 1;");
    escribir("a.sh", "exit ${ROMPE_SH:-0}");
    for (const n of ["0001_a.sql", "0002_b.sql", "0003_c.sql"])
      writeFileSync(join(raiz, "supabase/migrations", n), "select 1;");
    escribir("aparte.txt", "# lentas\nlenta.sql\n");
  });
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  it.each([
    ["1", 1],
    ["0", 0],
  ])("con BD_APARTE=%s corren las mismas pruebas", (BD_APARTE, aparte) => {
    const { estado, salida } = probar({ BD_APARTE });
    expect(estado).toBe(0);
    expect(salida.match(/^✓ .*/gm).sort()).toEqual(["✓ 1.sql", "✓ 2.sql", "✓ a.sh", "✓ lenta.sql"]);
    expect(salida).toContain(`Pruebas de base: 4 de 4 (${aparte} aparte).`);
  });

  it.each([
    ["una de las juntas", { ROMPE: "2.sql" }],
    ["un guion .sh", { ROMPE_SH: "1" }],
    ["la de aparte", { ROMPE: "lenta.sql" }],
    ["la de aparte se cae a medias", { ROMPE: "lenta.sql", MATA: "1" }],
    ["no se puede copiar la base", { SIN_COPIA: "1" }],
  ])("sale en rojo si falla: %s", (_, entorno) => {
    expect(probar(entorno).estado).toBe(1);
  });

  it.each([
    ["nombra una que no existe", "lenta.sql\nno-existe.sql\n"],
    ["repite una", "lenta.sql\nlenta.sql\n"],
    ["está vacía", "# nada\n"],
  ])("sale en rojo si la lista %s", (_, lista) => {
    escribir("aparte.txt", lista);
    expect(probar({}).estado).toBe(1);
  });

  it("todo: aplica las migraciones y corre las pruebas", () => {
    const { estado, salida } = probar({}, "todo");
    expect(estado).toBe(0);
    expect(salida).toContain("→ 0003_c.sql");
    expect(salida).toContain("Pruebas de base: 4 de 4 (1 aparte).");
  });

  it.each(["reiniciar", "todo"])(
    "%s: con una migración rota sale en rojo, sin seguir con las demás ni con las pruebas",
    (accion) => {
      const { estado, salida } = probar({ ROMPE: "0002_b.sql" }, accion);
      expect(estado).not.toBe(0);
      expect(salida).toContain("→ 0002_b.sql");
      expect(salida).not.toContain("→ 0003_c.sql");
      expect(salida).not.toContain("✓");
    },
  );

  it("todo: si una prueba falla, sale en rojo", () => {
    expect(probar({ ROMPE: "2.sql" }, "todo").estado).toBe(1);
  });
});
