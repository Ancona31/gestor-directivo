import { existsSync } from "node:fs";
import {
  chromium,
  devices,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Pregunta de un toque (`GrupoOpciones`, componente de todo el sistema; cierre de Piso 3, punto 5).
// En WebKit (Safari, iPhone) tocar el TEXTO de una opción reenvía al radio un clic con detail = 0,
// igual que el teclado, y la tarjeta no guardaba sola (quedaba «Guardar»). Ahora tocar cualquier
// parte de la opción guarda en WebKit (iPhone y escritorio) y en Chromium; las flechas y el
// espacio eligen sin guardar (el teclado confirma con «Guardar»), y cada opción sigue siendo un
// radio con su nombre para los lectores de pantalla. Se prueba en «Tipo de hospital»
// (Configuración › Servicio). Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";

interface Variante {
  nombre: string;
  motor: "webkit" | "chromium";
  contexto: BrowserContextOptions;
  /** Toque con el dedo (iPhone) o clic del ratón. */
  dedo: boolean;
}

const VARIANTES: Variante[] = [
  {
    nombre: "WebKit iPhone",
    motor: "webkit",
    contexto: { ...devices["iPhone 13"] },
    dedo: true,
  },
  {
    nombre: "WebKit escritorio",
    motor: "webkit",
    contexto: { viewport: { width: 1440, height: 900 } },
    dedo: false,
  },
  {
    nombre: "Chromium escritorio",
    motor: "chromium",
    contexto: { viewport: { width: 1440, height: 900 } },
    dedo: false,
  },
];

async function lanzar(motor: Variante["motor"]): Promise<Browser> {
  if (motor === "webkit")
    return webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined });
  return chromium.launch({
    executablePath: !process.env.CI && existsSync(SHELL_LOCAL) ? SHELL_LOCAL : undefined,
  });
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

const tipoGuardado = (j: Jefatura) =>
  psql(`select coalesce(u.tipo_hospital::text, '-') from public.unidades u
          join public.servicios s on s.unidad_id = u.id where s.id = '${j.servicioId}'`);

async function tocar(v: Variante, l: Locator) {
  if (v.dedo) await l.tap();
  else await l.click();
}

for (const v of VARIANTES)
  test(`${v.nombre}: tocar el texto de una opción guarda; el teclado elige sin guardar`, async ({
    baseURL,
  }) => {
    test.skip(v.motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const j = await sembrarJefatura();
    const navegador = await lanzar(v.motor);
    try {
      const ctx = await navegador.newContext({
        ...v.contexto,
        baseURL,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        serviceWorkers: "block",
      });
      const page = await ctx.newPage();
      await entrarJefe(page, j);
      await page.goto("/jefatura/servicio");
      const fila = page.getByRole("button", { name: /Tipo de hospital/ });
      await esperarHidratacion(fila);
      const tarjeta = page.getByRole("dialog", { name: "Tipo de hospital" });

      // Teclado: el foco en una opción, flechas y espacio eligen; la tarjeta sigue abierta.
      await fila.click();
      await expect(tarjeta).toBeVisible();
      const radios = tarjeta.getByRole("radio");
      await expect(radios.first()).toBeAttached();
      // Cada opción es un radio con su nombre (lectores de pantalla).
      await expect(
        tarjeta.getByRole("radio", { name: /HGZ · Hospital General de Zona/ }),
      ).toHaveCount(1);
      await radios.first().focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await expect(radios.nth(1)).toBeChecked();
      await page.waitForTimeout(700);
      await expect(tarjeta).toBeVisible();
      expect(tipoGuardado(j)).toBe("-");
      await page.keyboard.press("Escape");
      await expect(tarjeta).toBeHidden();

      // Toque sobre el TEXTO de la opción (no el círculo ni la palomita): guarda y cierra.
      await fila.click();
      await expect(tarjeta).toBeVisible();
      await tocar(v, tarjeta.getByText("HGR · Hospital General Regional", { exact: true }));
      await expect(tarjeta).toBeHidden();
      await expect(page.getByRole("button", { name: /Tipo de hospital/ })).toContainText("HGR");
      expect(tipoGuardado(j)).toBe("hgr");

      // Toque sobre la línea gris de la descripción: también es la opción.
      await fila.click();
      await expect(tarjeta).toBeVisible();
      // HGS, HGZ y HGR comparten la descripción; la segunda es la de HGZ.
      const descripcion = tarjeta
        .getByText("Segundo nivel · CAISN · urgencias 12 h", { exact: true })
        .nth(1);
      await tocar(v, descripcion);
      await expect(tarjeta).toBeHidden();
      await expect(page.getByRole("button", { name: /Tipo de hospital/ })).toContainText("HGZ");
      expect(tipoGuardado(j)).toBe("hgz");
    } finally {
      await navegador.close();
    }
  });
