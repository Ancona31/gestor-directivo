import { expect, test } from "@playwright/test";
import { nombreDelHospital, sembrarHospital } from "./apoyo/entrada";
import { elegirEnElPiso, ponerPin } from "./apoyo/piso";
import {
  crearPin,
  elegirFotoGenerada,
  enlacesHastaCorto,
  iniciarPlazo,
  sesionesDe,
  terminarTransicion,
} from "./apoyo/mi-acceso";
import {
  crearEnlacePersona,
  crearEnlacePiso,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarServicio,
} from "./apoyo/supabase";

// Transición desde los enlaces personales (0808): docs/especificacion/acceso.md §6.6 y §8; maqueta
// de Acceso, sección L. Datos ficticios; la foto es una imagen generada.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

test("enlace de antes sin PIN de 6: aviso con la fecha, crear PIN, foto del residente y listo; el teléfono queda en el acceso nuevo", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const residente = await idDe(s.servicioId, s.residente);
  const token = await crearEnlacePersona(s.servicioId, s.residente, { pin: null });
  // 0823: el plazo empieza con la primera entrada con código o PIN del servicio.
  iniciarPlazo(s.servicioId);
  const fecha = enlacesHastaCorto(s.servicioId);

  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(
    page.getByRole("heading", { name: `Los enlaces se van a apagar el ${fecha}` }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Crea tu PIN ahora (1 minuto). Después entrarás con tu nombre y PIN, o con tu huella.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Crear mi PIN ahora" }).click();
  await expect(page.getByRole("heading", { name: /^Crea tu PIN, / })).toBeVisible();
  await crearPin(page, PIN_DE_PRUEBA);

  // Residente: la foto es obligatoria también aquí.
  await expect(page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ahora no" })).toHaveCount(0);
  await elegirFotoGenerada(page);
  await page.getByRole("button", { name: "Usar esta foto" }).click();
  await expect(page.getByRole("heading", { name: "Listo", exact: true })).toBeVisible();
  await expect(
    page.getByText("Ya no necesitas tu enlace. Este teléfono queda recordado."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  // Migrado y recordado: cuenta para su máximo de 2.
  expect(sesionesDe(residente)).toEqual(["enlace:true:true:true"]);

  // Regenerar (o revocar) el enlace ya no saca a este teléfono.
  await crearEnlacePersona(s.servicioId, s.residente, { pin: null });
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/hoy$/);
});

test("«Después» deja entrar con el enlace esta vez (sin plazo todavía: sin fecha)", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const medico = await idDe(s.servicioId, s.medico);
  const token = await crearEnlacePersona(s.servicioId, s.medico, { pin: null });

  await page.goto(`/e/${token}`);
  // 0823: nadie del servicio ha entrado aún con código o PIN: el plazo no corre y no hay fecha.
  await expect(page.getByRole("heading", { name: "Los enlaces se van a apagar" })).toBeVisible();
  await page.getByRole("button", { name: "Después" }).click();
  await expect(page.getByRole("heading", { name: "Entraste con tu enlace" })).toBeVisible();
  await expect(
    page.getByText("Te lo volveremos a pedir la próxima vez. Pronto el enlace dejará de servir."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  // Sin huella ni PIN en este teléfono: primero lo protege (como hoy).
  await expect(page).toHaveURL(/\/proteger$/);
  expect(sesionesDe(medico)).toEqual(["enlace:true:true:false"]);
});

test("con PIN de 6 ya creado, el enlace entra directo (sin aviso)", async ({ page }) => {
  const s = await sembrarServicio();
  const token = await crearEnlacePersona(s.servicioId, s.residente);
  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/hoy$/);
});

test("pasado el plazo: «Este enlace ya no sirve» con la dirección del hospital; el PIN de 4 ya no vale y la computadora del piso sigue", async ({
  page,
  browser,
}) => {
  const s = await sembrarServicio();
  sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  const token = await crearEnlacePersona(s.servicioId, s.residente, { pin: null });
  // PIN de 4 de antes (versión 1).
  psql(`insert into privado.pines (personal_id, hash) values ('${residente}', extensions.crypt('4321', extensions.gen_salt('bf', 4)))
        on conflict (personal_id) do update set hash = excluded.hash, version = 1`);
  const piso = await crearEnlacePiso(s.servicioId);
  terminarTransicion(s.servicioId);
  const fecha = enlacesHastaCorto(s.servicioId);

  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/enlace-apagado\?hasta=/);
  await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await expect(page.getByText(`Desde el ${fecha} se entra con tu nombre y PIN.`)).toBeVisible();
  await expect(
    page.getByText("¿Aún no tienes PIN? Pídele un código al jefe o al suplente."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ya tengo un código" })).toBeVisible();
  // Este equipo ya recuerda su hospital: la entrada muestra su nombre.
  await page.getByRole("link", { name: "Ir a la entrada" }).click();
  await expect(page).toHaveURL(/\/entrada$/);
  await expect(page.getByRole("heading", { name: nombreDelHospital(s.servicioId) })).toBeVisible();
  expect(sesionesDe(residente)).toEqual([]);

  // La computadora del piso sigue entrando, pero el PIN de 4 ya no abre.
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const pc = await ctx.newPage();
  await pc.goto(`/e/${piso}`);
  await expect(pc).toHaveURL(/\/desbloquear/);
  await elegirEnElPiso(pc, s.residente, "resid");
  await ponerPin(pc, "4321");
  await pc.getByRole("button", { name: "Entrar con mi PIN de 4 números" }).click();
  await expect(pc.getByText("Nombre o PIN incorrectos.")).toBeVisible();
  await ctx.close();
});
