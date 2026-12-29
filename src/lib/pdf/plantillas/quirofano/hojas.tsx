import type { ReactNode } from "react";
import { Document, Image, Page, Text, View, type Styles } from "@react-pdf/renderer";
import {
  antesDe,
  avisosDe,
  edadYSexo,
  momentoCorto,
  momentoNumerico,
  textoMaterial,
  urlDeCierre,
  type CambioTrasPublicar,
  type HojaDelDia,
  type HojaQuirurgica,
  type HojasQuirurgicas,
  type RenglonHoja,
} from "@/lib/dominio/quirofano/publicacion";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { esRhNegativo, tipoVisible, type Sangre } from "@/lib/dominio/quirofano/sangre";
import { duracionLarga, NOMBRE_TURNO, type TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import { CodigoBarras } from "../../CodigoBarras";
import { CodigoQR } from "../../CodigoQR";
import { aclarar, colorSeguro } from "../../membrete";
import { FUENTE, PESO } from "../../tipografia";
import { COLOR_CABECERA_CENSO } from "../censo-estilos";

/*
 * Impresos de Quirófano (Q3A; quirofano-dia.md §2; maqueta aprobada «quirofano-dia-y-hojas.html»,
 * sección «Papel»): la misma familia que el censo impreso, estilo «banda». Cabecera con el logo y la
 * identidad de la unidad (Jefatura › Identidad), el bloque de campos con rótulos verdes, la tabla
 * con encabezado verde y grupos verde claro, rejilla gris de 0.35 pt y pie con la línea del color de
 * la unidad. Texto ajustado a su caja: nada se encima (las celdas parten renglón, nunca se montan).
 *
 *  - Hoja del día: carta horizontal, por sala y turno.
 *  - Hoja quirúrgica: carta vertical, una por cirugía, con el QR de cierre y el código de barras del
 *    folio. Sin el recuadro «Anotaciones en quirófano» (Ángel, 11-dic: «quítalo… para que quede
 *    más limpia»).
 */

type Estilo = Styles[string];

/** Lo que va arriba de todos los impresos: identidad de la unidad y color de su cabecera. */
export interface MembreteQuirofano {
  instituciones: string[];
  unidad: string;
  servicio: string;
  logo: string | null;
  logoSecundario: string | null;
  /** Color de la cabecera (el del censo impreso). */
  color: string;
  /** «DATOS DE PRUEBA» mientras la plataforma tenga datos ficticios. */
  leyenda: string | null;
  /** Zona de la unidad (para las horas de publicación y de generación). */
  zona: string;
}

/** Sin zona: la pone quien arma el impreso; nunca se supone una. */
export const MEMBRETE_QUIROFANO_FABRICA: Omit<MembreteQuirofano, "zona"> = {
  instituciones: [],
  unidad: "Unidad médica",
  servicio: "Servicio",
  logo: null,
  logoSecundario: null,
  color: COLOR_CABECERA_CENSO,
  leyenda: "DATOS DE PRUEBA",
};

/** La paleta del papel (maqueta: --inst, --clara, --rej, --sec, --rojo). */
export function paletaQuirofano(color: string) {
  const inst = colorSeguro(color);
  return {
    inst,
    clara: aclarar(inst, 0.88),
    divisor: aclarar(inst, 0.4),
    rejilla: "#8A8E94",
    sec: "#4A4F57",
    rojo: "#C00000",
    ok: "#1E6B2D",
    okMarca: "#2E8B3D",
    sol: "#8A5200",
    solMarca: "#C77700",
    cambio: "#FBEBCB",
    tinta: "#111111",
  } as const;
}
export type Paleta = ReturnType<typeof paletaQuirofano>;

/** Carta (pt). */
export const CARTA = { corto: 612, largo: 792 } as const;
export const MARGEN_HZ = { arriba: 14, lados: 14, abajo: 32 } as const;
export const MARGEN_V = { arriba: 16, lados: 18, abajo: 34 } as const;
const REJ = 0.35;
const t = (x: Estilo): Estilo => ({ fontFamily: FUENTE, lineHeight: 1.25, ...x });

const fechaNumerica = (f: string) =>
  f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : "";

// ── Piezas comunes ──────────────────────────────────────────────────────────────────────────────

function Logo({ src, lado }: { src: string | null; lado: number }) {
  if (!src) return null;
  return (
    <View style={{ width: lado * 1.4, height: lado, justifyContent: "center" }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt */}
      <Image src={src} style={{ maxHeight: lado, maxWidth: lado * 1.4, objectFit: "contain" }} />
    </View>
  );
}

/** Cabecera: logo, identidad (institución, unidad, servicio · documento, sello) y campos. */
export function Cabecera({
  m,
  p,
  documento,
  campos,
  vertical,
}: {
  m: MembreteQuirofano;
  p: Paleta;
  documento: string;
  campos: [string, string][];
  vertical: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 40, marginBottom: 6 }}>
      <Logo src={m.logo} lado={38} />
      <View
        style={{
          marginLeft: m.logo ? 7 : 0,
          justifyContent: "center",
          ...(vertical ? { flexGrow: 1, flexBasis: 0 } : { width: 300 }),
        }}
      >
        {m.instituciones.length ? (
          <Text
            style={t({
              fontSize: 5.8,
              fontWeight: PESO.semi,
              letterSpacing: 0.3,
              color: p.sec,
              textTransform: "uppercase",
              marginBottom: 1,
            })}
          >
            {m.instituciones.slice(0, 2).join(" · ")}
          </Text>
        ) : null}
        <Text
          style={t({
            fontSize: 11,
            fontWeight: PESO.semi,
            color: p.inst,
            lineHeight: 1.1,
            marginBottom: 1.2,
          })}
        >
          {m.unidad}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
          <Text style={t({ fontSize: 6.8 })}>
            <Text style={{ fontWeight: PESO.semi }}>{m.servicio}</Text>
            {` · ${documento}`}
          </Text>
          {m.leyenda ? (
            <Text
              style={t({
                fontSize: 5.6,
                fontWeight: PESO.semi,
                color: "#FFFFFF",
                backgroundColor: p.rojo,
                paddingHorizontal: 3,
                paddingVertical: 0.6,
                marginLeft: 4,
              })}
            >
              {m.leyenda}
            </Text>
          ) : null}
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          marginLeft: 7,
          borderWidth: REJ,
          borderRightWidth: 0,
          borderColor: p.rejilla,
          ...(vertical ? {} : { flexGrow: 1, flexBasis: 0 }),
        }}
      >
        {campos.map(([rotulo, valor]) => (
          <View
            key={rotulo}
            style={{
              borderRightWidth: REJ,
              borderColor: p.rejilla,
              ...(vertical ? { minWidth: 46 } : { flexGrow: 1, flexBasis: 0 }),
            }}
          >
            <View
              style={{
                flexGrow: 1,
                backgroundColor: p.inst,
                justifyContent: "center",
                paddingVertical: 1.4,
                paddingHorizontal: 2,
              }}
            >
              <Text
                style={t({
                  fontSize: 5.4,
                  fontWeight: PESO.semi,
                  color: "#FFFFFF",
                  textAlign: "center",
                  lineHeight: 1.15,
                })}
              >
                {rotulo}
              </Text>
            </View>
            <Text
              style={t({
                fontSize: 6.8,
                textAlign: "center",
                paddingVertical: 1.6,
                paddingHorizontal: vertical ? 5 : 2,
              })}
            >
              {valor}
            </Text>
          </View>
        ))}
      </View>
      {m.logoSecundario ? (
        <View style={{ marginLeft: 7 }}>
          <Logo src={m.logoSecundario} lado={38} />
        </View>
      ) : null}
    </View>
  );
}

