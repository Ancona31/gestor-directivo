import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { DocumentoPDF } from "../DocumentoPDF";
import { TablaPDF, type ColumnaPDF, type GrupoPDF } from "../TablaPDF";
import { TINTA } from "../paleta";
import { PESO } from "../tipografia";
import {
  lugarDelPaciente,
  quienCorto,
  situacionDe,
  textoCierre,
  textoPedido,
  tiempoDelPedido,
  horaEnZona,
  resumenDeHoy,
  textoGuardia,
  type GrupoDeHoy,
  type PedidoDeHoy,
  type IngresoEnLista,
  type PendientesDeHoy,
} from "@/lib/dominio/pendientes-de-hoy";
import { renglonPorCompletar, tituloPorCompletar } from "@/lib/dominio/censo/por-completar";

/**
 * La lista de pendientes en papel (carta vertical, blanco y negro): la hoja del jefe, la misma lista
 * que ven todos (p3). Por paciente (cama y nombre como título del grupo), cada pendiente con quién lo
 * pidió, a qué hora y qué guardia lo dejó, y una casilla: vacía si falta, rellena si ya se hizo (con
 * quién y a qué hora), y «Anulado» o «Ya no aplica» en lugar de casilla. Sin logos: unidad y servicio
 * en texto. Al final, si los hay, los ingresos «Por completar» (24 dic).
 */
export interface DatosPendientesDeHoyImpreso {
  lista: PendientesDeHoy;
  unidad: string;
  servicio: string;
  /** «Jueves 4 dic» (día de guardia de la unidad). */
  dia: string;
  /** «Todo el servicio», «Míos» o «Prioritarios». */
  alcance: string;
  generadoEn: Date;
  leyenda: string | null;
}

const NEGRO = "#000000";

