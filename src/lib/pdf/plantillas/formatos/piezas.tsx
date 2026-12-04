/**
 * Piezas comunes de los siete formatos imprimibles (maqueta aprobada:
 * docs/maquetas/formatos-imprimibles.html). Misma rejilla para todos: cabecera con el logo y la
 * identidad de la unidad, cajas de campos con rótulo en versalitas, casillas grandes con X gruesa,
 * renglones para escribir, firmas con espacio real y el pie con la marca de Argus.
 *
 * Carta vertical, solo tinta negra sobre blanco y sin fondos grises (la fotocopia se lee igual).
 * La maqueta está en píxeles CSS (96 por pulgada); aquí, en puntos (72 por pulgada): × 0.75.
 *
 * «En blanco»: lo que Argus imprime no sale; queda la plantilla para llenar a mano.
 */
import type { ComponentProps, ReactNode } from "react";
import { Image, Line, Svg, Text, View } from "@react-pdf/renderer";
import { PESO, TABULAR } from "../../tipografia";
import { ajustarCama, ajustarTexto, anchoTexto, type TextoAjustado } from "../../ajustar-texto";

export const NEGRO = "#000000";
/** Gris de los renglones para escribir: se ve en la fotocopia y no compite con la letra. */
export const GRIS_RENGLON = "#8C8C8C";

/** Márgenes de la hoja (maqueta: 40 · 48 · 30 px). */
export const MARGEN = { arriba: 30, lados: 36, abajo: 22.5 } as const;

export interface IdentidadImpresa {
  /** Hasta tres renglones de la institución (los escribe la jefatura). */
  instituciones: string[];
  unidad: string;
  servicio: string;
  delegacion: string | null;
  ciudad: string | null;
  /** Logo principal ya en escala de grises (data URI PNG) o null. */
  logo: string | null;
  /** Segundo logo opcional (escala de grises). */
  logoSecundario: string | null;
}

export interface PieImpreso {
  /** «02/12/2026 07:42». */
  impreso: string;
  /** «Dr. Raúl Canul Tun, R2». */
  quien: string;
  /** «000128»; vacío en la vista previa y en blanco. */
  folio: string;
  reimpresion?: boolean;
  /** Vista previa: aún no tiene folio. */
  vistaPrevia?: boolean;
  /** «DATOS DE PRUEBA» mientras la plataforma solo tenga datos ficticios. */
  leyenda?: string | null;
}

/**
 * Cómo se dibuja: «en blanco» (sin lo que imprime Argus) y «denso» (tantos de media hoja). Va
 * por props, no por contexto: el motor PDF corre en el servidor, donde no hay createContext.
 */
export interface Dibujo {
  blanco: boolean;
  denso: boolean;
}
const LISO: Dibujo = { blanco: false, denso: false };

// ── Cabecera ───────────────────────────────────────────────────────────────────
/**
 * Institución y unidad COMPLETAS en la cabecera (j1): se parten en renglones y reducen la letra
 * antes que cortarse, sin que el bloque pase de un alto fijo, para que la hoja no crezca. Hoja
 * completa: el alto del logo (46.5 pt) menos el renglón del servicio. Media hoja (tantos de
 * estudios y hemoderivados, la más justa): el alto de siempre, un renglón de institución y uno de
 * unidad. Se elige la combinación de renglones con la letra más grande que cabe; si ninguna cabe
 * (textos al tope de «Identidad»), la más baja de todas, completa.
 */
