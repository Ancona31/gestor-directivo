/**
 * Código + texto de un diagnóstico o una operación en las tarjetas de Quirófano (decisión de
 * Ángel, 18-dic): el código del catálogo (lo que se estandariza) y, junto, el complemento del
 * médico o, si no escribió, el nombre del catálogo. El código va en su propia letra, sin partirse;
 * el texto parte renglón como siempre (nada se recorta). Entre los dos va un espacio de verdad:
 * sin él, código y primera palabra serían una sola «palabra» y se partiría en una columna angosta.
 */
export function CodigoYTexto({ codigo, texto }: { codigo?: string | null; texto: string }) {
  const c = (codigo ?? "").trim();
  return (
    <>
      {c ? (
        <>
          <span className="qx-codigo" data-codigo-cie="">
            {c}
          </span>{" "}
        </>
      ) : null}
      {texto}
    </>
  );
}
