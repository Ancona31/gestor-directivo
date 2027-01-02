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
const FILA = join(SRC, "lib/navegacion/fila.ts");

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
    const c = s.importClause;
    // Lo que se lee aparte también rechaza si no hay respuesta.
    if (destino === FILA && c?.namedBindings && ts.isNamedImports(c.namedBindings))
      for (const e of c.namedBindings.elements)
        if (e.name.text === "leerAparte") nombres.add("leerAparte");
    if (!destino || directivaDe(destino) !== "use server") continue;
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

/** `enOrden(accion, …)` (_piso/cierres-en-orden.ts) devuelve la misma acción, que espera su turno: se revisa igual. */
function laDeEnOrden(n: ts.Node): ts.Expression | null {
  return ts.isCallExpression(n) && n.expression.getText() === "enOrden" ? n.arguments[0] : null;
}

/** Las de `fila.ts` que llaman a la acción que reciben: se revisa como si se llamara directo. */
const ENVUELVEN: ReadonlySet<string> = new Set(["soloLeer", "sinCambiarLoVisto"]);

function nombreLlamado(e: ts.Expression): string | null {
  if (!ts.isCallExpression(e)) return null;
  const c = laDeEnOrden(e.expression) ?? e.expression;
  if (!ts.isIdentifier(c)) return null;
  // `soloLeer(accion, …)` y `sinCambiarLoVisto(accion, …)` son llamar a la acción.
  const [accion] = e.arguments;
  return ENVUELVEN.has(c.text) && accion && ts.isIdentifier(accion) ? accion.text : c.text;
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
      'import { marcarVistosAccion } from "./acciones-asignados";',
      "async function f() {",
      "  const a = await marcarVistosAccion().catch(() => null);",
      "  const b = await marcarVistosAccion()",
      "    .then((x) => x)",
      "    .catch(() => undefined);",
      "  marcarVistosAccion().then(() => 1, () => 2);",
      "  const c = await marcarVistosAccion().catch((e) => e);",
      "  const d = await marcarVistosAccion().catch((_e) => null);",
      "  await enOrden(marcarVistosAccion)().catch(() => null);",
      "  return [a, b, c, d];",
      "}",
    ].join("\n");
    expect(erroresMudos(ruta, texto)).toEqual([
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:4 marcarVistosAccion(…).catch(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:7 marcarVistosAccion(…).catch(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:8 marcarVistosAccion(…).then(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:10 marcarVistosAccion(…).catch(() => …)",
      "src/app/(personal)/_piso/ejemplo-sembrado.tsx:11 marcarVistosAccion(…).catch(() => …)",
    ]);
  });
});

// ── Ninguna llamada sin captura ───────────────────────────────────────────────

/**
 * Guarda de «guardado sin dudas»: si se pierde la respuesta de una acción, su promesa se rechaza. Sin
 * captura, eso tumba la pantalla (o se pierde en silencio) sin que se sepa si se guardó. Toda llamada
 * desde el cliente tiene que estar capturada:
 *   - dentro de `guardarAccion`, `enviarAccion` y los demás de CAPTURAN (la acción se pasa o se llama
 *     ahí dentro), o de una función del mismo archivo que captura lo que recibe;
 *   - con `.catch(…)` o `.then(…, …)`; o
 *   - en un `try` con `catch`.
 * Pasar la acción por valor cuenta como llamarla: a una variable, se sigue la variable; a un
 * componente, tiene que ser uno de RECEPTORES, que captura por su cuenta.
 */
const CAPTURAN = new Set([
  "guardarAccion",
  "enviarAccion",
  "desenlaceDe",
  "llamarAccion",
  "formularioEnPie",
  // src/app/(personal)/_piso/mandar-pendiente.ts: se la pasa a guardarAccion o a desenlaceDe.
  "envioDe",
  // src/app/(personal)/_piso/contexto.tsx: el «Deshacer» de los avisos; se la pasa a guardarAccion.
  "conDeshacer",
  // src/app/(personal)/jefatura/_componentes/useGuardadosDePersona.tsx: el `guardar` de useCambios que recibe.
  "guardarCambio",
  // src/componentes/calendario/servicio/captura/useCambiosAgenda.tsx: se la pasa a guardarAccion.
  "guardarEnAgenda",
  // src/lib/acceso/passkey-cliente.ts
  "usarPasskey",
  "registrarPasskey",
  "autenticarCon",
  // En vivo: sin canal, sondea.
  "transporteSupabase",
  "transporteQuirofano",
  "transporteDeCambios",
]);
/** «Componente.propiedad» que captura la acción que recibe. */
const RECEPTORES = new Set([
  "BuscarNombre.buscar",
  "BuscadorCie.buscar",
  // Lo pasa a BuscadorCie.
  "BuscadorProcedimiento.buscar",
]);

