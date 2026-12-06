import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import { paredEnZona } from "@/lib/dominio/fechas";
import type {
  CamaReporte,
  CifraReporte,
  RenglonReporte,
  ReporteDelPiso,
  SeccionReporte,
  TramoBarra,
} from "@/lib/dominio/reporte-del-piso";
import { MARCA } from "@/lib/marca";
import { anchoTexto } from "../ajustar-texto";
import { FUENTE, PESO, prepararTipografia, TABULAR } from "../tipografia";
import { COLOR_CABECERA_CENSO } from "./censo-estilos";

prepararTipografia();

/**
 * «Reporte del piso» en papel: carta vertical, UNA hoja, opción C «Tablero» de la maqueta aprobada
 * (docs/especificacion/origen/maquetas/reporte-del-piso.html, id C). Membrete con los dos logos de
 * la unidad (0390, los del censo impreso), banda verde con la fecha y la hora de corte, cuatro
 * cifras en recuadros con rótulo verde, la barra de ocupación en tonos de verde con la marca de la
 * capacidad y cuatro recuadros con renglones cebra «concepto · cifra · camas». El rojo solo marca
 * lo que pide atención. Sin nombres: puras camas.
 *
 * Siempre cabe en una hoja: el alto se calcula antes de dibujar, con el avance de Inter SemiBold
 * (igual o más ancho que lo que se imprime). Si las camas no caben en un renglón se parten con
 * sangría; si aun así no cabe la hoja, se compacta la letra; y con muchísimas camas, cada lista se
 * abrevia «… y N más».
 */
export interface DatosReporteImpreso {
  reporte: ReporteDelPiso;
  /** Hasta tres renglones de la institución (identidad de la unidad). */
  instituciones: string[];
  unidad: string;
  servicio: string;
  logoIzquierdo: string | null;
  logoDerecho: string | null;
  generadoEn: Date;
  /** «DATOS DE PRUEBA» mientras la plataforma solo tenga datos ficticios. */
  leyenda: string | null;
}

// ── Papel y colores (fijos: es papel) ──────────────────────────────────────────
export const HOJA = { ancho: 612, alto: 792 } as const;
const MARGEN = { arriba: 27, lados: 32, abajo: 22 } as const;
const ANCHO = HOJA.ancho - 2 * MARGEN.lados;
/** Alto reservado al pie (generado y firma), abajo de todo. */
const ALTO_PIE = 40;
/** Lo que puede ocupar el contenido sobre el pie. */
export const ALTO_UTIL = HOJA.alto - MARGEN.arriba - MARGEN.abajo - ALTO_PIE - 6;

export const COLOR = {
  inst: COLOR_CABECERA_CENSO,
  inst3: "#7FA996",
  verdeClaro: "#DCE8E1",
  verdeTenue: "#EEF3F0",
  cebra: "#F6F8F7",
  sobreVerde: "#DBE8E1",
  oscuro: "#0F2A20",
  tinta: "#111111",
  sec: "#4A4F57",
  regla: "#B9C2BD",
  rojo: "#C00000",
} as const;

const LH = 1.2;
const HUECO_CIFRAS = 6;
/** Holgura de la medición contra lo que de veras ocupa el PDF (redondeos del motor). */
const HOLGURA = 8;

/** Medidas a una escala (1 = la maqueta; se compacta hasta 0.7). */
function medidas(s: number) {
  const pad = { v: 3.8 * s, h: 6.1 };
  const colConcepto = 177;
  const colCifra = 28;
  const hueco = 8.6;
  return {
    s,
    logo: 44,
    inst: 6.4 * s,
    u: 7.4 * s,
    serv: 10.4 * s,
    banda: { titulo: 13 * s, texto: 7.4 * s, padV: 6 * s, top: 8 * s },
    cifra: { e: 6.2 * s, n: 21 * s, n2: 11 * s, d: 6.5 * s, top: 9 * s, padE: 2.6 * s },
    barra: { top: 8 * s, alto: 13 * s, letra: 6.2 * s, pie: 6.1 * s },
    caja: { top: 7 * s, rot: 6.8 * s, padRot: 2.6 * s },
    fila: {
      pad,
      concepto: 8 * s,
      cifra: 9.8 * s,
      camas: 7.3 * s,
      detalle: 6.6 * s,
      colConcepto,
      colCifra,
      hueco,
      colCamas: ANCHO - 1.5 - 2 * pad.h - colConcepto - colCifra - 2 * hueco,
    },
  };
}
type Medidas = ReturnType<typeof medidas>;

