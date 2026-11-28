import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { estanciaProlongada, fueraDeCorte, LAB, sangradoSugiereHb, type ClaveLab } from "@/lib/dominio/laboratorios";
import { coloresDeMembrete, DocumentoPDF } from "../DocumentoPDF";
import { fechaCorta, fechaLarga, numero, porcentaje, sumarDias, tituloBitacora } from "../formato";
import { TINTA, TONO, type Tono } from "../paleta";
import { Pastilla } from "../Pastilla";
import { TablaPDF, type ColumnaPDF } from "../TablaPDF";
import { PESO, TABULAR } from "../tipografia";
import {
  COLUMNAS_CENSO_FABRICA,
  type CirugiaDiaPrevio,
  type ColumnaCenso,
  type DatosCenso,
  type EstadoCenso,
  type OpcionesCenso,
  type PacienteCenso,
  type ResultadoValoracion,
  type SalidaOperado,
  type ValoracionCenso,
} from "./censo-datos";

/** Tamaño base del texto del censo, en puntos. */
export const LETRA_CENSO = 6.1;
const LETRA_CHICA = 5.4;
const INTERLINEA = 1.18;

const e = StyleSheet.create({
  texto: { fontSize: LETRA_CENSO, lineHeight: INTERLINEA },
  fuerte: { fontSize: LETRA_CENSO, lineHeight: INTERLINEA, fontWeight: PESO.semi },
  medio: { fontSize: LETRA_CENSO, lineHeight: INTERLINEA, fontWeight: PESO.medio },
  chico: { fontSize: LETRA_CHICA, lineHeight: INTERLINEA, color: TINTA.secundaria },
  vacio: { fontSize: LETRA_CENSO, color: TINTA.lineaFuerte },
  fila: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  lab: { flexDirection: "row", marginRight: 4 },
  ficha: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  ficha2: { flexDirection: "row", flexWrap: "wrap" },
  contadores: { flexDirection: "row", borderRadius: 4, marginBottom: 6, paddingVertical: 4 },
  contador: { flexGrow: 1, flexBasis: 0, paddingHorizontal: 8, borderLeftWidth: 0.5, borderLeftColor: TINTA.lineaFuerte },
  cifra: { fontSize: 12, fontWeight: PESO.semi, lineHeight: 1.1 },
  etiquetaCifra: { fontSize: 6, color: TINTA.secundaria, marginTop: 1 },
  seccion: { flexDirection: "row", alignItems: "flex-end", marginTop: 5, marginBottom: 2.5 },
  tituloSeccion: { fontSize: 8, fontWeight: PESO.semi },
  cuentaSeccion: { fontSize: 6.8, color: TINTA.secundaria, marginLeft: 5, marginBottom: 0.4 },
});

// Nota de composición: en texto con tramos anidados, ningún tramo empieza con
// espacio; react-pdf pone un guion al partir renglón en esa frontera.

// ── Catálogos de presentación ─────────────────────────────────────────────

const ESTADOS: Record<EstadoCenso, { texto: string; tono: Tono }> = {
  recien_ingresado: { texto: "Recién ingresado", tono: TONO.gris },
  listo_para_programar: { texto: "Listo para programar", tono: TONO.verde },
  programado: { texto: "Programado", tono: TONO.azul },
  en_evolucion: { texto: "En evolución", tono: TONO.ambar },
  prealta: { texto: "Prealta", tono: TONO.teal },
  listo_para_alta: { texto: "Listo para alta", tono: TONO.verde },
  alta_demorada: { texto: "Alta demorada", tono: TONO.rojo },
};

const VALORACION: Record<ResultadoValoracion, { texto: string; tono: Tono }> = {
  pendiente: { texto: "Pendiente", tono: TONO.gris },
  apto: { texto: "Apto", tono: TONO.verde },
  no_apto: { texto: "No apto", tono: TONO.rojo },
  condicionada: { texto: "Condicionada", tono: TONO.ambar },
  no_requiere: { texto: "No requiere", tono: TONO.gris },
};

const SALIDAS: Record<SalidaOperado, { texto: string; tono: Tono }> = {
  alta: { texto: "Alta", tono: TONO.verde },
  prealta: { texto: "Prealta", tono: TONO.teal },
  en_evolucion: { texto: "En evolución", tono: TONO.ambar },
};

const ORDEN_LABS: ClaveLab[] = ["hb", "tp", "plaquetas", "glucosa", "tsh"];

// ── Celdas ────────────────────────────────────────────────────────────────