/**
 * Lo que sigue sin captura, por archivo: Quirófano (con la colegiada) y Material, que los llevan otros.
 * SOLO PUEDE BAJAR: al arreglar un archivo, baja su número o quítalo; nunca se agrega ni se
 * sube para que pase la prueba.
 */
const PENDIENTES_DE_CAPTURA: Record<string, number> = {
  "src/app/(personal)/colegiada/AgregarPersonas.tsx": 1,
  "src/app/(personal)/configuracion/material/proveedores/AltaContrato.tsx": 2,
  "src/app/(personal)/configuracion/material/proveedores/SubirExcel.tsx": 6,
  "src/app/(personal)/quirofano/_externa/MisSolicitudes.tsx": 1,
  "src/app/(personal)/quirofano/_solicitudes/Concentrado.tsx": 2,
  "src/app/(personal)/quirofano/cierre/_cierre/FormularioCierre.tsx": 1,
  "src/app/(personal)/quirofano/configuracion/_configuracion/CicloColegiada.tsx": 2,
  "src/app/(personal)/quirofano/configuracion/_configuracion/EnlaceYActas.tsx": 1,
  "src/componentes/quirofano/BuscadorProcedimiento.tsx": 1,
  "src/componentes/quirofano/EncabezadoCiclo.tsx": 5,
  "src/componentes/quirofano/mesa/FichaCirugia.tsx": 5,
  "src/componentes/quirofano/mesa/HojaCola.tsx": 1,
  "src/componentes/quirofano/mesa/HojaPedirLugar.tsx": 1,
  "src/componentes/quirofano/mesa/PanelBandeja.tsx": 3,
  "src/componentes/quirofano/mi-servicio/prestamos/FichaPrestado.tsx": 1,
  "src/componentes/quirofano/mi-servicio/prestamos/HojaPrestar.tsx": 1,
  "src/componentes/quirofano/pendientes/EmbudoPendiente.tsx": 1,
};

/** Archivos que corren en el navegador: los "use client" y lo que importan. */
function archivosDeCliente(): string[] {
  const todos = archivos(SRC);
  const vistos = new Set<string>();
  const cola = todos.filter((r) => directivaDe(r) === "use client");
  while (cola.length) {
    const r = cola.pop()!;
    if (vistos.has(r) || directivaDe(r) === "use server") continue;
    vistos.add(r);
    const fuente = ts.createSourceFile(r, readFileSync(r, "utf8"), ts.ScriptTarget.Latest, false);
    for (const s of fuente.statements) {
      const deTipos = ts.isImportDeclaration(s)
        ? s.importClause?.isTypeOnly
        : ts.isExportDeclaration(s) && s.isTypeOnly;
      if (deTipos || !(ts.isImportDeclaration(s) || ts.isExportDeclaration(s))) continue;
      if (!s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier)) continue;
      const destino = resolverModulo(r, s.moduleSpecifier.text);
      if (destino) cola.push(destino);
    }
  }
  return [...vistos].sort();
}

/** ¿La expresión está dentro de un `try` con `catch`, o encadenada a `.catch(…)` / `.then(_, h)`? */
function capturadaEnElSitio(n: ts.Node): boolean {
  let e = n;
  for (let p = e.parent; p; e = p, p = p.parent) {
    if (ts.isTryStatement(p) && p.catchClause && p.tryBlock === e) return true;
    if (
      ts.isPropertyAccessExpression(p) &&
      p.expression === e &&
      ts.isCallExpression(p.parent) &&
      p.parent.expression === p &&
      (p.name.text === "catch" || (p.name.text === "then" && p.parent.arguments.length > 1))
    )
      return true;
    if (ts.isFunctionLike(p)) return false;
  }
  return false;
}

/** Sube hasta la llamada que recibe `n` (por valor o dentro de una función) y que captura. */
function dentroDeQuienCaptura(n: ts.Node, capturan: ReadonlySet<string>): boolean {
  let e = n;
  for (let p = e.parent; p; e = p, p = p.parent)
    if (ts.isCallExpression(p) && p.expression !== e && ts.isIdentifier(p.expression)) {
      if (capturan.has(p.expression.text)) return true;
    }
  return false;
}

