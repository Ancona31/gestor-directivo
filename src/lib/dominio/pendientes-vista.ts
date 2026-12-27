/**
 * La vista de «Pendientes» para andar en piso (maqueta aprobada por Ángel, dic 2026): la misma
 * lectura de `app.pendientes_del_servicio()` (0976), presentada por cama o por tipo de pendiente,
 * con la barra de avance de la guardia, lo hecho y lo que «ya no aplica» plegado al pie de cada
 * grupo, y los egresados fuera de la lista principal. Puro: no lee la hora ni el navegador.
 *
 * Avance: hechos entre todo lo de la guardia (lo abierto y lo hecho), sin contar «ya no aplica» ni
 * lo anulado. Con un filtro activo, el de ese filtro. Los egresados no cuentan: no están en la lista.
 */
import type { TipoPendiente } from "@/lib/dominio/censo";
import {
  compararPacientes,
  compararPedidos,
  FILTROS_DE_LISTA,
  lugarDelPaciente,
  pasaFiltro,
  situacionDe,
  textoPedido,
  type FiltroDeHoy,
  type LecturaPendientesDeHoy,
  type PacienteDeHoy,
  type PedidoDeHoy,
} from "./pendientes-de-hoy";

export type VistaPendientes = "cama" | "tipo";

// ── Agrupación por tipo ────────────────────────────────────────────────────────
export type GrupoDeTipo =
  "preparacion" | "laboratorios" | "imagen" | "valoraciones" | "curacion" | "otros";

/** Los grupos de «Por tipo», en el orden en que se muestran. */
export const GRUPOS_DE_TIPO: readonly { clave: GrupoDeTipo; titulo: string }[] = [
  { clave: "preparacion", titulo: "Preparación de cirugía" },
  { clave: "laboratorios", titulo: "Laboratorios" },
  { clave: "imagen", titulo: "Imagen y gabinete" },
  { clave: "valoraciones", titulo: "Valoraciones" },
  { clave: "curacion", titulo: "Curación" },
  { clave: "otros", titulo: "Otros" },
];

const POR_TIPO: Partial<Record<TipoPendiente, GrupoDeTipo>> = {
  programar_cirugia: "preparacion",
  preguntar_cirugia: "preparacion",
  hoja_quirurgica: "preparacion",
  consentimiento: "preparacion",
  material_osteosintesis: "preparacion",
  donadores: "preparacion",
  transfundir: "preparacion",
  labs_prequirurgicos: "laboratorios",
  labs_tomados: "laboratorios",
  tomar_tsh: "laboratorios",
  hb_posquirurgica: "laboratorios",
  actualizar_labs: "laboratorios",
  lab_especial: "laboratorios",
  rx_lesion: "imagen",
  rx_torax: "imagen",
  rx_control: "imagen",
  ecg: "imagen",
  estudio_gabinete: "imagen",
  vpo: "valoraciones",
  vpa: "valoraciones",
  interconsulta: "valoraciones",
  en_condiciones: "valoraciones",
  curacion: "curacion",
};

/**
 * A qué grupo de «Por tipo» va un pendiente. Los «otro» que nacen de la preparación de una cirugía
 * (0974: ayuno, preparar para quirófano, cruzar paquetes…) o del cierre de Quirófano van con la
 * preparación; un laboratorio grave (0975), con los laboratorios. Lo demás, por su tipo; lo que no
 * tiene grupo, a «Otros».
 */
export function grupoDeTipo(p: Pick<PedidoDeHoy, "tipo" | "datos">): GrupoDeTipo {
  const datos = p.datos ?? null;
  if (p.tipo === "otro" && datos) {
    if (datos.preparacion || datos.cirugia_id) return "preparacion";
    if (datos.lab_grave) return "laboratorios";
  }
  return POR_TIPO[p.tipo] ?? "otros";
}

// ── Avance ─────────────────────────────────────────────────────────────────────
export interface Avance {
  hechos: number;
  /** Lo abierto más lo hecho (sin «ya no aplica» ni anulados). */
  total: number;
  /** 0–100, redondeado. Sin nada que hacer, 100. */
  porcentaje: number;
}

export function avanceDe(pedidos: readonly Pick<PedidoDeHoy, "estado" | "decision">[]): Avance {
  let hechos = 0;
  let total = 0;
  for (const p of pedidos) {
    const s = situacionDe(p);
    if (s === "no_aplica" || s === "anulado") continue;
    total += 1;
    if (s === "hecho") hechos += 1;
  }
  return { hechos, total, porcentaje: total ? Math.round((hechos / total) * 100) : 100 };
}

