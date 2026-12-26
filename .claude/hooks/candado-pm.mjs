// Candado del Project Manager: solo actúa si la sesión está en la rama mando.
// Deja escribir en docs/mando/, leer los documentos (no el código ni las maquetas) y unir PR. Lo demás lo detiene.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

const rama = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], {
  cwd: process.env.CLAUDE_PROJECT_DIR ?? process.cwd(),
  encoding: "utf8",
}).stdout?.trim();
if (rama !== "mando") process.exit(0);

const CARPETA = "docs/mando/";
const LECTURA = new Set([
  "ls",
  "cat",
  "head",
  "tail",
  "grep",
  "wc",
  "date",
  "pwd",
  "cd",
  "echo",
  "true",
]);
const GIT = new Set([
  "fetch",
  "status",
  "log",
  "show",
  "diff",
  "add",
  "commit",
  "push",
  "pull",
  "switch",
  "branch",
  "rev-parse",
  "ls-tree",
  "ls-files",
  "ls-remote",
]);

const LEIBLE =
  /^(docs\/(mando|estado|decisiones|especificacion|planes)(\/.*)?(?<!\.html|\.png|\.jpe?g|\.webp|\.svg)|[^/]+\.md)$/;
const CONCLUSION =
  "no lees código, cambios de código ni maquetas: llenan tu conversación. Pídele la conclusión a la sesión que lo cuida.";

const detener = (motivo) => {
  console.error(
    `Candado del Project Manager: ${motivo} Este trabajo es de otra sesión: mándale un pedido.`,
  );
  process.exit(2);
};
const reescribir = (motivo) => {
  console.error(`Candado del Project Manager: ${motivo} Hazlo de otra forma.`);
  process.exit(2);
};

/** Ruta relativa al repositorio, resolviendo enlaces del primer directorio que exista. */
function relativa(archivo, raiz) {
  let base = path.resolve(raiz, archivo);
  const resto = [];
  for (;;) {
    try {
      return path.relative(realpathSync(raiz), path.join(realpathSync(base), ...resto));
    } catch {
      resto.unshift(path.basename(base));
      base = path.dirname(base);
    }
  }
}