export function identidadDeFormato(
  institucion: string,
  unidad: string,
  ancho: number,
  mini: boolean,
  lado: number,
) {
  const tamInst = mini ? 5.6 : 6.6;
  const tamUnidad = mini ? 9 : 11.5;
  const minUnidad = mini ? 5.5 : 6.5;
  const altoMaximo = mini ? tamInst * 1.2 + tamUnidad * 1.15 : lado - (9 * 1.2 + 1) - 1;
  const alto = (i: TextoAjustado | null, u: TextoAjustado) =>
    (i ? i.renglones.length * i.tamano * 1.2 : 0) + u.renglones.length * u.tamano * 1.15;
  type Opcion = { institucion: TextoAjustado | null; unidad: TextoAjustado };
  let mejor = null as Opcion | null;
  let masBaja = null as Opcion | null;
  for (const maxInst of [1, 2, 3])
    for (const maxUni of [1, 2]) {
      const i = institucion
        ? ajustarTexto(institucion.toUpperCase(), ancho, {
            maximo: tamInst,
            minimo: 3.6,
            maxRenglones: maxInst,
            espaciado: 0.4 / tamInst,
          })
        : null;
      if (i && !i.cabe) continue;
      let maximo = tamUnidad;
      let u = ajustarTexto(unidad, ancho, { maximo, minimo: minUnidad, maxRenglones: maxUni });
      while (u.cabe && alto(i, u) > altoMaximo && u.tamano > minUnidad) {
        maximo = Math.round((u.tamano - 0.1) * 100) / 100;
        u = ajustarTexto(unidad, ancho, { maximo, minimo: minUnidad, maxRenglones: maxUni });
      }
      if (!u.cabe) continue;
      const opcion = { institucion: i, unidad: u };
      if (!masBaja || alto(i, u) < alto(masBaja.institucion, masBaja.unidad)) masBaja = opcion;
      if (alto(i, u) <= altoMaximo) {
        const puntos = u.tamano * 10 + (i?.tamano ?? 0);
        const puntosMejor = mejor
          ? mejor.unidad.tamano * 10 + (mejor.institucion?.tamano ?? 0)
          : -1;
        if (puntos > puntosMejor) mejor = opcion;
      }
    }
  return (
    mejor ??
    masBaja ?? {
      institucion: institucion
        ? ajustarTexto(institucion.toUpperCase(), ancho, {
            maximo: tamInst,
            minimo: 3.6,
            maxRenglones: 3,
            espaciado: 0.4 / tamInst,
          })
        : null,
      unidad: ajustarTexto(unidad, ancho, {
        maximo: tamUnidad,
        minimo: minUnidad,
        maxRenglones: 2,
      }),
    }
  );
}

export function Cabecera({
  titulo,
  clave,
  identidad,
  mini = false,
  tanto,
}: {
  titulo: string;
  clave: string;
  identidad: IdentidadImpresa;
  mini?: boolean;
  /** «Original · servicio que atiende», «Banco de sangre»… */
  tanto?: string;
}) {
  const lado = mini ? 30 : 46.5;
  const inst = identidad.instituciones.filter(Boolean).slice(0, 3).join(" · ");
  // Institución y unidad COMPLETAS (j1): se parten en renglones y, si hace falta, reducen la letra
  // en lugar de cortarse; el ancho es el que dejan el logo y el bloque del título.
  const tamTitulo = mini ? 10.5 : 12.5;
  const anchoDerecha = Math.min(
    mini ? 300 : 248,
    Math.max(
      anchoTexto(titulo, tamTitulo),
      anchoTexto(clave, mini ? 7 : 8, 0.4) +
        12.7 +
        (tanto && mini ? 5 + anchoTexto(tanto.toUpperCase(), 6.6, 0.35) : 0),
      tanto && !mini ? anchoTexto(tanto.toUpperCase(), 6.6, 0.35) : 0,
    ),
  );
  const anchoIdentidad = 612 - 2 * MARGEN.lados - lado - (mini ? 6.75 : 9) - 8 - anchoDerecha;
  const tamInst = mini ? 5.6 : 6.6;
  const { institucion: renglonesInst, unidad: renglonesUnidad } = identidadDeFormato(
    inst,
    identidad.unidad,
    anchoIdentidad,
    mini,
    lado,
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingBottom: mini ? 3.75 : 6,
        borderBottomWidth: mini ? 1.5 : 1.9,
        borderBottomColor: NEGRO,
      }}
    >
      <View
        style={{
          width: lado,
          height: lado,
          marginRight: mini ? 6.75 : 9,
          justifyContent: "center",
        }}
      >
        {identidad.logo ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
          <Image src={identidad.logo} style={{ width: lado, height: lado, objectFit: "contain" }} />
        ) : null}
      </View>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingRight: 8 }}>
        {renglonesInst?.renglones.map((r, i) => (
          <Text
            key={i}
            style={{
              fontSize: renglonesInst.tamano,
              fontWeight: PESO.semi,
              letterSpacing: 0.4 * (renglonesInst.tamano / tamInst),
              lineHeight: 1.2,
            }}
          >
            {r}
          </Text>
        ))}
        {renglonesUnidad.renglones.map((r, i) => (
          <Text
            key={i}
            style={{
              fontSize: renglonesUnidad.tamano,
              fontWeight: PESO.semi,
              lineHeight: 1.15,
              marginTop: i === 0 ? 1 : 0,
            }}
          >
            {r}
          </Text>
        ))}
        <Text
          style={{ fontSize: mini ? 7.5 : 9, fontWeight: PESO.medio, marginTop: 1, maxLines: 1 }}
        >
          {identidad.servicio}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", maxWidth: mini ? 300 : 248 }}>
        <Text
          style={{
            fontSize: mini ? 10.5 : 12.5,
            fontWeight: PESO.semi,
            lineHeight: 1.12,
            textAlign: "right",
          }}
        >
          {titulo}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: mini ? 1.5 : 3.75 }}>
          <Text
            style={{
              borderWidth: 1.1,
              borderColor: NEGRO,
              paddingVertical: 0.75,
              paddingHorizontal: 5.25,
              fontSize: mini ? 7 : 8,
              fontWeight: PESO.semi,
              letterSpacing: 0.4,
            }}
          >
            {clave}
          </Text>
          {tanto && mini ? (
            <Text
              style={{
                fontSize: 6.6,
                fontWeight: PESO.semi,
                letterSpacing: 0.35,
                textTransform: "uppercase",
                marginLeft: 5,
              }}
            >
              {tanto}
            </Text>
          ) : null}
        </View>
        {tanto && !mini ? (
          <Text
            style={{
              fontSize: 6.6,
              fontWeight: PESO.semi,
              letterSpacing: 0.35,
              textTransform: "uppercase",
              marginTop: 2.25,
            }}
          >
            {tanto}
          </Text>
        ) : null}
      </View>
      {identidad.logoSecundario ? (
        <View style={{ width: lado, height: lado, marginLeft: 6 }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt */}
          <Image
            src={identidad.logoSecundario}
            style={{ width: lado, height: lado, objectFit: "contain" }}
          />
        </View>
      ) : null}
    </View>
  );
}