const s = StyleSheet.create({
  seccion: { marginTop: 10, marginBottom: 4, flexDirection: "row", alignItems: "baseline" },
  tituloSeccion: { fontSize: 10.5, fontWeight: PESO.semi },
  cuenta: { fontSize: 8, color: TINTA.secundaria, marginLeft: 6 },
  pedido: { fontSize: 9, lineHeight: 1.25 },
  detalle: { fontSize: 7.2, color: TINTA.secundaria, marginTop: 1, lineHeight: 1.2 },
  casillaFila: { flexDirection: "row", alignItems: "flex-start" },
  casilla: {
    width: 10,
    height: 10,
    borderWidth: 0.9,
    borderColor: NEGRO,
    marginRight: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  relleno: { width: 6, height: 6, backgroundColor: NEGRO },
  hecho: { fontSize: 7.2, lineHeight: 1.2, flexShrink: 1 },
  cancelado: { fontSize: 7.2, fontWeight: PESO.semi, color: TINTA.secundaria },
  ingreso: { marginBottom: 5 },
  vacio: { fontSize: 9, color: TINTA.secundaria, marginTop: 6 },
});

function columnas(
  fecha: string,
  zona: string | null,
  ahora: string | undefined,
): ColumnaPDF<PedidoDeHoy>[] {
  return [
    {
      titulo: "Pendiente",
      ancho: 5,
      valor: (p) => {
        const tiempo = tiempoDelPedido(p, zona, ahora);
        const anulado = situacionDe(p) === "anulado" || situacionDe(p) === "no_aplica";
        return (
          <View>
            <Text
              style={[
                s.pedido,
                anulado ? { textDecoration: "line-through", color: TINTA.secundaria } : {},
              ]}
            >
              {textoPedido(p)}
            </Text>
            {tiempo ? <Text style={s.detalle}>{tiempo.texto}</Text> : null}
            {p.nota ? <Text style={s.detalle}>{p.nota}</Text> : null}
          </View>
        );
      },
    },
    {
      titulo: "Pidió",
      ancho: 2,
      valor: (p) => (
        <Text style={s.detalle}>
          {[
            quienCorto(p.pedidoPor) ?? (p.origen && p.origen !== "manual" ? "Automático" : "—"),
            horaEnZona(p.pedidoEn, zona),
            textoGuardia(p.guardia, fecha),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      ),
    },
    {
      titulo: "Hecho",
      ancho: 2.4,
      valor: (p) => {
        const situacion = situacionDe(p);
        if (situacion === "anulado" || situacion === "no_aplica")
          return <Text style={s.cancelado}>{textoCierre(p, zona, fecha)}</Text>;
        const hecho = situacion === "hecho";
        return (
          <View style={s.casillaFila}>
            <View style={s.casilla}>{hecho ? <View style={s.relleno} /> : null}</View>
            {hecho ? (
              <Text style={s.hecho}>{textoCierre(p, zona, fecha)?.replace(/^Hecho · /, "")}</Text>
            ) : null}
          </View>
        );
      },
    },
  ];
}

function grupos(gs: GrupoDeHoy[]): GrupoPDF<PedidoDeHoy>[] {
  return gs.map((g) => ({
    titulo: `${lugarDelPaciente(g.paciente)} · ${g.paciente.nombre}`,
    filas: g.pedidos,
    estiloTitulo: { fontWeight: PESO.semi, color: NEGRO },
  }));
}

function Seccion({
  titulo,
  cuenta,
  gs,
  fecha,
  zona,
  ahora,
  vacia,
}: {
  titulo: string;
  cuenta: string;
  gs: GrupoDeHoy[];
  fecha: string;
  zona: string | null;
  ahora: string | undefined;
  vacia: string;
}) {
  return (
    <View>
      <View style={s.seccion} minPresenceAhead={40}>
        <Text style={s.tituloSeccion}>{titulo}</Text>
        <Text style={s.cuenta}>{cuenta}</Text>
      </View>
      {gs.length ? (
        <TablaPDF
          columnas={columnas(fecha, zona, ahora)}
          filas={[]}
          grupos={grupos(gs)}
          color={NEGRO}
          encabezado="regla"
          fondoGrupo="#F2F2F2"
          relleno={{ vertical: 4, horizontal: 4 }}
          clave={(p) => p.pedidoId}
        />
      ) : (
        <Text style={s.vacio}>{vacia}</Text>
      )}
    </View>
  );
}

/** Los ingresos por completar, como en la pantalla: no son pendientes, así que van sin casilla. */
function PorCompletar({ ingresos }: { ingresos: readonly IngresoEnLista[] }) {
  if (!ingresos.length) return null;
  return (
    <View>
      <View style={s.seccion} minPresenceAhead={40}>
        <Text style={s.tituloSeccion}>{tituloPorCompletar(ingresos.length)}</Text>
      </View>
      {ingresos.map((x) => (
        <View key={x.estanciaId} style={s.ingreso} wrap={false}>
          <Text style={[s.pedido, { fontWeight: PESO.semi }]}>{`${x.lugar} · ${x.nombre}`}</Text>
          <Text style={s.detalle}>{renglonPorCompletar(x.faltan).join("")}</Text>
        </View>
      ))}
    </View>
  );
}

export function PlantillaPendientesDeHoy({ datos }: { datos: DatosPendientesDeHoyImpreso }) {
  const { lista } = datos;
  return (
    <DocumentoPDF
      titulo="Pendientes"
      subtitulo={`${datos.dia} · ${datos.alcance}`}
      membrete={{ color: NEGRO, logo: null, unidad: datos.unidad, servicio: datos.servicio }}
      leyenda={datos.leyenda}
      generadoEn={datos.generadoEn}
      zona={lista.zona}
      tamano="carta"
      orientacion="vertical"
      monocromo
      rotuloPagina="Hoja"
    >
      <Seccion
        titulo="Pendientes"
        cuenta={resumenDeHoy(lista.cuentas)}
        gs={lista.grupos}
        fecha={lista.fecha}
        zona={lista.zona}
        ahora={lista.generadoEn || undefined}
        vacia="No hay pendientes."
      />
      <PorCompletar ingresos={lista.porCompletar} />
    </DocumentoPDF>
  );
}
