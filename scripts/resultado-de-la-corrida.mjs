#!/usr/bin/env node
// Último trabajo de la corrida completa (ci.yml, «resultado»):
//   1. En rojo, dice qué PR entraron a la rama desde la última corrida completa en verde.
//   2. Lo que falló y pasó al repetirse (dentro de la corrida o al repetir sus trabajos) queda anotado
//      en el issue «Pruebas inestables»: un comentario por corrida, que nunca se borra.
// No detiene nada: el rojo ya lo dan los trabajos que fallaron.
//
// Uso: node scripts/resultado-de-la-corrida.mjs <carpeta con los resultados-*-intento-N>
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { git, lineas } from "./lib/git.mjs";
import { corridasEnVerde, crearApi, fueCompleta, nombreBase, trabajosDe } from "./lib/github.mjs";

export const TITULO_ISSUE = "Pruebas inestables";
export const ETIQUETA_ISSUE = "pruebas-inestables";

/** Pruebas de un reporte JSON de Playwright: { nombre, estado: expected | unexpected | flaky | skipped }. */
export function pruebasDelReporte(reporte) {
  const recorrer = (suite, titulos) => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((t) => ({
        nombre: `${spec.file} › ${[...titulos, spec.title].join(" › ")}`,
        estado: t.status,
      })),
    ),
    ...(suite.suites ?? []).flatMap((s) => recorrer(s, [...titulos, s.title])),
  ];
  // La primera suite es el archivo: su título ya va en spec.file.
  return (reporte.suites ?? []).flatMap((s) => recorrer(s, []));
}

/** Las que pasaron en su último intento, pero antes fallaron. `reportes`: [{ intento, pruebas }]. */
export function pruebasInestables(reportes) {
  const porNombre = new Map();
  for (const { pruebas } of [...reportes].sort((a, b) => a.intento - b.intento)) {
    for (const { nombre, estado } of pruebas) {
      if (estado === "skipped") continue;
      porNombre.set(nombre, [...(porNombre.get(nombre) ?? []), estado]);
    }
  }
  return [...porNombre]
    .filter(([, e]) => e.at(-1) !== "unexpected" && e.some((x) => x !== "expected"))
    .map(([nombre]) => nombre)
    .sort();
}

/** Trabajos sin reporte de Playwright que fallaron en un intento anterior y ya pasaron.
 *  `intentos`: los trabajos de cada intento, en orden. */
export function trabajosInestables(intentos) {
  const ultimo = new Map(intentos.flat().map((t) => [t.name, t.conclusion]));
  const fallaron = intentos
    .slice(0, -1)
    .flat()
    .filter((t) => !["success", "skipped"].includes(t.conclusion));
  return [...new Set(fallaron.map((t) => t.name))]
    .filter((n) => nombreBase(n) !== "e2e" && ultimo.get(n) === "success")
    .map((n) => {
      const paso = fallaron
        .find((t) => t.name === n)
        .steps?.find((p) => ["failure", "cancelled"].includes(p.conclusion));
      return paso ? `${n} › ${paso.name}` : n;
    })
    .sort();
}

/** Lee resultados-<trabajo>-intento-<N>/resultados.json. Uno ilegible no tumba a los demás. */
export function leerReportes(carpeta) {
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta).flatMap((nombre) => {
    const intento = /-intento-(\d+)$/.exec(nombre)?.[1];
    if (!intento) return [];
    try {
      const reporte = JSON.parse(readFileSync(join(carpeta, nombre, "resultados.json"), "utf8"));
      return [{ intento: Number(intento), pruebas: pruebasDelReporte(reporte) }];
    } catch (error) {
      console.log(`::warning::No se pudo leer ${nombre}: ${error.message}`);
      return [];
    }
  });
}

/** Los trabajos que no acabaron bien (`needs` del flujo). Uno que rebasa su límite de tiempo sale
 *  «cancelled» y uno que no corrió, «skipped»: en la corrida completa ninguno cuenta como verde. */
export function trabajosEnRojo(trabajos) {
  return Object.entries(trabajos)
    .filter(([, t]) => t.result !== "success")
    .map(([nombre, t]) => (t.result === "failure" ? nombre : `${nombre} (${t.result})`));
}

