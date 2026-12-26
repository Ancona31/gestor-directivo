#!/usr/bin/env node
// Verificador de aislamiento de la app (docs/propuestas/multiunidad-auditoria-app.md §8, reglas
// 2 y 6; multiunidad-auditoria-bd.md §8, regla 6). Dos reglas baratas para no encarecer el paso a
// varias unidades:
//
//  1. Sin caché de datos compartida entre sesiones: en src/ no aparece "use cache" (ni sus
//     variantes "use cache: …"), cacheTag, unstable_cache ni revalidateTag. Solo cache() de React,
//     que dura una petición. Se buscan también en comentarios e imports: no hay lista blanca.
//  2. Ni un "America/Merida" nuevo. La zona sale de ZONA_HORARIA y src/lib/dominio/fechas.ts (en la
//     base, de una función que reciba el servicio):
//     - src/: lista de archivos permitidos congelada con su número de apariciones; un archivo
//       nuevo con el literal, o uno de la lista con más apariciones, falla. Si bajan, conviene
//       bajar aquí el número para que no vuelvan a subir.
//     - supabase/migrations/: solo las migraciones nuevas (número mayor que ULTIMA_MIGRACION) y
//       ninguna aparición. Las de la rama f1-residentes-guardias (0171–0175), escritas antes de
//       esta regla, quedan fuera por nombre: sus archivos conservan el literal (una migración
//       aplicada no se edita), pero las funciones que lo usaban (app.dia_de_guardia, app.guardia_en)
//       ya se reescribieron con la zona de la unidad en 0245; la exención solo cubre el texto viejo.
//     - Además, desde ULTIMA_MIGRACION_FECHAS en adelante, ni una llamada a app.fecha_merida( ni a
//       app.fecha_bitacora( (zona fija por dentro); fuera de comentarios. La hora local se pide a
//       app.fecha_local(instante, zona) con la zona de la unidad del servicio.
//  3. Ni un uso nuevo en src/ de los ayudantes de zona fija (AYUDANTES_DE_ZONA_FIJA). La lista por
//     archivo está en scripts/zona-fija-permitida.json y solo puede bajar; no cuentan las pruebas ni
//     las líneas de comentario. Los de zona obligatoria están en src/lib/dominio/fechas.ts.
//
// Uso: node scripts/verificar-aislamiento.mjs [--raiz DIR] [--listar]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const LITERAL_ZONA = "America/Merida";

/** Archivos de src/ que hoy contienen el literal y cuántas veces (congelado el 2026-12-01). */
export const ZONA_PERMITIDA_SRC = {
  "src/app/(personal)/_piso/formato.ts": 1,
  "src/componentes/censo/VisorAdjuntos.tsx": 1,
  "src/componentes/censo/ingreso/EmbudoIngreso.tsx": 2,
  "src/lib/dominio/censo/antiguedad.ts": 1,
  "src/lib/dominio/censo/historial.ts": 1,
  "src/lib/dominio/censo/ingreso.ts": 1,
  "src/lib/dominio/censo/laboratorios.ts": 2,
  "src/lib/dominio/censo/salidas.ts": 5,
  "src/lib/dominio/censo/vigencia.ts": 1,
  "src/lib/dominio/fechas.ts": 1,
};

const AQUI = dirname(fileURLToPath(import.meta.url));

/** Usos de los ayudantes de zona fija congelados el 2026-12-26: {archivo: usos}. Solo pueden bajar. */
export const ZONA_FIJA_PERMITIDA = JSON.parse(
  readFileSync(join(AQUI, "zona-fija-permitida.json"), "utf8"),
);

/** Los de src/lib/dominio/fechas.ts y sus copias en otros archivos, que suponen una sola zona. */
export const AYUDANTES_DE_ZONA_FIJA = [
  "ZONA_HORARIA",
  "fechaMerida",
  "fechaHoraMerida",
  "horaMerida",
  "diaMerida",
  "anioMerida",
  "hoyMerida",
  "useHoyMerida",
  "paredMerida",
  "instanteMerida",
  "instanteDesdeParedMerida",
  "diasNaturales",
  "zonaODeFabrica",
];

// `fechaBitacora` también es el nombre de un dato del censo: solo cuenta al llamarla.
const USO_ZONA_FIJA = new RegExp(
  `\\b(?:fechaBitacora(?=\\()|(?:${AYUDANTES_DE_ZONA_FIJA.join("|")})\\b)`,
  "g",
);

/** Usos de los ayudantes de zona fija en un texto, sin contar las líneas de comentario. */
export function contarZonaFija(texto) {
  return texto
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
    .reduce((n, l) => n + [...l.matchAll(USO_ZONA_FIJA)].length, 0);
}

