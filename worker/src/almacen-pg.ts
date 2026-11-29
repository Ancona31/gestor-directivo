import pg from "pg";
import type { ListaBlanca } from "./lista-blanca.js";
import type { Almacen, MensajeTomado, ResultadoVinculo } from "./tipos.js";

/**
 * Conexión a la base con el rol del worker (miembro de trabajador_mensajes). Solo llama
 * funciones de app.*: el rol no tiene permiso sobre ninguna tabla.
 */
export function crearPool(urlBaseDatos: string, lista: ListaBlanca): pg.Pool {
  const host = new URL(urlBaseDatos).hostname;
  lista.verificarHostBaseDatos(host);
  const pool = new pg.Pool({
    connectionString: urlBaseDatos,
    max: 3,
    application_name: "gestor-worker",
    // Nada de consultas colgadas: si la base no responde, el ciclo falla y reintenta.
    statement_timeout: 15_000,
    connectionTimeoutMillis: 10_000,
  });
  // Un error de una conexión ociosa no debe tumbar el proceso; el siguiente ciclo reconecta.
  pool.on("error", () => {});
  return pool;
}

export function crearAlmacenPg(pool: pg.Pool): Almacen {
  return {
    async tomarMensajes(lote) {
      const r = await pool.query<MensajeTomado>(
        "select id, toma_id, canal, destino, asunto, texto, intentos from app.tomar_mensajes($1)",
        [lote],
      );
      return r.rows;
    },
    async marcarEnviado(id, tomaId) {
      const r = await pool.query<{ ok: boolean }>("select app.marcar_enviado($1, $2) as ok", [id, tomaId]);
      return r.rows[0]?.ok === true;
    },
    async marcarFallido(id, error, tomaId, definitivo) {
      const r = await pool.query<{ estado: string | null }>(
        "select app.marcar_fallido($1, $2, $3, $4)::text as estado",
        [id, error, tomaId, definitivo],
      );
      return r.rows[0]?.estado ?? null;
    },
    async vincularPersonal(chatId, codigo) {
      const r = await pool.query<{ r: ResultadoVinculo }>(
        "select app.vincular_telegram_personal($1, $2) as r",
        [chatId, codigo],
      );
      return r.rows[0]!.r;
    },
    async registrarEntrante(chatId, comando, resultado) {
      await pool.query("select app.registrar_entrante_telegram($1, $2, $3)", [chatId, comando, resultado]);
    },
  };
}