/** Lo unido a la rama entre dos commits: un renglón por PR o por commit suelto, del más nuevo al más viejo. */
export function entroDesde(desde, hasta, cwd) {
  return lineas(git(["log", "--first-parent", "--format=%h %s", `${desde}..${hasta}`], cwd)).map(
    (l) => {
      const pr = /\(#(\d+)\)$/.exec(l)?.[1] ?? /^\w+ Merge pull request #(\d+)/.exec(l)?.[1];
      return pr ? `#${pr} · ${l}` : `sin PR · ${l}`;
    },
  );
}

/** La última corrida completa en verde de la rama, sin contar la de ahora. */
export async function ultimaEnVerde(api, rama, actual) {
  for (const corrida of await corridasEnVerde(api, `branch=${encodeURIComponent(rama)}`)) {
    if (corrida.id !== actual && fueCompleta(await trabajosDe(api, corrida.id))) return corrida;
  }
  return null;
}

/** Un comentario por corrida: si se repite, se corrige el suyo en lugar de sumar otro. */
export async function anotarInestables(api, { corrida, texto }) {
  const abiertos = await api(`issues?labels=${ETIQUETA_ISSUE}&state=open&per_page=1`);
  const issue =
    abiertos[0] ??
    (await api("issues", {
      metodo: "POST",
      cuerpo: {
        title: TITULO_ISSUE,
        labels: [ETIQUETA_ISSUE],
        body:
          "El CI anota aquí, solo, cada prueba que falló y pasó al repetirse en la corrida completa. " +
          "No detienen a nadie, pero siguen corriendo: ninguna se quita ni se salta. " +
          "Un comentario por corrida.",
      },
    }));
  const marca = `<!-- corrida:${corrida} -->`;
  const cuerpo = { body: `${marca}\n${texto}` };
  for (let pagina = 1; ; pagina++) {
    const lista = await api(`issues/${issue.number}/comments?per_page=100&page=${pagina}`);
    const previo = lista.find((c) => c.body.startsWith(marca));
    if (previo) return api(`issues/comments/${previo.id}`, { metodo: "PATCH", cuerpo });
    if (lista.length < 100) break;
  }
  return api(`issues/${issue.number}/comments`, { metodo: "POST", cuerpo });
}

async function principal(carpeta) {
  const e = process.env;
  const api = crearApi({ repo: e.GITHUB_REPOSITORY, token: e.GITHUB_TOKEN });
  const corrida = Number(e.GITHUB_RUN_ID);
  const intento = Number(e.GITHUB_RUN_ATTEMPT);
  const enlace = `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}/actions/runs/${corrida}`;
  const resumen = [];

  const rojos = trabajosEnRojo(JSON.parse(e.TRABAJOS));
  if (rojos.length) {
    resumen.push(`## En rojo: ${rojos.join(", ")}`, "");
    const verde = await ultimaEnVerde(api, e.GITHUB_REF_NAME, corrida);
    if (verde) {
      const entraron = entroDesde(verde.head_sha, e.GITHUB_SHA);
      const titulo = `Entraron desde la última corrida en verde (${verde.head_sha.slice(0, 8)})`;
      resumen.push(`${titulo}: ${verde.html_url}`, "", ...entraron.map((r) => `- ${r}`), "");
      console.log(`::error title=${titulo}::${entraron.join("%0A") || "nada: es el mismo commit"}`);
    } else {
      resumen.push("No hay una corrida completa en verde con la cual comparar.", "");
      console.log("::error::No hay una corrida completa en verde con la cual comparar.");
    }
  }

  const intentos = [];
  for (let n = 1; intento > 1 && n <= intento; n++)
    intentos.push(await trabajosDe(api, corrida, n));
  const inestables = [...pruebasInestables(leerReportes(carpeta)), ...trabajosInestables(intentos)];
  if (inestables.length) {
    const lista = inestables.map((n) => `- \`${n.replaceAll("`", "'")}\``);
    resumen.push("## Inestables: fallaron y pasaron al repetirse", "", ...lista, "");
    const texto = [`${e.GITHUB_REF_NAME} ${e.GITHUB_SHA.slice(0, 8)} · ${enlace}`, "", ...lista];
    await anotarInestables(api, { corrida, texto: texto.join("\n") });
  }

  const salida = (resumen.length ? resumen : ["Todo en verde y nada inestable."]).join("\n");
  console.log(salida);
  if (e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, `${salida}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await principal(process.argv[2] ?? "resultados");
}