/** Migraciones nuevas que sí nombran la zona: la lista de las zonas válidas. */
export const MIGRACIONES_CON_LA_LISTA_DE_ZONAS = new Set(["1480_zona_valida.sql"]);

/** Última migración existente al congelar la regla: de ahí en adelante, ni una aparición. */
export const ULTIMA_MIGRACION = 168;

/** Última migración que todavía podía llamar a app.fecha_merida / app.fecha_bitacora. */
export const ULTIMA_MIGRACION_FECHAS = 239;

const FUNCIONES_ZONA_FIJA = /\bapp\.(fecha_merida|fecha_bitacora)\s*\(/g;

/** Llamadas a funciones con la zona fija en un texto SQL, sin contar comentarios «--». */
export function contarFechaFija(texto) {
  return texto
    .split("\n")
    .map((l) => l.replace(/--.*$/, ""))
    .reduce((n, l) => n + [...l.matchAll(FUNCIONES_ZONA_FIJA)].length, 0);
}

/** Migraciones de la rama f1-residentes-guardias, anteriores a la regla (entran después). */
export const MIGRACIONES_ANTERIORES_A_LA_REGLA = new Set([
  "0171_medicos_base_y_residentes.sql",
  "0172_guardias_modelo.sql",
  "0173_residentes_lecturas_y_altas.sql",
  "0174_guardias_funciones.sql",
  "0175_retirar_columnas_de_personal.sql",
]);

const CACHE_PROHIBIDA = [
  { re: /(["'`])use cache(?::[^"'`]*)?\1/g, nombre: '"use cache"' },
  { re: /\bcacheTag\b/g, nombre: "cacheTag" },
  { re: /\bunstable_cache(?:Tag|Life)?\b/g, nombre: "unstable_cache" },
  { re: /\brevalidateTag\b/g, nombre: "revalidateTag" },
];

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
  ".md",
  ".mdx",
  ".sql",
]);
const SALTAR = new Set(["node_modules", ".next", ".claude", "dist", "build", "coverage"]);

const normalizar = (ruta) => ruta.split(sep).join("/");

/** Usos de caché prohibidos en un texto: [{linea, uso}]. */
export function buscarCache(texto) {
  const hallazgos = [];
  texto.split("\n").forEach((linea, i) => {
    for (const { re, nombre } of CACHE_PROHIBIDA) {
      const veces = [...linea.matchAll(re)].length;
      for (let k = 0; k < veces; k++) hallazgos.push({ linea: i + 1, uso: nombre });
    }
  });
  return hallazgos;
}

/** Número de apariciones del literal de la zona horaria en un texto. */
export function contarZona(texto) {
  return texto.split(LITERAL_ZONA).length - 1;
}

/** Número de una migración NNNN_nombre.sql, o null. */
export function numeroDeMigracion(nombre) {
  const m = /^(\d{4})_.*\.sql$/.exec(nombre);
  return m ? Number(m[1]) : null;
}

function* archivos(dir) {
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (SALTAR.has(entrada.name)) continue;
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) yield* archivos(ruta);
    else if (EXTENSIONES.has(extname(entrada.name))) yield ruta;
  }
}

