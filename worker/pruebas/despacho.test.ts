import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearAlmacenPg, crearPool } from "../src/almacen-pg.js";
import { despacharLote } from "../src/despachador.js";
import { crearFetchSeguro, crearListaBlanca } from "../src/lista-blanca.js";
import { crearRegistro } from "../src/registro.js";
import { bucleOutbox } from "../src/trabajador.js";
import { crearTransporteSimulado } from "../src/transportes/simulado.js";
import { crearClienteTelegram, crearTransporteTelegram } from "../src/transportes/telegram.js";
import { CHAT, encolar, estadoDe, limpiarYSembrar, URL_WORKER, vencerEspera, vincularChatDirecto } from "./ayudas.js";

// Todo contra el Postgres local, conectado con el rol del worker (sin acceso a tablas).
const lista = crearListaBlanca("localhost");
const pool = crearPool(URL_WORKER, lista);
const almacen = crearAlmacenPg(pool);
const lineas: string[] = [];
const registro = crearRegistro((l) => lineas.push(l));

function transportes() {
  return { telegram: crearTransporteSimulado("telegram"), correo: crearTransporteSimulado("correo") };
}

afterAll(() => pool.end());
beforeEach(async () => {
  lineas.length = 0;
  await limpiarYSembrar();
});

describe("despacho del outbox (transporte simulado + Postgres local)", () => {
  it("envío feliz: telegram al chat vinculado y correo a su dirección, con el texto de la plantilla", async () => {
    await vincularChatDirecto();
    const a = await encolar("F-1");
    const b = await encolar("F-2", "correo");
    const t = transportes();

    const d = await despacharLote(almacen, t, 10, registro);

    expect(d).toEqual({ tomados: 2, enviados: 2, reintentos: 0, fallidos: 0 });
    expect(t.telegram.enviados).toHaveLength(1);
    expect(t.telegram.enviados[0]).toMatchObject({ id: a, destino: String(CHAT), texto: "Mensaje de prueba del Gestor Directivo. Folio F-1." });
    expect(t.correo.enviados[0]).toMatchObject({ id: b, destino: "ventas@proveedor.example.org", asunto: "Mensaje de prueba" });
    expect((await estadoDe(a)).estado).toBe("enviado");
    expect((await estadoDe(b)).estado).toBe("enviado");
    // Un segundo ciclo no reenvía nada.
    expect((await despacharLote(almacen, t, 10, registro)).tomados).toBe(0);
  });

  it("reintento: un fallo pasajero deja el mensaje pendiente con espera, y el siguiente intento lo envía", async () => {
    await vincularChatDirecto();
    const id = await encolar("R-1");
    const t = transportes();
    t.telegram.responder = () => ({ ok: false, error: "telegram_http_502", definitivo: false });

    expect(await despacharLote(almacen, t, 10, registro)).toMatchObject({ tomados: 1, reintentos: 1 });
    const e = await estadoDe(id);
    expect(e).toMatchObject({ estado: "pendiente", intentos: 1, error: "telegram_http_502" });
    expect(e.espera_s).toBeGreaterThanOrEqual(55); // 1 minuto
    expect((await despacharLote(almacen, t, 10, registro)).tomados).toBe(0); // respeta la espera

    await vencerEspera(id);
    t.telegram.responder = () => ({ ok: true });
    expect(await despacharLote(almacen, t, 10, registro)).toMatchObject({ tomados: 1, enviados: 1 });
    expect(await estadoDe(id)).toMatchObject({ estado: "enviado", intentos: 2, error: null });
  });

  it("tope de intentos: tras 5 fallos queda 'fallido' y no se vuelve a tomar; la espera crece", async () => {
    await vincularChatDirecto();
    const id = await encolar("T-1");
    const t = transportes();
    t.telegram.responder = () => ({ ok: false, error: "telegram_http_500", definitivo: false });
    const esperas: number[] = [];

    for (let i = 1; i <= 5; i++) {
      await despacharLote(almacen, t, 10, registro);
      const e = await estadoDe(id);
      expect(e.intentos).toBe(i);
      expect(e.estado).toBe(i < 5 ? "pendiente" : "fallido");
      esperas.push(e.espera_s);
      await vencerEspera(id);
    }
    expect(esperas.slice(0, 4)).toEqual([60, 120, 240, 480]);
    expect((await despacharLote(almacen, t, 10, registro)).tomados).toBe(0);
  });

  it("fallo definitivo (p. ej. el usuario bloqueó al bot): 'fallido' al primer intento", async () => {
    await vincularChatDirecto();
    const id = await encolar("D-1");
    const t = transportes();
    t.telegram.responder = () => ({ ok: false, error: "telegram_http_403", definitivo: true });
    expect(await despacharLote(almacen, t, 10, registro)).toMatchObject({ fallidos: 1 });
    expect(await estadoDe(id)).toMatchObject({ estado: "fallido", intentos: 1 });
  });

  it("una excepción del transporte se trata como fallo reintentable y no detiene el lote", async () => {
    await vincularChatDirecto();
    const a = await encolar("E-1");
    const b = await encolar("E-2");
    const t = transportes();
    let n = 0;
    t.telegram.responder = () => {
      if (n++ === 0) throw new TypeError("se cayó");
      return { ok: true };
    };
    expect(await despacharLote(almacen, t, 10, registro)).toMatchObject({ tomados: 2, enviados: 1, reintentos: 1 });
    const estados = [await estadoDe(a), await estadoDe(b)].map((e) => e.estado).sort();
    expect(estados).toEqual(["enviado", "pendiente"]);
    expect([await estadoDe(a), await estadoDe(b)].find((e) => e.estado === "pendiente")!.error).toBe("TypeError");
  });

  it("lista blanca: un transporte desviado a otro host no sale; el mensaje queda 'fallido' definitivo", async () => {
    await vincularChatDirecto();
    const id = await encolar("L-1");
    let llamadasRed = 0;
    const fetchSeguro = crearFetchSeguro(lista, async () => { llamadasRed++; return new Response("{}"); });
    const desviado: typeof fetch = (_u, init) => fetchSeguro("https://example.com/bot/sendMessage", init);
    const t = { telegram: crearTransporteTelegram(crearClienteTelegram("T", desviado)), correo: crearTransporteSimulado("correo") };

    expect(await despacharLote(almacen, t, 10, registro)).toMatchObject({ fallidos: 1 });
    expect(llamadasRed).toBe(0);
    expect(await estadoDe(id)).toMatchObject({ estado: "fallido", error: "destino_no_permitido" });
    expect(lineas.some((l) => l.includes('"destino_bloqueado"'))).toBe(true);
  });

  it("sin chat vinculado el mensaje no llega al transporte (sin_destino)", async () => {
    const id = await encolar("S-1");
    const t = transportes();
    expect((await despacharLote(almacen, t, 10, registro)).tomados).toBe(0);
    expect(await estadoDe(id)).toMatchObject({ estado: "pendiente", intentos: 1, error: "sin_destino" });
  });

  it("los logs no llevan destinos ni textos", async () => {
    await vincularChatDirecto();
    await encolar("P-1");
    await encolar("P-2", "correo");
    const t = { telegram: crearTransporteSimulado("telegram", registro), correo: crearTransporteSimulado("correo", registro) };
    t.correo.responder = () => ({ ok: false, error: "resend_http_500", definitivo: false });
    // Un ciclo del bucle real, detenido en cuanto termina el primer lote.
    const control = new AbortController();
    const despacho = bucleOutbox(almacen, t, { lote: 10, intervaloMs: 60_000 }, registro, control.signal);
    await new Promise((r) => setTimeout(r, 300));
    control.abort();
    await despacho;
    expect(t.telegram.enviados).toHaveLength(1);
    const todo = lineas.join("\n");
    expect(todo).toContain('"envio_fallido"');
    expect(todo).toContain('"lote"');
    expect(lineas.length).toBeGreaterThan(0);
    expect(todo).not.toContain(String(CHAT));
    expect(todo).not.toContain("proveedor.example.org");
    expect(todo).not.toContain("Mensaje de prueba");
    expect(todo).not.toContain("Folio");
  });

  it("dos workers en paralelo no envían el mismo mensaje", async () => {
    await vincularChatDirecto();
    const ids = await Promise.all(Array.from({ length: 30 }, (_, i) => encolar(`C-${i}`)));
    const otroPool = crearPool(URL_WORKER, lista);
    const otro = crearAlmacenPg(otroPool);
    const t1 = transportes();
    const t2 = transportes();
    // Envío lento para que los dos lotes estén en vuelo al mismo tiempo.
    const lento = (t: ReturnType<typeof transportes>) => {
      const enviar = t.telegram.enviar;
      t.telegram.enviar = async (m) => { await new Promise((r) => setTimeout(r, 20)); return enviar(m); };
    };
    lento(t1); lento(t2);
    try {
      for (let ronda = 0; ronda < 4; ronda++) {
        await Promise.all([despacharLote(almacen, t1, 5, registro), despacharLote(otro, t2, 5, registro)]);
      }
    } finally {
      await otroPool.end();
    }
    const enviados = [...t1.telegram.enviados, ...t2.telegram.enviados].map((m) => m.id);
    expect(new Set(enviados).size).toBe(enviados.length);
    expect(enviados.length).toBe(30);
    expect(new Set(enviados)).toEqual(new Set(ids));
    expect(t1.telegram.enviados.length).toBeGreaterThan(0);
    expect(t2.telegram.enviados.length).toBeGreaterThan(0);
  });
});
