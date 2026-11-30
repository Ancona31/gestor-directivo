import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { CodigoBarras } from "../CodigoBarras";
import { CodigoQR } from "../CodigoQR";
import { coloresDeMembrete, DocumentoPDF } from "../DocumentoPDF";
import { formatoDiagnostico } from "@/lib/dominio/censo/diagnostico";
import { fechaLarga } from "../formato";
import { paletaImpresion, TINTA, type TintaImpresion } from "../paleta";
import { TablaPDF } from "../TablaPDF";
import { PESO, TABULAR } from "../tipografia";
import type { DatosHojaCirugia } from "./hoja-cirugia-datos";

export const TEXTO_QR_CIERRE = "Al terminar la cirugía, escanea para registrar el cierre";
export const AVISO_QR_CADUCA = "Este código deja de funcionar en cuanto se cierra la cirugía.";

/**
 * Gris de etiquetas lo bastante oscuro para sobrevivir a una fotocopia o a un
 * umbral de 1 bit (los grises claros desaparecen); sirve igual a color.
 */
const SECUNDARIA = "#3A3A3F";

const TURNOS = { matutino: "Matutino", vespertino: "Vespertino", nocturno: "Nocturno" } as const;

const e = StyleSheet.create({
  alerta: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 4,
    paddingVertical: 6,
    paddingHorizontal: 9,
    marginBottom: 5,
  },
  alertaEtiqueta: { fontSize: 8, fontWeight: PESO.semi, color: "#FFFFFF", width: 92 },
  alertaTexto: {
    fontSize: 10.5,
    fontWeight: PESO.semi,
    color: "#FFFFFF",
    flexGrow: 1,
    flexShrink: 1,
  },
  calma: { fontSize: 8, marginBottom: 6 },
  etiqueta: { fontSize: 7, color: SECUNDARIA, fontWeight: PESO.medio, marginBottom: 1.5 },
  nombre: { fontSize: 18, fontWeight: PESO.semi, lineHeight: 1.15 },
  datosPaciente: { flexDirection: "row", marginTop: 4, marginBottom: 12 },
  datoPaciente: { marginRight: 22 },
  valorDato: { fontSize: 10, fontWeight: PESO.medio },
  ficha: { flexDirection: "row", marginBottom: 12 },
  colIzq: { flexGrow: 1, flexBasis: 0, paddingRight: 14 },
  tarjeta: { width: 190, borderRadius: 5, padding: 10 },
  campo: { marginBottom: 9 },
  texto: { fontSize: 9.5, lineHeight: 1.35 },
  cirugia: { fontSize: 12, fontWeight: PESO.semi, lineHeight: 1.3 },
  valorTarjeta: { fontSize: 10.5, fontWeight: PESO.semi, lineHeight: 1.25 },
  seccion: { fontSize: 9, fontWeight: PESO.semi, marginBottom: 4 },
  equipo: { flexDirection: "row", marginBottom: 12 },
  codigos: { flexDirection: "row", marginTop: 4 },
  tarjetaQR: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 6,
    padding: 10,
    flexGrow: 1,
    flexBasis: 0,
    marginRight: 10,
  },
  textoQR: { fontSize: 12, fontWeight: PESO.semi, lineHeight: 1.3 },
  ayudaQR: { fontSize: 7.5, color: SECUNDARIA, marginTop: 5, lineHeight: 1.35 },
  tarjetaBarras: {
    width: 214,
    borderWidth: 0.75,
    borderColor: TINTA.lineaFuerte,
    borderRadius: 6,
    padding: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  firmas: { flexDirection: "row", marginTop: 34 },
  firma: {
    flexGrow: 1,
    flexBasis: 0,
    marginHorizontal: 10,
    borderTopWidth: 0.75,
    borderTopColor: TINTA.principal,
    paddingTop: 3,
  },
  firmaTexto: { fontSize: 7.5, color: SECUNDARIA, textAlign: "center" },
});

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <View style={e.campo}>
      <Text style={e.etiqueta}>{etiqueta}</Text>
      {children}
    </View>
  );
}

/** Hoja de programación quirúrgica: una por cirugía, carta vertical, para el expediente. */
/** Tinta de fábrica de la hoja: blanco y negro, como sale de la mayoría de las impresoras del hospital. */
export const TINTA_HOJA_FABRICA: TintaImpresion = "monocromo";

