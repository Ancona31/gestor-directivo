/**
 * Tarjeta «Ahora» de Hoy en el piso, primera etapa (entrevista del 2 dic, punto 4; propuesta de la
 * mesa 03-pendientera §2.3). UNA tarjeta con UN botón, decidida por una escalera fija: se muestra
 * el primer escalón que aplique.
 *
 *   1. Prioritario del jefe (0380): uno mío (lo tengo o me lo asignaron) o el primero de la cola
 *      que nadie tiene. En pantalla, la franja «Prioritarios del jefe» ES esta tarjeta (un solo
 *      botón relleno: «Voy yo» o «Hecho»); lo decide `elQueSeMuestra` (dominio/prioritarios).
 *   2. Lo que dejé a medias: un borrador de embudo de ESTE aparato y de esta persona.
 *   3. Entrega de guardia: ya cerrada y mi guardia aún no da el «Recibido» (lo dice la base:
 *      `estado_entrega.puedo_recibir`, 0330), o dentro de la ventana, sin cerrar, y me toca
 *      entregarla o recibirla. Entregar la propia va antes que recibir la otra que le hicieron a mi
 *      guardia (la tardía, 1403): esa va entonces en «Requiere atención».
 *   4. Sugerencia: lo que propone el MODO PENDIENTES (`pantallaDelModo`, dominio/pendientera), el
 *      mismo cálculo que verá el residente al entrar: la tanda que sigue según el principio del
 *      servicio quirúrgico, o la tanda que ya lleva a medias. El residente entra al modo con el
 *      botón; quien no es residente abre la ficha del primer paciente de la tanda.
 *   5. Al corriente.
 *
 * El médico de base no recibe sugerencias del piso: su tarjeta es «Tus pacientes» (entrevista,
 * punto 17), después de los escalones 1 y 2 (completa desde su ficha o el pase, 1000).
 *
 * El jefe (decisión 3 del 3 dic) no recibe una tarea: su tarjeta muestra LO ATORADO (solicitudes
 * impresas hace más de N horas sin recabar, prioritarios sin tomar) para asignar y dirigir.
 *
 * Pendientes de solicitud (0401): el modo distingue «falta pedir» (se hace ya) de «falta recabar»
 * (se espera el resultado): lo que solo espera resultados va después.
 *
 * Función pura, hermana de `siguientePaso` (que decide el botón de UN paciente); esta decide el
 * botón de UNA persona. Sin reloj propio: todo lo que depende de la hora llega en la entrada.
 */
import type { SiguientePaso } from "../censo/siguiente-paso";
import type { TipoPendiente } from "../censo/tipos";
import type { ValoracionDelJefe } from "../censo/valoraciones-jefe";
import type { SugerenciaDelModo } from "../pendientera/modo";

/** El prioritario del jefe que le toca a quien mira (escalón 1). */
export interface PrioritarioDelJefe {
  pendienteId: string;
  estanciaId: string;
  texto: string;
  cama: string | null;
  /** «Voy yo» si nadie lo tiene; «Hecho» si ya es mío. */
  boton?: "Voy yo" | "Hecho";
}

/** Un borrador de embudo a medias en este aparato. */
export interface BorradorAMedias {
  /** «Ingreso», «Egreso», «Sale de la unidad»… */
  titulo: string;
  /** Paciente o resumen («Paciente Prueba 20 · faltan 6»). */
  detalle: string;
  /** Adónde lleva «Continuar». */
  href: string;
  /** Si hay que anotar la reanudación antes de navegar (embudos de salida). */
  reanudar?: { ruta: string; id: string } | null;
  /** ms desde epoch: el más reciente gana. */
  actualizado: number;
}

export interface EntregaParaAhora {
  /** Dentro de la ventana de 05:00 a la hora de corte. */
  enVentana: boolean;
  cerrada: boolean;
  /** Qué me toca: entregarla (la cierro yo), recibirla, o nada. */
  meToca: "entregar" | "recibir" | null;
  /** «A», «B»… */
  entrega: string;
  recibe: string;
  /** «09:00». */
  limite: string | null;
  /**
   * Ya cerrada y quien mira puede dar el «Recibido» de su guardia (app.estado_entrega →
   * puedo_recibir, 0330): la entrega y su hora («07:42»). null: nada que acusar.
   */
  porRecibir?: { entregaId: string; hora: string } | null;
}

