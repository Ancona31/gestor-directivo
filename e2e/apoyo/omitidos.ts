import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

type Entorno = Record<string, string | undefined>;

/** El nombre X si la expresión es exactamente `process.env.X`. */
function variable(e: ts.Expression | undefined) {
  return e && ts.isPropertyAccessExpression(e) && e.expression.getText() === "process.env"
    ? e.name.text
    : undefined;
}

/** ¿El archivo se omite entero con este entorno? Solo cuando una instrucción suelta del archivo (fuera
 *  de toda función o bloque) es `test.skip(a || b, …)` y un término ya es verdadero por una variable de
 *  entorno. Se lee el código, no el texto: lo escrito en una cadena, plantilla o comentario no cuenta.
 *  Ante la duda, el archivo corre. */
export function seOmiteEntero(codigo: string, entorno: Entorno) {
  const archivo = ts.createSourceFile("a.spec.ts", codigo, ts.ScriptTarget.Latest, true);
  const constantes = new Map<string, string>();
  for (const s of archivo.statements) {
    if (!ts.isVariableStatement(s) || !(s.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const d of s.declarationList.declarations) {
      const nombre = variable(d.initializer);
      if (nombre && ts.isIdentifier(d.name)) constantes.set(d.name.text, nombre);
    }
  }
  const cumple = (e: ts.Expression): boolean => {
    if (ts.isBinaryExpression(e)) {
      const signo = e.operatorToken.kind;
      if (signo === ts.SyntaxKind.BarBarToken) return cumple(e.left) || cumple(e.right);
      const nombre = variable(e.left);
      return (
        signo === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
        nombre !== undefined &&
        ts.isStringLiteral(e.right) &&
        entorno[nombre] !== e.right.text
      );
    }
    if (!ts.isPrefixUnaryExpression(e) || e.operator !== ts.SyntaxKind.ExclamationToken)
      return false;
    const nombre =
      variable(e.operand) ??
      (ts.isIdentifier(e.operand) ? constantes.get(e.operand.text) : undefined);
    return nombre !== undefined && !entorno[nombre];
  };
  return archivo.statements.some(
    (s) =>
      ts.isExpressionStatement(s) &&
      ts.isCallExpression(s.expression) &&
      s.expression.expression.getText() === "test.skip" &&
      s.expression.arguments.length > 0 &&
      cumple(s.expression.arguments[0]),
  );
}

/** Archivos de `carpeta` que se omiten enteros: `--shard` reparte por número de pruebas y, si los
 *  cuenta, una parte sale con menos trabajo que las demás. */
export function archivosOmitidos(carpeta: string, entorno: Entorno = process.env) {
  return readdirSync(carpeta)
    .filter((a) => a.endsWith(".spec.ts"))
    .filter((a) => seOmiteEntero(readFileSync(join(carpeta, a), "utf8"), entorno))
    .sort();
}
