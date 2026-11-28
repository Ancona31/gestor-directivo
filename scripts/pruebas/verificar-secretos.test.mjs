// Las claves falsas se arman por partes para que este archivo no dispare el propio verificador.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { esArchivoEnvProhibido, revisarTexto } from "../verificar-secretos.mjs";

const GUION = fileURLToPath(new URL("../verificar-secretos.mjs", import.meta.url));
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const jwt = (role) =>
  [b64({ alg: "HS256" }), b64({ iss: "supabase", role }), "x".repeat(20)].join(".");

const FALSAS = {
  sbSecret: "sb_" + "secret_" + "AbCdEf0123456789xyzXYZ",
  jwtServicio: jwt("service" + "_role"),
  telegram: "123456789" + ":" + "AAH" + "x".repeat(29) + "Yz9",
  resend: "re" + "_" + "Fa1soNoEsReal0Clave_Prueba9XY",
  pem: "-----BEGIN " + "PRIVATE KEY-----",
  asignacion: "SUPABASE_SERVICE_ROLE_KEY" + "=" + "abcdefghijklmnopqrstuvwxyz012345",
};

describe("revisarTexto", () => {
  it.each(Object.entries(FALSAS))("detecta %s", (_, valor) => {
    expect(revisarTexto(`const x = "${valor}";`)).toHaveLength(1);
  });

  it("no marca usos legítimos", () => {
    const texto = [
      "grant usage on schema app to anon, authenticated, service_role;",
      "const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;",
      "SUPABASE_SERVICE_ROLE_KEY=",
      "SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),",
      "  SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}",
      `const anon = "${jwt("anon")}";`,
      "export function re_programar_cirugia_pendiente() {}",
      "const hora = '12:30:00';",
    ].join("\n");
    expect(revisarTexto(texto)).toEqual([]);
  });
});

describe("esArchivoEnvProhibido", () => {
  it.each([".env", ".env.local", "worker/.env.production", ".envrc"])("prohíbe %s", (r) =>
    expect(esArchivoEnvProhibido(r)).toBe(true),
  );
  it.each([".env.example", "worker/.env.example", "src/entorno.ts"])("permite %s", (r) =>
    expect(esArchivoEnvProhibido(r)).toBe(false),
  );
});

describe("guion contra un repo git sembrado", () => {
  let dir;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));
  const correr = () => spawnSync(process.execPath, [GUION, "--raiz", dir], { encoding: "utf8" });

  function sembrar() {
    dir = mkdtempSync(join(tmpdir(), "secretos-"));
    execFileSync("git", ["init", "-q"], { cwd: dir });
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, ".env.example"), "SUPABASE_SERVICE_ROLE_KEY=\n");
    writeFileSync(
      join(dir, "src/ok.ts"),
      "export const k = process.env.SUPABASE_SERVICE_ROLE_KEY;\n",
    );
  }

  it("verde: solo .env.example y código limpio", () => {
    sembrar();
    expect(correr().status).toBe(0);
  });

  it("rojo: .env.local sin ignorar y un token en el código, sin imprimir el valor", () => {
    sembrar();
    writeFileSync(join(dir, ".env.local"), "X=1\n");
    writeFileSync(join(dir, "src/bot.ts"), `const t = "${FALSAS.telegram}";\n`);
    const r = correr();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/\.env\.local — archivo \.env/);
    expect(r.stderr).toMatch(/src\/bot\.ts:1 — token de bot de Telegram/);
    expect(r.stderr + r.stdout).not.toContain(FALSAS.telegram);
  });

  it("rojo: un .env forzado al índice aunque esté en .gitignore", () => {
    sembrar();
    writeFileSync(join(dir, ".gitignore"), ".env*\n!.env.example\n");
    writeFileSync(join(dir, ".env"), "X=1\n");
    execFileSync("git", ["add", "-f", ".env"], { cwd: dir });
    expect(correr().stderr).toMatch(/^ {2}✗ \.env — /m);
  });
});