// ── Secciones y cajas ──────────────────────────────────────────────────────────
export function Seccion({ titulo, nota }: { titulo: string; nota?: string }) {
  return (
    <View
      style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 6.75, marginBottom: 0 }}
    >
      <Text
        style={{
          backgroundColor: NEGRO,
          color: "#FFFFFF",
          fontSize: 6.6,
          fontWeight: PESO.semi,
          letterSpacing: 0.5,
          textTransform: "uppercase",
          paddingTop: 1.9,
          paddingBottom: 1.5,
          paddingHorizontal: 5.25,
        }}
      >
        {titulo}
      </Text>
      {nota ? (
        <Text style={{ fontSize: 6.6, marginLeft: 6, marginBottom: 1.2 }}>{nota}</Text>
      ) : null}
    </View>
  );
}

const LINEA = 0.75;

/** Caja de campos: filas de celdas separadas por líneas negras finas (la rejilla de 12 columnas). */
export function Caja({
  children,
  arriba = false,
  sinBordeArriba = false,
  grow = false,
}: {
  children: ReactNode;
  /** Separación de la cabecera (`.caja.t`). */
  arriba?: boolean;
  sinBordeArriba?: boolean;
  grow?: boolean;
}) {
  return (
    <View
      style={{
        marginTop: arriba ? 6 : 0,
        borderWidth: LINEA,
        borderTopWidth: sinBordeArriba ? 0 : LINEA,
        borderColor: NEGRO,
        ...(grow ? { flexGrow: 1 } : {}),
      }}
    >
      {children}
    </View>
  );
}

/** Una fila de la caja. La última no lleva línea abajo (la pone el borde de la caja). */
export function Fila({
  children,
  ultima = false,
  grow = false,
}: {
  children: ReactNode;
  ultima?: boolean;
  grow?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        borderBottomWidth: ultima ? 0 : LINEA,
        borderBottomColor: NEGRO,
        ...(grow ? { flexGrow: 1 } : {}),
      }}
    >
      {children}
    </View>
  );
}