/** Pie: descripción, leyenda, señas (opcional) y «Argus · Hoja i de n». */
export function Pie({
  m,
  p,
  texto,
  senas,
  margen,
  hoja,
}: {
  m: MembreteQuirofano;
  p: Paleta;
  texto: string;
  senas?: ReactNode;
  margen: { lados: number };
  /** Número fijo (hojas quirúrgicas: «Hoja 3 de 6»); sin él, el de la página. */
  hoja?: { i: number; n: number };
}) {
  return (
    <View
      fixed
      style={{
        position: "absolute",
        left: margen.lados,
        right: margen.lados,
        bottom: 12,
        flexDirection: "row",
        alignItems: "center",
        borderTopWidth: 0.6,
        borderTopColor: p.inst,
        paddingTop: 3,
      }}
    >
      <Text style={t({ fontSize: 5.6, color: p.tinta, flexGrow: 1, flexShrink: 1, flexBasis: 0 })}>
        {texto}
      </Text>
      {m.leyenda ? (
        <Text style={t({ fontSize: 5.6, color: p.rojo, fontWeight: PESO.semi, marginLeft: 10 })}>
          {m.leyenda}
        </Text>
      ) : null}
      {senas ? <View style={{ flexDirection: "row", marginLeft: 10 }}>{senas}</View> : null}
      {hoja ? (
        <Text style={t({ fontSize: 5.6, color: p.inst, fontWeight: PESO.semi, marginLeft: 10 })}>
          {`Argus · Hoja ${hoja.i} de ${hoja.n}`}
        </Text>
      ) : (
        // Sin `lineHeight`: con él, react-pdf no dibuja un texto con `render` (ni su bloque fijo).
        <Text
          style={{
            fontFamily: FUENTE,
            fontSize: 5.6,
            color: p.inst,
            fontWeight: PESO.semi,
            marginLeft: 10,
          }}
          render={({ pageNumber, totalPages }) => `Argus · Hoja ${pageNumber} de ${totalPages}`}
        />
      )}
    </View>
  );
}

