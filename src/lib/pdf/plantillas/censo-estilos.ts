import { aclarar, colorSeguro } from "../membrete";
import type { ColumnaCenso } from "./censo-datos";

/*
 * Estilos del censo impreso (propuesta docs/propuestas/censo-impreso-diseno.md, decisiones 33–38
 * de la entrevista del 2 dic). Los tres comparten la rejilla del impreso de siempre: misma hoja,
 * márgenes, letra, rellenos, anchos y alto de fila. Solo cambian colores, pesos y marcas que no
 * ocupan espacio (posición absoluta).
 */

/** A · Banda institucional, B · Barra al margen, C · Tinta y forma. */
export type EstiloCenso = "banda" | "barra" | "tinta";
/** Tamaño de la letra: «Compacto» es el impreso de siempre (5.3 pt). */
export type TamanoLetraCenso = "compacto" | "normal" | "grande";

export const ESTILOS_CENSO: readonly EstiloCenso[] = ["banda", "barra", "tinta"];
export const TAMANOS_LETRA_CENSO: readonly TamanoLetraCenso[] = ["compacto", "normal", "grande"];

/**
 * Letra del cuerpo por tamaño. Todo lo demás (encabezados, rellenos, cabecera, anchos de las
 * columnas angostas) escala en la misma proporción: `escalaCenso(t) = letra / 5.3`.
 */
export const LETRA_TAMANO: Record<TamanoLetraCenso, number> = {
  compacto: 5.3,
  normal: 6.4,
  grande: 7.6,
};

export const escalaCenso = (t: TamanoLetraCenso) => LETRA_TAMANO[t] / LETRA_TAMANO.compacto;

/** Color de la cabecera mientras la unidad no cargue el suyo (el de la maqueta aprobada). */
export const COLOR_CABECERA_CENSO = "#1F4E3D";

// ── Color y escala de grises ────────────────────────────────────────────────

function luminancia(hex: string): number {
  const h = colorSeguro(hex).slice(1);
  const canal = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
}

/** El gris que tiene la misma luminosidad que el color (como lo imprime una láser de una tinta). */
export function gris(hex: string): string {
  const v = Math.round(luminancia(hex)).toString(16).padStart(2, "0").toUpperCase();
  return `#${v}${v}${v}`;
}

/** Todo lo que se pinta en un estilo. En escala de grises, cada color pasa por `gris`. */
export interface PaletaCenso {
  /** Color de la cabecera (identidad de la unidad). */
  inst: string;
  instClara: string;
  texto: string;
  /** NSS, agregado, ingreso, médico, CIE-10, comorbilidades… (negro en gris: a 5.3 pt un gris sale tramado). */
  secundario: string;
  rejilla: string;
  rejillaVertical: string;
  encabezado: {
    fondo?: string;
    texto: string;
    reglaSuperior: string;
    reglaInferior: string;
    divisor: string;
    borde: string;
  };
  /** Rótulos de la cabecera. */
  rotulo: { fondo?: string; texto: string; filete: boolean };
  grupo: { fondo?: string; texto: string };
  graves: { fondo?: string; texto: string };
  alarma: string;
  rojo: string;
  rojoBarra: string;
  verde: string;
  verdeBarra: string;
  verdeFondo: string;
  azul: string;
  azulBarra: string;
  azulFondo: string;
  ambar: string;
  ambarBarra: string;
  ambarFondo: string;
  /** Marcas ✓ ◆ ↗ junto a la cama. */
  marca: { alta: string; programado: string; ubicacion: string };
  /** A: fila de alta, celda de programado y cama fuera de su lugar con relleno tenue. */
  rellenos: boolean;
  /** B: barra de estado de 2.6 pt al borde izquierdo de la fila. */
  barra: boolean;
  /** Filete cada cinco filas: A del color de cabecera (0.9 pt), C negro (1 pt). */
  quinta: { color: string; grosor: number } | null;
  /** Texto del estado en color (B). */
  estadoEnColor: boolean;
  /** «En <servicio>» y reloj de arena en ámbar (A y B). */
  ubicacionEnAmbar: boolean;
  /** Línea del pie. */
  pie: string;
  grises: boolean;
}

const ROJO = "#C00000";

