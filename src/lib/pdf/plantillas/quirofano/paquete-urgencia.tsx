import type { ReactNode } from "react";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import { paredEnZona } from "@/lib/dominio/fechas";
import { MARCA } from "@/lib/marca";
import { CodigoBarras } from "../../CodigoBarras";
import { CodigoQR } from "../../CodigoQR";
import { FUENTE, PESO, prepararTipografia, TABULAR } from "../../tipografia";
import { COLOR_CABECERA_CENSO } from "../censo-estilos";

prepararTipografia();

/**
 * Paquete de la cirugía de urgencia (quirofano-dia.md §2 y §5; origen/dia-de-quirofano.md §3, §6 y
 * §8; maqueta aprobada `quirofano-dia-y-hojas.html`, `hojaQx`/`hojaLab`/`hojaBanco`). Una hoja por
 * página, carta vertical, con la estética del censo impreso (cabecera con el logo y la identidad de
 * la unidad, barras verdes, rejilla gris, pie con la línea del color de la unidad):
 *
 *  1. Solicitud quirúrgica de urgencia: lleva el QR para registrar cómo terminó la cirugía y el
 *     código de barras del folio (hoja de consumo de enfermería).
 *  2. Laboratorios de urgencia: biometría hemática y tiempos marcados, con renglones en blanco.
 *  3. Solicitud al banco de sangre, con su tabla de cruce (solo si se piden paquetes): con esa misma
 *     hoja el banco hace las pruebas cruzadas; no hay hoja aparte.
 *
 * Sin sangre son dos hojas. Es un registro: la hoja oficial sale del sistema institucional. Sin
 * recuadro de «Anotaciones en quirófano» en la solicitud (Ángel, 11-dic, para la hoja quirúrgica).
 * Todo cabe en su hoja: los textos largos se recortan a un tope (las pruebas lo comprueban).
 */

export interface DatosPaqueteUrgencia {
  identidad: {
    /** Hasta tres renglones de la institución (identidad de la unidad, 0390). */
    instituciones: string[];
    unidad: string;
    servicio: string;
    logo: string | null;
    logoSecundario: string | null;
  };
  /** «UR-261210-01». */
  folio: string;
  /** URL del cierre con su token (`/q/<token>`); null si la cirugía ya se cerró. */
  urlCierre: string | null;
  /** Cuándo entró la urgencia y la zona de la unidad. */
  entradaEn: Date;
  zona: string | null;
  /** «Guardia del miércoles 9 de diciembre». */
  guardiaTexto: string;
  /** «Fractura expuesta». */
  motivo: string;
  paciente: {
    nombre: string;
    nss: string | null;
    agregado: string | null;
    edad: number | null;
    sexo: "F" | "M" | null;
    cama: string | null;
    provisional: boolean;
  };
  diagnostico: { cie10: string | null; texto: string | null };
  procedimiento: { cie9: string | null; texto: string | null };
  cirujano: { nombre: string; matricula: string | null } | null;
  /** Quién la registró («Dra. … (R4)»). */
  solicito: string;
  sangre: { paquetes: number; tipo: string } | null;
  /** Material de osteosíntesis pedido (texto), o null. */
  material: string | null;
  /** «DATOS DE PRUEBA» mientras la plataforma solo tenga datos ficticios. */
  leyenda: string | null;
  generadoEn: Date;
}

// ── Papel y colores (fijos: es papel; los de la maqueta) ───────────────────────────────────────
export const HOJA = { ancho: 612, alto: 792 } as const;
const MARGEN = { arriba: 16, lados: 18 } as const;
const C = {
  inst: COLOR_CABECERA_CENSO,
  clara: "#E4EAE8",
  rejilla: "#8A8E94",
  renglon: "#C5C8CD",
  sec: "#4A4F57",
  rojo: "#C00000",
  tinta: "#111111",
  sobreVerde: "#6F8F83",
} as const;
const R = 0.35; // grosor de la rejilla
const LH = 1.25;

const t = (x: Style): Style => ({ fontFamily: FUENTE, lineHeight: LH, color: C.tinta, ...x });

/** Recorta un texto a un tope (con «…») para que nunca empuje la hoja a otra página. */
export function tope(texto: string | null | undefined, maximo: number): string {
  const limpio = (texto ?? "").replace(/\s+/g, " ").trim();
  return limpio.length > maximo ? `${limpio.slice(0, maximo - 1).trimEnd()}…` : limpio;
}