type Marca = "ok" | "sol" | "no";
function MarcaMaterial({ tipo, p }: { tipo: Marca; p: Paleta }) {
  const lado = 4.6;
  const base: Estilo = { width: lado, height: lado, marginRight: 2 };
  if (tipo === "ok") return <View style={{ ...base, backgroundColor: p.okMarca }} />;
  if (tipo === "sol")
    return <View style={{ ...base, backgroundColor: p.solMarca, borderRadius: lado / 2 }} />;
  return (
    <View style={{ ...base, backgroundColor: p.rojo, transform: "rotate(45deg) scale(0.85)" }} />
  );
}
const MARCA: Record<NonNullable<RenglonHoja["material"]>["estado"], Marca> = {
  confirmado: "ok",
  solicitado: "sol",
  sin_existencia: "no",
};

function TipoSangreTexto({ s, p, tam }: { s: Sangre; p: Paleta; tam: number }) {
  if (s.tipo === "sin_tipificar") return <Text style={t({ fontSize: tam })}>sin tipificar</Text>;
  return esRhNegativo(s.tipo) ? (
    <Text
      style={t({ fontSize: tam, fontWeight: PESO.semi, color: "#FFFFFF", backgroundColor: p.rojo })}
    >
      {` ${tipoVisible(s.tipo)} `}
    </Text>
  ) : (
    <Text style={t({ fontSize: tam, fontWeight: PESO.semi, color: p.rojo })}>
      {tipoVisible(s.tipo)}
    </Text>
  );
}

function SenasMaterial({ p }: { p: Paleta }) {
  const una = (m: Marca, texto: string) => (
    <View key={texto} style={{ flexDirection: "row", alignItems: "center", marginLeft: 6 }}>
      <MarcaMaterial tipo={m} p={p} />
      <Text style={t({ fontSize: 5.6 })}>{texto}</Text>
    </View>
  );
  return (
    <>
      {una("ok", "Confirmado")}
      {una("sol", "Solicitado")}
      {una("no", "Sin existencia")}
      <View style={{ flexDirection: "row", alignItems: "center", marginLeft: 6 }}>
        <Text
          style={t({
            fontSize: 5.6,
            fontWeight: PESO.semi,
            color: "#FFFFFF",
            backgroundColor: p.rojo,
          })}
        >
          {" O− "}
        </Text>
        <Text style={t({ fontSize: 5.6, marginLeft: 2 })}>Rh negativo</Text>
      </View>
    </>
  );
}

// ── Hoja del día ────────────────────────────────────────────────────────────────────────────────

/** Columnas de la hoja del día (maqueta: anchos en % del ancho útil). */
export const COLUMNAS_HOJA_DIA = [
  { clave: "hora", titulo: "Hora", ancho: 5.2, centro: true },
  { clave: "paciente", titulo: "Paciente", ancho: 12.4 },
  { clave: "nss", titulo: "NSS y agregado", ancho: 8.6, centro: true },
  { clave: "origen", titulo: "Cama u origen", ancho: 7.2, centro: true },
  { clave: "diagnostico", titulo: "Diagnóstico", ancho: 13.6 },
  { clave: "cirugia", titulo: "Cirugía", ancho: 15 },
  { clave: "cirujano", titulo: "Cirujano", ancho: 10.4 },
  { clave: "material", titulo: "Material", ancho: 11.8 },
  { clave: "sangre", titulo: "Sangre", ancho: 6.2, centro: true },
  { clave: "avisos", titulo: "Avisos", ancho: 9.6 },
] as const;

export interface GrupoHojaDelDia {
  sala: string;
  turno: TurnoQuirurgico | null;
  /** «Sala 1 · Turno matutino». */
  titulo: string;
  /** «08:00–14:00» o «sin cirugías». */
  detalle: string;
  filas: RenglonHoja[];
}

/** Por sala (en su orden) y turno (los tres; «Fuera de turno» solo si hay). */
export function gruposHojaDelDia(h: HojaDelDia): GrupoHojaDelDia[] {
  const salas = [...h.salas].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  for (const c of h.cirugias)
    if (!salas.some((s) => s.id === c.salaId))
      salas.push({ id: c.salaId, nombre: c.sala, orden: c.salaOrden });
  const grupos: GrupoHojaDelDia[] = [];
  for (const s of salas) {
    const deSala = h.cirugias.filter((c) => c.salaId === s.id);
    const fuera = deSala.filter((c) => c.turno === null);
    if (fuera.length)
      grupos.push({
        sala: s.nombre,
        turno: null,
        titulo: `${s.nombre} · Fuera de turno`,
        detalle: "",
        filas: fuera,
      });
    for (const tu of h.turnos) {
      const filas = deSala.filter((c) => c.turno === tu.turno);
      grupos.push({
        sala: s.nombre,
        turno: tu.turno,
        titulo: `${s.nombre} · Turno ${NOMBRE_TURNO[tu.turno].toLowerCase()}`,
        detalle: `${tu.inicio}–${tu.fin}${filas.length ? "" : " · sin cirugías"}`,
        filas,
      });
    }
  }
  return grupos;
}