export function paletaCenso(
  estilo: EstiloCenso,
  colorCabecera: string,
  grises: boolean,
): PaletaCenso {
  const inst = colorSeguro(colorCabecera);
  const clara = aclarar(inst, 0.88);
  const raya = aclarar(inst, 0.35);
  const base = {
    inst,
    instClara: clara,
    alarma: ROJO,
    rojo: ROJO,
    rojoBarra: ROJO,
    verde: "#1E6B2D",
    verdeBarra: "#2E8B3D",
    verdeFondo: "#DDF0D6",
    azul: "#1A56A6",
    azulBarra: "#1F6FD0",
    azulFondo: "#DCE8F8",
    ambar: "#8A5200",
    ambarBarra: "#C77700",
    ambarFondo: "#FBEBCB",
    pie: inst,
    grises,
  };
  let p: PaletaCenso;
  if (estilo === "banda") {
    p = {
      ...base,
      texto: "#111111",
      secundario: "#4A4F57",
      rejilla: "#8A8E94",
      rejillaVertical: "#8A8E94",
      encabezado: {
        fondo: inst,
        texto: "#FFFFFF",
        reglaSuperior: inst,
        reglaInferior: inst,
        divisor: raya,
        borde: inst,
      },
      rotulo: { fondo: inst, texto: "#FFFFFF", filete: false },
      grupo: { fondo: clara, texto: inst },
      graves: { fondo: "#FBE4E1", texto: ROJO },
      marca: { alta: "#1E6B2D", programado: "#1A56A6", ubicacion: "#8A5200" },
      rellenos: true,
      barra: false,
      quinta: { color: inst, grosor: 0.9 },
      estadoEnColor: false,
      ubicacionEnAmbar: true,
    };
  } else if (estilo === "barra") {
    p = {
      ...base,
      texto: "#111111",
      secundario: "#4A4F57",
      rejilla: "#8A8E94",
      rejillaVertical: "#C5C8CD",
      encabezado: {
        fondo: clara,
        texto: inst,
        reglaSuperior: clara,
        reglaInferior: inst,
        divisor: "#C5C8CD",
        borde: "#C5C8CD",
      },
      rotulo: { fondo: clara, texto: inst, filete: false },
      grupo: { fondo: "#F3F5F4", texto: inst },
      graves: { fondo: "#F3F5F4", texto: ROJO },
      marca: { alta: "#1E6B2D", programado: "#1A56A6", ubicacion: "#8A5200" },
      rellenos: false,
      barra: true,
      quinta: null,
      estadoEnColor: true,
      ubicacionEnAmbar: true,
    };
  } else {
    p = {
      ...base,
      texto: "#000000",
      secundario: "#000000",
      rejilla: "#5A5A5A",
      rejillaVertical: "#5A5A5A",
      encabezado: {
        texto: inst,
        reglaSuperior: inst,
        reglaInferior: inst,
        divisor: "#5A5A5A",
        borde: "#5A5A5A",
      },
      rotulo: { texto: inst, filete: true },
      grupo: { texto: inst },
      graves: { texto: ROJO },
      marca: { alta: "#000000", programado: "#000000", ubicacion: "#000000" },
      rellenos: false,
      barra: false,
      quinta: { color: "#000000", grosor: 1 },
      estadoEnColor: false,
      ubicacionEnAmbar: false,
    };
  }
  return grises ? aGrises(p) : p;
}

/**
 * Escala de grises: rellenos, reglas y barras al gris de su misma luminosidad; el texto, negro
 * (salvo el blanco sobre fondo oscuro). Lo que distingue estados no depende del color: marcas,
 * forma de la barra, negritas y el grupo «Graves».
 */
function aGrises(p: PaletaCenso): PaletaCenso {
  const t = (c: string) => (c.toUpperCase() === "#FFFFFF" ? "#FFFFFF" : "#000000");
  const f = (c: string | undefined) => (c ? gris(c) : c);
  return {
    ...p,
    inst: gris(p.inst),
    instClara: gris(p.instClara),
    texto: "#000000",
    secundario: "#000000",
    rejilla: gris(p.rejilla),
    rejillaVertical: gris(p.rejillaVertical),
    encabezado: {
      fondo: f(p.encabezado.fondo),
      texto: p.encabezado.fondo ? t(p.encabezado.texto) : "#000000",
      reglaSuperior: gris(p.encabezado.reglaSuperior),
      reglaInferior: gris(p.encabezado.reglaInferior),
      divisor: gris(p.encabezado.divisor),
      borde: gris(p.encabezado.borde),
    },
    rotulo: {
      ...p.rotulo,
      fondo: f(p.rotulo.fondo),
      texto: p.rotulo.fondo ? t(p.rotulo.texto) : "#000000",
    },
    grupo: { fondo: f(p.grupo.fondo), texto: "#000000" },
    graves: { fondo: f(p.graves.fondo), texto: "#000000" },
    alarma: "#000000",
    rojo: "#000000",
    rojoBarra: gris(p.rojoBarra),
    verde: "#000000",
    verdeBarra: gris(p.verdeBarra),
    verdeFondo: gris(p.verdeFondo),
    azul: "#000000",
    azulBarra: gris(p.azulBarra),
    azulFondo: gris(p.azulFondo),
    ambar: "#000000",
    ambarBarra: gris(p.ambarBarra),
    ambarFondo: gris(p.ambarFondo),
    marca: { alta: "#000000", programado: "#000000", ubicacion: "#000000" },
    quinta: p.quinta ? { ...p.quinta, color: gris(p.quinta.color) } : null,
    pie: "#000000",
  };
}