// ── Camas: renglones partidos por cama (nunca a media cama) ───────────────────
const SEP = " · ";

function textoCama(c: CamaReporte): string {
  return c.detalle ? `${c.cama} (${c.detalle})` : c.cama;
}

/**
 * Ancho de un texto con cifras tabulares (las camas van en «tnum»: cada dígito mide como el más
 * ancho), medido en SemiBold y con un pelo de holgura: si cabe medido así, cabe impreso.
 */
export function anchoTabular(texto: string, tamano: number): number {
  return anchoTexto(texto.replace(/\d/g, "0"), tamano) * 1.03;
}

/** Las camas de un renglón en renglones que caben en `ancho` (cada cama entera). */
export function renglonesDeCamas(cs: readonly CamaReporte[], ancho: number, tamano: number) {
  const out: CamaReporte[][] = [];
  let actual: CamaReporte[] = [];
  let largo = 0;
  for (const c of cs) {
    const w = anchoTabular(textoCama(c), tamano);
    const conSep = actual.length ? anchoTabular(SEP, tamano) + w : w;
    if (actual.length && largo + conSep > ancho) {
      out.push(actual);
      actual = [c];
      largo = w;
    } else {
      actual.push(c);
      largo += conSep;
    }
  }
  if (actual.length) out.push(actual);
  return out;
}

/** Abrevia una lista a `max` camas: «… y N más» como último elemento. */
export function abreviar(cs: readonly CamaReporte[], max: number): CamaReporte[] {
  if (cs.length <= max) return [...cs];
  return [...cs.slice(0, max), { cama: `… y ${cs.length - max} más` }];
}

/** Partes del concepto en renglones (palabras), al ancho de su columna. */
function renglonesTexto(t: string, ancho: number, tamano: number): string[] {
  const palabras = t.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (!actual || anchoTabular(prueba, tamano) <= ancho) actual = prueba;
    else {
      out.push(actual);
      actual = p;
    }
  }
  if (actual) out.push(actual);
  return out.length ? out : [""];
}

interface RenglonListo {
  r: RenglonReporte;
  concepto: string[];
  camas: CamaReporte[][];
  texto: string[];
}

function prepararRenglon(r: RenglonReporte, m: Medidas, maxCamas: number): RenglonListo {
  const f = m.fila;
  return {
    r,
    concepto: renglonesTexto(r.concepto, f.colConcepto, f.concepto),
    camas: r.camas.length ? renglonesDeCamas(abreviar(r.camas, maxCamas), f.colCamas, f.camas) : [],
    texto: r.texto ? renglonesTexto(r.texto, f.colCamas, f.camas) : [],
  };
}

function altoRenglon(x: RenglonListo, m: Medidas): number {
  const f = m.fila;
  const lineasDerecha = x.camas.length + x.texto.length;
  const alto = Math.max(
    x.concepto.length * f.concepto * LH,
    f.cifra * LH,
    lineasDerecha * f.camas * LH + (f.cifra - f.camas) * 0.75,
  );
  return alto + 2 * f.pad.v + 0.5;
}

