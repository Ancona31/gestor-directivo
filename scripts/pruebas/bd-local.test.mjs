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
      env: {
        ...process.env,
        PATH: `${raiz}/bin:${process.env.PATH}`,
        BD_CARRILES: "3",
        ...entorno,
      },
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
    for (const n of ["1.sql", "2.sql", "3.sql"]) escribir(n, "select 1;");
    escribir("a.sh", "exit ${ROMPE_SH:-0}");
    for (const n of ["0001_a.sql", "0002_b.sql", "0003_c.sql"])
      writeFileSync(join(raiz, "supabase/migrations", n), "select 1;");
  });
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  it.each(["1", "3", "9"])("con BD_CARRILES=%s corren todas, una vez cada una", (BD_CARRILES) => {
    const { estado, salida } = probar({ BD_CARRILES });
    expect(estado).toBe(0);
    expect(salida.match(/^✓ .*/gm).sort()).toEqual(["✓ 1.sql", "✓ 2.sql", "✓ 3.sql", "✓ a.sh"]);
    expect(salida).toContain(`Pruebas de base: 4 de 4 (carriles: ${BD_CARRILES}).`);
  });

  it("lo que una prueba en verde avisa sale junto a su nombre", () => {
    escribir("a.sh", "echo ruido; echo '⚠ falta algo'");
    const { estado, salida } = probar({});
    expect(estado).toBe(0);
    expect(salida).toContain("✓ a.sh\n⚠ falta algo\n");
    expect(salida).not.toContain("ruido");
  });

  it.each([
    ["una prueba", { ROMPE: "2.sql" }],
    ["un guion .sh", { ROMPE_SH: "1" }],
    ["un carril se cae a medias", { ROMPE: "3.sql", MATA: "1" }],
    ["no se puede copiar la base", { SIN_COPIA: "1" }],
    ["los carriles no son un número", { BD_CARRILES: "muchos" }],
  ])("sale en rojo si falla: %s", (_, entorno) => {
    expect(probar(entorno).estado).not.toBe(0);
  });

  it("todo: aplica las migraciones y corre las pruebas", () => {
    const { estado, salida } = probar({}, "todo");
    expect(estado).toBe(0);
    expect(salida).toContain("→ 0003_c.sql");
    expect(salida).toContain("Pruebas de base: 4 de 4 (carriles: 3).");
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
