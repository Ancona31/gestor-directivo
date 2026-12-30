import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import { congelar, type Visto } from "@/lib/dominio/guardado";
import { CATEGORIA_PROPIA, consultaSuficiente, normalizarConsulta } from "@/lib/material/claves";
import { repartosDe } from "@/lib/material/contratos";
import {
  diferenciaConLoMandado,
  estadoDe,
  OPCIONES_MAX,
  pedidoDe,
  pedidosQueCambianDe,
  pedidoVisto,
  textoDeOtroPedido,
  valeDe,
  type CargaPedido,
  type EstadoEnLista,
  type EstadoOpcion,
  type EstadoPedido,
  type MarcasVistas,
  type PedidoMaterial,
  type PedidoQueCambia,
  type PedidoVisto,
  type PiezaDelBuscador,
  type ValeMaterial,
  type Impresion,
} from "@/lib/material/pedido";
import {
  detalleSistemaDe,
  filaSistemaDe,
  type DetalleSistema,
  type FilaSistema,
} from "@/lib/material/sistemas";
import type { Json } from "@/tipos/bd";
import {
  DATOS,
  escrito,
  esId,
  esVersion,
  fallo,
  falloConChoque,
  lectura,
  mal,
  nulo,
  type ClienteSupabase,
  type Resultado,
  type Salida,
} from "./comun";

/**
 * El pedido de material de osteosíntesis (1284): leerlo, pedir, marcar a mano y el vale; y lo que el
 * panel necesita del catálogo. Lo usan médicos, residentes y la jefatura, cada quien con su sesión: la
 * base saca de ahí el servicio y la unidad, busca cada id dentro de ellos y decide qué puede ver
 * (los proveedores, solo la jefatura).
 */

/** Una de las dos: la cirugía o el paciente internado. */
export type DestinoMaterial = { cirugiaId: string } | { estanciaId: string };

const NO_LEYO = "No se pudo leer el material. Vuelve a intentarlo.";
const NO_SE_PUDO = "No se pudo guardar. Vuelve a intentarlo.";
const VALE_CON_OTRA_PERSONA = "La hoja salió con el médico de antes. Imprímela otra vez.";

function mensaje(error: ErrorDeBase, otro: string): string {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return error.hint === "sin_nombre"
        ? "Elige tu nombre antes de elegir el material."
        : "Tu sesión no puede hacer esto. Vuelve a entrar.";
    case "conflicto_version":
      return "Alguien cambió este pedido. Vuelve a abrirlo.";
    case "no_encontrado":
      return "Ya no está aquí. Vuelve a cargar.";
    case "dato_invalido":
    case "regla":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : otro;
    default:
      return otro;
  }
}

function argsDe(d: DestinoMaterial | null | undefined) {
  if (!d || typeof d !== "object") return null;
  const cirugia = "cirugiaId" in d ? d.cirugiaId : null;
  const estancia = "estanciaId" in d ? d.estanciaId : null;
  if (cirugia !== null && estancia !== null) return null;
  if (!esId(cirugia ?? estancia)) return null;
  return { p_cirugia: nulo(cirugia as string | null), p_estancia: nulo(estancia as string | null) };
}

/** El material de una cirugía o de un paciente: su estado y, si ya se pidió, sus opciones. */
export async function leerPedido(
  cliente: ClienteSupabase,
  destino: DestinoMaterial,
): Promise<Salida<PedidoMaterial>> {
  const args = argsDe(destino);
  if (!args) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("pedido_material", args);
  if (error) return fallo(error, mensaje(error, NO_LEYO));
  return lectura({ ok: true, valor: pedidoDe(data) });
}

export interface EstadoDeMaterial {
  cirugiaId: string | null;
  estanciaId: string | null;
  estado: EstadoPedido;
  opcion: number | null;
  /** El de la opción confirmada; si no, el del pedido. */
  nombre: string | null;
  sinConfirmar: boolean;
}

