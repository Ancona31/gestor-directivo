/**
 * El ingreso de un paciente de principio a fin, y completar su protocolo, para cualquier llamador
 * que tenga un cliente con la sesión de quien captura (la acción del embudo o un proceso sin
 * pantalla). La base valida servicio, ámbito, RLS y reglas; aquí se arma el orden de las llamadas.
 * Todo es idempotente para que el doble toque o el reintento tras una falla de red no dupliquen
 * nada:
 *   - el ingreso usa la clave que generó quien llama al abrir (app.fn_ingresar_paciente);
 *   - lo que sigue al ingreso se marca como hecho y se devuelve: el reintento lo salta;
 *   - laboratorios y valoraciones llevan su propia clave; los pendientes son únicos por tipo/texto.
 *
 * Nada de aquí refresca pantallas ni redirige: ninguna de estas operaciones lo necesita hoy.
 */
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import {
  capturarBateria,
  capturarValoracion,
  reasignarTratante,
  cambiarEstado,
  codigoFalla,
  contestarMaterial,
  suCirugiaNoRequiereMaterial,
  crearPendiente,
  ErrorCenso,
  fijarEsperaCama,
  ingresarPaciente,
  iniciarManejoConjunto,
  marcarCirugiaMayor,
  marcarSalidaOperado,
  decidirPendiente,
  resolverPendiente,
  pacientePorNss,
  urgenciaDelIngreso,
  type CodigoFalla,
  type PacientePorNss,
} from "@/lib/datos/censo";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Resultado } from "@/lib/datos/errores";
import { errorCenso, type CampoRechazado } from "./errores";
import { anularIngreso } from "./registro-por-error";
import { sesionDeCaptura } from "./sesion";
import { leerVigente } from "./vigente";
import {
  leerCirugiasLigables,
  ligarCirugia,
  type CirugiaLigable,
} from "@/lib/datos/quirofano/paso-externa";
import {
  entradaDeBateria,
  escribirDatoDeCama,
  loAjenoDelProtocolo,
  problemaBateria,
  protocoloVistoValido,
  type DatoDelProtocolo,
  type ProtocoloVisto,
  type YaGuardado,
} from "@/lib/dominio/censo";
import { quienYCuando } from "@/lib/dominio/guardado";
import {
  LUGARES_ESPERA,
  normalizarConfig,
  type EstadoEstancia,
  type ResultadoValoracion,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import {
  complementoOk,
  operacionOk,
  pasoPorLigar,
  planDeIngreso,
  renglonesProtocolo,
  urgenciaRegistrada,
  urgenciaSinRegistro,
  type AccionDespues,
  type DatosEmbudoIngreso,
  type DatosProtocolo,
  type FaltaProtocolo,
} from "@/lib/dominio/censo/ingreso";
import type { CirugiaVista } from "@/lib/dominio/censo/egreso-con-cirugia";
import type { RegistroQuitado } from "@/lib/dominio/censo/registro-por-error";
import { cambioLoVisto } from "@/lib/dominio/censo";
import { validarNssCaptura } from "@/lib/dominio/nss";
import { leerZonaDeLaUnidad } from "./zona";
import { cerrarEstudioDeImagen, prepararEstudioDeImagen } from "./estudios-de-imagen";

export type { CodigoFalla };
/** El resultado común (src/lib/datos/errores.ts) con el código grueso del piso y `parcial`. */
export type Respuesta<T> = Resultado<
  T,
  CodigoFalla,
  {
    parcial?: { estanciaId: string; hechos: string[] };
    /** El dato que hay que cambiar: el embudo regresa a su paso. */
    campo?: CampoRechazado;
    /** Falta decir si se liga la suspendida: sus cirugías, para preguntarlo (1528). */
    ligables?: CirugiaLigable[];
  }
>;

/**
 * Lo del embudo con las suspendidas del paciente si no se alcanzaron a leer. Sin respuesta, sigue como venía: el ingreso no se
 * detiene y la base no deja crear otra igual.
 */
async function conSusSuspendidas(
  cliente: ClienteSupabase,
  d: DatosEmbudoIngreso,
): Promise<DatosEmbudoIngreso> {
  if (Array.isArray(d.ligables)) return d;
  const r = await buscarCirugiasLigablesDelIngreso(cliente, d.nss, d.agregado);
  if (!r.ok) return d;
  // Una programada no se liga sin haberse visto, salvo que ya se hubiera elegido.
  return { ...d, ligables: r.valor.filter((c) => c.suspendida || c.cirugiaId === d.ligar) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Lo que se responde cuando quien llama ya no tiene sesión de captura. */
export const SIN_SESION =
  "Tu sesión terminó. Lo capturado quedó guardado en este dispositivo: vuelve a abrir tu enlace y retómalo.";

function falla(e: unknown): { codigo: CodigoFalla; error: string; campo?: CampoRechazado } {
  if (e instanceof ErrorCenso) {
    const codigo = codigoFalla(e);
    return {
      codigo,
      error: codigo === "sesion" ? SIN_SESION : e.message,
      ...(e.campo ? { campo: e.campo } : {}),
    };
  }
  return {
    codigo: "red",
    error: "No sabemos si se guardó. Lo capturado sigue aquí; revísalo antes de repetir.",
  };
}

// ── Lecturas en vivo ───────────────────────────────────────────────────────────
/** El paciente del servicio con ese NSS (y agregado), y si ya está internado. */
export async function buscarPacientePorNss(
  cliente: ClienteSupabase,
  nss: string,
  agregado?: string,
): Promise<Respuesta<PacientePorNss>> {
  try {
    return {
      ok: true,
      valor: await pacientePorNss(
        cliente,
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
export async function buscarCirugiasLigablesDelIngreso(
  cliente: ClienteSupabase,
  nss: string,
  agregado: string,
): Promise<Respuesta<CirugiaLigable[]>> {
  try {
    return {
      ok: true,
      valor: await leerCirugiasLigables(
        cliente,
        String(nss ?? "").slice(0, 14),
        String(agregado ?? "").slice(0, 10) || null,
      ),
    };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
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
  /** «¿Requiere material?» (1474). Un borrador de la versión anterior no la trae. */
  material?: string;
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
  /**
   * Con fotos del estudio (1129): el pendiente al que el embudo sube cada foto con su vista y que
   * luego cierra. Si no se pudo dejar listo, falta y se avisa (el ingreso ya quedó).
   */
  estudios?: { lesion?: string; resultado?: string };
}

/** «No requiere» del recién ingresado y de la cirugía que se le ligó. Si ella no decía que sí, es solo la respuesta del paciente. */
async function noRequiereConSuCirugia(
  cliente: ClienteSupabase,
  estanciaId: string,
  clave: string | undefined,
): Promise<void> {
  try {
    await suCirugiaNoRequiereMaterial(cliente, estanciaId, clave);
  } catch (e) {
    const datos = e instanceof ErrorCenso && e.choque?.tipo === "cambio" ? e.choque.datos : [];
    if (!datos.length || datos.some((x) => x.ahora !== null)) throw e;
    await contestarMaterial(cliente, estanciaId, false, { visto: { material: null }, clave });
  }
}

/** Clave estable de una acción posterior al ingreso (para no repetirla al reintentar). */
function claveAccion(a: AccionDespues): string {
  switch (a.tipo) {
    case "pendiente":
      return `pendiente:${a.pendiente}:${a.descripcion ?? ""}`;
    case "valoracion":
      return `valoracion:${a.valoracion}`;
    case "estudio_imagen":
      return `estudio:${a.momento}`;
    case "ligar":
      return `ligar:${a.cirugiaId}`;
    default:
      return a.tipo;
  }
}

async function pendienteAbierto(
  cliente: ClienteSupabase,
  estanciaId: string,
  tipo: TipoPendiente,
): Promise<string | null> {
  const { data, error } = await cliente
    .from("pendientes")
    .select("id")
    .eq("estancia_id", estanciaId)
    .eq("tipo", tipo)
    .eq("estado", "abierto")
    .limit(1)
    .maybeSingle();
  if (error) throw errorCenso(error);
  return data?.id ?? null;
}

/**
 * El ingreso completo: valida el envío (incluido el complemento diagnóstico, obligatorio), ingresa
 * al paciente y hace, en orden, lo que sigue según `planDeIngreso`. `servicioId` es el de la sesión
 * de quien captura (`sesionDeCaptura`), nunca un dato del cliente. Lo ya hecho en un intento
 * anterior (`hechos`) se salta; si algo falla a medias, `parcial` dice hasta dónde se llegó.
 */
export async function confirmarIngresoCompleto(
  cliente: ClienteSupabase,
  servicioId: string,
  entrada: {
    claves: ClavesIngreso;
    datos: DatosEmbudoIngreso;
    hechos?: string[];
  },
): Promise<Respuesta<IngresoHecho>> {
  const { claves, datos: enviados } = entrada ?? ({} as typeof entrada);
  let datos = enviados;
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
  // El complemento diagnóstico y el código CIE-10 son obligatorios (1127 y 1137: «el código es
  // obligatorio en todos lados»). La base también los exige (app.fn_ingresar_paciente rechaza el
  // ingreso sin ellos); aquí se valida antes para dar el mensaje sin ir a la base.
  if (!complementoOk({ complemento: String(datos.complemento ?? "") }))
    return { ok: false, codigo: "dato", error: "Falta el complemento diagnóstico." };
  if (!datos.dx || typeof datos.dx.cie10 !== "string" || !datos.dx.cie10.trim())
    return {
      ok: false,
      codigo: "dato",
      error: "Falta el código CIE-10 del diagnóstico: búscalo y elígelo.",
    };
  // La urgencia sin programar que se registra en Quirófano lleva el complemento del procedimiento
  // (obligatorio; no el nombre oficial del código). Se valida antes de ingresar para no dejar el
  // ingreso hecho y la urgencia sin registrar; la regla que manda es la de app.fn_solicitar_urgencia.
  if (
    urgenciaSinRegistro(datos) &&
    !urgenciaRegistrada(datos) &&
    datos.operacion &&
    !operacionOk({
      operacion: {
        cie9: String(datos.operacion.cie9 ?? ""),
        descripcion: String(datos.operacion.descripcion ?? ""),
      },
      operacionTexto: String(datos.operacionTexto ?? ""),
    })
  )
    return {
      ok: false,
      codigo: "dato",
      error:
        "Falta el complemento de la cirugía: escríbela como la dices tú (técnica, niveles, lado), no solo el nombre del código.",
    };
  // El NSS con la regla de captura (la de Quirófano): 10 dígitos; el verificador, si viene, debe
  // cuadrar. A la base van solo los 10 (planDeIngreso).
  const nssCapturado = validarNssCaptura(String(datos.nss ?? ""));
  if (!nssCapturado.valido) return { ok: false, codigo: "dato", error: nssCapturado.mensaje };

  datos = await conSusSuspendidas(cliente, datos);
  // En un reintento también, mientras no se haya ligado ya: si aparece hasta ahora, no pasa callada.
  const antes = (entrada.hechos ?? []).filter((h) => typeof h === "string");
  if (!antes.some((h) => h.startsWith("ligar:")) && pasoPorLigar(datos))
    return {
      ok: false,
      codigo: "dato",
      error: "¿Cuál es su cirugía?",
      ligables: datos.ligables ?? [],
    };

  let estanciaId: string | null = null;
  let ligada = false;
  const hechos = new Set(antes);
  const avisos: string[] = [];
  const estudios: NonNullable<IngresoHecho["estudios"]> = {};
  try {
    const [{ data: cfgCruda }, zona] = await Promise.all([
      cliente.schema("app").rpc("config_censo", { servicio: servicioId }),
      // Solo con laboratorios: el día de la toma se lee en la zona del hospital.
      datos.bateria?.fecha ? leerZonaDeLaUnidad(cliente) : null,
    ]);
    const cfg = normalizarConfig(cfgCruda);
    const plan = planDeIngreso(datos, cfg, zona);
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
      // Ligar se repite sin daño, y dice si el material es también de esa cirugía. El «No» que se guardó antes de ligarla se repite
      // por ella.
      const noDeLaRecienLigada =
        a.tipo === "material" &&
        !a.requiere &&
        ligada &&
        !antes.some((h) => h.startsWith("ligar:"));
      if (hechos.has(k) && a.tipo !== "ligar" && !noDeLaRecienLigada) continue;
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
        case "cirugia_mayor":
          await marcarCirugiaMayor(cliente, a.cirugiaId, a.mayor);
          break;
        case "bateria":
          // Una sola operación atómica; la clave hace que el reintento no duplique.
          await capturarBateria(cliente, estanciaId, a.entrada, claves.bateria);
          break;
        case "valoracion":
          // Recién ingresado no tiene valoraciones: si al reintentar ya hay una de otra persona, no se tapa (1502).
          try {
            await capturarValoracion(cliente, estanciaId, {
              tipo: a.valoracion,
              resultado: a.resultado,
              nota: a.nota ?? undefined,
              clave: a.valoracion === "vpo" ? claves.vpo : claves.vpa,
              visto: { [a.valoracion]: null },
            });
          } catch (e) {
            if (!(e instanceof ErrorCenso) || !cambioLoVisto(e.choque)) throw e;
            avisos.push(
              `No se guardó la ${a.valoracion.toUpperCase()}: otra persona ya la contestó. Revísala en la ficha.`,
            );
          }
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
          // Recién ingresado nadie lo ha contestado. Si al reintentar otra persona ya dijo otra cosa, se queda lo suyo (1474).
          try {
            const clave = UUID.test(String(claves.material)) ? claves.material : undefined;
            // La suspendida ya decía que sí: el «No» es también de ella (1528).
            // Se sabe por haberla ligado, no por la lista: al reintentar ya no sale en ella.
            if (ligada && !a.requiere)
              await noRequiereConSuCirugia(cliente, estanciaId, hechos.has(k) ? undefined : clave);
            else
              await contestarMaterial(cliente, estanciaId, a.requiere, {
                visto: { material: null },
                clave,
              });
          } catch (e) {
            // Ya se pidió: el paciente ya ingresó y repetirlo daría lo mismo. Se avisa y sigue.
            if (e instanceof ErrorCenso && e.codigo === "regla") {
              avisos.push(`${e.message}. No se cambió.`);
              break;
            }
            const hay = e instanceof ErrorCenso && e.choque?.tipo === "cambio" ? e.choque : null;
            if (!hay) throw e;
            avisos.push(
              hay.datos
                .map((x) =>
                  [escribirDatoDeCama(x.dato, x.ahora), quienYCuando(x)].filter(Boolean).join(": "),
                )
                .join(". ") + ". No se cambió.",
            );
          }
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
            ligada = true;
          } catch (e) {
            avisos.push(
              `No se ligó su cirugía de Quirófano: ${e instanceof Error ? e.message : "intenta de nuevo"}.`,
            );
          }
          break;
        case "estudio_imagen": {
          // 1129: el pendiente del estudio (con o sin protocolo). Con fotos se devuelve para que el
          // embudo las suba (se vuelve a pedir en cada intento: es el mismo); sin estudio o no
          // aplica, se decide aquí. Si falla, el ingreso queda y se avisa.
          const nombre = a.momento === "lesion" ? "la lesión" : "el resultado posquirúrgico";
          try {
            const p = await prepararEstudioDeImagen(cliente, {
              tipo: a.momento === "lesion" ? "rx_lesion" : "rx_control",
              estanciaId,
              cirugiaId: a.cirugiaId,
            });
            if (a.decision === "fotos") {
              estudios[a.momento] = p.pendienteId;
              continue;
            }
            await cerrarEstudioDeImagen(
              cliente,
              p.pendienteId,
              a.decision,
              a.decision === "sin_estudio" && a.motivo
                ? { motivo: a.motivo, texto: a.texto }
                : undefined,
            );
          } catch (e) {
            if (!(e instanceof ErrorCenso)) throw e;
            avisos.push(
              a.decision === "fotos"
                ? `No se pudieron guardar las fotos del estudio de ${nombre}: ${e.message} Súbelas desde su pendiente en la ficha.`
                : `No se registró el estudio de ${nombre}: ${e.message}`,
            );
          }
          break;
        }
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
        estudios,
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

/**
 * `cambio`: no se guardó porque otra persona cambió algo de lo que se veía. `enParte`: el cambio llegó a la mitad y algo de esto
 * ya había quedado; al repetir con las mismas claves no se duplica.
 */
export type RespuestaProtocolo = Resultado<
  { estado: EstadoEstancia },
  CodigoFalla,
  { cambio?: boolean; enParte?: boolean }
>;

const YA_ESTA = "Ya está";
const EN_PARTE =
  "Una parte sí se guardó. Lo demás no: algo del paciente cambió. Revísalo y vuelve a tocar.";
const COMO_SE_DICE: Record<DatoDelProtocolo, string> = {
  vpo: "la VPO",
  vpa: "la VPA",
  labs: "los laboratorios",
  estudios: "los estudios",
};

/** Lo que ya dejó este mismo envío, si es la segunda vez que llega. */
async function leerYaGuardado(
  cliente: ClienteSupabase,
  estanciaId: string,
  claves: ClavesProtocolo,
): Promise<YaGuardado> {
  const yo = (await sesionDeCaptura(cliente))?.personalId ?? null;
  const [v, b, p, s] = await Promise.all([
    cliente
      .from("valoraciones")
      .select("id")
      .eq("estancia_id", estanciaId)
      .in("clave_idempotencia", [claves.vpo, claves.vpa]),
    cliente
      .from("baterias_laboratorio")
      .select("laboratorios (id)")
      .eq("estancia_id", estanciaId)
      .eq("clave_idempotencia", claves.labs),
    yo
      ? cliente
          .from("pendientes")
          .select("id")
          .eq("estancia_id", estanciaId)
          .eq("cerrado_por", yo)
          .eq("cierre_nota", YA_ESTA)
      : null,
    yo
      ? cliente
          .from("pendiente_solicitudes")
          .select("id, pendientes!inner (tipo)")
          .eq("estancia_id", estanciaId)
          .eq("registrada_por", yo)
          .eq("pendientes.tipo", "labs_prequirurgicos")
          .is("deshecha_en", null)
          .is("contestada_en", null)
      : null,
  ]);
  const fallo = v.error ?? b.error ?? p?.error ?? s?.error;
  if (fallo) throw errorCenso(fallo);
  return {
    valoraciones: (v.data ?? []).map((x) => x.id),
    laboratorios: (b.data ?? []).flatMap((x) => x.laboratorios.map((y) => y.id)),
    pendientes: (p?.data ?? []).map((x) => x.id),
    labsPedidos: !!s?.data?.length,
  };
}

/**
 * Relee al paciente y no deja seguir si otra persona cambió algo de lo que se vio. `labsYaTomados`: este mismo envío ya lo
 * había anotado, y repetirlo cerraría su pendiente. Si ya no está en el censo, sigue: la base dice qué pasó.
 */
async function exigirLoVisto(
  cliente: ClienteSupabase,
  estanciaId: string,
  visto: ProtocoloVisto,
  claves: ClavesProtocolo,
): Promise<{ labsYaTomados: boolean }> {
  const ahora = protocoloVistoValido(await leerVigente(cliente, estanciaId, null, true));
  if (!ahora || !loAjenoDelProtocolo(visto, ahora).length) return { labsYaTomados: false };
  const mio = await leerYaGuardado(cliente, estanciaId, claves);
  const ajeno = loAjenoDelProtocolo(visto, ahora, mio);
  if (ajeno.length)
    throw new ErrorCenso(
      "conflicto_version",
      `Otra persona cambió ${ajeno.map((d) => COMO_SE_DICE[d]).join(", ")} desde que lo viste. No se guardó nada: revísalo y vuelve a intentarlo.`,
    );
  return {
    labsYaTomados:
      mio.labsPedidos && visto.labs.pedido === "por_pedir" && ahora.labs.pedido === "pedidos",
  };
}

/** Completar protocolo: lo capturado (batería, estudios ya hechos, valoraciones) en su orden. */
export async function guardarProtocoloCompleto(
  cliente: ClienteSupabase,
  entrada: {
    estanciaId: string;
    falta: FaltaProtocolo;
    datos: DatosProtocolo;
    claves: ClavesProtocolo;
    /** El pendiente abierto que cierra cada valoración: si otra persona ya lo cerró, la base no la guarda. */
    pendientes: { vpo: string | null; vpa: string | null };
    /** Lo que se veía al contestar (`leerVigente` con `protocolo`). Si otra persona ya lo cambió, no se guarda nada. */
    visto: unknown;
  },
): Promise<RespuestaProtocolo> {
  const { estanciaId, falta, datos, claves, pendientes } = entrada ?? ({} as typeof entrada);
  const visto = protocoloVistoValido(entrada?.visto);
  if (
    !UUID.test(String(estanciaId)) ||
    !claves ||
    !visto ||
    pendientes?.vpo === undefined ||
    pendientes.vpa === undefined ||
    ![claves.labs, claves.vpo, claves.vpa].every((x) => UUID.test(String(x)))
  )
    return { ok: false, codigo: "dato", error: "El envío llegó incompleto. Intenta de nuevo." };
  let revisado = false;
  let guardados = 0;
  try {
    const { labsYaTomados } = await exigirLoVisto(cliente, estanciaId, visto, claves);
    revisado = true;
    if (datos.labsModo === "capt" && datos.bateria) {
      // La batería con la fecha que eligió quien captura (0145), en una sola operación.
      const [{ data: est }, zona] = await Promise.all([
        cliente
          .from("estancias")
          .select("ingreso_en, comorbilidades")
          .eq("id", estanciaId)
          .maybeSingle(),
        leerZonaDeLaUnidad(cliente),
      ]);
      const renglones = renglonesProtocolo(falta, !!est?.comorbilidades?.includes("tiroides"));
      const problema = problemaBateria(
        datos.bateria,
        new Date(est?.ingreso_en ?? Date.now()),
        new Date(),
        renglones,
        zona,
      );
      if (problema) return { ok: false, codigo: "dato", error: `Laboratorios: ${problema}.` };
      await capturarBateria(
        cliente,
        estanciaId,
        entradaDeBateria(datos.bateria, { soloFijos: renglones, zona }),
        claves.labs,
        null,
        visto,
      );
      guardados++;
    } else if (datos.labsModo === "tomados" && !labsYaTomados) {
      const id = await pendienteAbierto(cliente, estanciaId, "labs_prequirurgicos");
      if (id) {
        await decidirPendiente(cliente, id, "hecho", "Se tomaron; falta el resultado", visto);
        guardados++;
      }
    }
    for (const [hecho, tipo] of [
      [datos.ecg, "ecg"],
      [datos.rxLesion, "rx_lesion"],
      [datos.tele, "rx_torax"],
    ] as const) {
      if (hecho !== true) continue;
      const id = await pendienteAbierto(cliente, estanciaId, tipo);
      if (!id) continue;
      await decidirPendiente(cliente, id, "hecho", YA_ESTA, visto);
      guardados++;
    }
    for (const tipo of ["vpo", "vpa"] as const) {
      const v = datos[tipo];
      if (!v || v === "pedir") continue;
      await capturarValoracion(cliente, estanciaId, {
        tipo,
        resultado: v as ResultadoValoracion,
        // «Apto» no lleva texto; «con recomendaciones» lo exige (la base lo valida, 0450).
        nota:
          v === "apto"
            ? undefined
            : (tipo === "vpo" ? datos.vpoNota : datos.vpaNota)?.trim() || undefined,
        clave: tipo === "vpo" ? claves.vpo : claves.vpa,
        pendiente: pendientes[tipo] ?? undefined,
        visto,
      });
      guardados++;
    }
    const { data: e } = await cliente
      .from("estancias")
      .select("estado")
      .eq("id", estanciaId)
      .maybeSingle();
    return { ok: true, valor: { estado: (e?.estado ?? "recien_ingresado") as EstadoEstancia } };
  } catch (e) {
    // La base compara otra vez, ya con el paciente apartado: lo que cambió después de releerlo.
    const choco = e instanceof ErrorCenso && cambioLoVisto(e.choque);
    const cambio =
      choco || (!revisado && e instanceof ErrorCenso && e.codigo === "conflicto_version");
    const f = falla(e);
    return choco && guardados
      ? { ok: false, ...f, error: EN_PARTE, cambio, enParte: true }
      : { ok: false, ...f, cambio };
  }
}

// ── Anular el ingreso (plazo de la base, 15 min; quien ingresó o el jefe) ─────
/**
 * Anular el ingreso recién hecho (plazo de la base, 15 min; quien ingresó o el jefe), con la cirugía que se pidió en él. `vistas`: las
 * que enseñó la tarjeta; si hay alguna que no se veía, no guarda y contesta cuáles son (1497).
 */
export async function anularIngresoReciente(
  cliente: ClienteSupabase,
  estanciaId: string,
  vistas: readonly CirugiaVista[] = [],
): Promise<Respuesta<RegistroQuitado>> {
  if (!UUID.test(String(estanciaId)))
    return { ok: false, codigo: "dato", error: "No se reconoce el ingreso." };
  try {
    return { ok: true, valor: await anularIngreso(cliente, estanciaId, vistas) };
  } catch (e) {
    return { ok: false, ...falla(e) };
  }
}

/**
 * El ingreso completo para quien solo tiene el cliente de la sesión (otro proceso, sin Next): el
 * servicio sale de `sesionDeCaptura(cliente)`, nunca de quien llama.
 */
export async function ingresarCompleto(
  cliente: ClienteSupabase,
  entrada: Parameters<typeof confirmarIngresoCompleto>[2],
): Promise<Respuesta<IngresoHecho>> {
  const captura = await comprobar(sesionDeCaptura(cliente));
  if (captura === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!captura) return { ok: false, codigo: "sesion", error: SIN_SESION };
  return confirmarIngresoCompleto(cliente, captura.servicioId, entrada);
}