/** Los campos de la cabecera de la hoja del día. */
export function camposHojaDelDia(h: HojaDelDia): [string, string][] {
  const n = h.cirugias.length;
  const piso = h.cirugias.filter((c) => c.origen === "piso").length;
  const conMaterial = h.cirugias.filter((c) => c.material).length;
  const confirmado = h.cirugias.filter((c) => c.material?.estado === "confirmado").length;
  const salas = [...new Set(h.cirugias.map((c) => c.sala))];
  return [
    ["Fecha", fechaNumerica(h.fecha)],
    ["Salas", salas.length ? salas.join(", ") : "—"],
    ["Cirugías", String(n)],
    ["Piso / externa", `${piso} / ${n - piso}`],
    ["Material confirmado", `${confirmado} de ${conMaterial}`],
    ["Con sangre", String(h.cirugias.filter((c) => c.sangre).length)],
    ["Programación", h.publicacion ? `Publicada · v${h.publicacion.version}` : "Tentativa"],
  ];
}

/** El pie de la hoja del día. */
export function pieHojaDelDia(h: HojaDelDia, zona: string): string {
  const pub = h.publicacion
    ? `Publicada el ${momentoCorto(h.publicacion.publicadaEn, zona)}${h.publicacion.publicadaPor ? ` por ${h.publicacion.publicadaPor}` : ""}`
    : "Tentativa: aún no se publica";
  return [
    "Hoja del día",
    fechaLarga(h.fecha),
    pub,
    `Generada el ${momentoNumerico(h.generadaEn, zona)} (hora local)`,
  ].join(" · ");
}

function Celda({
  ancho,
  centro,
  children,
  p,
  fondo,
}: {
  ancho: number;
  centro?: boolean;
  children: ReactNode;
  p: Paleta;
  fondo?: string;
}) {
  return (
    <View
      style={{
        width: `${ancho}%`,
        borderRightWidth: REJ,
        borderBottomWidth: REJ,
        borderColor: p.rejilla,
        paddingVertical: 3,
        paddingHorizontal: 3.5,
        alignItems: centro ? "center" : "flex-start",
        backgroundColor: fondo,
      }}
    >
      {children}
    </View>
  );
}

const TD = 7.8;
const SEC = 6.5;

function RenglonDia({
  r,
  cambio,
  p,
}: {
  r: RenglonHoja;
  cambio: CambioTrasPublicar | null;
  p: Paleta;
}) {
  const fondo = cambio ? p.cambio : undefined;
  const [hora, paciente, nss, origen, diagnostico, cirugia, cirujano, material, sangre, avisos] =
    COLUMNAS_HOJA_DIA;
  const sec = (x: string, extra?: Estilo) => (
    <Text style={t({ fontSize: SEC, color: p.sec, marginTop: 0.6, ...extra })}>{x}</Text>
  );
  const av = avisosDe(r, cambio);
  return (
    <View
      style={{ flexDirection: "row", borderLeftWidth: REJ, borderColor: p.rejilla }}
      wrap={false}
    >
      <Celda ancho={hora.ancho} centro p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD, fontWeight: PESO.semi })}>{r.horaInicio}</Text>
        {sec(`a ${r.horaFin}`)}
      </Celda>
      <Celda ancho={paciente.ancho} p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD, fontWeight: PESO.semi })}>{r.paciente}</Text>
        {edadYSexo(r) ? sec(edadYSexo(r)) : null}
      </Celda>
      <Celda ancho={nss.ancho} centro p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD })}>{r.nss || "—"}</Text>
        {r.agregado ? sec(r.agregado) : null}
      </Celda>
      <Celda ancho={origen.ancho} centro p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD })}>
          {r.origen === "piso" ? `Cama ${r.cama ?? ""}`.trim() : "Consulta externa"}
        </Text>
      </Celda>
      <Celda ancho={diagnostico.ancho} p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD })}>{r.diagnostico || "—"}</Text>
        {r.diagnosticoCie10 ? sec(`CIE-10 ${r.diagnosticoCie10}`) : null}
      </Celda>
      <Celda ancho={cirugia.ancho} p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD })}>{r.procedimiento || "—"}</Text>
        {r.procedimientoCie9 ? sec(`CIE-9 ${r.procedimientoCie9}`) : null}
      </Celda>
      <Celda ancho={cirujano.ancho} p={p} fondo={fondo}>
        <Text style={t({ fontSize: TD })}>{r.cirujano || "—"}</Text>
      </Celda>
      <Celda ancho={material.ancho} p={p} fondo={fondo}>
        {r.material ? (
          <>
            <Text style={t({ fontSize: TD, fontWeight: PESO.semi })}>{r.material.nombre}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 0.6 }}>
              <MarcaMaterial tipo={MARCA[r.material.estado]} p={p} />
              <Text
                style={t({
                  fontSize: SEC,
                  fontWeight: PESO.semi,
                  color:
                    r.material.estado === "confirmado"
                      ? p.ok
                      : r.material.estado === "solicitado"
                        ? p.sol
                        : p.rojo,
                })}
              >
                {textoMaterial(r.material.estado)}
              </Text>
            </View>
          </>
        ) : (
          sec("Sin material", { marginTop: 0 })
        )}
      </Celda>
      <Celda ancho={sangre.ancho} centro p={p} fondo={fondo}>
        {r.sangre ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center" }}>
            <Text style={t({ fontSize: TD })}>{`${r.sangre.paquetes} PG · `}</Text>
            <TipoSangreTexto s={r.sangre} p={p} tam={TD} />
          </View>
        ) : (
          <Text style={t({ fontSize: TD })}>—</Text>
        )}
      </Celda>
      <Celda ancho={avisos.ancho} p={p} fondo={fondo}>
        {av.length ? (
          av.map((a) => (
            <Text
              key={a.texto}
              style={t({
                fontSize: TD,
                ...(a.alerta ? { color: p.rojo, fontWeight: PESO.semi } : {}),
              })}
            >
              {a.texto}
            </Text>
          ))
        ) : (
          <Text style={t({ fontSize: TD })}>—</Text>
        )}
      </Celda>
    </View>
  );
}