/** Las insignias de una cola o de los bloques de una semana, en una sola consulta (hasta 500). */
export async function leerEstados(
  cliente: ClienteSupabase,
  ids: { cirugias?: readonly string[]; estancias?: readonly string[] },
): Promise<Salida<EstadoDeMaterial[]>> {
  const cirugias = [...(ids.cirugias ?? [])];
  const estancias = [...(ids.estancias ?? [])];
  if (![...cirugias, ...estancias].every(esId)) return mal(DATOS);
  if (!cirugias.length && !estancias.length) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente
    .schema("app")
    .rpc("estados_material", { p_cirugias: cirugias, p_estancias: estancias });
  if (error) return fallo(error, mensaje(error, NO_LEYO));
  return lectura({
    ok: true,
    valor: (data ?? []).map((f) => ({
      cirugiaId: f.cirugia_id || null,
      estanciaId: f.estancia_id || null,
      estado: estadoDe(f.estado),
      opcion: f.opcion ?? null,
      nombre: f.nombre || null,
      sinConfirmar: f.sin_confirmar,
    })),
  });
}

/** El tope de `app.estados_material`. */
const TOPE_ESTADOS = 500;

/** id (cirugía o estancia) → su material, en una sola consulta. Si falla, la pantalla sale sin él. */
export async function leerEstadosPorId(
  cliente: ClienteSupabase,
  ids: { cirugias?: string[]; estancias?: string[] },
): Promise<Map<string, EstadoEnLista>> {
  const cirugias = [...new Set(ids.cirugias)].slice(0, TOPE_ESTADOS);
  const estancias = [...new Set(ids.estancias)].slice(0, TOPE_ESTADOS - cirugias.length);
  const r = await leerEstados(cliente, { cirugias, estancias }).catch(() => null);
  if (!r?.resultado.ok) return new Map();
  return new Map(
    r.resultado.valor.map(({ cirugiaId, estanciaId, estado, opcion, nombre }) => [
      (cirugiaId ?? estanciaId)!,
      { estado, opcion, nombre },
    ]),
  );
}

export interface MaterialPedido {
  solicitudId: string;
  version: number;
  folio: number;
  estado: EstadoPedido;
}

/**
 * Pide el material o cambia el pedido. `version`: la del pedido que se tenía a la vista (null si no
 * había). `clave`: la misma por intento; un doble toque no pide dos veces. `visto`: el pedido como se
 * abrió; con él, solo choca si alguien cambió lo mismo, no si contestó el proveedor (1387).
 */
export async function pedirMaterial(
  cliente: ClienteSupabase,
  destino: DestinoMaterial,
  carga: CargaPedido,
  version: number | null,
  clave: string,
  visto?: Visto<PedidoVisto> | null,
): Promise<Salida<MaterialPedido>> {
  const args = argsDe(destino);
  if (!args || !esId(clave) || (version !== null && !esVersion(version))) return mal(DATOS);
  if (!carga || !Array.isArray(carga.opciones)) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("fn_pedir_material", {
    ...args,
    p_opciones: carga.opciones as unknown as Json,
    p_observaciones: carga.observaciones ?? undefined,
    p_version: version ?? undefined,
    p_clave: clave,
    p_visto: (visto ?? undefined) as Json | undefined,
  });
  if (error)
    return falloConChoque(error, "Alguien cambió este pedido antes.", mensaje(error, NO_SE_PUDO));
  const r = data as { solicitud_id: string; version: number; folio: number; estado: string };
  return escrito({
    ok: true,
    valor: {
      solicitudId: r.solicitud_id,
      version: r.version,
      folio: r.folio,
      estado: estadoDe(r.estado),
    },
  });
}

const impresionDe = (v: unknown): Impresion => {
  const { impreso, impresion } = pedidoDe(v);
  return { impreso, impresion };
};

/**
 * El vale salió a imprimir: queda en su pedido y en el historial de Piso (1291). `clave`: el id de esta impresión, lo pone
 * la pantalla; con ella no se anota dos veces y se puede quitar (`quitarValeImpreso`). `enElPapel`: a nombre de quién
 * salió esa hoja (null, de nadie); si ya no es quien toca, no se anota (1516).
 */
export async function marcarValeImpreso(
  cliente: ClienteSupabase,
  destino: DestinoMaterial,
  clave?: string,
  enElPapel?: string | null,
): Promise<Salida<Impresion>> {
  const args = argsDe(destino);
  if (!args || (clave !== undefined && !esId(clave)) || (enElPapel && !esId(enElPapel)))
    return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("fn_marcar_vale_impreso", {
    ...args,
    p_clave: clave,
    p_visto: enElPapel === undefined ? undefined : { persona: enElPapel },
  });
  // Sin refrescar: lo guardado no cambió y puede haber una ventana abierta.
  if (error && codigoDeSqlstate(error.code) === "conflicto_version")
    return lectura({ ok: false, error: VALE_CON_OTRA_PERSONA, viejo: true });
  if (error) return fallo(error, mensaje(error, NO_SE_PUDO));
  return lectura({ ok: true, valor: impresionDe(data) });
}

