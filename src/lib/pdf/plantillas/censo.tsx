import { Image, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import {
  estanciaProlongada,
  fueraDeCorte,
  LAB,
  sangradoSugiereHb,
  type ClaveLab,
} from "@/lib/dominio/laboratorios";
import { formatoDiagnostico } from "@/lib/dominio/censo/diagnostico";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import { marcaDePie } from "@/lib/marca";
import { ajustarCama, ajustarTexto, anchoTexto, guardiaQueCabe } from "../ajustar-texto";
import { DocumentoPDF, MEDIDAS_HOJA } from "../DocumentoPDF";
import { fechaCorta, fechaLarga, numero, porcentaje, sumarDias, tituloBitacora } from "../formato";
import { colorSeguro, textoSobre } from "../membrete";
import {
  CAMPOS_MEMBRETE_CENSO,
  ETIQUETAS_MEMBRETE_CENSO,
  MEMBRETE_CENSO_FABRICA,
  type CampoMembreteCenso,
  type ImagenMembrete,
  type MembreteCenso,
} from "../membrete-censo";
import {
  TablaPDF,
  type ColumnaPDF,
  type EncabezadoPDF,
  type EstiloPDF,
  type GrupoPDF,
} from "../TablaPDF";
import { PESO, TABULAR } from "../tipografia";
import {
  COLUMNAS_CENSO_FABRICA,
  type CirugiaDiaPrevio,
  type RecomendacionCenso,
  type ColumnaCenso,
  type DatosCenso,
  type DensidadCenso,
  type EstadoCenso,
  type EstudioImagen,
  type NivelLabCenso,
  type OpcionesCenso,
  type PacienteCenso,
  type ResultadoValoracion,
  type SalidaOperado,
  type TintaCenso,
  type ValoracionCenso,
  type ViaIngreso,
} from "./censo-datos";
import {
  anchoParaTitulo,
  anchosUtiles,
  CALENDARIO_EN_LETRAS,
  MINIMO_EN_LETRAS,
  escalaCenso,
  ICONO_CALENDARIO,
  LETRA_TAMANO,
  paletaCenso,
  tituloQueCabe,
  type PaletaCenso,
  type TamanoLetraCenso,
} from "./censo-estilos";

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
  /**
   * Con estilo: cuánto crece todo respecto a «Compacto» (letra, encabezados, rellenos, cabecera y
   * el ancho de las columnas angostas). 1 en el impreso de siempre.
   */
  escala: number;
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
    escala: 1,
  },
  comoda: {
    letra: 6.8,
    interlinea: 1.18,
    relleno: { vertical: 2, horizontal: 2.4 },
    margen: 22,
    encabezadoTabla: 6.4,
    anchos: ANCHOS,
    escala: 1,
  },
};

/**
 * Márgenes de la hoja con estilo (j1, 3 dic): el mínimo que imprime sin recortar una impresora de
 * oficina, igual en los cuatro lados. La HP Smart Tank 750 del servicio no imprime 3.3 mm (9.4 pt)
 * por lado; las láser de oficina, ≈ 4.2 mm (12 pt). 14 pt (4.9 mm) deja ese mínimo más ≈ 0.7 mm de
 * tolerancia de arrastre del papel. La tinta del pie queda a 14 pt del borde (su base, a 13). Lo
 * que se gana frente a los 20 pt de antes va a la tabla: 12 pt más de ancho y 5 de alto por hoja.
 * docs/estado/reportes/j1-censo-impreso-centrado.md.
 */
export const MARGENES_CENSO = { arriba: 14, lados: 14, abajo: 28, pie: 13 } as const;

/**
 * Medidas de los estilos (propuesta del 2 dic): «Compacto» es exactamente la compacta de siempre;
 * «Normal» y «Grande» escalan juntos letra, encabezado, rellenos y cabecera (la interlínea es la
 * misma proporción) y el margen de la hoja no cambia.
 */
export function medidasDeLetra(t: TamanoLetraCenso): Medidas {
  const b = MEDIDAS.compacta;
  const s = escalaCenso(t);
  if (s === 1) return b;
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    letra: LETRA_TAMANO[t],
    interlinea: b.interlinea,
    relleno: { vertical: r(b.relleno.vertical * s), horizontal: r(b.relleno.horizontal * s) },
    margen: b.margen,
    encabezadoTabla: r(b.encabezadoTabla * s),
    anchos: ANCHOS,
    escala: s,
  };
}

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

/** Colores de las celdas con un estilo nuevo (los de la paleta). */
function coloresDeEstilo(p: PaletaCenso): Colores {
  return {
    texto: p.texto,
    rejilla: p.rejilla,
    alarma: p.alarma,
    listoAlta: p.verdeFondo,
    programado: p.azulFondo,
    grupo: p.grupo.fondo ?? "#FFFFFF",
    banda: p.inst,
    sinRellenos: !p.rellenos,
  };
}

interface Kit {
  m: Medidas;
  c: Colores;
  e: ReturnType<typeof crearEstilos>;
  visibles: ReadonlySet<ColumnaCenso>;
  /** Ancho de la tabla en puntos (hoja menos márgenes). */
  anchoTabla: number;
  /** Ancho útil de la columna «Cama» en puntos (sin relleno): la cama se ajusta a él. */
  anchoCama: number;
  /** Con estilo (banda, barra, tinta): su paleta. null: el impreso anterior. */
  n: PaletaCenso | null;
}

function crearEstilos(m: Medidas, c: Colores) {
  return StyleSheet.create({
    texto: { fontSize: m.letra, lineHeight: m.interlinea, color: c.texto },
    centro: { fontSize: m.letra, lineHeight: m.interlinea, color: c.texto, textAlign: "center" },
    alarma: { fontWeight: PESO.semi, color: c.alarma },
    // Prioritario del jefe: mismo peso y mismo texto (no cambia el alto), subrayado y en alarma.
    prioritario: { color: c.alarma, textDecoration: "underline" },
    // Marca «PRIORITARIO» superpuesta abajo a la derecha de la celda: fuera del flujo del texto.
    marcaPrioritario: {
      position: "absolute",
      right: 1,
      bottom: 0.6,
      paddingHorizontal: 1.4,
      borderWidth: 0.5,
      borderColor: c.alarma,
      borderRadius: 1.5,
      backgroundColor: "#FFFFFF",
    },
    textoMarcaPrioritario: {
      fontSize: Math.max(4.2, m.letra * 0.62),
      lineHeight: 1.15,
      fontWeight: PESO.semi,
      color: c.alarma,
      letterSpacing: 0.2,
    },
    marcado: { fontWeight: PESO.semi },
    vacio: { fontSize: m.letra, color: c.rejilla, textAlign: "center" },
    piezas: { flexDirection: "row", flexWrap: "wrap" },
  });
}