export function PlantillaHojaCirugia({
  datos,
  opciones = {},
}: {
  datos: DatosHojaCirugia;
  opciones?: { tinta?: TintaImpresion };
}) {
  const pal = paletaImpresion(opciones.tinta ?? TINTA_HOJA_FABRICA);
  const mono = pal.monocromo;
  const base = coloresDeMembrete(datos.membrete);
  const colores = mono ? { ...base, principal: "#000000" } : base;
  const p = datos.paciente;
  const horario = datos.horario.fin
    ? `${datos.horario.inicio} a ${datos.horario.fin}`
    : `${datos.horario.inicio}`;

  return (
    <DocumentoPDF
      titulo="Programación quirúrgica"
      subtitulo={`Folio ${datos.folio} · anexar al expediente`}
      membrete={datos.membrete}
      leyenda={datos.leyenda}
      generadoEn={datos.generadoEn}
      tamano="carta"
      orientacion="vertical"
      margen={36}
      tamanoLetra={9}
      monocromo={mono}
    >
      {/* Seguridad primero: imposible de pasar por alto */}
      {datos.alergias.length > 0 ? (
        <View style={[e.alerta, { backgroundColor: pal.tono.rojo.tinta }]} wrap={false}>
          <Text style={e.alertaEtiqueta}>⚠ ALERGIAS</Text>
          <Text style={e.alertaTexto}>{datos.alergias.join(", ")}</Text>
        </View>
      ) : null}
      {datos.anticoagulante !== null ? (
        // Anticoagulante: marco grueso (no invertido) para distinguirlo de la alergia también en gris.
        <View style={[e.alerta, { borderWidth: 2, borderColor: pal.tono.lila.tinta }]} wrap={false}>
          <Text style={[e.alertaEtiqueta, { color: pal.tono.lila.tinta }]}>ANTICOAGULADO</Text>
          <Text style={[e.alertaTexto, { color: pal.tono.lila.tinta }]}>
            {datos.anticoagulante || "Sí (sin detalle registrado)"}
          </Text>
        </View>
      ) : null}
      {datos.alergias.length === 0 ? (
        datos.sinAlergiasConocidas ? (
          <Text style={[e.calma, { color: pal.tono.verde.tinta }]}>
            Sin alergias conocidas{datos.anticoagulante === null ? " · sin anticoagulante" : ""}
          </Text>
        ) : (
          <Text style={[e.calma, { color: pal.tono.ambar.tinta, fontWeight: PESO.semi }]}>
            ⚠ Alergias: sin dato registrado. Confirmar antes de pasar a quirófano.
          </Text>
        )
      ) : null}

      <Text style={e.etiqueta}>Paciente</Text>
      <Text style={e.nombre}>{p.nombre}</Text>
      <View style={e.datosPaciente}>
        <View style={e.datoPaciente}>
          <Text style={e.etiqueta}>NSS</Text>
          <Text style={[e.valorDato, TABULAR]}>{p.nss ?? "Provisional"}</Text>
        </View>
        <View style={e.datoPaciente}>
          <Text style={e.etiqueta}>Agregado</Text>
          <Text style={e.valorDato}>{p.agregado ?? "—"}</Text>
        </View>
        <View style={e.datoPaciente}>
          <Text style={e.etiqueta}>Edad</Text>
          <Text style={[e.valorDato, TABULAR]}>
            {p.edad !== null ? `${p.edad} años` : "—"}
            {p.sexo ? ` · ${p.sexo === "F" ? "Femenino" : "Masculino"}` : ""}
          </Text>
        </View>
        <View style={e.datoPaciente}>
          <Text style={e.etiqueta}>Cama</Text>
          <Text style={e.valorDato}>{p.cama ?? "Consulta externa"}</Text>
        </View>
      </View>

      <View style={e.ficha}>
        <View style={e.colIzq}>
          <Campo etiqueta="Diagnóstico">
            <Text style={e.texto}>
              {formatoDiagnostico(
                { cie10: datos.diagnostico.cie10, complemento: datos.diagnostico.texto },
                "",
              )}
            </Text>
          </Campo>
          <Campo etiqueta="Cirugía planeada">
            <Text style={e.cirugia}>{datos.cirugiaPlaneada}</Text>
          </Campo>
          {datos.notas ? (
            <Campo etiqueta="Notas para quirófano">
              <Text style={e.texto}>{datos.notas}</Text>
            </Campo>
          ) : null}
        </View>
        <View
          style={[
            e.tarjeta,
            mono
              ? { borderWidth: 0.8, borderColor: "#000000" }
              : { backgroundColor: colores.suave },
          ]}
        >
          <Campo etiqueta="Fecha">
            <Text style={e.valorTarjeta}>{fechaLarga(datos.fecha)}</Text>
          </Campo>
          <Campo etiqueta="Turno y horario">
            <Text style={[e.valorTarjeta, TABULAR]}>
              {TURNOS[datos.turno]} · {horario}
            </Text>
          </Campo>
          <Campo etiqueta="Quirófano">
            <Text style={e.valorTarjeta}>{datos.quirofano}</Text>
          </Campo>
          {datos.duracionMin !== null ? (
            <View>
              <Text style={e.etiqueta}>Duración estimada</Text>
              <Text style={[e.valorTarjeta, TABULAR]}>{datos.duracionMin} min</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={e.equipo} wrap={false}>
        <View style={e.colIzq}>
          <Text style={e.etiqueta}>Médico que opera</Text>
          <Text style={[e.valorDato, { fontWeight: PESO.semi }]}>{datos.cirujano.nombre}</Text>
          <Text style={[e.texto, TABULAR, { color: pal.secundaria }]}>
            Matrícula {datos.cirujano.matricula}
          </Text>
        </View>
        {datos.ayudantes.length > 0 ? (
          <View style={e.colIzq}>
            <Text style={e.etiqueta}>Ayudantes</Text>
            {datos.ayudantes.map((a) => (
              <Text key={a.nombre} style={e.texto}>
                {a.matricula ? `${a.nombre} ` : a.nombre}
                {a.matricula ? (
                  <Text
                    style={[{ color: pal.secundaria }, TABULAR]}
                  >{`· Matrícula ${a.matricula}`}</Text>
                ) : null}
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      <Text style={[e.seccion, { color: colores.principal }]}>Material solicitado</Text>
      <View style={{ marginBottom: 14 }}>
        <TablaPDF
          columnas={[
            {
              titulo: "Material",
              ancho: 6,
              valor: (m) => <Text style={{ fontSize: 8.5, lineHeight: 1.3 }}>{m.nombre}</Text>,
            },
            {
              titulo: "Clave",
              ancho: 2.2,
              valor: (m) => <Text style={{ fontSize: 8.5 }}>{m.clave ?? "—"}</Text>,
            },
            {
              titulo: "Cantidad",
              ancho: 1,
              alinear: "right",
              valor: (m) => (
                <Text style={[{ fontSize: 8.5, textAlign: "right" }, TABULAR]}>
                  {m.cantidad ?? "—"}
                </Text>
              ),
            },
          ]}
          filas={datos.material}
          color={colores.principal}
          encabezado={mono ? "regla" : "relleno"}
          colorLinea={mono ? "#000000" : TINTA.linea}
          relleno={{ vertical: 3.5, horizontal: 5 }}
          vacia="Sin material solicitado."
        />
      </View>

      <View style={e.codigos} wrap={false}>
        <View style={[e.tarjetaQR, { borderColor: colores.principal }]}>
          <CodigoQR valor={datos.urlCierre} tamano={138} nivel="Q" margen={2} />
          <View style={{ flexGrow: 1, flexBasis: 0, marginLeft: 12 }}>
            <Text style={[e.textoQR, { color: colores.principal }]}>{TEXTO_QR_CIERRE}</Text>
            <Text style={e.ayudaQR}>
              Abre con la cámara del celular el formulario de cierre de esta cirugía: si se realizó,
              sangrado, complicaciones y material usado. No requiere iniciar sesión.
            </Text>
            <Text
              style={[
                e.ayudaQR,
                { color: pal.tono.ambar.tinta, fontWeight: PESO.semi, marginTop: 4 },
              ]}
            >
              {AVISO_QR_CADUCA}
            </Text>
          </View>
        </View>
        <View style={[e.tarjetaBarras, mono ? { borderColor: "#000000" } : {}]}>
          <Text
            style={[e.etiqueta, { marginBottom: 6, textAlign: "center", color: pal.secundaria }]}
          >
            Lector de quirófano · hoja de consumo
          </Text>
          <CodigoBarras valor={datos.folio} alto={46} modulo={1.1} anchoMaximo={194} />
        </View>
      </View>

      <View style={e.firmas} wrap={false}>
        <View style={e.firma}>
          <Text style={e.firmaTexto}>Médico que opera</Text>
        </View>
        <View style={e.firma}>
          <Text style={e.firmaTexto}>Anestesiología</Text>
        </View>
        <View style={e.firma}>
          <Text style={e.firmaTexto}>Enfermería quirúrgica</Text>
        </View>
      </View>
    </DocumentoPDF>
  );
}
