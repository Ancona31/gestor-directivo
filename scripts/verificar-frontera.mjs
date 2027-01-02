#!/usr/bin/env node
// Verificador de frontera (CLAUDE.md, AUDITORIA H-30): el código de src/ y worker/ solo
// habla con la base propia (Supabase), Telegram y Resend. Falla si aparece una URL o un host
// fuera de la lista blanca, o cualquier dominio del IMSS o de PHEDS. No revisa docs/: ahí se
// puede hablar de la frontera sin cruzarla.
//
// Tampoco revisa archivos de prueba (*.test.*, *.spec.*), que citan hosts prohibidos a propósito
// para probar las listas blancas en tiempo de ejecución, ni los lockfiles (URLs del registro de
// npm). En líneas de comentario solo se buscan dominios institucionales: un comentario no hace
// peticiones, pero "copiar de imss.gob.mx" sigue prohibido. Un host sin punto (HOST, db) se toma
// como marcador de posición, salvo que sea institucional.
//
// Excepción estrecha y explícita: los textos de licencia de terceros que acompañan a las
// tipografías del motor de PDF (src/lib/pdf/fuentes/*.txt, p. ej. OFL.txt) citan la página del
// proyecto de la fuente; no son código ni hacen peticiones. Solo ese patrón: un .txt en
// cualquier otra carpeta, o cualquier otro archivo dentro de fuentes/, se sigue revisando.
//
// Uso: node scripts/verificar-frontera.mjs [--raiz DIR]   (revisa DIR/src y DIR/worker)
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const CARPETAS = ["src", "worker"];

/**
 * Hosts permitidos. Un elemento que empieza con "." admite el dominio y sus subdominios.
 * Agregar uno exige justificarlo en el PR (lo revisa CODEOWNERS).
 */
export const LISTA_BLANCA = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  ".supabase.co", // base de datos, auth y storage propios
  ".supabase.in",
  "api.telegram.org", // bot y worker
  "t.me", // enlaces para vincular el chat del bot
  // Telegram Gateway (códigos de Acceso de 4 números, sin bot; solo desde el servidor:
  // src/lib/servidor/privilegiado/telegram-codigos.ts). Solo teléfono y código; nada del IMSS.
  "gatewayapi.telegram.org",
  "api.resend.com", // correo saliente
  // Lector de cartilla (Gemini, solo desde el servidor: src/lib/cartilla/gemini.ts). AUDITORIA
  // H-29 y plan maestro (IA: Google Gemini). Solo la foto que toma el usuario; nada del IMSS.
  "generativelanguage.googleapis.com",
  // Sugerencias del buscador de procedimientos de Quirófano (Claude, solo desde el servidor:
  // src/lib/servidor/quirofano/sugerencias-procedimiento.ts). Solo el texto del buscador y códigos
  // del catálogo CIE-9; nada del paciente ni del IMSS.
  "api.anthropic.com",
  "www.w3.org", // espacios de nombres de SVG/XML, no son peticiones
  "schemas.openxmlformats.org", // espacios de nombres del formato .xlsx (src/lib/servidor/excel.ts), no son peticiones
  // Lector de Excel del contrato (SheetJS CE, versión fija y huella de integridad: material de
  // osteosíntesis, etapa 4, src/lib/material/sheetjs.ts). Solo se DESCARGA el lector; el Excel se
  // lee en el navegador y no se manda a ningún lado. Nada del IMSS.
  "cdn.sheetjs.com",
  // Dominios reservados para ejemplos y pruebas (RFC 2606 / 6761).
  ".example.com",
  ".example.org",
  ".example.net",
  ".example",
  ".invalid",
  ".test",
];

// Dominios institucionales: siempre prohibidos, aunque alguien los agregue a la lista blanca.
// Cualquier host que contenga "imss" o "pheds" (imss.gob.mx, pheds.imss.gob.mx, imssbienestar…).
const PROHIBIDO = /imss|pheds/i;