const Vacio = () => <Text style={e.vacio}>—</Text>;

type Visibles = ReadonlySet<ColumnaCenso>;

function CeldaNombre({ p, visibles }: { p: PacienteCenso; visibles: Visibles }) {
  const edadSexo = !visibles.has("edadSexo") && (p.edad !== null || p.sexo) ? [p.edad ?? "", p.sexo ?? ""].join(" ").trim() : null;
  const afiliacion = visibles.has("afiliacion") ? null : p.nss ? [p.nss, p.agregado].filter(Boolean).join(" · ") : "NSS provisional";
  return (
    <View>
      <View style={e.ficha}>
        <Text style={[e.fuerte, { flexShrink: 1 }]}>{p.nombre}</Text>
        {edadSexo ? <Text style={[e.texto, TABULAR, { color: TINTA.secundaria, marginLeft: 3 }]}>{edadSexo}</Text> : null}
      </View>
      {afiliacion ? <Text style={[e.chico, TABULAR]}>{afiliacion}</Text> : null}
      {p.alergias.length > 0 || p.anticoagulante !== null ? (
        <View style={e.fila}>
          {p.alergias.length > 0 ? (
            <Pastilla solida tono={TONO.rojo} tamano={5.2} texto={`ALERGIA: ${p.alergias.join(", ")}`} />
          ) : null}
          {p.anticoagulante !== null ? (
            <Pastilla solida tono={TONO.lila} tamano={5.2} texto={p.anticoagulante ? `ANTICOAG: ${p.anticoagulante}` : "ANTICOAGULADO"} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function CeldaIngreso({ p }: { p: PacienteCenso }) {
  const larga = estanciaProlongada(p.diasEstancia);
  return (
    <View>
      <Text style={[e.texto, TABULAR]}>{fechaCorta(p.ingreso)}</Text>
      {larga ? (
        <Pastilla tono={TONO.rojo} tamano={5.3} texto={`${p.diasEstancia} días`} />
      ) : (
        <Text style={[e.chico, TABULAR]}>
          {p.diasEstancia} {p.diasEstancia === 1 ? "día" : "días"}
        </Text>
      )}
    </View>
  );
}

function CeldaDiagnostico({ p }: { p: PacienteCenso }) {
  const { texto, cie10, comorbilidades } = p.diagnostico;
  const extra = [cie10, comorbilidades.join(", ")].filter(Boolean).join(" · ");
  return (
    <Text style={e.texto}>
      {extra ? `${texto} ` : texto}
      {extra ? <Text style={{ fontSize: LETRA_CHICA, color: TINTA.secundaria }}>{extra}</Text> : null}
    </Text>
  );
}

function CeldaEstado({ p, visibles }: { p: PacienteCenso; visibles: Visibles }) {
  const estado = ESTADOS[p.estado];
  const texto = p.estado === "programado" && p.fechaCirugia ? `${estado.texto} ${fechaCorta(p.fechaCirugia)}` : estado.texto;
  return (
    <View>
      <Pastilla tono={estado.tono} tamano={5.3} texto={texto} />
      {!visibles.has("tercerNivel") && p.tercerNivel ? <IndicadorTercerNivel p={p} /> : null}
    </View>
  );
}

function IndicadorTercerNivel({ p }: { p: PacienteCenso }) {
  if (!p.tercerNivel) return null;
  const { fecha, folio } = p.tercerNivel;
  return (
    <View>
      <Pastilla tono={TONO.lila} tamano={5.3} texto={fecha ? `3.er nivel ${fechaCorta(fecha)}` : "3.er nivel"} />
      {folio ? <Text style={e.chico}>{folio}</Text> : null}
    </View>
  );
}

/** Un solo párrafo: motivo de gravedad (rojo), motivo del estado (ámbar) y pendientes. */
function CeldaPendientes({ p }: { p: PacienteCenso }) {
  const partes: { texto: string; color?: string }[] = [];
  if (p.grave && p.graveMotivo) partes.push({ texto: `Grave: ${p.graveMotivo}.`, color: TONO.rojo.tinta });
  if (p.estadoMotivo) partes.push({ texto: `${p.estadoMotivo}.`, color: TONO.ambar.tinta });
  if (p.pendientes.length > 0) partes.push({ texto: p.pendientes.join(" / ") });
  if (partes.length === 0) return <Vacio />;
  return (
    <Text style={e.texto}>
      {partes.map((parte, i) => (
        <Text key={i} style={parte.color ? { color: parte.color, fontWeight: PESO.medio } : {}}>
          {i < partes.length - 1 ? `${parte.texto} ` : parte.texto}
        </Text>
      ))}
    </Text>
  );
}

function CeldaLaboratorios({ p }: { p: PacienteCenso }) {
  // Agrupa por fecha de toma: "27/11  Hb 9.2  TP 13.1  Plaq 142,000"
  const grupos = new Map<string, { clave: ClaveLab; valor: number }[]>();
  for (const clave of ORDEN_LABS) {
    const m = p.laboratorios[clave];
    if (!m) continue;
    const lista = grupos.get(m.fecha) ?? [];
    lista.push({ clave, valor: m.valor });
    grupos.set(m.fecha, lista);
  }
  if (grupos.size === 0) return <Text style={e.chico}>Sin laboratorios</Text>;
  const fechas = [...grupos.keys()].sort().reverse();
  return (
    <View>
      {fechas.map((fecha) => (
        <View key={fecha} style={e.fila}>
          <Text style={[e.chico, TABULAR, { color: TINTA.terciaria, marginRight: 4 }]}>{fechaCorta(fecha)}</Text>
          {grupos.get(fecha)!.map(({ clave, valor }) => {
            const fuera = fueraDeCorte(clave, valor);
            const flecha = fuera ? (clave === "tp" || clave === "glucosa" ? " ▲" : " ▼") : "";
            return (
              <View key={clave} style={e.lab} wrap={false}>
                <Text style={[e.texto, { color: TINTA.secundaria }]}>{`${LAB[clave].etiqueta} `}</Text>
                <Text
                  style={[
                    e.texto,
                    TABULAR,
                    fuera ? { color: TONO.rojo.tinta, fontWeight: PESO.semi } : { fontWeight: PESO.medio },
                  ]}
                >
                  {numero(valor, clave === "hb" || clave === "tp" ? 1 : undefined)}
                  {flecha}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** "VPO Apto Goldman I 27/11": piezas que no se parten; baja de renglón solo si no cabe. */
function LineaValoracion({ sigla, v }: { sigla: string; v: ValoracionCenso | null }) {
  const r = VALORACION[v?.resultado ?? "pendiente"];
  const detalle = [v?.riesgo, v?.fecha ? fechaCorta(v.fecha) : null].filter(Boolean).join(" ");
  return (
    <View style={e.ficha2}>
      <Text style={[e.texto, { fontWeight: PESO.semi, color: TINTA.secundaria, marginRight: 2 }]}>{sigla}</Text>
      <Text style={[e.texto, { color: r.tono.tinta, fontWeight: PESO.semi, marginRight: 3 }]}>{r.texto}</Text>
      {detalle ? <Text style={[e.chico, TABULAR, { paddingTop: 0.5 }]}>{detalle}</Text> : null}
    </View>
  );
}

function CeldaValoraciones({ p }: { p: PacienteCenso }) {
  return (
    <View>
      <LineaValoracion sigla="VPO" v={p.vpo} />
      <LineaValoracion sigla="VPA" v={p.vpa} />
    </View>
  );
}

// ── Columnas ──────────────────────────────────────────────────────────────

type FilaCenso = PacienteCenso & { n: number };

function definirColumnas(visibles: Visibles): Record<ColumnaCenso, ColumnaPDF<FilaCenso>> {
  return {
    numero: {
      titulo: "#",
      ancho: 0.55,
      alinear: "right",
      valor: (p) => <Text style={[e.chico, TABULAR, { textAlign: "right" }]}>{p.n}</Text>,
    },
    cama: { titulo: "Cama", ancho: 1.4, valor: (p) => <Text style={e.fuerte}>{p.cama ?? "—"}</Text> },
    afiliacion: {
      titulo: "NSS / agregado",
      ancho: 2.9,
      valor: (p) =>
        p.nss ? (
          <View>
            <Text style={[e.texto, TABULAR]}>{p.nss}</Text>
            {p.agregado ? <Text style={[e.chico, TABULAR]}>{p.agregado}</Text> : null}
          </View>
        ) : (
          <Text style={[e.chico, { color: TONO.ambar.tinta }]}>Provisional</Text>
        ),
    },
    nombre: { titulo: "Paciente", ancho: 4.7, valor: (p) => <CeldaNombre p={p} visibles={visibles} /> },
    edadSexo: {
      titulo: "Edad",
      ancho: 1.1,
      valor: (p) => <Text style={[e.texto, TABULAR]}>{[p.edad ?? "—", p.sexo ?? ""].join(" ").trim()}</Text>,
    },
    ingreso: { titulo: "Ingreso", ancho: 1.55, valor: (p) => <CeldaIngreso p={p} /> },
    diagnostico: { titulo: "Diagnóstico", ancho: 7.9, valor: (p) => <CeldaDiagnostico p={p} /> },
    medico: {
      titulo: "Médico tratante",
      ancho: 2.3,
      valor: (p) => (p.medicoTratante ? <Text style={e.texto}>{p.medicoTratante}</Text> : <Vacio />),
    },
    estado: { titulo: "Estado", ancho: 3.5, valor: (p) => <CeldaEstado p={p} visibles={visibles} /> },
    pendientes: { titulo: "Pendientes", ancho: 7.7, valor: (p) => <CeldaPendientes p={p} /> },
    laboratorios: { titulo: "Laboratorios", ancho: 6.4, valor: (p) => <CeldaLaboratorios p={p} /> },
    valoraciones: { titulo: "Valoraciones", ancho: 4.3, valor: (p) => <CeldaValoraciones p={p} /> },
    tercerNivel: { titulo: "3.er nivel", ancho: 2, valor: (p) => <IndicadorTercerNivel p={p} /> },
  };
}

const COLUMNAS_CIRUGIA: ColumnaPDF<CirugiaDiaPrevio>[] = [
  { titulo: "Cama", ancho: 1.4, valor: (c) => <Text style={e.fuerte}>{c.cama ?? "—"}</Text> },
  { titulo: "Paciente", ancho: 4.7, valor: (c) => <Text style={e.fuerte}>{c.paciente}</Text> },
  {
    titulo: "Cirugía planeada / realizada",
    ancho: 9.75,
    valor: (c) => (
      <View>
        <Text style={e.texto}>{c.planeada}</Text>
        {c.fueLaPlaneada ? (
          <Text style={[e.chico, { color: TONO.verde.tinta }]}>Se realizó la planeada</Text>
        ) : (
          <Text style={[e.texto, { color: TONO.ambar.tinta }]}>
            <Text style={{ fontWeight: PESO.semi }}>Realizada: </Text>
            {c.realizada ?? "sin registrar"}
          </Text>
        )}
      </View>
    ),
  },
  { titulo: "Cirujano", ancho: 2.5, valor: (c) => <Text style={e.texto}>{c.cirujano}</Text> },
  {
    titulo: "Sangrado",
    ancho: 2.2,
    valor: (c) =>
      c.sangradoMl === null ? (
        <Vacio />
      ) : (
        <View>
          <Text style={[e.medio, TABULAR]}>{numero(c.sangradoMl)} ml</Text>
          {sangradoSugiereHb(c.sangradoMl) ? <Pastilla tono={TONO.ambar} tamano={5.3} texto="Sugerir Hb" /> : null}
        </View>
      ),
  },
  {
    titulo: "Complicaciones",
    ancho: 5.8,
    valor: (c) =>
      c.complicaciones.length === 0 ? (
        <Text style={e.chico}>Sin complicaciones</Text>
      ) : (
        <Text style={[e.medio, { color: TONO.rojo.tinta }]}>{c.complicaciones.join(" / ")}</Text>
      ),
  },
  {
    titulo: "Material",
    ancho: 8,
    valor: (c) =>
      c.material.length === 0 ? <Text style={e.chico}>Sin material</Text> : <Text style={e.texto}>{c.material.join(" / ")}</Text>,
  },
  {
    titulo: "Salida",
    ancho: 3.4,
    valor: (c) => (
      <View>
        <Pastilla tono={SALIDAS[c.salida].tono} tamano={5.3} texto={SALIDAS[c.salida].texto} />
        {c.salidaMotivo ? <Text style={e.chico}>{c.salidaMotivo}</Text> : null}
      </View>
    ),
  },
];

// ── Piezas ────────────────────────────────────────────────────────────────

function Contadores({ datos, fondo }: { datos: DatosCenso; fondo: string }) {
  const c = datos.contadores;
  const items: { cifra: string; etiqueta: string; tono?: string }[] = [
    { cifra: String(c.hospitalizados), etiqueta: "Hospitalizados" },
    { cifra: String(c.ingresos), etiqueta: "Ingresos" },
    { cifra: String(c.egresos), etiqueta: "Egresos" },
    { cifra: String(c.pendientesDeEgresar), etiqueta: "Pendientes de egresar" },
    {
      cifra: `${c.estanciaProlongada}`,
      etiqueta: `Estancia > 7 días · ${porcentaje(c.estanciaProlongada, c.hospitalizados)}`,
      tono: c.estanciaProlongada > 0 ? TONO.rojo.tinta : undefined,
    },
    { cifra: String(c.cirugiasRealizadas), etiqueta: "Cirugías realizadas" },
    {
      cifra: c.camas ? porcentaje(c.hospitalizados, c.camas) : "—",
      etiqueta: c.camas ? `Ocupación · ${c.hospitalizados} de ${c.camas} camas` : "Ocupación (sin camas)",
    },
  ];
  return (
    <View style={[e.contadores, { backgroundColor: fondo }]}>
      {items.map((it, i) => (
        <View key={it.etiqueta} style={[e.contador, i === 0 ? { borderLeftWidth: 0 } : {}]}>
          <Text style={[e.cifra, TABULAR, it.tono ? { color: it.tono } : {}]}>{it.cifra}</Text>
          <Text style={e.etiquetaCifra}>{it.etiqueta}</Text>
        </View>
      ))}
    </View>
  );
}

function TituloSeccion({ titulo, cuenta, color }: { titulo: string; cuenta?: string; color: string }) {
  return (
    <View style={e.seccion} minPresenceAhead={36}>
      <Text style={[e.tituloSeccion, { color }]}>{titulo}</Text>
      {cuenta ? <Text style={e.cuentaSeccion}>{cuenta}</Text> : null}
    </View>
  );
}

const RELLENO = { vertical: 2.2, horizontal: 2.6 };

// ── Plantilla ─────────────────────────────────────────────────────────────

/**
 * Censo impreso (bitácora del día). Horizontal, denso: graves arriba, luego el
 * resto del piso y al final las cirugías realizadas el día previo.
 */
export function PlantillaCenso({ datos, opciones = {} }: { datos: DatosCenso; opciones?: OpcionesCenso }) {
  const colores = coloresDeMembrete(datos.membrete);
  const claves = opciones.columnas ?? COLUMNAS_CENSO_FABRICA;
  const definidas = definirColumnas(new Set(claves));
  const columnas = claves.map((k) => definidas[k]);

  const numerados = datos.pacientes.map((p) => ({ ...p }));
  const graves = numerados.filter((p) => p.grave).map((p, i) => ({ ...p, n: i + 1 }));
  const resto = numerados.filter((p) => !p.grave).map((p, i) => ({ ...p, n: graves.length + i + 1 }));
  const resalte = (p: PacienteCenso) => (p.tercerNivel ? { backgroundColor: "#F8F5FD" } : undefined);
  const diaPrevio = sumarDias(datos.fechaBitacora, -1);

  return (
    <DocumentoPDF
      titulo={tituloBitacora(datos.fechaBitacora)}
      subtitulo={`Corte 07:00 a 06:59 · ${datos.pacientes.length} pacientes en piso`}
      membrete={datos.membrete}
      leyenda={datos.leyenda}
      generadoEn={datos.generadoEn}
      tamano={opciones.tamano ?? "carta"}
      orientacion="horizontal"
      margen={18}
      tamanoLetra={LETRA_CENSO}
    >
      <Contadores datos={datos} fondo={colores.suave} />

      {graves.length > 0 ? (
        <View>
          <TituloSeccion titulo="Graves" cuenta={String(graves.length)} color={TONO.rojo.tinta} />
          <TablaPDF
            columnas={columnas}
            filas={graves}
            color={TONO.rojo.tinta}
            clave={(p) => p.id}
            relleno={RELLENO}
          />
        </View>
      ) : null}

      <TituloSeccion titulo="Pacientes en piso" cuenta={String(resto.length)} color={colores.principal} />
      <TablaPDF
        columnas={columnas}
        filas={resto}
        color={colores.principal}
        clave={(p) => p.id}
        estiloFila={resalte}
        relleno={RELLENO}
        vacia="Sin pacientes en piso."
      />

      <View break={false}>
        <TituloSeccion
          titulo="Cirugías realizadas el día previo"
          cuenta={`${fechaLarga(diaPrevio)} · ${datos.cirugiasDiaPrevio.length}`}
          color={colores.principal}
        />
        <TablaPDF
          columnas={COLUMNAS_CIRUGIA}
          filas={datos.cirugiasDiaPrevio}
          color={colores.principal}
          clave={(c) => c.id}
          relleno={RELLENO}
          vacia="No se registraron cirugías el día previo."
        />
      </View>
    </DocumentoPDF>
  );
}