function EncabezadoTabla({ p }: { p: Paleta }) {
  return (
    <View fixed style={{ flexDirection: "row", backgroundColor: p.inst }}>
      {COLUMNAS_HOJA_DIA.map((c, i) => (
        <View
          key={c.clave}
          style={{
            width: `${c.ancho}%`,
            paddingVertical: 3,
            paddingHorizontal: 3.5,
            borderLeftWidth: REJ,
            borderColor: i === 0 ? p.inst : p.divisor,
            justifyContent: "center",
            alignItems: "centro" in c && c.centro ? "center" : "flex-start",
          }}
        >
          <Text
            style={t({ fontSize: 6.9, fontWeight: PESO.semi, color: "#FFFFFF", lineHeight: 1.15 })}
          >
            {c.titulo}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function PlantillaHojaDelDia({
  hoja,
  membrete,
}: {
  hoja: HojaDelDia;
  membrete: MembreteQuirofano;
}) {
  const p = paletaQuirofano(membrete.color);
  const cambios = new Map(hoja.cambios.map((c) => [c.cirugiaId, c]));
  const grupos = gruposHojaDelDia(hoja);
  return (
    <Document
      title={`Hoja del día · ${fechaLarga(hoja.fecha)}`}
      subject={[membrete.servicio, membrete.unidad].join(" · ")}
      creator="Argus"
      producer="Argus"
      language="es-MX"
    >
      <Page
        size="LETTER"
        orientation="landscape"
        style={{
          fontFamily: FUENTE,
          color: p.tinta,
          backgroundColor: "#FFFFFF",
          paddingTop: MARGEN_HZ.arriba,
          paddingBottom: MARGEN_HZ.abajo,
          paddingHorizontal: MARGEN_HZ.lados,
        }}
      >
        <View fixed>
          <Cabecera
            m={membrete}
            p={p}
            documento="Hoja del día"
            campos={camposHojaDelDia(hoja)}
            vertical={false}
          />
        </View>
        {hoja.festivo ? (
          <Text style={t({ fontSize: 7, fontWeight: PESO.semi, color: p.sol, marginBottom: 3 })}>
            {`Día festivo: ${hoja.festivo}`}
          </Text>
        ) : null}
        <View>
          <EncabezadoTabla p={p} />
          {grupos.map((g) => (
            <View key={g.titulo}>
              <View
                minPresenceAhead={g.filas.length ? 24 : 0}
                wrap={false}
                style={{
                  flexDirection: "row",
                  alignItems: "baseline",
                  backgroundColor: p.clara,
                  borderLeftWidth: REJ,
                  borderRightWidth: REJ,
                  borderBottomWidth: REJ,
                  borderColor: p.rejilla,
                  paddingVertical: 2.4,
                  paddingHorizontal: 4,
                }}
              >
                <Text style={t({ fontSize: 7.2, fontWeight: PESO.semi, color: p.inst })}>
                  {g.titulo}
                </Text>
                {g.detalle ? (
                  <Text
                    style={t({ fontSize: 6, fontWeight: PESO.medio, color: p.sec, marginLeft: 4 })}
                  >
                    {g.detalle}
                  </Text>
                ) : null}
              </View>
              {g.filas.map((r) => (
                <RenglonDia key={r.id} r={r} cambio={cambios.get(r.cirugiaId) ?? null} p={p} />
              ))}
            </View>
          ))}
          {!hoja.cirugias.length ? (
            <Text style={t({ fontSize: 8, color: p.sec, marginTop: 6 })}>
              No hay cirugías programadas este día.
            </Text>
          ) : null}
        </View>
        <Pie
          m={membrete}
          p={p}
          texto={pieHojaDelDia(hoja, membrete.zona)}
          senas={<SenasMaterial p={p} />}
          margen={MARGEN_HZ}
        />
      </Page>
    </Document>
  );
}

// ── Hoja quirúrgica ─────────────────────────────────────────────────────────────────────────────

function Barra({ p, children, detalle }: { p: Paleta; children: string; detalle?: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: p.inst,
        paddingVertical: 2.4,
        paddingHorizontal: 6,
        marginTop: 8,
      }}
    >
      <Text style={t({ fontSize: 7.4, fontWeight: PESO.semi, color: "#FFFFFF", flexGrow: 1 })}>
        {children}
      </Text>
      {detalle ? (
        <Text style={t({ fontSize: 6.4, fontWeight: PESO.medio, color: "#FFFFFF" })}>
          {detalle}
        </Text>
      ) : null}
    </View>
  );
}

/** Un campo de la rejilla: rótulo verde claro y su valor. `ancho` en % de la fila. */
function Campo({
  p,
  rotulo,
  ancho,
  children,
}: {
  p: Paleta;
  rotulo: string;
  ancho: number;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        width: `${ancho}%`,
        borderRightWidth: REJ,
        borderBottomWidth: REJ,
        borderColor: p.rejilla,
      }}
    >
      <Text
        style={t({
          fontSize: 5.8,
          fontWeight: PESO.semi,
          color: p.inst,
          backgroundColor: p.clara,
          paddingVertical: 1.4,
          paddingHorizontal: 4,
        })}
      >
        {rotulo}
      </Text>
      <View style={{ paddingTop: 2.6, paddingBottom: 3, paddingHorizontal: 4, minHeight: 14 }}>
        {children}
      </View>
    </View>
  );
}

function Rejilla({ p, children }: { p: Paleta; children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        borderLeftWidth: REJ,
        borderTopWidth: REJ,
        borderColor: p.rejilla,
      }}
    >
      {children}
    </View>
  );
}