/**
 * No se imprimió: quita solo esa impresión y dice cómo queda (la anterior, si la había). null: ya no estaba; hay que
 * volver a leer el pedido. No reabre el pendiente ni toca el material (1414).
 */
export async function quitarValeImpreso(
  cliente: ClienteSupabase,
  clave: string,
): Promise<Salida<Impresion | null>> {
  if (!esId(clave)) return mal(DATOS);
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_quitar_vale_impreso", { p_clave: clave });
  if (error) return fallo(error, mensaje(error, NO_SE_PUDO));
  const quitada = (data as { quitada?: boolean } | null)?.quitada === true;
  return lectura({ ok: true, valor: quitada ? impresionDe(data) : null });
}

/** «¿Requiere material?» como se veía; null: sin contestar. */
export interface RequiereVisto {
  requiere_material: boolean | null;
}

/**
 * «No requiere material», de un paciente de Piso sin pedido; aunque antes se dijera «Sí» (1292). `visto`: lo que la ficha
 * enseñaba; si otra persona contestó después, no se guarda y se dice quién (1341). `clave`: una por intento.
 */
export async function noRequiere(
  cliente: ClienteSupabase,
  estanciaId: string,
  visto: Visto<RequiereVisto>,
  clave: string,
): Promise<Salida<undefined>> {
  const requiere = visto?.requiere_material;
  if (!esId(estanciaId) || !esId(clave) || (requiere !== null && typeof requiere !== "boolean"))
    return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_material_no_requiere", {
    p_estancia: estanciaId,
    p_visto: { requiere_material: requiere },
    p_clave: clave,
  });
  if (error)
    return falloConChoque(
      error,
      "Alguien ya contestó que sí requiere.",
      mensaje(error, NO_SE_PUDO),
    );
  return escrito({ ok: true, valor: undefined });
}

/**
 * Pide el material que se armó en un formulario (urgencia, solicitud externa), una vez creada su
 * cirugía. El formulario ya dejó escrito el nombre de la opción 1 (0890, 0950); esto lo cambia por el
 * pedido completo. Solo contesta que quedó si el pedido que hay es el que se mandó: repetirlo tras perder la respuesta no
 * lo duplica, y si otra persona dejó otro no lo toca y lo dice (pedido 60, con la protección encendida o apagada).
 */
export async function completarPedido(
  cliente: ClienteSupabase,
  cirugiaId: string,
  carga: CargaPedido,
  clave: string,
): Promise<Salida<{ cirugiaId: string }>> {
  const destino = { cirugiaId };
  if (!carga || !Array.isArray(carga.opciones)) return mal(DATOS);
  const leido = await leerPedido(cliente, destino);
  if (!leido.resultado.ok) return { ...leido, resultado: leido.resultado };
  const p = leido.resultado.valor;
  const segunElQueHay = (hay: PedidoMaterial): Salida<{ cirugiaId: string }> => {
    const que = diferenciaConLoMandado(hay, carga);
    return lectura(
      que
        ? { ok: false, error: textoDeOtroPedido(hay, que), viejo: true }
        : { ok: true, valor: destino },
    );
  };
  if (p.opciones.length) return segunElQueHay(p);
  const r = await pedirMaterial(
    cliente,
    destino,
    carga,
    p.version,
    clave,
    congelar(pedidoVisto(p)),
  );
  if (r.resultado.ok) return { ...r, resultado: { ok: true, valor: destino } };
  // Alguien pudo completarlo entre la lectura y el guardado: se dice con el que quedó.
  const ahora = await leerPedido(cliente, destino);
  return ahora.resultado.ok && ahora.resultado.valor.opciones.length
    ? segunElQueHay(ahora.resultado.valor)
    : { ...r, resultado: r.resultado };
}

/** Lo mismo, desde el id de la solicitud de consulta externa. */
export async function pedirMaterialDeSolicitud(
  cliente: ClienteSupabase,
  solicitudId: string,
  carga: CargaPedido,
  clave: string,
): Promise<Salida<{ cirugiaId: string }>> {
  if (!esId(solicitudId)) return mal(DATOS);
  const { data, error } = await cliente
    .from("solicitudes_externa")
    .select("cirugia_id")
    .eq("id", solicitudId)
    .maybeSingle();
  if (error) return fallo(error, mensaje(error, NO_SE_PUDO));
  if (!data) return mal("Esa solicitud ya no está aquí. Vuelve a cargar.");
  return completarPedido(cliente, data.cirugia_id, carga, clave);
}