/** La otra entrega que le hicieron a la guardia de quien mira (app.estado_entrega → por_recibir). */
export interface OtraPorRecibir {
  entregaId: string;
  /** Qué guardia la entregó, a qué hora y de qué guardia es (`textosPorRecibir`). */
  titulo: string;
  detalle: string;
}

/** Lo mínimo de un paciente para sugerir y para «Tus pacientes». */
export interface PacienteParaAhora {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  /** Espera cama (su protocolo no avanza ahí: va antes en el empate). */
  enEspera: boolean;
  /** Dónde espera cama, en minúsculas («urgencias», «recuperación»); de fábrica, urgencias. */
  lugarEspera?: string;
  diasEstancia: number;
  grave: boolean;
  /** Listo para programar: espera la fecha, nada que hacer en el piso. */
  esperaFecha: boolean;
  tratanteId: string | null;
  siguientePaso: SiguientePaso;
  /** Pendientes del protocolo abiertos (para «solo le falta X»). */
  faltaProtocolo: string[];
  /**
   * Si su «Programar» no está listo: lo que le falta, con los textos de «Les falta algo»
   * (`faltaParaProgramar`). Para la frase llana de «Tus pacientes».
   */
  faltaParaProgramar?: string[];
  /** Sus pendientes de solicitud por tiempo (0401): cuántos faltan pedir y cuántos recabar. */
  tiempos?: { pedir: number; recabar: number };
}

/** Lo atorado del piso para el jefe (0401). */
export interface Atorados {
  /** Solicitudes en «recabar» hace más de `horas`, de la más vieja a la más nueva. */
  solicitudes: {
    estanciaId: string;
    pendienteId: string;
    tipo: TipoPendiente;
    cama: string | null;
    nombre: string;
    texto: string;
    desde: string;
  }[];
  horas: number;
  /** Prioritarios activos que nadie ha tomado ni tienen «no se pudo». */
  prioritariosSinTomar: {
    estanciaId: string;
    pendienteId: string;
    tipo: TipoPendiente;
    cama: string | null;
    nombre: string;
    texto: string;
  }[];
  /**
   * Valoraciones (entregas 5 y 6): «No es candidato a cirugía» y «no se pudo» que le tocan,
   * la segunda vuelta no apta y la pelota nuestra hace más de 12 h. Ausente: como antes.
   */
  valoraciones?: readonly ValoracionDelJefe[];
}

export type Rol = "jefe" | "medico_base" | "residente" | null;

/** La pantalla del modo pendientes. */
export const RUTA_MODO = "/pendientes?vista=modo";

export interface EntradaAhora {
  rol: Rol;
  /** Id del personal de quien mira (null: jefe con cuenta o sesión sin nombre). */
  miId: string | null;
  prioritario?: PrioritarioDelJefe | null;
  borrador: BorradorAMedias | null;
  entrega: EntregaParaAhora | null;
  otraPorRecibir?: OtraPorRecibir | null;
  pacientes: readonly PacienteParaAhora[];
  /** Solo el jefe: lo atorado (0401). */
  atorados?: Atorados | null;
  /**
   * Escalón 4: lo que propone el modo pendientes para quien mira (`sugerenciaDelModo`). Sin él (o
   * sin nada que proponer), el piso está al corriente.
   */
  modo?: SugerenciaDelModo | null;
  /** ms desde epoch de la lectura (sin reloj propio). */
  ahora?: number;
}

export type DestinoAhora =
  | { tipo: "ruta"; href: string; reanudar?: { ruta: string; id: string } | null }
  | { tipo: "ficha"; estanciaId: string }
  | { tipo: "mis_pacientes" }
  /**
   * Una lista de Resumen de piso (la de lo atorado del jefe): cada renglón lleva a su pendiente,
   * con «Asignar» a la mano (a1-ver-y-asignar).
   */
  | { tipo: "lista"; clave: "atorado" }
  /** «Recibido» de la guardia que entra: un toque, sin salir de Hoy (0330). */
  | { tipo: "recibir"; entregaId: string };