const V = (x: string, extra?: Estilo) => <Text style={t({ fontSize: 8.4, ...extra })}>{x}</Text>;
const VMED = { fontSize: 9.6, fontWeight: PESO.semi } as const;

function Clave({ p, children }: { p: Paleta; children: string }) {
  return (
    <Text
      style={t({
        fontSize: 5.8,
        fontWeight: PESO.semi,
        color: p.sec,
        borderWidth: REJ,
        borderColor: p.rejilla,
        paddingHorizontal: 1.6,
      })}
    >
      {children}
    </Text>
  );
}

/** La marca de la hoja reimpresa (cambió después de publicar) o agregada después. */
export function marcaReimpresa(c: CambioTrasPublicar | null): string | null {
  if (!c || c.tipo === "quitada") return null;
  if (c.tipo === "nueva") return "Se agregó después de publicar · sustituye a la lista anterior";
  const antes = antesDe(c);
  return `Reimpresa · cambió después de publicar${antes ? ` (antes ${antes})` : ""} · sustituye a la anterior`;
}

/** «Turno matutino, primera hora · 08:00» (de «11 de diciembre, turno matutino, primera hora»). */
export function turnoYHora(r: RenglonHoja): string {
  const sinFecha = r.nombre.replace(/^\d{1,2} de [a-záéíóú]+, /i, "");
  const base = sinFecha ? mayuscula(sinFecha) : r.turno ? `Turno ${r.turno}` : "Fuera de turno";
  return base.includes(r.horaInicio) ? base : `${base} · ${r.horaInicio}`;
}

