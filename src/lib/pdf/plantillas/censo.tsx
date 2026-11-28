import { Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { estanciaProlongada, fueraDeCorte, LAB, sangradoSugiereHb, type ClaveLab } from "@/lib/dominio/laboratorios";
import { coloresDeMembrete, DocumentoPDF } from "../DocumentoPDF";
import { fechaCorta, fechaLarga, numero, porcentaje, sumarDias, tituloBitacora } from "../formato";
import { TINTA, TONO, type Tono } from "../paleta";
import { Pastilla } from "../Pastilla";
import { TablaPDF, type ColumnaPDF } from "../TablaPDF";
import { PESO, TABULAR } from "../tipografia";
import {
  COLUMNAS_CENSO_COMPACTA,
  COLUMNAS_CENSO_FABRICA,
  type CirugiaDiaPrevio,
  type ColumnaCenso,
  type DatosCenso,
  type DensidadCenso,
  type EstadoCenso,
  type EstudioImagen,
  type OpcionesCenso,
  type PacienteCenso,
  type ResultadoValoracion,
  type SalidaOperado,
  type ValoracionCenso,
  type ViaIngreso,
} from "./censo-datos";

// Nota de composición: en texto con tramos anidados, ningún tramo empieza con
// espacio; react-pdf pone un guion al partir renglón en esa frontera.

// ── Medidas por densidad ──────────────────────────────────────────────────

interface Medidas {
  compacta: boolean;
  /** Letra de datos y de datos secundarios, en puntos. */
  letra: number;
  chica: number;
  interlinea: number;
  relleno: { vertical: number; horizontal: number };
  pastilla: number;
  margen: number;
  encabezadoTabla: number;
  anchos: Record<ColumnaCenso, number>;
}

/** Densidad de fábrica del censo impreso (decisión del 28-nov-2026: lo más compacto posible). */
export const DENSIDAD_CENSO_FABRICA: DensidadCenso = "compacta";

const MEDIDAS: Record<DensidadCenso, Medidas> = {
  compacta: {
    compacta: true,
    letra: 5,
    chica: 4.5,
    interlinea: 1.1,
    relleno: { vertical: 1, horizontal: 1.6 },
    pastilla: 4.2,
    margen: 21, // 7.4 mm: seguro para impresoras de oficina
    encabezadoTabla: 4.9,
    anchos: {
      numero: 0.5,
      cama: 1.15,
      nss: 2.05,
      agregado: 1.7,
      nombre: 3.5,
      edad: 0.8,
      genero: 1.1,
      edadGenero: 0.95,
      ingreso: 1.6,
      viaIngreso: 1.8,
      diagnostico: 7.2,
      medico: 1.75,
      estado: 2.75,
      laboratorios: 6,
      pendientes: 7.6,
      valoraciones: 4.8,
      tipoSangre: 1,
      estudiosImagen: 1.4,
      tercerNivel: 1.6,
    },
  },
  comoda: {
    compacta: false,
    letra: 6.1,
    chica: 5.4,
    interlinea: 1.18,
    relleno: { vertical: 2.2, horizontal: 2.6 },
    pastilla: 5.3,
    margen: 18,
    encabezadoTabla: 6.8,
    anchos: {
      numero: 0.55,
      cama: 1.45,
      nss: 2.75,
      agregado: 2.35,
      nombre: 4.3,
      edad: 1.05,
      genero: 1.55,
      edadGenero: 1.5,
      ingreso: 1.75,
      viaIngreso: 2.4,
      diagnostico: 7.2,
      medico: 2.3,
      estado: 3.7,
      laboratorios: 6.2,
      pendientes: 7.1,
      valoraciones: 4.1,
      tipoSangre: 1.5,
      estudiosImagen: 2,
      tercerNivel: 2,
    },
  },
};

/** Tamaño de letra de datos según densidad (para reportes y pruebas). */
export const LETRA_CENSO = { compacta: MEDIDAS.compacta.letra, comoda: MEDIDAS.comoda.letra };

function crearEstilos(m: Medidas) {
  return StyleSheet.create({
    texto: { fontSize: m.letra, lineHeight: m.interlinea },
    fuerte: { fontSize: m.letra, lineHeight: m.interlinea, fontWeight: PESO.semi },
    medio: { fontSize: m.letra, lineHeight: m.interlinea, fontWeight: PESO.medio },
    chico: { fontSize: m.chica, lineHeight: m.interlinea, color: TINTA.secundaria },
    vacio: { fontSize: m.letra, color: TINTA.lineaFuerte },
    fila: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
    ficha: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
    lab: { flexDirection: "row", marginRight: 4 },
    ficha2: { flexDirection: "row", flexWrap: "wrap" },
    contadores: { flexDirection: "row", borderRadius: 4, marginBottom: 6, paddingVertical: 4 },
    contador: { flexGrow: 1, flexBasis: 0, paddingHorizontal: 8, borderLeftWidth: 0.5, borderLeftColor: TINTA.lineaFuerte },
    cifra: { fontSize: 12, fontWeight: PESO.semi, lineHeight: 1.1 },
    etiquetaCifra: { fontSize: 6, color: TINTA.secundaria, marginTop: 1 },
    seccion: m.compacta
      ? { flexDirection: "row", alignItems: "flex-end", marginTop: 2.5, marginBottom: 1 }
      : { flexDirection: "row", alignItems: "flex-end", marginTop: 5, marginBottom: 2.5 },
    tituloSeccion: { fontSize: m.compacta ? 5.8 : 8, fontWeight: PESO.semi },
    cuentaSeccion: { fontSize: m.compacta ? 5 : 6.8, color: TINTA.secundaria, marginLeft: 4 },
  });
}

const ESTILOS = { compacta: crearEstilos(MEDIDAS.compacta), comoda: crearEstilos(MEDIDAS.comoda) };

/** Medidas + estilos de la densidad en curso; viaja a cada celda. */
interface Kit {
  m: Medidas;
  e: ReturnType<typeof crearEstilos>;
  visibles: ReadonlySet<ColumnaCenso>;
}

// ── Catálogos de presentación ─────────────────────────────────────────────

const ESTADOS: Record<EstadoCenso, { texto: string; corto: string; tono: Tono }> = {
  recien_ingresado: { texto: "Recién ingresado", corto: "Recién ingresado", tono: TONO.gris },
  listo_para_programar: { texto: "Listo para programar", corto: "Listo p/ programar", tono: TONO.verde },
  programado: { texto: "Programado", corto: "Programado", tono: TONO.azul },
  en_evolucion: { texto: "En evolución", corto: "En evolución", tono: TONO.ambar },
  prealta: { texto: "Prealta", corto: "Prealta", tono: TONO.teal },
  listo_para_alta: { texto: "Listo para alta", corto: "Listo p/ alta", tono: TONO.verde },
  alta_demorada: { texto: "Alta demorada", corto: "Alta demorada", tono: TONO.rojo },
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

const VIAS: Record<ViaIngreso, string> = {
  posquirurgico: "Posquirúrgico",
  urgencias: "Urgencias",
  otro_servicio: "Otro servicio",
  consulta_externa: "Consulta externa",
};

const IMAGEN: Record<EstudioImagen, string> = { radiografia: "Rx", tac: "TAC", rm: "RM" };

const ORDEN_LABS: ClaveLab[] = ["hb", "tp", "plaquetas", "glucosa", "tsh"];

/** En compacta se omite el tratamiento ("Dr.", "Dra."): no es dato clínico. */
const sinTratamiento = (nombre: string) => nombre.replace(/^(Dra?\.|Dr\.)\s+/, "");

// ── Celdas ────────────────────────────────────────────────────────────────

const Vacio = ({ k }: { k: Kit }) => <Text style={k.e.vacio}>—</Text>;

/** Reloj de arena dibujado (Inter no trae el glifo ⏳). */
function IconoEspera({ color, lado }: { color: string; lado: number }) {
  return (
    <Svg width={lado} height={lado} viewBox="0 0 10 10">
      <Path d="M1.5 0.5h7v1.6L5.9 5l2.6 2.9v1.6h-7V7.9L4.1 5 1.5 2.1z" fill={color} />
    </Svg>
  );
}

function CeldaCama({ p, k }: { p: PacienteCenso; k: Kit }) {
  if (p.cama) return <Text style={k.e.fuerte}>{p.cama}</Text>;
  const color = TONO.ambar.tinta;
  return (
    <View style={k.m.compacta ? { flexDirection: "row", alignItems: "center" } : {}}>
      <IconoEspera color={color} lado={k.m.letra + 0.5} />
      <Text style={[k.e.chico, { color, fontWeight: PESO.semi, marginLeft: k.m.compacta ? 1 : 0 }]}>
        {k.m.compacta ? "Espera" : "En espera"}
      </Text>
    </View>
  );
}

function Marcas({ p, k }: { p: PacienteCenso; k: Kit }) {
  const otro = p.otroServicio ?? (p.viaIngreso === "otro_servicio" ? "otro servicio" : null);
  if (p.alergias.length === 0 && p.anticoagulante === null && !otro) return null;
  const t = k.m.pastilla;
  return (
    <View style={k.e.fila}>
      {p.alergias.length > 0 ? <Pastilla solida tono={TONO.rojo} tamano={t} texto={`ALERGIA ${p.alergias.join(", ")}`} /> : null}
      {p.anticoagulante !== null ? (
        <Pastilla solida tono={TONO.lila} tamano={t} texto={p.anticoagulante ? `ANTICOAG ${p.anticoagulante}` : "ANTICOAGULADO"} />
      ) : null}
      {otro ? <Pastilla tono={TONO.azul} tamano={t} texto={k.m.compacta ? `De ${otro}` : `A cargo de ${otro}`} /> : null}
    </View>
  );
}

function CeldaNombre({ p, k }: { p: PacienteCenso; k: Kit }) {
  const v = k.visibles;
  // Lo que no tenga columna visible se imprime aquí, en pequeño, para no perderlo.
  const conEdad = v.has("edad") || v.has("edadGenero");
  const conGenero = v.has("genero") || v.has("edadGenero");
  const edadSexo = [!conEdad ? p.edad : null, !conGenero ? p.sexo : null].filter((x) => x !== null && x !== undefined).join(" ");
  const afiliacion = [!v.has("nss") ? (p.nss ?? "NSS provisional") : null, !v.has("agregado") ? p.agregado : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <View>
      <View style={k.e.ficha}>
        <Text style={[k.e.fuerte, { flexShrink: 1 }]}>{p.nombre}</Text>
        {edadSexo ? <Text style={[k.e.texto, TABULAR, { color: TINTA.secundaria, marginLeft: 3 }]}>{edadSexo}</Text> : null}
      </View>
      {afiliacion ? <Text style={[k.e.chico, TABULAR]}>{afiliacion}</Text> : null}
      <Marcas p={p} k={k} />
    </View>
  );
}

function CeldaIngreso({ p, k }: { p: PacienteCenso; k: Kit }) {
  const larga = estanciaProlongada(p.diasEstancia);
  if (k.m.compacta) {
    // Una línea: "17/11 11d", con los días en rojo si pasan de 7.
    return (
      <Text style={[k.e.texto, TABULAR]}>
        {`${fechaCorta(p.ingreso)} `}
        <Text style={larga ? { color: TONO.rojo.tinta, fontWeight: PESO.semi } : { color: TINTA.secundaria }}>{`${p.diasEstancia}d`}</Text>
      </Text>
    );
  }
  return (
    <View>
      <Text style={[k.e.texto, TABULAR]}>{fechaCorta(p.ingreso)}</Text>
      {larga ? (
        <Pastilla tono={TONO.rojo} tamano={k.m.pastilla} texto={`${p.diasEstancia} días`} />
      ) : (
        <Text style={[k.e.chico, TABULAR]}>
          {p.diasEstancia} {p.diasEstancia === 1 ? "día" : "días"}
        </Text>
      )}
    </View>
  );
}

function CeldaDiagnostico({ p, k }: { p: PacienteCenso; k: Kit }) {
  const { texto, cie10, comorbilidades } = p.diagnostico;
  const extra = [cie10, comorbilidades.join(", ")].filter(Boolean).join(" · ");
  return (
    <Text style={k.e.texto}>
      {extra ? `${texto} ` : texto}
      {extra ? <Text style={{ fontSize: k.m.chica, color: TINTA.secundaria }}>{extra}</Text> : null}
    </Text>
  );
}

function IndicadorTercerNivel({ p, k }: { p: PacienteCenso; k: Kit }) {
  if (!p.tercerNivel) return null;
  const { fecha, folio } = p.tercerNivel;
  return (
    <View>
      <Pastilla tono={TONO.lila} tamano={k.m.pastilla} texto={fecha ? `3.er nivel ${fechaCorta(fecha)}` : "3.er nivel"} />
      {folio ? <Text style={k.e.chico}>{folio}</Text> : null}
    </View>
  );
}

function CeldaEstado({ p, k }: { p: PacienteCenso; k: Kit }) {
  const estado = ESTADOS[p.estado];
  const nombre = k.m.compacta ? estado.corto : estado.texto;
  const texto = p.estado === "programado" && p.fechaCirugia ? `${nombre} ${fechaCorta(p.fechaCirugia)}` : nombre;
  return (
    <View>
      <Pastilla tono={estado.tono} tamano={k.m.pastilla} texto={texto} />
      {!k.visibles.has("tercerNivel") && p.tercerNivel ? <IndicadorTercerNivel p={p} k={k} /> : null}
    </View>
  );
}

/** Un solo párrafo: motivo de gravedad (rojo), motivo del estado (ámbar) y pendientes. */
function CeldaPendientes({ p, k }: { p: PacienteCenso; k: Kit }) {
  const partes: { texto: string; color?: string }[] = [];
  if (p.grave && p.graveMotivo) partes.push({ texto: `Grave: ${p.graveMotivo}.`, color: TONO.rojo.tinta });
  if (p.estadoMotivo) partes.push({ texto: `${p.estadoMotivo}.`, color: TONO.ambar.tinta });
  if (p.pendientes.length > 0) partes.push({ texto: p.pendientes.join(" / ") });
  if (partes.length === 0) return <Vacio k={k} />;
  return (
    <Text style={k.e.texto}>
      {partes.map((parte, i) => (
        <Text key={i} style={parte.color ? { color: parte.color, fontWeight: PESO.medio } : {}}>
          {i < partes.length - 1 ? `${parte.texto} ` : parte.texto}
        </Text>
      ))}
    </Text>
  );
}

function gruposLab(p: PacienteCenso): [string, { clave: ClaveLab; valor: number }[]][] {
  const grupos = new Map<string, { clave: ClaveLab; valor: number }[]>();
  for (const clave of ORDEN_LABS) {
    const m = p.laboratorios[clave];
    if (!m) continue;
    const lista = grupos.get(m.fecha) ?? [];
    lista.push({ clave, valor: m.valor });
    grupos.set(m.fecha, lista);
  }
  return [...grupos.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

function valorLab(clave: ClaveLab, valor: number): { texto: string; fuera: boolean } {
  const fuera = fueraDeCorte(clave, valor);
  const flecha = fuera ? (clave === "tp" || clave === "glucosa" ? "▲" : "▼") : "";
  return { texto: `${numero(valor, clave === "hb" || clave === "tp" ? 1 : undefined)}${flecha}`, fuera };
}

function CeldaLaboratorios({ p, k }: { p: PacienteCenso; k: Kit }) {
  const grupos = gruposLab(p);
  if (grupos.length === 0) return <Text style={k.e.chico}>Sin laboratorios</Text>;
  if (k.m.compacta) {
    // Línea corrida: "28/11 Hb 8.4▼ TP 16.2▲ Plaq 138,000▼ | 27/11 Glu 110". Cada dato es
    // una pieza que no se parte: la etiqueta nunca queda separada de su valor.
    return (
      <View style={k.e.fila}>
        {grupos.map(([fecha, labs], g) => (
          <View key={fecha} style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Text style={[k.e.texto, TABULAR, { color: TINTA.terciaria, marginRight: 2 }]}>
              {g > 0 ? `| ${fechaCorta(fecha)}` : fechaCorta(fecha)}
            </Text>
            {labs.map(({ clave, valor }) => {
              const v = valorLab(clave, valor);
              return (
                <Text
                  key={clave}
                  wrap={false}
                  style={[k.e.texto, TABULAR, { marginRight: 2.2 }, v.fuera ? { color: TONO.rojo.tinta, fontWeight: PESO.semi } : {}]}
                >
                  <Text style={v.fuera ? {} : { color: TINTA.secundaria }}>{`${LAB[clave].etiqueta} `}</Text>
                  <Text style={v.fuera ? {} : { fontWeight: PESO.medio }}>{v.texto}</Text>
                </Text>
              );
            })}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View>
      {grupos.map(([fecha, labs]) => (
        <View key={fecha} style={k.e.fila}>
          <Text style={[k.e.chico, TABULAR, { color: TINTA.terciaria, marginRight: 4 }]}>{fechaCorta(fecha)}</Text>
          {labs.map(({ clave, valor }) => {
            const v = valorLab(clave, valor);
            return (
              <View key={clave} style={k.e.lab} wrap={false}>
                <Text style={[k.e.texto, { color: TINTA.secundaria }]}>{`${LAB[clave].etiqueta} `}</Text>
                <Text
                  style={[k.e.texto, TABULAR, v.fuera ? { color: TONO.rojo.tinta, fontWeight: PESO.semi } : { fontWeight: PESO.medio }]}
                >
                  {v.texto.replace(/([▲▼])$/, " $1")}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function detalleValoracion(v: ValoracionCenso | null): string {
  return [v?.riesgo, v?.fecha ? fechaCorta(v.fecha) : null].filter(Boolean).join(" · ");
}

function CeldaValoraciones({ p, k }: { p: PacienteCenso; k: Kit }) {
  const lineas: [string, ValoracionCenso | null][] = [
    ["VPO", p.vpo],
    ["VPA", p.vpa],
  ];
  if (k.m.compacta) {
    // Un renglón por valoración: "VPO apto · Goldman II · 26/11"
    return (
      <View>
        {lineas.map(([sigla, v]) => {
          const r = VALORACION[v?.resultado ?? "pendiente"];
          const detalle = detalleValoracion(v);
          return (
            <Text key={sigla} style={[k.e.texto, TABULAR]}>
              <Text style={{ fontWeight: PESO.semi, color: TINTA.secundaria }}>{`${sigla} `}</Text>
              <Text style={{ color: r.tono.tinta, fontWeight: PESO.semi }}>{detalle ? `${r.texto.toLowerCase()} ` : r.texto.toLowerCase()}</Text>
              {detalle ? <Text style={{ color: TINTA.secundaria }}>{`· ${detalle}`}</Text> : null}
            </Text>
          );
        })}
      </View>
    );
  }
  return (
    <View>
      {lineas.map(([sigla, v]) => {
        const r = VALORACION[v?.resultado ?? "pendiente"];
        const detalle = [v?.riesgo, v?.fecha ? fechaCorta(v.fecha) : null].filter(Boolean).join(" ");
        return (
          <View key={sigla} style={k.e.ficha2}>
            <Text style={[k.e.texto, { fontWeight: PESO.semi, color: TINTA.secundaria, marginRight: 2 }]}>{sigla}</Text>
            <Text style={[k.e.texto, { color: r.tono.tinta, fontWeight: PESO.semi, marginRight: 3 }]}>{r.texto}</Text>
            {detalle ? <Text style={[k.e.chico, TABULAR, { paddingTop: 0.5 }]}>{detalle}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

// ── Columnas ──────────────────────────────────────────────────────────────

type FilaCenso = PacienteCenso & { n: number };

function definirColumnas(k: Kit): Record<ColumnaCenso, ColumnaPDF<FilaCenso>> {
  const { e, m } = k;
  const a = m.anchos;
  return {
    numero: {
      titulo: "#",
      ancho: a.numero,
      alinear: "right",
      valor: (p) => <Text style={[e.chico, TABULAR, { textAlign: "right" }]}>{p.n}</Text>,
    },
    cama: { titulo: "Cama", ancho: a.cama, valor: (p) => <CeldaCama p={p} k={k} /> },
    nss: {
      titulo: "NSS",
      ancho: a.nss,
      valor: (p) =>
        p.nss ? <Text style={[e.texto, TABULAR]}>{p.nss}</Text> : <Text style={[e.chico, { color: TONO.ambar.tinta }]}>Provisional</Text>,
    },
    agregado: { titulo: "Agregado", ancho: a.agregado, valor: (p) => (p.agregado ? <Text style={e.texto}>{p.agregado}</Text> : <Vacio k={k} />) },
    nombre: { titulo: "Paciente", ancho: a.nombre, valor: (p) => <CeldaNombre p={p} k={k} /> },
    edad: {
      titulo: "Edad",
      ancho: a.edad,
      alinear: "right",
      valor: (p) => <Text style={[e.texto, TABULAR, { textAlign: "right" }]}>{p.edad ?? "—"}</Text>,
    },
    genero: {
      titulo: "Género",
      ancho: a.genero,
      alinear: "center",
      valor: (p) => <Text style={[e.texto, { textAlign: "center" }]}>{p.sexo ?? "—"}</Text>,
    },
    edadGenero: {
      titulo: "Edad",
      ancho: a.edadGenero,
      valor: (p) => (
        <Text style={[e.texto, TABULAR]}>
          {p.sexo ? `${p.edad ?? "—"} ` : String(p.edad ?? "—")}
          {p.sexo ? <Text style={{ color: TINTA.secundaria }}>{p.sexo}</Text> : null}
        </Text>
      ),
    },
    ingreso: { titulo: "Ingreso", ancho: a.ingreso, valor: (p) => <CeldaIngreso p={p} k={k} /> },
    viaIngreso: {
      titulo: "Vía de ingreso",
      ancho: a.viaIngreso,
      valor: (p) => (p.viaIngreso ? <Text style={e.texto}>{VIAS[p.viaIngreso]}</Text> : <Vacio k={k} />),
    },
    diagnostico: { titulo: "Diagnóstico", ancho: a.diagnostico, valor: (p) => <CeldaDiagnostico p={p} k={k} /> },
    medico: {
      titulo: m.compacta ? "Médico" : "Médico tratante",
      ancho: a.medico,
      valor: (p) =>
        p.medicoTratante ? (
          <Text style={e.texto}>{m.compacta ? sinTratamiento(p.medicoTratante) : p.medicoTratante}</Text>
        ) : (
          <Vacio k={k} />
        ),
    },
    estado: { titulo: "Estado", ancho: a.estado, valor: (p) => <CeldaEstado p={p} k={k} /> },
    laboratorios: { titulo: "Laboratorios", ancho: a.laboratorios, valor: (p) => <CeldaLaboratorios p={p} k={k} /> },
    pendientes: { titulo: "Pendientes", ancho: a.pendientes, valor: (p) => <CeldaPendientes p={p} k={k} /> },
    valoraciones: { titulo: "Valoraciones", ancho: a.valoraciones, valor: (p) => <CeldaValoraciones p={p} k={k} /> },
    tipoSangre: { titulo: "Sangre", ancho: a.tipoSangre, valor: (p) => (p.tipoSangre ? <Text style={e.fuerte}>{p.tipoSangre}</Text> : <Vacio k={k} />) },
    estudiosImagen: {
      titulo: "Imagen",
      ancho: a.estudiosImagen,
      valor: (p) =>
        p.estudiosImagen.length > 0 ? <Text style={e.texto}>{p.estudiosImagen.map((i) => IMAGEN[i]).join(" · ")}</Text> : <Vacio k={k} />,
    },
    tercerNivel: { titulo: "3.er nivel", ancho: a.tercerNivel, valor: (p) => <IndicadorTercerNivel p={p} k={k} /> },
  };
}

function columnasCirugia(k: Kit): ColumnaPDF<CirugiaDiaPrevio>[] {
  const { e, m } = k;
  return [
    { titulo: "Cama", ancho: 1.3, valor: (c) => <Text style={e.fuerte}>{c.cama ?? "—"}</Text> },
    { titulo: "Paciente", ancho: 4.2, valor: (c) => <Text style={e.fuerte}>{c.paciente}</Text> },
    {
      titulo: "Cirugía planeada / realizada",
      ancho: 10,
      valor: (c) =>
        m.compacta ? (
          <Text style={e.texto}>
            {`${c.planeada} `}
            {c.fueLaPlaneada ? (
              <Text style={{ color: TONO.verde.tinta }}>· se realizó la planeada</Text>
            ) : (
              <Text style={{ color: TONO.ambar.tinta, fontWeight: PESO.medio }}>{`→ Realizada: ${c.realizada ?? "sin registrar"}`}</Text>
            )}
          </Text>
        ) : (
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
    {
      titulo: "Cirujano",
      ancho: 2.4,
      valor: (c) => <Text style={e.texto}>{m.compacta ? sinTratamiento(c.cirujano) : c.cirujano}</Text>,
    },
    {
      titulo: "Sangrado",
      ancho: 2.2,
      valor: (c) =>
        c.sangradoMl === null ? (
          <Vacio k={k} />
        ) : (
          <View style={m.compacta ? e.fila : {}}>
            <Text style={[e.medio, TABULAR, { marginRight: 2 }]}>{numero(c.sangradoMl)} ml</Text>
            {sangradoSugiereHb(c.sangradoMl) ? <Pastilla tono={TONO.ambar} tamano={m.pastilla} texto="Sugerir Hb" /> : null}
          </View>
        ),
    },
    {
      titulo: "Complicaciones",
      ancho: 5.6,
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
      valor: (c) => (c.material.length === 0 ? <Text style={e.chico}>Sin material</Text> : <Text style={e.texto}>{c.material.join(" / ")}</Text>),
    },
    {
      titulo: "Salida",
      ancho: 3.4,
      valor: (c) => (
        <View style={m.compacta ? e.fila : {}}>
          <Pastilla tono={SALIDAS[c.salida].tono} tamano={m.pastilla} texto={SALIDAS[c.salida].texto} />
          {c.salidaMotivo ? <Text style={e.chico}>{c.salidaMotivo}</Text> : null}
        </View>
      ),
    },
  ];
}

// ── Piezas ────────────────────────────────────────────────────────────────

function itemsContadores(datos: DatosCenso) {
  const c = datos.contadores;
  return [
    { cifra: String(c.hospitalizados), etiqueta: "Hospitalizados", corta: "hospitalizados" },
    { cifra: String(c.ingresos), etiqueta: "Ingresos", corta: "ingresos" },
    { cifra: String(c.egresos), etiqueta: "Egresos", corta: "egresos" },
    { cifra: String(c.pendientesDeEgresar), etiqueta: "Pendientes de egresar", corta: "por egresar" },
    {
      cifra: `${c.estanciaProlongada}`,
      etiqueta: `Estancia > 7 días · ${porcentaje(c.estanciaProlongada, c.hospitalizados)}`,
      corta: `EH > 7 d (${porcentaje(c.estanciaProlongada, c.hospitalizados)})`,
      tono: c.estanciaProlongada > 0 ? TONO.rojo.tinta : undefined,
    },
    { cifra: String(c.cirugiasRealizadas), etiqueta: "Cirugías realizadas", corta: "cirugías" },
    {
      cifra: c.camas ? porcentaje(c.hospitalizados, c.camas) : "—",
      etiqueta: c.camas ? `Ocupación · ${c.hospitalizados} de ${c.camas} camas` : "Ocupación (sin camas)",
      corta: c.camas ? `ocupación (${c.hospitalizados}/${c.camas})` : "ocupación",
    },
  ];
}

function Contadores({ datos, fondo, k }: { datos: DatosCenso; fondo: string; k: Kit }) {
  return (
    <View style={[k.e.contadores, { backgroundColor: fondo }]}>
      {itemsContadores(datos).map((it, i) => (
        <View key={it.etiqueta} style={[k.e.contador, i === 0 ? { borderLeftWidth: 0 } : {}]}>
          <Text style={[k.e.cifra, TABULAR, it.tono ? { color: it.tono } : {}]}>{it.cifra}</Text>
          <Text style={k.e.etiquetaCifra}>{it.etiqueta}</Text>
        </View>
      ))}
    </View>
  );
}

/** Contadores en una línea, dentro de la banda del encabezado. */
function ContadoresEnLinea({ datos }: { datos: DatosCenso }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-end" }}>
      {itemsContadores(datos).map((it) => (
        <View key={it.etiqueta} style={{ flexDirection: "row", alignItems: "flex-end", marginHorizontal: 2.6 }}>
          <Text style={[{ fontSize: 7, fontWeight: PESO.semi, lineHeight: 1 }, TABULAR, it.tono ? { color: it.tono } : {}]}>
            {it.cifra}
          </Text>
          <Text style={{ fontSize: 4.7, color: TINTA.secundaria, marginLeft: 1.2, lineHeight: 1 }}>{it.corta}</Text>
        </View>
      ))}
    </View>
  );
}

function TituloSeccion({ titulo, cuenta, color, k }: { titulo: string; cuenta?: string; color: string; k: Kit }) {
  return (
    <View style={k.e.seccion} minPresenceAhead={k.m.compacta ? 18 : 36}>
      <Text style={[k.e.tituloSeccion, { color }]}>{titulo}</Text>
      {cuenta ? <Text style={k.e.cuentaSeccion}>{cuenta}</Text> : null}
    </View>
  );
}

// ── Plantilla ─────────────────────────────────────────────────────────────

/**
 * Censo impreso (bitácora del día), horizontal: graves arriba, luego el resto
 * del piso y al final las cirugías realizadas el día previo. De fábrica, carta
 * y densidad compacta (~24 pacientes por hoja).
 */
export function PlantillaCenso({ datos, opciones = {} }: { datos: DatosCenso; opciones?: OpcionesCenso }) {
  const densidad = opciones.densidad ?? DENSIDAD_CENSO_FABRICA;
  const m = MEDIDAS[densidad];
  const claves = opciones.columnas ?? (m.compacta ? COLUMNAS_CENSO_COMPACTA : COLUMNAS_CENSO_FABRICA);
  const k: Kit = { m, e: ESTILOS[densidad], visibles: new Set(claves) };
  const colores = coloresDeMembrete(datos.membrete);
  const definidas = definirColumnas(k);
  const columnas = claves.map((c) => definidas[c]);

  const graves = datos.pacientes.filter((p) => p.grave).map((p, i) => ({ ...p, n: i + 1 }));
  const resto = datos.pacientes.filter((p) => !p.grave).map((p, i) => ({ ...p, n: graves.length + i + 1 }));
  const resalte = (p: PacienteCenso) => (p.tercerNivel ? { backgroundColor: "#F8F5FD" } : undefined);
  const diaPrevio = sumarDias(datos.fechaBitacora, -1);
  const tabla = { clave: (p: { id: string }) => p.id, relleno: m.relleno, tamanoEncabezado: m.encabezadoTabla };

  return (
    <DocumentoPDF
      titulo={tituloBitacora(datos.fechaBitacora)}
      subtitulo={`Corte 07:00 a 06:59 · ${datos.pacientes.length} pacientes en piso`}
      membrete={datos.membrete}
      leyenda={datos.leyenda}
      generadoEn={datos.generadoEn}
      tamano={opciones.tamano ?? "carta"}
      orientacion="horizontal"
      margen={m.margen}
      tamanoLetra={m.letra}
      variante={m.compacta ? "compacta" : "normal"}
      complementoEncabezado={m.compacta ? <ContadoresEnLinea datos={datos} /> : undefined}
    >
      {m.compacta ? null : <Contadores datos={datos} fondo={colores.suave} k={k} />}

      {graves.length > 0 ? (
        <View>
          <TituloSeccion titulo="Graves" cuenta={String(graves.length)} color={TONO.rojo.tinta} k={k} />
          <TablaPDF columnas={columnas} filas={graves} color={TONO.rojo.tinta} {...tabla} />
        </View>
      ) : null}

      <TituloSeccion titulo="Pacientes en piso" cuenta={String(resto.length)} color={colores.principal} k={k} />
      <TablaPDF columnas={columnas} filas={resto} color={colores.principal} estiloFila={resalte} vacia="Sin pacientes en piso." {...tabla} />

      <View>
        <TituloSeccion
          titulo="Cirugías realizadas el día previo"
          cuenta={`${fechaLarga(diaPrevio)} · ${datos.cirugiasDiaPrevio.length}`}
          color={colores.principal}
          k={k}
        />
        <TablaPDF
          columnas={columnasCirugia(k)}
          filas={datos.cirugiasDiaPrevio}
          color={colores.principal}
          vacia="No se registraron cirugías el día previo."
          {...tabla}
        />
      </View>
    </DocumentoPDF>
  );
}