// ── Catálogos ─────────────────────────────────────────────────────────────

const ESTADOS: Record<EstadoCenso, string> = {
  recien_ingresado: "Recién ingresado",
  en_protocolo: "Completar protocolo",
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
  apto_con_recomendaciones: "apto c/rec.",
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

/** Marcas junto a la cama (propuesta del 2 dic): ✓ listo para alta, ◆ programado, ↗ fuera. */
const TRAZO_MARCA = {
  alta: { d: "M1.2 5.4 4 8.2 8.9 2", grosor: 1.9, relleno: false },
  programado: { d: "M5 .6 9.4 5 5 9.4.6 5z", grosor: 0, relleno: true },
  fuera: { d: "M2 8 8 2M3.6 1.6H8.4V6.4", grosor: 1.7, relleno: false },
} as const;

export function MarcaCama({
  tipo,
  color,
  lado,
}: {
  tipo: keyof typeof TRAZO_MARCA;
  color: string;
  lado: number;
}) {
  const t = TRAZO_MARCA[tipo];
  return (
    <Svg width={lado} height={lado} viewBox="0 0 10 10">
      <Path
        d={t.d}
        fill={t.relleno ? color : "none"}
        stroke={t.relleno ? undefined : color}
        strokeWidth={t.relleno ? undefined : t.grosor}
      />
    </Svg>
  );
}

/** Qué marca lleva la cama (solo en piso; los graves ya van invertidos). */
function marcaDe(p: PacienteCenso): keyof typeof TRAZO_MARCA | null {
  if (p.grave || ubicacion(p) !== "piso" || (p.cama?.length ?? 0) > 5) return null;
  if (p.fuera) return "fuera";
  if (listoParaAlta(p)) return "alta";
  if (programadoConFecha(p)) return "programado";
  return null;
}

/**
 * La cama completa en su columna (hasta 8 caracteres, 0500; «WWWWWWWW» incluida): en un renglón con
 * la letra del cuerpo o algo menor, o en dos (`ajustarCama`). Nunca invade la columna vecina.
 */
function camaQueCabe(cama: string, k: Kit): { fontSize: number; texto: string } {
  const a = ajustarCama(cama, k.anchoCama, { maximo: k.m.letra, minimo: k.m.letra * 0.75 });
  return { fontSize: a.tamano, texto: a.renglones.join("\n") };
}

function CeldaCama({ p, k }: { p: PacienteCenso; k: Kit }) {
  const n = k.n;
  const ambar = n?.ubicacionEnAmbar ? n.ambar : k.c.texto;
  // Cama de otro servicio: su número real; sin él, "Sin cama" (no espera cama de este servicio).
  if (ubicacion(p) === "otro") {
    const a = p.cama ? camaQueCabe(p.cama, k) : null;
    return (
      <Text
        style={[
          k.e.centro,
          n ? k.e.marcado : {},
          n && p.grave ? { color: "#FFFFFF" } : {},
          a ? { fontSize: a.fontSize } : {},
        ]}
      >
        {a?.texto ?? "Sin cama"}
      </Text>
    );
  }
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
      : "Espera cama";
    return (
      <View style={{ alignItems: "center" }}>
        <IconoEspera color={n && p.grave ? "#FFFFFF" : ambar} lado={k.m.letra + 0.6} />
        <Text style={[k.e.centro, n && p.grave ? { color: "#FFFFFF" } : {}]}>{lineas}</Text>
      </View>
    );
  }
  const cama = camaQueCabe(p.cama ?? "", k);
  if (!n) return <Text style={[k.e.centro, { fontSize: cama.fontSize }]}>{cama.texto}</Text>;
  const marca = marcaDe(p);
  const lado = 4.4 * k.m.escala;
  return (
    <>
      <Text
        style={[
          k.e.centro,
          TABULAR,
          k.e.marcado,
          p.grave ? { color: "#FFFFFF" } : {},
          { fontSize: cama.fontSize },
        ]}
      >
        {cama.texto}
      </Text>
      {marca ? (
        <View
          style={{
            position: "absolute",
            left: (n.barra ? 3.4 : 1.5) * k.m.escala,
            top: "50%",
            marginTop: -lado / 2,
          }}
        >
          <MarcaCama
            tipo={marca}
            lado={lado}
            color={
              marca === "alta"
                ? n.marca.alta
                : marca === "programado"
                  ? n.marca.programado
                  : n.marca.ubicacion
            }
          />
        </View>
      ) : null}
    </>
  );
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
  const n = k.n;
  return (
    <View>
      <Text style={[k.e.texto, n ? k.e.marcado : {}]}>{p.nombre}</Text>
      {faltantes.length > 0 ? (
        <Text style={[k.e.texto, TABULAR, n ? { color: n.secundario } : {}]}>
          {faltantes.join(" · ")}
        </Text>
      ) : null}
      {p.otroServicio ? (
        <Text style={[k.e.texto, n?.ubicacionEnAmbar ? { color: n.ambar } : {}]}>
          {`En ${p.otroServicio}`}
        </Text>
      ) : null}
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
function CeldaDiagnostico({ p, k }: { p: PacienteCenso; k: Kit }) {
  const { texto, cie10, comorbilidades, lado, descripcion } = p.diagnostico;
  const dx = formatoDiagnostico({ cie10, complemento: texto, lado, descripcion }, "");
  const comorb = comorbilidades.length > 0 ? comorbilidades.join(", ") : null;
  const n = k.n;
  if (!n || n.secundario === n.texto)
    return <Text style={k.e.texto}>{[dx, comorb].filter(Boolean).join(" · ")}</Text>;
  // Código y comorbilidades en el gris secundario; ningún tramo empieza con espacio.
  const sec = { color: n.secundario };
  const conCodigo = cie10 && dx.startsWith(`${cie10} - `);
  const resto = conCodigo ? dx.slice(cie10.length + 3) : dx;
  return (
    <Text style={k.e.texto}>
      {conCodigo ? <Text style={sec}>{`${cie10} - `}</Text> : null}
      {comorb ? `${resto} · ` : resto}
      {comorb ? <Text style={sec}>{comorb}</Text> : null}
    </Text>
  );
}

/**
 * Estado, en negrita si es listo para alta o programado con fecha (así se lee también sin
 * rellenos). La cirugía y el traslado a otra unidad van en la celda ancha de pendientes.
 */
function CeldaEstado({ p, k }: { p: PacienteCenso; k: Kit }) {
  const base = ESTADOS[p.estado];
  const texto = programadoConFecha(p) ? `${base} ${fechaCorta(p.fechaCirugia!)}` : base;
  const marcado = listoParaAlta(p) || programadoConFecha(p);
  const color =
    k.n?.estadoEnColor && listoParaAlta(p)
      ? { color: k.n.verde }
      : k.n?.estadoEnColor && programadoConFecha(p)
        ? { color: k.n.azul }
        : {};
  return <Text style={[k.e.centro, marcado ? k.e.marcado : {}, color]}>{texto}</Text>;
}

function textoTercerNivel(p: PacienteCenso): string {
  if (!p.tercerNivel) return "";
  const { fecha, folio } = p.tercerNivel;
  return [fecha ? `Traslado ${fechaCorta(fecha)}` : "Traslado", folio ? `folio ${folio}` : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Un solo párrafo: GRAVE (alarma), recién ingresado, fuera de la unidad, cirugía de la estancia, traslado a otra
 * unidad, motivo del estado y pendientes separados por "/". Los prioritarios del jefe (0380) se
 * quedan en su lugar, subrayados en el color de alarma (sin cambiar el peso ni el texto), y la marca
 * «PRIORITARIO» va superpuesta en la esquina de la celda: no agrega texto ni alto a la fila, así que
 * ningún paciente cambia de hoja por un prioritario.
 */
function CeldaPendientes({ p, k }: { p: PacienteCenso; k: Kit }) {
  const grave = p.grave && p.graveMotivo ? `GRAVE: ${p.graveMotivo}.` : null;
  const prioritarios = new Set(p.prioritarios ?? []);
  const tercer = p.tercerNivel && !k.visibles.has("tercerNivel") ? textoTercerNivel(p) : null;
  const antes = [
    // La marca «Recién ingresado» (Ángel, 4 dic), sobria, al inicio de la celda ancha.
    p.recienIngresado ? "Recién ingresado." : null,
    // Sin repetir «Tratante por elegir» si ya lo dice la columna del médico.
    ...(p.porCompletar ?? [])
      .filter((t) => t !== p.medicoTratante || !k.visibles.has("medico"))
      .map((t) => `${t}.`),
    p.fuera ? (/^fuera\b/i.test(p.fuera) ? `${p.fuera}.` : `Fuera · ${p.fuera}.`) : null,
    p.cirugia ? `${p.cirugia}.` : null,
    tercer ? `${tercer}.` : null,
    p.estadoMotivo ? `${p.estadoMotivo}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const hayPendientes = p.pendientes.length > 0;
  if (!grave && !antes && !hayPendientes) return <Vacio k={k} />;
  const conMarca = prioritarios.size > 0;
  return (
    <>
      <Text style={k.e.texto}>
        {grave ? (
          <Text style={k.e.alarma}>{antes || hayPendientes ? `${grave} ` : grave}</Text>
        ) : null}
        {antes ? (hayPendientes ? `${antes} ` : antes) : null}
        {p.pendientes.map((t, i) => (
          <Text key={i} style={prioritarios.has(t) ? k.e.prioritario : undefined}>
            {i > 0 ? ` / ${t}` : t}
          </Text>
        ))}
      </Text>
      {conMarca ? (
        <View style={k.e.marcaPrioritario}>
          <Text style={k.e.textoMarcaPrioritario}>PRIORITARIO</Text>
        </View>
      ) : null}
    </>
  );
}

type LabDelGrupo = { clave: ClaveLab; valor: number; nivel?: NivelLabCenso };

type OtrosDelGrupo = NonNullable<PacienteCenso["otrosLaboratorios"]>;
type GrupoLab = { labs: LabDelGrupo[]; otros: OtrosDelGrupo };

function gruposLab(p: PacienteCenso): [string, GrupoLab][] {
  const grupos = new Map<string, GrupoLab>();
  const grupo = (fecha: string) => {
    const g = grupos.get(fecha) ?? { labs: [], otros: [] };
    grupos.set(fecha, g);
    return g;
  };
  for (const clave of ORDEN_LABS) {
    const med = p.laboratorios[clave];
    if (!med) continue;
    grupo(med.fecha).labs.push({ clave, valor: med.valor, nivel: med.nivel });
  }
  for (const o of p.otrosLaboratorios ?? []) grupo(o.fecha).otros.push(o);
  return [...grupos.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

/**
 * "28/11: Hb 8.4▼ TP 16.2▲ Plaq 138,000▼" — cada dato es una pieza que no se
 * parte de su etiqueta; los fuera de corte, en alarma con flecha. La glucosa en
 * alerta (0711: amarillo en pantalla) lleva ↑ sin negritas, en ámbar si hay
 * color: se distingue de la alarma ▲ en negritas aun en grises.
 */
function CeldaLaboratorios({ p, k }: { p: PacienteCenso; k: Kit }) {
  const grupos = gruposLab(p);
  if (grupos.length === 0) return <Text style={k.e.centro}>Sin laboratorios</Text>;
  return (
    <View>
      {grupos.map(([fecha, { labs, otros }]) => (
        <View key={fecha} style={k.e.piezas}>
          <Text style={[k.e.texto, TABULAR, { marginRight: 2 }]}>{`${fechaCorta(fecha)}:`}</Text>
          {labs.map(({ clave, valor, nivel }) => {
            const fuera = nivel ? nivel === "alta" || nivel === "baja" : fueraDeCorte(clave, valor);
            const alerta = nivel === "alerta";
            const flecha = fuera
              ? nivel === "baja" || (!nivel && clave !== "tp" && clave !== "glucosa")
                ? "▼"
                : "▲"
              : alerta
                ? "↑"
                : "";
            const cifra = numero(valor, clave === "hb" || clave === "tp" ? 1 : undefined);
            return (
              <Text
                key={clave}
                wrap={false}
                style={[
                  k.e.texto,
                  TABULAR,
                  { marginRight: 2.2 },
                  fuera ? k.e.alarma : alerta && k.n ? { color: k.n.ambar } : {},
                ]}
              >
                {`${LAB[clave].etiqueta} ${cifra}${flecha}`}
              </Text>
            );
          })}
          {otros.map((o) => (
            <Text
              key={o.texto}
              style={[k.e.texto, TABULAR, { marginRight: 2.2 }, o.fuera ? k.e.alarma : {}]}
            >
              {o.texto}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function LineaValoracion({ sigla, v, k }: { sigla: string; v: ValoracionCenso | null; k: Kit }) {
  const resultado = v?.resultado ?? "pendiente";
  const detalle = [v?.riesgo, v?.fecha ? fechaCorta(v.fecha) : null].filter(Boolean).join(" · ");
  const texto = VALORACION[resultado];
  const sec = k.n ? { color: k.n.secundario } : {};
  return (
    <Text style={[k.e.texto, TABULAR]}>
      <Text style={sec}>{`${sigla} `}</Text>
      <Text style={resultado === "no_apto" ? k.e.alarma : {}}>{detalle ? `${texto} ` : texto}</Text>
      {detalle ? <Text style={sec}>{`· ${detalle}`}</Text> : ""}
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

/**
 * Pesos de las columnas en esta hoja. «Compacto»: el reparto de siempre (`repartirAnchos`). Con
 * letra más grande, cada columna recibe al menos lo que su dato necesita con esa letra
 * (`MINIMO_EN_LETRAS`: once dígitos del NSS, «evolución» en el estado…) y las demás se reparten el
 * resto en la proporción de siempre: anchos, letra, interlínea y cabecera crecen juntos sin que un
 * dato se salga de su celda. Si ni así cabe todo (muchas columnas con letra grande), todos los
 * mínimos se reducen en la misma proporción.
 */
export function pesosDelImpreso(
  claves: readonly ColumnaCenso[],
  m: Pick<Medidas, "anchos" | "escala" | "relleno" | "letra">,
  anchoTabla: number,
): Record<ColumnaCenso, number> {
  const base = repartirAnchos(claves, m.anchos);
  if (m.escala === 1) return base;
  const utiles = anchosUtiles(claves, base, anchoTabla, m.relleno.horizontal, 0.35);
  const total = claves.reduce((t, c) => t + utiles[c], 0);
  const necesita = (c: ColumnaCenso) => MINIMO_EN_LETRAS[c] * m.letra;
  const fijas = new Set<ColumnaCenso>();
  let resto = total;
  for (let vuelta = 0; vuelta < claves.length; vuelta++) {
    const libres = claves.filter((c) => !fijas.has(c));
    resto = total - [...fijas].reduce((t, c) => t + necesita(c), 0);
    const peso = libres.reduce((t, c) => t + base[c], 0);
    const nuevas = libres.filter((c) => peso <= 0 || (resto * base[c]) / peso < necesita(c));
    if (nuevas.length === 0) break;
    for (const c of nuevas) fijas.add(c);
  }
  const salida = { ...base };
  const libres = claves.filter((c) => !fijas.has(c));
  const peso = libres.reduce((t, c) => t + base[c], 0);
  const minimos = [...fijas].reduce((t, c) => t + necesita(c), 0);
  if (libres.length === 0 || resto <= 0) {
    // Ni los mínimos caben: todos en la misma proporción.
    for (const c of claves) salida[c] = (necesita(c) * total) / minimos;
    return salida;
  }
  for (const c of fijas) salida[c] = necesita(c);
  for (const c of libres) salida[c] = (resto * base[c]) / peso;
  return salida;
}

/** Ancho útil (pt, sin relleno) de la columna «Cama» con estas columnas, esta letra y esta hoja. */
export function anchoCamaDelImpreso(
  claves: readonly ColumnaCenso[],
  m: Pick<Medidas, "anchos" | "escala" | "relleno" | "letra">,
  anchoTabla: number,
): number {
  const utiles = anchosUtiles(
    claves,
    pesosDelImpreso(claves, m, anchoTabla),
    anchoTabla,
    m.relleno.horizontal,
    0.35,
  );
  // Medio punto de holgura: el motor redondea los anchos de las celdas.
  return (utiles.cama ?? 0) - 0.5;
}

/** Calendario dibujado (Inter no trae el glifo): «Ingreso» cuando el texto no cabe (decisión 38). */
function IconoCalendario({ color, lado }: { color: string; lado: number }) {
  return (
    <Svg width={lado} height={lado} viewBox="0 0 10 10">
      <Path
        d="M1.3 2.3h7.4v6.6H1.3zM1.3 4.4h7.4M3.3 1v2.4M6.7 1v2.4"
        fill="none"
        stroke={color}
        strokeWidth={0.9}
      />
    </Svg>
  );
}

/**
 * Encabezados que no chocan (decisión 38): cada columna toma el título más largo que cabe en un
 * renglón con el ancho que le toca en esta hoja, con esta letra y estas columnas.
 */
export function titulosDelImpreso(
  claves: readonly ColumnaCenso[],
  m: Pick<Medidas, "anchos" | "escala" | "relleno" | "encabezadoTabla" | "letra">,
  anchoTabla: number,
): Record<string, { titulo: string; tamano: number }> {
  const pesos = pesosDelImpreso(claves, m, anchoTabla);
  const utiles = anchosUtiles(claves, pesos, anchoTabla, m.relleno.horizontal, 0.35);
  return Object.fromEntries(
    claves.map((c) => [
      c,
      tituloQueCabe(c, anchoParaTitulo(c, utiles[c], m.relleno.horizontal), m.encabezadoTabla),
    ]),
  );
}

function definirColumnas(k: Kit): Record<ColumnaCenso, ColumnaPDF<FilaCenso>> {
  const { e, m } = k;
  const a = pesosDelImpreso([...k.visibles], m, k.anchoTabla);
  const sec = k.n && k.n.secundario !== k.n.texto ? { color: k.n.secundario } : {};
  const centro = (texto: string | number | null, secundario = false) =>
    texto === null || texto === "" ? (
      <Vacio k={k} />
    ) : (
      <Text style={[e.centro, TABULAR, secundario ? sec : {}]}>{texto}</Text>
    );
  return {
    numero: { titulo: "#", ancho: a.numero, alinear: "center", valor: (p) => centro(p.n) },
    cama: {
      titulo: "Cama",
      ancho: a.cama,
      alinear: "center",
      valor: (p) => <CeldaCama p={p} k={k} />,
      // Grave: la cama invertida (blanco sobre rojo) en los tres estilos. A: la cama de quien no
      // está en su lugar (fuera, urgencias, cama prestada) con relleno ámbar tenue.
      estilo: (p) =>
        !k.n
          ? undefined
          : p.grave
            ? { backgroundColor: k.n.rojo === "#000000" ? k.n.rojoBarra : k.n.rojo }
            : k.n.rellenos && fueraDeSuLugar(p)
              ? { backgroundColor: k.n.ambarFondo }
              : undefined,
    },
    nss: {
      titulo: "NSS",
      ancho: a.nss,
      alinear: "center",
      valor: (p) => centro(p.nss ?? "Provisional", true),
    },
    agregado: {
      titulo: "Agregado",
      ancho: a.agregado,
      alinear: "center",
      valor: (p) =>
        p.agregado ? <Text style={[e.centro, sec]}>{p.agregado}</Text> : <Vacio k={k} />,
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
      valor: (p) => centro(fechaCorta(p.ingreso), true),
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
      valor: (p) => centro(p.viaIngreso ? VIAS[p.viaIngreso] : null, true),
    },
    diagnostico: {
      titulo: "Diagnóstico",
      ancho: a.diagnostico,
      valor: (p) => <CeldaDiagnostico p={p} k={k} />,
    },
    medico: {
      titulo: "Médico",
      ancho: a.medico,
      alinear: "center",
      valor: (p) => centro(p.medicoTratante ? sinTratamiento(p.medicoTratante) : null, true),
    },
    estado: {
      titulo: "Estado",
      ancho: a.estado,
      alinear: "center",
      valor: (p) => <CeldaEstado p={p} k={k} />,
      estilo: (p) =>
        programadoConFecha(p) && !listoParaAlta(p) && !k.c.sinRellenos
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

/** Anexo «Recomendaciones de listos y programados»: el texto tal cual, sin recortar. */
function columnasRecomendaciones(k: Kit): ColumnaPDF<RecomendacionCenso>[] {
  const { e } = k;
  const a = k.m.anchos;
  return [
    {
      titulo: "Cama",
      ancho: a.numero + a.cama,
      alinear: "center",
      valor: (r) => <Text style={e.centro}>{r.cama ?? "—"}</Text>,
    },
    {
      titulo: "Nombre",
      ancho: a.nss + a.agregado + a.nombre,
      valor: (r) => <Text style={e.texto}>{r.paciente}</Text>,
    },
    {
      titulo: "Situación",
      ancho: 4,
      valor: (r) => <Text style={e.texto}>{r.situacion}</Text>,
    },
    {
      titulo: "Recomendaciones",
      ancho: 18,
      valor: (r) => (
        <View>
          {r.lineas.map((l, i) => (
            <Text key={i} style={e.texto}>
              {l}
            </Text>
          ))}
        </View>
      ),
    },
  ];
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
      // Siempre la cirugía que se realizó, aunque sea la planeada (decisión 39: «uno no tiene en la
      // mente la programación del día previo»); en negrita solo si cambió.
      valor: (c) => (
        <Text style={[e.texto, c.fueLaPlaneada ? {} : { fontWeight: PESO.semi }]}>
          {c.realizada ?? (c.fueLaPlaneada ? c.planeada : "Sin registrar")}
        </Text>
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
      return datos.zona ? fechaHoraEn(datos.generadoEn ?? new Date(), datos.zona) : null;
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

/** Datos rotulados de la cabecera nueva: unidad, servicio y bitácora ya van en la identidad. */
const CAMPOS_CABECERA: CampoMembreteCenso[] = [
  "guardia",
  "pacientes",
  "camas",
  "camaAjena",
  "enEspera",
  "graves",
  "ingresos",
  "egresos",
  "porEgresar",
  "estanciaProlongada",
  "cirugias",
];

/** Alto de la cabecera nueva en «Compacto»: el mismo de la de siempre (33 pt + 3 de separación). */
export const ALTO_CABECERA_CENSO = 33;

/** Ancho del bloque de identidad (institución, unidad, servicio y fecha) en «Compacto». */
const ANCHO_IDENTIDAD = 208;
const ESPACIADO_INSTITUCION = 0.25 / 4.7;
const TAMANO_SELLO = 4.8;

/**
 * Institución, unidad y servicio que caben COMPLETOS en el bloque de identidad (33 pt × 208 en
 * «Compacto»), aun con los textos más largos que admite «Identidad de la unidad» (tres renglones de
 * institución de 90 letras, unidad de 120): cada uno se parte en renglones y, si hace falta, reduce
 * la letra; la unidad cede primero hasta que todo entra en el alto. El sello «DATOS DE PRUEBA» va a
 * la derecha del servicio, con su ancho descontado: ya no se encima en el nombre de la unidad.
 */
export function identidadQueCabe(
  institucion: string,
  unidad: string,
  servicio: string,
  sello: string | null,
  s = 1,
) {
  const ancho = ANCHO_IDENTIDAD * s;
  const alto = ALTO_CABECERA_CENSO * s;
  const inst = ajustarTexto(institucion.toUpperCase(), ancho, {
    maximo: 4.7 * s,
    minimo: 3.4 * s,
    maxRenglones: 3,
    espaciado: ESPACIADO_INSTITUCION,
  });
  const anchoSello = sello ? anchoTexto(sello, TAMANO_SELLO * s) + (5 + 4) * s : 0;
  const serv = ajustarTexto(servicio, ancho - anchoSello, {
    maximo: 5.6 * s,
    minimo: 4.2 * s,
    maxRenglones: 1,
  });
  const fijo =
    inst.renglones.length * inst.tamano * 1.15 + 0.6 * s + serv.tamano * 1.15 + 0.6 * s + 0.4 * s;
  let maximo = 8.2 * s;
  let uni = ajustarTexto(unidad, ancho, { maximo, minimo: 4.6 * s, maxRenglones: 2 });
  while (fijo + uni.renglones.length * uni.tamano * 1.1 > alto && maximo > 4.6 * s) {
    maximo = Math.round((uni.tamano - 0.1) * 100) / 100;
    uni = ajustarTexto(unidad, ancho, { maximo, minimo: 4.6 * s, maxRenglones: 2 });
  }
  return { institucion: inst, unidad: uni, servicio: serv };
}

/**
 * Cabecera de los estilos nuevos (propuesta del 2 dic, §2): una fila de alto fijo con el hueco del
 * logo, la identidad de la unidad (institución, unidad con el sello de prueba, servicio y
 * bitácora), los datos rotulados y, debajo de ellos, la leyenda de filtros en UN renglón (ya no
 * cuesta alto). El logo, cuando la unidad lo cargue, entra en su caja sin hacerla crecer; sin
 * logo, el hueco queda vacío. El segundo logo es opcional (si no hay, los datos toman su ancho).
 */
function BloqueCabecera({ datos, k, n }: { datos: DatosCenso; k: Kit; n: PaletaCenso }) {
  const m = { ...MEMBRETE_CENSO_FABRICA, ...datos.membrete };
  const s = k.m.escala;
  const alto = ALTO_CABECERA_CENSO * s;
  const institucion = [...(m.titulos ?? []).filter((t) => t !== "Censo del servicio"), m.organo]
    .filter(Boolean)
    .join(" · ");
  const campos = CAMPOS_CABECERA.map((campo) => ({
    campo,
    valor: valorCampo(campo, datos, m),
  })).filter((x) => x.valor !== null && x.valor !== "");
  const filtro = [datos.vista, datos.filtro].filter(Boolean).join(" · ");
  const bitacora = tituloBitacora(datos.fechaBitacora).replace(/^Bitácora del /, "Censo del ");
  const logo = (imagen: ImagenMembrete | null | undefined, ancho: number) => (
    <View style={{ width: ancho * s, height: alto, justifyContent: "center" }}>
      {imagen ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
        <Image src={imagen.src} style={{ width: ancho * s, height: alto, objectFit: "contain" }} />
      ) : null}
    </View>
  );
  const linea = { borderColor: n.rejilla, borderWidth: 0.35 };
  const id = identidadQueCabe(
    institucion || "Censo del servicio",
    m.unidad ?? "Unidad médica",
    m.servicio ? `${m.servicio} · ${bitacora}` : bitacora,
    datos.leyenda ?? null,
    s,
  );
  // «Guardia de hoy»: si la lista no cabe en su celda, termina en «y N más» (nunca a media palabra).
  const anchoCampos =
    k.anchoTabla - (33 + 5) * s - (ANCHO_IDENTIDAD + 5) * s - (m.imagenDerecha ? (52 + 5) * s : 0);
  const pesoCampos = campos.reduce((t, x) => t + PESO_CAMPO[x.campo], 0);
  const anchoValor = (campo: CampoMembreteCenso) =>
    ((anchoCampos - 0.35 * (campos.length + 1)) * PESO_CAMPO[campo]) / pesoCampos - 3 * s - 0.5;
  return (
    <View style={{ flexDirection: "row", height: alto, marginBottom: 3, alignItems: "stretch" }}>
      <View style={{ marginRight: 5 * s }}>{logo(m.imagenIzquierda, 33)}</View>
      <View style={{ width: ANCHO_IDENTIDAD * s, marginRight: 5 * s, justifyContent: "center" }}>
        {id.institucion.renglones.map((r, i) => (
          <Text
            key={i}
            style={{
              fontSize: id.institucion.tamano,
              lineHeight: 1.15,
              fontWeight: PESO.semi,
              letterSpacing: id.institucion.tamano * ESPACIADO_INSTITUCION,
              color: n.secundario,
              marginBottom: i === id.institucion.renglones.length - 1 ? 0.6 * s : 0,
            }}
          >
            {r}
          </Text>
        ))}
        {id.unidad.renglones.map((r, i) => (
          <Text
            key={i}
            style={{
              fontSize: id.unidad.tamano,
              lineHeight: 1.1,
              fontWeight: PESO.semi,
              color: n.inst,
              marginBottom: i === id.unidad.renglones.length - 1 ? 0.6 * s : 0,
            }}
          >
            {r}
          </Text>
        ))}
        {/* El sello de prueba va en su lugar, a la derecha del servicio: nunca encima del nombre. */}
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text
            style={{
              fontSize: id.servicio.tamano,
              lineHeight: 1.15,
              color: n.texto,
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: 0,
            }}
          >
            {id.servicio.cabe && m.servicio ? (
              <Text style={{ fontWeight: PESO.semi }}>{`${m.servicio} · `}</Text>
            ) : null}
            {id.servicio.cabe ? bitacora : id.servicio.renglones[0]}
          </Text>
          {datos.leyenda ? (
            <Text
              style={{
                fontSize: TAMANO_SELLO * s,
                fontWeight: PESO.semi,
                color: "#FFFFFF",
                backgroundColor: n.grises ? "#000000" : n.rojo,
                paddingHorizontal: 2.5 * s,
                paddingVertical: 0.4 * s,
                marginLeft: 4 * s,
              }}
            >
              {datos.leyenda}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ flexGrow: 1, flexBasis: 0, justifyContent: "center" }}>
        <View style={[{ flexDirection: "row" }, linea, { borderRightWidth: 0 }]}>
          {campos.map(({ campo, valor }) => (
            <View
              key={campo}
              style={{
                flexGrow: PESO_CAMPO[campo],
                flexBasis: 0,
                borderRightWidth: 0.35,
                borderRightColor: n.rejilla,
              }}
            >
              <View
                style={{
                  flexGrow: 1,
                  justifyContent: "center",
                  backgroundColor: n.rotulo.fondo,
                  borderBottomWidth: n.rotulo.filete ? 0.35 : 0,
                  borderBottomColor: n.rejilla,
                  paddingVertical: 1 * s,
                  paddingHorizontal: 1.5 * s,
                }}
              >
                <Text
                  style={{
                    fontSize: 4.9 * s,
                    lineHeight: 1.2,
                    fontWeight: PESO.semi,
                    color: n.rotulo.texto,
                    textAlign: "center",
                  }}
                >
                  {m.etiquetas?.[campo] ?? ETIQUETAS_MEMBRETE_CENSO[campo]}
                </Text>
              </View>
              <Text
                style={[
                  k.e.centro,
                  TABULAR,
                  {
                    paddingVertical: 1 * s,
                    paddingHorizontal: 1.5 * s,
                    // La guardia con un solo nombre que no cabe parte renglón antes que cortarse.
                    maxLines: campo === "guardia" ? 2 : 1,
                  },
                ]}
              >
                {campo === "guardia" && valor
                  ? guardiaQueCabe(valor, anchoValor(campo), k.m.letra, 2)
                  : valor}
              </Text>
            </View>
          ))}
        </View>
        {/* Vista personal o filtrado: dicho arriba, en negrita, en un renglón (punto 18 del 2 dic). */}
        {filtro ? (
          <View style={{ marginTop: 1.4 * s, paddingLeft: 4.6 * s }}>
            <View
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: 2.6 * s,
                backgroundColor: n.inst,
              }}
            />
            <Text
              style={{
                fontSize: 5.6 * s,
                lineHeight: 1.12,
                fontWeight: PESO.semi,
                color: n.texto,
                paddingVertical: 0.7 * s,
                textOverflow: "ellipsis",
                maxLines: 1,
              }}
            >
              {filtro}
            </Text>
          </View>
        ) : null}
      </View>
      {m.imagenDerecha ? (
        <View style={{ marginLeft: 5 * s }}>{logo(m.imagenDerecha, 52)}</View>
      ) : null}
    </View>
  );
}

/**
 * Leyenda del pie de los estilos nuevos (una línea, en el lugar de la de siempre): grave, las
 * marcas de la cama y la alarma.
 */
function LeyendaEstilo({ n }: { n: PaletaCenso }) {
  const t = { fontSize: 5, color: n.texto };
  const lado = 4.4;
  const sep = { marginRight: 6 };
  const marca = (tipo: "alta" | "programado" | "fuera", color: string) => (
    <View style={{ marginRight: 1.6 }}>
      <MarcaCama tipo={tipo} color={color} lado={lado} />
    </View>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <View
        style={{
          width: 7,
          height: 4.5,
          backgroundColor: n.grises ? n.rojoBarra : n.rojo,
          marginRight: 1.6,
        }}
      />
      <Text style={[t, sep]}>Grave</Text>
      {marca("alta", n.marca.alta)}
      <Text style={[t, sep]}>Listo para alta</Text>
      {marca("programado", n.marca.programado)}
      <Text style={[t, sep]}>Programado, con fecha</Text>
      {marca("fuera", n.marca.ubicacion)}
      <View style={{ marginRight: 1.6 }}>
        <IconoEspera color={n.marca.ubicacion} lado={lado} />
      </View>
      <Text style={[t, sep]}>No está en su cama: fuera, urgencias o cama prestada</Text>
      <Text style={[t, { fontWeight: PESO.semi, color: n.alarma, marginRight: 1.6 }]}>
        {"Negrita ▲▼ ⚠"}
      </Text>
      <Text style={t}>alarma</Text>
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

/** No está en su cama: fuera de la unidad, en espera (urgencias) o en cama de otro servicio. */
function fueraDeSuLugar(p: PacienteCenso): boolean {
  return ubicacion(p) !== "piso" || !!p.fuera;
}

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
  const estilo = opciones.estilo ?? null;
  const densidad = opciones.densidad ?? DENSIDAD_CENSO_FABRICA;
  const tinta = opciones.tinta ?? TINTA_CENSO_FABRICA;
  const m = estilo ? medidasDeLetra(opciones.letra ?? "compacto") : MEDIDAS[densidad];
  const membrete = { ...MEMBRETE_CENSO_FABRICA, ...datos.membrete };
  const banda = colorSeguro(membrete.colorBanda ?? MEMBRETE_CENSO_FABRICA.colorBanda!);
  const n = estilo ? paletaCenso(estilo, banda, !!opciones.grises) : null;
  const c = n ? coloresDeEstilo(n) : colores(tinta, banda);
  const claves = opciones.columnas ?? COLUMNAS_CENSO_FABRICA;
  const hoja = opciones.tamano ?? "carta";
  const margenes = estilo ? MARGENES_CENSO : null;
  const anchoTabla = MEDIDAS_HOJA[hoja].largo - 2 * (margenes?.lados ?? m.margen);
  const k: Kit = {
    m,
    c,
    e: crearEstilos(m, c),
    visibles: new Set(claves),
    anchoTabla,
    anchoCama: anchoCamaDelImpreso(claves, m, anchoTabla),
    n,
  };
  const definidas = definirColumnas(k);
  // Encabezados que no chocan (decisión 38): el título que cabe; si es el calendario, dibujado.
  const titulos = titulosDelImpreso(claves, m, anchoTabla);
  const textoEncabezado = n ? n.encabezado.texto : c.sinRellenos ? c.banda : textoSobre(c.banda);
  const columnas = claves.map((clave): ColumnaPDF<FilaCenso> => {
    const { titulo: t, tamano } = titulos[clave];
    const col = definidas[clave];
    if (t === ICONO_CALENDARIO)
      return {
        ...col,
        encabezado: (
          <IconoCalendario color={textoEncabezado} lado={tamano * CALENDARIO_EN_LETRAS} />
        ),
      };
    if (tamano < m.encabezadoTabla)
      return {
        ...col,
        titulo: t,
        encabezado: (
          <Text style={{ fontSize: tamano, fontWeight: PESO.semi, color: textoEncabezado }}>
            {t}
          </Text>
        ),
      };
    return { ...col, titulo: t };
  });

  let num = 0;
  const numerar = (lista: PacienteCenso[]): FilaCenso[] => lista.map((p) => ({ ...p, n: ++num }));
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
  const tituloGrupo: EstiloPDF | undefined = n ? { color: n.grupo.texto } : undefined;
  const porGrupos: GrupoPDF<FilaCenso>[] = [
    {
      titulo: `Graves · ${graves.length}`,
      filas: graves,
      estiloTitulo: { color: n ? n.graves.texto : c.alarma },
      fondo: n ? (n.graves.fondo ?? "#FFFFFF") : undefined,
    },
    { titulo: `En piso · ${enPiso.length}`, filas: enPiso, estiloTitulo: tituloGrupo },
    {
      titulo: `A cargo, en cama de otro servicio · ${enOtro.length}`,
      filas: enOtro,
      estiloTitulo: tituloGrupo,
    },
    { titulo: `Esperando cama · ${sinCama.length}`, filas: sinCama, estiloTitulo: tituloGrupo },
    {
      titulo: `Fuera de la unidad, sin cama · ${fueraSinCama.length}`,
      filas: fueraSinCama,
      estiloTitulo: tituloGrupo,
    },
  ].filter((g) => g.filas.length > 0);
  // «Como en pantalla» (3 dic, punto 3): una lista en el orden recibido, sin reagrupar ni
  // reordenar, numerada de corrido; los graves conservan su marca en la fila y su contador.
  if (opciones.comoEnPantalla) num = 0;
  const grupos: GrupoPDF<FilaCenso>[] = opciones.comoEnPantalla
    ? [
        {
          titulo: `${opciones.comoEnPantalla} · ${datos.pacientes.length}`,
          filas: numerar(datos.pacientes),
          estiloTitulo: tituloGrupo,
        },
      ].filter((g) => g.filas.length > 0)
    : porGrupos;

  const encabezadoPersonal: EncabezadoPDF | undefined = n
    ? {
        fondo: n.encabezado.fondo,
        texto: n.encabezado.texto,
        // Los grosores de la regla de siempre (0.8 y 1 pt): el alto no cambia entre estilos.
        reglaSuperior: { grosor: 0.8, color: n.encabezado.reglaSuperior },
        reglaInferior: { grosor: 1, color: n.encabezado.reglaInferior },
        divisor: n.encabezado.divisor,
        borde: n.encabezado.borde,
      }
    : undefined;
  const comun = {
    relleno: m.relleno,
    tamanoEncabezado: m.encabezadoTabla,
    encabezado: c.sinRellenos ? ("regla" as const) : ("oscuro" as const),
    color: c.banda,
    rejilla: { color: c.rejilla, grosor: 0.35 },
    centrarVertical: true,
    fondoGrupo: n ? (n.grupo.fondo ?? "#FFFFFF") : c.grupo,
    encabezadoPersonal,
    colorVertical: n?.rejillaVertical,
  };
  const filaListoAlta = (p: PacienteCenso): EstiloPDF | undefined =>
    listoParaAlta(p) && !c.sinRellenos ? { backgroundColor: c.listoAlta } : undefined;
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
      zona={datos.zona}
      tamano={hoja}
      orientacion="horizontal"
      margen={m.margen}
      margenes={margenes ?? undefined}
      tamanoLetra={m.letra}
      variante="sinEncabezado"
      monocromo={n ? n.grises : tinta !== "color"}
      colorPie={n?.pie}
      pieCentro={n ? <LeyendaEstilo n={n} /> : <LeyendaColores k={k} />}
      rotuloPagina="Hoja"
      marca={marcaDePie()}
    >
      {n ? <BloqueCabecera datos={datos} k={k} n={n} /> : <BloqueMembrete datos={datos} k={k} />}

      <TablaPDF
        columnas={columnas}
        filas={[]}
        grupos={grupos.length > 0 ? grupos : [{ titulo: "Sin pacientes a cargo", filas: [] }]}
        clave={(p) => p.id}
        estiloFila={filaListoAlta}
        adornoFila={
          n ? (p, _i, enGrupo) => <AdornoFila p={p} n={n} k={k} enGrupo={enGrupo} /> : undefined
        }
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
              estiloTitulo: tituloGrupo,
            },
          ]}
          clave={(x) => x.id}
          {...comun}
        />
      </View>

      {opciones.anexoRecomendaciones !== false && datos.recomendaciones?.length ? (
        <View style={{ marginTop: 5 }} wrap={datos.recomendaciones.length > 8}>
          <TablaPDF
            columnas={columnasRecomendaciones(k)}
            filas={[]}
            grupos={[
              {
                titulo: `Recomendaciones de listos y programados · ${datos.recomendaciones.length}`,
                filas: datos.recomendaciones,
                estiloTitulo: tituloGrupo,
              },
            ]}
            clave={(x) => x.id}
            {...comun}
          />
        </View>
      ) : null}
    </DocumentoPDF>
  );
}

/** Tramos de la barra punteada: alcanzan para la fila más alta posible (se recortan). */
const TRAMOS_BARRA = 60;

/**
 * Lo que se pinta encima de la fila sin ocupar espacio: la barra de estado de 2.6 pt (B) y el
 * filete cada cinco filas de un grupo (A y C), sobre el de 0.35 pt (no suma alto).
 */
function AdornoFila({
  p,
  n,
  k,
  enGrupo,
}: {
  p: PacienteCenso;
  n: PaletaCenso;
  k: Kit;
  enGrupo: number;
}) {
  const s = k.m.escala;
  const ancho = 2.6 * s;
  const caja = { position: "absolute" as const, left: 0, top: 0, bottom: 0, width: ancho };
  let barra = null;
  if (n.barra) {
    if (p.grave) barra = <View style={[caja, { backgroundColor: n.rojoBarra }]} />;
    else if (listoParaAlta(p)) barra = <View style={[caja, { backgroundColor: n.verdeBarra }]} />;
    else if (programadoConFecha(p))
      // Punteada: tramos de 2.2 pt con huecos de 1.1 pt, recortados al alto de la fila.
      barra = (
        <View style={[caja, { overflow: "hidden" }]}>
          {Array.from({ length: TRAMOS_BARRA }, (_, i) => (
            <View
              key={i}
              style={{ height: 2.2 * s, marginBottom: 1.1 * s, backgroundColor: n.azulBarra }}
            />
          ))}
        </View>
      );
    else if (fueraDeSuLugar(p))
      barra = <View style={[caja, { borderWidth: 0.7, borderColor: n.ambarBarra }]} />;
  }
  const quinta =
    n.quinta && enGrupo % 5 === 4 ? (
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: -0.35,
          height: n.quinta.grosor,
          backgroundColor: n.quinta.color,
        }}
      />
    ) : null;
  if (!barra && !quinta) return null;
  return (
    <>
      {barra}
      {quinta}
    </>
  );
}
