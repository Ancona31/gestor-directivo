import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { elegirEnElPiso, ponerPin } from "./apoyo/piso";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePiso,
  darPin,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sesionesDe,
} from "./apoyo/supabase";

/**
 * Bloqueo por inactividad (0080): solo el uso real de la persona cuenta como actividad. El tiempo se
 * adelanta en los dos relojes, sin esperas: la base (`envejecerSesion`) y el navegador
 * (`page.clock.fastForward`). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Segundos desde el último uso que la base tiene de esa sesión. */
const sinUso = (sesion: string) =>
  Number(
    psql(`select extract(epoch from now() - greatest(actividad_en, desbloqueada_en))::integer
            from privado.actividad_sesiones where sesion_id = '${sesion}'`),
  );

const ultimaSesion = async (servicioId: string) =>
  (await sesionesDe(servicioId)).filter((s) => !s.revocada_en).at(-1)!.id;

/** Pasan `minutos` sin que nadie toque nada, en la base y en el navegador. */
async function pasan(page: Page, sesion: string, minutos: number) {
  envejecerSesion(sesion, minutos);
  await page.clock.fastForward(minutos * 60_000);
}

/** La pantalla abierta, hidratada y con su vigilante puesto (el primer toque ya llega a la base). */
async function conVigilante(page: Page, ruta: string, sesion: string) {
  await page.goto(ruta);
  await esperarHidratacion(page.getByRole("link").or(page.getByRole("button")).first());
  await page.waitForLoadState("networkidle");
  envejecerSesion(sesion, 1);
  await expect(async () => {
    await page.keyboard.press("Shift");
    expect(sinUso(sesion)).toBeLessThan(30);
  }).toPass({ timeout: 20_000 });
}

async function telefono(page: Page) {
  const s = await sembrarCensoIngreso();
  await page.clock.install();
  await entrarComoResidente(page, s);
  const sesion = await ultimaSesion(s.servicioId);
  await conVigilante(page, "/hoy", sesion);
  return { s, sesion };
}

/** Se queda en /desbloquear: ni sola, ni al recargar, ni con lo que la app pide por su cuenta. */
async function seQuedaBloqueada(page: Page, sesion: string) {
  await expect(page).toHaveURL(/\/desbloquear/);
  const antes = sinUso(sesion);
  await page.waitForLoadState("networkidle");
  await page.clock.fastForward(60_000);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/desbloquear/);
  expect(sinUso(sesion)).toBeGreaterThanOrEqual(antes);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/desbloquear\?siguiente=%2Fhoy$/);
}

test("teléfono: a los 15 minutos sin uso se bloquea y se queda en desbloquear", async ({
  page,
}) => {
  const { sesion } = await telefono(page);
  await pasan(page, sesion, 14);
  await expect(page).toHaveURL(/\/hoy$/);
  await pasan(page, sesion, 16);
  await seQuedaBloqueada(page, sesion);
});

test("lo que la app pide por su cuenta no cuenta como uso; abrir una pantalla sí", async ({
  page,
}) => {
  const { sesion } = await telefono(page);
  envejecerSesion(sesion, 10);
  await page.evaluate(async () => {
    await fetch("/api/actividad");
    await fetch("/hoy?_rsc=1", { headers: { rsc: "1" } });
    await fetch("/censo?_rsc=1", { headers: { rsc: "1", "next-router-prefetch": "1" } });
    await fetch("/desbloquear", { headers: { accept: "text/html" } });
    // Desplazar por programa tampoco es la persona.
    window.scrollTo(0, 200);
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  });
  await page.waitForLoadState("networkidle");
  expect(sinUso(sesion)).toBeGreaterThanOrEqual(600);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/hoy$/);
  expect(sinUso(sesion)).toBeLessThan(60);
});

test("con uso cada poco sigue abierta, también para quien solo se desplaza", async ({ page }) => {
  const { sesion } = await telefono(page);
  await page.mouse.move(400, 400);
  for (const usar of [
    () => page.keyboard.press("Shift"),
    () => page.mouse.wheel(0, 120),
    () => page.mouse.wheel(0, -120),
    () => page.mouse.wheel(0, 120),
  ]) {
    await pasan(page, sesion, 10);
    await expect(async () => {
      await usar();
      expect(sinUso(sesion)).toBeLessThan(60);
    }).toPass({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/hoy$/);
  }
});

test("teléfono táctil: desplazarse con el dedo cuenta como uso", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  const { sesion } = await telefono(page);
  const cdp = await ctx.newCDPSession(page);
  await pasan(page, sesion, 10);
  await expect(async () => {
    await cdp.send("Input.synthesizeScrollGesture", {
      x: 200,
      y: 500,
      yDistance: -200,
      gestureSourceType: "touch",
    });
    expect(sinUso(sesion)).toBeLessThan(60);
  }).toPass({ timeout: 20_000 });
  await ctx.close();
});

test("dos pestañas: la quieta no se sale mientras la otra se usa, y no la mantiene viva", async ({
  page,
  context,
}) => {
  const { sesion } = await telefono(page);
  // 16 minutos solo en esta pestaña: en la base hay uso reciente (el de la otra).
  await page.clock.fastForward(16 * 60_000);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/hoy$/);
  // Volver por /desbloquear con la sesión en uso regresa a la pantalla (como siempre)…
  const otra = await context.newPage();
  await otra.goto("/desbloquear?siguiente=%2Fhoy");
  await expect(otra).toHaveURL(/\/hoy$/);
  await otra.close();
  // …y cuando nadie usa ninguna, la quieta se bloquea en su siguiente revisión.
  await pasan(page, sesion, 16);
  await seQuedaBloqueada(page, sesion);
});

test("computadora del piso: se bloquea a los 3 minutos sin uso y se queda así", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  darPin(await idDe(s.servicioId, s.residente), "135792");
  await page.clock.install();
  await page.goto(`/e/${await crearEnlacePiso(s.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await elegirEnElPiso(page, s.residente);
  await ponerPin(page, "135792");
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  const sesion = await ultimaSesion(s.servicioId);
  await conVigilante(page, "/hoy", sesion);
  await expect(page.getByRole("button", { name: "Terminar" })).toBeVisible();
  await pasan(page, sesion, 2);
  await expect(page).toHaveURL(/\/hoy$/);
  await pasan(page, sesion, 4);
  await seQuedaBloqueada(page, sesion);
  await expect(page.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();
});