function cadaNodo(raiz: ts.Node, ver: (n: ts.Node) => void) {
  ver(raiz);
  ts.forEachChild(raiz, (h) => cadaNodo(h, ver));
}

/** Funciones del archivo que capturan lo que reciben, y `guardar` de `useCambios()`. */
function quienesCapturan(fuente: ts.SourceFile): Set<string> {
  const capturan = new Set(CAPTURAN);
  cadaNodo(fuente, (n) => {
    if (ts.isVariableDeclaration(n) && n.initializer && ts.isObjectBindingPattern(n.name)) {
      const i = n.initializer;
      if (ts.isCallExpression(i) && i.expression.getText() === "useCambios")
        for (const e of n.name.elements)
          if ((e.propertyName ?? e.name).getText() === "guardar") capturan.add(e.name.getText());
    }
    let nombre: string | undefined;
    let f: ts.FunctionLikeDeclaration | undefined;
    if (ts.isFunctionDeclaration(n)) [nombre, f] = [n.name?.text, n];
    else if (ts.isVariableDeclaration(n) && n.initializer && ts.isArrowFunction(n.initializer))
      [nombre, f] = [n.name.getText(), n.initializer];
    if (!nombre || !f?.body) return;
    const recibidos = new Set(f.parameters.map((p) => p.name.getText()));
    const usos: boolean[] = [];
    cadaNodo(f.body, (m) => {
      if (
        ts.isCallExpression(m) &&
        ts.isIdentifier(m.expression) &&
        recibidos.has(m.expression.text)
      )
        if (/^(accion|hacer|f)$/.test(m.expression.text)) usos.push(capturadaEnElSitio(m));
    });
    if (usos.length && usos.every(Boolean)) capturan.add(nombre);
  });
  return capturan;
}