// ── Grupos ─────────────────────────────────────────────────────────────────────
export interface GrupoDeVista {
  /** «c:<estancia>» o «t:<grupo>»: estable entre lecturas (plegado, selección). */
  clave: string;
  /** Por cama: su paciente. */
  paciente: PacienteDeHoy | null;
  /** Por tipo: su grupo. */
  tipo: GrupoDeTipo | null;
  titulo: string;
  /** Lo que falta, arriba (prioritario primero, en el orden en que nació). */
  abiertos: PedidoDeHoy[];
  /** Hechos y «ya no aplica»: plegados en un renglón al pie. */
  cerrados: PedidoDeHoy[];
  hechos: number;
  noAplica: number;
  avance: Avance;
  /** Algún abierto es prioritario. */
  prioritario: boolean;
  /** Todo lo que se podía hacer está hecho. */
  completo: boolean;
  /** Por tipo: las camas que lo tienen, en orden. */
  camas: string[];
}

export interface VistaArmada {
  grupos: GrupoDeVista[];
  /** Los egresados (por cama), fuera de la lista principal. */
  egresados: GrupoDeVista[];
  /** El avance de lo que deja ver el filtro (sin egresados ni búsqueda). */
  avance: Avance;
  /** Abiertos de cada filtro (sin egresados), para las pastillas. */
  porFiltro: Record<FiltroDeHoy, number>;
  /** Camas (pacientes internados) con algo en la lista. */
  camas: number;
}

const sinAcentos = (s: string) => s.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** ¿Coincide con lo que se busca? Cama (o lugar), nombre del paciente o el texto del pendiente. */
export function coincideBusqueda(
  p: Parameters<typeof textoPedido>[0],
  paciente: PacienteDeHoy | undefined,
  busqueda: string,
): boolean {
  const q = sinAcentos(busqueda.trim());
  if (!q) return true;
  const donde = paciente ? `${lugarDelPaciente(paciente)} ${paciente.nombre} ` : "";
  return sinAcentos(`${donde}${textoPedido(p)}`).includes(q);
}

function grupo(
  clave: string,
  titulo: string,
  pedidos: PedidoDeHoy[],
  extra: { paciente: PacienteDeHoy | null; tipo: GrupoDeTipo | null; camas: string[] },
  ordenar: (a: PedidoDeHoy, b: PedidoDeHoy) => number,
  enSuLugar: ReadonlySet<string>,
): GrupoDeVista {
  const arriba = (p: PedidoDeHoy) => p.estado === "abierto" || enSuLugar.has(p.id);
  // Lo recién hecho que sigue en su lugar se ordena como si siguiera abierto: nada se mueve.
  const donde = (p: PedidoDeHoy): PedidoDeHoy => ({ ...p, estado: "abierto", decision: null });
  const abiertos = pedidos.filter(arriba).sort((a, b) => ordenar(donde(a), donde(b)));
  const cerrados = pedidos.filter((p) => !arriba(p)).sort(ordenar);
  const hechos = cerrados.filter((p) => situacionDe(p) === "hecho").length;
  const avance = avanceDe(pedidos);
  return {
    clave,
    titulo,
    ...extra,
    abiertos,
    cerrados,
    hechos,
    noAplica: cerrados.length - hechos,
    avance,
    prioritario: abiertos.some((p) => p.prioritario && p.estado === "abierto"),
    completo: abiertos.length === 0 && avance.total > 0,
  };
}

const PACIENTE_DESCONOCIDO = (estanciaId: string): PacienteDeHoy => ({
  estanciaId,
  nombre: "Paciente",
  cama: null,
  espera: null,
  tratanteId: null,
  grave: false,
  egresado: false,
});

/**
 * La vista armada: por cama (en orden de cama; dentro, lo pendiente arriba) o por tipo (en el orden
 * de `GRUPOS_DE_TIPO`; dentro, por cama). El filtro de un toque decide qué entra y qué avance se
 * muestra; la búsqueda (iPad y escritorio) solo quita renglones de la vista, no cambia el avance.
 */
