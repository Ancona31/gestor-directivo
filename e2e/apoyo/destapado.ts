import { expect, type Locator } from "@playwright/test";

/** Lo deja a media pantalla y comprueba que se ve completo, sin nada encima. Basta con uno de los que coincidan. */
export async function destapado(queVe: Locator) {
  await expect
    .poll(
      async () => {
        for (const x of await queVe.all()) {
          const seVe = await x.evaluate((el) => {
            el.scrollIntoView({ block: "center" });
            const c = el.getBoundingClientRect();
            if (!c.width || c.left < 0 || c.top < 0) return false;
            if (c.right > innerWidth || c.bottom > innerHeight) return false;
            return [0.1, 0.5, 0.9].every((f) => {
              const encima = document.elementFromPoint(c.left + c.width * f, c.top + c.height / 2);
              return !!encima && (el.contains(encima) || encima.contains(el));
            });
          });
          if (seVe) return true;
        }
        return false;
      },
      { message: "lo que se fotografía está tapado o fuera de la pantalla", timeout: 15_000 },
    )
    .toBe(true);
}
