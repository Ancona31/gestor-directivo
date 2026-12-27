/**
 * «Pide tu decisión» (tablero del jefe, acomodo «Híbrido»): UNA lista que cruza bloques (Piso,
 * Quirófano, Administrativo) con lo que solo el jefe resuelve. Lo vencido (pasó de su límite)
 * primero, luego lo de hoy, luego lo demás; dentro de cada grupo, lo más antiguo primero. Se ven
 * `DECISIONES_VISIBLES` y «Ver N más».
 *
 * Aquí viven la regla de orden y los renglones que salen de datos que ya existen. Puro.
 */
import { RUTA_CIERRE, RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { fechaLarga, mayuscula, sumarDias } from "../quirofano/dia";
import { DIAS_SUSPENDIDAS_VISIBLES } from "./evento";
import { rutaDiaQuirofano, type SuspensionFuente } from "./fuentes";

/** Renglones visibles antes de «Ver N más» (decisión por defecto de la maqueta). */
export const DECISIONES_VISIBLES = 6;

/** vencido: pasó de su límite (rojo) · hoy: toca hoy (naranja) · normal: sin prisa. */
export type TonoDecision = "vencido" | "hoy" | "normal";
export type BloqueDecision = "piso" | "quirofano" | "administrativo";

export interface ItemDecision {
  /** Único: tipo y id del dato («cadera:<estancia>»). */
  clave: string;
  /** Qué renglón es (la pantalla puede ponerle su panel propio: la entrega, los accesos). */
  tipo: string;
  bloque: BloqueDecision;
  tono: TonoDecision;
  /** Desde cuándo (ISO o AAAA-MM-DD): ordena dentro del grupo, lo más viejo primero. */
  desde: string | null;
  /** «tarde desde las 09:00», «ayer 13:40», «52 h». */
  cuando: string;
  titulo: string;
  detalle: string;
  /** Un toque: lleva a la pantalla que lo resuelve, o abre el panel del renglón. */
  accion: { texto: string; href: string } | { texto: string; panel: true } | null;
}

const PESO: Record<TonoDecision, number> = { vencido: 0, hoy: 1, normal: 2 };

/** La regla de orden: vencido → hoy → normal; dentro, lo más antiguo primero; sin fecha, al final. */
export function compararDecisiones(a: ItemDecision, b: ItemDecision): number {
  const t = PESO[a.tono] - PESO[b.tono];
  if (t) return t;
  if (a.desde !== b.desde) {
    if (!a.desde) return 1;
    if (!b.desde) return -1;
    return a.desde < b.desde ? -1 : 1;
  }
  return a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0;
}

export function ordenarDecisiones(items: readonly ItemDecision[]): ItemDecision[] {
  const vistos = new Set<string>();
  return items
    .filter((i) => (vistos.has(i.clave) ? false : (vistos.add(i.clave), true)))
    .sort(compararDecisiones);
}

/** Las visibles y cuántas quedan para «Ver N más». */
export function partirDecisiones(
  items: readonly ItemDecision[],
  todas: boolean,
  visibles = DECISIONES_VISIBLES,
): { visibles: ItemDecision[]; resto: number } {
  if (todas || items.length <= visibles) return { visibles: [...items], resto: 0 };
  return { visibles: items.slice(0, visibles), resto: items.length - visibles };
}

/** Cuántas están vencidas (la cifra de arriba dice «N vencidas»). */
export const vencidas = (items: readonly ItemDecision[]) =>
  items.filter((i) => i.tono === "vencido").length;

// ── Renglones que salen de datos que ya existen ──────────────────────────────────────────────────

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «hoy 08:12», «ayer 13:40» o «martes 15». `pared` = «AAAA-MM-DDTHH:MM…» en la zona de la unidad. */
export function cuandoCortoPared(pared: string, hoy: string): string {
  const fecha = pared.slice(0, 10);
  const hora = pared.slice(11, 16);
  if (fecha === hoy) return `hoy ${hora}`;
  if (fecha === sumarDias(hoy, -1)) return `ayer ${hora}`;
  return fechaLarga(fecha).replace(/ de \S+$/, "");
}

/**
 * Suspendidas y canceladas registradas hoy y en los `DIAS_SUSPENDIDAS_VISIBLES − 1` días
 * anteriores. La suspendida de hoy es naranja (hay que reprogramarla); lo demás, sin prisa.
 * `registro` = hora de pared del registro en la zona de la unidad.
 */
export function decisionesDeSuspensiones(
  lista: readonly (SuspensionFuente & { registro: string; resuelta?: boolean })[],
  hoy: string,
  dias = DIAS_SUSPENDIDAS_VISIBLES,
): ItemDecision[] {
  const desde = sumarDias(hoy, -(dias - 1));
  return lista
    .filter((s) => s.registro.slice(0, 10) >= desde && !s.resuelta)
    .map((s) => {
      const suspendida = s.tipo === "suspendida";
      return {
        clave: `${s.tipo}:${s.id}`,
        tipo: s.tipo,
        bloque: "quirofano" as const,
        tono:
          suspendida && s.registro.slice(0, 10) === hoy ? ("hoy" as const) : ("normal" as const),
        desde: s.registrada_en,
        cuando: cuandoCortoPared(s.registro, hoy),
        titulo: `${suspendida ? "Se suspendió" : "Se canceló"}: ${s.procedimiento || "cirugía"}`,
        detalle: [
          s.cama ? `Cama ${s.cama}` : null,
          s.paciente,
          `Motivo: ${[s.causa, s.detalle].filter(Boolean).join(" · ")}`,
        ]
          .filter(Boolean)
          .join(" · "),
        accion: suspendida
          ? { texto: "Reprogramar", href: `${RUTA_QUIROFANO}?programar=${s.cirugia_id}` }
          : { texto: "Ver", href: rutaDiaQuirofano(s.fecha) },
      };
    });
}

export interface SinCierreFuente {
  cirugia_id: string;
  procedimiento: string;
  paciente: string;
  sala: string | null;
  /** Hora de pared del inicio y del tope (6 h) en la zona de la unidad. */
  inicio: string;
  tope: string;
}

/** «Sin cierre registrado»: pasó del tope sin cerrarse → vencido. */
export function decisionesSinCierre(
  lista: readonly SinCierreFuente[],
  hoy: string,
  ahora: string,
): ItemDecision[] {
  return lista.map((c) => ({
    clave: `sin-cierre:${c.cirugia_id}`,
    tipo: "sin-cierre",
    bloque: "quirofano" as const,
    tono: c.tope <= ahora ? ("vencido" as const) : ("hoy" as const),
    desde: c.inicio,
    cuando: cuandoCortoPared(c.inicio, hoy),
    titulo: "Sin cierre registrado",
    detalle: [c.sala, c.procedimiento, c.paciente].filter(Boolean).join(" · "),
    accion: { texto: "Cerrar", href: `${RUTA_CIERRE}/${c.cirugia_id}` },
  }));
}

export interface RelojFuente {
  estancia_id: string;
  paciente: string;
  cama: string | null;
  reloj: { nombre: string; horas: number; horas_amarillo: number; horas_rojo: number } | null;
}

/**
 * El reloj de la cola de Piso (cadera esperando cirugía y los demás relojes): en rojo, vencido; en
 * amarillo, hoy. Los que van a tiempo no se listan.
 */
export function decisionesDeRelojes(cola: readonly RelojFuente[], ahora: string): ItemDecision[] {
  const t = Date.parse(ahora);
  return cola
    .filter((p) => p.reloj && p.reloj.horas >= p.reloj.horas_amarillo)
    .map((p) => {
      const r = p.reloj!;
      return {
        clave: `reloj:${p.estancia_id}`,
        tipo: "reloj",
        bloque: "piso" as const,
        tono: r.horas >= r.horas_rojo ? ("vencido" as const) : ("hoy" as const),
        desde: Number.isFinite(t) ? new Date(t - r.horas * 3_600_000).toISOString() : null,
        cuando: `${Math.round(r.horas)} h`,
        titulo: `${mayuscula(r.nombre)} esperando cirugía`,
        detalle: [p.cama ? `Cama ${p.cama}` : null, p.paciente, "lista para programar, sin fecha"]
          .filter(Boolean)
          .join(" · "),
        accion: { texto: "Programar", href: `${RUTA_QUIROFANO}?programar=${p.estancia_id}` },
      };
    });
}

/** Solicitudes de consulta externa que ya pasaron su plazo de días hábiles sin fecha: vencido. */
export function decisionPlazosVencidos(
  cola: readonly { espera_dias_habiles: number; enviada_el: string; paciente: string }[],
  umbral: number,
): ItemDecision[] {
  const vencidas = cola.filter((s) => s.espera_dias_habiles >= umbral);
  if (!vencidas.length) return [];
  const mas = [...vencidas].sort((a, b) => (a.enviada_el < b.enviada_el ? -1 : 1))[0];
  return [
    {
      clave: "plazos-vencidos",
      tipo: "plazos",
      bloque: "quirofano",
      tono: "vencido",
      desde: mas.enviada_el,
      cuando: `desde el ${mas.enviada_el.slice(8, 10).replace(/^0/, "")}`,
      titulo:
        vencidas.length === 1
          ? `1 solicitud de consulta externa pasó de ${umbral} días hábiles`
          : `${vencidas.length} solicitudes de consulta externa pasaron de ${umbral} días hábiles`,
      detalle: `Sin fecha · la más antigua: ${mas.paciente}`,
      accion: { texto: "Programar", href: RUTA_QUIROFANO },
    },
  ];
}

/** Altas detenidas del piso (con su causa), sin prisa: el jefe decide si empuja. */
export function decisionesAltasDetenidas(
  lista: readonly {
    estancia_id: string;
    nombre: string;
    cama: string | null;
    causa: string | null;
    dias_cama_perdidos?: number | null;
  }[],
): ItemDecision[] {
  return lista.map((x) => ({
    clave: `detenida:${x.estancia_id}`,
    tipo: "detenida",
    bloque: "piso" as const,
    tono: "normal" as const,
    desde: null,
    cuando: x.dias_cama_perdidos
      ? plural(x.dias_cama_perdidos, "día perdido", "días perdidos")
      : "",
    titulo: "Alta detenida",
    detalle: [x.cama ? `Cama ${x.cama}` : null, x.nombre, x.causa].filter(Boolean).join(" · "),
    accion: { texto: "Ver", href: `/censo/${x.estancia_id}` },
  }));
}

/** La guardia pasada no se ha entregado: vencido si la deben los residentes; si no, hoy. */
export function decisionEntrega(e: {
  guardia: string | null;
  roja: boolean;
  tarde: boolean;
  pedida: boolean;
}): ItemDecision {
  const nombre = e.guardia ? `La Guardia ${e.guardia}` : "La guardia";
  return {
    clave: "entrega",
    tipo: "entrega",
    bloque: "administrativo",
    tono: e.roja ? "vencido" : "hoy",
    desde: "0000",
    cuando: e.tarde ? "pasó la hora de corte" : "antes de la hora de corte",
    titulo: e.roja ? `${nombre} no ha entregado` : `${nombre} está sin entregar`,
    detalle: e.roja
      ? e.pedida
        ? "Ya la pediste · se cierra sola al entregarse"
        : "La debe la guardia que salió"
      : "Sin residentes en la guardia: la cierras tú",
    accion: { texto: e.roja ? "Pedir entrega" : "Cerrar", panel: true },
  };
}

/**
 * Decisiones de cirugía del piso (entrega 5: «No es candidato a cirugía» y los «no se pudo» que se
 * le pasaron al jefe). Cada una abre su pregunta.
 */
export function decisionesDeValoraciones(
  lista: readonly {
    pendienteId: string;
    cama: string | null;
    nombre: string;
    texto: string;
    desde: string | null;
    href: string;
  }[],
  hoy: string,
  zona: (iso: string) => string,
): ItemDecision[] {
  return lista.map((d) => ({
    clave: `valoracion:${d.pendienteId}`,
    tipo: "valoracion",
    bloque: "piso" as const,
    tono: "normal" as const,
    desde: d.desde,
    cuando: d.desde ? cuandoCortoPared(zona(d.desde), hoy) : "",
    titulo: `«${d.texto.replace(/^VP[OA]: /, "")}»`,
    detalle: [d.cama ? `Cama ${d.cama}` : null, d.nombre, d.texto.slice(0, 3)]
      .filter(Boolean)
      .join(" · "),
    accion: { texto: "Decidir", href: d.href },
  }));
}

/** Suspendidas de consulta externa a las que ya no les falta ningún estudio (1416). */
export function decisionesCompletas(
  avisos: { id: string; titulo: string; cuerpo: string | null; creado: string; href: string }[],
  hoy: string,
  zona: (iso: string) => string,
): ItemDecision[] {
  return avisos.map((a) => ({
    clave: `completa-${a.id}`,
    tipo: "externa-completa",
    bloque: "quirofano",
    tono: "normal",
    desde: a.creado,
    cuando: cuandoCortoPared(zona(a.creado), hoy),
    titulo: a.titulo,
    detalle: a.cuerpo ?? "",
    accion: { texto: "Reprogramar", href: a.href },
  }));
}

/**
 * Lo de acceso que solo el jefe resuelve: quién espera autorización (registro con enlace), los
 * avisos de acceso (PIN bloqueado, dispositivo nuevo) y las altas recientes por enterar.
 */
export function decisionesDeAcceso(e: {
  solicitudes: { titulo: string; detalle: string; desde: string | null; href: string } | null;
  avisos: number;
  detalleAvisos: string;
  desdeAvisos: string | null;
  altas: number;
  detalleAltas: string;
  desdeAltas: string | null;
  hoy: string;
  zona: (iso: string) => string;
}): ItemDecision[] {
  const out: ItemDecision[] = [];
  const cuando = (iso: string | null) => (iso ? cuandoCortoPared(e.zona(iso), e.hoy) : "");
  if (e.solicitudes)
    out.push({
      clave: "solicitudes",
      tipo: "solicitudes",
      bloque: "administrativo",
      tono: "normal",
      desde: e.solicitudes.desde,
      cuando: cuando(e.solicitudes.desde),
      titulo: e.solicitudes.titulo,
      detalle: e.solicitudes.detalle,
      accion: { texto: "Revisar", href: e.solicitudes.href },
    });
  if (e.avisos)
    out.push({
      clave: "accesos",
      tipo: "accesos",
      bloque: "administrativo",
      tono: "normal",
      desde: e.desdeAvisos,
      cuando: cuando(e.desdeAvisos),
      titulo: e.avisos === 1 ? "1 aviso de acceso" : `${e.avisos} avisos de acceso`,
      detalle: e.detalleAvisos,
      accion: { texto: "Revisar", panel: true },
    });
  if (e.altas)
    out.push({
      clave: "altas",
      tipo: "altas",
      bloque: "piso",
      tono: "normal",
      desde: e.desdeAltas,
      cuando: cuando(e.desdeAltas),
      titulo: e.altas === 1 ? "1 alta reciente" : `${e.altas} altas recientes`,
      detalle: e.detalleAltas,
      accion: { texto: "Enterado", panel: true },
    });
  return out;
}

/** El panel propio de cada aviso de cirugía (la pantalla lo busca por el tipo del renglón). */
export const tipoCirugiaPorEgreso = (avisoId: string) => `cirugia:${avisoId}`;

/** Las cirugías que quitó un egreso (1424): un renglón por egreso, con lo que dice su aviso completo. */
export function decisionesDeCirugiasPorEgreso(
  avisos: readonly { id: string; titulo: string; cuerpo: string | null; creado: string }[],
  hoy: string,
  zona: (iso: string) => string,
): ItemDecision[] {
  return avisos.map((a) => ({
    clave: `cirugia-egreso:${a.id}`,
    tipo: tipoCirugiaPorEgreso(a.id),
    bloque: "quirofano",
    tono: "normal",
    desde: a.creado,
    cuando: cuandoCortoPared(zona(a.creado), hoy),
    titulo: a.titulo,
    detalle: a.cuerpo ?? "",
    accion: { texto: "Enterado", panel: true },
  }));
}
