import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { crearAlmacenPg, crearPool } from "../src/almacen-pg.js";
import { crearListaBlanca } from "../src/lista-blanca.js";
import { registroMudo } from "../src/registro.js";
import { escucharTelegram, interpretarTexto, manejarActualizacion, RESPUESTAS, type ManejadorPacientes } from "../src/telegram-entrada.js";
import type { ClienteTelegram, RespuestaTelegram } from "../src/transportes/telegram.js";
import { conAdmin, limpiarYSembrar, MEDICO, URL_WORKER } from "./ayudas.js";

const pool = crearPool(URL_WORKER, crearListaBlanca("localhost"));
const almacen = crearAlmacenPg(pool);
afterAll(() => pool.end());
beforeEach(() => limpiarYSembrar());

/** Cliente falso: guarda lo que el bot respondería y entrega actualizaciones en cola. */
function clienteFalso(colas: unknown[][] = []) {
  const respuestas: { chat_id: number; text: string }[] = [];
  const cliente: ClienteTelegram = {
    async llamar<T>(metodo: string, cuerpo: Record<string, unknown>): Promise<RespuestaTelegram<T>> {
      if (metodo === "sendMessage") respuestas.push(cuerpo as { chat_id: number; text: string });
      if (metodo === "getUpdates") {
        const lote = colas.shift();
        if (!lote) await new Promise((r) => setTimeout(r, 50));
        return { status: 200, ok: true, result: (lote ?? []) as T };
      }
      return { status: 200, ok: true };
    },
  };
  return { cliente, respuestas };
}

const msj = (update_id: number, chatId: number, text: string, type = "private") => ({
  update_id, message: { chat: { id: chatId, type }, text },
});

async function codigo(): Promise<string> {
  return conAdmin(async (c) => (await c.query<{ k: string }>("select app.generar_codigo_vinculo_telegram($1) as k", [MEDICO])).rows[0]!.k);
}

describe("interpretar comandos", () => {
  it.each([
    ["/start ABCDEFGH23", { tipo: "start", codigo: "ABCDEFGH23" }],
    ["/start@GestorBot ABCDEFGH23", { tipo: "start", codigo: "ABCDEFGH23" }],
    ["  /start   abc123xyz ", { tipo: "start", codigo: "abc123xyz" }],
    ["/start", { tipo: "start", codigo: null }],
    ["/start <script>", { tipo: "start", codigo: null }],
    ["/ayuda", { tipo: "ayuda" }],
    ["Mi afiliación es 1234 y mi CURP…", { tipo: "otro" }],
  ])("%s", (texto, esperado) => {
    expect(interpretarTexto(texto)).toEqual(esperado);
  });
});

describe("vinculación de personal por /start <código>", () => {
  it("vincula, responde y es de un solo uso", async () => {
    const { cliente, respuestas } = clienteFalso();
    const k = await codigo();
    expect(await manejarActualizacion({ cliente, almacen, registro: registroMudo }, msj(1, 8880001, `/start ${k}`))).toBe(RESPUESTAS.vinculado);
    expect(respuestas).toEqual([{ chat_id: 8880001, text: RESPUESTAS.vinculado }]);
    // El mismo /start reentregado por Telegram tras un reinicio
    expect(await manejarActualizacion({ cliente, almacen, registro: registroMudo }, msj(2, 8880001, `/start ${k}`))).toBe(RESPUESTAS.ya_vinculado);
    // Otro chat con el mismo código
    expect(await manejarActualizacion({ cliente, almacen, registro: registroMudo }, msj(3, 8880002, `/start ${k}`))).toBe(RESPUESTAS.codigo_invalido);

    const filas = await conAdmin(async (c) => (await c.query("select chat_id, personal_id, revocado_en from public.telegram_vinculos")).rows);
    expect(filas).toEqual([{ chat_id: "8880001", personal_id: MEDICO, revocado_en: null }]);
  });

  it("no guarda el texto de quien escribe y responde neutro (punto de extensión de pacientes)", async () => {
    const { cliente, respuestas } = clienteFalso();
    const texto = "Afiliación 1234567890 CURP XEXX010101HNEXXXA4";
    expect(await manejarActualizacion({ cliente, almacen, registro: registroMudo }, msj(1, 8880003, texto))).toBe(RESPUESTAS.neutro);
    expect(respuestas[0]!.text).toBe(RESPUESTAS.neutro);
    const entrantes = await conAdmin(async (c) => (await c.query("select to_jsonb(e) as fila from public.telegram_entrantes e")).rows);
    expect(entrantes).toHaveLength(1);
    expect(JSON.stringify(entrantes)).not.toContain("1234567890");
    expect(JSON.stringify(entrantes)).not.toContain("XEXX");
    expect(entrantes[0].fila).toMatchObject({ comando: "otro", resultado: "respuesta_neutra" });
  });

  it("el manejador de pacientes es reemplazable", async () => {
    const { cliente, respuestas } = clienteFalso();
    const pacientes: ManejadorPacientes = { manejar: async () => "respuesta del manejador" };
    await manejarActualizacion({ cliente, almacen, registro: registroMudo, pacientes }, msj(1, 8880004, "hola"));
    expect(respuestas[0]!.text).toBe("respuesta del manejador");
  });

  it("ignora grupos y mensajes sin texto", async () => {
    const { cliente, respuestas } = clienteFalso();
    expect(await manejarActualizacion({ cliente, almacen, registro: registroMudo }, msj(1, -100, "/start X", "group"))).toBeNull();
    expect(await manejarActualizacion({ cliente, almacen, registro: registroMudo }, { update_id: 2, message: { chat: { id: 5, type: "private" } } })).toBeNull();
    expect(respuestas).toHaveLength(0);
  });

  it("el bucle de long polling procesa y avanza el offset hasta que se apaga", async () => {
    const k = await codigo();
    const { cliente, respuestas } = clienteFalso([[msj(10, 8880005, "/start"), msj(11, 8880005, `/start ${k}`)]]);
    const offsets: number[] = [];
    const original = cliente.llamar.bind(cliente);
    cliente.llamar = (async (metodo: string, cuerpo: Record<string, unknown>, senal?: AbortSignal) => {
      if (metodo === "getUpdates") offsets.push(cuerpo.offset as number);
      return original(metodo, cuerpo, senal);
    }) as ClienteTelegram["llamar"];
    const control = new AbortController();
    const escucha = escucharTelegram({ cliente, almacen, registro: registroMudo }, control.signal);
    // Se apaga cuando ya volvió a preguntar, tarde lo que tarde la base; con un plazo fijo, a veces se apagaba antes.
    try {
      await vi.waitFor(() => expect(offsets.length).toBeGreaterThan(1), { timeout: 15_000 });
    } finally {
      control.abort();
      await escucha;
    }
    expect(respuestas.map((r) => r.text)).toEqual([RESPUESTAS.bienvenida, RESPUESTAS.vinculado]);
    expect(offsets[0]).toBe(0);
    expect(offsets[1]).toBe(12);
  });
});