export type EscalonAhora =
  | "prioritario"
  | "a_medias"
  | "entrega"
  | "sugerencia"
  | "mis_pacientes"
  | "atorado"
  | "al_corriente";

export interface TarjetaAhora {
  escalon: EscalonAhora;
  /** Rótulo pequeño de arriba («Ahora», «Lo dejaste a medias»…). */
  rotulo: string;
  titulo: string;
  detalle: string | null;
  /** El único botón relleno de la pantalla; null en «Al corriente». */
  boton: { texto: string; destino: DestinoAhora } | null;
}

/** «hace 14 h» sin reloj propio: lo que llega en la entrada. */
function horasDesde(desde: string, ahora: number): number {
  return Math.max(0, Math.floor((ahora - Date.parse(desde)) / 3_600_000));
}

/** La tarjeta del jefe: lo atorado o «nada atorado» (sin «Empezar»). */
export function tarjetaDelJefe(a: Atorados | null | undefined, ahora: number): TarjetaAhora {
  const sol = a?.solicitudes ?? [];
  const pri = a?.prioritariosSinTomar ?? [];
  const val = a?.valoraciones ?? [];
  const dec = val.filter((x) => x.razon === "decision");
  const otras = val.filter((x) => x.razon !== "decision");
  if (!sol.length && !pri.length && !val.length) {
    return {
      escalon: "al_corriente",
      rotulo: "Lo atorado",
      titulo: "Nada atorado",
      detalle: a
        ? `Ninguna solicitud lleva más de ${a.horas} h sin recabarse y no hay prioritarios sin tomar.`
        : null,
      boton: null,
    };
  }
  const partes = [
    dec.length ? plural(dec.length, "decisión de cirugía", "decisiones de cirugía") : null,
    otras.length ? plural(otras.length, "valoración detenida", "valoraciones detenidas") : null,
    sol.length
      ? `${plural(sol.length, "solicitud", "solicitudes")} sin recabar hace más de ${a!.horas} h`
      : null,
    pri.length ? plural(pri.length, "prioritario sin tomar", "prioritarios sin tomar") : null,
  ].filter(Boolean);
  const detalle = [
    ...val.slice(0, 1).map((x) => `${x.cama ?? x.nombre} · ${x.texto}`),
    ...pri
      .slice(0, val.length ? 0 : 1)
      .map((x) => `${x.cama ?? "Sin cama"} · ${x.texto} · sin tomar`),
    ...sol
      .slice(0, pri.length || val.length ? 1 : 2)
      .map((x) => `${x.cama ?? x.nombre} · ${x.texto} · hace ${horasDesde(x.desde, ahora)} h`),
  ].join(" · ");
  // «Ver y asignar» abre la lista de TODO lo atorado (no salta al primero): cada renglón con su
  // «Asignar» y su ficha (a1-ver-y-asignar).
  return {
    escalon: "atorado",
    rotulo: "Lo atorado",
    titulo: partes.join(" · "),
    detalle: detalle || null,
    boton: { texto: "Ver y asignar", destino: { tipo: "lista", clave: "atorado" } },
  };
}

/** «valoración», «VPO», «Rx de tórax»: minúscula al empezar, salvo siglas y abreviaturas. */
const enMinuscula = (t: string) =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2}/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;

/** «a, b y c». */
function enLista(xs: readonly string[]): string {
  const ys = xs.map(enMinuscula);
  return ys.length <= 1 ? (ys[0] ?? "") : `${ys.slice(0, -1).join(", ")} y ${ys[ys.length - 1]}`;
}

/**
 * Lo que necesita un paciente, en una frase llana para «Tus pacientes» del médico de base («A la
 * 220 le falta la valoración por otro servicio para programar»), con los mismos textos de los
 * pendientes (`textoPendiente`) y de los faltantes de «Les falta algo». Nunca la etiqueta cruda
 * del siguiente paso.
 */
