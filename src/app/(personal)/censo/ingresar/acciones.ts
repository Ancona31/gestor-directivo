"use server";

import {
  capturarBateria,
  capturarValoracion,
  anularIngreso,
  reasignarTratante,
  cambiarEstado,
  contestarMaterial,
  crearPendiente,
  ErrorCenso,
  fijarEsperaCama,
  ingresarPaciente,
  iniciarManejoConjunto,
  marcarCirugiaMayor,
  marcarSalidaOperado,
  pendientesDeDiagnostico,
  resolverPendiente,
  sesionDeCaptura,
  buscarDiagnosticosIngreso,
  pacientePorNss,
  urgenciaDelIngreso,
  type DiagnosticoIngreso,
  type PacientePorNss,
} from "@/lib/datos/censo";
import { exigirNombre } from "@/lib/datos/censo/exigir-captura";
import { buscarCie9 } from "@/lib/datos/quirofano/cie";
import {
  leerCirugiasLigables,
  ligarCirugia,
  type CirugiaLigable,
} from "@/lib/datos/quirofano/paso-externa";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import { clienteServidor } from "@/lib/datos/servidor";
import { entradaDeBateria, problemaBateria } from "@/lib/dominio/censo";
import {
  LUGARES_ESPERA,
  normalizarConfig,
  type EstadoEstancia,
  type ResultadoValoracion,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import {
  complementoOk,
  planDeIngreso,
  renglonesProtocolo,
  type AccionDespues,
  type DatosEmbudoIngreso,
  type DatosProtocolo,
  type FaltaProtocolo,
} from "@/componentes/censo/ingreso/flujo-ingreso";

/**
 * Acciones del embudo de ingreso y de completar protocolo. Corren con la sesión de quien
 * captura (dispositivo del personal o jefe): la base valida servicio, ámbito, RLS y reglas; aquí
 * solo se arma el orden de las llamadas. Todo es idempotente para que el doble toque o el
 * reintento tras una falla de red no dupliquen nada:
 *   - el ingreso usa la clave que la pantalla generó al abrir (app.fn_ingresar_paciente);
 *   - lo que sigue al ingreso se marca como hecho y se devuelve: el reintento lo salta;
 *   - laboratorios y valoraciones llevan su propia clave; los pendientes son únicos por tipo/texto.
 */

export type CodigoFalla = "sesion" | "dato" | "regla" | "red" | "otro";
export type Respuesta<T> =
  | { ok: true; valor: T }
  | {
      ok: false;
      codigo: CodigoFalla;
      error: string;
      parcial?: { estanciaId: string; hechos: string[] };
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIN_SESION =
  "Tu sesión terminó. Lo capturado quedó guardado en este dispositivo: vuelve a abrir tu enlace y retómalo.";

async function captura() {
  const cliente = await clienteServidor();
  const c = await sesionDeCaptura(cliente).catch(() => null);
  if (c) exigirNombre(c);
  return c ? { cliente, captura: c } : null;
}

function falla(e: unknown): { codigo: CodigoFalla; error: string } {
  if (e instanceof ErrorCenso) {
    if (e.codigo === "sin_permiso") return { codigo: "sesion", error: SIN_SESION };
    if (e.codigo === "dato_invalido" || e.codigo === "cama_ocupada")
      return { codigo: "dato", error: e.message };
    if (e.codigo === "regla" || e.codigo === "no_encontrado" || e.codigo === "conflicto_version")
      return { codigo: "regla", error: e.message };
    return { codigo: "otro", error: e.message };
  }
  return {
    codigo: "red",
    error: "No hubo respuesta del servidor. Lo capturado sigue aquí; intenta de nuevo.",
  };
}

// ── Lecturas en vivo ───────────────────────────────────────────────────────────
export async function buscarDiagnosticos(texto: string): Promise<Respuesta<DiagnosticoIngreso[]>> {
  const c = await captura();
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  try {
    return { ok: true, valor: await buscarDiagnosticosIngreso(c.cliente, String(texto ?? "")) };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
}

export async function buscarPorNss(
  nss: string,
  agregado?: string,
): Promise<Respuesta<PacientePorNss>> {
  const c = await captura();
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  try {
    return {
      ok: true,
      valor: await pacientePorNss(
        c.cliente,
        String(nss ?? "").slice(0, 14),
        agregado ? String(agregado).slice(0, 10) : undefined,
      ),
    };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
}

/**
 * Las cirugías de este paciente en Quirófano que se pueden ligar al ingreso (0951): por NSS y
 * agregado, dentro del servicio y la unidad de la sesión. Lista vacía si no hay o no se pudo leer.
 */
export async function buscarCirugiasLigables(
  nss: string,
  agregado: string,
): Promise<Respuesta<CirugiaLigable[]>> {
  const c = await captura();
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  try {
    return {
      ok: true,
      valor: await leerCirugiasLigables(
        c.cliente,
        String(nss ?? "").slice(0, 14),
        String(agregado ?? "").slice(0, 10) || null,
      ),
    };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
}

/** Operación (CIE-9) de la urgencia que se ingresa. null = no se pudo buscar ahora. */
export async function buscarOperacion(texto: string): Promise<OpcionCie[] | null> {
  const c = await captura();
  if (!c) return null;
  return buscarCie9(c.cliente, String(texto ?? "")).catch(() => null);
}

// ── Ingreso ────────────────────────────────────────────────────────────────────
export interface ClavesIngreso {
  ingreso: string;
  /** La batería de laboratorios (o la Hb posquirúrgica) del ingreso. */
  bateria: string;
  /** @deprecated Antes de la batería; se conserva para borradores viejos. */
  hbpq: string;
  vpo: string;
  vpa: string;
}

export interface IngresoHecho {
  estanciaId: string;
  resultado: "creada" | "repetida" | "ya_internado";
  estado: EstadoEstancia;
  hechos: string[];
  /** La batería de laboratorio guardada (para ligarle la foto de la hoja); null si no hubo. */
  bateriaId?: string | null;
  /**
   * Lo que no se pudo con la cirugía de Quirófano (registrar la urgencia, ligar): el ingreso ya
   * quedó hecho y se avisa (encargo E3: «si ligar falla, el ingreso queda hecho y se avisa»).
   */
  avisos?: string[];
}

/** Clave estable de una acción posterior al ingreso (para no repetirla al reintentar). */
function claveAccion(a: AccionDespues): string {
  switch (a.tipo) {
    case "pendiente":
      return `pendiente:${a.pendiente}:${a.descripcion ?? ""}`;
    case "valoracion":
      return `valoracion:${a.valoracion}`;
    default:
      return a.tipo;
  }
}

async function pendienteAbierto(
  cliente: Awaited<ReturnType<typeof clienteServidor>>,
  estanciaId: string,
  tipo: TipoPendiente,
): Promise<string | null> {
  const { data } = await cliente
    .from("pendientes")
    .select("id")
    .eq("estancia_id", estanciaId)
    .eq("tipo", tipo)
    .eq("estado", "abierto")
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

export async function confirmarIngreso(entrada: {
  claves: ClavesIngreso;
  datos: DatosEmbudoIngreso;
  hechos?: string[];
}): Promise<Respuesta<IngresoHecho>> {
  const c = await captura();
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  const { claves, datos } = entrada ?? ({} as typeof entrada);
  if (
    !claves ||
    ![claves.ingreso, claves.bateria, claves.vpo, claves.vpa].every((x) => UUID.test(String(x)))
  )
    return { ok: false, codigo: "dato", error: "El envío llegó incompleto. Intenta de nuevo." };
  if (
    !datos ||
    typeof datos !== "object" ||
    !["urgencias", "posquirurgico", "otro_servicio", "consulta_externa"].includes(datos.via)
  )
    return { ok: false, codigo: "dato", error: "El envío llegó incompleto. Intenta de nuevo." };
  // El complemento diagnóstico es obligatorio (el código CIE-10 puede quedar para después). La
  // base aún acepta solo el código para no romper capturas viejas; la regla se cuida aquí.
  if (!complementoOk({ complemento: String(datos.complemento ?? "") }))
    return { ok: false, codigo: "dato", error: "Falta el complemento diagnóstico." };

  const { cliente } = c;
  let estanciaId: string | null = null;
  const hechos = new Set((entrada.hechos ?? []).filter((h) => typeof h === "string"));
  const avisos: string[] = [];
  try {
    const { data: cfgCruda } = await cliente
      .schema("app")
      .rpc("config_censo", { servicio: c.captura.servicioId });
    const cfg = normalizarConfig(cfgCruda);
    const plan = planDeIngreso(datos, cfg);
    const r = await ingresarPaciente(cliente, { ...plan.ingreso, clave: claves.ingreso });
    estanciaId = r.estanciaId;
    if (r.resultado === "ya_internado") {
      return {
        ok: true,
        valor: { estanciaId, resultado: r.resultado, estado: r.estado, hechos: [] },
      };
    }
    for (const a of plan.despues) {
      const k = claveAccion(a);
      if (hechos.has(k)) continue;
      switch (a.tipo) {
        case "manejo_conjunto":
          // Interconsulta (0556): la marca, origen «ingreso» (el estado lo decidió el ingreso).
          await iniciarManejoConjunto(cliente, estanciaId, {
            servicio: a.servicio,
            motivo: a.motivo ?? undefined,
            origen: "ingreso",
          });
          break;
        case "salida": {
          // Ya marcada (reintento): no se repite.
          const { data: previa } = await cliente
            .from("salidas_operado")
            .select("id")
            .eq("estancia_id", estanciaId)
            .eq("salida", a.salida)
            .limit(1)
            .maybeSingle();
          if (!previa)
            await marcarSalidaOperado(cliente, estanciaId, a.salida, {
              motivo: a.motivo ?? undefined,
              cirugiaId: a.cirugiaId ?? undefined,
            });
          break;
        }
        case "estado":
          await cambiarEstado(cliente, estanciaId, a.estado, { motivo: a.motivo });
          break;
        case "pendiente":
          await crearPendiente(cliente, estanciaId, a.pendiente, {
            descripcion: a.descripcion,
            // Solo el detalle conocido (lo pedido con la Hb posquirúrgica), saneado.
            datos: Array.isArray(a.datos?.pedido)
              ? { pedido: a.datos.pedido.map((x) => String(x).slice(0, 60)).slice(0, 8) }
              : undefined,
          });
          break;
        case "pendientes_diagnostico":
          await pendientesDeDiagnostico(cliente, estanciaId);
          break;
        case "cirugia_mayor":
          await marcarCirugiaMayor(cliente, a.cirugiaId, a.mayor);
          break;
        case "bateria":
          // Una sola operación atómica; la clave hace que el reintento no duplique.
          await capturarBateria(cliente, estanciaId, a.entrada, claves.bateria);
          break;
        case "valoracion":
          await capturarValoracion(cliente, estanciaId, {
            tipo: a.valoracion,
            resultado: a.resultado,
            nota: a.nota ?? undefined,
            clave: a.valoracion === "vpo" ? claves.vpo : claves.vpa,
          });
          break;
        case "espera_cama":
          // Espera cama: dónde (urgencias, recuperación u otro) y desde cuándo. La espera la abrió
          // el ingreso hace un instante (0193): la base corrige su lugar en el mismo tramo (0410).
          await fijarEsperaCama(cliente, estanciaId, {
            lugar: LUGARES_ESPERA.includes(a.lugar) ? a.lugar : undefined,
            detalle: a.detalle?.slice(0, 40) ?? undefined,
            desde:
              a.desde && !Number.isNaN(Date.parse(a.desde))
                ? new Date(a.desde).toISOString()
                : undefined,
            aproximada: a.aproximada === true,
          });
          break;
        case "reasignar":
          // Solo el jefe (la base lo comprueba): el embudo solo lo ofrece al jefe.
          await reasignarTratante(cliente, estanciaId, a.medicoId);
          break;
        case "labs_tomados": {
          const id = await pendienteAbierto(cliente, estanciaId, "labs_prequirurgicos");
          if (id) await resolverPendiente(cliente, id, "Se tomaron; falta el resultado");
          break;
        }
        case "material":
          await contestarMaterial(cliente, estanciaId, a.requiere);
          break;
        case "urgencia":
          // Registra la urgencia (o liga la que Quirófano ya tenía). La clave del ingreso no se
          // repite: el reintento devuelve la misma. Si falla, el ingreso queda y se avisa.
          try {
            const u = await urgenciaDelIngreso(
              cliente,
              estanciaId,
              a.datos ?? {
                diagnosticoCie10: "",
                procedimientoCie9: "",
                motivo: "",
                cirujanoId: "",
              },
              claves.ingreso,
            );
            if (u.ligada) hechos.add("urgencia:ligada");
          } catch (e) {
            if (!(e instanceof ErrorCenso)) throw e;
            avisos.push(
              `No se registró la cirugía de urgencia en Quirófano: ${e.message} Regístrala desde Quirófano › Solicitar cirugía de urgencia.`,
            );
          }
          break;
        case "ligar":
          try {
            await ligarCirugia(cliente, estanciaId, a.cirugiaId, a.version);
          } catch (e) {
            avisos.push(
              `No se ligó su cirugía de Quirófano: ${e instanceof Error ? e.message : "intenta de nuevo"}.`,
            );
          }
          break;
      }
      hechos.add(k);
    }
    const { data: e } = await cliente
      .from("estancias")
      .select("estado")
      .eq("id", estanciaId)
      .maybeSingle();
    // La batería (también si ya se había guardado en un intento anterior): por su clave.
    const bateriaId = plan.despues.some((a) => a.tipo === "bateria")
      ? ((
          await cliente
            .from("baterias_laboratorio")
            .select("id")
            .eq("clave_idempotencia", claves.bateria)
            .maybeSingle()
        ).data?.id ?? null)
      : null;
    return {
      ok: true,
      valor: {
        estanciaId,
        resultado: r.resultado,
        estado: (e?.estado ?? r.estado) as EstadoEstancia,
        hechos: [...hechos],
        bateriaId,
        avisos,
      },
    };
  } catch (e) {
    return {
      ok: false,
      ...falla(e),
      parcial: estanciaId ? { estanciaId, hechos: [...hechos] } : undefined,
    };
  }
}

// ── Completar protocolo ────────────────────────────────────────────────────────
export interface ClavesProtocolo {
  labs: string;
  vpo: string;
  vpa: string;
}

export async function guardarProtocolo(entrada: {
  estanciaId: string;
  falta: FaltaProtocolo;
  datos: DatosProtocolo;
  claves: ClavesProtocolo;
}): Promise<Respuesta<{ estado: EstadoEstancia }>> {
  const c = await captura();
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  const { estanciaId, falta, datos, claves } = entrada ?? ({} as typeof entrada);
  if (
    !UUID.test(String(estanciaId)) ||
    !claves ||
    ![claves.labs, claves.vpo, claves.vpa].every((x) => UUID.test(String(x)))
  )
    return { ok: false, codigo: "dato", error: "El envío llegó incompleto. Intenta de nuevo." };
  const { cliente } = c;
  try {
    if (datos.labsModo === "capt" && datos.bateria) {
      // La batería con la fecha que eligió quien captura (0145), en una sola operación.
      const { data: est } = await cliente
        .from("estancias")
        .select("ingreso_en, comorbilidades")
        .eq("id", estanciaId)
        .maybeSingle();
      const renglones = renglonesProtocolo(falta, !!est?.comorbilidades?.includes("tiroides"));
      const problema = problemaBateria(
        datos.bateria,
        new Date(est?.ingreso_en ?? Date.now()),
        new Date(),
        renglones,
      );
      if (problema) return { ok: false, codigo: "dato", error: `Laboratorios: ${problema}.` };
      await capturarBateria(
        cliente,
        estanciaId,
        entradaDeBateria(datos.bateria, { soloFijos: renglones }),
        claves.labs,
      );
    } else if (datos.labsModo === "tomados") {
      const id = await pendienteAbierto(cliente, estanciaId, "labs_prequirurgicos");
      if (id) await resolverPendiente(cliente, id, "Se tomaron; falta el resultado");
    }
    for (const [hecho, tipo] of [
      [datos.ecg, "ecg"],
      [datos.rxLesion, "rx_lesion"],
      [datos.tele, "rx_torax"],
    ] as const) {
      if (hecho !== true) continue;
      const id = await pendienteAbierto(cliente, estanciaId, tipo);
      if (id) await resolverPendiente(cliente, id, "Ya está");
    }
    for (const tipo of ["vpo", "vpa"] as const) {
      const v = datos[tipo];
      if (v && v !== "pedir")
        await capturarValoracion(cliente, estanciaId, {
          tipo,
          resultado: v as ResultadoValoracion,
          // «Apto» no lleva texto; «con recomendaciones» lo exige (la base lo valida, 0450).
          nota:
            v === "apto"
              ? undefined
              : (tipo === "vpo" ? datos.vpoNota : datos.vpaNota)?.trim() || undefined,
          clave: tipo === "vpo" ? claves.vpo : claves.vpa,
        });
    }
    const { data: e } = await cliente
      .from("estancias")
      .select("estado")
      .eq("id", estanciaId)
      .maybeSingle();
    return { ok: true, valor: { estado: (e?.estado ?? "recien_ingresado") as EstadoEstancia } };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
}

// ── Anular el ingreso (plazo de la base, 15 min; quien ingresó o el jefe) ─────
export async function anularIngresoAccion(
  estanciaId: string,
): Promise<Respuesta<{ anulada: boolean }>> {
  const c = await captura();
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  if (!UUID.test(String(estanciaId)))
    return { ok: false, codigo: "dato", error: "No se reconoce el ingreso." };
  try {
    const r = await anularIngreso(c.cliente, estanciaId, "Anulado desde el aviso del ingreso");
    return { ok: true, valor: { anulada: r.anulada || r.repetida } };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
}
