import { formatoTelefono } from "./formulario-personas";

/**
 * Lo que dice la pantalla de «Enviados» y de «Mandar código» según cómo le fue al envío
 * (maqueta acceso-telegram.html, secciones 1A, 1B, 4A y 5). Puro: lo usan las pantallas y las
 * pruebas. Los estados son los de envio-codigos.ts (EstadoEnvioCodigo) más 'compartido' («Sí, ya
 * lo envié»).
 */
export type EstadoEntrega =
  | "pendiente"
  | "entregado"
  | "sin_telegram"
  | "fallo"
  | "sin_saldo"
  | "no_configurado"
  | "sin_telefono"
  | "telefono_sin_leer"
  | "no_pedido"
  | "compartido";

export interface Entrega {
  personaId: string;
  nombre: string;
  estado: EstadoEntrega;
  /** Cuándo cambió por última vez (para «Por Telegram · 10:42»). */
  en: string;
  /** Los 10 números que se escribieron en el formulario, si se conocen. */
  telefono: string | null;
  /**
   * «···· 0177» cuando no se conocen los 10 números (al entregar códigos a quienes ya estaban en la
   * lista, el servidor solo da el tapado).
   */
  telefonoTapado?: string | null;
}

const TELEFONO_SIN_LEER = "No se pudo leer su teléfono. Vuelve a intentarlo.";

/** Entregado: llegó por Telegram o quien lo agregó dice que ya lo compartió. */
export function estaEntregado(estado: EstadoEntrega): boolean {
  return estado === "entregado" || estado === "compartido";
}

/**
 * El renglón gris bajo el nombre: en «Entregados», «Por Telegram · 10:42» o «Lo compartiste tú ·
 * 10:45»; en «Faltan por entregar», el motivo («Ese número no tiene Telegram», «Sin teléfono»…) o,
 * si no hubo intento, su teléfono («999 555 0101»).
 */
export function detalleDeEntrega(
  e: Pick<Entrega, "estado" | "telefono" | "telefonoTapado">,
  hora: string,
): string {
  switch (e.estado) {
    case "entregado":
      return `Por Telegram ·\u00a0${hora}`;
    case "compartido":
      return `Lo compartiste tú ·\u00a0${hora}`;
    case "pendiente":
      return "Por Telegram · esperando que llegue";
    case "sin_telegram":
      return "Ese número no tiene Telegram";
    case "sin_telefono":
      return "Sin teléfono";
    case "telefono_sin_leer":
      return TELEFONO_SIN_LEER;
    case "fallo":
    case "sin_saldo":
    case "no_configurado":
    case "no_pedido":
      return e.telefono
        ? formatoTelefono(e.telefono)
        : e.telefonoTapado
          ? e.telefonoTapado
          : "Sin teléfono";
  }
}

/** ¿«Intentar de nuevo por Telegram» sirve para ese envío? */
export function sePuedeReintentar(estado: EstadoEntrega): boolean {
  return estado === "fallo" || estado === "telefono_sin_leer";
}

export interface ResumenEntregas {
  /** «5 personas agregadas». */
  titulo: string;
  /** «2 códigos entregados por Telegram. 3 faltan por entregar.» */
  detalle: string;
  /** Verde (✓) o naranja (no se pudo mandar nada por Telegram). */
  tono: "verde" | "naranja";
  /** Telegram no respondió o no se leyó un teléfono: ofrecer «Intentar de nuevo por Telegram». */
  reintentar: boolean;
  /** Se acabó el saldo. */
  sinSaldo: boolean;
  entregados: number;
  faltan: number;
}

function personas(n: number): string {
  return `${n} ${n === 1 ? "persona" : "personas"}`;
}

/**
 * Encabezado de «Enviados» (1A) y de «Cuando Telegram no responde» (1B). Con `nuevos` (botón
 * «Entregar códigos a los N que faltan»), el título cuenta códigos nuevos en lugar de personas
 * agregadas.
 */
export function resumenEntregas(
  lista: readonly Pick<Entrega, "estado">[],
  opciones: { nuevos?: boolean } = {},
): ResumenEntregas {
  const porTelegram = lista.filter((e) => e.estado === "entregado").length;
  const entregados = lista.filter((e) => estaEntregado(e.estado)).length;
  const faltan = lista.length - entregados;
  const reintentar = lista.some((e) => sePuedeReintentar(e.estado));
  const sinSaldo = lista.some((e) => e.estado === "sin_saldo");
  const fallaTodo =
    entregados === 0 &&
    lista.some((e) => e.estado === "fallo" || e.estado === "sin_saldo") &&
    !lista.some((e) => e.estado === "pendiente");
  const titulo = opciones.nuevos
    ? `${lista.length} ${lista.length === 1 ? "código nuevo" : "códigos nuevos"}`
    : `${personas(lista.length)} ${lista.length === 1 ? "agregada" : "agregadas"}`;
  let detalle: string;
  if (fallaTodo) detalle = "No pudimos enviar los códigos por Telegram.";
  else if (entregados === 0) detalle = "Ningún código se ha entregado todavía.";
  else {
    const partes = [
      porTelegram
        ? `${porTelegram} ${porTelegram === 1 ? "código entregado" : "códigos entregados"} por Telegram.`
        : null,
      entregados > porTelegram
        ? `${entregados - porTelegram} ${entregados - porTelegram === 1 ? "lo compartiste" : "los compartiste"} tú.`
        : null,
      faltan ? `${faltan} ${faltan === 1 ? "falta" : "faltan"} por entregar.` : null,
    ];
    detalle = partes.filter(Boolean).join(" ");
  }
  return {
    titulo,
    detalle,
    tono: fallaTodo ? "naranja" : "verde",
    reintentar,
    sinSaldo,
    entregados,
    faltan,
  };
}

/** Por qué se muestra el código en «Mandar código» (maqueta 4A, «Sin Telegram»). */
export function porQueSeMuestra(estado: EstadoEntrega): string {
  switch (estado) {
    case "sin_telegram":
      return "Ese número no tiene Telegram.";
    case "sin_telefono":
      return "No tiene teléfono guardado.";
    case "telefono_sin_leer":
      return TELEFONO_SIN_LEER;
    case "sin_saldo":
      return "Se acabó el saldo para enviar por Telegram.";
    case "no_configurado":
    case "no_pedido":
      return "Compártelo tú o díctaselo.";
    default:
      return "No se pudo entregar por Telegram.";
  }
}
