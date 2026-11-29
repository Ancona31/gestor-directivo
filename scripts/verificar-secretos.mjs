#!/usr/bin/env node
// Verificador de secretos (el repo es público). Revisa los archivos versionados y los nuevos
// no ignorados (lo que `git add .` subiría) y falla si:
//  - hay un archivo .env* que no sea .env.example;
//  - aparece algo con forma de clave: sb_secret_…, un JWT con rol service_role, una
//    asignación SUPABASE_SERVICE_ROLE_KEY=<valor>, un token de bot de Telegram, una clave
//    re_… de Resend o una llave privada PEM.
// La palabra service_role a secas (p. ej. en un GRANT de SQL) no es un secreto y no se marca.
//
// Uso: node scripts/verificar-secretos.mjs [--raiz DIR]
import { readFileSync, statSync, existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RE_EXCLUIDO, git, lineas } from "./lib/git.mjs";

const decodificar = (b64url) => {
  try {
    return Buffer.from(b64url, "base64url").toString("utf8");
  } catch {
    return "";
  }
};

export const REGLAS = [
  { nombre: "clave secreta de Supabase (sb_secret_)", re: /\bsb_secret_[A-Za-z0-9_-]{16,}/g },
  {
    nombre: "JWT de Supabase con rol service_role",
    re: /\beyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g,
    confirmar: (m) => /"role"\s*:\s*"service_role"/.test(decodificar(m[1])),
  },
  {
    nombre: "valor asignado a la clave de servicio de Supabase",
    re: /\bSUPABASE_(?:SERVICE_ROLE|SECRET)_KEY\s*=\s*["']?([A-Za-z0-9._-]{20,})/g,
  },
  { nombre: "token de bot de Telegram", re: /\b\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g },
  {
    nombre: "clave de Resend (re_)",
    re: /\bre_[A-Za-z0-9_]{20,}\b/g,
    // Las claves mezclan mayúsculas y dígitos; un identificador re_programar_cirugia no.
    confirmar: (m) => /[A-Z]/.test(m[0]) && /\d/.test(m[0]),
  },
  { nombre: "llave privada PEM", re: /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/g },
];

export function esArchivoEnvProhibido(ruta) {
  const nombre = basename(ruta);
  return nombre.startsWith(".env") && nombre !== ".env.example";
}

/** Hallazgos en un texto: [{linea, regla}]. No devuelve el valor para no imprimirlo. */
export function revisarTexto(texto) {
  const hallazgos = [];
  texto.split("\n").forEach((linea, i) => {
    for (const regla of REGLAS) {
      for (const m of linea.matchAll(regla.re)) {
        if (!regla.confirmar || regla.confirmar(m))
          hallazgos.push({ linea: i + 1, regla: regla.nombre });
      }
    }
  });
  return hallazgos;
}

export function revisarRepo(raiz) {
  const archivos = lineas(
    git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], raiz).replaceAll(
      "\0",
      "\n",
    ),
  );
  const hallazgos = [];
  for (const ruta of new Set(archivos.filter((a) => !RE_EXCLUIDO.test(a)))) {
    if (esArchivoEnvProhibido(ruta)) {
      hallazgos.push({
        archivo: ruta,
        linea: 0,
        regla: "archivo .env versionado (solo se permite .env.example)",
      });
    }
    const abs = join(raiz, ruta);
    if (!existsSync(abs) || !statSync(abs).isFile() || statSync(abs).size > 2_000_000) continue;
    const contenido = readFileSync(abs);
    if (contenido.includes(0)) continue; // binario
    for (const h of revisarTexto(contenido.toString("utf8")))
      hallazgos.push({ archivo: ruta, ...h });
  }
  return hallazgos;
}

function principal() {
  const i = process.argv.indexOf("--raiz");
  const raiz = git(
    ["rev-parse", "--show-toplevel"],
    resolve(i > 0 ? process.argv[i + 1] : "."),
  ).trim();
  const hallazgos = revisarRepo(raiz);
  console.log(`Secretos: revisando lo versionable en ${raiz}`);
  for (const h of hallazgos) {
    console.error(`  ✗ ${h.archivo}${h.linea ? `:${h.linea}` : ""} — ${h.regla}`);
  }
  if (hallazgos.length) {
    console.error(
      `✗ ${hallazgos.length} posible(s) secreto(s). Quítalos, rota la clave si llegó a subirse, ` +
        `y usa variables de entorno o los secretos de GitHub/Vercel.`,
    );
    return 1;
  }
  console.log("✓ Sin archivos .env ni cadenas con forma de clave.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