/** Jefatura: confirma una opción a mano, la da por «sin existencia» o quita su marca («pendiente»). */
export async function marcarOpcion(
  cliente: ClienteSupabase,
  opcionId: string,
  estado: EstadoOpcion,
  version: number | null,
  visto?: Visto<MarcasVistas> | null,
  clave?: string,
): Promise<Salida<undefined>> {
  if (!esId(opcionId) || !["confirmada", "sin_existencia", "pendiente"].includes(estado))
    return mal(DATOS);
  if (clave !== undefined && !esId(clave)) return mal(DATOS);
  const { error } = await cliente.schema("app").rpc("fn_marcar_opcion_material", {
    p_opcion: opcionId,
    p_estado: estado,
    p_version: version ?? undefined,
    p_visto: (visto ?? undefined) as Json | undefined,
    p_clave: clave,
  });
  if (error)
    return falloConChoque(error, "Alguien de la jefatura ya lo marcó.", mensaje(error, NO_SE_PUDO));
  return escrito({ ok: true, valor: undefined });
}

/** Lo que lleva el vale impreso. */
export async function leerVale(
  cliente: ClienteSupabase,
  destino: DestinoMaterial,
): Promise<Salida<ValeMaterial>> {
  const args = argsDe(destino);
  if (!args) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("vale_material", args);
  if (error) return fallo(error, mensaje(error, NO_LEYO));
  const vale = valeDe(data);
  return vale ? lectura({ ok: true, valor: vale }) : mal(NO_LEYO);
}

/**
 * ¿El vale que se está viendo sigue a nombre de quien toca? null: sí. Si no, a nombre de quién sale ahora.
 */
export async function valeConOtraPersona(
  cliente: ClienteSupabase,
  destino: DestinoMaterial,
  enElPapel: string | null,
): Promise<Salida<{ ahora: string } | null>> {
  const { resultado } = await leerVale(cliente, destino);
  if (!resultado.ok) return lectura(resultado);
  const { solicita } = resultado.valor;
  return lectura({
    ok: true,
    valor: (solicita?.persona ?? null) === enElPapel ? null : { ahora: solicita?.nombre ?? "" },
  });
}

// ── El catálogo, como lo usa quien pide ──────────────────────────────────────────────────────────
/** Los sistemas que se pueden pedir (activos). */
export async function sistemasParaPedir(cliente: ClienteSupabase): Promise<Salida<FilaSistema[]>> {
  const { data, error } = await cliente.schema("app").rpc("sistemas_material", {});
  if (error) return fallo(error, mensaje(error, "No se pudieron leer los sistemas."));
  return lectura({
    ok: true,
    valor: (data ?? []).map((f) => filaSistemaDe(f)).filter((s) => s.activo),
  });
}

/** Los que llevan una pieza (o una clave) aunque su nombre no la diga: «obenque», «060.725». */
export async function buscarSistemasParaPedir(
  cliente: ClienteSupabase,
  texto: unknown,
): Promise<Salida<FilaSistema[]>> {
  const q = normalizarConsulta(texto);
  if (!consultaSuficiente(q)) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente.schema("app").rpc("sistemas_material", { p_texto: q });
  if (error) return fallo(error, mensaje(error, "No se pudo buscar."));
  return lectura({
    ok: true,
    valor: (data ?? []).map((f) => filaSistemaDe(f)).filter((s) => s.activo),
  });
}

export async function sistemaParaPedir(
  cliente: ClienteSupabase,
  id: unknown,
): Promise<Salida<DetalleSistema>> {
  if (!esId(id)) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("sistema_material", { p_id: id });
  if (error) return fallo(error, mensaje(error, "No se pudo abrir ese sistema."));
  const f = data?.[0];
  if (!f) return mal("Ese sistema ya no se puede pedir.");
  return lectura({ ok: true, valor: detalleSistemaDe(f) });
}