const EXTENSIONES = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
  ".css",
  ".html",
  ".md",
  ".mdx",
  ".sql",
  ".yml",
  ".yaml",
  ".toml",
  ".txt",
  ".env",
  ".svg",
]);
const SALTAR = new Set(["node_modules", ".next", ".claude", "dist", "build", "coverage"]);
const ARCHIVOS_SALTADOS = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock"]);
const RE_PRUEBA = /\.(test|spec)\.[cm]?[jt]sx?$/;
const RE_COMENTARIO = /^\s*(\/\/|\/\*|\*|#|--)/;
// Ruta relativa a la raíz, con "/" (ver la excepción de licencias arriba).
const RE_LICENCIA_DE_FUENTE = /^src\/lib\/pdf\/fuentes\/[^/]+\.txt$/;

/** ¿Es el texto de licencia de una tipografía (excepción explícita)? */
export function esLicenciaDeFuente(rutaRelativa) {
  return RE_LICENCIA_DE_FUENTE.test(rutaRelativa.split(sep).join("/"));
}

// URL con esquema (http, https, ws, wss, ftp, postgres…): captura el host.
const RE_URL =
  /\b(?:https?|wss?|ftp|postgres(?:ql)?|mailto):\/\/(?:[^\s/@"'`]+@)?([a-z0-9.-]+|\[[0-9a-f:]+\])/gi;
// Host suelto dentro de comillas: "api.algo.com", 'algo.gob.mx/ruta', `x.io:443`.
const TLD =
  "com|org|net|io|mx|app|dev|co|ai|cloud|info|biz|us|me|so|sh|xyz|site|online|tech|edu|gov|gob";
const RE_HOST_EN_TEXTO = new RegExp(
  String.raw`["'\`]((?:[a-z0-9-]+\.)+(?:${TLD})(?:\.[a-z]{2})?)(?=["'\`/:])`,
  "gi",
);

export function hostPermitido(host) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (PROHIBIDO.test(h)) return false;
  if (!h.includes(".") && !h.includes(":")) return true; // marcador de posición (HOST, db)
  return LISTA_BLANCA.some((p) =>
    p.startsWith(".") ? h === p.slice(1) || h.endsWith(p) : h === p,
  );
}

/** Hallazgos en un texto: [{linea, host, motivo}]. */
export function revisarTexto(texto) {
  const hallazgos = [];
  texto.split("\n").forEach((linea, i) => {
    const hosts = new Set();
    for (const m of linea.matchAll(RE_URL)) hosts.add(m[1]);
    for (const m of linea.matchAll(RE_HOST_EN_TEXTO)) hosts.add(m[1]);
    const esComentario = RE_COMENTARIO.test(linea);
    for (const host of hosts) {
      if (hostPermitido(host)) continue;
      if (esComentario && !PROHIBIDO.test(host)) continue;
      const motivo = PROHIBIDO.test(host)
        ? "dominio institucional (IMSS/PHEDS): integración prohibida"
        : "host fuera de la lista blanca";
      hallazgos.push({ linea: i + 1, host, motivo });
    }
    // Mención de un dominio institucional aunque no tenga forma de URL ni esté entre comillas.
    for (const m of linea.matchAll(
      /\b[a-z0-9.-]*(?:imss|pheds)[a-z0-9-]*\.(?:gob\.mx|com\.mx|org\.mx|mx|com|org|net)\b/gi,
    )) {
      if (!hosts.has(m[0])) {
        hallazgos.push({
          linea: i + 1,
          host: m[0],
          motivo: "dominio institucional (IMSS/PHEDS): integración prohibida",
        });
      }
    }
  });
  return hallazgos;
}

function* archivos(dir) {
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (SALTAR.has(entrada.name) || ARCHIVOS_SALTADOS.has(entrada.name)) continue;
    if (RE_PRUEBA.test(entrada.name)) continue;
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) yield* archivos(ruta);
    else if (EXTENSIONES.has(extname(entrada.name)) || entrada.name.startsWith(".env")) yield ruta;
  }
}

export function revisarRaiz(raiz) {
  const hallazgos = [];
  for (const carpeta of CARPETAS) {
    const dir = join(raiz, carpeta);
    if (!existsSync(dir)) continue;
    for (const archivo of archivos(dir)) {
      if (statSync(archivo).size > 1_000_000) continue;
      if (esLicenciaDeFuente(relative(raiz, archivo))) continue;
      for (const h of revisarTexto(readFileSync(archivo, "utf8"))) {
        hallazgos.push({ archivo: relative(raiz, archivo), ...h });
      }
    }
  }
  return hallazgos;
}

function principal() {
  const i = process.argv.indexOf("--raiz");
  const raiz = resolve(i > 0 ? process.argv[i + 1] : ".");
  const hallazgos = revisarRaiz(raiz);
  console.log(`Frontera: revisando ${CARPETAS.map((c) => c + "/").join(" y ")} en ${raiz}`);
  for (const h of hallazgos) console.error(`  ✗ ${h.archivo}:${h.linea} ${h.host} — ${h.motivo}`);
  if (hallazgos.length) {
    console.error(
      `✗ ${hallazgos.length} hallazgo(s). Si el host es legítimo, agrégalo a LISTA_BLANCA en ` +
        `scripts/verificar-frontera.mjs y justifícalo en el PR.`,
    );
    return 1;
  }
  console.log("✓ Sin hosts fuera de la lista blanca ni dominios institucionales.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