/** Detiene la lectura de un archivo o carpeta del repositorio que no sea de documentos. */
function revisarLectura(archivo, raiz, desde = raiz) {
  const ruta = relativa(path.resolve(desde, archivo.replace(/[*?[].*$/, "")), raiz);
  if (ruta.startsWith("..")) return; // Fuera del repositorio: resultados guardados por la aplicación.
  if (!LEIBLE.test(ruta)) detener(CONCLUSION);
}

/** Revisa las rutas que recibe cat, head, tail, grep o wc. */
function revisarLector(programa, args, raiz, desde) {
  let rutas = args.filter((a, i) => !a.startsWith("-") && !/^-(n|c|m|A|B|C|e|f)$/.test(args[i - 1]));
  if (programa === "grep") {
    if (!args.some((a) => /^-e/.test(a))) rutas = rutas.slice(1);
    const recursivo = args.some((a) => /^-(?!-)[a-zA-Z]*[rR]/.test(a) || a === "--recursive");
    if (recursivo && !rutas.length) rutas = ["."];
  }
  for (const r of rutas) revisarLectura(r, raiz, desde);
}

/** Parte el comando en órdenes y palabras respetando comillas. Null si trae algo que no se puede revisar. */
function partir(comando) {
  const ordenes = [[]];
  let palabra = null;
  let comilla = null;
  const cerrar = () => {
    if (palabra !== null) ordenes.at(-1).push(palabra);
    palabra = null;
  };
  for (let i = 0; i < comando.length; i++) {
    const c = comando[i];
    if (comilla === "'") {
      if (c === "'") comilla = null;
      else palabra += c;
      continue;
    }
    if (c === "`" || c === "\\" || c === "$") return null;
    if (comilla === '"') {
      if (c === '"') comilla = null;
      else palabra += c;
      continue;
    }
    if (c === "'" || c === '"') {
      comilla = c;
      palabra ??= "";
    } else if ("<>(){}#".includes(c)) return null;
    else if (";&|\n".includes(c)) {
      cerrar();
      ordenes.push([]);
    } else if (/\s/.test(c)) cerrar();
    else palabra = (palabra ?? "") + c;
  }
  if (comilla) return null;
  cerrar();
  return ordenes.filter((o) => o.length);
}

function revisarGit(args) {
  const [sub, ...resto] = args;
  if (!GIT.has(sub)) detener(`«git ${sub ?? ""}» no está permitido.`);
  if (
    resto.some((a) =>
      /^(--output|--ext-diff|--textconv|--upload-pack|--receive-pack|--exec|--no-verify|--force|-f$|--delete|-d$|-D$|--mirror|--all$|--tags$)/.test(
        a,
      ),
    )
  )
    detener("esa opción de git no está permitida.");
  if (["show", "diff", "log"].includes(sub)) {
    const corte = resto.indexOf("--");
    const rutas = corte < 0 ? [] : resto.slice(corte + 1);
    const deArchivo = resto.filter((a) => !a.startsWith("-") && /^[^:]+:./.test(a));
    for (const a of deArchivo)
      if (!LEIBLE.test(path.posix.normalize(a.slice(a.indexOf(":") + 1)))) detener(CONCLUSION);
    const pideCambios = resto.some((a) => /^(-p|-u|-U\d*|--patch.*|--unified.*|-L.*|-c|--cc)$/.test(a));
    const soloNombres = resto.some((a) =>
      /^(--stat|--shortstat|--numstat|--name-only|--name-status|-s|--no-patch)/.test(a),
    );
    const soloDocumentos = rutas.length && rutas.every((a) => LEIBLE.test(path.posix.normalize(a)));
    const enseña = pideCambios || (sub !== "log" && !soloNombres && !deArchivo.length);
    if (enseña && !soloDocumentos)
      reescribir("usa --stat para ver solo los nombres; no lees cambios de código.");
  }
  if (
    sub === "add" &&
    !(
      resto.length &&
      resto.every((a) => !a.startsWith("-") && !a.includes("..") && (a + "/").startsWith(CARPETA))
    )
  )
    detener(`solo puedes agregar archivos de ${CARPETA}.`);
  if (
    sub === "commit" &&
    resto.some((a) => /^-(?!-)[a-z]*a/.test(a) || a === "--include" || a === "-i")
  )
    detener("agrega los archivos por su nombre.");
  if (sub === "push") {
    const destino = resto.filter((a) => a !== "-u" && a !== "--set-upstream");
    if (destino.length !== 2 || destino[0] !== "origin" || destino[1] !== "mando")
      detener("solo puedes subir la rama mando.");
  }
  if (sub === "pull" && resto.join(" ") !== "origin mando")
    detener("solo puedes traer la rama mando.");
  if (sub === "branch" && resto.some((a) => !/^(-a|-r|-v|-vv|--show-current|--list)$/.test(a)))
    detener("solo puedes ver las ramas.");
  if (sub === "switch" && resto.join(" ") !== "mando") detener("tu rama es mando.");
}

function revisarGh(args) {
  if (args[0] !== "api") detener("solo puedes usar «gh api».");
  const texto = args.join(" ");
  if (args.filter((a) => /^(-X|--method)/.test(a)).length > 1) detener("indica un solo método.");
  const escribe = args.some((a) => /^(-X|--method|-f|-F|--field|--raw-field|--input)/.test(a));
  const metodo = args.some(
    (a, i) =>
      (/^(-X|--method)$/.test(a) && args[i + 1] === "GET") || /^(-X|--method)=?GET$/.test(a),
  );
  if (!escribe || metodo) {
    const ruta = args.slice(1).find((a) => /^\/?(repos|search|user|orgs)\b/.test(a)) ?? "";
    if (
      /\/git\/blobs|\/logs\b|^\/?search\/code/.test(ruta) ||
      /\.(diff|patch|raw)\b/.test(texto) ||
      (/\/contents\//.test(ruta) &&
        !LEIBLE.test(ruta.replace(/^.*?\/contents\//, "").replace(/\?.*$/, "")))
    )
      detener(CONCLUSION);
    const filtro = args.some((a) => /^(--jq|-q)/.test(a));
    if (!filtro) reescribir("agrega --jq y pide solo los datos que necesitas.");
    if (/\bpatch\b/.test(texto) || (/\/(files|compare\/)/.test(ruta) && /--jq[ =]\.(\[\])?( |$)/.test(texto)))
      detener(CONCLUSION);
    return;
  }
  const ruta = args.find((a) => /^repos\/[^/\s]+\/[^/\s]+\/pulls\/\d+\/merge$/.test(a));
  const une = ruta && /(^| )(-X|--method)[ =]?PUT( |$)/.test(texto);
  if (!une) detener("en GitHub solo puedes leer y unir PR.");
  const base = spawnSync("gh", ["api", ruta.replace(/\/merge$/, ""), "--jq", ".base.ref"], {
    encoding: "utf8",
    timeout: 20000,
  }).stdout?.trim();
  if (base !== "develop") detener("solo puedes unir PR que van a develop.");
}

let entrada = "";
for await (const parte of process.stdin) entrada += parte;

try {
  const { tool_name: herramienta, tool_input: datos, cwd } = JSON.parse(entrada);
  const raiz = process.env.CLAUDE_PROJECT_DIR ?? cwd;
  if (herramienta === "Bash") {
    const ordenes = partir(datos.command.replace(/\s2>(&1|\/dev\/null)(?=[\s;|&]|$)/g, ""));
    if (!ordenes) reescribir("usa comandos sencillos, sin redirecciones ni variables.");
    let desde = cwd ?? raiz;
    for (const [programa, ...args] of ordenes) {
      if (programa === "git") revisarGit(args);
      else if (programa === "gh") revisarGh(args);
      else if (!LECTURA.has(programa)) reescribir(`«${programa}» no está permitido.`);
      else if (programa === "cd") desde = path.resolve(desde, args[0] ?? ".");
      else if (/^(cat|head|tail|grep|wc)$/.test(programa)) revisarLector(programa, args, raiz, desde);
    }
  } else if (["Edit", "Write", "NotebookEdit"].includes(herramienta)) {
    const archivo = datos.file_path ?? datos.notebook_path;
    if (!archivo || !relativa(archivo, raiz).startsWith(CARPETA))
      detener(`solo puedes escribir en ${CARPETA}.`);
  } else if (herramienta === "Read") revisarLectura(datos.file_path, raiz);
  else if (herramienta === "Grep") revisarLectura(datos.path ?? ".", raiz, cwd);
  else if (/^(Agent|Task)$/.test(herramienta))
    detener("no lanzas ayudantes: lo investiga la sesión que cuida esa parte.");
  else if (/__list_sessions$/.test(herramienta))
    reescribir("no abras la lista de sesiones; el id de cada una está en docs/mando/TABLERO.md.");
  else if (/__read_(artifact|shared_artifact|file)$/.test(herramienta)) detener(CONCLUSION);
  else if (
    /^(Artifact|mcp__.*__(publish_files|publish_version|edit_version|create_from_type))$/.test(
      herramienta,
    )
  )
    detener("no publicas páginas ni maquetas.");
  // Cualquier otra herramienta pasa: el filtro de settings.json puede coincidir con nombres parecidos.
} catch (error) {
  detener(`no pude revisar la acción (${error.message}).`);
}