export function fraseDeMiPaciente(p: PacienteParaAhora): string {
  const s = p.siguientePaso;
  const a = p.cama ? `A la ${p.cama}` : `A ${p.nombre}`;
  const el = p.cama ? `La ${p.cama}` : p.nombre;
  switch (s.accion) {
    case "programar":
      if (s.texto !== "Completar protocolo")
        return `${el} está lista para programar: espera la fecha`;
      return !p.faltaParaProgramar?.length
        ? `${a} le falta lo que se pidió para programar`
        : p.faltaParaProgramar.length === 1
          ? `${a} le falta ${enMinuscula(p.faltaParaProgramar[0])} para programar`
          : `${a} le faltan ${p.faltaParaProgramar.length} cosas para programar: ${p.faltaParaProgramar.map(enMinuscula).join("; ")}`;
    case "completar_protocolo":
      return p.faltaProtocolo.length
        ? `${a} le falta ${enLista(p.faltaProtocolo)}`
        : `${a} le falta completar el protocolo`;
    case "egresar":
      return `${el} puede egresar`;
    case "esperar_salida":
      // Alta demorada guardada (p20): no necesita nada de nadie; se dice por qué sigue.
      return `${el} no se ha ido: ${enMinuscula(s.texto.replace(/^En espera:\s*/, "") || "en espera")}`;
    case "marcar_salida":
      return `${a} le falta marcar su salida de quirófano`;
    case "actualizar_hoy":
      return `${a} le falta la actualización de hoy`;
    case "resolver_impedimento":
      return s.detalle
        ? `${el} aún no puede operarse: ${enMinuscula(s.detalle)}`
        : `${el} aún no puede operarse`;
    case "resolver_pendientes":
      return s.texto.startsWith("Resolver: ")
        ? `${a} le falta ${enMinuscula(s.texto.slice("Resolver: ".length))}`
        : `${el} tiene ${s.texto.replace(/^Resolver pendientes · /, "")} pendientes`;
    default:
      return `${el}: ${enMinuscula(s.texto)}`;
  }
}