/** Llamadas a acciones de servidor (o acciones pasadas por valor) que nadie captura. */
export function llamadasSinCaptura(ruta: string, texto: string): string[] {
  const fuente = ts.createSourceFile(ruta, texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const acciones = accionesImportadas(ruta, fuente);
  if (acciones.size === 0) return [];
  const capturan = quienesCapturan(fuente);
  const usos = (nombres: ReadonlySet<string>) => {
    const u: ts.Identifier[] = [];
    cadaNodo(fuente, (n) => {
      if (!ts.isIdentifier(n) || !nombres.has(n.text)) return;
      const p = n.parent;
      if (ts.isImportSpecifier(p) || ts.isImportClause(p) || ts.isTypeQueryNode(p)) return;
      // El nombre de una propiedad o de una declaración no es un uso.
      if (ts.isPropertyAccessExpression(p) && p.name === n) return;
      if (ts.isPropertyAssignment(p) && p.name === n) return;
      if ((ts.isVariableDeclaration(p) || ts.isBindingElement(p)) && p.initializer !== n) return;
      if (ts.isParameter(p) || ts.isPropertySignature(p) || ts.isJsxAttribute(p)) return;
      u.push(n);
    });
    return u;
  };
  /** Variable a la que se le da la acción: `const a = si ? unaAccion : otraAccion`. */
  const variable = (n: ts.Node): string | null => {
    let e = n;
    for (let p = e.parent; p; e = p, p = p.parent) {
      if ((ts.isVariableDeclaration(p) || ts.isBindingElement(p)) && p.initializer === e)
        return ts.isIdentifier(p.name) ? p.name.text : null;
      if (ts.isCallExpression(p) && p.expression.getText() === "conTope") continue;
      if (!ts.isConditionalExpression(p) && !ts.isParenthesizedExpression(p)) return null;
    }
    return null;
  };
  /** La llamada que hace la acción: `accion(…)`, `(si ? una : otra)(…)` o `enOrden(accion)(…)`. */
  const llamada = (n: ts.Node): ts.CallExpression | null => {
    let e = n;
    for (let p = e.parent; p; e = p, p = p.parent) {
      if (laDeEnOrden(p) === e) continue;
      if (ts.isCallExpression(p))
        return p.expression === e || (ENVUELVEN.has(p.expression.getText()) && p.arguments[0] === e)
          ? p
          : null;
      if (!ts.isConditionalExpression(p) && !ts.isParenthesizedExpression(p)) return null;
    }
    return null;
  };
  const hallazgos: string[] = [];
  const revisar = (nombres: ReadonlySet<string>, porVariable: boolean) => {
    const variables = new Set<string>();
    for (const n of usos(nombres)) {
      if (dentroDeQuienCaptura(n, capturan)) continue;
      const c = llamada(n);
      if (c && capturadaEnElSitio(c)) continue;
      const v = c ? null : variable(n);
      if (v && !porVariable) {
        variables.add(v);
        continue;
      }
      const jsx = ts.isJsxExpression(n.parent) ? n.parent.parent : null;
      if (jsx && ts.isJsxAttribute(jsx)) {
        const receptor = jsx.parent.parent.tagName.getText();
        if (RECEPTORES.has(`${receptor}.${jsx.name.getText()}`)) continue;
      }
      const { line } = fuente.getLineAndCharacterOfPosition(n.getStart());
      hallazgos.push(`${relative(RAIZ, ruta)}:${line + 1} ${n.text}`);
    }
    if (variables.size) revisar(variables, true);
  };
  revisar(acciones, false);
  return hallazgos;
}

describe("acciones de servidor capturadas", () => {
  it("ninguna llamada nueva desde el cliente se queda sin captura", () => {
    const porArchivo = new Map<string, string[]>();
    for (const r of archivosDeCliente()) {
      const h = llamadasSinCaptura(r, readFileSync(r, "utf8"));
      if (h.length) porArchivo.set(relative(RAIZ, r), h);
    }
    const deMas = [...porArchivo].flatMap(([a, h]) =>
      h.length > (PENDIENTES_DE_CAPTURA[a] ?? 0) ? h : [],
    );
    expect(deMas, "Usa guardarAccion o enviarAccion de @/lib/navegacion/acciones").toEqual([]);
    const paraBajar = Object.entries(PENDIENTES_DE_CAPTURA)
      .map(([a, n]) => [a, n, porArchivo.get(a)?.length ?? 0] as const)
      .filter(([, n, hoy]) => hoy < n)
      .map(([a, n, hoy]) => `${a}: ${n} → ${hoy}`);
    expect(paraBajar, "Baja su número en PENDIENTES_DE_CAPTURA").toEqual([]);
  }, 60_000);

  it("la guarda detecta lo que falta y deja pasar lo capturado (caso sembrado)", () => {
    const ruta = join(SRC, "app/(personal)/_piso/ejemplo-sembrado.tsx");
    const texto = [
      '"use client";',
      'import { marcarVistosAccion } from "./acciones-asignados";',
      "async function mal(si: boolean, otra: () => void) {",
      "  await marcarVistosAccion();",
      "  void marcarVistosAccion().then((x) => x);",
      "  iniciar(async () => { await marcarVistosAccion(); });",
      "  try { await marcarVistosAccion(); } finally { otra(); }",
      "  const a = si ? marcarVistosAccion : otra;",
      "  await a();",
      "  return <Lista alTocar={marcarVistosAccion} />;",
      "}",
      "async function enSuTurno() {",
      "  await enOrden(marcarVistosAccion)();",
      "  await enOrden(marcarVistosAccion, { de: 1 })().catch(noSabemos);",
      "}",
      "async function bien(si: boolean) {",
      "  await marcarVistosAccion().catch(noSabemos);",
      "  void marcarVistosAccion().then((x) => x).catch(noSabemos);",
      "  try { await marcarVistosAccion(); } catch { return; }",
      "  guardarAccion(iniciar, { accion: marcarVistosAccion, args: () => [] }, () => null);",
      "  guardarAccion(iniciar, { accion: () => (si ? marcarVistosAccion() : nada()) }, () => null);",
      "  const hacer = (f: () => Promise<unknown>) => iniciar(async () => { await f().catch(noSabemos); });",
      "  hacer(() => marcarVistosAccion());",
      "  const { guardar } = useCambios();",
      "  guardar(() => marcarVistosAccion(), () => null);",
      "  return <BuscarNombre buscar={marcarVistosAccion} />;",
      "}",
    ].join("\n");
    expect(llamadasSinCaptura(ruta, texto).map((h) => h.split(":")[1])).toEqual([
      "4 marcarVistosAccion",
      "5 marcarVistosAccion",
      "6 marcarVistosAccion",
      "7 marcarVistosAccion",
      "10 marcarVistosAccion",
      "13 marcarVistosAccion",
      "9 a",
    ]);
  });
});