/** Rótulo en versalitas; `nota` va en minúsculas, como el <i> de la maqueta. */
export function Rotulo({
  d = LISO,
  texto,
  nota,
  centro = false,
}: {
  d?: Dibujo;
  texto: string;
  nota?: string;
  centro?: boolean;
}) {
  const { denso } = d;
  return (
    <Text
      style={{
        fontSize: denso ? 5.5 : 5.9,
        fontWeight: PESO.semi,
        lineHeight: 1.15,
        textAlign: centro ? "center" : "left",
      }}
    >
      <Text style={{ letterSpacing: 0.35, textTransform: "uppercase" }}>{texto}</Text>
      {nota ? <Text style={{ fontWeight: PESO.medio }}>{` ${nota}`}</Text> : null}
    </Text>
  );
}

/**
 * Celda con rótulo y valor. `span` de 12. `valor` null = a pluma (queda el espacio). `grande` para
 * la cama; `alto` fija la altura mínima.
 */
export function Campo({
  d = LISO,
  rotulo,
  nota,
  valor,
  span,
  ultimaCol = false,
  grande = false,
  enfasis = false,
  alto,
  grow = false,
  lineas = 3,
}: {
  d?: Dibujo;
  rotulo: string;
  nota?: string;
  valor?: string | null;
  span: number;
  ultimaCol?: boolean;
  grande?: boolean;
  enfasis?: boolean;
  alto?: number;
  grow?: boolean;
  lineas?: number;
}) {
  const { blanco, denso } = d;
  const largo = (valor ?? "").length;
  // La cama (hasta 8 caracteres, 0500): la letra más grande con la que cabe completa en su celda,
  // en uno o dos renglones (`ajustarCama`, medida con la fuente incrustada); nunca se sale, y los
  // dos renglones caben en el alto de uno grande: la fila no crece ni empuja la hoja a una segunda.
  const maximoCama = denso ? 10.5 : 13;
  const cama =
    grande && valor
      ? ajustarCama(valor, anchoCampo(span, denso), {
          maximo: maximoCama,
          minimo: denso ? 5.5 : 6.5,
          alto: maximoCama * 1.05,
        })
      : null;
  const tamano = cama ? cama.tamano : enfasis ? (largo > 60 ? 9.5 : 11) : denso ? 8.4 : 9.5;
  const maximo = grande ? (denso ? 2 : 3) : denso ? Math.min(lineas, 2) : lineas;
  return (
    <Celda span={span} ultimaCol={ultimaCol} alto={alto} grow={grow} d={d}>
      <Rotulo texto={rotulo} nota={nota} d={d} />
      {valor && !blanco ? (
        <Text
          style={[
            TABULAR,
            {
              fontSize: tamano,
              fontWeight: grande || enfasis ? PESO.semi : PESO.medio,
              lineHeight: grande ? 1.05 : 1.25,
              marginTop: 0.75,
              maxLines: maximo,
              textOverflow: "ellipsis",
            },
          ]}
        >
          {cama ? cama.renglones.join("\n") : valor}
        </Text>
      ) : null}
    </Celda>
  );
}

/**
 * Ancho útil (pt) de una celda de `span` columnas: la hoja carta menos márgenes y el filete de la
 * caja, entre 12, menos el relleno de la celda (y medio punto de holgura).
 */
export function anchoCampo(span: number, denso: boolean): number {
  return ((612 - 2 * MARGEN.lados - 2 * LINEA) * span) / 12 - 2 * (denso ? 3.75 : 4.5) - 0.5;
}

/** Celda vacía de la rejilla (con su línea a la derecha). */
export function Celda({
  d = LISO,
  children,
  span,
  ultimaCol = false,
  alto,
  grow = false,
  sinRelleno = false,
}: {
  d?: Dibujo;
  children?: ReactNode;
  span: number;
  ultimaCol?: boolean;
  alto?: number;
  grow?: boolean;
  sinRelleno?: boolean;
}) {
  const { denso } = d;
  return (
    <View
      style={{
        // Ancho fijo de la rejilla de 12 (con borde y relleno dentro); la última columna absorbe el
        // redondeo.
        ...(ultimaCol ? { flexGrow: 1, flexBasis: 0 } : { width: `${(span / 12) * 100}%` }),
        flexShrink: 0,
        ...(grow ? { alignSelf: "stretch" as const } : {}),
        minHeight: alto ?? (denso ? 18.75 : 23.25),
        borderRightWidth: ultimaCol ? 0 : LINEA,
        borderRightColor: NEGRO,
        paddingTop: sinRelleno ? 0 : denso ? 1.5 : 2.25,
        paddingBottom: sinRelleno ? 0 : denso ? 2.25 : 3,
        paddingHorizontal: sinRelleno ? 0 : denso ? 3.75 : 4.5,
      }}
    >
      {children}
    </View>
  );
}

