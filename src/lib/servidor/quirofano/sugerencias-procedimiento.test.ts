import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { validarCodigos } from "@/lib/datos/quirofano/procedimientos";
import type { FilaCie9 } from "@/lib/dominio/quirofano/procedimientos-quirurgicos";
import { catalogoCie9DeLaMigracion } from "@/lib/dominio/quirofano/pruebas-catalogo-cie9";
import {
  consultaConfigurada,
  crearConsultaClaude,
  MAX_TEXTO_ENVIADO,
  MODELO_SUGERENCIAS,
  sugerirProcedimientos,
  textoParaEnviar,
  type DependenciasSugerencias,
} from "./sugerencias-procedimiento";

// Nunca se llama a la API real: todo pasa por un fetch simulado.
const catalogo = catalogoCie9DeLaMigracion();

/** Un cliente de Supabase de mentira que solo sabe leer cat_cie9 (del archivo de la migración). */
const clienteCatalogo = {
  from: () => ({
    select: () => ({
      in: async (_col: string, codigos: string[]) => ({
        data: codigos.flatMap((c) => (catalogo.has(c) ? [catalogo.get(c)!] : [])),
        error: null,
      }),
    }),
  }),
} as unknown as ClienteSupabase;

const candidatos: FilaCie9[] = ["79.32", "79.12", "78.13"].map((c) => catalogo.get(c)!);

