import { randomBytes } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { entrarJefe, sembrarMiServicio, uuid, type Escenario } from "./mi-servicio-bloques";
import { clienteDePruebas, idDe, ipDePrueba, nombrarSuplenteHoy, psql } from "./supabase";

/**
 * Dos personas de Quirófano a la vez (fase 1 de guardados): la jefa y su suplente, cada quien con su cuenta y su
 * navegador, y el interruptor encendido o no solo en el hospital de la prueba. Datos ficticios.
 */
export const TAMANOS = [
  ["computadora", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const;

async function cuentaDelSuplente(e: Escenario) {
  const id = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  const correo = `suplente-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta del suplente: ${error?.message}`);
  psql(
    `update public.personal set auth_user_id = '${uuid(data.user.id)}', requiere_segundo_factor = false where id = '${id}'`,
  );
  nombrarSuplenteHoy(id);
  return { ...e.j, correo, contrasena };
}

const proteger = (e: Escenario, activo: boolean) =>
  psql(`select app.proteger_guardados(id, 'quirofano', ${activo}) from public.servicios
         where unidad_id = '${e.unidadId}'`);

export async function entrarDosPersonas(
  browser: Browser,
  viewport: { width: number; height: number },
  activo: boolean,
) {
  const e = await sembrarMiServicio();
  proteger(e, activo);
  const paginas: Page[] = [];
  for (const j of [e.j, await cuentaDelSuplente(e)]) {
    const ctx = await browser.newContext({
      viewport,
      hasTouch: viewport.width < 700,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage();
    await entrarJefe(page, j);
    paginas.push(page);
  }
  return {
    e,
    paginas: paginas as [Page, Page],
    cerrar: () => Promise.all(paginas.map((p) => p.context().close())),
  };
}

/** La tarjeta de «alguien ya lo cambió» (puede estar dentro de otra hoja). */
export const tarjetaDeChoque = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("button", { name: /^Dejar / }) })
    .last();

/** La X de la tarjeta: no guarda nada y lo escrito sigue. */
export async function cerrarTarjeta(page: Page) {
  await tarjetaDeChoque(page).getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(tarjetaDeChoque(page)).toHaveCount(0);
}