/** Alto del contenido (sin el pie) a una escala y con un tope de camas por lista. */
export function altoDelReporte(
  d: DatosReporteImpreso,
  m: Medidas,
  maxCamas: number,
): { alto: number; secciones: { s: SeccionReporte; renglones: RenglonListo[] }[] } {
  const instituciones = d.instituciones.slice(0, 3);
  const centro =
    instituciones.length * m.inst * LH +
    m.u * LH +
    2 * m.s +
    m.serv * LH +
    (instituciones.length ? 1 : 0);
  let alto = Math.max(m.logo, centro);
  alto += m.banda.top + 2 * m.banda.padV + m.banda.titulo * LH;
  // Cifras: rótulo, número y el detalle con los renglones que de veras ocupa (las camas de los
  // graves pueden ser varios).
  const anchoDetalle = (ANCHO - 3 * HUECO_CIFRAS) / 4 - 1.5 - 8;
  const lineasDetalle = Math.max(
    1,
    ...d.reporte.cifras.map((c) =>
      c.detalle ? renglonesTexto(c.detalle, anchoDetalle, m.cifra.d).length : 1,
    ),
  );
  alto +=
    m.cifra.top +
    m.cifra.e * LH +
    2 * m.cifra.padE +
    4 * m.s +
    m.cifra.n * 1.1 +
    lineasDetalle * m.cifra.d * LH +
    5 * m.s +
    1.5;
  if (d.reporte.barra) {
    alto += m.barra.top + m.barra.alto + 1.5 + 2 + m.barra.pie * LH;
    if (faltanRotulos(d.reporte.barra, m).length) alto += 1 + Math.max(6, m.barra.pie * LH);
  }
  const secciones = d.reporte.secciones.map((s) => ({
    s,
    renglones: s.renglones.map((r) => prepararRenglon(r, m, maxCamas)),
  }));
  for (const x of secciones) {
    alto += m.caja.top + m.caja.rot * LH + 2 * m.caja.padRot + 1.5;
    if (x.s.columnas?.length) alto += 2 * m.fila.pad.v + m.fila.cifra * LH + 0.5;
    for (const r of x.renglones) alto += altoRenglon(r, m);
  }
  return { alto, secciones };
}

const ESCALAS = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
const TOPES = [Infinity, 80, 60, 45, 34, 26, 20, 15, 11, 8, 5];

/** La escala más grande (y el tope de camas más alto) con que todo cabe en la hoja. */
export function acomodo(d: DatosReporteImpreso) {
  for (const tope of TOPES) {
    for (const s of tope === Infinity ? ESCALAS : [ESCALAS[ESCALAS.length - 1]]) {
      const m = medidas(s);
      const a = altoDelReporte(d, m, tope);
      if (a.alto + HOLGURA <= ALTO_UTIL) return { m, tope, ...a };
    }
  }
  const m = medidas(ESCALAS[ESCALAS.length - 1]);
  return { m, tope: 3, ...altoDelReporte(d, m, 3) };
}

// ── Fechas en la zona de la unidad ─────────────────────────────────────────────
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** «Sábado 5 de diciembre de 2026» y «07:40», en la zona de la unidad. */
export function fechaYHora(instante: Date, zona: string | null) {
  const p = paredEnZona(instante, zona);
  const [a, mes, dia] = [Number(p.slice(0, 4)), Number(p.slice(5, 7)), Number(p.slice(8, 10))];
  const semana = new Date(Date.UTC(a, mes - 1, dia)).getUTCDay();
  return {
    larga: `${DIAS[semana]} ${dia} de ${MESES[mes - 1]} de ${a}`,
    corta: `${dia} ${MESES[mes - 1].slice(0, 3)} ${a}`,
    hora: p.slice(11, 16),
  };
}

// ── Piezas ─────────────────────────────────────────────────────────────────────
const t = (x: Style): Style => ({ fontFamily: FUENTE, lineHeight: LH, ...x });

function Logo({ src, m }: { src: string | null; m: Medidas }) {
  if (!src) return <View style={{ width: m.logo * 1.6, height: m.logo }} />;
  return (
    <View style={{ width: m.logo * 1.6, height: m.logo, justifyContent: "center" }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt */}
      <Image src={src} style={{ height: m.logo, maxWidth: m.logo * 1.6, objectFit: "contain" }} />
    </View>
  );
}

