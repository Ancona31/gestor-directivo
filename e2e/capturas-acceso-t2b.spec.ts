import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  elegirNombre,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import {
  darPin,
  envejecerSesion,
  haySupabase,
  ipDePrueba,
  PIN_DE_PRUEBA,
  psql,
  sembrarPersonas,
} from "./apoyo/supabase";
import { guardarCaptura } from "./apoyo/captura";
import { darFoto } from "./apoyo/mi-acceso";

/**
 * Capturas de la tanda 2b de Acceso para compararlas con la maqueta
 * (docs/especificacion/origen/maquetas/acceso.html): teléfono (390×844) y escritorio (1440×900), a
 * 2×. Solo con CAPTURAS_ACCESO=1 (no las regenera la suite). Nombres y hospital ficticios, los de
 * la maqueta.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(600_000);

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-t2b");
const NOMBRES = {
  diego: "Dr. Diego Ensayo Paz",
  oscar: "Dr. Óscar Ensayo Vela",
  nora: "Dra. Nora Ficción Rey",
  kevin: "Dr. Kevin Borrador Lima",
  laura: "Dra. Laura Boceto Paz",
  raul: "Dr. Raúl Patrón Gil",
};

function sembrar() {
  const unidad = randomUUID();
  const servicio = randomUUID();
  psql(`insert into public.unidades (id, nombre) values ('${unidad}', 'Hospital General de Zona (demo)');
        insert into public.servicios (id, unidad_id, nombre, clave) values ('${servicio}', '${unidad}', 'Cirugía General', 'cirugia');`);
  const ids = sembrarPersonas(unidad, servicio, [
    { tipo: "medico_base", nombre: NOMBRES.diego },
    { tipo: "residente", nombre: NOMBRES.oscar, grado: "R4" },
    { tipo: "residente", nombre: NOMBRES.nora, grado: "R3" },
    { tipo: "residente", nombre: NOMBRES.kevin, grado: "R2" },
    { tipo: "residente", nombre: NOMBRES.laura, grado: "R2" },
    { tipo: "residente", nombre: NOMBRES.raul, grado: "R2" },
  ]);
  for (const n of [NOMBRES.diego, NOMBRES.oscar, NOMBRES.kevin, NOMBRES.laura, NOMBRES.raul])
    darPin(ids.get(n)!, PIN_DE_PRUEBA);
  // Nora ya tiene foto: el paso «Tu foto» tiene sus capturas en capturas-acceso-mi-acceso.
  darFoto(ids.get(NOMBRES.nora)!);
  return { servicio, hospital: sembrarHospital(servicio), ids };
}

const TAMANOS = {
  telefono: { ...devices["iPhone 15"], viewport: { width: 390, height: 844 } },
  escritorio: { viewport: { width: 1440, height: 900 } },
} as const;

async function equipo(navegador: Browser, tamano: keyof typeof TAMANOS) {
  const contexto = await navegador.newContext({
    ...TAMANOS[tamano],
    deviceScaleFactor: 2,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { contexto, page: await contexto.newPage() };
}

async function foto(page: Page, tamano: string, nombre: string) {
  await page.waitForTimeout(600);
  await guardarCaptura(page, `${RAIZ}/${tamano}-${nombre}`);
}

for (const tamano of ["telefono", "escritorio"] as const) {
  test(`capturas de la entrada (${tamano})`, async ({ browser }) => {
    const d = sembrar();

    // A1: nombre, coincidencias, PIN y error; B2 pausa; listo.
    let e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital);
    await foto(e.page, tamano, "01-entrada");
    await e.page.getByLabel("Escribe tu nombre").fill("ens");
    await expect(e.page.getByRole("button", { name: new RegExp(NOMBRES.oscar) })).toBeVisible();
    await foto(e.page, tamano, "02-coincidencias");
    await elegirNombre(e.page, NOMBRES.laura, "boc");
    await foto(e.page, tamano, "03-pin");
    await escribirPin(e.page, "975318");
    await expect(
      e.page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
    ).toBeVisible();
    await foto(e.page, tamano, "04-pin-incorrecto");
    for (let i = 0; i < 4; i++) {
      await escribirPin(e.page, "");
      await escribirPin(e.page, "975318");
      if (i < 3)
        await expect(
          e.page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
        ).toBeVisible();
    }
    await expect(e.page.getByRole("heading", { name: "Demasiados intentos" })).toBeVisible();
    await foto(e.page, tamano, "05-pausa");
    await e.contexto.close();

    e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital);
    await elegirNombre(e.page, NOMBRES.kevin, "bor");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Listo" })).toBeVisible();
    await foto(e.page, tamano, "06-listo");
    await e.contexto.close();
    // Kevin ya tiene 2: el tercero ve «Ya tienes 2 equipos».
    const segundo = await equipo(browser, tamano);
    await abrirHospital(segundo.page, d.hospital);
    await elegirNombre(segundo.page, NOMBRES.kevin, "bor");
    await escribirPin(segundo.page, PIN_DE_PRUEBA);
    await expect(segundo.page.getByRole("heading", { name: "Listo" })).toBeVisible();
    await foto(segundo.page, tamano, "07-listo-aviso-otro-equipo");
    await segundo.contexto.close();
    e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital);
    await elegirNombre(e.page, NOMBRES.kevin, "bor");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Ya tienes 2 equipos" })).toBeVisible();
    await foto(e.page, tamano, "08-dos-equipos");
    await e.contexto.close();

    // B3 apagado y B4 terminado.
    psql(
      `update privado.pines set apagado_en = now() where personal_id = '${d.ids.get(NOMBRES.oscar)}'`,
    );
    e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital);
    await elegirNombre(e.page, NOMBRES.oscar, "vela");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(
      e.page.getByRole("heading", { name: "Por seguridad apagamos este PIN" }),
    ).toBeVisible();
    await foto(e.page, tamano, "09-pin-apagado");
    psql(`update public.residentes set rotante = true, fin_rotacion = current_date - 2
           where personal_id = '${d.ids.get(NOMBRES.raul)}'`);
    await e.page.goto("/entrada");
    await elegirNombre(e.page, NOMBRES.raul, "patr");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Tu acceso terminó" })).toBeVisible();
    await foto(e.page, tamano, "10-acceso-terminado");
    await e.contexto.close();

    // C1: código de la hoja → Hola → crear PIN → listo.
    const alta = crearCodigo(d.ids.get(NOMBRES.nora)!, "alta");
    e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital);
    await e.page.getByRole("button", { name: "Tengo un código" }).click();
    await e.page.getByLabel("Tu nombre").fill("nora");
    await e.page.getByRole("button", { name: new RegExp(`^${NOMBRES.nora}`) }).click();
    await e.page.getByLabel("Código de 8 números").fill(alta);
    await foto(e.page, tamano, "11-tengo-un-codigo");
    await e.page.getByRole("button", { name: "Continuar" }).click();
    await expect(e.page.getByRole("heading", { name: `Hola, ${NOMBRES.nora}` })).toBeVisible();
    await foto(e.page, tamano, "12-hola");
    await e.page.getByRole("button", { name: "Continuar" }).click();
    await expect(e.page.getByRole("heading", { name: "Crea tu PIN" })).toBeVisible();
    await foto(e.page, tamano, "13-bienvenida-crear-pin");
    await escribirPin(e.page, "123456");
    await expect(e.page.getByRole("alert").filter({ hasText: "fácil de adivinar" })).toBeVisible();
    await foto(e.page, tamano, "14-bienvenida-pin-obvio");
    await escribirPin(e.page, "");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
    await foto(e.page, tamano, "15-bienvenida-otra-vez");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: /^Listo, / })).toBeVisible();
    await foto(e.page, tamano, "16-bienvenida-listo");
    // D1: 30 días sin entrar → solo el PIN.
    await e.page.getByRole("button", { name: "Empezar" }).click();
    await expect(e.page).toHaveURL(/\/hoy$/);
    const sesion = psql(`select id from public.sesiones_dispositivo
                          where personal_declarado_id = '${d.ids.get(NOMBRES.nora)}' and revocada_en is null`);
    envejecerSesion(sesion, 31 * 24 * 60);
    await e.page.goto("/hoy");
    await expect(e.page.getByRole("heading", { name: "Pon tu PIN" })).toBeVisible();
    await foto(e.page, tamano, "17-treinta-dias");
    await e.contexto.close();

    // E2: olvidé mi PIN sin teléfono → código de 6 → PIN nuevo → listo.
    const pin = crearCodigo(d.ids.get(NOMBRES.diego)!, "pin");
    e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital);
    await e.page.getByRole("button", { name: "Olvidé mi PIN" }).click();
    await foto(e.page, tamano, "18-olvide");
    await e.page.getByRole("button", { name: "Ya tengo el código" }).click();
    await e.page.getByLabel("Tu nombre").fill("diego");
    await e.page.getByRole("button", { name: new RegExp(`^${NOMBRES.diego}`) }).click();
    await e.page
      .getByLabel("Código de 8 números")
      .fill(pin === "00000000" ? "11111111" : "00000000");
    await e.page.getByRole("button", { name: "Continuar" }).click();
    await expect(e.page.getByText(/Ese código no es correcto/)).toBeVisible();
    await foto(e.page, tamano, "19-codigo-no-sirve");
    await e.page.getByLabel("Código de 8 números").fill(pin);
    await e.page.getByRole("button", { name: "Continuar" }).click();
    await expect(e.page.getByRole("heading", { name: `Hola, ${NOMBRES.diego}` })).toBeVisible();
    await foto(e.page, tamano, "20-hola-pin-nuevo");
    await escribirPin(e.page, "135792");
    await expect(e.page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
    await escribirPin(e.page, "135792");
    await expect(e.page.getByText(/Ya puedes entrar con tu PIN nuevo/)).toBeVisible();
    await foto(e.page, tamano, "21-pin-cambiado");
    await e.contexto.close();

    // Dirección que no es de ningún hospital.
    e = await equipo(browser, tamano);
    await e.page.goto("/h/no-existe-demo");
    await expect(
      e.page.getByRole("heading", { name: "Abre la dirección de tu hospital" }),
    ).toBeVisible();
    await foto(e.page, tamano, "22-sin-hospital");
    await e.contexto.close();
  });
}