/** «Tus pacientes»: los del médico de base y cuántos necesitan algo. */
export function misPacientes(pacientes: readonly PacienteParaAhora[], miId: string | null) {
  const mios = miId ? pacientes.filter((p) => p.tratanteId === miId) : [];
  const necesitan = mios.filter((p) => p.siguientePaso.accionable && !p.esperaFecha);
  return { mios, necesitan };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function tarjetaAhora(e: EntradaAhora): TarjetaAhora {
  // 1. Prioritario del jefe: gana a todo (decisión 5a: cambia la pantalla en el acto).
  if (e.prioritario) {
    return {
      escalon: "prioritario",
      rotulo: "Prioritarios del jefe",
      titulo: e.prioritario.texto,
      detalle: e.prioritario.cama,
      boton: {
        texto: e.prioritario.boton ?? "Voy yo",
        destino: { tipo: "ficha", estanciaId: e.prioritario.estanciaId },
      },
    };
  }
  // 2. Lo que dejé a medias.
  if (e.borrador) {
    return {
      escalon: "a_medias",
      rotulo: "Lo dejaste a medias",
      titulo: e.borrador.titulo,
      detalle: e.borrador.detalle || null,
      boton: {
        texto: "Continuar",
        destino: { tipo: "ruta", href: e.borrador.href, reanudar: e.borrador.reanudar ?? null },
      },
    };
  }
  // Jefe: asignar y dirigir; su tarjeta es lo atorado (después de lo que dejó a medias).
  if (e.rol === "jefe" && e.atorados !== undefined) {
    return tarjetaDelJefe(e.atorados, e.ahora ?? Date.now());
  }
  // Médico de base: sus pacientes.
  if (e.rol === "medico_base") {
    const { mios, necesitan } = misPacientes(e.pacientes, e.miId);
    if (mios.length === 0) {
      return {
        escalon: "al_corriente",
        rotulo: "Tus pacientes",
        titulo: "Hoy no tienes pacientes a tu cargo",
        detalle: null,
        boton: null,
      };
    }
    return {
      escalon: "mis_pacientes",
      rotulo: "Tus pacientes",
      titulo:
        necesitan.length === 0
          ? `${plural(mios.length, "paciente", "pacientes")} · al corriente`
          : `${plural(mios.length, "paciente", "pacientes")} · ${plural(necesitan.length, "necesita algo", "necesitan algo")}`,
      detalle:
        necesitan
          .slice(0, 3)
          .map((p) => fraseDeMiPaciente(p))
          .join(" · ") || null,
      boton: { texto: "Ver mis pacientes", destino: { tipo: "mis_pacientes" } },
    };
  }
  // 3. Entrega de guardia.
  const g = e.entrega;
  if (g?.porRecibir) {
    return {
      escalon: "entrega",
      rotulo: "Entrega de guardia",
      titulo: `La Guardia ${g.entrega} entregó el piso a las ${g.porRecibir.hora}`,
      detalle: `Guardia ${g.entrega} → Guardia ${g.recibe} · confirma que tu guardia lo recibió`,
      boton: { texto: "Recibido", destino: { tipo: "recibir", entregaId: g.porRecibir.entregaId } },
    };
  }
  const meToca = g && g.enVentana && !g.cerrada ? g.meToca : null;
  if (e.otraPorRecibir && meToca !== "entregar") {
    const { entregaId, titulo, detalle } = e.otraPorRecibir;
    return {
      escalon: "entrega",
      rotulo: "Entrega de guardia",
      titulo,
      detalle,
      boton: { texto: "Recibido", destino: { tipo: "recibir", entregaId } },
    };
  }
  if (g && meToca) {
    const hasta = g.limite ? ` · hasta las ${g.limite}` : "";
    return meToca === "entregar"
      ? {
          escalon: "entrega",
          rotulo: "Entrega de guardia",
          titulo: "Toca entregar la guardia",
          detalle: `Guardia ${g.entrega} → Guardia ${g.recibe} · la cierra tu guardia${hasta}`,
          boton: { texto: "Entregar guardia", destino: { tipo: "ruta", href: "/hoy/entrega" } },
        }
      : {
          escalon: "entrega",
          rotulo: "Entrega de guardia",
          titulo: "Tu guardia recibe el piso",
          detalle: `Guardia ${g.entrega} → Guardia ${g.recibe} · la cierra la Guardia ${g.entrega}${hasta}`,
          boton: { texto: "Ver la entrega", destino: { tipo: "ruta", href: "/hoy/entrega" } },
        };
  }
  // 4. Sugerencia: el modo pendientes (mismo cálculo que la pantalla del modo).
  const m = e.modo;
  const residente = e.rol === "residente";
  if (m?.enCurso && residente) {
    const { titulo, hechas, total } = m.enCurso;
    return {
      escalon: "sugerencia",
      rotulo: "Modo pendientes",
      titulo: `${titulo} · ${Math.min(total, hechas + 1)} de ${total}`,
      detalle: "Lo dejaste a medias: retomas donde ibas.",
      boton: { texto: "Volver al modo", destino: { tipo: "ruta", href: RUTA_MODO } },
    };
  }
  if (m?.propuesta) {
    const t = m.propuesta;
    return {
      escalon: "sugerencia",
      rotulo: "Ahora",
      titulo: t.titulo,
      detalle: [t.donde, t.razon].filter(Boolean).join(" · ") || null,
      boton: residente
        ? { texto: "Entrar a modo pendientes", destino: { tipo: "ruta", href: RUTA_MODO } }
        : { texto: "Empezar", destino: { tipo: "ficha", estanciaId: t.estanciaId } },
    };
  }
  // 5. Al corriente.
  return {
    escalon: "al_corriente",
    rotulo: "Ahora",
    titulo: "Piso al corriente",
    detalle: "Nadie tiene algo por hacer en este momento.",
    boton: null,
  };
}
