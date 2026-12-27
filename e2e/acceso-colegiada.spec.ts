import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  abrirHospital,
  escribirCodigo,
  elegirNombre,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import {
  clienteDePruebas,
  darPin,
  exigirSegundoFactor,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  sembrarServicio,
  type Jefatura,
} from "./apoyo/supabase";

// La colegiada y su moderador en la app (Acceso 0810/0813, parte L; plan técnico §8; maqueta J, K
// y F en su versión para la colegiada). El jefe titular estrena la colegiada, da de alta en bloque
// e imprime la hoja; la persona entra por la dirección del hospital con su código, crea su PIN y
// solo ve /colegiada (cada pantalla de Piso del repo la manda ahí); el moderador le da un código
// de PIN, cambia sus datos y la da de baja; nombrar y quitar moderador, y el moderador sin cuenta
// que instala la suya; la colegiada de otra unidad no entra por este hospital. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);

// WebAuthn no acepta una IP como rpID: lo que usa huella o cara va por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

/** Autenticador de plataforma virtual con verificación de usuario (como Face ID o huella). */
async function autenticadorVirtual(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/** Contexto nuevo por http://localhost con su IP de prueba. */
async function contextoLocal(navegador: Browser) {
  const contexto = await navegador.newContext({
    baseURL: LOCAL,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { contexto, page: await contexto.newPage() };
}

/** El jefe titular entra con su cuenta y, la primera vez, registra su huella o cara. */
async function entrarJefeConHuella(navegador: Browser, j: Jefatura) {
  exigirSegundoFactor(await idDe(j.servicioId, j.jefe));
  const { contexto, page } = await contextoLocal(navegador);
  await autenticadorVirtual(contexto, page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/entrar\/segundo-factor/);
  await page.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  return { contexto, page };
}

async function entrarConCuenta(page: Page, correo: string, contrasena: string) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
}

/** Crea el PIN de 6 en el flujo de dos pasos (se envía solo al sexto número). */
async function crearPin(page: Page, pin: string) {
  await expect(page.getByText("PIN nuevo", { exact: true })).toBeVisible();
  await escribirPin(page, pin);
  await expect(page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(page, pin);
}

/** Abre el «⋯» de un renglón y elige la acción. */
async function accion(page: Page, nombre: string, etiqueta: string) {
  await page.getByRole("button", { name: `Acciones para ${nombre}` }).click();
  await page.getByRole("menuitem", { name: etiqueta }).click();
}

/** El renglón de una persona en la lista de la colegiada. */
function renglon(page: Page, nombre: string) {
  return page
    .getByRole("region", { name: "Personas de la colegiada" })
    .getByRole("listitem")
    .filter({ hasText: nombre });
}

/**
 * Las pantallas de Piso que hay HOY en el repo: cada page.tsx de (personal) y (dispositivo), sin
 * las carpetas privadas («_…») ni las de la colegiada; los segmentos dinámicos con un id ficticio.
 */
function rutasDePiso(): string[] {
  const raiz = join(process.cwd(), "src", "app");
  const rutas = new Set<string>();
  const recorrer = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const ruta = join(dir, n);
      if (statSync(ruta).isDirectory()) {
        if (!n.startsWith("_")) recorrer(ruta);
      } else if (n === "page.tsx") {
        const segmentos = relative(raiz, dir)
          .split(sep)
          .filter((s) => !/^\(.*\)$/.test(s))
          .map((s) => (/^\[.*\]$/.test(s) ? randomUUID() : s));
        rutas.add(`/${segmentos.join("/")}`);
      }
    }
  };
  for (const grupo of ["(personal)", "(dispositivo)"]) recorrer(join(raiz, grupo));
  return [...rutas].filter((r) => !/^\/colegiada(\/|$)/.test(r)).sort();
}

/** Persona de la colegiada sembrada directo en una unidad (anfitrión de operador), con PIN. */
function sembrarDeLaColegiada(servicioId: string, nombre: string, origen: string): string {
  if (!/^[0-9a-f-]{36}$/.test(servicioId) || /'/.test(nombre + origen)) throw new Error("dato");
  return psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
                 select unidad_id, id from public.servicios where id = '${servicioId}'
                 on conflict do nothing;
               with p as (
                 insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                 select unidad_id, id, 'colegiada_medico', '${nombre}' from public.servicios
                  where id = '${servicioId}'
                 returning id, unidad_id, servicio_id, tipo)
               insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
               select id, unidad_id, servicio_id, tipo, '${origen}' from p
               returning personal_id`);
}

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

test("estrenar, alta en bloque, la persona entra con su código, no abre Piso, y el moderador le da código, cambia sus datos y la da de baja", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const sufijo = randomBytes(3).toString("hex");
  const vic = `Dr. Víctor Boceto ${sufijo}`;
  const zoe = `Enf. Zoe Ejemplo ${sufijo}`;
  const jefe = await entrarJefeConHuella(browser, j);

  // Configuración › Personas y acceso › Colegiada (entrega 2A): el jefe titular la estrena ahí y
  // la lista de la colegiada aparece en la misma pestaña.
  await jefe.page.goto("/configuracion/personas");
  await jefe.page
    .getByRole("navigation", { name: "Tipos de persona" })
    .getByRole("link", { name: "Colegiada" })
    .click();
  await expect(jefe.page).toHaveURL(/\/configuracion\/personas\/colegiada$/);
  await jefe.page.getByRole("button", { name: "Estrenar la colegiada" }).click();
  await expect(jefe.page.getByRole("region", { name: "Moderadores" })).toBeVisible();
  await expect(jefe.page.getByText("Aún no hay nadie en la colegiada")).toBeVisible();
  // Y en /colegiada, como siempre.
  await jefe.page.goto("/colegiada");
  await expect(jefe.page.getByRole("heading", { name: "Colegiada", exact: true })).toBeVisible();
  await expect(jefe.page.getByText("Aún no hay nadie en la colegiada")).toBeVisible();

  // Alta en bloque: «Pegar una lista de nombres» (solo nombres), revisión y hoja de códigos.
  await jefe.page.getByRole("button", { name: "Agregar personas" }).first().click();
  const alta = jefe.page.getByRole("dialog", { name: "Agregar personas" });
  await alta.getByRole("button", { name: "Pegar una lista de nombres" }).click();
  await jefe.page
    .getByRole("dialog", { name: "Pegar una lista" })
    .getByLabel("Nombres, uno por renglón")
    .fill(`${vic}\n\n${zoe}\n${vic}`);
  await jefe.page.getByRole("button", { name: "Agregar a la lista" }).click();
  await alta.getByLabel("Servicio de origen (opcional)").fill("Anestesiología E2E");
  await alta.getByRole("button", { name: "Vista previa (2)" }).click();
  const previa = jefe.page.getByRole("dialog", { name: "Revisa antes de enviar" });
  await expect(previa.getByText(/^2 médicos · Anestesiología E2E\./)).toBeVisible();
  await previa.getByRole("button", { name: "Agregar sin enviar (imprimir hoja)" }).click();
  const resultado = jefe.page.getByRole("dialog", { name: "Códigos", exact: true });
  await expect(resultado.getByRole("heading", { name: "2 personas agregadas" })).toBeVisible();
  await resultado.getByRole("button", { name: "Imprimir hoja (2)" }).click();
  const hoja = jefe.page.getByRole("dialog", { name: "Hoja de códigos" });
  await expect(hoja).toBeVisible();
  const tiras = hoja.locator("[data-tira]");
  await expect(tiras).toHaveCount(2);
  const tira = tiras.filter({ hasText: vic });
  await expect(tira.getByText("Médico · Colegiada · Anestesiología E2E")).toBeVisible();
  await expect(tira.getByRole("img", { name: `QR del código de ${vic}` })).toBeVisible();
  const codigo = (await tira.locator("[data-codigo-hoja]").innerText()).trim();
  expect(codigo).toMatch(/^\d{4}$/);
  // El código nunca viaja en la dirección ni se guarda en el navegador.
  expect(jefe.page.url()).not.toContain(codigo.replace(" ", ""));
  expect(
    await jefe.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toContain(codigo.replace(" ", ""));
  await hoja.getByRole("button", { name: "Listo" }).click();
  await resultado.getByRole("button", { name: "Listo" }).last().click();
  await expect(renglon(jefe.page, vic).getByText("Falta crear PIN", { exact: true })).toBeVisible();
  await expect(renglon(jefe.page, vic).getByText("Falta entregar su código")).toBeVisible();

  // La persona: dirección del hospital → «Tengo un código» → «Hola» → su PIN → /colegiada.
  const persona = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await persona.newPage();
  await abrirHospital(tel, hospital);
  await tel.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(tel, vic, codigo);
  await expect(tel.getByRole("heading", { name: `Hola, ${vic}` })).toBeVisible();
  await tel.getByRole("button", { name: "Continuar" }).click();
  await expect(tel).toHaveURL(/\/bienvenida$/);
  // Su PIN no es «también para la computadora del piso»: la colegiada no usa Piso.
  await expect(
    tel.getByText("6 números. Con él entras en un equipo nuevo.", { exact: true }),
  ).toBeVisible();
  await expect(tel.getByText(/computadora del piso/)).toHaveCount(0);
  await crearPin(tel, "482615");
  // Sin autenticador en este navegador: sin el paso de la huella ni el de la foto (solo de Piso).
  await expect(tel.getByRole("heading", { name: /^Listo, / })).toBeVisible();
  await tel.getByRole("button", { name: "Empezar" }).click();
  await expect(tel).toHaveURL(/\/colegiada$/);
  await expect(tel.locator("[data-reservado-quirofano]")).toBeVisible();
  // Su acceso, en una sola fila al final (sin saludo ni listas aquí): abre el detalle.
  await expect(tel.getByRole("heading", { name: /^Hola, / })).toHaveCount(0);
  await expect(tel.getByRole("button", { name: "Cambiar mi PIN" })).toHaveCount(0);
  const miAcceso = tel.getByRole("link", { name: /^Mi acceso/ });
  await expect(miAcceso).toHaveCount(1);
  await expect(miAcceso).toContainText("PIN, huella y equipos");
  await miAcceso.click();
  await expect(tel).toHaveURL(/\/colegiada\/mi-acceso$/);
  await expect(tel.getByRole("heading", { name: /^Hola, / })).toHaveCount(1);
  await expect(tel.getByText("Médico · Colegiada · Anestesiología E2E")).toBeVisible();
  await expect(tel.getByRole("button", { name: "Cambiar mi PIN" })).toBeVisible();
  await expect(tel.getByRole("heading", { name: /^Mis equipos · / })).toBeVisible();
  // (La pantalla anterior queda oculta en el DOM al navegar: Next 16 la conserva.)
  await expect(tel.locator("[data-reservado-quirofano]")).toBeHidden();
  await tel.getByRole("link", { name: "Colegiada" }).click();
  await expect(tel).toHaveURL(/\/colegiada$/);
  const sesion = psql(`select ambito from public.sesiones_dispositivo
                        where personal_declarado_id = '${await idDe(j.servicioId, vic)}' and revocada_en is null`);
  expect(sesion).toBe("colegiada");

  // Ninguna pantalla de Piso: cada una la manda a /colegiada; la jefatura no la deja pasar.
  const rutas = rutasDePiso();
  expect(rutas).toEqual(expect.arrayContaining(["/hoy", "/censo", "/mi-acceso", "/jefatura"]));
  for (const ruta of rutas) {
    await tel.goto(ruta);
    if (ruta.startsWith("/jefatura")) await expect(tel, ruta).not.toHaveURL(/\/jefatura/);
    else await expect(tel, ruta).toHaveURL(/\/colegiada$/);
  }
  await tel.goto("/");
  await expect(tel).toHaveURL(/\/colegiada$/);
  // Al volver a la dirección del hospital, este teléfono sigue a su pantalla.
  await tel.goto(`/h/${hospital}`);
  await expect(tel).toHaveURL(/\/colegiada$/);

  // El moderador le da un código de 10 minutos, confirmando con su huella.
  await jefe.page.reload();
  await expect(renglon(jefe.page, vic).getByText("Activo", { exact: true })).toBeVisible();
  await accion(jefe.page, vic, "Mandar código para crear PIN nuevo");
  await jefe.page.getByRole("button", { name: "Confirmar con huella o cara" }).click();
  const pin = (await jefe.page.locator("[data-codigo-pin]").innerText()).trim();
  expect(pin).toMatch(/^\d{4}$/);
  await expect(jefe.page.getByText("Vence en")).toBeVisible();
  await jefe.page.getByRole("button", { name: "Listo" }).click();
  // Ella recibe el aviso en su pantalla.
  await tel.reload();
  await expect(tel.getByText("El moderador te dio un código para cambiar tu PIN")).toBeVisible();
  await expect(tel.getByRole("button", { name: "Cerrar mis accesos" })).toBeVisible();
  await tel.getByRole("button", { name: "Fui yo" }).click();
  await expect(tel.getByText("El moderador te dio un código para cambiar tu PIN")).toHaveCount(0);

  // Cambiar datos: grupo y servicio de origen, sin código nuevo.
  await accion(jefe.page, vic, "Cambiar datos");
  await jefe.page.getByRole("button", { name: "Asistente" }).click();
  await jefe.page.getByLabel("Servicio de origen", { exact: true }).fill("Urología E2E");
  await jefe.page.getByRole("button", { name: "Guardar" }).click();
  await expect(
    renglon(jefe.page, vic).getByText(/Asistente · Colegiada · Urología E2E/),
  ).toBeVisible();
  await tel.goto("/colegiada/mi-acceso");
  await expect(tel.getByText("Asistente · Colegiada · Urología E2E")).toBeVisible();
  await tel.goto("/colegiada");

  // Otro código que ella no pidió: «Cerrar mis accesos» desde el aviso cierra su teléfono, apaga su
  // PIN y la deja en la entrada (nada de Piso cambia: prueba SQL 810).
  await accion(jefe.page, vic, "Mandar código para crear PIN nuevo");
  await jefe.page.getByRole("button", { name: "Confirmar con huella o cara" }).click();
  await expect(jefe.page.locator("[data-codigo-pin]")).toBeVisible();
  await jefe.page.getByRole("button", { name: "Listo" }).click();
  await tel.reload();
  await tel.getByRole("button", { name: "Cerrar mis accesos" }).click();
  await tel.getByRole("alertdialog").getByRole("button", { name: "Cerrar todo" }).click();
  await expect(tel).toHaveURL(/\/entrada/);
  expect(
    psql(`select count(*) from public.sesiones_dispositivo
           where personal_declarado_id = '${await idDe(j.servicioId, vic)}' and revocada_en is null`),
  ).toBe("0");
  await jefe.page.reload();
  await expect(renglon(jefe.page, vic).getByText("PIN apagado", { exact: true })).toBeVisible();

  // Baja: deja de entrar en todos sus equipos.
  await accion(jefe.page, vic, "Dar de baja");
  await jefe.page.getByRole("alertdialog").getByRole("button", { name: "Dar de baja" }).click();
  await expect(renglon(jefe.page, vic).getByText("Dado de baja", { exact: true })).toBeVisible();
  await tel.goto("/colegiada");
  await expect(tel).not.toHaveURL(/\/colegiada$/);
  await persona.close();
  await jefe.contexto.close();
});

test("nombrar y quitar moderador; el moderador sin jefatura entra a /colegiada y el que no usa la app instala su cuenta", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  // La colegiada ya existe (sembrada por operador) en el servicio de la jefa.
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
        select unidad_id, id from public.servicios where id = '${j.servicioId}'`);
  // Un médico de base del servicio con su propia cuenta.
  const medico = j.medicos[0];
  const correoMedico = `medico-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const claveMedico = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data: cuenta, error } = await clienteDePruebas().auth.admin.createUser({
    email: correoMedico,
    password: claveMedico,
    email_confirm: true,
  });
  if (error || !cuenta.user) throw new Error(`cuenta del médico: ${error?.message}`);
  psql(`update public.personal set auth_user_id = '${cuenta.user.id}'
         where id = '${await idDe(j.servicioId, medico)}'`);

  const jefe = await entrarJefeConHuella(browser, j);
  await jefe.page.goto("/colegiada");
  await expect(jefe.page.getByRole("heading", { name: "Colegiada", exact: true })).toBeVisible();
  const moderadores = jefe.page.getByRole("region", { name: "Moderadores" });
  await expect(moderadores.getByText(/Jefe del servicio · modera por su cargo/)).toBeVisible();

  // Nombrar: se escribe su nombre (nunca la lista completa) y se elige.
  await jefe.page.getByRole("button", { name: "Nombrar", exact: true }).click();
  await jefe.page.getByLabel("Escribe su nombre").fill("pru");
  await jefe.page.getByRole("button", { name: new RegExp(`^${medico}`) }).click();
  await jefe.page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Nombrar", exact: true })
    .click();
  await expect(moderadores.getByText(medico)).toBeVisible();

  // El médico entra con su cuenta y, sin jefatura, cae en /colegiada; Piso y la jefatura lo
  // regresan ahí.
  const otro = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const pm = await otro.newPage();
  await entrarConCuenta(pm, correoMedico, claveMedico);
  await expect(pm).toHaveURL(/\/colegiada$/);
  await expect(pm.getByRole("heading", { name: "Colegiada", exact: true })).toBeVisible();
  for (const ruta of ["/hoy", "/jefatura", "/"]) {
    await pm.goto(ruta);
    await expect(pm, ruta).toHaveURL(/\/colegiada$/);
  }

  // Quitar: deja de moderar al instante.
  await jefe.page.reload();
  await accion(jefe.page, medico, "Quitar moderador");
  await jefe.page.getByRole("alertdialog").getByRole("button", { name: "Quitar" }).click();
  await expect(moderadores.getByText(medico)).toHaveCount(0);
  await pm.goto("/colegiada");
  await expect(pm).not.toHaveURL(/\/colegiada$/);
  await otro.close();

  // Alguien que no usa la app: alta y enlace de un solo uso para instalar su cuenta.
  const nuevo = `Dra. Moderadora ${randomBytes(3).toString("hex")}`;
  await jefe.page.getByRole("button", { name: "Nombrar", exact: true }).click();
  await jefe.page.getByRole("button", { name: "No usa la app" }).click();
  await jefe.page.getByLabel("Nombre completo").fill(nuevo);
  await jefe.page.getByRole("button", { name: "Dar de alta y crear enlace" }).click();
  const enlace = (await jefe.page.locator("[data-enlace]").innerText()).trim();
  expect(enlace).toMatch(/\/instalar\/[A-Za-z0-9_-]+$/);
  await jefe.page.getByRole("button", { name: "Listo" }).click();
  await expect(moderadores.getByText(nuevo)).toBeVisible();

  const ella = await contextoLocal(browser);
  await autenticadorVirtual(ella.contexto, ella.page);
  await ella.page.goto(new URL(enlace).pathname);
  await ella.page.getByLabel("Correo").fill(`moderadora-${Date.now()}@ejemplo.test`);
  await ella.page.getByLabel("Contraseña", { exact: true }).fill("Moderadora-de-prueba-1");
  await ella.page.getByLabel("Escríbela otra vez").fill("Moderadora-de-prueba-1");
  await ella.page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(ella.page).toHaveURL(/\/entrar\/segundo-factor/);
  await ella.page.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(ella.page).toHaveURL(/\/colegiada$/);
  await expect(ella.page.getByRole("heading", { name: "Colegiada", exact: true })).toBeVisible();
  await ella.contexto.close();
  await jefe.contexto.close();
});

test("la colegiada de otra unidad no entra por este hospital", async ({ page, browser }) => {
  const a = await sembrarServicio();
  const hospitalA = sembrarHospital(a.servicioId);
  const b = await sembrarServicio();
  const hospitalB = sembrarHospital(b.servicioId);
  const nombre = `Dra. Vecina Colegiada ${randomBytes(3).toString("hex")}`;
  const persona = sembrarDeLaColegiada(b.servicioId, nombre, "Ortopedia vecina");
  darPin(persona, PIN_DE_PRUEBA);

  // Por la dirección de A no aparece.
  await abrirHospital(page, hospitalA);
  await page.getByLabel("Escribe tu nombre").fill("vecina colegiada");
  await expect(page.getByText("Sin coincidencias. Revisa cómo lo escribiste.")).toBeVisible();

  // Por la de su hospital sí, con su etiqueta, y entra a /colegiada.
  const suyo = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const tel = await suyo.newPage();
  await abrirHospital(tel, hospitalB);
  await tel.getByLabel("Escribe tu nombre").fill("vecina colegiada");
  await expect(tel.getByText("Colegiada · Ortopedia vecina")).toBeVisible();
  await elegirNombre(tel, nombre, "vecina colegiada");
  await escribirPin(tel, PIN_DE_PRUEBA);
  await expect(tel.getByRole("heading", { name: "Listo" })).toBeVisible();
  await tel.getByRole("button", { name: "Empezar" }).click();
  await expect(tel).toHaveURL(/\/colegiada$/);
  // Con su sesión, la dirección de A no la mete al hospital vecino: sigue en su pantalla.
  await tel.goto(`/h/${hospitalA}`);
  await expect(tel).toHaveURL(/\/colegiada$/);
  await suyo.close();
});

test("dar de baja: «Cambiar también el enlace» sale marcada; con ella sale otro y sin ella queda el mismo", async ({
  browser,
}) => {
  // Esta lista sale mientras el hospital no estrena Quirófano; después, la de Quirófano.
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
        select unidad_id, id from public.servicios where id = '${j.servicioId}'`);
  const [uno, dos, tres] = ["Uno", "Dos", "Tres"].map((n) => `Dra. Prueba ${n}`);
  for (const nombre of [uno, dos, tres])
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            select unidad_id, id, 'colegiada_medico', '${nombre}'
              from public.servicios where id = '${j.servicioId}'
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p`);
  const activas = () =>
    psql(`select count(*) from public.personal
           where servicio_id = '${j.servicioId}' and tipo = 'colegiada_medico' and activo
             and nombre_completo like 'Dra. Prueba %'`);
  const enlaces = () =>
    psql(`select count(*), count(*) filter (where cambiado_en is null and apagado_en is null)
            from privado.programacion_enlaces where servicio_id = '${j.servicioId}' and que = 'colegiada'`);
  const jefe = await entrarJefeConHuella(browser, j);
  const page = jefe.page;
  const alerta = page.getByRole("alertdialog");
  const casilla = alerta.getByRole("checkbox", { name: "Cambiar también el enlace" });
  const pedir = async (nombre: string) => {
    await accion(page, nombre, "Dar de baja");
    await expect(alerta).toContainText("Deja de entrar desde este momento");
  };
  const darDeBaja = () => alerta.getByRole("button", { name: "Dar de baja" }).click();
  const dice = (texto: RegExp) =>
    expect(page.getByRole("status").filter({ hasText: texto }).last()).toBeVisible();

  // Sin enlace todavía, la pregunta es la de siempre.
  await page.goto("/colegiada");
  await pedir(uno);
  await expect(casilla).toHaveCount(0);
  await darDeBaja();
  await dice(/Se quitó a Dra\. Prueba Uno/);
  await expect(renglon(page, uno).getByText("Dado de baja", { exact: true })).toBeVisible();
  expect(activas()).toBe("2");

  // Con enlace: marcada, y sale otro en el mismo toque.
  psql(`insert into privado.programacion_enlaces (id, unidad_id, servicio_id, que, token_hash, version_clave, creado_por)
        select gen_random_uuid(), p.unidad_id, p.servicio_id, 'colegiada', extensions.digest(p.id::text, 'sha256'), 1, p.id
          from public.personal p where p.servicio_id = '${j.servicioId}' and p.tipo = 'jefe'`);
  expect(enlaces()).toBe("1|1");
  await page.goto("/colegiada");
  await pedir(dos);
  await expect(casilla).toBeChecked();
  await darDeBaja();
  await dice(/Se quitó a Dra\. Prueba Dos[\s\S]*El enlace cambió: reparte el nuevo/);
  await expect(renglon(page, dos).getByText("Dado de baja", { exact: true })).toBeVisible();
  expect(enlaces()).toBe("2|1");

  // Desmarcada: se da de baja y el enlace queda igual.
  await pedir(tres);
  await casilla.uncheck();
  await darDeBaja();
  await dice(/Se quitó a Dra\. Prueba Tres/);
  await expect(renglon(page, tres).getByText("Dado de baja", { exact: true })).toBeVisible();
  expect(activas()).toBe("0");
  expect(enlaces()).toBe("2|1");
  await jefe.contexto.close();
});