export function armarVistaPendientes(
  lectura: Pick<LecturaPendientesDeHoy, "pacientes" | "pedidos" | "yo">,
  o: {
    vista?: VistaPendientes;
    filtro?: FiltroDeHoy;
    busqueda?: string;
    yo?: string | null;
    /** Recién hechos que se quedan un momento donde estaban (`useSeAsienta`). Ya cuentan como hechos. */
    enSuLugar?: ReadonlySet<string>;
  } = {},
): VistaArmada {
  const enSuLugar = o.enSuLugar ?? new Set<string>();
  const vista = o.vista ?? "cama";
  const filtro = o.filtro ?? "todos";
  const yo = o.yo ?? lectura.yo;
  const busqueda = o.busqueda ?? "";
  const pacientes = new Map(lectura.pacientes.map((p) => [p.estanciaId, p]));
  const pacienteDe = (id: string) => pacientes.get(id) ?? PACIENTE_DESCONOCIDO(id);
  const tratanteDe = (id: string) => pacientes.get(id)?.tratanteId ?? null;
  const egresado = (p: PedidoDeHoy) => pacienteDe(p.estanciaId).egresado;

  const internados = lectura.pedidos.filter((p) => !egresado(p));
  const porFiltro = Object.fromEntries(
    FILTROS_DE_LISTA.map((f) => [
      f.valor,
      internados.filter((p) => p.estado === "abierto" && pasaFiltro(p, f.valor, yo, tratanteDe))
        .length,
    ]),
  ) as Record<FiltroDeHoy, number>;
  const delFiltro = internados.filter((p) => pasaFiltro(p, filtro, yo, tratanteDe));
  const vistos = delFiltro.filter((p) =>
    coincideBusqueda(p, pacientes.get(p.estanciaId), busqueda),
  );

  const porPaciente = (pedidos: PedidoDeHoy[]) => {
    const m = new Map<string, PedidoDeHoy[]>();
    for (const p of pedidos) m.set(p.estanciaId, [...(m.get(p.estanciaId) ?? []), p]);
    return [...m.entries()]
      .map(([id, ps]) => {
        const paciente = pacienteDe(id);
        return grupo(
          `c:${id}`,
          paciente.nombre,
          ps,
          { paciente, tipo: null, camas: [lugarDelPaciente(paciente)] },
          compararPedidos,
          enSuLugar,
        );
      })
      .sort((a, b) => compararPacientes(a.paciente!, b.paciente!));
  };

  const porCamaYPedido = (a: PedidoDeHoy, b: PedidoDeHoy) =>
    compararPacientes(pacienteDe(a.estanciaId), pacienteDe(b.estanciaId)) || compararPedidos(a, b);

  const grupos =
    vista === "cama"
      ? porPaciente(vistos)
      : GRUPOS_DE_TIPO.flatMap(({ clave, titulo }) => {
          const ps = vistos.filter((p) => grupoDeTipo(p) === clave);
          if (!ps.length) return [];
          const camas = [
            ...new Set(
              [...ps].sort(porCamaYPedido).map((p) => lugarDelPaciente(pacienteDe(p.estanciaId))),
            ),
          ];
          return [
            grupo(
              `t:${clave}`,
              titulo,
              ps,
              { paciente: null, tipo: clave, camas },
              porCamaYPedido,
              enSuLugar,
            ),
          ];
        });

  return {
    grupos,
    egresados: porPaciente(lectura.pedidos.filter(egresado)),
    avance: avanceDe(delFiltro),
    porFiltro,
    camas: new Set(internados.map((p) => p.estanciaId)).size,
  };
}

/** «Avance de la guardia», «Mis pendientes» o «Prioritarios»: el rótulo de la barra. */
export function rotuloAvance(filtro: FiltroDeHoy): string {
  return filtro === "mios"
    ? "Mis pendientes"
    : filtro === "prioritarios"
      ? "Prioritarios"
      : "Avance de la guardia";
}

/** «2 hechos · 1 ya no aplica»: el renglón plegado al pie de un grupo (null si no hay nada). */
export function textoPlegados(g: Pick<GrupoDeVista, "hechos" | "noAplica">): string | null {
  const partes: string[] = [];
  if (g.hechos) partes.push(`${g.hechos} ${g.hechos === 1 ? "hecho" : "hechos"}`);
  if (g.noAplica) partes.push(`${g.noAplica} ya no aplica`);
  return partes.length ? partes.join(" · ") : null;
}

/**
 * Lo que dice el lector de pantalla de una cama (o un tipo) en la lista de la izquierda del iPad,
 * sobre todo en el riel angosto, donde solo se ve el número: «Cama 304, Maria Enendina Vazquez,
 * 2 de 5 hechos, prioritario».
 */
export function etiquetaDeGrupo(
  g: Pick<GrupoDeVista, "paciente" | "titulo" | "avance" | "completo" | "prioritario">,
): string {
  const partes: string[] = [];
  if (g.paciente) {
    partes.push(
      g.paciente.cama && !g.paciente.egresado
        ? `Cama ${g.paciente.cama}`
        : lugarDelPaciente(g.paciente),
    );
  }
  partes.push(g.titulo);
  partes.push(g.completo ? "completo" : `${g.avance.hechos} de ${g.avance.total} hechos`);
  if (g.prioritario) partes.push("prioritario");
  return partes.join(", ");
}
