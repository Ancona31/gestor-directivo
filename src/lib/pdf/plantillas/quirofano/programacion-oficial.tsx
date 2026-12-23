import type { ReactNode } from "react";
import { Document, Page, Polygon, Svg, Text, View, type Styles } from "@react-pdf/renderer";
import {
  contar,
  diaLargo,
  gruposOficial,
  momentoOficial,
  nssOficial,
  turnoOficial,
  vigentes,
  type FilaOficial,
  type GrupoOficial,
  type PapelDia,
  type PapelOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import { anchoTexto } from "../../ajustar-texto";
import { FUENTE, partirPalabraLarga, PESO, TABULAR } from "../../tipografia";

/*
 * Programación quirúrgica oficial (maqueta aprobada por Ángel el 22-dic, «Papel»): carta horizontal,
 * nada por debajo de 8 pt, un día por hoja nueva, el encabezado y las columnas en cada hoja, un
 * grupo por sala y turno (también las salas propias) y «Hoja 1 de 3». Lo que cambió contra la
 * versión anterior va en un marco grueso con su franja negra («CAMBIÓ», «NUEVA», «YA NO VA», y la
 * última tachada): se entiende en blanco y negro. Lo que no se ha liberado dice «BORRADOR» en un
 * marco punteado. Lo que falta va en blanco.
 *
 * Las hojas se reparten aquí, midiendo el texto (con la letra seminegrita, que es la más ancha: lo
 * medido nunca es menos que lo impreso): una cirugía no se parte entre hojas, un grupo no se queda
 * solo al pie y, si sigue en la otra hoja, su título se repite con «continúa».
 */

type Estilo = Styles[string];

const VERDE = "#1F4E3D";
const VERDE_CLARO = "#E4EAE8";
const TINTA = "#111111";
const REJILLA = "#8A8E94";
const TACHADO = "#444444";

/** Carta horizontal y sus márgenes, en puntos (los de la maqueta). */
const HOJA = { ancho: 792, alto: 612, arriba: 21.6, lados: 20.9, abajo: 20.2 };
const ANCHO = HOJA.ancho - 2 * HOJA.lados;
const LETRA = 8;
const RENGLON = 10;
const CELDA = { x: 2.5, y: 3 };
const ALTO_CABEZA = 48;
const ALTO_COLUMNAS = RENGLON + 7;
const ALTO_GRUPO = 11 + 7;
const ALTO_PIE = RENGLON + 11;
/** Lo que queda para las filas en cada hoja. */
const ALTO_CUERPO =
  HOJA.alto - HOJA.arriba - HOJA.abajo - ALTO_CABEZA - ALTO_COLUMNAS - ALTO_PIE - 2;

const COLUMNAS = [
  ["Hora", 38],
  ["Procedencia", 56],
  ["Paciente", 116],
  ["Edad", 27],
  ["Sexo", 26],
  ["Diagnóstico (CIE-10)", 151.2],
  ["Procedimiento (CIE-9)", 151.2],
  ["Servicio", 42],
  ["Cirujano", 72],
  ["Anestesiólogo", 70.8],
] as const;
const ancho = (i: number) => COLUMNAS[i][1];

const t = (x: Estilo = {}): Estilo => ({
  fontFamily: FUENTE,
  fontSize: LETRA,
  lineHeight: RENGLON / LETRA,
  ...x,
});
const N: Estilo = { fontWeight: PESO.semi };

/* ── Medir y repartir ─────────────────────────────────────────────────────── */

/** Renglones de un texto en una caja (de más si hay duda: nunca de menos). */
function renglones(texto: string, caja: number): number {
  let n = 0;
  let usado = Infinity;
  const espacio = anchoTexto(" ", LETRA);
  for (const palabra of texto.split(/\s+/).filter(Boolean))
    for (const [i, trozo] of partirPalabraLarga(palabra).entries()) {
      const w = anchoTexto(trozo, LETRA);
      const con = i ? w : w + espacio;
      if (usado + con <= caja) usado += con;
      else {
        n += Math.max(1, Math.ceil(w / caja));
        usado = w % caja;
      }
    }
  return n;
}

const conCodigo = (codigo: string | null, texto: string | null) =>
  [codigo ?? "MMMM", texto].filter(Boolean).join(" ");

const textoFranja = (m: NonNullable<FilaOficial["marca"]>) =>
  m.tipo === "cambio" ? `Antes: ${m.de ?? ""}. Ahora: ${m.a ?? ""}.` : "";
const TITULO_MARCA = { nueva: "NUEVA", cambio: "CAMBIÓ", quitada: "YA NO VA" } as const;

/** El alto de una cirugía en papel (con su franja si cambió). */
export function altoDeFila(f: FilaOficial): number {
  const util = (i: number) => ancho(i) - 2 * CELDA.x - 1;
  const n = Math.max(
    2,
    renglones(f.procedencia ?? "", util(1)),
    renglones(f.paciente ?? "", util(2)) + (f.nss ? 1 : 0) + (f.agregado ? 1 : 0),
    renglones(conCodigo(f.cie10, f.diagnostico), util(5)),
    renglones(conCodigo(f.cie9, f.procedimiento), util(6)),
    renglones(f.cirujano ?? "", util(8)),
    renglones(f.anestesiologo ?? "", util(9)),
  );
  const franja = f.marca
    ? Math.max(1, renglones(`MMM YA NO VA ${textoFranja(f.marca)}`, ANCHO - 12)) * RENGLON + 6
    : 0;
  return n * RENGLON + 2 * CELDA.y + 0.5 + franja;
}

interface Bloque {
  grupo: GrupoOficial;
  /** El grupo venía de la hoja anterior. */
  sigue: boolean;
  filas: FilaOficial[];
}

/** Las hojas de un día: cada una, sus grupos con sus cirugías. Un día vacío es una hoja. */
export function hojasDelDia(filas: readonly FilaOficial[], alto = ALTO_CUERPO): Bloque[][] {
  const hojas: Bloque[][] = [[]];
  let usado = 0;
  for (const grupo of gruposOficial(filas))
    for (const [i, fila] of grupo.filas.entries()) {
      const h = altoDeFila(fila);
      const abre = i === 0 || !hojas.at(-1)!.length;
      if (usado + (abre ? ALTO_GRUPO : 0) + h > alto && hojas.at(-1)!.length) {
        hojas.push([]);
        usado = 0;
      }
      const hoja = hojas.at(-1)!;
      if (i === 0 || !hoja.length) {
        hoja.push({ grupo, sigue: i > 0, filas: [] });
        usado += ALTO_GRUPO;
      }
      hoja.at(-1)!.filas.push(fila);
      usado += h;
    }
  return hojas;
}

/* ── Piezas ───────────────────────────────────────────────────────────────── */

/** El rombo de «cambió» (dibujado: no depende de la letra). */
const Rombo = ({ color, lado = 7 }: { color: string; lado?: number }) => (
  <Svg width={lado} height={lado} viewBox="0 0 10 10" style={{ marginRight: 3, marginTop: 1.4 }}>
    <Polygon points="5,0 10,5 5,10 0,5" fill={color} />
  </Svg>
);

function Cabeza({ d, zona, leyenda }: { d: PapelDia; zona: string; leyenda: string | null }) {
  const n = vigentes(d.filas).length;
  return (
    <View style={{ height: ALTO_CABEZA, flexDirection: "row", alignItems: "center" }}>
      <View style={{ width: 250, paddingRight: 12 }}>
        <Text style={t({ ...N, fontSize: 12.5, lineHeight: 1.2, color: VERDE, maxLines: 2 })}>
          {d.hospital}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={t()}>Programación quirúrgica oficial</Text>
          {leyenda ? (
            <Text
              style={t({
                ...N,
                lineHeight: 1.1,
                marginLeft: 4,
                paddingHorizontal: 3,
                borderWidth: 0.75,
                borderColor: TINTA,
              })}
            >
              {leyenda}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={t({ ...N, fontSize: 14, lineHeight: 1.2 })}>
          {diaLargo(d.fecha)} de {d.fecha.slice(0, 4)}
        </Text>
        <View style={{ flexDirection: "row" }}>
          <Text style={t()}>
            {n ? contar(n, "cirugía") : "Sin cirugías"}
            {d.festivo ? " · Día festivo" : d.acumulada ? " · Jornada acumulada" : ""}
            {d.cambios ? " · " : ""}
          </Text>
          {d.cambios ? (
            <>
              <Rombo color={TINTA} />
              <Text style={t()}>
                <Text style={N}>{contar(d.cambios, "cambio")}</Text> contra la versión{" "}
                {(d.version ?? 1) - 1}
              </Text>
            </>
          ) : null}
        </View>
      </View>
      <View
        style={{
          minWidth: 145,
          maxWidth: 190,
          paddingVertical: 3,
          paddingHorizontal: 8,
          borderWidth: d.version ? 1 : 2,
          borderStyle: d.version ? "solid" : "dashed",
          borderColor: TINTA,
        }}
      >
        <Text style={t({ ...N, fontSize: 11, lineHeight: 1.25 })}>
          {d.version ? `Versión ${d.version}` : "BORRADOR"}
        </Text>
        <Text style={t()}>
          {d.version
            ? `Liberada ${momentoOficial(d.en, zona)}`
            : `Sin liberar · ${momentoOficial(d.en, zona)}`}
        </Text>
        {d.por ? <Text style={t({ maxLines: 1, textOverflow: "ellipsis" })}>{d.por}</Text> : null}
      </View>
    </View>
  );
}

const Columnas = () => (
  <View style={{ flexDirection: "row", height: ALTO_COLUMNAS, backgroundColor: VERDE }}>
    {COLUMNAS.map(([titulo, w]) => (
      <Text
        key={titulo}
        style={t({
          ...N,
          width: w,
          paddingVertical: 3,
          paddingHorizontal: CELDA.x,
          color: "#FFFFFF",
        })}
      >
        {titulo}
      </Text>
    ))}
  </View>
);

const TituloGrupo = ({ b, fecha }: { b: Bloque; fecha: string }) => (
  <View
    style={{
      height: ALTO_GRUPO,
      paddingVertical: 3,
      paddingHorizontal: 4,
      backgroundColor: VERDE_CLARO,
      borderWidth: 0.5,
      borderTopWidth: 0,
      borderColor: VERDE,
    }}
  >
    <Text style={t({ fontSize: 9, lineHeight: 11 / 9, maxLines: 1, textOverflow: "ellipsis" })}>
      <Text style={N}>{b.grupo.sala}</Text>
      {b.grupo.propiaDe ? ` (propia de ${b.grupo.propiaDe})` : ""} ·{" "}
      <Text style={N}>{turnoOficial(fecha, b.grupo.turno)}</Text>
      {b.grupo.horarioTurno ? ` ${b.grupo.horarioTurno}` : ""} ·{" "}
      {b.sigue ? "continúa" : contar(vigentes(b.grupo.filas).length, "cirugía")}
    </Text>
  </View>
);

const RAYA: Estilo = {
  position: "absolute",
  top: 0,
  bottom: 0,
  width: 0.5,
  backgroundColor: REJILLA,
};

function Celda({ i, children }: { i: number; children?: ReactNode }) {
  return (
    <View
      style={{
        width: ancho(i),
        paddingVertical: CELDA.y,
        paddingHorizontal: CELDA.x,
      }}
    >
      {children}
      {/* Rayas rellenas (no bordes): salen parejas a cualquier resolución. */}
      <View style={{ ...RAYA, right: 0 }} />
      {i ? null : <View style={{ ...RAYA, left: 0 }} />}
    </View>
  );
}

function Fila({ f }: { f: FilaOficial }) {
  const quitada = f.marca?.tipo === "quitada";
  const x: Estilo = quitada ? { textDecoration: "line-through", color: TACHADO } : {};
  const codigo = (c: string | null, texto: string | null) => (
    <Text style={t(x)}>
      {c ? <Text style={N}>{c}</Text> : <Text style={{ color: REJILLA }}>________</Text>}
      {texto ? ` ${texto}` : ""}
    </Text>
  );
  return (
    <View wrap={false} style={{ borderBottomWidth: 0.5, borderColor: REJILLA }}>
      {f.marca ? (
        <View
          style={{
            flexDirection: "row",
            paddingVertical: 3,
            paddingHorizontal: 5,
            backgroundColor: TINTA,
          }}
        >
          <Rombo color="#FFFFFF" />
          <Text style={t({ flex: 1, color: "#FFFFFF" })}>
            <Text style={N}>{TITULO_MARCA[f.marca.tipo]}</Text>
            {f.marca.tipo === "cambio" ? `   ${textoFranja(f.marca)}` : ""}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: "row" }}>
        <Celda i={0}>
          <Text style={t({ ...N, ...TABULAR, ...x })}>{f.inicio}</Text>
          <Text style={t({ ...TABULAR, ...x })}>{f.fin}</Text>
        </Celda>
        <Celda i={1}>
          <Text style={t(x)}>{f.procedencia ?? ""}</Text>
        </Celda>
        <Celda i={2}>
          <Text style={t({ ...N, ...x })}>{f.paciente ?? ""}</Text>
          {f.nss ? <Text style={t({ ...TABULAR, ...x })}>{nssOficial(f.nss)}</Text> : null}
          {f.agregado ? <Text style={t(x)}>{f.agregado}</Text> : null}
        </Celda>
        <Celda i={3}>
          <Text style={t({ textAlign: "center", ...x })}>{f.edad ?? ""}</Text>
        </Celda>
        <Celda i={4}>
          <Text style={t({ textAlign: "center", ...x })}>{f.sexo ?? ""}</Text>
        </Celda>
        <Celda i={5}>{codigo(f.cie10, f.diagnostico)}</Celda>
        <Celda i={6}>{codigo(f.cie9, f.procedimiento)}</Celda>
        <Celda i={7}>
          <Text style={t({ textAlign: "center", ...x })}>{f.servicio}</Text>
        </Celda>
        <Celda i={8}>
          <Text style={t(x)}>{f.cirujano ?? ""}</Text>
        </Celda>
        <Celda i={9}>
          <Text style={t(x)}>{f.anestesiologo ?? ""}</Text>
        </Celda>
      </View>
      {f.marca ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            borderWidth: 2.25,
            borderColor: TINTA,
          }}
        />
      ) : null}
    </View>
  );
}