// ── Encabezados que no chocan (decisión 38) ─────────────────────────────────

/**
 * Avance de Inter SemiBold (la letra de los encabezados) en milésimas de eme, de la fuente
 * incrustada (src/lib/pdf/fuentes/Inter-SemiBold.otf; `censo-estilos.test.ts` lo comprueba).
 */
// prettier-ignore
const AVANCE_SEMI: Record<string, number> = {"0":660,"1":423,"2":623,"3":636,"4":666,"5":629,"6":640,"7":576,"8":640,"9":640," ":252,"!":321,"\"":523,"#":644,"$":650,"%":1004,"&":663,"'":326,"(":373,")":373,"*":540,"+":673,",":319,"-":465,".":319,"/":379,":":319,";":329,"<":673,"=":673,">":673,"?":543,"@":999,"A":728,"B":659,"C":737,"D":722,"E":605,"F":588,"G":749,"H":746,"I":277,"J":580,"K":703,"L":565,"M":922,"N":759,"O":769,"P":645,"Q":773,"R":652,"S":650,"T":660,"U":736,"V":728,"W":1020,"X":720,"Y":713,"Z":652,"[":373,"\\":379,"]":373,"^":481,"_":469,"`":351,"a":574,"b":624,"c":583,"d":624,"e":591,"f":389,"g":625,"h":612,"i":262,"j":262,"k":569,"l":262,"m":900,"n":612,"o":609,"p":624,"q":624,"r":397,"s":549,"t":353,"u":612,"v":587,"w":839,"x":569,"y":588,"z":566,"{":455,"|":359,"}":455,"~":673,"á":574,"é":591,"í":262,"ó":609,"ú":612,"Á":728,"É":605,"Í":277,"Ó":769,"Ú":736,"ñ":612,"Ñ":759,"·":319,"°":458};

/** Ancho en puntos de un texto en Inter SemiBold a `tamano` pt (sin interletraje: un pelo de holgura). */
export function anchoTextoSemi(texto: string, tamano: number): number {
  let milesimas = 0;
  for (const ch of texto) milesimas += AVANCE_SEMI[ch] ?? 760;
  return (milesimas * tamano) / 1000;
}

/** «Calendario»: el ícono dibujado en lugar de «Ingreso» cuando el texto no cabe. */
export const ICONO_CALENDARIO = "calendario" as const;

/**
 * Títulos de cada columna, del más largo al más corto. Se usa el primero que cabe en un renglón;
 * si ninguno cabe, el último (el más corto, o el calendario de «Ingreso»). Decisión 38: Género es
 * siempre «M/F»; Sangre «Gpo/Rh» o «Rh»; fecha de ingreso, el calendario si «Ingreso» choca.
 */
export const TITULOS_CENSO: Record<ColumnaCenso, readonly string[]> = {
  numero: ["#"],
  cama: ["Cama"],
  nss: ["NSS"],
  agregado: ["Agregado", "Agreg.", "Agr."],
  nombre: ["Nombre"],
  edad: ["Edad", "Ed."],
  genero: ["M/F"],
  edadGenero: ["Edad", "Ed."],
  ingreso: ["Ingreso", ICONO_CALENDARIO],
  diasEstancia: ["Días", "D"],
  viaIngreso: ["Vía de ingreso", "Vía ingr.", "Vía"],
  diagnostico: ["Diagnóstico", "Dx"],
  medico: ["Médico", "Méd."],
  estado: ["Estado", "Edo."],
  laboratorios: ["Laboratorios", "Labs"],
  pendientes: ["Pendientes", "Pend."],
  valoraciones: ["Valoraciones", "Valor.", "VPO/A"],
  tipoSangre: ["Gpo/Rh", "Rh"],
  estudiosImagen: ["Imagen", "Img."],
  tercerNivel: ["Traslado", "Trasl."],
};

