import { Document, Page, Text, View } from "@react-pdf/renderer";
import {
  fechaDelComprobante,
  type ComprobanteDelPaciente,
} from "@/lib/dominio/quirofano/comprobante";
import { CodigoQR } from "../../CodigoQR";
import { FUENTE, PESO, prepararTipografia } from "../../tipografia";
import { CARTA, paletaQuirofano, type MembreteQuirofano } from "./hojas";

prepararTipografia();

/** Media carta acostada (pt). */
export const MEDIA_CARTA = { ancho: CARTA.corto, alto: CARTA.largo / 2 } as const;
const LADO_QR = 158;

/**
 * El comprobante de cirugía solicitada que se lleva el paciente (maqueta aprobada por Ángel, 30-dic). El código abre la entrada
 * del paciente, donde revisa si ya tiene fecha tentativa; sin dirección (`urlPaciente` null) el papel sale sin él.
 */
export function PlantillaComprobante({
  comprobante: c,
  membrete: m,
  urlPaciente,
}: {
  comprobante: ComprobanteDelPaciente;
  membrete: MembreteQuirofano;
  urlPaciente: string | null;
}) {
  const p = paletaQuirofano(m.color);
  const campos: [string, string][] = [
    ["Paciente", c.paciente],
    ["Cirugía", c.cirugia],
    ["La solicitó", c.medico],
    ["Fecha", fechaDelComprobante(c.solicitadaEl)],
  ];
  // Lo que se escribe cabe siempre en la hoja: con textos largos la letra baja.
  const largo = c.cirugia.length + c.paciente.length + c.medico.length;
  const letra = largo > 330 ? 9 : largo > 200 ? 10 : 12;
  return (
    <Document title="Comprobante de cirugía solicitada" language="es-MX">
      <Page
        size={[MEDIA_CARTA.ancho, MEDIA_CARTA.alto]}
        style={{
          fontFamily: FUENTE,
          fontSize: 12,
          lineHeight: 1.35,
          color: p.tinta,
          paddingTop: 33,
          paddingBottom: 60,
          paddingHorizontal: 39,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottomWidth: 1.5,
            borderBottomColor: p.inst,
            paddingBottom: 9,
            marginBottom: 19,
          }}
        >
          <Text style={{ fontWeight: PESO.semi, color: p.inst, flexShrink: 1 }}>
            {[m.unidad, m.servicio].filter(Boolean).join(" · ")}
          </Text>
          {m.leyenda ? (
            <Text
              style={{
                fontSize: 8,
                fontWeight: PESO.semi,
                borderWidth: 0.75,
                borderColor: p.tinta,
                lineHeight: 1,
                paddingTop: 3.5,
                paddingBottom: 2.5,
                paddingHorizontal: 6,
                marginLeft: 12,
                flexShrink: 0,
              }}
            >
              {m.leyenda}
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: "row" }}>
          <View style={{ flexGrow: 1, flexBasis: 0 }}>
            <Text
              style={{ fontSize: 20, fontWeight: PESO.semi, lineHeight: 1.15, letterSpacing: -0.4 }}
            >
              Tu cirugía ya está solicitada
            </Text>
            <View style={{ marginTop: 15 }}>
              {campos.map(([rotulo, valor]) => (
                <View
                  key={rotulo}
                  style={{ flexDirection: "row", marginBottom: letra < 10 ? 4 : 7 }}
                >
                  <Text
                    style={{
                      width: 92,
                      color: p.sec,
                      flexShrink: 0,
                      fontSize: letra,
                      lineHeight: 1.3,
                    }}
                  >
                    {rotulo}
                  </Text>
                  <Text
                    style={{
                      flexGrow: 1,
                      flexBasis: 0,
                      fontWeight: PESO.semi,
                      fontSize: letra,
                      lineHeight: 1.3,
                    }}
                  >
                    {valor}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          {urlPaciente ? (
            <View style={{ width: LADO_QR, marginLeft: 28 }}>
              <CodigoQR valor={urlPaciente} tamano={LADO_QR} margen={0} />
              <Text style={{ fontSize: 10.5, marginTop: 9 }}>
                <Text style={{ fontWeight: PESO.semi }}>Escanea este código</Text> para ver si ya
                tienes fecha tentativa. Te pide tu número de seguridad social.
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          fixed
          style={{
            position: "absolute",
            left: 39,
            right: 39,
            bottom: 28,
            borderTopWidth: 0.75,
            borderTopColor: "#CCCCCC",
            paddingTop: 9,
            fontSize: 9.75,
            color: p.sec,
          }}
        >
          Este papel no es una fecha de cirugía.
          {urlPaciente ? " Guárdalo para revisar tu fecha." : null}
        </Text>
      </Page>
    </Document>
  );
}
