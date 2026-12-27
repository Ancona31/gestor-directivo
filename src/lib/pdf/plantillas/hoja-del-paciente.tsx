import { Document, Image, Page, Path, Svg, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { Hoja } from "@/lib/dominio/atencion-incapacidad";
import { FUENTE, PESO } from "../tipografia";

/** La letra: de 12.5, o un poco menor si todo es muy largo, para que siempre sea una sola hoja. */
const letraDe = (h: Hoja) =>
  [
    h.institucion,
    h.hospital,
    h.servicio,
    h.medico,
    h.paciente,
    ...h.datos.map((d) => d.valor),
  ].join("").length > 550
    ? 11.5
    : 12.5;
const NEGRO = "#000000";
const RAYA = `0.9 solid ${NEGRO}`;

/**
 * La hoja que hace el paciente (1440), en carta: la misma de su teléfono (componentes/atencion/hoja.css), para descargarla.
 * `logos`: data URI, o null si no hay o no se pudo leer.
 */
export function HojaDelPaciente({
  hoja: h,
  logos,
}: {
  hoja: Hoja;
  logos: { principal: string | null; secundario: string | null };
}) {
  const EM = letraDe(h);
  const uno = logos.principal ?? logos.secundario;
  const dos = logos.principal && logos.secundario;
  const alineado = uno && !dos ? "left" : "center";
  return (
    <Document title={`${h.titulo} ${h.folio}`} language="es-MX">
      <Page
        size="LETTER"
        style={{
          paddingVertical: 34,
          paddingHorizontal: 52,
          fontFamily: FUENTE,
          fontSize: EM,
          lineHeight: 1.45,
          color: NEGRO,
          flexDirection: "column",
          gap: 0.62 * EM,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: EM,
            paddingBottom: 0.8 * EM,
            borderBottom: `1.9 solid ${NEGRO}`,
          }}
        >
          {uno ? <Logo em={EM} src={uno} /> : null}
          <View style={{ flex: 1, gap: 0.2 * EM, textAlign: alineado }}>
            {h.institucion ? (
              <Text
                style={{
                  fontSize: 0.72 * EM,
                  fontWeight: PESO.semi,
                  lineHeight: 1.3,
                  letterSpacing: 0.45,
                  textTransform: "uppercase",
                }}
              >
                {h.institucion}
              </Text>
            ) : null}
            <Text
              style={{
                fontSize: (h.hospital.length > 60 ? 1.36 : 1.6) * EM,
                fontWeight: PESO.semi,
                lineHeight: 1.15,
              }}
            >
              {h.hospital}
            </Text>
            <Text style={{ fontSize: 1.13 * EM, fontWeight: PESO.semi, lineHeight: 1.25 }}>
              {`Servicio de ${h.servicio}`}
            </Text>
          </View>
          {dos ? <Logo em={EM} src={logos.secundario!} /> : null}
        </View>
        <Text
          style={{
            fontSize: 1.35 * EM,
            fontWeight: PESO.semi,
            lineHeight: 1.2,
            textAlign: "center",
          }}
        >
          {h.titulo}
        </Text>
        <View style={{ flexDirection: "row", border: RAYA }}>
          <Dato em={EM} rotulo="Folio" valor={h.folio} estilo={{ flex: 1 }} />
          <Dato em={EM} rotulo="Fecha" valor={h.fecha} estilo={{ flex: 1, borderLeft: RAYA }} />
        </View>
        <View>
          <B>{h.medico}</B>
          <Text>{`Servicio de ${h.servicio}`}</Text>
        </View>
        <Text>
          De la manera más atenta le solicitamos su apoyo para dar solución a <B>{h.paciente}</B>,
          con número de afiliación <B>{h.afiliacion}</B>, quien refiere que {h.refiere}.
        </Text>
        <View style={{ border: RAYA }}>
          {h.datos.map((d, i) => (
            <Dato em={EM} key={d.rotulo} {...d} estilo={i ? { borderTop: RAYA } : {}} />
          ))}
        </View>
        <View style={{ marginTop: 0.4 * EM, textAlign: "center" }}>
          <Text>Atentamente</Text>
          <B>Jefatura de Servicio</B>
        </View>
        <View
          style={{
            gap: 0.6 * EM,
            marginTop: 0.3 * EM,
            padding: EM,
            border: `1.1 solid ${NEGRO}`,
            borderRadius: 3,
          }}
        >
          <B>Nota para el paciente</B>
          <Text>{h.nota}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 0.9 * EM }} wrap={false}>
          <Svg
            width={5.6 * EM}
            height={5.6 * EM}
            viewBox={`0 0 ${h.qr.lado} ${h.qr.lado}`}
            style={{ flexShrink: 0 }}
          >
            <Path d={h.qr.d} fill={NEGRO} />
          </Svg>
          <View style={{ flex: 1, fontSize: 0.87 * EM, color: "#333333" }}>
            <Text>Con este código se abre e imprime este comprobante.</Text>
            <Text>{`Vence el ${h.vence}.`}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

const B = ({ children }: { children: ReactNode }) => (
  <Text style={{ fontWeight: PESO.semi }}>{children}</Text>
);
const Logo = ({ em, src }: { em: number; src: string }) => (
  // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
  <Image
    src={src}
    style={{ width: 5.4 * em, height: 5.4 * em, objectFit: "contain", flexShrink: 0 }}
  />
);
const Dato = ({
  em,
  rotulo,
  valor,
  estilo,
}: {
  em: number;
  rotulo: string;
  valor: string;
  estilo: { flex?: number; borderLeft?: string; borderTop?: string };
}) => (
  <View
    style={{
      paddingTop: 0.24 * em,
      paddingHorizontal: 0.7 * em,
      paddingBottom: 0.34 * em,
      ...estilo,
    }}
  >
    <Text
      style={{
        fontSize: 0.7 * em,
        fontWeight: PESO.semi,
        lineHeight: 1.4,
        letterSpacing: 0.35,
        textTransform: "uppercase",
      }}
    >
      {rotulo}
    </Text>
    <Text style={{ fontWeight: PESO.medio }}>{valor}</Text>
  </View>
);