/** Usos de los ayudantes de zona fija en DIR/src, sin las pruebas: {archivo: usos}. */
export function usosDeZonaFija(raiz) {
  const src = join(raiz, "src");
  const usos = {};
  if (!existsSync(src)) return usos;
  for (const ruta of archivos(src)) {
    if (!/(?<!\.test)\.tsx?$/.test(ruta)) continue;
    const n = contarZonaFija(readFileSync(ruta, "utf8"));
    if (n > 0) usos[normalizar(relative(raiz, ruta))] = n;
  }
  return Object.fromEntries(Object.entries(usos).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Revisa DIR/src y DIR/supabase/migrations. Devuelve {hallazgos: [{archivo, linea?, motivo}],
 * avisos: [texto]}.
 */
export function revisarRaiz(
  raiz,
  {
    permitidos = ZONA_PERMITIDA_SRC,
    ultimaMigracion = ULTIMA_MIGRACION,
    anteriores = MIGRACIONES_ANTERIORES_A_LA_REGLA,
    ultimaMigracionFechas = ULTIMA_MIGRACION_FECHAS,
    zonaFija = ZONA_FIJA_PERMITIDA,
  } = {},
) {
  const hallazgos = [];
  const avisos = [];
  const vistos = new Map();

  const src = join(raiz, "src");
  if (existsSync(src)) {
    for (const ruta of archivos(src)) {
      if (statSync(ruta).size > 2_000_000) continue;
      const archivo = normalizar(relative(raiz, ruta));
      const texto = readFileSync(ruta, "utf8");
      for (const h of buscarCache(texto)) {
        hallazgos.push({
          archivo,
          linea: h.linea,
          motivo: `${h.uso}: caché de datos compartida entre sesiones (solo cache() de React)`,
        });
      }
      const n = contarZona(texto);
      if (n > 0) vistos.set(archivo, n);
    }
  }
  const usos = usosDeZonaFija(raiz);
  for (const [archivo, n] of Object.entries(usos)) {
    const tope = zonaFija[archivo] ?? 0;
    if (n > tope) {
      hallazgos.push({
        archivo,
        motivo:
          `${n} ${n === 1 ? "uso" : "usos"} de ayudantes de zona fija (permitidos: ${tope}); ` +
          `usa los que piden la zona de la unidad (src/lib/dominio/fechas.ts)`,
      });
    }
  }
  for (const [archivo, tope] of Object.entries(zonaFija)) {
    const n = usos[archivo] ?? 0;
    if (n < tope) {
      avisos.push(
        `${archivo}: ayudantes de zona fija, bajó a ${n} (lista: ${tope}); baja el número en scripts/zona-fija-permitida.json.`,
      );
    }
  }
  for (const [archivo, n] of vistos) {
    const tope = permitidos[archivo] ?? 0;
    if (n > tope) {
      hallazgos.push({
        archivo,
        motivo:
          `"${LITERAL_ZONA}" aparece ${n} ${n === 1 ? "vez" : "veces"} (permitidas: ${tope}); ` +
          `usa ZONA_HORARIA o las funciones de src/lib/dominio/fechas.ts`,
      });
    } else if (n < tope) {
      avisos.push(
        `${archivo}: bajó a ${n} (lista: ${tope}); baja el número en ZONA_PERMITIDA_SRC.`,
      );
    }
  }
  for (const [archivo, tope] of Object.entries(permitidos)) {
    if (!vistos.has(archivo) && tope > 0) {
      avisos.push(`${archivo}: ya no tiene el literal; quítalo de ZONA_PERMITIDA_SRC.`);
    }
  }

  const migraciones = join(raiz, "supabase", "migrations");
  if (existsSync(migraciones)) {
    for (const nombre of readdirSync(migraciones).sort()) {
      const numero = numeroDeMigracion(nombre);
      if (numero === null || numero <= ultimaMigracion || anteriores.has(nombre)) continue;
      const texto = readFileSync(join(migraciones, nombre), "utf8");
      if (numero > ultimaMigracionFechas) {
        const f = contarFechaFija(texto);
        if (f > 0) {
          hallazgos.push({
            archivo: `supabase/migrations/${nombre}`,
            motivo:
              `${f} ${f === 1 ? "llamada" : "llamadas"} a app.fecha_merida/app.fecha_bitacora (zona fija); ` +
              `usa app.fecha_local(instante, zona) con la zona de la unidad del servicio`,
          });
        }
      }
      const n = MIGRACIONES_CON_LA_LISTA_DE_ZONAS.has(nombre) ? 0 : contarZona(texto);
      if (n > 0) {
        hallazgos.push({
          archivo: `supabase/migrations/${nombre}`,
          motivo:
            `"${LITERAL_ZONA}" aparece ${n} ${n === 1 ? "vez" : "veces"} en una migración nueva; ` +
            `pide la hora local a una función en vez de escribir la zona ` +
            `(regla 6 de docs/propuestas/multiunidad-auditoria-bd.md §8)`,
        });
      }
    }
  }
  return { hallazgos, avisos };
}

function principal() {
  const i = process.argv.indexOf("--raiz");
  const raiz = resolve(i > 0 ? process.argv[i + 1] : ".");
  if (process.argv.includes("--listar")) {
    console.log(JSON.stringify(usosDeZonaFija(raiz), null, 2));
    return 0;
  }
  console.log(`Aislamiento: revisando src/ y supabase/migrations/ en ${raiz}`);
  const { hallazgos, avisos } = revisarRaiz(raiz);
  for (const a of avisos) console.log(`  · ${a}`);
  for (const h of hallazgos) {
    console.error(`  ✗ ${h.archivo}${h.linea ? `:${h.linea}` : ""} — ${h.motivo}`);
  }
  if (hallazgos.length) {
    console.error(
      `✗ ${hallazgos.length} hallazgo(s). Ver docs/propuestas/multiunidad-auditoria-app.md §8.`,
    );
    return 1;
  }
  console.log(
    '✓ Sin caché compartida y sin "America/Merida" nuevos, ni ayudantes de zona fija nuevos.',
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(principal());
}