// ── Casillas ───────────────────────────────────────────────────────────────────
export function Casilla({
  d = LISO,
  texto,
  marcada = false,
  ancho,
  /** Lo marca Argus: en blanco sale vacía. */
  deArgus = true,
}: {
  d?: Dibujo;
  texto?: string;
  marcada?: boolean;
  ancho?: number | string;
  deArgus?: boolean;
}) {
  const { blanco, denso } = d;
  const x = marcada && !(blanco && deArgus);
  const lado = denso ? 9 : 10.5;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        ...(ancho !== undefined ? { width: ancho } : {}),
        marginRight: ancho !== undefined ? 0 : denso ? 7 : 10.5,
        marginBottom: denso ? 1.2 : 2.5,
      }}
    >
      <View
        style={{
          width: lado,
          height: lado,
          borderWidth: 1.05,
          borderColor: NEGRO,
          marginRight: 3.75,
        }}
      >
        {x ? (
          <Svg width={lado - 2.1} height={lado - 2.1} viewBox="0 0 10 10">
            <Line x1={0.5} y1={0.5} x2={9.5} y2={9.5} stroke={NEGRO} strokeWidth={1.6} />
            <Line x1={9.5} y1={0.5} x2={0.5} y2={9.5} stroke={NEGRO} strokeWidth={1.6} />
          </Svg>
        ) : null}
      </View>
      {texto ? (
        <Text
          style={{
            fontSize: denso ? 7.8 : 8.6,
            fontWeight: x ? PESO.semi : PESO.medio,
            flexShrink: 1,
          }}
        >
          {texto}
        </Text>
      ) : null}
    </View>
  );
}

/** Celda con rótulo y casillas (`.fo` de la maqueta). */
export function CampoOpciones({
  d = LISO,
  rotulo,
  nota,
  span,
  ultimaCol = false,
  columna = false,
  children,
  alto,
}: {
  d?: Dibujo;
  rotulo?: string;
  nota?: string;
  span: number;
  ultimaCol?: boolean;
  columna?: boolean;
  children: ReactNode;
  alto?: number;
}) {
  const { denso } = d;
  return (
    <Celda span={span} ultimaCol={ultimaCol} alto={alto} d={d}>
      {rotulo ? <Rotulo texto={rotulo} nota={nota} d={d} /> : null}
      <View
        style={{
          flexDirection: columna ? "column" : "row",
          flexWrap: "wrap",
          alignItems: columna ? "flex-start" : "center",
          paddingTop: denso ? 1.5 : 2.5,
        }}
      >
        {children}
      </View>
    </Celda>
  );
}

/** Raya para escribir a mano dentro de un renglón de texto (`.lin`). */
export function Raya({ ancho = 60 }: { ancho?: number }) {
  return (
    <View
      style={{
        width: ancho,
        height: 9,
        borderBottomWidth: 0.75,
        borderBottomColor: NEGRO,
        marginLeft: 3,
      }}
    />
  );
}

/**
 * Renglones para escribir (cada 16.5 pt, gris). El texto de Argus, si lo hay, va encima con la
 * misma interlínea, para que lo que se agregue a pluma siga los renglones.
 */
export function Renglones({
  d = LISO,
  texto,
  minimo = 2,
  grow = true,
  maxLineas,
}: {
  d?: Dibujo;
  texto?: string | null;
  minimo?: number;
  grow?: boolean;
  maxLineas?: number;
}) {
  const { blanco } = d;
  const PASO = 16.5;
  // Suficientes líneas para cualquier alto de la hoja; el contenedor recorta lo que sobra.
  const lineas = 44;
  return (
    <View
      style={{
        minHeight: PASO * minimo,
        ...(grow ? { flexGrow: 1 } : {}),
        position: "relative",
        overflow: "hidden",
      }}
    >
      {Array.from({ length: lineas }, (_, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: PASO * (i + 1) - 0.75,
            borderBottomWidth: 0.75,
            borderBottomColor: GRIS_RENGLON,
          }}
        />
      ))}
      {texto && !blanco ? (
        <Text
          style={{
            fontSize: 9.5,
            fontWeight: PESO.medio,
            lineHeight: PASO / 9.5,
            paddingHorizontal: 1.5,
            ...(maxLineas ? { maxLines: maxLineas, textOverflow: "ellipsis" } : {}),
          }}
        >
          {texto}
        </Text>
      ) : null}
    </View>
  );
}

