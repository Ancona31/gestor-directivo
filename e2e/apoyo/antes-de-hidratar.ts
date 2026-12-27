import type { Page } from "@playwright/test";

/** Detiene los scripts de la app: la página se ve, pero todavía no responde. Devuelve cómo soltarlos. */
export async function detenerScripts(page: Page): Promise<() => void> {
  let soltar = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  await page.route("**/_next/static/**/*.js*", async (ruta) => {
    await espera;
    await ruta.continue();
  });
  return () => soltar();
}

/**
 * Pone `valor` en el campo justo cuando React ya tomó la página pero todavía no ese campo: el propio
 * cambio lo hace hidratarse. Deja en `window.__momento` si alcanzó ese instante («justo») o no
 * («tarde»), para que la prueba lo repita. Se instala antes de cargar la página.
 */
export async function ponerAlHidratar(page: Page, selector: string, valor: string) {
  await page.addInitScript(
    ([sel, v]) => {
      const tiene = (n: object, clave: string) => Object.keys(n).some((k) => k.startsWith(clave));
      const canal = new MessageChannel();
      canal.port1.onmessage = () => {
        const campo = document.querySelector<HTMLSelectElement>(sel);
        if (!campo || !tiene(document, "__reactContainer$") || !campo.options.length)
          return canal.port2.postMessage(0);
        (window as unknown as { __momento: string }).__momento = tiene(campo, "__reactProps$")
          ? "tarde"
          : "justo";
        campo.value = v;
        campo.dispatchEvent(new Event("input", { bubbles: true }));
        campo.dispatchEvent(new Event("change", { bubbles: true }));
      };
      canal.port2.postMessage(0);
    },
    [selector, valor] as const,
  );
}
