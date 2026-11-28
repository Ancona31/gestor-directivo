// Ayudas mínimas de git compartidas por los verificadores de scripts/.
import { execFileSync } from "node:child_process";

export function git(args, cwd = process.cwd()) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function lineas(texto) {
  return texto.split("\n").filter(Boolean);
}

export function existeRef(ref, cwd) {
  try {
    git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], cwd);
    return true;
  } catch {
    return false;
  }
}

/** Rama base para comparar: BASE_REF, o origin/develop, o develop. */
export function baseDeComparacion(cwd, preferida = process.env.BASE_REF) {
  const candidatas = [preferida, "origin/develop", "develop"].filter(Boolean);
  return candidatas.find((ref) => existeRef(ref, cwd)) ?? null;
}

/** Rama actual: RAMA, GITHUB_HEAD_REF (PR), GITHUB_REF_NAME (push) o la de git. */
export function ramaActual(cwd) {
  const deEntorno = process.env.RAMA || process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME;
  if (deEntorno) return deEntorno;
  try {
    return git(["rev-parse", "--abbrev-ref", "HEAD"], cwd).trim();
  } catch {
    return "";
  }
}

/** Copias de otros escritores, dependencias y compilados: ningún verificador entra ahí. */
export const RE_EXCLUIDO = /(^|\/)(\.claude\/worktrees|node_modules|\.next)\//;

/** Archivos agregados o modificados respecto a la base, más los cambios sin confirmar. */
export function archivosCambiados(base, cwd) {
  const conjunto = new Set();
  if (base) {
    lineas(git(["diff", "--name-only", "--diff-filter=ACMR", `${base}...HEAD`], cwd)).forEach((a) =>
      conjunto.add(a),
    );
  }
  lineas(git(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"], cwd)).forEach((a) =>
    conjunto.add(a),
  );
  lineas(git(["ls-files", "--others", "--exclude-standard"], cwd)).forEach((a) => conjunto.add(a));
  return [...conjunto].filter((a) => !RE_EXCLUIDO.test(a)).sort();
}