/** «O-» → «O−»; sin tipificar → «Sin tipificar». */
export function tipoImpreso(tipo: string | null | undefined): string {
  if (!tipo || tipo === "sin_tipificar") return "Sin tipificar";
  return tipo.replace("-", "−");
}
const rhNegativo = (tipo: string | null | undefined) => !!tipo && /-$/.test(tipo);

function fechaCorta(instante: Date, zona: string | null): string {
  const p = paredEnZona(instante, zona);
  return `${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)}`;
}
function hora(instante: Date, zona: string | null): string {
  return paredEnZona(instante, zona).slice(11, 16);
}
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
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
function fechaLarga(instante: Date, zona: string | null): string {
  const p = paredEnZona(instante, zona);
  const [a, m, d] = [Number(p.slice(0, 4)), Number(p.slice(5, 7)), Number(p.slice(8, 10))];
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${d} de ${MESES[m - 1]} de ${a}`;
}

const SEXO = { F: "Femenino", M: "Masculino" } as const;
function edadYSexo(p: DatosPaqueteUrgencia["paciente"]): string {
  const e = p.edad !== null ? `${p.edad} años` : "Edad: ____";
  return p.sexo ? `${e} · ${SEXO[p.sexo]}` : e;
}
const nssImpreso = (p: DatosPaqueteUrgencia["paciente"]) => p.nss ?? "Sin NSS por ahora";

// ── Piezas ─────────────────────────────────────────────────────────────────────────────────────
function Logo({ src }: { src: string | null }) {
  if (!src) return null;
  return (
    <View style={{ width: 38, height: 38, marginRight: 7, justifyContent: "center" }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt */}
      <Image src={src} style={{ width: 38, height: 38, objectFit: "contain" }} />
    </View>
  );
}

function Cabecera({
  d,
  documento,
  campos,
}: {
  d: DatosPaqueteUrgencia;
  documento: string;
  campos: [string, string][];
}) {
  const i = d.identidad;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 40, marginBottom: 6 }}>
      <Logo src={i.logo} />
      <View style={{ flexGrow: 1, flexBasis: 0, justifyContent: "center", paddingRight: 8 }}>
        {i.instituciones.slice(0, 2).map((x, k) => (
          <Text
            key={k}
            style={t({
              fontSize: 5.8,
              fontWeight: PESO.semi,
              letterSpacing: 0.3,
              color: C.sec,
              textTransform: "uppercase",
            })}
          >
            {tope(x, 90)}
          </Text>
        ))}
        <Text style={t({ fontSize: 11, fontWeight: PESO.semi, color: C.inst, lineHeight: 1.1 })}>
          {tope(i.unidad, 70)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 1.2 }}>
          <Text style={t({ fontSize: 6.8 })}>
            <Text style={{ fontWeight: PESO.semi }}>{tope(i.servicio, 50)}</Text>
            {` · ${documento}`}
          </Text>
          {d.leyenda ? (
            <Text
              style={t({
                fontSize: 5.6,
                fontWeight: PESO.semi,
                color: "#FFFFFF",
                backgroundColor: C.rojo,
                paddingHorizontal: 3,
                paddingVertical: 0.6,
                marginLeft: 4,
              })}
            >
              {d.leyenda}
            </Text>
          ) : null}
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          borderWidth: R,
          borderRightWidth: 0,
          borderColor: C.rejilla,
        }}
      >
        {campos.map(([rotulo, valor]) => (
          <View
            key={rotulo}
            style={{ minWidth: 46, borderRightWidth: R, borderRightColor: C.rejilla }}
          >
            <Text
              style={t({
                fontSize: 5.4,
                fontWeight: PESO.semi,
                color: "#FFFFFF",
                backgroundColor: C.inst,
                textAlign: "center",
                paddingVertical: 1.4,
                paddingHorizontal: 2,
              })}
            >
              {rotulo}
            </Text>
            <Text
              style={t({
                fontSize: 6.8,
                textAlign: "center",
                paddingVertical: 1.6,
                paddingHorizontal: 5,
                ...TABULAR,
              })}
            >
              {valor}
            </Text>
          </View>
        ))}
      </View>
      {i.logoSecundario ? (
        <View style={{ marginLeft: 7 }}>
          <Logo src={i.logoSecundario} />
        </View>
      ) : null}
    </View>
  );
}

function Barra({ titulo, nota }: { titulo: string; nota?: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: C.inst,
        paddingVertical: 2.4,
        paddingHorizontal: 6,
        marginTop: 8,
      }}
      wrap={false}
    >
      <Text style={t({ fontSize: 7.4, fontWeight: PESO.semi, color: "#FFFFFF", flexGrow: 1 })}>
        {titulo}
      </Text>
      {nota ? <Text style={t({ fontSize: 6.4, color: "#FFFFFF" })}>{nota}</Text> : null}
    </View>
  );
}

interface CampoRejilla {
  rotulo: string;
  valor: ReactNode;
  /** Columnas que ocupa. */
  span?: number;
  tamano?: "normal" | "md" | "grande";
}

function Rejilla({ columnas, campos }: { columnas: number; campos: CampoRejilla[] }) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        borderLeftWidth: R,
        borderTopWidth: R,
        borderColor: C.rejilla,
      }}
    >
      {campos.map((c, k) => (
        <View
          key={k}
          style={{
            width: `${((c.span ?? 1) / columnas) * 100}%`,
            borderRightWidth: R,
            borderBottomWidth: R,
            borderColor: C.rejilla,
          }}
        >
          <Text
            style={t({
              fontSize: 5.8,
              fontWeight: PESO.semi,
              color: C.inst,
              backgroundColor: C.clara,
              paddingVertical: 1.4,
              paddingHorizontal: 4,
            })}
          >
            {c.rotulo}
          </Text>
          <View style={{ paddingTop: 2.6, paddingBottom: 3, paddingHorizontal: 4, minHeight: 14 }}>
            {typeof c.valor === "string" ? (
              <Text
                style={t({
                  fontSize: c.tamano === "grande" ? 12.5 : c.tamano === "md" ? 9.6 : 8.4,
                  fontWeight: c.tamano && c.tamano !== "normal" ? PESO.semi : PESO.regular,
                  ...TABULAR,
                })}
              >
                {c.valor}
              </Text>
            ) : (
              c.valor
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

/** «Fractura expuesta de tibia [CIE-10 S82.2]». */
function ConClave({ texto, clave, negrita }: { texto: string; clave: string; negrita?: boolean }) {
  return (
    <Text style={t({ fontSize: 8.4, fontWeight: negrita ? PESO.semi : PESO.regular })}>
      {texto}
      {"  "}
      <Text style={{ fontSize: 5.8, fontWeight: PESO.semi, color: C.sec }}>{clave}</Text>
    </Text>
  );
}

function Grupo({ tipo, grande }: { tipo: string | null; grande?: boolean }) {
  const neg = rhNegativo(tipo);
  return (
    <Text
      style={t({
        fontSize: grande ? 9.6 : 8.4,
        fontWeight: PESO.semi,
        color: neg ? "#FFFFFF" : tipo && tipo !== "sin_tipificar" ? C.rojo : C.tinta,
        backgroundColor: neg ? C.rojo : undefined,
        paddingHorizontal: neg ? 1.6 : 0,
        alignSelf: "flex-start",
      })}
    >
      {tipoImpreso(tipo)}
    </Text>
  );
}

/** Casilla impresa: marcada (llena) o vacía, con su texto. */
function Casilla({ marcada, texto }: { marcada: boolean; texto: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginRight: 8 }}>
      <View
        style={{
          width: 6.5,
          height: 6.5,
          borderWidth: 0.6,
          borderColor: C.tinta,
          backgroundColor: marcada ? C.tinta : "#FFFFFF",
          marginRight: 2.5,
        }}
      />
      <Text style={t({ fontSize: 7.6 })}>{texto}</Text>
    </View>
  );
}
function Casillas({ opciones }: { opciones: [boolean, string][] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {opciones.map(([m, x]) => (
        <Casilla key={x} marcada={m} texto={x} />
      ))}
    </View>
  );
}

function Nota({ children, rejilla = true }: { children: ReactNode; rejilla?: boolean }) {
  return (
    <View
      style={{
        borderWidth: rejilla ? R : 0,
        borderTopWidth: R,
        borderColor: C.rejilla,
        paddingVertical: 3,
        paddingHorizontal: 5,
      }}
    >
      <Text style={t({ fontSize: 7.4, lineHeight: 1.35 })}>{children}</Text>
    </View>
  );
}

function Renglones({ n }: { n: number }) {
  return (
    <View
      style={{
        borderWidth: R,
        borderTopWidth: 0,
        borderColor: C.rejilla,
        paddingHorizontal: 4,
      }}
    >
      {Array.from({ length: n }, (_, k) => (
        <View
          key={k}
          style={{
            height: 15,
            borderBottomWidth: k === n - 1 ? 0 : R,
            borderBottomColor: C.renglon,
          }}
        />
      ))}
    </View>
  );
}

interface ColumnaTabla {
  titulo: string;
  ancho: number;
  centrada?: boolean;
}
function Tabla({ columnas, filas }: { columnas: ColumnaTabla[]; filas: ReactNode[][] }) {
  return (
    <View>
      <View style={{ flexDirection: "row", backgroundColor: C.inst }}>
        {columnas.map((c, k) => (
          <Text
            key={c.titulo}
            style={t({
              width: `${c.ancho}%`,
              fontSize: 6.4,
              fontWeight: PESO.semi,
              color: "#FFFFFF",
              paddingVertical: 2.4,
              paddingHorizontal: 3,
              textAlign: c.centrada ? "center" : "left",
              borderLeftWidth: k === 0 ? 0 : R,
              borderLeftColor: C.sobreVerde,
            })}
          >
            {c.titulo}
          </Text>
        ))}
      </View>
      {filas.map((f, i) => (
        <View
          key={i}
          style={{
            flexDirection: "row",
            borderLeftWidth: R,
            borderBottomWidth: R,
            borderColor: C.rejilla,
          }}
        >
          {columnas.map((c, k) => (
            <View
              key={c.titulo}
              style={{
                width: `${c.ancho}%`,
                minHeight: 16,
                paddingVertical: 2.6,
                paddingHorizontal: 3,
                borderRightWidth: R,
                borderRightColor: C.rejilla,
                alignItems: c.centrada ? "center" : "flex-start",
                justifyContent: "center",
              }}
            >
              {typeof f[k] === "string" ? (
                <Text style={t({ fontSize: 7.4 })}>{f[k]}</Text>
              ) : (
                (f[k] ?? null)
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Firmas({ firmas }: { firmas: [string, string][] }) {
  return (
    <View
      fixed
      style={{
        position: "absolute",
        left: MARGEN.lados,
        right: MARGEN.lados,
        bottom: 44,
        flexDirection: "row",
      }}
    >
      {firmas.map(([nombre, rotulo], k) => (
        <View
          key={k}
          style={{
            flexGrow: 1,
            flexBasis: 0,
            marginHorizontal: 7,
            borderTopWidth: 0.6,
            borderTopColor: C.tinta,
            paddingTop: 2.5,
          }}
        >
          <Text style={t({ fontSize: 6.8, fontWeight: PESO.semi, textAlign: "center" })}>
            {tope(nombre, 48) || " "}
          </Text>
          <Text style={t({ fontSize: 6.4, textAlign: "center" })}>{rotulo}</Text>
        </View>
      ))}
    </View>
  );
}

function Pie({
  izquierda,
  derecha,
  d,
}: {
  izquierda: string;
  derecha: string;
  d: DatosPaqueteUrgencia;
}) {
  return (
    <View
      fixed
      style={{
        position: "absolute",
        left: MARGEN.lados,
        right: MARGEN.lados,
        bottom: 12,
        flexDirection: "row",
        alignItems: "center",
        borderTopWidth: 0.6,
        borderTopColor: C.inst,
        paddingTop: 3,
      }}
    >
      <Text style={t({ fontSize: 5.6, flexGrow: 1, flexBasis: 0, paddingRight: 8 })}>
        {tope(izquierda, 150)}
      </Text>
      {d.leyenda ? (
        <Text style={t({ fontSize: 5.6, fontWeight: PESO.semi, color: C.rojo, marginRight: 10 })}>
          {d.leyenda}
        </Text>
      ) : null}
      <Text style={t({ fontSize: 5.6, fontWeight: PESO.semi, color: C.inst })}>{derecha}</Text>
    </View>
  );
}

function Hoja({ children }: { children: ReactNode }) {
  return (
    <Page
      size="LETTER"
      orientation="portrait"
      style={{
        fontFamily: FUENTE,
        backgroundColor: "#FFFFFF",
        paddingTop: MARGEN.arriba,
        paddingHorizontal: MARGEN.lados,
        paddingBottom: 80,
      }}
    >
      {children}
    </Page>
  );
}

// ── Las tres hojas ─────────────────────────────────────────────────────────────────────────────
function paciente4(d: DatosPaqueteUrgencia, extra: CampoRejilla[]): CampoRejilla[] {
  const p = d.paciente;
  return [
    { rotulo: "Nombre", valor: tope(p.nombre, 70), span: 4, tamano: "grande" },
    { rotulo: "NSS", valor: nssImpreso(p), tamano: "md" },
    { rotulo: "Agregado", valor: p.agregado ?? "—", tamano: "md" },
    { rotulo: "Edad y sexo", valor: edadYSexo(p) },
    ...extra,
  ];
}

const dxTexto = (d: DatosPaqueteUrgencia) => tope(d.diagnostico.texto, 140) || "—";
const dxClave = (d: DatosPaqueteUrgencia) =>
  d.diagnostico.cie10 ? `CIE-10 ${d.diagnostico.cie10}` : "";
const opTexto = (d: DatosPaqueteUrgencia) => tope(d.procedimiento.texto, 140) || "—";
const opClave = (d: DatosPaqueteUrgencia) =>
  d.procedimiento.cie9 ? `CIE-9 ${d.procedimiento.cie9}` : "";

const REGISTRO = "Es un registro: la hoja oficial sale del sistema institucional";

function HojaSolicitud({ d, n }: { d: DatosPaqueteUrgencia; n: number }) {
  const entro = hora(d.entradaEn, d.zona);
  const s = d.sangre;
  const avisos = [
    d.paciente.provisional && !d.paciente.nss
      ? "Paciente sin NSS por ahora: se completa después."
      : null,
    s
      ? "Lo de la urgencia se gestiona en paralelo: laboratorios de urgencia y banco de sangre, que hace también las pruebas cruzadas."
      : "Lo de la urgencia se gestiona en paralelo: laboratorios de urgencia. No requiere sangre.",
  ].filter(Boolean);
  return (
    <Hoja>
      <Cabecera
        d={d}
        documento="Solicitud quirúrgica de urgencia"
        campos={[
          ["Fecha", fechaCorta(d.entradaEn, d.zona)],
          ["Entró", entro],
          ["Folio", d.folio],
        ]}
      />
      <Text
        style={t({
          fontSize: 8,
          fontWeight: PESO.semi,
          color: "#FFFFFF",
          backgroundColor: C.rojo,
          paddingVertical: 3,
          paddingHorizontal: 6,
          marginBottom: 2,
        })}
      >
        {`Urgencia · ${tope(d.motivo, 60)} · entró ${entro} · ${d.guardiaTexto}`}
      </Text>
      <View style={{ flexDirection: "row" }}>
        <View style={{ flexGrow: 1, flexBasis: 0, marginRight: 8 }}>
          <Barra titulo="Paciente" />
          <Rejilla
            columnas={4}
            campos={paciente4(d, [
              { rotulo: "Cama", valor: d.paciente.cama ? `Cama ${d.paciente.cama}` : "Urgencias" },
            ])}
          />
          <Barra titulo="Cirugía de urgencia" />
          <Rejilla
            columnas={2}
            campos={[
              {
                rotulo: "Diagnóstico preoperatorio",
                valor: <ConClave texto={dxTexto(d)} clave={dxClave(d)} />,
                span: 2,
              },
              {
                rotulo: "Cirugía solicitada",
                valor: <ConClave texto={opTexto(d)} clave={opClave(d)} negrita />,
                span: 2,
              },
              {
                rotulo: "Motivo de la urgencia",
                valor: (
                  <Text style={t({ fontSize: 8.4, fontWeight: PESO.semi, color: C.rojo })}>
                    {tope(d.motivo, 60)}
                  </Text>
                ),
              },
              { rotulo: "Recibida en", valor: d.guardiaTexto },
            ]}
          />
        </View>
        <View
          style={{
            width: 150,
            marginTop: 8,
            borderWidth: 0.8,
            borderColor: C.inst,
            borderRadius: 4,
            paddingTop: 7,
            paddingBottom: 6,
            paddingHorizontal: 7,
            alignItems: "center",
          }}
          wrap={false}
        >
          {d.urlCierre ? (
            <>
              <CodigoQR valor={d.urlCierre} tamano={112} nivel="Q" margen={2} />
              <Text
                style={t({
                  fontSize: 7.6,
                  fontWeight: PESO.semi,
                  color: C.inst,
                  textAlign: "center",
                  marginTop: 4,
                  lineHeight: 1.2,
                })}
              >
                Escanea para registrar cómo terminó la cirugía
              </Text>
              <Text style={t({ fontSize: 5.8, color: C.sec, textAlign: "center", marginTop: 2 })}>
                Abre el cierre de esta urgencia en el teléfono. Deja de servir al cerrarse.
              </Text>
            </>
          ) : (
            <Text
              style={t({
                fontSize: 7.6,
                fontWeight: PESO.semi,
                color: C.sec,
                textAlign: "center",
                paddingVertical: 30,
              })}
            >
              La cirugía ya se cerró: esta copia no lleva código de cierre.
            </Text>
          )}
          <View
            style={{
              width: "100%",
              borderTopWidth: R,
              borderTopColor: C.rejilla,
              marginVertical: 4,
            }}
          />
          <CodigoBarras
            valor={d.folio}
            alto={24}
            modulo={1}
            anchoMaximo={132}
            mostrarTexto={false}
          />
          <Text
            style={t({ fontSize: 6.4, fontWeight: PESO.semi, letterSpacing: 0.4, marginTop: 2 })}
          >
            {d.folio}
          </Text>
          <Text style={t({ fontSize: 5.8, color: C.sec })}>Hoja de consumo de enfermería</Text>
        </View>
      </View>
      <Barra titulo="Equipo y anestesia" />
      <Rejilla
        columnas={3}
        campos={[
          {
            rotulo: "Cirujano",
            valor: (
              <View>
                <Text style={t({ fontSize: 8.4, fontWeight: PESO.semi })}>
                  {tope(d.cirujano?.nombre, 48) || "—"}
                </Text>
                <Text style={t({ fontSize: 6.8, color: C.sec, ...TABULAR })}>
                  {d.cirujano?.matricula
                    ? `Matrícula ${d.cirujano.matricula}`
                    : "Matrícula ________"}
                </Text>
              </View>
            ),
          },
          { rotulo: "Registró la urgencia", valor: tope(d.solicito, 48) },
          { rotulo: "Anestesia solicitada", valor: "A criterio de Anestesiología" },
        ]}
      />
      <Barra titulo="Sangre" />
      <Rejilla
        columnas={4}
        campos={[
          {
            rotulo: "Paquetes globulares",
            valor: s ? String(s.paquetes) : "No se solicitan",
            tamano: "md",
          },
          { rotulo: "Grupo y Rh", valor: s ? <Grupo tipo={s.tipo} grande /> : "—" },
          { rotulo: "Disponible en quirófano", valor: s ? `${s.paquetes} PG cruzados` : "—" },
          { rotulo: "Reserva", valor: s ? "Banco de sangre" : "—" },
        ]}
      />
      <Barra titulo="Material de osteosíntesis" />
      <Nota>
        {d.material
          ? `${tope(d.material, 160)} · solicitado; el consumo se registra con el código de barras de esta hoja.`
          : "Sin material de osteosíntesis."}
      </Nota>
      <Barra titulo="Avisos y notas para quirófano" />
      <Nota>{avisos.join(" · ")}</Nota>
      <Firmas
        firmas={[
          [d.cirujano?.nombre ?? "", "Cirujano · matrícula y firma"],
          ["", "Anestesiología · nombre y firma"],
          ["", "Enfermería quirúrgica · nombre y firma"],
          ["", "Jefe de servicio · firma"],
        ]}
      />
      <Pie
        d={d}
        izquierda={`Solicitud quirúrgica de urgencia · ${d.paciente.nombre} · ${REGISTRO}`}
        derecha={`${MARCA.nombre} · Hoja 1 de ${n}`}
      />
    </Hoja>
  );
}

export const ESTUDIOS_URGENCIA: [string, string][] = [
  ["Biometría hemática completa", "Lila"],
  ["Tiempos de coagulación: TP, TTPa e INR", "Azul"],
];
export const RENGLONES_LIBRES_LABORATORIO = 4;

function HojaLaboratorios({ d, n }: { d: DatosPaqueteUrgencia; n: number }) {
  const estudio = (marcado: boolean, texto: string) => (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Casilla marcada={marcado} texto="" />
      {texto ? <Text style={t({ fontSize: 7.6, fontWeight: PESO.semi })}>{texto}</Text> : null}
    </View>
  );
  return (
    <Hoja>
      <Cabecera
        d={d}
        documento="Laboratorios de urgencia"
        campos={[
          ["Fecha", fechaCorta(d.entradaEn, d.zona)],
          ["Hora", hora(d.entradaEn, d.zona)],
          ["Folio", `${d.folio}-L`],
        ]}
      />
      <Barra titulo="Paciente" />
      <Rejilla
        columnas={4}
        campos={paciente4(d, [
          { rotulo: "Cama", valor: d.paciente.cama ?? "Urgencias" },
          {
            rotulo: "Diagnóstico",
            valor: <ConClave texto={dxTexto(d)} clave={dxClave(d)} />,
            span: 4,
          },
        ])}
      />
      <Barra titulo="Estudios solicitados" nota="Para cirugía de urgencia" />
      <Tabla
        columnas={[
          { titulo: "Estudio", ancho: 58 },
          { titulo: "Tubo", ancho: 20, centrada: true },
          { titulo: "Hora de toma", ancho: 22, centrada: true },
        ]}
        filas={[
          ...ESTUDIOS_URGENCIA.map(([e, tubo]) => [estudio(true, e), tubo, ""]),
          ...Array.from({ length: RENGLONES_LIBRES_LABORATORIO }, () => [
            estudio(false, ""),
            "",
            "",
          ]),
        ]}
      />
      <Nota>
        {`Motivo: cirugía de urgencia · ${tope(d.motivo, 60)}. Vienen marcados la biometría hemática y los tiempos de coagulación; otro estudio se agrega a mano en los renglones libres. Resultados a quirófano y al médico de guardia.`}
      </Nota>
      <Barra titulo="Anotaciones del laboratorio" />
      <Renglones n={8} />
      <Firmas
        firmas={[
          [d.cirujano?.nombre ?? "", "Solicita · matrícula y firma"],
          ["", "Toma de muestra · nombre y hora"],
          ["", "Recibe laboratorio · nombre y hora"],
        ]}
      />
      <Pie
        d={d}
        izquierda={`Laboratorios de urgencia · ${d.paciente.nombre} · ${REGISTRO}`}
        derecha={`${MARCA.nombre} · Hoja 2 de ${n}`}
      />
    </Hoja>
  );
}

/** Renglones de la tabla de cruce: uno por paquete y uno de más (al menos 4). */
export function renglonesDeCruce(paquetes: number): number {
  return Math.max(4, paquetes + 1);
}

function HojaBanco({ d, n }: { d: DatosPaqueteUrgencia; n: number }) {
  const s = d.sangre!;
  const hombre = d.paciente.sexo === "M";
  const tipo = s.tipo && s.tipo !== "sin_tipificar" ? s.tipo : null;
  return (
    <Hoja>
      <Cabecera
        d={d}
        documento="Solicitud al banco de sangre"
        campos={[
          ["Fecha", fechaCorta(d.entradaEn, d.zona)],
          ["Hora", hora(d.entradaEn, d.zona)],
          ["Folio", `${d.folio}-B`],
        ]}
      />
      <Barra titulo="Paciente" />
      <Rejilla
        columnas={4}
        campos={paciente4(d, [
          {
            rotulo: "Situación",
            valor: (
              <Casillas
                opciones={[
                  [!!d.paciente.cama, "Hospitalizado"],
                  [!d.paciente.cama, "Urgencias"],
                ]}
              />
            ),
          },
          {
            rotulo: "Diagnóstico",
            valor: <ConClave texto={tope(d.diagnostico.texto, 80) || "—"} clave={dxClave(d)} />,
            span: 2,
          },
          {
            rotulo: "Operación el día",
            valor: `${fechaLarga(d.entradaEn, d.zona)} · urgencia`,
            span: 2,
          },
        ])}
      />
      <Barra titulo="Antecedentes" />
      <Rejilla
        columnas={3}
        campos={[
          {
            rotulo: "Grupo sanguíneo A, B, O y Rh(D)",
            valor: tipo ? tipoImpreso(tipo) : "Se desconoce",
            tamano: "md",
          },
          {
            rotulo: "Transfusiones previas",
            valor: (
              <Casillas
                opciones={[
                  [false, "Sí"],
                  [false, "No"],
                  [true, "Se desconoce"],
                ]}
              />
            ),
          },
          {
            rotulo: "¿Reacciones postransfusionales?",
            valor: (
              <Casillas
                opciones={[
                  [false, "Sí"],
                  [false, "No"],
                ]}
              />
            ),
          },
          {
            rotulo: "¿Embarazos previos?",
            valor: (
              <Casillas
                opciones={[
                  [false, "Sí"],
                  [false, "No"],
                  [hombre, "No aplica"],
                ]}
              />
            ),
          },
          {
            rotulo: "¿Productos con enf. hemolítica?",
            valor: (
              <Casillas
                opciones={[
                  [false, "Sí"],
                  [false, "No"],
                  [hombre, "No aplica"],
                ]}
              />
            ),
          },
          { rotulo: "Fecha de la última", valor: " " },
        ]}
      />
      <Barra titulo="Lo que se solicita" nota="Incluye pruebas cruzadas" />
      <Rejilla
        columnas={4}
        campos={[
          {
            rotulo: "Paquetes globulares",
            valor: `${s.paquetes} paquete${s.paquetes === 1 ? "" : "s"}`,
            tamano: "md",
          },
          {
            rotulo: "Grupo y Rh",
            valor: tipo ? <Grupo tipo={tipo} grande /> : "Sin tipificar: tipificar antes de cruzar",
          },
          { rotulo: "Disponible en quirófano (ml)", valor: String(s.paquetes * 300), tamano: "md" },
          {
            rotulo: "Prioridad",
            valor: (
              <Casillas
                opciones={[
                  [false, "Ordinaria"],
                  [true, "Urgente"],
                ]}
              />
            ),
          },
        ]}
      />
      <View
        style={{
          borderWidth: R,
          borderTopWidth: 0,
          borderColor: C.rejilla,
          borderLeftWidth: 3,
          borderLeftColor: C.inst,
          backgroundColor: C.clara,
          paddingVertical: 4,
          paddingHorizontal: 6,
        }}
      >
        <Text style={t({ fontSize: 7.6, lineHeight: 1.35 })}>
          <Text style={{ fontWeight: PESO.semi, color: C.inst }}>Incluye pruebas cruzadas.</Text>
          {
            " Con esta misma hoja el banco de sangre hace el cruce: no hace falta otra solicitud. Muestra en tubo lila y rojo, rotulados con nombre y NSS."
          }
        </Text>
      </View>
      <Barra titulo="Pruebas cruzadas" nota="Las llena el banco de sangre" />
      <Tabla
        columnas={[
          { titulo: "Núm.", ancho: 7, centrada: true },
          { titulo: "Folio de la unidad", ancho: 25 },
          { titulo: "Grupo y Rh", ancho: 15, centrada: true },
          { titulo: "Compatibilidad", ancho: 23, centrada: true },
          { titulo: "Hora", ancho: 10, centrada: true },
          { titulo: "Quién cruzó", ancho: 20 },
        ]}
        filas={Array.from({ length: renglonesDeCruce(s.paquetes) }, (_, i) => [
          String(i + 1),
          "",
          "",
          <Casillas
            key="c"
            opciones={[
              [false, "Compatible"],
              [false, "No"],
            ]}
          />,
          "",
          "",
        ])}
      />
      <Barra titulo="Solicitud de donación" nota="Se entrega al familiar" />
      <Nota>
        {`Para reponer lo transfundido se solicitan ${Math.max(2, s.paquetes)} donadores. Informes en el banco de sangre de la unidad.`}
      </Nota>
      <Barra titulo="Indicaciones y observaciones" />
      <Renglones n={Math.max(2, 6 - Math.max(0, renglonesDeCruce(s.paquetes) - 4))} />
      <Firmas
        firmas={[
          [d.cirujano?.nombre ?? "", "Solicita · matrícula y firma"],
          ["", "Química del banco · cruzó, nombre y firma"],
          ["", "Recibe en quirófano · nombre y hora"],
        ]}
      />
      <Pie
        d={d}
        izquierda={`Solicitud al banco de sangre · incluye pruebas cruzadas · ${d.paciente.nombre} · ${REGISTRO}`}
        derecha={`${MARCA.nombre} · Hoja 3 de ${n}`}
      />
    </Hoja>
  );
}

/** Las hojas del paquete: 3 con sangre; 2 sin sangre. */
export function hojasDePaquete(d: Pick<DatosPaqueteUrgencia, "sangre">): number {
  return d.sangre && d.sangre.paquetes > 0 ? 3 : 2;
}

export function PlantillaPaqueteUrgencia({ datos }: { datos: DatosPaqueteUrgencia }) {
  const n = hojasDePaquete(datos);
  return (
    <Document
      title={`Paquete de urgencia ${datos.folio}`}
      subject={[datos.identidad.servicio, datos.identidad.unidad].filter(Boolean).join(" · ")}
      creator={MARCA.nombre}
      producer={MARCA.nombre}
      language="es-MX"
      creationDate={datos.generadoEn}
    >
      <HojaSolicitud d={datos} n={n} />
      <HojaLaboratorios d={datos} n={n} />
      {n === 3 ? <HojaBanco d={datos} n={n} /> : null}
    </Document>
  );
}