function Membrete({ d, m, fecha }: { d: DatosReporteImpreso; m: Medidas; fecha: string }) {
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Logo src={d.logoIzquierdo} m={m} />
        <View style={{ flexGrow: 1, flexBasis: 0, alignItems: "center", paddingHorizontal: 8 }}>
          {d.instituciones.slice(0, 3).map((x, i) => (
            <Text key={i} style={t({ fontSize: m.inst, color: COLOR.sec, textAlign: "center" })}>
              {x}
            </Text>
          ))}
          <Text
            style={t({
              fontSize: m.u,
              fontWeight: PESO.semi,
              color: COLOR.sec,
              letterSpacing: 1,
              textTransform: "uppercase",
              textAlign: "center",
              marginTop: d.instituciones.length ? 1 : 0,
            })}
          >
            {d.unidad}
          </Text>
          <Text
            style={t({
              fontSize: m.serv,
              fontWeight: PESO.semi,
              color: COLOR.inst,
              letterSpacing: 0.2,
              textTransform: "uppercase",
              textAlign: "center",
              marginTop: 2 * m.s,
            })}
          >
            {d.servicio}
          </Text>
        </View>
        <Logo src={d.logoDerecho} m={m} />
      </View>
      <View
        style={{
          marginTop: m.banda.top,
          backgroundColor: COLOR.inst,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
          paddingVertical: m.banda.padV,
          paddingHorizontal: 9.8,
        }}
      >
        <Text
          style={t({
            fontSize: m.banda.titulo,
            fontWeight: PESO.semi,
            color: "#FFFFFF",
            letterSpacing: 1.6,
            textTransform: "uppercase",
          })}
        >
          Reporte del piso
        </Text>
        <Text style={t({ fontSize: m.banda.texto, color: "#FFFFFF" })}>
          <Text style={{ fontWeight: PESO.semi }}>{fecha}</Text>
        </Text>
      </View>
    </View>
  );
}

function Cifra({ c, m }: { c: CifraReporte; m: Medidas }) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 0,
        borderWidth: 0.75,
        borderColor: COLOR.inst,
        alignItems: "center",
        paddingBottom: 5 * m.s,
      }}
    >
      <Text
        style={t({
          alignSelf: "stretch",
          backgroundColor: COLOR.inst,
          color: "#FFFFFF",
          fontSize: m.cifra.e,
          fontWeight: PESO.semi,
          letterSpacing: 0.55,
          textTransform: "uppercase",
          textAlign: "center",
          paddingVertical: m.cifra.padE,
        })}
      >
        {c.rotulo}
      </Text>
      <Text
        style={t({
          marginTop: 4 * m.s,
          fontSize: m.cifra.n,
          lineHeight: 1.1,
          fontWeight: PESO.semi,
          color: c.alerta ? COLOR.rojo : COLOR.tinta,
          ...TABULAR,
        })}
      >
        {c.valor}
        {c.unidad ? <Text style={{ fontSize: m.cifra.n2 }}>{c.unidad}</Text> : null}
      </Text>
      <Text
        style={t({
          fontSize: m.cifra.d,
          color: COLOR.sec,
          textAlign: "center",
          paddingHorizontal: 4,
        })}
      >
        {c.detalle}
      </Text>
    </View>
  );
}

const FONDO_TRAMO: Record<TramoBarra["clave"], { fondo: string; texto: string }> = {
  propias: { fondo: COLOR.inst, texto: "#FFFFFF" },
  otros: { fondo: COLOR.inst3, texto: COLOR.oscuro },
  urgencias: { fondo: COLOR.verdeClaro, texto: COLOR.oscuro },
  "otro-lugar": { fondo: COLOR.verdeTenue, texto: COLOR.oscuro },
  libres: { fondo: "#FFFFFF", texto: COLOR.sec },
};

