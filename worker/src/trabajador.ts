import { crearPool, crearAlmacenPg } from "./almacen-pg.js";
import type { Config } from "./config.js";
import { despacharLote } from "./despachador.js";
import { crearFetchSeguro, crearListaBlanca, instalarCandadoGlobal, type Fetch } from "./lista-blanca.js";
import { codigoDeError, type Registro } from "./registro.js";
import { dormir, escucharTelegram } from "./telegram-entrada.js";
import { crearTransporteCorreo } from "./transportes/correo.js";
import { crearTransporteSimulado } from "./transportes/simulado.js";
import { crearClienteTelegram, crearTransporteTelegram } from "./transportes/telegram.js";
import type { Almacen, Canal, Transporte } from "./tipos.js";

export function elegirTransportes(c: Config, fetchSeguro: Fetch, registro: Registro): Record<Canal, Transporte> {
  const telegram = !c.simulado && c.telegramToken
    ? crearTransporteTelegram(crearClienteTelegram(c.telegramToken, fetchSeguro))
    : crearTransporteSimulado("telegram", registro);
  const correo = !c.simulado && c.resendClave && c.correoRemitente
    ? crearTransporteCorreo({ claveApi: c.resendClave, remitente: c.correoRemitente, fetchSeguro })
    : crearTransporteSimulado("correo", registro);
  return { telegram, correo };
}

/** Bucle del outbox hasta que se aborte la señal. Termina el lote en curso antes de salir. */
export async function bucleOutbox(
  almacen: Almacen,
  transportes: Record<Canal, Transporte>,
  c: Pick<Config, "lote" | "intervaloMs">,
  registro: Registro,
  senal: AbortSignal,
): Promise<void> {
  while (!senal.aborted) {
    let lleno = false;
    try {
      const d = await despacharLote(almacen, transportes, c.lote, registro);
      if (d.tomados > 0) registro("info", "lote", { cantidad: d.tomados, resultado: `enviados=${d.enviados} reintentos=${d.reintentos} fallidos=${d.fallidos}` });
      lleno = d.tomados === c.lote; // probablemente hay más: sin pausa
    } catch (e) {
      registro("error", "ciclo_outbox", { error: codigoDeError(e) });
    }
    if (!lleno) await dormir(c.intervaloMs, senal);
  }
}

/** Arranca todo y devuelve una función de apagado limpio. */
export function iniciarTrabajador(c: Config, registro: Registro): { apagar: () => Promise<void>; terminado: Promise<void> } {
  const lista = crearListaBlanca(c.hostBaseDatos);
  instalarCandadoGlobal(lista);
  const fetchSeguro = crearFetchSeguro(lista);
  const pool = crearPool(c.urlBaseDatos, lista);
  const almacen = crearAlmacenPg(pool);
  const transportes = elegirTransportes(c, fetchSeguro, registro);
  const control = new AbortController();

  registro("info", "inicio", {
    modo: `telegram=${transportes.telegram.nombre} correo=${transportes.correo.nombre}`,
    hosts: lista.hosts.slice(0, 2), // el host de la base no se registra
  });

  const tareas: Promise<void>[] = [bucleOutbox(almacen, transportes, c, registro, control.signal)];
  if (c.recibirTelegram && c.telegramToken && !c.simulado) {
    const cliente = crearClienteTelegram(c.telegramToken, fetchSeguro);
    tareas.push(escucharTelegram({ cliente, almacen, registro }, control.signal));
  }
  const terminado = Promise.all(tareas).then(() => undefined);
  let apagado: Promise<void> | null = null;

  return {
    terminado,
    apagar() {
      apagado ??= (async () => {
        control.abort();
        await terminado.catch(() => {});
        await pool.end();
        registro("info", "apagado");
      })();
      return apagado;
    },
  };
}
