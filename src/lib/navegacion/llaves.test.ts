import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CLAVE_EFECTOS, CLAVE_EFECTOS_MEDIDO } from "@/lib/apariencia/efectos";
import { CLAVES_BARRA } from "./barra-lateral";
import { anotada, LLAVES } from "./llaves";
import { llaveModulos } from "./modulos-cerrados";

/** Los guiones corren antes que la app y leen aparte: solo llaves del equipo. */
const DEL_HEAD: Record<string, readonly string[]> = {
  "src/lib/apariencia/efectos.ts": [CLAVE_EFECTOS, CLAVE_EFECTOS_MEDIDO],
  "src/lib/navegacion/barra-lateral.ts": Object.values(CLAVES_BARRA),
  "src/componentes/ui/BotonPlegarBarra.tsx": Object.values(CLAVES_BARRA),
  // Junto a la barra lateral, no en el <head>: hace falta saber de quién es.
  "src/lib/navegacion/modulos-cerrados.ts": [llaveModulos("00000000-0000-4000-8000-000000000001")],
};
const LA_PIEZA = "src/lib/navegacion/pestana.ts";
/** Archivos de terceros, copiados al compilar. */
const AJENOS = /^public\/(ocr|pdfjs)\//;

const archivos = ["src", "public"].flatMap((raiz) =>
  readdirSync(raiz, { recursive: true, encoding: "utf8" })
    .map((f) => join(raiz, f))
    .filter((f) => /\.(ts|tsx|js|mjs|html)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .filter((f) => !AJENOS.test(f)),
);
/** Donde el navegador guarda algo, además de las llaves: solo lo usa quien se nombra aquí. */
const GUARDAN = [
  "sessionStorage",
  "localStorage",
  "indexedDB",
  "openDatabase",
  "caches",
  "document.cookie",
  "history.state",
  "navigator.storage",
] as const;
/** Un nombre que se arma al correr sobre uno de estos no se puede revisar. */
const ARMADO = "nombre armado";
const RAICES = /^(window|globalThis|self|document|history|navigator)$/;
const DE: Record<string, string> = { cookie: "document", state: "history", storage: "navigator" };

/** Lo que usa este código, comentarios aparte. Lo escrito en un texto (los guiones) también cuenta. */
function usos(texto: string, archivo = "x.tsx"): string[] {
  const vistos = new Set<string>();
  if (archivo.endsWith(".html")) {
    for (const g of GUARDAN) if (texto.includes(g)) vistos.add(g);
    return [...vistos];
  }
  const raiz = ts.createSourceFile(archivo, texto, ts.ScriptTarget.Latest, true);
  /** `window`, `(window as X)`, `window.document` → el último nombre. */
  const nombre = (n: ts.Node): string =>
    ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)
      ? nombre(n.expression)
      : ts.isPropertyAccessExpression(n)
        ? n.name.text
        : ts.isIdentifier(n)
          ? n.text
          : "";
  /** El texto que da una expresión hecha solo de textos, o null. */
  const fijo = (n: ts.Node): string | null => {
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return fijo(n.expression);
    if (ts.isStringLiteralLike(n)) return n.text;
    if (ts.isTemplateExpression(n)) {
      const partes = n.templateSpans.map((s) => [fijo(s.expression), s.literal.text]).flat();
      return partes.includes(null) ? null : n.head.text + partes.join("");
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const [a, b] = [fijo(n.left), fijo(n.right)];
      return a === null || b === null ? null : a + b;
    }
    return null;
  };
  const enTexto = (t: string) => {
    for (const g of GUARDAN)
      if (new RegExp(`\\b${g.replace(".", "\\.")}\\b`).test(t)) vistos.add(g);
  };
  const alLeer = (de: string, que: string) => {
    if (DE[que] === de) vistos.add(`${de}.${que}`);
    else enTexto(que);
  };
  /** `replaceState(history.state, …)`: repite lo que Next ya tenía, no guarda nada. */
  const seRepite = (n: ts.Node) =>
    ts.isCallExpression(n.parent) &&
    n.parent.arguments[0] === n &&
    /^(push|replace)State$/.test(nombre(n.parent.expression));

  const ver = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n)) {
      if (!seRepite(n)) alLeer(nombre(n.expression), n.name.text);
    } else if (ts.isElementAccessExpression(n)) {
      const que = fijo(n.argumentExpression);
      const de = nombre(n.expression);
      if (que !== null) alLeer(de, que);
      else if (RAICES.test(de)) vistos.add(ARMADO);
    } else if (ts.isIdentifier(n)) {
      const p = n.parent;
      const esSuNombre = ts.isPropertyAccessExpression(p) && p.name === n;
      if (!esSuNombre) enTexto(n.text);
    } else if (ts.isVariableDeclaration(n) && n.initializer && ts.isObjectBindingPattern(n.name)) {
      for (const e of n.name.elements)
        alLeer(nombre(n.initializer), (e.propertyName ?? e.name).getText());
    } else if (ts.isCallExpression(n) && /^(push|replace)State$/.test(nombre(n.expression))) {
      const estado = n.arguments[0];
      if (estado && estado.kind !== ts.SyntaxKind.NullKeyword && !esElDeNext(estado))
        vistos.add("history.state");
    }
    const t = fijo(n);
    if (t !== null) enTexto(t);
    else if (ts.isTemplateExpression(n))
      enTexto([n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" "));
    ts.forEachChild(n, ver);
  };
  const esElDeNext = (n: ts.Node) =>
    ts.isPropertyAccessExpression(n) &&
    n.name.text === "state" &&
    nombre(n.expression) === "history";
  ver(raiz);
  return [...vistos].sort();
}