export function PlantillaProgramacionOficial({
  papel,
  leyenda = null,
}: {
  papel: PapelOficial;
  /** «DATOS DE PRUEBA», mientras lo sean. */
  leyenda?: string | null;
}) {
  const hojas = papel.dias.flatMap((d) => hojasDelDia(d.filas).map((bloques) => ({ d, bloques })));
  return (
    <Document
      title="Programación quirúrgica oficial"
      subject={papel.dias[0]?.hospital}
      creator="Argus"
      producer="Argus"
      language="es-MX"
    >
      {hojas.map(({ d, bloques }, i) => (
        <Page
          key={i}
          size="LETTER"
          orientation="landscape"
          style={{
            fontFamily: FUENTE,
            color: TINTA,
            backgroundColor: "#FFFFFF",
            paddingTop: HOJA.arriba,
            paddingBottom: HOJA.abajo,
            paddingHorizontal: HOJA.lados,
          }}
        >
          <View wrap={false} style={{ height: HOJA.alto - HOJA.arriba - HOJA.abajo - 0.5 }}>
            <Cabeza d={d} zona={papel.zona} leyenda={leyenda} />
            {bloques.length ? (
              <View style={{ flex: 1 }}>
                <Columnas />
                {bloques.map((b) => (
                  <View key={b.grupo.llave}>
                    <TituloGrupo b={b} fecha={d.fecha} />
                    {b.filas.map((f) => (
                      <Fila key={`${f.clave}${f.marca?.tipo === "quitada" ? "-q" : ""}`} f={f} />
                    ))}
                  </View>
                ))}
              </View>
            ) : (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 0.5,
                  borderColor: REJILLA,
                }}
              >
                <Text style={t({ ...N, fontSize: 16, lineHeight: 1.25 })}>
                  Sin cirugías programadas
                </Text>
              </View>
            )}
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                height: ALTO_PIE - 4,
                marginTop: 4,
                paddingTop: 5,
                borderTopWidth: 0.75,
                borderColor: VERDE,
              }}
            >
              <Text style={t()}>
                {diaLargo(d.fecha)} · {d.version ? `Versión ${d.version}` : "Borrador"}
              </Text>
              {d.cambios ? (
                <View style={{ flexDirection: "row" }}>
                  <Rombo color={TINTA} />
                  <Text style={t()}>
                    Lo marcado cambió contra la versión {(d.version ?? 1) - 1}
                  </Text>
                </View>
              ) : null}
              <Text style={t(N)}>
                Hoja {i + 1} de {hojas.length}
              </Text>
            </View>
          </View>
        </Page>
      ))}
    </Document>
  );
}