function UnaHojaQuirurgica({
  h,
  i,
  n,
  membrete,
  origen,
  p,
}: {
  h: HojaQuirurgica;
  i: number;
  n: number;
  membrete: MembreteQuirofano;
  origen: string;
  p: Paleta;
}) {
  const marca = marcaReimpresa(h.cambio);
  const av = avisosDe(h, h.cambio);
  const notas = [...av.map((a) => a.texto), h.notas].filter((x): x is string => !!x);
  return (
    <Page
      size="LETTER"
      orientation="portrait"
      style={{
        fontFamily: FUENTE,
        color: p.tinta,
        backgroundColor: "#FFFFFF",
        paddingTop: MARGEN_V.arriba,
        paddingBottom: MARGEN_V.abajo,
        paddingHorizontal: MARGEN_V.lados,
      }}
    >
      <Cabecera
        m={membrete}
        p={p}
        documento="Hoja quirúrgica"
        campos={[
          ["Fecha", fechaNumerica(h.fecha)],
          ["Sala", h.sala],
          ["Hora", h.horaInicio],
          ["Folio", h.folioTexto ?? "—"],
        ]}
        vertical
      />
      {marca ? (
        <Text
          style={t({
            alignSelf: "flex-start",
            fontSize: 6.4,
            fontWeight: PESO.semi,
            color: p.sol,
            backgroundColor: p.cambio,
            borderWidth: 0.5,
            borderColor: p.solMarca,
            paddingHorizontal: 4,
            paddingVertical: 1,
            marginTop: 2,
          })}
        >
          {marca}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row" }}>
        <View style={{ flexGrow: 1, flexBasis: 0, marginRight: 8 }}>
          <Barra p={p}>Paciente</Barra>
          <Rejilla p={p}>
            <Campo p={p} rotulo="Nombre" ancho={100}>
              {V(h.paciente, { fontSize: 12.5, fontWeight: PESO.semi })}
            </Campo>
            <Campo p={p} rotulo="NSS" ancho={25}>
              {V(h.nss || "—", VMED)}
            </Campo>
            <Campo p={p} rotulo="Agregado" ancho={25}>
              {V(h.agregado || "—", VMED)}
            </Campo>
            <Campo p={p} rotulo="Edad y sexo" ancho={25}>
              {V(edadYSexo(h) || "—")}
            </Campo>
            <Campo p={p} rotulo="Cama u origen" ancho={25}>
              {V(h.origen === "piso" ? `Cama ${h.cama ?? ""}`.trim() : "Consulta externa")}
            </Campo>
          </Rejilla>
          <Barra p={p}>Cirugía planeada</Barra>
          <Rejilla p={p}>
            <Campo p={p} rotulo="Diagnóstico preoperatorio" ancho={100}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
                {V(h.diagnostico || "—", { marginRight: 3 })}
                {h.diagnosticoCie10 ? <Clave p={p}>{`CIE-10 ${h.diagnosticoCie10}`}</Clave> : null}
              </View>
            </Campo>
            <Campo p={p} rotulo="Cirugía planeada" ancho={100}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
                {V(h.procedimiento || "—", { fontWeight: PESO.semi, marginRight: 3 })}
                {h.procedimientoCie9 ? <Clave p={p}>{`CIE-9 ${h.procedimientoCie9}`}</Clave> : null}
              </View>
            </Campo>
            <Campo p={p} rotulo="Fecha" ancho={50}>
              {V(fechaLarga(h.fecha))}
            </Campo>
            <Campo p={p} rotulo="Turno y hora" ancho={50}>
              {V(turnoYHora(h))}
            </Campo>
            <Campo p={p} rotulo="Tiempo estimado" ancho={50}>
              {V(duracionLarga(h.duracionMin))}
            </Campo>
            <Campo p={p} rotulo={h.origen === "piso" ? "Hospitalizado" : "Envió"} ancho={50}>
              {V(
                h.origen === "piso"
                  ? `Piso · cama ${h.cama ?? "—"}`
                  : (h.mandadaPor ?? "Consulta externa"),
              )}
            </Campo>
          </Rejilla>
        </View>
        <View
          style={{
            width: 150,
            marginTop: 8,
            borderWidth: 0.8,
            borderColor: p.inst,
            borderRadius: 4,
            paddingTop: 7,
            paddingHorizontal: 7,
            paddingBottom: 6,
            alignItems: "center",
          }}
        >
          <CodigoQR valor={urlDeCierre(origen, h.token)} tamano={112} nivel="M" />
          <Text
            style={t({
              fontSize: 7.6,
              fontWeight: PESO.semi,
              color: p.inst,
              textAlign: "center",
              marginTop: 4,
              lineHeight: 1.2,
            })}
          >
            Escanea para registrar cómo terminó la cirugía
          </Text>
          <Text style={t({ fontSize: 5.8, color: p.sec, textAlign: "center", marginTop: 2 })}>
            Abre el cierre de esta cirugía en el teléfono. Deja de servir al cerrarse.
          </Text>
          <View
            style={{
              alignSelf: "stretch",
              borderTopWidth: REJ,
              borderColor: p.rejilla,
              marginVertical: 5,
            }}
          />
          {h.folioTexto ? (
            <>
              <CodigoBarras valor={h.folioTexto} alto={26} anchoMaximo={132} mostrarTexto={false} />
              <Text
                style={t({
                  fontSize: 6.4,
                  fontWeight: PESO.semi,
                  letterSpacing: 0.4,
                  marginTop: 2,
                })}
              >
                {h.folioTexto}
              </Text>
            </>
          ) : null}
          <Text style={t({ fontSize: 5.8, color: p.sec, textAlign: "center", marginTop: 1 })}>
            Hoja de consumo de enfermería
          </Text>
        </View>
      </View>
      <Barra p={p}>Equipo y anestesia</Barra>
      <Rejilla p={p}>
        <Campo p={p} rotulo="Cirujano" ancho={100 / 3}>
          {V(h.cirujano || "—", { fontWeight: PESO.semi })}
          {h.cirujanoMatricula ? (
            <Text
              style={t({ fontSize: 6.8, color: p.sec, marginTop: 0.6 })}
            >{`Matrícula ${h.cirujanoMatricula}`}</Text>
          ) : null}
        </Campo>
        <Campo p={p} rotulo="Ayudante" ancho={100 / 3}>
          {V("Residente de guardia")}
        </Campo>
        <Campo p={p} rotulo="Anestesia" ancho={100 / 3}>
          {V("A criterio de Anestesiología")}
        </Campo>
      </Rejilla>
      <Barra p={p}>Sangre</Barra>
      <Rejilla p={p}>
        <Campo p={p} rotulo="Paquetes globulares" ancho={25}>
          {V(h.sangre ? String(h.sangre.paquetes) : "No se solicitan", VMED)}
        </Campo>
        <Campo p={p} rotulo="Grupo y Rh" ancho={25}>
          {h.sangre ? <TipoSangreTexto s={h.sangre} p={p} tam={9.6} /> : V("—", VMED)}
        </Campo>
        <Campo p={p} rotulo="Disponible en quirófano" ancho={25}>
          {V(h.sangre ? `${h.sangre.paquetes} PG cruzados` : "—")}
        </Campo>
        <Campo p={p} rotulo="Reserva" ancho={25}>
          {V(h.sangre ? "Banco de sangre" : "—")}
        </Campo>
      </Rejilla>
      <Barra p={p} detalle={h.material?.nombre}>
        Material de osteosíntesis
      </Barra>
      <View
        style={{
          borderWidth: REJ,
          borderTopWidth: 0,
          borderColor: p.rejilla,
          paddingVertical: 3,
          paddingHorizontal: 4,
        }}
      >
        {h.material ? (
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
            <Text style={t({ fontSize: 7.4, fontWeight: PESO.semi, marginRight: 4 })}>
              {h.material.nombre}
            </Text>
            <MarcaMaterial tipo={MARCA[h.material.estado]} p={p} />
            <Text style={t({ fontSize: 7.4 })}>
              {`${textoMaterial(h.material.estado).toLowerCase()} · el consumo se registra con el código de barras de esta hoja.`}
            </Text>
          </View>
        ) : (
          <Text style={t({ fontSize: 7.4 })}>Sin material de osteosíntesis.</Text>
        )}
      </View>
      <Barra p={p}>Avisos y notas para quirófano</Barra>
      <View
        style={{
          borderWidth: REJ,
          borderTopWidth: 0,
          borderColor: p.rejilla,
          paddingVertical: 3,
          paddingHorizontal: 4,
        }}
      >
        {notas.length ? (
          notas.map((x, k) => (
            <Text
              key={k}
              style={t({
                fontSize: 7.4,
                lineHeight: 1.35,
                ...(k < av.length && av[k].alerta ? { color: p.rojo, fontWeight: PESO.semi } : {}),
              })}
            >
              {x}
            </Text>
          ))
        ) : (
          <Text style={t({ fontSize: 7.4 })}>—</Text>
        )}
      </View>
      <View
        style={{
          position: "absolute",
          left: MARGEN_V.lados,
          right: MARGEN_V.lados,
          bottom: 44,
          flexDirection: "row",
        }}
      >
        {[
          [h.cirujano || " ", "Cirujano · matrícula y firma"],
          [" ", "Anestesiología · nombre y firma"],
          [" ", "Enfermería quirúrgica · nombre y firma"],
          [" ", "Jefe de servicio · firma"],
        ].map(([nombre, rol], k) => (
          <View
            key={rol}
            style={{
              flexGrow: 1,
              flexBasis: 0,
              marginLeft: k ? 14 : 0,
              borderTopWidth: 0.6,
              borderTopColor: p.tinta,
              paddingTop: 2.5,
              alignItems: "center",
            }}
          >
            <Text style={t({ fontSize: 6.8, fontWeight: PESO.semi, textAlign: "center" })}>
              {nombre}
            </Text>
            <Text style={t({ fontSize: 6.4, textAlign: "center" })}>{rol}</Text>
          </View>
        ))}
      </View>
      <Pie
        m={membrete}
        p={p}
        texto={`Hoja quirúrgica · ${h.paciente} · Se anexa al expediente en quirófano`}
        margen={MARGEN_V}
        hoja={{ i, n }}
      />
    </Page>
  );
}

export function PlantillaHojasQuirurgicas({
  hojas,
  membrete,
  origen,
}: {
  hojas: HojasQuirurgicas;
  membrete: MembreteQuirofano;
  /** Origen público de la app (el QR lleva `<origen>/q/<token>`). */
  origen: string;
}) {
  const p = paletaQuirofano(membrete.color);
  return (
    <Document
      title={`Hojas quirúrgicas · ${fechaLarga(hojas.fecha)}`}
      subject={[membrete.servicio, membrete.unidad].join(" · ")}
      creator="Argus"
      producer="Argus"
      language="es-MX"
    >
      {hojas.hojas.map((h, k) => (
        <UnaHojaQuirurgica
          key={h.id}
          h={h}
          i={k + 1}
          n={hojas.hojas.length}
          membrete={membrete}
          origen={origen}
          p={p}
        />
      ))}
    </Document>
  );
}
