import type { Page } from "@playwright/test";

/**
 * Se retiene la unión al canal de Quirófano en `ruta` (y se calla todo aviso) hasta que el cambio ya está
 * en la base: solo comparar al conectar puede enseñarlo. El orden no depende de tiempos.
 */
export async function retenerCanal(page: Page, ruta: string) {
  let retener = true;
  const retenidos: (() => void)[] = [];
  let unida!: () => void;
  const union = new Promise<void>((r) => (unida = r));
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    const servidor = ws.connectToServer();
    ws.onMessage((m) => {
      if (!retener || !/(quirofano|cambios):/.test(String(m))) return servidor.send(m);
      retenidos.push(() => servidor.send(m));
      if (String(m).includes("phx_join") && page.url().includes(ruta)) unida();
    });
    servidor.onMessage((m) => {
      if (!String(m).includes('"cambio"')) ws.send(m);
    });
  });
  return {
    /** La pantalla ya pidió unirse: sus datos están leídos. */
    union,
    soltar: () => {
      retener = false;
      for (const enviar of retenidos.splice(0)) enviar();
    },
  };
}
