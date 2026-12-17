import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  clienteDePruebas,
  darPin,
  haySupabase,
  ipDePrueba,
  PIN_DE_PRUEBA,
  psql,
  sembrarPersonas,
} from "./apoyo/supabase";
import { llenarPersonas } from "./apoyo/agregar-personas";
import { guardarCaptura } from "./apoyo/captura";

/**
 * Capturas de la colegiada y su moderador (Acceso, parte L) para compararlas con la maqueta
 * (docs/especificacion/origen/maquetas/acceso.html, J, K, F y H en su versión para la colegiada):
 * teléfono (390×844) y escritorio (1440×900), a 2×. Solo con CAPTURAS_ACCESO=1 (no las regenera la
 * suite). Nombres y hospital ficticios, los de la maqueta.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(600_000);
test.use({ actionTimeout: 20_000 });

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-colegiada");
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;
const N = {
  jefa: "Dra. Ana Prueba Ejemplo",
  bruno: "Dr. Bruno Demo Ficticio",
  victor: "Dr. Víctor Boceto Ríos",
  ximena: "Dra. Ximena Ficticia Luz",
  yago: "Dr. Yago Muestra Pinto",
  zoe: "Enf. Zoe Ejemplo Mar",
};

const TAMANOS = {
  telefono: { ...devices["iPhone 15"], viewport: { width: 390, height: 844 } },
  escritorio: { viewport: { width: 1440, height: 900 } },
} as const;
type Tamano = keyof typeof TAMANOS;

async function equipo(navegador: Browser, tamano: Tamano, local = false) {
  const contexto = await navegador.newContext({
    ...TAMANOS[tamano],
    ...(local ? { baseURL: LOCAL } : {}),
    deviceScaleFactor: 2,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  if (local) {
    const cdp = await contexto.newCDPSession(page);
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
  return { contexto, page };
}

async function foto(page: Page, tamano: Tamano, nombre: string) {
  await page.waitForTimeout(700);
  await guardarCaptura(page, `${RAIZ}/${tamano}-${nombre}`);
}

async function sembrar() {
  const unidad = randomUUID();
  const servicio = randomUUID();
  const otro = randomUUID();
  psql(`insert into public.unidades (id, nombre) values ('${unidad}', 'Hospital General de Zona (demo)');
        insert into public.servicios (id, unidad_id, nombre, clave) values
          ('${servicio}', '${unidad}', 'Cirugía General', 'cirugia'),
          ('${otro}', '${unidad}', 'Ortopedia', 'ortopedia');`);
  const correo = `jefa-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  const ids = sembrarPersonas(unidad, servicio, [
    { tipo: "jefe", nombre: N.jefa, authUserId: data.user!.id },
  ]);
  sembrarPersonas(unidad, otro, [{ tipo: "medico_base", nombre: N.bruno }]);
  psql(`update public.personal set requiere_segundo_factor = true where id = '${ids.get(N.jefa)}'`);
  return { servicio, correo, contrasena, hospital: sembrarHospital(servicio) };
}

async function entrarJefa(page: Page, d: Awaited<ReturnType<typeof sembrar>>) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(d.correo);
  await page.getByLabel("Contraseña").fill(d.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

for (const tamano of ["telefono", "escritorio"] as const) {
  test(`capturas de la colegiada (${tamano})`, async ({ browser }) => {
    const d = await sembrar();
    const j = await equipo(browser, tamano, true);
    const p = j.page;

    // /entrar con el texto de la maqueta M1.
    await p.goto("/entrar");
    await foto(p, tamano, "01-entrar");
    await entrarJefa(p, d);
    await p.goto("/configuracion/personas");
    await foto(p, tamano, "02-configuracion-colegiada");
    await p.goto("/colegiada");
    await foto(p, tamano, "03-estrenar");
    await p.getByRole("button", { name: "Estrenar la colegiada" }).click();
    await expect(p.getByText("Aún no hay nadie en la colegiada")).toBeVisible();
    await foto(p, tamano, "04-colegiada-vacia");

    // Alta en bloque.
    await p.getByRole("button", { name: "Agregar personas" }).first().click();
    const alta = p.getByRole("dialog", { name: "Agregar personas" });
    await llenarPersonas(alta, [
      { nombre: N.victor },
      { nombre: N.ximena },
      { nombre: N.yago },
      { nombre: N.zoe },
    ]);
    await alta.getByLabel("Servicio de origen (opcional)").fill("Anestesiología");
    await foto(p, tamano, "05-agregar-personas");
    await alta.getByRole("button", { name: "Vista previa (4)" }).click();
    await foto(p, tamano, "06-vista-previa");
    await p.getByRole("button", { name: "Agregar sin enviar (imprimir hoja)" }).click();
    const resultado = p.getByRole("dialog", { name: "Códigos", exact: true });
    await resultado.getByRole("button", { name: "Imprimir hoja (4)" }).click();
    const hoja = p.getByRole("dialog", { name: "Hoja de códigos" });
    await expect(hoja.locator("[data-tira]")).toHaveCount(4);
    await foto(p, tamano, "07-hoja-de-codigos");
    await hoja.getByRole("button", { name: "Listo" }).click();
    await resultado.getByRole("button", { name: "Listo" }).last().click();

    // Estados variados (como la maqueta J): Víctor con PIN; Ximena, código vencido; Zoe asistente.
    const id = (n: string) =>
      psql(
        `select id from public.personal where nombre_completo = '${n}' and servicio_id = '${d.servicio}'`,
      );
    darPin(id(N.victor), PIN_DE_PRUEBA);
    darPin(id(N.yago), PIN_DE_PRUEBA);
    psql(`update privado.codigos_acceso set vence_en = now() - interval '4 days', creado_en = now() - interval '11 days'
           where personal_id = '${id(N.ximena)}';
          update public.personal set tipo = 'colegiada_asistente' where id = '${id(N.zoe)}';
          update public.colegiada_miembros set servicio_origen_nombre = 'Ortopedia' where personal_id = '${id(N.ximena)}';
          update public.colegiada_miembros set servicio_origen_nombre = 'Urología' where personal_id = '${id(N.yago)}';
          update public.colegiada_miembros set servicio_origen_nombre = 'enfermería' where personal_id = '${id(N.zoe)}';`);

    // La persona: entrada con su etiqueta, su pantalla y sus avisos.
    const t = await equipo(browser, tamano);
    await abrirHospital(t.page, d.hospital);
    await t.page.getByLabel("Escribe tu nombre").fill("bocet");
    await expect(t.page.getByText("Colegiada · Anestesiología")).toBeVisible();
    await foto(t.page, tamano, "08-entrada-coincidencia");
    await elegirNombre(t.page, N.victor, "bocet");
    await escribirPin(t.page, PIN_DE_PRUEBA);
    await t.page.getByRole("button", { name: "Empezar" }).click();
    await expect(t.page).toHaveURL(/\/colegiada$/);
    await foto(t.page, tamano, "09-persona");

    await p.reload();
    await foto(p, tamano, "10-colegiada-lista");
    await p.getByRole("button", { name: `Acciones para ${N.victor}` }).click();
    await foto(p, tamano, "11-menu");
    // La foto de página completa cambia el tamaño de la ventana un momento: se vuelve a abrir.
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: `Acciones para ${N.victor}` }).click();
    await p.getByRole("menuitem", { name: "Mandar código para crear PIN nuevo" }).click();
    await foto(p, tamano, "12-confirmar-codigo");
    await p.getByRole("button", { name: "Confirmar con huella o cara" }).click();
    await expect(p.locator("[data-codigo-pin]")).toBeVisible();
    await foto(p, tamano, "13-codigo-pin");
    await p.getByRole("button", { name: "Listo" }).click();
    await p.getByRole("button", { name: `Acciones para ${N.victor}` }).click();
    await p.getByRole("menuitem", { name: "Cambiar datos" }).click();
    await foto(p, tamano, "14-cambiar-datos");
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: `Acciones para ${N.yago}` }).click();
    await p.getByRole("menuitem", { name: "Dar de baja" }).click();
    await foto(p, tamano, "15-baja");
    await p.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();

    // Moderadores.
    await p.getByRole("button", { name: "Nombrar", exact: true }).click();
    await p.getByLabel("Escribe su nombre").fill("demo");
    await expect(p.getByRole("button", { name: new RegExp(N.bruno) })).toBeVisible();
    await foto(p, tamano, "16-nombrar");
    await p.getByRole("button", { name: new RegExp(N.bruno) }).click();
    await foto(p, tamano, "17-nombrar-confirmar");
    await p.getByRole("alertdialog").getByRole("button", { name: "Nombrar", exact: true }).click();
    await expect(p.getByRole("region", { name: "Moderadores" }).getByText(N.bruno)).toBeVisible();
    await expect(p.getByRole("alertdialog")).toHaveCount(0);
    await p.getByRole("button", { name: "Nombrar", exact: true }).click();
    await p.getByRole("button", { name: "No usa la app" }).click();
    await p.getByLabel("Nombre completo").fill("Q.F.B. Lucía Modelo Paz");
    await foto(p, tamano, "18-moderador-sin-cuenta");
    await p.getByRole("button", { name: "Dar de alta y crear enlace" }).click();
    await expect(p.locator("[data-enlace]")).toBeVisible();
    await foto(p, tamano, "19-enlace-cuenta");
    await p.getByRole("button", { name: "Listo" }).click();
    await p.getByRole("button", { name: `Acciones para ${N.bruno}` }).click();
    await p.getByRole("menuitem", { name: "Quitar moderador" }).click();
    await foto(p, tamano, "20-quitar-moderador");
    await p.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
    await foto(p, tamano, "21-colegiada-con-moderadores");

    // La persona: aviso del código y de un equipo nuevo; cambiar PIN; cerrar un equipo.
    const otro = await equipo(browser, tamano);
    await abrirHospital(otro.page, d.hospital);
    await elegirNombre(otro.page, N.victor, "bocet");
    await escribirPin(otro.page, PIN_DE_PRUEBA);
    await expect(otro.page.getByRole("heading", { name: "Listo" })).toBeVisible();
    await otro.contexto.close();
    await t.page.reload();
    await expect(t.page.getByText("El moderador te dio un código")).toBeVisible();
    await foto(t.page, tamano, "22-persona-avisos");
    await t.page.getByRole("link", { name: /^Mi acceso/ }).click();
    await expect(t.page).toHaveURL(/\/colegiada\/mi-acceso$/);
    await t.page.getByRole("button", { name: "Cambiar mi PIN" }).click();
    await foto(t.page, tamano, "23-cambiar-pin");
    await t.page.keyboard.press("Escape");
    await t.page.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await foto(t.page, tamano, "24-cerrar-equipo");
    await t.contexto.close();
    await j.contexto.close();
  });
}