const DE_CADA_UNO = new Map(archivos.map((f) => [f, usos(readFileSync(f, "utf8"), f)]));
const conUso = (...que: string[]) =>
  archivos.filter((f) => DE_CADA_UNO.get(f)!.some((u) => que.includes(u))).sort();
/** El código, sin las líneas de comentario: para buscar en él nombres de llaves. */
const codigo = (f: string) =>
  readFileSync(f, "utf8")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\/?\*)/.test(l))
    .map((l) => l.replace(/\s\/\/ .*$/, ""))
    .join("\n");

describe("lo que cuenta como guardar", () => {
  it.each([
    ["sessionStorage.setItem(k, v)", "sessionStorage"],
    ["/* nota */ localStorage.setItem(k, v)", "localStorage"],
    ["f(); // nota\n/* a */ window.localStorage.clear() // b", "localStorage"],
    ['window["localStorage"]', "localStorage"],
    ['window["local" + "Storage"]', "localStorage"],
    ['(globalThis as X)[`${"session"}Storage`]', "sessionStorage"],
    ['const a = "local" + "Storage"; window[a]', "localStorage", ARMADO],
    ["window[partes.join('')]", ARMADO],
    ["const { localStorage: l } = window", "localStorage"],
    ["document.cookie = x", "document.cookie"],
    ['window.document["cookie"]', "document.cookie"],
    ["const { cookie } = document", "document.cookie"],
    ["history.state.algo", "history.state"],
    ["const { state } = window.history", "history.state"],
    ['window.history.pushState({ texto }, "", url)', "history.state"],
    ['window.history.replaceState({ ...window.history.state, texto }, "")', "history.state"],
    ['const guion = `document.cookie="a"`', "document.cookie"],
    ["indexedDB.open(x)", "indexedDB"],
    ["navigator.storage.getDirectory()", "navigator.storage"],
  ])("%s", (texto, ...esperado) => {
    expect(usos(texto as string)).toEqual([...esperado].sort());
  });

  it.each([
    "// localStorage\nf()",
    "/** sessionStorage: así se usa */ f()",
    "f(/* document.cookie */)",
    'window.history.replaceState(null, "", url)',
    'window.history.replaceState(window.history.state, "", url)',
    "const { state } = props; props.state; request.cookies",
  ])("no: %s", (texto) => expect(usos(texto)).toEqual([]));
});

describe("todo lo que se guarda en el navegador está anotado", () => {
  it("sessionStorage y localStorage solo se usan por casilla()", () => {
    expect(conUso("sessionStorage", "localStorage")).toEqual(
      [LA_PIEZA, ...Object.keys(DEL_HEAD)].sort(),
    );
  });

  it("la cookie solo la leen la pieza y el guion del tema, que es del equipo", () => {
    // El guion pinta la apariencia antes del primer pintado; dice colores, no de quién.
    expect(conUso("document.cookie")).toEqual(["src/lib/apariencia/apariencia.ts", LA_PIEZA]);
  });

  it("en el historial del navegador no se guarda nada, y ningún nombre se arma al correr", () => {
    // sin-red.ts no guarda: devuelve a su lugar, sin tocarlo, lo que Next tenía en esta pantalla.
    expect(conUso("history.state")).toEqual(["src/lib/navegacion/sin-red.ts"]);
    expect(conUso(ARMADO)).toEqual([]);
  });

  it("los guiones del <head> solo leen llaves del equipo", () => {
    for (const llave of Object.values(DEL_HEAD).flat())
      expect(anotada(llave), llave).toMatchObject({ de: "equipo" });
  });

  it("las cachés tienen nombre anotado, y son del equipo", () => {
    const nombres = conUso("caches").flatMap((f) =>
      [...codigo(f).matchAll(/const CACHE\w* = "([^"]+)"/g)].map((m) => m[1]),
    );
    expect([...new Set(nombres)].sort()).toEqual(
      LLAVES.filter((x) => x.en === "cache")
        .map((x) => x.llave)
        .sort(),
    );
    for (const f of conUso("caches"))
      expect(codigo(f), f).not.toMatch(/\bopen\(\s*(?!CACHE)|caches\[/);
    for (const x of LLAVES) if (x.en === "cache") expect(x.de).toBe("equipo");
  });

  it("no hay bases de datos del navegador", () => {
    expect(conUso("indexedDB", "openDatabase", "navigator.storage")).toEqual([]);
  });

  it("cada llave se usa, y ninguna cae en dos renglones", () => {
    const todo = archivos
      .filter((f) => !f.endsWith("navegacion/llaves.ts"))
      .map(codigo)
      .join("\n");
    for (const { llave } of LLAVES) {
      expect(todo, llave).toContain(llave.replace("*", ""));
      expect(anotada(llave)?.llave).toBe(llave);
    }
    expect(new Set(LLAVES.map((x) => x.llave)).size).toBe(LLAVES.length);
  });

  it("lo que nadie anotó no pasa por ser del equipo", () => {
    expect(anotada("algo-nuevo")).toBeNull();
    expect(anotada("embudo")).toBeNull();
    expect(anotada("embudo:alta")).toMatchObject({ de: "persona" });
  });
});
