// Si la conversación pasó su límite, pide guardar lo que solo está en ella antes de que la aplicación la resuma.
// Nadie cambia de sesión: guarda, se resume sola y sigue.
// Project Manager (rama mando): al terminar un turno; guarda en docs/mando/.
// Las demás: también entre una herramienta y otra, porque un turno largo puede llegar al resumen sin terminar.
// Solo en la nube: en la computadora de una persona no hay relevo que pedir.
// Se repite hasta que su relevo esté subido; nunca detiene una herramienta ni un segundo cierre del turno.
//
// Dónde se resumen: «autoCompactWindow» de settings.json, comprobado el 26-dic-2026. En la nube se resume en
// 0.8 × (ventana − 20 mil): 479 mil → 367 mil. La clave se lee al arrancar o reanudar la sesión; este programa, siempre.
import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const LIMITE_PM = 300_000;
const LIMITE = 300_000;
/** Cada cuánto crece la conversación antes de repetir el aviso entre herramientas. */
const REPETIR = 10_000;
/** Una sesión que ya venía muy arriba vuelve a guardar cada tanto: lo de hace 100 mil ya no alcanza. */
const TRAMO = 100_000;

const tokens = (u) =>
  (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);

/** Lo último del registro: entre herramientas no hace falta leerlo completo. */
function final(archivo, bytes = 1_000_000) {
  const f = openSync(archivo, "r");
  try {
    const { size } = fstatSync(f);
    const parte = Buffer.alloc(Math.min(size, bytes));
    readSync(f, parte, 0, parte.length, size - parte.length);
    return parte.toString("utf8");
  } finally {
    closeSync(f);
  }
}

/** ¿Esta sesión ya subió su relevo después de `desde`? Lo dice el commit, con su línea Claude-Session. */
function relevoSubido(raiz, desde, sesion) {
  const git = (...args) =>
    spawnSync("git", args, {
      cwd: raiz,
      encoding: "utf8",
      timeout: 10_000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
  const lineas = (r) => (r.status === 0 ? r.stdout.split("\n").filter(Boolean) : []);
  const relevo = (...donde) =>
    lineas(
      git(
        "log",
        ...donde,
        "--format=%H",
        "-1",
        `--since=${new Date(desde).toISOString()}`,
        "--fixed-strings",
        `--grep=${sesion}`,
        "--",
        "docs/estado/modulos",
      ),
    )[0];
  if (relevo("--remotes")) return true;
  // En un clon de una sola rama, subir otra no deja rastro aquí: se le pregunta al remoto.
  const local = relevo("HEAD", "--branches");
  if (!local) return false;
  return lineas(git("remote"))
    .flatMap((remoto) => lineas(git("ls-remote", "--heads", remoto)))
    .map((l) => l.split("\t")[0])
    .some(
      (punta) => punta === local || git("merge-base", "--is-ancestor", local, punta).status === 0,
    );
}

try {
  const datos = JSON.parse(readFileSync(0, "utf8"));
  if (datos.stop_hook_active) process.exit(0);
  const entreHerramientas = datos.hook_event_name === "PostToolUse";
  if (entreHerramientas) {
    if (datos.agent_id) process.exit(0); // Un ayudante: su conversación es otra.
    const ultimo = final(datos.transcript_path)
      .split("\n")
      .findLast((l) => /"usage"|"compact_boundary"/.test(l) && !l.includes('"isSidechain":true'));
    try {
      const e = JSON.parse(ultimo);
      if (e.type === "assistant" && tokens(e.message?.usage ?? {}) < LIMITE) process.exit(0);
      if (e.subtype === "compact_boundary") process.exit(0);
    } catch {
      // Renglón cortado: se revisa el registro completo.
    }
  }

  let usado = 0;
  let resumenes = 0;
  let cruce = 0; // Cuándo pasó el límite del PM desde el último resumen.
  let tramo = -1; // Las demás: el último tramo que pasó desde el último resumen…
  let pasoTramo = 0; // …y cuándo.
  for (const linea of readFileSync(datos.transcript_path, "utf8").split("\n")) {
    if (!linea.includes('"usage"') && !linea.includes('"compact_boundary"')) continue;
    let e;
    try {
      e = JSON.parse(linea);
    } catch {
      continue;
    }
    if (e.isSidechain) continue;
    if (e.subtype === "compact_boundary") {
      resumenes++;
      cruce = 0;
      usado = 0;
      tramo = -1;
      pasoTramo = 0;
    }
    const u = e.type === "assistant" && e.message?.usage;
    if (u) {
      usado = tokens(u);
      if (usado >= LIMITE_PM) cruce ||= Date.parse(e.timestamp) || 1;
      const t = Math.floor((usado - LIMITE) / TRAMO);
      if (t > tramo) {
        tramo = t;
        pasoTramo = Date.parse(e.timestamp) || 1;
      }
    }
  }

  const raiz = process.env.CLAUDE_PROJECT_DIR ?? datos.cwd;
  const rama = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], {
    cwd: raiz,
    encoding: "utf8",
  }).stdout?.trim();
  if (rama === "mando") {
    if (entreHerramientas) process.exit(0);
    const relevo = path.join(raiz, "docs/mando/RELEVO-PM.md");
    if (!cruce || (existsSync(relevo) && statSync(relevo).mtimeMs > cruce)) process.exit(0);
    console.error(
      "Límite de sesión: tu conversación se va a resumir pronto. Antes de cerrar este turno pon al día TABLERO.md y DECISIONES.md, escribe en docs/mando/RELEVO-PM.md lo que solo está en tu conversación (sin secretos, fallas de seguridad ni datos de pacientes) y súbelo. Después sigue igual en esta misma sesión: no propongas abrir otro Project Manager.",
    );
    process.exit(2);
  }

  // Quien trabaja en su propia computadora no es una sesión del tablero: no tiene relevo que subir.
  const sesion = process.env.CLAUDE_CODE_REMOTE_SESSION_ID?.replace(/^cse_/, "session_");
  if (!sesion || usado < LIMITE) process.exit(0);
  const marca = path.join(tmpdir(), `limite-${datos.session_id}-${resumenes}`);
  if (entreHerramientas) {
    const antes = existsSync(marca) ? Number(readFileSync(marca, "utf8")) : 0;
    if (usado < antes + REPETIR) process.exit(0);
    writeFileSync(marca, String(usado));
  }
  if (relevoSubido(raiz, pasoTramo, sesion)) process.exit(0);
  const aviso =
    "Límite de sesión: tu conversación se va a resumir pronto. Hazlo ahora, antes de seguir con lo demás: escribe en docs/estado/modulos/<tu módulo>.md lo que solo está en ella: el pedido en curso, lo decidido, lo que falta y las trampas (sin secretos, fallas de seguridad ni datos de pacientes). Súbelo a GitHub en un commit con tu línea Claude-Session: así se sabe que ya quedó. Después sigue igual, en esta misma sesión: termina lo que traes y toma pedidos nuevos. Si solo ayudas a otra sesión, entrégale tu resultado e ignora este aviso.";
  if (entreHerramientas) {
    console.log(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: aviso },
      }),
    );
    process.exit(0);
  }
  console.error(aviso);
  process.exit(2);
} catch (error) {
  console.error(`No pude revisar el límite de la sesión (${error.message}).`);
  process.exit(1);
}