/** Banda negra de leyenda («A llenar por el médico solicitante…»). */
export function Leyenda({ texto }: { texto: string }) {
  return (
    <Text
      style={{
        backgroundColor: NEGRO,
        color: "#FFFFFF",
        fontSize: 6.8,
        fontWeight: PESO.semi,
        letterSpacing: 0.4,
        textTransform: "uppercase",
        textAlign: "center",
        paddingVertical: 2.25,
        paddingHorizontal: 4.5,
        marginTop: 4.5,
      }}
    >
      {texto}
    </Text>
  );
}

// ── Firmas y pie ───────────────────────────────────────────────────────────────
export interface DatosFirma {
  rotulo: string;
  nota?: string;
  /** Nombre (y matrícula/cargo) ya impresos; null = a pluma. Varias líneas con «\n». */
  nombre?: string | null;
  /** Espacio para firmar: chico 24, normal 30, grande 43.5 pt. */
  espacio?: "chico" | "normal" | "grande";
}

export function Firmas({
  d = LISO,
  firmas,
  marginTop = 7.5,
}: {
  d?: Dibujo;
  firmas: (DatosFirma | null)[];
  marginTop?: number;
}) {
  const { blanco } = d;
  return (
    <View style={{ flexDirection: "row", marginTop }}>
      {firmas.map((f, i) => (
        <View
          key={i}
          style={{
            flexGrow: 1,
            flexBasis: 0,
            marginLeft: i === 0 ? 0 : 10.5,
            flexDirection: "column",
          }}
        >
          {f ? (
            <>
              <View
                style={{ height: f.espacio === "grande" ? 43.5 : f.espacio === "chico" ? 24 : 30 }}
              />
              <View
                style={{
                  borderTopWidth: 0.9,
                  borderTopColor: NEGRO,
                  paddingTop: 1.5,
                  minHeight: 12,
                }}
              >
                {f.nombre && !blanco ? (
                  <Text
                    style={{
                      fontSize: 8.4,
                      fontWeight: PESO.semi,
                      textAlign: "center",
                      lineHeight: 1.2,
                    }}
                  >
                    {f.nombre}
                  </Text>
                ) : null}
              </View>
              <View style={{ marginTop: 0.75 }}>
                <Rotulo texto={f.rotulo} nota={f.nota} centro d={d} />
              </View>
            </>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function Pie({
  d = LISO,
  pie,
  derecha,
  marca,
}: {
  d?: Dibujo;
  pie: PieImpreso;
  derecha?: string;
  marca: string;
}) {
  const { blanco } = d;
  const centro = blanco
    ? "Plantilla en blanco"
    : [
        pie.vistaPrevia ? "Vista previa · sin folio" : null,
        pie.reimpresion ? "Reimpresión" : null,
        `Impreso ${pie.impreso}`,
        pie.quien,
        pie.folio ? `folio ${pie.folio}` : null,
        pie.leyenda ?? null,
      ]
        .filter(Boolean)
        .join(" · ");
  return (
    <View style={{ marginTop: "auto", paddingTop: 3.75 }}>
      <View
        style={{
          borderTopWidth: 0.75,
          borderTopColor: NEGRO,
          paddingTop: 2.25,
          flexDirection: "row",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: 5.8, fontWeight: PESO.medio, letterSpacing: 0.1 }}>{marca}</Text>
        <Text
          style={{
            fontSize: 5.8,
            fontWeight: PESO.medio,
            letterSpacing: 0.1,
            textAlign: "center",
            flexShrink: 1,
            marginHorizontal: 6,
          }}
        >
          {centro}
        </Text>
        <Text style={{ fontSize: 5.8, fontWeight: PESO.medio, letterSpacing: 0.1 }}>
          {derecha ?? "Hoja en papel · se entrega en mano"}
        </Text>
      </View>
    </View>
  );
}

/** Línea de corte entre tantos (sale de margen a margen). */
export function Corte() {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        marginVertical: 5.25,
        marginHorizontal: -MARGEN.lados,
      }}
    >
      <View
        style={{ flexGrow: 1, borderTopWidth: 0.75, borderTopColor: NEGRO, borderStyle: "dashed" }}
      />
      <Text
        style={{
          fontSize: 5.6,
          fontWeight: PESO.medio,
          letterSpacing: 0.45,
          textTransform: "uppercase",
          marginHorizontal: 6,
        }}
      >
        Cortar aquí
      </Text>
      <View
        style={{ flexGrow: 1, borderTopWidth: 0.75, borderTopColor: NEGRO, borderStyle: "dashed" }}
      />
    </View>
  );
}

/** Tanto: columna que crece (dos o tres por hoja). */
export function Tanto({ children }: { children: ReactNode }) {
  return <View style={{ flexGrow: 1, flexBasis: 0, flexDirection: "column" }}>{children}</View>;
}

/** Texto del bloque de paciente (`pac()` de la maqueta), igual en los siete. */
export interface PacienteImpreso {
  nombre: string;
  nss: string;
  agregado: string;
  edad: string;
  sexo: string;
  cama: string;
}

export function FilaPaciente({
  d = LISO,
  p,
  ultima = false,
}: {
  d?: Dibujo;
  p: PacienteImpreso | null;
  ultima?: boolean;
}) {
  const { denso } = d;
  return (
    <Fila ultima={ultima}>
      <Campo
        d={d}
        rotulo="Paciente"
        nota="(apellido paterno, materno y nombre)"
        valor={p?.nombre}
        span={5}
        lineas={denso ? 1 : 2}
      />
      <Campo d={d} rotulo="NSS" valor={p?.nss} span={2} />
      <Campo d={d} rotulo="Agregado" valor={p?.agregado} span={2} />
      <Campo d={d} rotulo="Edad" valor={p?.edad} span={1} />
      <Campo d={d} rotulo="Sexo" valor={p?.sexo} span={1} />
      <Campo d={d} rotulo="Cama" valor={p?.cama} span={1} ultimaCol grande />
    </Fila>
  );
}

// Piezas ya atadas a una forma de dibujo (en blanco o no, denso o no): creadas una vez, fuera de
// cualquier render.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cualquier componente de esta hoja
type SinD<T extends (p: any) => ReactNode> = Omit<ComponentProps<T>, "d">;
function atadas(d: Dibujo) {
  return {
    Cabecera,
    Seccion,
    Caja,
    Fila,
    Raya,
    Leyenda,
    Corte,
    Tanto,
    Rotulo: (p: SinD<typeof Rotulo>) => <Rotulo {...p} d={d} />,
    Campo: (p: SinD<typeof Campo>) => <Campo {...p} d={d} />,
    Celda: (p: SinD<typeof Celda>) => <Celda {...p} d={d} />,
    Casilla: (p: SinD<typeof Casilla>) => <Casilla {...p} d={d} />,
    CampoOpciones: (p: SinD<typeof CampoOpciones>) => <CampoOpciones {...p} d={d} />,
    Renglones: (p: SinD<typeof Renglones>) => <Renglones {...p} d={d} />,
    Firmas: (p: SinD<typeof Firmas>) => <Firmas {...p} d={d} />,
    Pie: (p: SinD<typeof Pie>) => <Pie {...p} d={d} />,
    FilaPaciente: (p: SinD<typeof FilaPaciente>) => <FilaPaciente {...p} d={d} />,
  };
}
export type Piezas = ReturnType<typeof atadas>;
const TABLA: Record<string, Piezas> = {
  ff: atadas({ blanco: false, denso: false }),
  ft: atadas({ blanco: false, denso: true }),
  tf: atadas({ blanco: true, denso: false }),
  tt: atadas({ blanco: true, denso: true }),
};
export function piezasDe(blanco: boolean, denso: boolean): Piezas {
  return TABLA[`${blanco ? "t" : "f"}${denso ? "t" : "f"}`];
}
