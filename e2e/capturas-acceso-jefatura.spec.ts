import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { llenarPersonas } from "./apoyo/agregar-personas";
import { crearCodigo, sembrarHospital } from "./apoyo/entrada";
import { sembrarFoto } from "./apoyo/fotos-perfil";
import {
  darPin,
  exigirSegundoFactor,
  haySupabase,
  idDe,
  ipDePrueba,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  sembrarPersonas,
  type Jefatura,
} from "./apoyo/supabase";
import { guardarCaptura } from "./apoyo/captura";

/**
 * Capturas de Jefatura › Accesos (tanda 3 I y M de Acceso) para compararlas con la maqueta
 * (docs/especificacion/origen/maquetas/acceso.html, secciones J, K y F): teléfono (390×844) y
 * escritorio (1440×900), a 2×, claro y oscuro. Solo con CAPTURAS_ACCESO=1 (no las regenera la
 * suite). Nombres y hospital ficticios, los de la maqueta; fotos dibujadas, nunca de personas.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(600_000);

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-jefatura");
// WebAuthn no acepta una IP como rpID: con passkey, http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

const BASE = [
  "Dra. Ana Prueba Ejemplo",
  "Dr. Bruno Demo Ficticio",
  "Dra. Elena Simulada Mar",
  "Dr. Héctor Supuesto Río",
];
const RES: [string, string][] = [
  ["Dr. Iván Ejemplar Cruz", "R1"],
  ["Dra. Julia Prototipo Mora", "R1"],
  ["Dr. Kevin Borrador Lima", "R2"],
  ["Dra. Laura Boceto Paz", "R2"],
  ["Dr. Mario Esbozo Vega", "R3"],
  ["Dra. Nora Ficción Rey", "R3"],
  ["Dr. Raúl Patrón Gil", "R2"],
];

/** Servicio de la maqueta con cada estado de la lista. */
async function sembrar(): Promise<Jefatura & { hospital: string; ids: Map<string, string> }> {
  const j = await sembrarJefatura({
    otrosResidentes: RES.map(([nombre, grado]) => ({ nombre, grado, guardia: "A" })),
  });
  const deFabrica = [...j.medicos, j.residente].map((n) => `'${n}'`).join(", ");
  psql(`update public.servicios set nombre = 'Cirugía General' where id = '${j.servicioId}';
        update public.unidades set nombre = 'Hospital General de Zona (demo)'
         where id = (select unidad_id from public.servicios where id = '${j.servicioId}');
        update public.personal set activo = false
         where servicio_id = '${j.servicioId}' and nombre_completo in (${deFabrica})`);
  const unidad = psql(`select unidad_id from public.servicios where id = '${j.servicioId}'`);
  const ids = sembrarPersonas(
    unidad,
    j.servicioId,
    BASE.map((nombre) => ({ tipo: "medico_base" as const, nombre })),
  );
  for (const [n] of RES) ids.set(n, await idDe(j.servicioId, n));
  const id = (n: string) => ids.get(n)!;
  // Activos (PIN de 6), con su último ingreso en la computadora del piso.
  const horas: [string, string][] = [
    ["Dra. Ana Prueba Ejemplo", "20 minutes"],
    ["Dr. Bruno Demo Ficticio", "2 hours"],
    ["Dr. Kevin Borrador Lima", "5 minutes"],
    ["Dra. Laura Boceto Paz", "1 day"],
    ["Dra. Nora Ficción Rey", "3 days"],
    ["Dr. Iván Ejemplar Cruz", "4 hours"],
    ["Dr. Raúl Patrón Gil", "1 hour"],
    ["Dr. Héctor Supuesto Río", "6 days"],
  ];
  for (const [n, hace] of horas) {
    darPin(id(n), PIN_DE_PRUEBA);
    psql(`insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, tipo, ocurrido_en)
          values ('${unidad}', '${j.servicioId}', '${id(n)}', 'desbloqueo_piso', now() - interval '${hace}')`);
  }
  // PIN apagado, rotante con fin, falta PIN con código y código vencido.
  psql(`update privado.pines set apagado_en = now() where personal_id = '${id("Dr. Héctor Supuesto Río")}';
        update public.residentes set rotante = true, fin_rotacion = current_date + 50
         where personal_id = '${id("Dr. Raúl Patrón Gil")}'`);
  crearCodigo(id("Dra. Elena Simulada Mar"), "alta");
  crearCodigo(id("Dra. Julia Prototipo Mora"), "alta");
  crearCodigo(id("Dr. Mario Esbozo Vega"), "alta");
  psql(`update privado.codigos_acceso set creado_en = now() - interval '9 days',
                                          vence_en = now() - interval '2 days'
         where personal_id = '${id("Dr. Mario Esbozo Vega")}'`);
  // Fotos dibujadas (Iván sin foto: «Falta su foto»).
  for (const n of [
    "Dra. Ana Prueba Ejemplo",
    "Dr. Bruno Demo Ficticio",
    "Dr. Kevin Borrador Lima",
    "Dra. Laura Boceto Paz",
    "Dra. Nora Ficción Rey",
    "Dr. Raúl Patrón Gil",
  ])
    await sembrarFoto(j.servicioId, id(n), n);
  await sembrarFoto(j.servicioId, await idDe(j.servicioId, j.jefe), "jefe");
  return { ...j, hospital: sembrarHospital(j.servicioId), ids };
}

const TAMANOS = {
  telefono: { ...devices["iPhone 15"], viewport: { width: 390, height: 844 } },
  escritorio: { viewport: { width: 1440, height: 900 } },
} as const;

