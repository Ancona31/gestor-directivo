import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import {
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  fragmentoHoja,
  elegirNombre,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import { crearPin, elegirFotoGenerada, terminarTransicion } from "./apoyo/mi-acceso";
import {
  crearEnlacePersona,
  darPin,
  haySupabase,
  ipDePrueba,
  PIN_DE_PRUEBA,
  psql,
  sembrarPersonas,
} from "./apoyo/supabase";
import { guardarCaptura } from "./apoyo/captura";

/**
 * Capturas de «Mi acceso», la foto del primer ingreso y la transición para compararlas con la
 * maqueta (docs/especificacion/origen/maquetas/acceso.html, C1, «Foto de perfil», H1, A1 y L):
 * teléfono (390×844) y escritorio (1440×900), a 2×. Solo con CAPTURAS_ACCESO=1 (no las regenera
 * la suite). Nombres y hospital ficticios, los de la maqueta; la foto es una imagen generada.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(600_000);

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-mi-acceso");
const NOMBRES = {
  nora: "Dra. Nora Ficción Rey",
  diego: "Dr. Diego Ensayo Paz",
  ana: "Dra. Ana Prueba Ejemplo",
  tomas: "Dr. Tomás Demo Gil",
  laura: "Dra. Laura Boceto Paz",
};

function sembrar() {
  const unidad = randomUUID();
  const servicio = randomUUID();
  psql(`insert into public.unidades (id, nombre) values ('${unidad}', 'Hospital General de Zona (demo)');
        insert into public.servicios (id, unidad_id, nombre, clave) values ('${servicio}', '${unidad}', 'Cirugía General', 'cirugia');`);
  const ids = sembrarPersonas(unidad, servicio, [
    { tipo: "residente", nombre: NOMBRES.nora, grado: "R3" },
    { tipo: "medico_base", nombre: NOMBRES.diego },
    { tipo: "medico_base", nombre: NOMBRES.ana },
    { tipo: "residente", nombre: NOMBRES.tomas, grado: "R2" },
    { tipo: "residente", nombre: NOMBRES.laura, grado: "R2" },
  ]);
  darPin(ids.get(NOMBRES.ana)!, PIN_DE_PRUEBA);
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

/** Autenticador virtual (para ver el paso de la huella y el switch de «Mi acceso»). */
async function conHuella(contexto: BrowserContext, page: Page) {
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

async function foto(page: Page, tamano: string, nombre: string) {
  await page.waitForTimeout(600);
  await guardarCaptura(page, `${RAIZ}/${tamano}-${nombre}`);
}

// WebAuthn no acepta una IP como rpID: las capturas con huella van por localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

for (const tamano of ["telefono", "escritorio"] as const) {
  test(`capturas de la foto del primer ingreso, «Mi acceso» y la transición (${tamano})`, async ({
    browser,
  }) => {
    const d = sembrar();

    // C1 + «Foto de perfil»: residente con su código.
    let e = await equipo(browser, tamano);
    await conHuella(e.contexto, e.page);
    await e.page.goto(
      `${LOCAL}/h/${d.hospital}${fragmentoHoja(d.ids.get(NOMBRES.nora)!, crearCodigo(d.ids.get(NOMBRES.nora)!, "alta"))}`,
    );
    await e.page.getByRole("button", { name: "Continuar" }).click();
    await crearPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
    await foto(e.page, tamano, "01-tu-foto-residente");
    await elegirFotoGenerada(e.page);
    await foto(e.page, tamano, "02-encuadra-tu-cara");
    await e.page.getByRole("button", { name: "Usar esta foto" }).click();
    await expect(e.page.getByText("Foto guardada")).toBeVisible();
    await foto(e.page, tamano, "03-foto-guardada-huella");
    await e.page.getByRole("button", { name: "Ahora no" }).click();
    await foto(e.page, tamano, "04-listo");
    await e.contexto.close();

    // Médico de base: «Ahora no».
    e = await equipo(browser, tamano);
    await abrirHospital(e.page, d.hospital, {
      persona: d.ids.get(NOMBRES.diego)!,
      codigo: crearCodigo(d.ids.get(NOMBRES.diego)!, "alta"),
    });
    await e.page.getByRole("button", { name: "Continuar" }).click();
    await crearPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
    await foto(e.page, tamano, "05-tu-foto-medico-de-base");
    await e.contexto.close();

    // A1 «Ya tienes 2 equipos» con fechas relativas, y H1 «Mi acceso».
    const ana = d.ids.get(NOMBRES.ana)!;
    for (const ua of ["iPhone", "Android"]) {
      const otro = await equipo(browser, "telefono");
      await abrirHospital(otro.page, d.hospital);
      await elegirNombre(otro.page, NOMBRES.ana, "prueba");
      await escribirPin(otro.page, PIN_DE_PRUEBA);
      await expect(otro.page.getByRole("heading", { name: "Listo" })).toBeVisible();
      await otro.contexto.close();
      // El equipo recién abierto (el más nuevo) pasa a ser de hace días, usado ayer o hace 9.
      psql(`update public.sesiones_dispositivo
               set navegador = 'Mozilla/5.0 (${ua === "iPhone" ? "iPhone; CPU iPhone OS 17_0 like Mac OS X" : "Linux; Android 14"}) Safari/604.1',
                   creado_en = now() - interval '${ua === "iPhone" ? 8 : 25} days',
                   ultimo_uso_en = now() - interval '${ua === "iPhone" ? 1 : 9} days'
             where id = (select id from public.sesiones_dispositivo
                          where personal_declarado_id = '${ana}' order by creado_en desc limit 1);
            update privado.actividad_sesiones a set actividad_en = s.ultimo_uso_en, desbloqueada_en = s.ultimo_uso_en
              from public.sesiones_dispositivo s where s.id = a.sesion_id and s.personal_declarado_id = '${ana}'`);
    }
    e = await equipo(browser, tamano);
    await conHuella(e.contexto, e.page);
    await e.page.goto(`${LOCAL}/h/${d.hospital}`);
    await elegirNombre(e.page, NOMBRES.ana, "prueba");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Ya tienes 2 equipos" })).toBeVisible();
    await foto(e.page, tamano, "06-ya-tienes-2-equipos");
    // Cierra el de hace 9 días; queda el iPhone «usado ayer».
    await e.page.getByRole("button", { name: "Cerrar" }).first().click();
    await e.page.getByRole("button", { name: "Ahora no" }).click();
    await e.page.goto(`${LOCAL}/mi-acceso`);
    await expect(e.page.getByRole("heading", { name: /Mis equipos/ })).toBeVisible();
    await foto(e.page, tamano, "07-mi-acceso-sin-foto");
    await e.page.getByRole("button", { name: /Agrega tu foto/ }).click();
    await foto(e.page, tamano, "08-cambiar-foto");
    await elegirFotoGenerada(e.page);
    await e.page.getByRole("button", { name: "Usar esta foto" }).click();
    await expect(e.page.getByText("Foto actualizada.")).toBeVisible();
    // Con la foto ya puesta, el recordatorio se va (la lista sube): se espera antes de tocar.
    await expect(e.page.getByRole("button", { name: /Agrega tu foto/ })).toHaveCount(0);
    await e.page.waitForTimeout(600);
    const huella = e.page.getByRole("switch", { name: "Huella o cara en este equipo" });
    await huella.click({ force: true });
    await expect(huella).toBeChecked({ timeout: 15_000 });
    await e.page.reload();
    await expect(huella).toBeChecked({ timeout: 15_000 });
    await foto(e.page, tamano, "09-mi-acceso");
    await e.page.getByRole("button", { name: "Cambiar mi PIN" }).click();
    await foto(e.page, tamano, "10-cambiar-mi-pin");
    await e.page.getByRole("button", { name: "Confirmar con huella o cara" }).click();
    await expect(e.page.getByRole("heading", { name: "PIN nuevo" })).toBeVisible();
    await foto(e.page, tamano, "11-pin-nuevo");
    await e.page.getByRole("button", { name: "Mi acceso" }).click();
    await e.page
      .getByRole("listitem")
      .filter({ hasText: "usado ayer" })
      .getByRole("button", { name: "Cerrar" })
      .click();
    await expect(e.page.getByRole("alertdialog")).toBeVisible();
    await foto(e.page, tamano, "12-cerrar-ese-equipo");
    await e.page.getByRole("button", { name: "Cancelar" }).click();
    await e.page.getByRole("button", { name: "Cerrar todos mis accesos" }).click();
    await expect(e.page.getByRole("alertdialog")).toBeVisible();
    await foto(e.page, tamano, "13-cerrar-todos-mis-accesos");
    await e.page.getByRole("button", { name: "Cancelar" }).click();
    await expect(e.page.getByRole("alertdialog")).toBeHidden();
    await e.page.waitForTimeout(600);
    await huella.click({ force: true });
    await expect(huella).not.toBeChecked({ timeout: 15_000 });
    await e.page.reload();
    await expect(huella).not.toBeChecked({ timeout: 15_000 });
    await e.page.getByRole("button", { name: "Cambiar mi PIN" }).click();
    await expect(e.page.getByText("Primero escribe tu PIN actual.")).toBeVisible();
    await foto(e.page, tamano, "14-cambiar-mi-pin-con-el-actual");
    await e.contexto.close();

    // L: transición desde el enlace de antes.
    e = await equipo(browser, tamano);
    await e.page.goto(`/e/${await crearEnlacePersona(d.servicio, NOMBRES.tomas, { pin: null })}`);
    await expect(
      e.page.getByRole("heading", { name: /Los enlaces se van a apagar/ }),
    ).toBeVisible();
    await foto(e.page, tamano, "15-transicion-aviso");
    await e.page.getByRole("button", { name: "Crear mi PIN ahora" }).click();
    await foto(e.page, tamano, "16-transicion-crea-tu-pin");
    await crearPin(e.page, PIN_DE_PRUEBA);
    await elegirFotoGenerada(e.page);
    await e.page.getByRole("button", { name: "Usar esta foto" }).click();
    await expect(e.page.getByText("Ya no necesitas tu enlace.", { exact: false })).toBeVisible();
    await foto(e.page, tamano, "17-transicion-listo");
    await e.contexto.close();

    e = await equipo(browser, tamano);
    await e.page.goto(`/e/${await crearEnlacePersona(d.servicio, NOMBRES.laura, { pin: null })}`);
    await e.page.getByRole("button", { name: "Después" }).click();
    await foto(e.page, tamano, "18-transicion-despues");
    await e.contexto.close();

    const token = await crearEnlacePersona(d.servicio, NOMBRES.laura, { pin: null });
    terminarTransicion(d.servicio);
    e = await equipo(browser, tamano);
    await e.page.goto(`/e/${token}`);
    await expect(e.page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
    await foto(e.page, tamano, "19-enlace-apagado");
    await e.contexto.close();
  });
}
