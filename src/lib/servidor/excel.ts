import { ZipPorPartes } from "./zip";

/**
 * Un libro de Excel (.xlsx) de una sola hoja, sin librerías: unos títulos, los encabezados y los renglones. El .xlsx es un
 * ZIP con XML dentro (ECMA-376). El texto va como texto, nunca como fórmula; los números y las fechas, con su valor, para
 * que se puedan ordenar y sumar.
 */
export interface CeldaExcel {
  texto: string;
  numero?: number;
  /** AAAA-MM-DD. */
  fecha?: string;
}
export interface HojaExcel {
  /** Nombre de la pestaña. */
  nombre: string;
  /** Renglones de arriba; el primero, en grande. */
  titulos: string[];
  encabezados: string[];
  filas: CeldaExcel[][];
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const HOJA = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TIPOS = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** Estilos de `cellXfs`, en su orden. */
const NORMAL = 0;
const TITULO = 1;
const ENCABEZADO = 2;
const FECHA = 3;

const sinControles = (t: string) =>
  // XML 1.0 no admite caracteres de control ni medio par suelto.
  [...t]
    .filter((x) => {
      const n = x.codePointAt(0)!;
      return (n >= 32 || n === 9 || n === 10) && !(n >= 0xd800 && n <= 0xdfff) && n < 0xfffe;
    })
    .join("");
const xml = (t: string) =>
  sinControles(t)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** 0 → «A», 26 → «AA». */
export function letraDe(columna: number): string {
  const i = columna % 26;
  const resto = Math.floor(columna / 26);
  return (resto ? letraDe(resto - 1) : "") + String.fromCharCode(65 + i);
}
/** El número de día de Excel. */
const serie = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`) / 86_400_000 + 25_569;

function celda(ref: string, c: CeldaExcel, estilo: number): string {
  if (c.fecha) return `<c r="${ref}" s="${FECHA}"><v>${serie(c.fecha)}</v></c>`;
  if (c.numero !== undefined) return `<c r="${ref}" s="${estilo}"><v>${c.numero}</v></c>`;
  if (!c.texto) return "";
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(c.texto)}</t></is></c>`;
}

export function libroDeExcel(h: HojaExcel, fecha: Date): Uint8Array<ArrayBuffer> {
  const arriba: [CeldaExcel[], number][] = h.titulos.map((t, i) => [
    [{ texto: t }],
    i ? NORMAL : TITULO,
  ]);
  const filas: [CeldaExcel[], number][] = [
    ...arriba,
    [[], NORMAL],
    [h.encabezados.map((texto) => ({ texto })), ENCABEZADO],
    ...h.filas.map((f): [CeldaExcel[], number] => [f, NORMAL]),
  ];
  const encabezado = h.titulos.length + 2;
  const ancho = (i: number) =>
    Math.min(
      48,
      Math.max(
        h.encabezados[i].length,
        ...h.filas.map((f) => (f[i]?.fecha ? 10 : (f[i]?.texto.length ?? 0))),
      ) + 3,
    );
  const hoja =
    `${XML}<worksheet xmlns="${HOJA}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${encabezado}" topLeftCell="A${encabezado + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${h.encabezados.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${ancho(i)}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${filas
      .map(
        ([f, estilo], n) =>
          `<row r="${n + 1}">${f.map((c, i) => celda(`${letraDe(i)}${n + 1}`, c, estilo)).join("")}</row>`,
      )
      .join("")}</sheetData>` +
    `<pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`;

  const partes: [string, string][] = [
    [
      "[Content_Types].xml",
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPOS}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPOS}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPOS}.styles+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${XML}<workbook xmlns="${HOJA}" xmlns:r="${REL}"><sheets><sheet name="${xml(h.nombre.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      "xl/styles.xml",
      `${XML}<styleSheet xmlns="${HOJA}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>` +
        `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
        `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
        `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"/><diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
        `<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
    ["xl/worksheets/sheet1.xml", hoja],
  ];
  const zip = new ZipPorPartes();
  const trozos = partes.flatMap(([nombre, texto]) =>
    zip.archivo(nombre, Buffer.from(texto, "utf8"), fecha),
  );
  return new Uint8Array(Buffer.concat([...trozos, ...zip.cerrar()]));
}