/** El rótulo de un tramo que cabe: «30 en camas propias», «30» o nada. */
export function rotuloTramo(x: TramoBarra, ancho: number, tamano: number): string {
  const largo = `${x.n} ${x.texto}`;
  if (anchoTexto(largo, tamano) + 6 <= ancho) return largo;
  if (anchoTexto(String(x.n), tamano) + 3 <= ancho) return String(x.n);
  return "";
}

/** Los tramos cuyo rótulo no cabe entero en la barra (entonces va la leyenda abajo). */
function faltanRotulos(b: NonNullable<ReporteDelPiso["barra"]>, m: Medidas) {
  const interior = ANCHO - 1.5;
  return b.tramos.filter(
    (x) => rotuloTramo(x, (x.n / b.total) * interior, m.barra.letra) !== `${x.n} ${x.texto}`,
  );
}

function Barra({ b, m }: { b: NonNullable<ReporteDelPiso["barra"]>; m: Medidas }) {
  const interior = ANCHO - 1.5;
  const faltan = faltanRotulos(b, m);
  const marca = (b.capacidad / b.total) * interior;
  return (
    <View style={{ marginTop: m.barra.top }}>
      <View
        style={{
          flexDirection: "row",
          height: m.barra.alto,
          borderWidth: 0.75,
          borderColor: COLOR.inst,
        }}
      >
        {b.tramos.map((x) => {
          const w = (x.n / b.total) * interior;
          return (
            <View
              key={x.clave}
              style={{
                width: w,
                backgroundColor: FONDO_TRAMO[x.clave].fondo,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Text
                style={t({
                  fontSize: m.barra.letra,
                  fontWeight: PESO.semi,
                  color: FONDO_TRAMO[x.clave].texto,
                  lineHeight: 1,
                })}
              >
                {rotuloTramo(x, w, m.barra.letra)}
              </Text>
            </View>
          );
        })}
        {b.sobre > 0 ? (
          <View
            style={{
              position: "absolute",
              left: marca - 1.1,
              top: -2.5,
              width: 2.2,
              height: m.barra.alto + 3.5,
              backgroundColor: COLOR.rojo,
            }}
          />
        ) : null}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
        <Text style={t({ fontSize: m.barra.pie, color: COLOR.sec })}>0</Text>
        <Text
          style={t({
            fontSize: m.barra.pie,
            fontWeight: PESO.semi,
            color: b.sobre > 0 ? COLOR.rojo : COLOR.sec,
          })}
        >
          {b.sobre > 0
            ? `capacidad: ${b.capacidad} camas (marca roja) · a la derecha, ${b.sobre} ${b.sobre === 1 ? "paciente" : "pacientes"} sobre la capacidad`
            : `capacidad: ${b.capacidad} camas · dentro de la capacidad`}
        </Text>
        <Text style={t({ fontSize: m.barra.pie, color: COLOR.sec, ...TABULAR })}>{b.total}</Text>
      </View>
      {faltan.length ? (
        <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 1 }}>
          {b.tramos.map((x) => (
            <View
              key={x.clave}
              style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 4 }}
            >
              <View
                style={{
                  width: 6,
                  height: 6,
                  backgroundColor: FONDO_TRAMO[x.clave].fondo,
                  borderWidth: 0.5,
                  borderColor: COLOR.inst,
                  marginRight: 2.5,
                }}
              />
              <Text style={t({ fontSize: m.barra.pie, color: COLOR.sec })}>
                {x.n} {x.texto}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function LineaCamas({ cs, m }: { cs: CamaReporte[]; m: Medidas }) {
  const f = m.fila;
  // Tamaño e interlínea explícitos en cada tramo: así el alto del renglón es el que se midió, lleve
  // o no el detalle en letra menor (el detalle conserva la interlínea de la cama).
  return (
    <Text style={t({ fontSize: f.camas, color: "#222222", ...TABULAR })}>
      {cs.map((c, i) => (
        <Text key={i} style={{ fontSize: f.camas, lineHeight: LH }}>
          {i ? SEP : ""}
          {c.cama}
          {c.detalle ? (
            <Text
              style={{
                fontSize: f.detalle,
                lineHeight: (LH * f.camas) / f.detalle,
                color: COLOR.sec,
              }}
            >
              {" "}
              ({c.detalle})
            </Text>
          ) : null}
        </Text>
      ))}
    </Text>
  );
}

function Renglon({ x, m, par }: { x: RenglonListo; m: Medidas; par: boolean }) {
  const f = m.fila;
  const rojo = x.r.alerta ? COLOR.rojo : undefined;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        paddingVertical: f.pad.v,
        paddingHorizontal: f.pad.h,
        borderBottomWidth: 0.5,
        borderBottomColor: COLOR.regla,
        backgroundColor: x.r.total ? COLOR.verdeTenue : par ? COLOR.cebra : "#FFFFFF",
      }}
    >
      <View style={{ width: f.colConcepto }}>
        {x.concepto.map((l, i) => (
          <Text
            key={i}
            style={t({
              fontSize: f.concepto,
              fontWeight: x.r.total ? PESO.semi : PESO.medio,
              color: rojo ?? (x.r.total ? COLOR.inst : COLOR.tinta),
            })}
          >
            {l}
          </Text>
        ))}
      </View>
      <Text
        style={t({
          width: f.colCifra,
          marginLeft: f.hueco,
          fontSize: f.cifra,
          fontWeight: PESO.semi,
          textAlign: "right",
          color: rojo ?? COLOR.tinta,
          ...TABULAR,
        })}
      >
        {x.r.cifra}
      </Text>
      <View
        style={{ width: f.colCamas, marginLeft: f.hueco, paddingTop: (f.cifra - f.camas) * 0.75 }}
      >
        {x.camas.map((cs, i) => (
          <LineaCamas key={i} cs={cs} m={m} />
        ))}
        {x.texto.map((l, i) => (
          <Text key={`t${i}`} style={t({ fontSize: f.camas, color: COLOR.sec })}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Caja({ s, renglones, m }: { s: SeccionReporte; renglones: RenglonListo[]; m: Medidas }) {
  const f = m.fila;
  return (
    <View
      style={{ marginTop: m.caja.top, borderWidth: 0.75, borderColor: COLOR.inst }}
      wrap={false}
    >
      <View
        style={{
          backgroundColor: COLOR.inst,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
          paddingVertical: m.caja.padRot,
          paddingHorizontal: 6.1,
        }}
      >
        <Text
          style={t({
            fontSize: m.caja.rot,
            fontWeight: PESO.semi,
            color: "#FFFFFF",
            letterSpacing: 0.8,
            textTransform: "uppercase",
          })}
        >
          {s.titulo}
        </Text>
        {s.nota ? (
          <Text style={t({ fontSize: m.caja.rot, color: COLOR.sobreVerde })}>{s.nota}</Text>
        ) : null}
      </View>
      {s.columnas?.length ? (
        <View
          style={{ flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: COLOR.regla }}
        >
          {s.columnas.map((c, i) => (
            <View
              key={c.clave}
              style={{
                flexGrow: 1,
                flexBasis: 0,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "baseline",
                paddingVertical: f.pad.v,
                paddingHorizontal: f.pad.h,
                borderLeftWidth: i ? 0.5 : 0,
                borderLeftColor: COLOR.regla,
              }}
            >
              <Text style={t({ fontSize: f.concepto, fontWeight: PESO.medio, color: COLOR.tinta })}>
                {c.concepto}
              </Text>
              <Text
                style={t({
                  fontSize: f.cifra,
                  fontWeight: PESO.semi,
                  color: COLOR.tinta,
                  ...TABULAR,
                })}
              >
                {c.cifra}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {renglones.map((x, i) => (
        <Renglon key={x.r.clave} x={x} m={m} par={i % 2 === 0} />
      ))}
    </View>
  );
}

function Pie({ d, generado }: { d: DatosReporteImpreso; generado: string }) {
  const r = d.reporte;
  return (
    <View
      fixed
      style={{
        position: "absolute",
        left: MARGEN.lados,
        right: MARGEN.lados,
        bottom: MARGEN.abajo,
        height: ALTO_PIE,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-end",
      }}
    >
      <View style={{ width: 262, borderTopWidth: 0.6, borderTopColor: COLOR.regla, paddingTop: 3 }}>
        <Text style={t({ fontSize: 6.1, color: COLOR.sec })}>
          {[
            MARCA.nombre,
            "Información directiva",
            generado,
            d.leyenda ? d.leyenda.toLowerCase() : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        {/* Siempre una hoja: el acomodo lo garantiza antes de dibujar (y las pruebas lo cuentan). */}
        <Text style={t({ fontSize: 6.1, color: COLOR.sec })}>
          Sin nombres de pacientes · página 1 de 1
        </Text>
      </View>
      <View
        style={{ width: 186, borderTopWidth: 0.85, borderTopColor: COLOR.tinta, paddingTop: 2.8 }}
      >
        <Text
          style={t({ fontSize: 7, fontWeight: PESO.semi, color: COLOR.tinta, textAlign: "center" })}
        >
          {r.firma.nombre}
        </Text>
        <Text style={t({ fontSize: 6.1, color: COLOR.sec, textAlign: "center" })}>
          {r.firma.cargo}
        </Text>
      </View>
    </View>
  );
}

/**
 * La fecha del membrete: la del día de guardia (07:00 a 07:00 del servicio), que es el «hoy» de las
 * cifras. Si el corte cae de madrugada, ya en el día siguiente del calendario, se dice las dos
 * cosas: «Guardia del sábado 5 de diciembre de 2026 · corte: 6 dic 2026 a las 03:10 h».
 */
export function fechaDelMembrete(dia: string | null | undefined, corte: Date, zona: string | null) {
  const c = fechaYHora(corte, zona);
  const d =
    dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? fechaYHora(new Date(`${dia}T12:00:00Z`), "UTC") : null;
  if (!d || d.larga === c.larga) return `${c.larga} · corte a las ${c.hora} h`;
  const larga = d.larga.charAt(0).toLowerCase() + d.larga.slice(1);
  return `Guardia del ${larga} · corte: ${c.corta} a las ${c.hora} h`;
}

export function PlantillaReporteDelPiso({ datos }: { datos: DatosReporteImpreso }) {
  const r = datos.reporte;
  const gen = fechaYHora(datos.generadoEn, r.zona);
  const { m, secciones } = acomodo(datos);
  return (
    <Document
      title="Reporte del piso"
      subject={[datos.servicio, datos.unidad].filter(Boolean).join(" · ")}
      author={r.firma.nombre}
      creator={MARCA.nombre}
      producer={MARCA.nombre}
      language="es-MX"
      creationDate={datos.generadoEn}
    >
      <Page
        size="LETTER"
        orientation="portrait"
        style={{
          fontFamily: FUENTE,
          color: COLOR.tinta,
          backgroundColor: "#FFFFFF",
          paddingTop: MARGEN.arriba,
          paddingBottom: MARGEN.abajo + ALTO_PIE + 6,
          paddingHorizontal: MARGEN.lados,
        }}
      >
        <Membrete d={datos} m={m} fecha={fechaDelMembrete(r.dia, new Date(r.corte), r.zona)} />
        <View style={{ flexDirection: "row", marginTop: m.cifra.top, gap: HUECO_CIFRAS }}>
          {r.cifras.map((c) => (
            <Cifra key={c.clave} c={c} m={m} />
          ))}
        </View>
        {r.barra ? <Barra b={r.barra} m={m} /> : null}
        {secciones.map((x) => (
          <Caja key={x.s.clave} s={x.s} renglones={x.renglones} m={m} />
        ))}
        <Pie d={datos} generado={`generado el ${gen.corta} a las ${gen.hora} h`} />
      </Page>
    </Document>
  );
}
