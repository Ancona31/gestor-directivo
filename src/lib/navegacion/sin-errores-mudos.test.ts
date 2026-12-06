import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guarda contra los errores mudos (fallas de fondo del 6 dic, punto 4): una acción de servidor
 * llamada desde el cliente con `.catch(() => …)` se traga el error de «cliente desactualizado»
 * (la PWA quedó abierta durante un despliegue) y la interfaz falla en silencio. Toda acción así
 * pasa por el ayudante de src/lib/navegacion/acciones.ts (llamarAccion, fallaDeAccion,
 * fallaDeAccionCallada o siFallaLaAccion), que convierte ese error en «hay versión nueva» y deja
 * un aviso visible para los demás.
 *
 * Recorre el código: en cada archivo que no es de servidor ("use server", route.ts), busca
 * `X.catch(h)` donde `h` es una función que ignora el error (sin parámetros) y `X` nace de la
 * llamada a una función importada de un módulo "use server". Aplica también a `.then(_, h)`.
 */

const RAIZ = resolve(__dirname, "../../..");
const SRC = join(RAIZ, "src");

function archivos(dir: string): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...archivos(ruta));
    else if (/\.(ts|tsx)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre)) salida.push(ruta);
  }
  return salida;
}

function directiva(texto: string): string | null {
  const m = /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*\s*["'](use (?:server|client))["']/.exec(
    texto,
  );
  return m ? m[1] : null;
}

const cacheDirectiva = new Map<string, string | null>();
function directivaDe(ruta: string): string | null {
  if (!cacheDirectiva.has(ruta)) cacheDirectiva.set(ruta, directiva(readFileSync(ruta, "utf8")));
  return cacheDirectiva.get(ruta)!;
}

function resolverModulo(desde: string, especificador: string): string | null {
  let base: string;
  if (especificador.startsWith("@/")) base = join(SRC, especificador.slice(2));
  else if (especificador.startsWith(".")) base = resolve(dirname(desde), especificador);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** Nombres locales importados de módulos "use server" (acciones de servidor). */
function accionesImportadas(ruta: string, fuente: ts.SourceFile): Set<string> {
  const nombres = new Set<string>();
  for (const s of fuente.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    const destino = resolverModulo(ruta, s.moduleSpecifier.text);
    if (!destino || directivaDe(destino) !== "use server") continue;
    const c = s.importClause;
    if (!c || c.isTypeOnly) continue;
    if (c.name) nombres.add(c.name.text);
    if (c.namedBindings && ts.isNamedImports(c.namedBindings))
      for (const e of c.namedBindings.elements) if (!e.isTypeOnly) nombres.add(e.name.text);
  }
  return nombres;
}

/** ¿La función ignora el error (no declara parámetro, o no lo usa)? */
function ignoraElError(n: ts.Node | undefined): boolean {
  if (!n || !(ts.isArrowFunction(n) || ts.isFunctionExpression(n))) return false;
  const p = n.parameters[0];
  if (!p) return true;
  if (!ts.isIdentifier(p.name)) return false;
  const nombre = p.name.text;
  let usado = false;
  const buscar = (m: ts.Node) => {
    if (usado) return;
    if (ts.isIdentifier(m) && m.text === nombre && m !== p.name) usado = true;
    else ts.forEachChild(m, buscar);
  };
  buscar(n.body);
  return !usado;
}

/** Baja por la cadena `a(...).then(...).finally(...)` hasta la llamada que la origina. */
function origen(n: ts.Expression): ts.Expression {
  let e = n;
  for (;;) {
    if (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e)) e = e.expression;
    else if (
      ts.isCallExpression(e) &&
      ts.isPropertyAccessExpression(e.expression) &&
      ["then", "catch", "finally"].includes(e.expression.name.text)
    )
      e = e.expression.expression;
    else return e;
  }
}

function nombreLlamado(e: ts.Expression): string | null {
  if (!ts.isCallExpression(e)) return null;
  const c = e.expression;
  if (ts.isIdentifier(c)) return c.text;
  return null;
}

export function erroresMudos(ruta: string, texto: string): string[] {
  const fuente = ts.createSourceFile(ruta, texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const acciones = accionesImportadas(ruta, fuente);
  if (acciones.size === 0) return [];
  const hallazgos: string[] = [];
  const visitar = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const metodo = n.expression.name.text;
      const manejador =
        metodo === "catch" ? n.arguments[0] : metodo === "then" ? n.arguments[1] : undefined;
      if (ignoraElError(manejador)) {
        const llamado = nombreLlamado(origen(n.expression.expression));
        if (llamado && acciones.has(llamado)) {
          const { line } = fuente.getLineAndCharacterOfPosition(n.expression.name.getStart());
          hallazgos.push(`${relative(RAIZ, ruta)}:${line + 1} ${llamado}(…).${metodo}(() => …)`);
        }
      }
    }
    ts.forEachChild(n, visitar);
  };
  visitar(fuente);
  return hallazgos;
}

describe("acciones de servidor sin errores mudos", () => {
  it("ninguna llamada desde el cliente se traga el error con .catch(() => …)", () => {
    const hallazgos = archivos(SRC)
      .filter((r) => directivaDe(r) !== "use server" && !/\/route\.ts$/.test(r))
      .flatMap((r) => erroresMudos(r, readFileSync(r, "utf8")));
    expect(
      hallazgos,
      "Usa llamarAccion / fallaDeAccion / siFallaLaAccion de @/lib/navegacion/acciones",
    ).toEqual([]);
    // Lee y analiza todo src/: con la máquina ocupada pasa de los 5 s por omisión.
  }, 60_000);

  it("la guarda detecta el patrón (caso sembrado)", () => {
    const ruta = join(SRC, "app/(personal)/_piso/ejemplo-sembrado.tsx");
    const texto = [
      '"use client";',
      'import { misAsignadosAccion } from "./acciones-asignados";',
      "async function f() {",
      "  const a = await misAsignadosAccion().catch(() => null);",
      "  const b = await misAsignadosAccion()",
      "    .then((x) => x)",
      "    .catch(() => undefined);",
      "  misAsignadosAccion().then(() => 1, () => 2);",
      "  const c = await misAsignadosAccion().catch((e) => e);",
      "  const d = await misAsignadosAccion().catch((_e) => null);",
      "  return [a, b, c, d];",
      "}",
    ].join("\n");
    expect(erroresMudos(ruta, texto)).toEqual([
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:4 misAsignadosAccion(…).catch(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:7 misAsignadosAccion(…).catch(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:8 misAsignadosAccion(…).then(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:10 misAsignadosAccion(…).catch(() => …)",
    ]);
  });
});
