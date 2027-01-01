import type { Page } from "@playwright/test";

/** Un aviso del en vivo, como llegó por el websocket. */
export interface AvisoRecibido {
  /** «en-vivo:<servicio>» (Piso), «quirofano:<unidad>» o, con el registro de cambios, «cambios:<alcance>:<id>». */
  tema: string;
  /** Quién lo hizo (id de personal). */
  por: string | null;
  estancia: string | null;
}

/**
 * Lee una trama de Supabase Realtime (protocolo 2.0.0, el de `realtime-js/lib/serializer`). Un aviso
 * llega binario: un byte de tipo (4), cuatro con los tamaños del tema, el evento y los metadatos y la
 * codificación (1: JSON), y luego esas partes y la carga. O como texto: `[ref, ref, tema, evento, carga]`.
 */
export function leerTrama(trama: string | Buffer): AvisoRecibido[] {
  let tema: string;
  let evento: string;
  let carga:
    { por?: string | null; estancia?: string | null; cambios?: { sujeto?: string }[] } | undefined;
  if (typeof trama === "string") {
    const m = JSON.parse(trama);
    if (!Array.isArray(m) || m[3] !== "broadcast") return [];
    [tema, evento, carga] = [m[2], m[4]?.event, m[4]?.payload];
  } else {
    if (trama[0] !== 4 || trama[4] !== 1) return [];
    const finTema = 5 + trama[1];
    const finEvento = finTema + trama[2];
    tema = trama.toString("utf8", 5, finTema);
    evento = trama.toString("utf8", finTema, finEvento);
    carga = JSON.parse(trama.toString("utf8", finEvento + trama[3]));
  }
  const aviso = { tema: tema.replace(/^realtime:/, ""), por: carga?.por ?? null };
  if (evento === "cambio") return [{ ...aviso, estancia: carga?.estancia ?? null }];
  // El del registro trae varios cambios; el sujeto de los de un paciente es su internamiento.
  if (evento === "cambios")
    return (carga?.cambios ?? []).map((c) => ({ ...aviso, estancia: c.sujeto ?? null }));
  return [];
}

/** Los avisos que le llegan a la pestaña. Se llama antes de abrir la pantalla (antes del websocket). */
export function oirAvisos(page: Page): AvisoRecibido[] {
  const avisos: AvisoRecibido[] = [];
  page.on("websocket", (ws) => {
    if (!ws.url().includes("/realtime/v1/")) return;
    ws.on("framereceived", ({ payload }) => {
      avisos.push(...leerTrama(payload));
    });
  });
  return avisos;
}