async function equipo(navegador: Browser, tamano: keyof typeof TAMANOS, tema: "light" | "dark") {
  const contexto = await navegador.newContext({
    ...TAMANOS[tamano],
    baseURL: LOCAL,
    deviceScaleFactor: 2,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  // Con códigos por imprimir la pantalla pregunta antes de salir: aquí se acepta.
  page.on("dialog", (d) => void d.accept());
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
  return { contexto, page };
}

async function foto(page: Page, nombre: string, completa = true) {
  await page.waitForTimeout(700);
  await guardarCaptura(page, `${RAIZ}/${nombre}`, { completa });
}

for (const tamano of ["telefono", "escritorio"] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`capturas de Jefatura › Accesos (${tamano}, ${tema === "light" ? "claro" : "oscuro"})`, async ({
      browser,
    }) => {
      const d = await sembrar();
      exigirSegundoFactor(await idDe(d.servicioId, d.jefe));
      const { contexto, page } = await equipo(browser, tamano, tema);
      const pre = `${tamano}-${tema === "light" ? "claro" : "oscuro"}`;
      await page.goto("/entrar");
      await page.getByLabel("Correo").fill(d.correo);
      await page.getByLabel("Contraseña").fill(d.contrasena);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.getByRole("button", { name: "Registrar huella o cara" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);

      await page.goto("/jefatura/accesos");
      await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
      await expect(page.locator('li[data-persona] [data-avatar="foto"] img').first()).toBeVisible();
      await foto(page, `${pre}-01-lista`);

      await page.getByRole("button", { name: "Acciones para Dr. Raúl Patrón Gil" }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await foto(page, `${pre}-02-menu`, false);
      await page.keyboard.press("Escape");

      await page.locator("[data-agregar-personas]:visible").click();
      const alta = page.getByRole("dialog", { name: "Agregar personas" });
      await alta.getByLabel("Termina el").fill("2027-01-31");
      await llenarPersonas(alta, [
        { nombre: "Dra. Wendy Recién Llegada" },
        { nombre: "Dr. Alan Nuevo Ingreso" },
        { nombre: "Dra. Bety Rotante Demo" },
        { nombre: "Dr. Ciro Prueba Final" },
        { nombre: "Dra. Laura Boceto Paz" },
      ]);
      await foto(page, `${pre}-03-agregar`, false);
      await alta.getByRole("button", { name: /^Vista previa/ }).click();
      const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
      await expect(previa).toBeVisible();
      await foto(page, `${pre}-04-vista-previa`, false);
      await previa.getByRole("button", { name: "Agregar sin enviar (imprimir hoja)" }).click();
      const resultado = page.getByRole("dialog", { name: "Códigos", exact: true });
      await resultado.getByRole("button", { name: /^Imprimir hoja/ }).click();
      const hoja = page.getByRole("dialog", { name: "Hoja de códigos" });
      await expect(hoja.locator("[data-tira]")).toHaveCount(4);
      await foto(page, `${pre}-05-hoja-de-codigos`, false);
      if (tamano === "escritorio" && tema === "light") {
        await page.emulateMedia({ media: "print" });
        await foto(page, `${pre}-06-hoja-impresa`);
        await page.emulateMedia({ media: "screen" });
      }
      await hoja.getByRole("button", { name: "Listo" }).click();
      await resultado.getByRole("button", { name: "Listo" }).last().click();

      await page
        .locator("li[data-persona]", { hasText: "Dr. Kevin Borrador Lima" })
        .getByRole("button", { name: /^Dr\. Kevin Borrador Lima/ })
        .click();
      const ficha = page.getByRole("dialog", { name: "Dr. Kevin Borrador Lima" });
      await expect(ficha.getByText("Mandar código para crear PIN nuevo")).toBeVisible();
      await foto(page, `${pre}-07-ficha`, false);
      await ficha.getByText("Mandar código para crear PIN nuevo").click();
      await expect(
        ficha.getByRole("button", { name: "Confirmar con huella o cara" }),
      ).toBeVisible();
      await foto(page, `${pre}-08-confirmar-codigo`, false);
      await ficha.getByRole("button", { name: "Confirmar con huella o cara" }).click();
      await expect(ficha.locator("[data-codigo-pin]")).toBeVisible();
      await foto(page, `${pre}-09-codigo-10-minutos`, false);
      await ficha.getByRole("button", { name: "Listo" }).click();

      await page.getByRole("button", { name: "Acciones para Dra. Laura Boceto Paz" }).click();
      await page.getByRole("menuitem", { name: "Quitar foto" }).click();
      await expect(page.getByRole("alertdialog", { name: "¿Quitar la foto?" })).toBeVisible();
      await foto(page, `${pre}-10-quitar-foto`, false);
      await page.getByRole("button", { name: "Cancelar" }).click();

      await page.getByRole("button", { name: "Acciones para Dr. Mario Esbozo Vega" }).click();
      await page.getByRole("menuitem", { name: "Mandar otro código de alta" }).click();
      await page.getByRole("button", { name: "Crear código" }).click();
      await page.getByRole("button", { name: "Imprimir hoja (1)" }).click();
      await expect(hoja.locator("[data-tira]")).toHaveCount(1);
      await foto(page, `${pre}-11-codigo-agregado`, false);

      if (tema === "light" && tamano === "escritorio") {
        // Plantilla: la ficha lleva a Accesos y el avatar con su foto (M).
        await page.goto(`/jefatura/residentes?persona=${d.ids.get("Dr. Kevin Borrador Lima")}`);
        await expect(page.getByText("Ver su acceso").first()).toBeVisible();
        await foto(page, `${pre}-12-plantilla-ficha`, false);
        await page.goto("/jefatura/rol");
        await expect(page.getByRole("heading", { level: 1, name: "Rol" })).toBeVisible();
        await foto(page, `${pre}-13-rol`, false);
      }
      await contexto.close();
    });
  }
}
