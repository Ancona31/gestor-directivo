import { Image, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import {
  estanciaProlongada,
  fueraDeCorte,
  LAB,
  sangradoSugiereHb,
  type ClaveLab,
} from "@/lib/dominio/laboratorios";
import { formatoDiagnostico } from "@/lib/dominio/censo/diagnostico";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { marcaDePie } from "@/lib/marca";
import { DocumentoPDF } from "../DocumentoPDF";
import { fechaCorta, fechaLarga, numero, porcentaje, sumarDias, tituloBitacora } from "../formato";
import { colorSeguro } from "../membrete";
import {
  CAMPOS_MEMBRETE_CENSO,
  ETIQUETAS_MEMBRETE_CENSO,
  MEMBRETE_CENSO_FABRICA,
  type CampoMembreteCenso,
  type ImagenMembrete,
  type MembreteCenso,
} from "../membrete-censo";
import { TablaPDF, type ColumnaPDF, type EstiloPDF, type GrupoPDF } from "../TablaPDF";
import { PESO, TABULAR } from "../tipografia";
import {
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
  type TintaCenso,
  type ValoracionCenso,
  type ViaIngreso,
} from "./censo-datos";

/*
 * Lenguaje visual (decisión del 28-nov-2026, tras comparar con la bitácora de
 * referencia en Excel): rejilla fina que encierra cada celda, una sola letra
 * en un solo tamaño y peso, un dato por columna, contenido centrado en la
 * altura de la fila, encabezado de columnas en banda oscura y color SOLO con
 * significado (explicado en la leyenda del pie):
 *   - fila verde: listo para alta;
 *   - celda verde claro: programado, con fecha;
 *   - rojo en negrita: alarma (laboratorio fuera de corte ▲▼, estancia > 7
 *     días, alergia o anticoagulante, grave, NO APTO, complicación).
 * Negritas y flechas refuerzan el color para que degrade bien a grises.
 *
 * Nota de composición: en texto con tramos anidados, ningún tramo empieza con
 * espacio; react-pdf pone un guion al partir renglón en esa frontera.
 */

// ── Medidas y colores ─────────────────────────────────────────────────────

interface Medidas {
  letra: number;
  interlinea: number;
  relleno: { vertical: number; horizontal: number };
  margen: number;
  encabezadoTabla: number;
  anchos: Record<ColumnaCenso, number>;
}

export const DENSIDAD_CENSO_FABRICA: DensidadCenso = "compacta";
/** A color de fábrica: el censo también se envía como archivo. */
export const TINTA_CENSO_FABRICA: TintaCenso = "color";

const ANCHOS: Record<ColumnaCenso, number> = {
  numero: 0.55,
  cama: 1.5,
  nss: 2.45,
  agregado: 2.05,
  nombre: 4,
  edad: 0.85,
  genero: 0.95,
  edadGenero: 1.1,
  ingreso: 1.15,
  diasEstancia: 0.8,
  viaIngreso: 1.9,
  diagnostico: 6.65,
  medico: 2.1,
  estado: 2.5,
  laboratorios: 5.6,
  pendientes: 6.8,
  valoraciones: 4.8,
  tipoSangre: 1,
  estudiosImagen: 1.4,
  tercerNivel: 2,
};

const MEDIDAS: Record<DensidadCenso, Medidas> = {
  compacta: {
    letra: 5.3,
    interlinea: 1.12,
    relleno: { vertical: 0.95, horizontal: 1.6 },
    margen: 20, // 7 mm: seguro para impresoras de oficina
    encabezadoTabla: 5.4,
    anchos: ANCHOS,
  },
  comoda: {
    letra: 6.8,
    interlinea: 1.18,
    relleno: { vertical: 2, horizontal: 2.4 },
    margen: 22,
    encabezadoTabla: 6.4,
    anchos: ANCHOS,
  },
};

/** Tamaño de letra de datos según densidad (uno solo para todo el cuerpo). */
export const LETRA_CENSO = { compacta: MEDIDAS.compacta.letra, comoda: MEDIDAS.comoda.letra };

interface Colores {
  texto: string;
  rejilla: string;
  alarma: string;
  listoAlta: string;
  programado: string;
  grupo: string;
  banda: string;
  /** "ahorro": ningún fondo; el significado va en negritas, flechas y la leyenda. */
  sinRellenos: boolean;
}

function colores(tinta: TintaCenso, banda: string): Colores {
  if (tinta === "ahorro") {
    return {
      texto: "#000000",
      rejilla: "#5A5A5A",
      alarma: "#000000",
      listoAlta: "#FFFFFF",
      programado: "#FFFFFF",
      grupo: "#FFFFFF",
      banda: "#000000",
      sinRellenos: true,
    };
  }
  if (tinta === "monocromo") {
    return {
      texto: "#000000",
      rejilla: "#000000",
      alarma: "#000000",
      listoAlta: "#C4C4C4",
      programado: "#E4E4E4",
      grupo: "#F0F0F0",
      banda: "#000000",
      sinRellenos: false,
    };
  }
  return {
    texto: "#111111",
    rejilla: "#7C7C82",
    alarma: "#C00000",
    listoAlta: "#B5E0A3",
    programado: "#DCEED3",
    grupo: "#ECECEE",
    banda,
    sinRellenos: false,
  };
}

interface Kit {
  m: Medidas;
  c: Colores;
  e: ReturnType<typeof crearEstilos>;
  visibles: ReadonlySet<ColumnaCenso>;
}

function crearEstilos(m: Medidas, c: Colores) {
  return StyleSheet.create({
    texto: { fontSize: m.letra, lineHeight: m.interlinea, color: c.texto },
    centro: { fontSize: m.letra, lineHeight: m.interlinea, color: c.texto, textAlign: "center" },
    alarma: { fontWeight: PESO.semi, color: c.alarma },
    marcado: { fontWeight: PESO.semi },
    vacio: { fontSize: m.letra, color: c.rejilla, textAlign: "center" },
    piezas: { flexDirection: "row", flexWrap: "wrap" },
  });
}

// ── Catálogos ─────────────────────────────────────────────────────────────

const ESTADOS: Record<EstadoCenso, string> = {
  recien_ingresado: "Recién ingresado",
  listo_para_programar: "Listo para programar",
  programado: "Programado",
  en_evolucion: "En evolución",
  prealta: "Prealta",
  listo_para_alta: "Listo para alta",
  alta_demorada: "Listo para alta, demorado",
};

const VALORACION: Record<ResultadoValoracion, string> = {
  pendiente: "pendiente",
  apto: "apto",
  no_apto: "NO APTO",
  condicionada: "condicionada",
  no_requiere: "no requiere",
};

const SALIDAS: Record<SalidaOperado, string> = {
  alta: "Alta",
  prealta: "Prealta",
  en_evolucion: "En evolución",
};

const VIAS: Record<ViaIngreso, string> = {
  posquirurgico: "Posquirúrgico",
  urgencias: "Urgencias",
  otro_servicio: "Otro servicio",
  consulta_externa: "Consulta externa",
};

const IMAGEN: Record<EstudioImagen, string> = { radiografia: "Rx", tac: "TAC", rm: "RM" };

const ORDEN_LABS: ClaveLab[] = ["hb", "tp", "plaquetas", "glucosa", "tsh"];

/** Se omite el tratamiento ("Dr.", "Dra."): no es dato clínico y ahorra ancho. */
const sinTratamiento = (nombre: string) => nombre.replace(/^(Dra?\.|Dr\.)\s+/, "");

const listoParaAlta = (p: PacienteCenso) =>
  p.estado === "listo_para_alta" || p.estado === "alta_demorada";
const programadoConFecha = (p: PacienteCenso) =>
  p.estado === "programado" && p.fechaCirugia !== null;

// ── Celdas ────────────────────────────────────────────────────────────────

const Vacio = ({ k }: { k: Kit }) => <Text style={k.e.vacio}>—</Text>;

/** Reloj de arena dibujado (Inter no trae el glifo ⏳): en espera de cama. */
function IconoEspera({ color, lado }: { color: string; lado: number }) {
  return (
    <Svg width={lado} height={lado} viewBox="0 0 10 10">
      <Path d="M1.5 0.5h7v1.6L5.9 5l2.6 2.9v1.6h-7V7.9L4.1 5 1.5 2.1z" fill={color} />
    </Svg>
  );
}

function CeldaCama({ p, k }: { p: PacienteCenso; k: Kit }) {
  // Cama de otro servicio: su número real; sin él, "Sin cama" (no espera cama de este servicio).
  if (ubicacion(p) === "otro") return <Text style={k.e.centro}>{p.cama ?? "Sin cama"}</Text>;
  if (ubicacion(p) === "fuera")
    return (
      <Text style={k.e.centro}>
        {p.camaLiberada ? `Fuera · liberó ${p.camaLiberada}` : "Fuera · sin cama"}
      </Text>
    );
  if (ubicacion(p) === "sinCama") {
    const e = p.espera;
    const lineas = e
      ? [e.lugar, e.detalle, e.horas !== null ? `${e.aproximada ? "~" : ""}${e.horas} h` : null]
          .filter(Boolean)
          .join("\n")
      : "Sin cama";
    return (
      <View style={{ alignItems: "center" }}>
        <IconoEspera color={k.c.texto} lado={k.m.letra + 0.6} />
        <Text style={k.e.centro}>{lineas}</Text>
      </View>
    );
  }
  return <Text style={k.e.centro}>{p.cama}</Text>;
}

/** Alergia y anticoagulante: siempre visibles, rojo en negrita con ⚠ (spec §11). */
function CeldaNombre({ p, k }: { p: PacienteCenso; k: Kit }) {
  const v = k.visibles;
  const faltantes = [
    !v.has("nss") ? (p.nss ?? "NSS provisional") : null,
    !v.has("agregado") ? p.agregado : null,
    !v.has("edad") && !v.has("edadGenero") && p.edad !== null ? String(p.edad) : null,
    !v.has("genero") && !v.has("edadGenero") ? p.sexo : null,
  ].filter(Boolean);
  return (
    <View>
      <Text style={k.e.texto}>{p.nombre}</Text>
      {faltantes.length > 0 ? (
        <Text style={[k.e.texto, TABULAR]}>{faltantes.join(" · ")}</Text>
      ) : null}
      {p.otroServicio ? <Text style={k.e.texto}>{`En ${p.otroServicio}`}</Text> : null}
      {p.alergias.length > 0 ? (
        <Text style={[k.e.texto, k.e.alarma]}>{`⚠ Alergia: ${p.alergias.join(", ")}`}</Text>
      ) : null}
      {p.anticoagulante !== null ? (
        <Text style={[k.e.texto, k.e.alarma]}>
          {p.anticoagulante ? `⚠ Anticoagulado: ${p.anticoagulante}` : "⚠ Anticoagulado"}
        </Text>
      ) : null}
    </View>
  );
}

/** "S52.0 - Fractura de olécranon derecho" (formato único del dominio) y las comorbilidades. */
function CeldaDiagnostico({ p }: { p: PacienteCenso; k: Kit }) {
  const { texto, cie10, comorbilidades, lado, descripcion } = p.diagnostico;
  const dx = formatoDiagnostico({ cie10, complemento: texto, lado, descripcion }, "");
  return [dx, comorbilidades.length > 0 ? comorbilidades.join(", ") : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Estado, en negrita si es listo para alta o programado con fecha (así se lee también sin
 * rellenos). La cirugía y el traslado a otra unidad van en la celda ancha de pendientes.
 */
function CeldaEstado({ p, k }: { p: PacienteCenso; k: Kit }) {
  const base = ESTADOS[p.estado];
  const texto = programadoConFecha(p) ? `${base} ${fechaCorta(p.fechaCirugia!)}` : base;
  const marcado = listoParaAlta(p) || programadoConFecha(p);
  return <Text style={[k.e.centro, marcado ? k.e.marcado : {}]}>{texto}</Text>;
}

function textoTercerNivel(p: PacienteCenso): string {
  if (!p.tercerNivel) return "";
  const { fecha, folio } = p.tercerNivel;
  return [fecha ? `Traslado ${fechaCorta(fecha)}` : "Traslado", folio ? `folio ${folio}` : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Un solo párrafo: GRAVE (alarma), fuera de la unidad, cirugía de la estancia, traslado a otra
 * unidad, motivo del estado y pendientes separados por "/".
 */
function CeldaPendientes({ p, k }: { p: PacienteCenso; k: Kit }) {
  const grave = p.grave && p.graveMotivo ? `GRAVE: ${p.graveMotivo}.` : null;
  const tercer = p.tercerNivel && !k.visibles.has("tercerNivel") ? textoTercerNivel(p) : null;
  const resto = [
    p.fuera ? (/^fuera\b/i.test(p.fuera) ? `${p.fuera}.` : `Fuera · ${p.fuera}.`) : null,
    p.cirugia ? `${p.cirugia}.` : null,
    tercer ? `${tercer}.` : null,
    p.estadoMotivo ? `${p.estadoMotivo}.` : null,
    p.pendientes.length > 0 ? p.pendientes.join(" / ") : null,
  ]
    .filter(Boolean)
    .join(" ");
  if (!grave && !resto) return <Vacio k={k} />;
  return (
    <Text style={k.e.texto}>
      {grave ? <Text style={k.e.alarma}>{resto ? `${grave} ` : grave}</Text> : null}
      {resto}
    </Text>
  );
}

function gruposLab(p: PacienteCenso): [string, { clave: ClaveLab; valor: number }[]][] {
  const grupos = new Map<string, { clave: ClaveLab; valor: number }[]>();
  for (const clave of ORDEN_LABS) {
    const med = p.laboratorios[clave];
    if (!med) continue;
    const lista = grupos.get(med.fecha) ?? [];
    lista.push({ clave, valor: med.valor });
    grupos.set(med.fecha, lista);
  }
  return [...grupos.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

/**
 * "28/11: Hb 8.4▼ TP 16.2▲ Plaq 138,000▼" — cada dato es una pieza que no se
 * parte de su etiqueta; los fuera de corte, en alarma con flecha.
 */
function CeldaLaboratorios({ p, k }: { p: PacienteCenso; k: Kit }) {
  const grupos = gruposLab(p);
  if (grupos.length === 0) return <Text style={k.e.centro}>Sin laboratorios</Text>;
  return (
    <View>
      {grupos.map(([fecha, labs]) => (
        <View key={fecha} style={k.e.piezas}>
          <Text style={[k.e.texto, TABULAR, { marginRight: 2 }]}>{`${fechaCorta(fecha)}:`}</Text>
          {labs.map(({ clave, valor }) => {
            const fuera = fueraDeCorte(clave, valor);
            const flecha = fuera ? (clave === "tp" || clave === "glucosa" ? "▲" : "▼") : "";
            const cifra = numero(valor, clave === "hb" || clave === "tp" ? 1 : undefined);
            return (
              <Text
                key={clave}
                wrap={false}
                style={[k.e.texto, TABULAR, { marginRight: 2.2 }, fuera ? k.e.alarma : {}]}
              >
                {`${LAB[clave].etiqueta} ${cifra}${flecha}`}
              </Text>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function LineaValoracion({ sigla, v, k }: { sigla: string; v: ValoracionCenso | null; k: Kit }) {
  const resultado = v?.resultado ?? "pendiente";
  const detalle = [v?.riesgo, v?.fecha ? fechaCorta(v.fecha) : null].filter(Boolean).join(" · ");
  const texto = VALORACION[resultado];
  return (
    <Text style={[k.e.texto, TABULAR]}>
      {`${sigla} `}
      <Text style={resultado === "no_apto" ? k.e.alarma : {}}>{detalle ? `${texto} ` : texto}</Text>
      {detalle ? `· ${detalle}` : ""}
    </Text>
  );
}

// ── Columnas ──────────────────────────────────────────────────────────────

type FilaCenso = PacienteCenso & { n: number };

/** Columnas de texto largo: reciben el ancho que dejan las apagadas. */
const ELASTICAS: readonly ColumnaCenso[] = [
  "nombre",
  "diagnostico",
  "medico",
  "estado",
  "laboratorios",
  "pendientes",
  "valoraciones",
];

/**
 * Anchos (pesos flex) de las columnas que salen. Con menos columnas que las de fábrica (el jefe
 * apagó algunas, 0218), el ancho que dejan se reparte solo entre las de texto largo, en proporción
 * a su ancho: las angostas (cama, edad, días…) conservan el suyo en vez de inflarse. Con las de
 * fábrica o más, sin cambio (la tabla ya llena la hoja).
 */
export function repartirAnchos(
  claves: readonly ColumnaCenso[],
  anchos: Record<ColumnaCenso, number> = ANCHOS,
): Record<ColumnaCenso, number> {
  const suma = (lista: readonly ColumnaCenso[]) => lista.reduce((t, c) => t + anchos[c], 0);
  const libre = suma(COLUMNAS_CENSO_FABRICA) - suma(claves);
  const elasticas = ELASTICAS.filter((c) => claves.includes(c));
  const base = suma(elasticas);
  if (libre <= 0 || base <= 0) return anchos;
  const salida = { ...anchos };
  for (const c of elasticas) salida[c] = anchos[c] + (libre * anchos[c]) / base;
  return salida;
}

function definirColumnas(k: Kit): Record<ColumnaCenso, ColumnaPDF<FilaCenso>> {
  const { e, m } = k;
  const a = repartirAnchos([...k.visibles], m.anchos);
  const centro = (texto: string | number | null) =>
    texto === null || texto === "" ? (
      <Vacio k={k} />
    ) : (
      <Text style={[e.centro, TABULAR]}>{texto}</Text>
    );
  return {
    numero: { titulo: "#", ancho: a.numero, alinear: "center", valor: (p) => centro(p.n) },
    cama: {
      titulo: "Cama",
      ancho: a.cama,
      alinear: "center",
      valor: (p) => <CeldaCama p={p} k={k} />,
    },
    nss: {
      titulo: "NSS",
      ancho: a.nss,
      alinear: "center",
      valor: (p) => centro(p.nss ?? "Provisional"),
    },
    agregado: {
      titulo: "Agregado",
      ancho: a.agregado,
      alinear: "center",
      valor: (p) => (p.agregado ? <Text style={e.centro}>{p.agregado}</Text> : <Vacio k={k} />),
    },
    nombre: { titulo: "Nombre", ancho: a.nombre, valor: (p) => <CeldaNombre p={p} k={k} /> },
    edad: { titulo: "Edad", ancho: a.edad, alinear: "center", valor: (p) => centro(p.edad) },
    genero: { titulo: "Género", ancho: a.genero, alinear: "center", valor: (p) => centro(p.sexo) },
    edadGenero: {
      titulo: "Edad",
      ancho: a.edadGenero,
      alinear: "center",
      valor: (p) => centro([p.edad ?? "—", p.sexo ?? ""].join(" ").trim()),
    },
    ingreso: {
      titulo: "Ingreso",
      ancho: a.ingreso,
      alinear: "center",
      valor: (p) => centro(fechaCorta(p.ingreso)),
    },
    diasEstancia: {
      titulo: "Días",
      ancho: a.diasEstancia,
      alinear: "center",
      valor: (p) => (
        <Text style={[e.centro, TABULAR, estanciaProlongada(p.diasEstancia) ? e.alarma : {}]}>
          {p.diasEstancia}
        </Text>
      ),
    },
    viaIngreso: {
      titulo: "Vía de ingreso",
      ancho: a.viaIngreso,
      alinear: "center",
      valor: (p) => centro(p.viaIngreso ? VIAS[p.viaIngreso] : null),
    },
    diagnostico: {
      titulo: "Diagnóstico",
      ancho: a.diagnostico,
      valor: (p) => <Text style={e.texto}>{CeldaDiagnostico({ p, k })}</Text>,
    },
    medico: {
      titulo: "Médico",
      ancho: a.medico,
      alinear: "center",
      valor: (p) => centro(p.medicoTratante ? sinTratamiento(p.medicoTratante) : null),
    },
    estado: {
      titulo: "Estado",
      ancho: a.estado,
      alinear: "center",
      valor: (p) => <CeldaEstado p={p} k={k} />,
      estilo: (p) =>
        programadoConFecha(p) && !listoParaAlta(p)
          ? { backgroundColor: k.c.programado }
          : undefined,
    },
    laboratorios: {
      titulo: "Laboratorios",
      ancho: a.laboratorios,
      valor: (p) => <CeldaLaboratorios p={p} k={k} />,
    },
    pendientes: {
      titulo: "Pendientes",
      ancho: a.pendientes,
      valor: (p) => <CeldaPendientes p={p} k={k} />,
    },
    valoraciones: {
      titulo: "Valoraciones",
      ancho: a.valoraciones,
      valor: (p) => (
        <View>
          <LineaValoracion sigla="VPO" v={p.vpo} k={k} />
          <LineaValoracion sigla="VPA" v={p.vpa} k={k} />
        </View>
      ),
    },
    tipoSangre: {
      titulo: "Sangre",
      ancho: a.tipoSangre,
      alinear: "center",
      valor: (p) => centro(p.tipoSangre),
    },
    estudiosImagen: {
      titulo: "Imagen",
      ancho: a.estudiosImagen,
      alinear: "center",
      valor: (p) => centro(p.estudiosImagen.map((i) => IMAGEN[i]).join(" · ") || null),
    },
    tercerNivel: {
      titulo: "Traslado",
      ancho: a.tercerNivel,
      alinear: "center",
      valor: (p) => centro(p.tercerNivel ? textoTercerNivel(p) : null),
    },
  };
}

function columnasCirugia(k: Kit): ColumnaPDF<CirugiaDiaPrevio>[] {
  const { e } = k;
  const a = k.m.anchos;
  return [
    {
      titulo: "Cama",
      ancho: a.numero + a.cama,
      alinear: "center",
      valor: (c) => <Text style={e.centro}>{c.cama ?? "—"}</Text>,
    },
    {
      titulo: "Nombre",
      ancho: a.nss + a.agregado + a.nombre,
      valor: (c) => <Text style={e.texto}>{c.paciente}</Text>,
    },
    {
      titulo: "Cirugía planeada",
      ancho: 6.2,
      valor: (c) => <Text style={e.texto}>{c.planeada}</Text>,
    },
    {
      titulo: "Cirugía realizada",
      ancho: 6.2,
      valor: (c) =>
        c.fueLaPlaneada ? (
          <Text style={e.centro}>La planeada</Text>
        ) : (
          <Text style={[e.texto, { fontWeight: PESO.semi }]}>{c.realizada ?? "Sin registrar"}</Text>
        ),
    },
    {
      titulo: "Cirujano",
      ancho: a.medico,
      alinear: "center",
      valor: (c) =>
        c.cirujano ? <Text style={e.centro}>{sinTratamiento(c.cirujano)}</Text> : <Vacio k={k} />,
    },
    {
      titulo: "Sangrado",
      ancho: 2.2,
      alinear: "center",
      valor: (c) =>
        c.sangradoMl === null ? (
          <Vacio k={k} />
        ) : sangradoSugiereHb(c.sangradoMl) ? (
          <Text
            style={[e.centro, TABULAR, e.alarma]}
          >{`${numero(c.sangradoMl)} ml ▲\nsugerir Hb`}</Text>
        ) : (
          <Text style={[e.centro, TABULAR]}>{`${numero(c.sangradoMl)} ml`}</Text>
        ),
    },
    {
      titulo: "Complicaciones",
      ancho: 4.2,
      valor: (c) =>
        c.complicaciones === null ? (
          <Vacio k={k} />
        ) : c.complicaciones.length === 0 ? (
          <Text style={e.centro}>Ninguna</Text>
        ) : (
          <Text style={[e.texto, e.alarma]}>{`⚠ ${c.complicaciones.join(" / ")}`}</Text>
        ),
    },
    {
      titulo: "Material",
      ancho: 6.4,
      valor: (c) =>
        c.material === null ? (
          <Vacio k={k} />
        ) : c.material.length === 0 ? (
          <Text style={e.centro}>Sin material</Text>
        ) : (
          <Text style={e.texto}>{c.material.join(" / ")}</Text>
        ),
    },
    {
      titulo: "Salida",
      ancho: 4,
      alinear: "center",
      valor: (c) => (
        <Text style={e.centro}>
          {c.salida ? SALIDAS[c.salida] : "Sin marcar"}
          {c.salidaMotivo ? `\n${c.salidaMotivo}` : ""}
        </Text>
      ),
    },
  ];
}

// ── Membrete ──────────────────────────────────────────────────────────────

function ImagenLateral({ imagen }: { imagen: ImagenMembrete | null | undefined }) {
  if (!imagen) return <View style={{ width: 1 }} />;
  return (
    // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
    <Image
      src={imagen.src}
      style={{
        height: imagen.alto ?? 22,
        maxWidth: imagen.anchoMaximo ?? 110,
        objectFit: "contain",
      }}
    />
  );
}

function valorCampo(campo: CampoMembreteCenso, datos: DatosCenso, m: MembreteCenso): string | null {
  const c = datos.contadores;
  const ocupan = c.camasPropiasOcupadas ?? c.hospitalizados - c.enCamaAjena;
  switch (campo) {
    case "organo":
      return m.organo ?? null;
    case "unidad":
      return m.unidad ?? null;
    case "servicio":
      return m.servicio ?? null;
    case "responsable":
      return m.responsable ?? null;
    case "fecha":
      return tituloBitacora(datos.fechaBitacora).replace(/^Bitácora del /, "");
    case "generado":
      return fechaHoraMerida(datos.generadoEn ?? new Date());
    case "guardia":
      return datos.guardia ?? null;
    case "pacientes":
      return String(c.hospitalizados);
    case "graves":
      return String(c.graves ?? datos.pacientes.filter((p) => p.grave).length);
    case "enEspera":
      return String(
        c.enEsperaDeCama ?? datos.pacientes.filter((p) => ubicacion(p) === "sinCama").length,
      );
    case "camas":
      return c.camas ? `${ocupan} de ${c.camas} (${porcentaje(ocupan, c.camas)})` : String(ocupan);
    case "camaAjena":
      return String(c.enCamaAjena);
    case "ingresos":
      return String(c.ingresos);
    case "egresos":
      return String(c.egresos);
    case "porEgresar":
      return String(c.pendientesDeEgresar);
    case "estanciaProlongada":
      return `${c.estanciaProlongada} (${porcentaje(c.estanciaProlongada, c.hospitalizados)})`;
    case "cirugias":
      return String(c.cirugiasRealizadas);
  }
}

const PESO_CAMPO: Record<CampoMembreteCenso, number> = {
  organo: 3,
  unidad: 3.2,
  servicio: 2.6,
  fecha: 3.6,
  generado: 2.4,
  guardia: 4.4,
  responsable: 3.2,
  pacientes: 1.2,
  camas: 2.2,
  camaAjena: 2.2,
  enEspera: 2,
  graves: 1,
  ingresos: 1.2,
  egresos: 1.2,
  porEgresar: 1.4,
  estanciaProlongada: 1.9,
  cirugias: 1.2,
};

/**
 * Bloque de membrete (solo en la primera hoja): logos a los lados, títulos al
 * centro y una fila de datos rotulados con las etiquetas en la banda oscura.
 * Alto ≈ 3 filas de pacientes.
 */
function BloqueMembrete({ datos, k }: { datos: DatosCenso; k: Kit }) {
  const m = { ...MEMBRETE_CENSO_FABRICA, ...datos.membrete };
  const titulos = (m.titulos ?? []).slice(0, 3);
  const campos = (m.campos ?? CAMPOS_MEMBRETE_CENSO)
    .map((campo) => ({ campo, valor: valorCampo(campo, datos, m) }))
    .filter((x) => x.valor !== null && x.valor !== "");
  const linea = { borderColor: k.c.rejilla, borderWidth: 0.35 };
  return (
    <View style={{ marginBottom: 3 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 2,
        }}
      >
        <ImagenLateral imagen={m.imagenIzquierda} />
        <View style={{ flexGrow: 1, flexBasis: 0, alignItems: "center", paddingHorizontal: 8 }}>
          {titulos.map((t, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center" }}>
              <Text
                style={{
                  fontSize: i === 0 ? 7.4 : 5.8,
                  fontWeight: i === 0 ? PESO.semi : PESO.regular,
                  color: k.c.texto,
                  lineHeight: 1.15,
                }}
              >
                {t}
              </Text>
              {/* La leyenda ("DATOS DE PRUEBA") va junto a la última línea, sin sumar alto. */}
              {datos.leyenda && i === titulos.length - 1 ? (
                <Text
                  style={{
                    fontSize: 4.8,
                    fontWeight: PESO.semi,
                    color: k.c.sinRellenos ? k.c.texto : "#FFFFFF",
                    backgroundColor: k.c.sinRellenos ? undefined : k.c.alarma,
                    borderWidth: k.c.sinRellenos ? 0.6 : 0,
                    borderColor: k.c.texto,
                    paddingHorizontal: 2.5,
                    paddingVertical: 0.4,
                    marginLeft: 4,
                  }}
                >
                  {datos.leyenda}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
        <ImagenLateral imagen={m.imagenDerecha} />
      </View>
      <View style={[{ flexDirection: "row" }, linea, { borderRightWidth: 0 }]}>
        {campos.map(({ campo, valor }) => (
          <View
            key={campo}
            style={{
              flexGrow: PESO_CAMPO[campo],
              flexBasis: 0,
              borderRightWidth: 0.35,
              borderRightColor: k.c.rejilla,
            }}
          >
            <Text
              style={{
                fontSize: 4.9,
                fontWeight: PESO.semi,
                color: k.c.sinRellenos ? k.c.texto : "#FFFFFF",
                backgroundColor: k.c.sinRellenos ? undefined : k.c.banda,
                borderBottomWidth: k.c.sinRellenos ? 0.35 : 0,
                borderBottomColor: k.c.rejilla,
                textAlign: "center",
                paddingVertical: 1,
                paddingHorizontal: 1.5,
              }}
            >
              {m.etiquetas?.[campo] ?? ETIQUETAS_MEMBRETE_CENSO[campo]}
            </Text>
            <Text style={[k.e.centro, TABULAR, { paddingVertical: 1, paddingHorizontal: 1.5 }]}>
              {valor}
            </Text>
          </View>
        ))}
      </View>
      {/* Vista personal o filtrado: dicho arriba, en negrita (punto 18 de la ronda del 2 dic). */}
      {datos.vista || datos.filtro ? (
        <Text
          style={[
            k.e.texto,
            {
              fontSize: k.m.letra + 0.6,
              fontWeight: PESO.semi,
              marginTop: 2,
              paddingVertical: 1,
              paddingHorizontal: 2,
              borderWidth: 0.6,
              borderColor: k.c.texto,
            },
          ]}
        >
          {[datos.vista, datos.filtro].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
    </View>
  );
}

/** Leyenda mínima de colores, en el pie de cada hoja. */
function LeyendaColores({ k }: { k: Kit }) {
  if (k.c.sinRellenos) {
    const t = { fontSize: 5, color: k.c.texto };
    return (
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={[t, { fontWeight: PESO.semi }]}>Estado en negrita</Text>
        <Text style={[t, { marginLeft: 2, marginRight: 6 }]}>listo para alta o con fecha</Text>
        <Text style={[t, { fontWeight: PESO.semi }]}>{"Negrita ▲▼ ⚠"}</Text>
        <Text style={[t, { marginLeft: 2 }]}>
          {"alarma (laboratorio, estancia > 7 d, alergia, anticoagulante, grave)"}
        </Text>
      </View>
    );
  }
  const muestra = (fondo: string) => (
    <View
      style={{
        width: 7,
        height: 4.5,
        backgroundColor: fondo,
        borderWidth: 0.35,
        borderColor: k.c.rejilla,
        marginRight: 2,
      }}
    />
  );
  const t = { fontSize: 5, color: k.c.texto };
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {muestra(k.c.listoAlta)}
      <Text style={[t, { marginRight: 6 }]}>Listo para alta</Text>
      {muestra(k.c.programado)}
      <Text style={[t, { marginRight: 6 }]}>Programado, con fecha</Text>
      <Text style={[t, { fontWeight: PESO.semi, color: k.c.alarma }]}>{"Negrita roja ▲▼ ⚠"}</Text>
      <Text style={[t, { marginLeft: 2 }]}>
        {"alarma: laboratorio fuera de corte, estancia > 7 días, alergia o anticoagulante, grave"}
      </Text>
    </View>
  );
}

// ── Plantilla ─────────────────────────────────────────────────────────────

/** Ubicación del paciente, para agrupar como la bitácora: piso, cama de otro servicio, sin cama. */
function ubicacion(p: PacienteCenso): "piso" | "otro" | "sinCama" | "fuera" {
  if (p.camaAjena ?? (p.viaIngreso === "otro_servicio" || p.otroServicio)) return "otro";
  // Fuera de la unidad sin cama (0191): no ocupa ni espera cama mientras está fuera.
  if (!p.cama && p.fuera && !p.espera) return "fuera";
  if (!p.cama || p.espera) return "sinCama";
  return "piso";
}

/**
 * Censo impreso (bitácora del día), carta horizontal: membrete institucional
 * editable, tabla con rejilla agrupada por ubicación (graves arriba) y, al
 * final, las cirugías realizadas el día previo con el mismo lenguaje visual.
 */
export function PlantillaCenso({
  datos,
  opciones = {},
}: {
  datos: DatosCenso;
  opciones?: OpcionesCenso;
}) {
  const densidad = opciones.densidad ?? DENSIDAD_CENSO_FABRICA;
  const tinta = opciones.tinta ?? TINTA_CENSO_FABRICA;
  const m = MEDIDAS[densidad];
  const membrete = { ...MEMBRETE_CENSO_FABRICA, ...datos.membrete };
  const c = colores(tinta, colorSeguro(membrete.colorBanda ?? MEMBRETE_CENSO_FABRICA.colorBanda!));
  const claves = opciones.columnas ?? COLUMNAS_CENSO_FABRICA;
  const k: Kit = { m, c, e: crearEstilos(m, c), visibles: new Set(claves) };
  const definidas = definirColumnas(k);
  const columnas = claves.map((clave) => definidas[clave]);

  let n = 0;
  const numerar = (lista: PacienteCenso[]): FilaCenso[] => lista.map((p) => ({ ...p, n: ++n }));
  const graves = numerar(datos.pacientes.filter((p) => p.grave));
  const resto = datos.pacientes.filter((p) => !p.grave);
  const enPiso = numerar(resto.filter((p) => ubicacion(p) === "piso"));
  const enOtro = numerar(resto.filter((p) => ubicacion(p) === "otro"));
  // Quien lleva más tiempo esperando cama, primero (0193).
  const sinCama = numerar(
    resto
      .filter((p) => ubicacion(p) === "sinCama")
      .sort((a, b) => (b.espera?.horas ?? -1) - (a.espera?.horas ?? -1)),
  );
  const fueraSinCama = numerar(resto.filter((p) => ubicacion(p) === "fuera"));
  const grupos: GrupoPDF<FilaCenso>[] = [
    { titulo: `Graves · ${graves.length}`, filas: graves, estiloTitulo: { color: c.alarma } },
    { titulo: `En piso · ${enPiso.length}`, filas: enPiso },
    { titulo: `A cargo, en cama de otro servicio · ${enOtro.length}`, filas: enOtro },
    { titulo: `En espera de cama · ${sinCama.length}`, filas: sinCama },
    { titulo: `Fuera de la unidad, sin cama · ${fueraSinCama.length}`, filas: fueraSinCama },
  ].filter((g) => g.filas.length > 0);

  const comun = {
    relleno: m.relleno,
    tamanoEncabezado: m.encabezadoTabla,
    encabezado: c.sinRellenos ? ("regla" as const) : ("oscuro" as const),
    color: c.banda,
    rejilla: { color: c.rejilla, grosor: 0.35 },
    centrarVertical: true,
    fondoGrupo: c.grupo,
  };
  const filaListoAlta = (p: PacienteCenso): EstiloPDF | undefined =>
    listoParaAlta(p) ? { backgroundColor: c.listoAlta } : undefined;
  const diaPrevio = sumarDias(datos.fechaBitacora, -1);
  const titulo = tituloBitacora(datos.fechaBitacora);

  return (
    <DocumentoPDF
      titulo={titulo}
      membrete={{
        color: membrete.colorBanda ?? "#2E3B4E",
        logo: null,
        unidad: membrete.unidad ?? "",
        servicio: membrete.servicio ?? "",
        responsable: membrete.responsable ?? null,
      }}
      leyenda={datos.leyenda}
      generadoEn={datos.generadoEn}
      tamano={opciones.tamano ?? "carta"}
      orientacion="horizontal"
      margen={m.margen}
      tamanoLetra={m.letra}
      variante="sinEncabezado"
      monocromo={tinta !== "color"}
      pieCentro={<LeyendaColores k={k} />}
      rotuloPagina="Hoja"
      marca={marcaDePie()}
    >
      <BloqueMembrete datos={datos} k={k} />

      <TablaPDF
        columnas={columnas}
        filas={[]}
        grupos={grupos.length > 0 ? grupos : [{ titulo: "Sin pacientes a cargo", filas: [] }]}
        clave={(p) => p.id}
        estiloFila={filaListoAlta}
        {...comun}
      />

      {/*
        Hasta 12 cirugías, el apartado va entero (sin partirse) para que su encabezado no
        quede solo al pie de una hoja; con más, pagina como la tabla principal.
      */}
      <View style={{ marginTop: 5 }} wrap={datos.cirugiasDiaPrevio.length > 12}>
        <TablaPDF
          columnas={columnasCirugia(k).filter(
            (col) =>
              !(
                (col.titulo === "Complicaciones" &&
                  datos.cirugiasDiaPrevio.every((x) => x.complicaciones === null)) ||
                (col.titulo === "Material" &&
                  datos.cirugiasDiaPrevio.every((x) => x.material === null))
              ),
          )}
          filas={[]}
          grupos={[
            {
              titulo: `Cirugías realizadas el día previo · ${fechaLarga(diaPrevio)} · ${datos.cirugiasDiaPrevio.length}`,
              filas: datos.cirugiasDiaPrevio,
            },
          ]}
          clave={(x) => x.id}
          {...comun}
        />
      </View>
    </DocumentoPDF>
  );
}