/** Ancho del calendario dibujado, en múltiplos de la letra del encabezado. */
export const CALENDARIO_EN_LETRAS = 1.15;

/** Columnas con el encabezado centrado (las demás, a la izquierda). */
export const COLUMNAS_CENTRADAS: ReadonlySet<ColumnaCenso> = new Set<ColumnaCenso>([
  "numero",
  "cama",
  "nss",
  "agregado",
  "edad",
  "genero",
  "edadGenero",
  "ingreso",
  "diasEstancia",
  "viaIngreso",
  "medico",
  "estado",
  "tipoSangre",
  "estudiosImagen",
  "tercerNivel",
]);

/**
 * Lo que el título puede ocupar: el ancho útil de la celda más el relleno, menos 0.6 pt de aire
 * junto a cada filete (centrado se reparte a los dos lados; a la izquierda, solo a la derecha). Más
 * que esto y el texto toca el filete o se monta en la columna vecina.
 */
export function anchoParaTitulo(
  columna: ColumnaCenso,
  util: number,
  rellenoHorizontal: number,
): number {
  const aire = Math.max(0, rellenoHorizontal - 0.6);
  return util + (COLUMNAS_CENTRADAS.has(columna) ? 2 * aire : aire);
}

/**
 * El título que cabe en `disponible` puntos con letra de `tamano` pt. Si ni el más corto cabe
 * (muchísimas columnas con letra grande), el más corto con la letra reducida justo a lo que cabe:
 * nunca se encima en la columna vecina.
 */
export function tituloQueCabe(
  columna: ColumnaCenso,
  disponible: number,
  tamano: number,
): { titulo: string; tamano: number } {
  const opciones = TITULOS_CENSO[columna];
  const ancho = (t: string, pt: number) =>
    t === ICONO_CALENDARIO ? pt * CALENDARIO_EN_LETRAS : anchoTextoSemi(t, pt);
  for (const t of opciones) if (ancho(t, tamano) <= disponible) return { titulo: t, tamano };
  const ultimo = opciones[opciones.length - 1];
  const reducido = Math.floor((disponible / ancho(ultimo, 1)) * 100) / 100;
  return { titulo: ultimo, tamano: Math.max(0.5, Math.min(tamano, reducido)) };
}

/**
 * Ancho útil (sin relleno ni filetes) de cada columna en puntos, como lo reparte el motor: cada
 * celda tiene base 0 y crece en proporción a su peso con el espacio que dejan rellenos y filetes.
 */
export function anchosUtiles(
  claves: readonly ColumnaCenso[],
  pesos: Record<ColumnaCenso, number>,
  anchoTabla: number,
  rellenoHorizontal: number,
  filete: number,
): Record<string, number> {
  const fijo = claves.length * (2 * rellenoHorizontal + filete) + filete;
  const total = claves.reduce((t, c) => t + pesos[c], 0);
  const libre = anchoTabla - fijo;
  return Object.fromEntries(claves.map((c) => [c, (libre * pesos[c]) / total]));
}

/**
 * Lo que necesita el dato de cada columna, en múltiplos de la letra del cuerpo (sin relleno): con
 * «Normal» y «Grande» ninguna columna baja de esto (`pesosDelImpreso`). Medido con Inter: once
 * dígitos tabulares del NSS ≈ 7 letras; «1M1990OR» ≈ 5; «evolución», «Programado» ≈ 6;
 * «⚠ Anticoagulado:» en negrita ≈ 9; «Plaq 138,000▼» ≈ 7.
 */
export const MINIMO_EN_LETRAS: Record<ColumnaCenso, number> = {
  numero: 1.6,
  cama: 4.2,
  nss: 7.3,
  agregado: 5.3,
  nombre: 9.2,
  edad: 1.6,
  genero: 2.3,
  edadGenero: 2.9,
  ingreso: 3.1,
  diasEstancia: 1.9,
  viaIngreso: 6.8,
  diagnostico: 6,
  medico: 5.2,
  estado: 6.3,
  laboratorios: 7.6,
  pendientes: 6,
  valoraciones: 6.9,
  tipoSangre: 2.2,
  estudiosImagen: 3.6,
  tercerNivel: 6,
};
