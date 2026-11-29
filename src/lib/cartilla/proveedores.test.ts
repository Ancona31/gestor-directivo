import { describe, expect, it, vi } from "vitest";
import { validarLecturaCruda } from "./esquema";
import { crearLectorFalso, lecturaFalsa } from "./falso";
import { crearLectorGemini, cuerpoGemini, lecturaDeRespuestaGemini } from "./gemini";
import { ErrorLector, fotoDeBytes, mimeDeBytes, type FotoCartilla } from "./proveedor";

const JPEG = new Uint8Array(4096).fill(7);
JPEG.set([0xff, 0xd8, 0xff], 0);
const FOTO: FotoCartilla = { bytes: JPEG, mime: "image/jpeg" };

function respuestaGemini(texto: string, finishReason = "STOP") {
  return { candidates: [{ finishReason, content: { parts: [{ text: texto }] } }] };
}

function fetchFalso(...respuestas: (Response | Error)[]) {
  const llamadas: RequestInit[] = [];
  const f = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    llamadas.push(init!);
    const r = respuestas.shift();
    if (!r) throw new Error("sin más respuestas");
    if (r instanceof Error) throw r;
    return r;
  });
  return { f: f as unknown as typeof fetch, llamadas };
}

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

describe("foto", () => {
  it("tipo real por los primeros bytes y tope de tamaño", () => {
    expect(mimeDeBytes(JPEG)).toBe("image/jpeg");
    expect(mimeDeBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      "image/png",
    );
    expect(() => fotoDeBytes(new Uint8Array(4096))).toThrow(ErrorLector);
    expect(() => fotoDeBytes(new Uint8Array(10))).toThrow(/vacía o pesa/);
  });
});

describe("esquema", () => {
  it("acepta la lectura falsa y rechaza claves de más, enumeraciones raras y textos largos", () => {
    const buena = lecturaFalsa("limpia");
    expect(validarLecturaCruda(buena)).toEqual(buena);
    expect(validarLecturaCruda({ ...buena, extra: 1 })).toBeNull();
    const mala = structuredClone(buena) as unknown as { renglones: { nss: { estado: string } } };
    mala.renglones.nss.estado = "quizá";
    expect(validarLecturaCruda(mala)).toBeNull();
    const larga = structuredClone(buena);
    larga.renglones.nombres.texto = "A".repeat(81);
    expect(validarLecturaCruda(larga)).toBeNull();
    const salto = structuredClone(buena);
    salto.renglones.nombres.texto = "PACIENTE\nOTRO";
    expect(validarLecturaCruda(salto)).toBeNull();
  });
});

describe("proveedor Gemini (sin probar contra el servicio real)", () => {
  it("arma la petición: foto en línea, salida JSON con esquema, clave en cabecera", async () => {
    const { f, llamadas } = fetchFalso(
      json(respuestaGemini(JSON.stringify(lecturaFalsa("limpia")))),
    );
    const lector = crearLectorGemini({ clave: "clave-de-prueba", fetch: f });
    const lectura = await lector.leer(FOTO);
    expect(lectura.renglones.nss.texto).toBe("9900000012 - 7");
    const url = String((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
    expect(url).toMatch(/\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
    expect(url).not.toContain("clave-de-prueba");
    expect((llamadas[0].headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "clave-de-prueba",
    );
    const cuerpo = cuerpoGemini(FOTO);
    expect(cuerpo.contents[0].parts[0]).toMatchObject({ inlineData: { mimeType: "image/jpeg" } });
    expect(cuerpo.generationConfig.responseMimeType).toBe("application/json");
  });

  it("reintenta una sola vez ante falla transitoria", async () => {
    const { f } = fetchFalso(
      new Response("x", { status: 503 }),
      json(respuestaGemini(JSON.stringify(lecturaFalsa("limpia")))),
    );
    const lector = crearLectorGemini({ clave: "k", fetch: f, msAntesDeReintentar: 0 });
    await expect(lector.leer(FOTO)).resolves.toBeTruthy();
    const { f: f2 } = fetchFalso(
      new Response("x", { status: 503 }),
      new Response("x", { status: 503 }),
    );
    const lector2 = crearLectorGemini({ clave: "k", fetch: f2, msAntesDeReintentar: 0 });
    await expect(lector2.leer(FOTO)).rejects.toMatchObject({ codigo: "servicio" });
    expect((f2 as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
  });

  it("no reintenta una clave rechazada; tiempo agotado y cuota tipados", async () => {
    const { f } = fetchFalso(new Response("detalle con datos", { status: 403 }));
    const e = await crearLectorGemini({ clave: "k", fetch: f })
      .leer(FOTO)
      .catch((x) => x);
    expect(e).toMatchObject({ codigo: "servicio", reintentable: false });
    expect(String(e.message)).not.toContain("detalle");

    const lento = (async (_u: unknown, init?: RequestInit) =>
      new Promise((_r, rechazar) =>
        init?.signal?.addEventListener("abort", () =>
          rechazar(new DOMException("x", "AbortError")),
        ),
      )) as unknown as typeof fetch;
    await expect(
      crearLectorGemini({
        clave: "k",
        fetch: lento,
        msPorIntento: 20,
        msAntesDeReintentar: 0,
      }).leer(FOTO),
    ).rejects.toMatchObject({ codigo: "tiempo_agotado" });

    const { f: f429 } = fetchFalso(
      new Response("", { status: 429 }),
      new Response("", { status: 429 }),
    );
    await expect(
      crearLectorGemini({ clave: "k", fetch: f429, msAntesDeReintentar: 0 }).leer(FOTO),
    ).rejects.toMatchObject({ codigo: "cuota" });
  });

  it("respuesta bloqueada, incompleta o fuera de esquema", () => {
    expect(() => lecturaDeRespuestaGemini({ promptFeedback: { blockReason: "SAFETY" } })).toThrow(
      expect.objectContaining({ codigo: "bloqueado" }),
    );
    expect(() => lecturaDeRespuestaGemini(respuestaGemini("{}", "SPII"))).toThrow(
      expect.objectContaining({ codigo: "bloqueado" }),
    );
    expect(() => lecturaDeRespuestaGemini(respuestaGemini("{", "MAX_TOKENS"))).toThrow(
      expect.objectContaining({ codigo: "respuesta_invalida" }),
    );
    expect(() => lecturaDeRespuestaGemini(respuestaGemini('{"es_cartilla":true}'))).toThrow(
      expect.objectContaining({ codigo: "respuesta_invalida" }),
    );
  });

  it("ignora las partes de pensamiento", () => {
    const r = {
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { text: "pensando…", thought: true },
              { text: JSON.stringify(lecturaFalsa("limpia")) },
            ],
          },
        },
      ],
    };
    expect(lecturaDeRespuestaGemini(r).es_cartilla).toBe(true);
  });
});

describe("proveedor falso", () => {
  it("respeta la cancelación", async () => {
    const control = new AbortController();
    const promesa = crearLectorFalso({ demoraMs: 1000 }).leer(FOTO, { senal: control.signal });
    control.abort(new Error("cancelado"));
    await expect(promesa).rejects.toThrow("cancelado");
  });
});
