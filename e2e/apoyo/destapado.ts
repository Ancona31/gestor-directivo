import { expect, type Locator } from "@playwright/test";

/** Comprueba que se ve completo, sin nada encima; solo si no, lo lleva a media pantalla. Basta con uno de los que coincidan. */
export async function destapado(queVe: Locator) {
  await expect
    .poll(
      async () => {
        for (const x of await queVe.all()) {
          const seVe = await x.evaluate((el) => {
            const completo = () => {
              const c = el.getBoundingClientRect();
              if (!c.width || c.left < 0 || c.top < 0) return false;
              if (c.right > innerWidth || c.bottom > innerHeight) return false;
              return [0.1, 0.5, 0.9].every((f) => {
                const x = document.elementFromPoint(c.left + c.width * f, c.top + c.height / 2);
                return !!x && (el.contains(x) || x.contains(el));
              });
            };
            if (completo()) return true;
            el.scrollIntoView({ block: "center" });
            return completo();
          });
          if (seVe) return true;
        }
        return false;
      },
      { message: "lo que se fotografía está tapado o fuera de la pantalla", timeout: 15_000 },
    )
    .toBe(true);
}
