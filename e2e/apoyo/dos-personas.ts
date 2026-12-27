import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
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

/** Le da cuenta con correo a un médico de base del servicio. */
async function cuentaDe(e: Escenario, medico: string) {
  const id = uuid(await idDe(e.servicioId, medico));
  const correo = `medico-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta de ${medico}: ${error?.message}`);
  psql(
    `update public.personal set auth_user_id = '${uuid(data.user.id)}', requiere_segundo_factor = false where id = '${id}'`,
  );
  return { id, correo, contrasena };
}
export async function cuentaDelSuplente(e: Escenario) {
  const { id, ...cuenta } = await cuentaDe(e, e.j.medicos[0]);
  nombrarSuplenteHoy(id);
  return { ...e.j, ...cuenta };
}

/** Quien modera la colegiada con su cuenta, sin ser jefe ni suplente, en su navegador. */
export async function entrarModerador(
  browser: Browser,
  viewport: { width: number; height: number },
  e: Escenario,
) {
  const { id, correo, contrasena } = await cuentaDe(e, e.j.medicos[1]);
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        values ('${e.unidadId}', '${e.servicioId}', '${id}', '${e.servicioId}')`);
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 700,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  ctx.setDefaultTimeout(15_000);
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/, { timeout: 20_000 });
  return { page, nombre: e.j.medicos[1] };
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

/** Las acciones que la pantalla lanza sola, sin que nadie toque nada: el canal en vivo y las huellas del sondeo. */
const DE_FONDO = [
  "canalQuirofanoAccion",
  "versionQuirofanoAccion",
  "canalEnVivoAccion",
  "versionEnVivoAccion",
  "versionPrioritariosAccion",
];
/** Sus ids en la app compilada, que es la que se prueba. */
function idsDeFondo(): ReadonlySet<string> {
  const { node } = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  ) as { node: Record<string, { exportedName?: string }> };
  const ids = DE_FONDO.map((nombre) => {
    const id = Object.keys(node).find((k) => node[k].exportedName === nombre);
    if (!id)
      throw new Error(`No está la acción «${nombre}» en la app compilada: ¿cambió de nombre?`);
    return id;
  });
  return new Set(ids);
}

/**
 * La pantalla se queda con lo que ya leyó aunque otra persona guarde. No basta cortar los avisos en vivo:
 *  - sin canal, compara la huella a los 5 s y luego cada 6 s, y relee sola si algo cambió (`al-dia.ts`);
 *  - cualquier acción que le toque renovar la sesión (cada 30 s de uso en local) trae la página completa.
 * Por eso se cortan las acciones de fondo. Lo que hace la persona, y lo que la app relee al guardar o al dejar lo de
 * ahora, pasa igual.
 */
export async function sinEnVivo(page: Page) {
  const ids = idsDeFondo();
  await page.routeWebSocket(/\/realtime\//, () => undefined);
  await page.route("**/*", (ruta) =>
    ids.has(ruta.request().headers()["next-action"] ?? "")
      ? ruta.abort("internetdisconnected")
      : ruta.fallback(),
  );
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