/** Piezas del catálogo por nombre o clave (sin las excluidas ni las que el servicio ocultó). */
export async function buscarPiezas(
  cliente: ClienteSupabase,
  texto: unknown,
): Promise<Salida<PiezaDelBuscador[]>> {
  const q = normalizarConsulta(texto);
  if (!consultaSuficiente(q)) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente
    .schema("app")
    .rpc("buscar_claves_material", { p_texto: q, p_limite: 20 });
  if (error) return fallo(error, mensaje(error, "No se pudo buscar."));
  return lectura({
    ok: true,
    valor: (data ?? [])
      .filter((f) => !f.excluida && !f.oculta)
      .slice(0, 8)
      .map((f) => ({
        clave: f.clave,
        nombreCorto: f.nombre_corto || f.clave,
        tipo: f.tipo || null,
        descripcion: f.descripcion,
        propia: f.categoria === CATEGORIA_PROPIA,
      })),
  });
}

export interface QuienTrae {
  /** sistema → empresas que traen algo de él. */
  sistemas: Record<string, string[]>;
}

/** Quién trae cada sistema el día de la cirugía. Solo la jefatura. */
export async function leerQuienTrae(
  cliente: ClienteSupabase,
  dia: string | null,
): Promise<Salida<QuienTrae>> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("reparto_sistemas_material", dia ? { p_fecha: dia } : {});
  if (error) return fallo(error, mensaje(error, NO_LEYO));
  return lectura({
    ok: true,
    valor: {
      sistemas: Object.fromEntries(
        Object.entries(repartosDe(data ?? [])).map(([id, r]) => [
          id,
          r.empresas.map((e) => e.empresa),
        ]),
      ),
    },
  });
}

/** Lo que el panel de pedir necesita al abrirse, leído de una vez. */
export interface ParaElPanel {
  sistemas: Resultado<FilaSistema[]>;
  /** null: no se pidió (no es la jefatura) o no se pudo leer. */
  quienTrae: QuienTrae | null;
  /** Los de las opciones ya pedidas que se pudieron leer. */
  detalles: DetalleSistema[];
}

/**
 * Todo lo del panel a la par. Cada parte falla por su cuenta: sin quién trae cada cosa, o sin el detalle
 * de una opción, el panel sirve igual. `jefatura` solo ahorra la consulta: quién es lo decide la base.
 */
export async function leerParaElPanel(
  cliente: ClienteSupabase,
  que: { dia: string | null; jefatura: boolean; sistemas: readonly string[] },
): Promise<Salida<ParaElPanel>> {
  if (!que || !Array.isArray(que.sistemas) || que.sistemas.length > OPCIONES_MAX) return mal(DATOS);
  const siSePuede = <T>(r: Promise<Salida<T>>): Promise<T | null> =>
    r.then(({ resultado }) => (resultado.ok ? resultado.valor : null)).catch(() => null);
  const [sistemas, quienTrae, ...detalles] = await Promise.all([
    sistemasParaPedir(cliente)
      .then((r) => r.resultado)
      .catch((): Resultado<never> => ({ ok: false, error: "No se pudieron leer los sistemas." })),
    que.jefatura ? siSePuede(leerQuienTrae(cliente, que.dia)) : null,
    ...que.sistemas.map((id) => siSePuede(sistemaParaPedir(cliente, id))),
  ]);
  return lectura({
    ok: true,
    valor: { sistemas, quienTrae, detalles: detalles.filter((d) => d !== null) },
  });
}

// ── Antes de aplicar un contrato (1286) ──────────────────────────────────────────────────────────
/** Lo mismo que se va a aplicar, con los datos ya validados por quien lo aplica. */
export type CambioDeContrato =
  | {
      accion: "excel";
      datos: {
        contrato_id: string;
        version: number;
        archivo: unknown;
        renglones: unknown;
        decisiones: unknown;
      };
    }
  | {
      accion: "contrato";
      datos: { empresa_id: string | null; proveedor: unknown; contrato: unknown; grupos: unknown };
    }
  | { accion: "grupos"; datos: { contrato_id: string; version: number; grupos: unknown } };

/** Ensaya el cambio en la base (no queda nada hecho) y dice qué pedidos abiertos cambiarían. */
export async function pedidosQueCambian(
  cliente: ClienteSupabase,
  cambio: CambioDeContrato,
): Promise<{ pedidos: PedidoQueCambia[]; error: null } | { pedidos: null; error: ErrorDeBase }> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("pedidos_que_cambian", { p_accion: cambio.accion, p_datos: cambio.datos as Json });
  if (error) return { pedidos: null, error };
  return { pedidos: pedidosQueCambianDe(data), error: null };
}