function respuestaApi(texto: string, stop_reason = "end_turn") {
  return new Response(
    JSON.stringify({
      id: "msg_prueba",
      type: "message",
      role: "assistant",
      model: MODELO_SUGERENCIAS,
      content: [{ type: "text", text: texto }],
      stop_reason,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function fetchSimulado(responder: () => Response) {
  const llamadas: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return responder();
  }) as typeof globalThis.fetch;
  return { f, llamadas };
}

describe("lo que viaja a la API", () => {
  it("solo el texto: recortado, sin cifras largas (NSS) ni fechas", () => {
    expect(textoParaEnviar("  RAFI radio 12345678901 del 03/12/2026  ")).toBe("RAFI radio del");
    expect(textoParaEnviar("x".repeat(500))).toHaveLength(MAX_TEXTO_ENVIADO);
    // Los niveles vertebrales no son datos del paciente: se quedan.
    expect(textoParaEnviar("instrumentación T9 a T11")).toBe("instrumentación T9 a T11");
  });

  it("la petición: modelo rápido, sin razonamiento, salida JSON, pocos tokens; un solo mensaje", async () => {
    const { f, llamadas } = fetchSimulado(() => respuestaApi('{"codigos":["79.32"]}'));
    const consultar = crearConsultaClaude({ clave: "clave-de-prueba", fetch: f });
    const r = await consultar("RAFI de radiocúbito", candidatos, new AbortController().signal);
    expect(r).toEqual(["79.32"]);

    expect(llamadas).toHaveLength(1);
    const { url, init } = llamadas[0]!;
    expect(new URL(url).host).toBe("api.anthropic.com");
    expect(new URL(url).pathname).toBe("/v1/messages");
    const cabeceras = new Headers(init.headers);
    // La llave solo va en la cabecera de autorización (nunca en el cuerpo).
    expect(cabeceras.get("authorization")).toBe("Bearer clave-de-prueba");
    expect(String(init.body)).not.toContain("clave-de-prueba");

    const cuerpo = JSON.parse(String(init.body));
    expect(Object.keys(cuerpo).sort()).toEqual(
      ["max_tokens", "messages", "model", "output_config", "system", "thinking"].sort(),
    );
    expect(cuerpo.model).toBe("claude-haiku-5-5");
    expect(cuerpo.max_tokens).toBeLessThanOrEqual(300);
    expect(cuerpo.thinking).toEqual({ type: "disabled" });
    expect(cuerpo.output_config.effort).toBe("low");
    expect(cuerpo.output_config.format.type).toBe("json_schema");
    expect(cuerpo.messages).toHaveLength(1);
    expect(cuerpo.messages[0].role).toBe("user");
    // Exactamente el texto y los candidatos («código | descripción»), nada más.
    expect(cuerpo.messages[0].content).toBe(
      [
        "<texto_del_cirujano>RAFI de radiocúbito</texto_del_cirujano>",
        "<candidatos>",
        ...candidatos.map((c) => `${c.codigo} | ${c.descripcion}`),
        "</candidatos>",
      ].join("\n"),
    );
  });

  it("una negativa o un JSON roto no da códigos", async () => {
    const negativa = crearConsultaClaude({
      clave: "k",
      fetch: fetchSimulado(() => respuestaApi("", "refusal")).f,
    });
    expect(await negativa("x", candidatos, new AbortController().signal)).toEqual([]);
    const roto = crearConsultaClaude({
      clave: "k",
      fetch: fetchSimulado(() => respuestaApi("no es json")).f,
    });
    expect(await roto("x", candidatos, new AbortController().signal)).toEqual([]);
  });

  it("sin llave la capa queda apagada", () => {
    expect(consultaConfigurada({} as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(
      consultaConfigurada({ ANTHROPIC_API_KEY: "  " } as unknown as NodeJS.ProcessEnv),
    ).toBeNull();
    expect(
      consultaConfigurada({ ANTHROPIC_API_KEY: "k" } as unknown as NodeJS.ProcessEnv),
    ).not.toBeNull();
  });
});

describe("Claude no puede inventar: todo se valida contra el catálogo y la regla quirúrgica", () => {
  it("descarta lo que no existe, lo diagnóstico y lo repetido; acepta la forma con X", async () => {
    const r = await validarCodigos(clienteCatalogo, [
      "79.32", // RAFI radio y cúbito: sí
      "99.99", // no existe
      "87.44", // radiografía: no es cirugía
      "7932", // repetido, en otra forma
      "80.6", // en el catálogo es 80.6X
      "inventado",
    ]);
    expect(r.map((o) => o.codigo)).toEqual(["79.32", "80.6X"]);
    expect(r.every((o) => o.origen === "sugerida")).toBe(true);
    expect(r[0]!.descripcion).toBe(catalogo.get("79.32")!.descripcion);
  });
});

describe("orquestación (freno, sesión, tiempo límite)", () => {
  function deps(extra: Partial<DependenciasSugerencias> = {}): DependenciasSugerencias {
    return {
      persona: async () => "sugerir_cie9:persona:1",
      frenar: async () => true,
      candidatos: async () => candidatos,
      validar: (c) => validarCodigos(clienteCatalogo, c),
      consultar: async () => ["79.32", "88.38", "99.99"],
      ...extra,
    };
  }

  it("devuelve solo opciones validadas, hasta seis", async () => {
    const r = await sugerirProcedimientos("RAFI de radiocúbito", deps());
    expect(r).toEqual({
      estado: "ok",
      opciones: [
        { codigo: "79.32", descripcion: catalogo.get("79.32")!.descripcion, origen: "sugerida" },
      ],
    });
  });

  it("sin llave: no disponible, sin tocar sesión ni freno", async () => {
    const persona = vi.fn(async () => "x");
    const frenar = vi.fn(async () => true);
    expect(
      await sugerirProcedimientos("rafi radio", deps({ consultar: null, persona, frenar })),
    ).toEqual({
      estado: "no_disponible",
    });
    expect(persona).not.toHaveBeenCalled();
    expect(frenar).not.toHaveBeenCalled();
  });

  it("sin sesión de personal no consulta", async () => {
    const consultar = vi.fn(async () => []);
    expect(
      await sugerirProcedimientos("rafi radio", deps({ persona: async () => null, consultar })),
    ).toEqual({
      estado: "sin_sesion",
    });
    expect(consultar).not.toHaveBeenCalled();
  });

  it("freno por persona: pasado el máximo no consulta", async () => {
    const consultar = vi.fn(async () => []);
    const frenar = vi.fn(async () => false);
    expect(await sugerirProcedimientos("rafi radio", deps({ frenar, consultar }))).toEqual({
      estado: "frenado",
    });
    expect(frenar).toHaveBeenCalledWith("sugerir_cie9:persona:1");
    expect(consultar).not.toHaveBeenCalled();
  });

  it("si la API falla o tarda: no disponible (y se cancela)", async () => {
    expect(
      await sugerirProcedimientos(
        "rafi radio",
        deps({ consultar: async () => Promise.reject(new Error("x")) }),
      ),
    ).toEqual({ estado: "no_disponible" });
    let cancelada = false;
    const r = await sugerirProcedimientos(
      "rafi radio",
      deps({
        tiempoLimiteMs: 20,
        consultar: (_t, _c, senal) =>
          new Promise(() => senal.addEventListener("abort", () => (cancelada = true))),
      }),
    );
    expect(r).toEqual({ estado: "no_disponible" });
    expect(cancelada).toBe(true);
  });

  it("a la consulta llega el texto limpio, nunca más", async () => {
    const recibidos: string[] = [];
    const consultar = async (t: string) => (recibidos.push(t), [] as string[]);
    await sugerirProcedimientos("rafi radio NSS 12345678901", deps({ consultar }));
    expect(recibidos).toEqual(["rafi radio NSS"]);
  });

  it("un código tecleado o algo muy corto no consulta", async () => {
    const consultar = vi.fn(async () => [] as string[]);
    expect(await sugerirProcedimientos("79.3", deps({ consultar }))).toEqual({
      estado: "ok",
      opciones: [],
    });
    expect(consultar).not.toHaveBeenCalled();
  });
});
