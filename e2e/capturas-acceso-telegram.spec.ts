import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { llenarPersonas } from "./apoyo/agregar-personas";
import { guardarCaptura } from "./apoyo/captura";
import { crearCodigo, sembrarHospital } from "./apoyo/entrada";
import {
  darPin,
  exigirSegundoFactor,
  haySupabase,
  idDe,
  ipDePrueba,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Capturas de los códigos por Telegram (maqueta docs/especificacion/origen/maquetas/
 * acceso-telegram.html, secciones 1, 3, 4A, 5 y 6) para la regla de colisiones que pidió Ángel:
 * a 360 y 390 px, en claro y oscuro (y una pasada a 1280 px de escritorio), cada estado; ningún
 * texto se encima, se recorta ni se parte a media palabra. Además de mirarlas, cada captura revisa
 * que la página no se desborde a lo ancho y que ningún texto de una línea quede cortado.
 * Solo con CAPTURAS_ACCESO=1. Nombres, teléfonos (999 555 01xx) y hospital ficticios; Telegram es el
 * simulador de las pruebas (nunca se llama a Telegram).
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(600_000);
test.use({ actionTimeout: 20_000 });

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-telegram");
// WebAuthn no acepta una IP como rpID: con passkey, http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;
const LARGO = "Dra. María de los Ángeles Fernández de Córdoba Villaseñor";
const LARGO_NUEVO = "Dr. José Luis de la Fuente Rodríguez Villaseñor Montenegro";

const VARIANTES = [
  { nombre: "360-claro", ancho: 360, alto: 780, tema: "light", movil: true },
  { nombre: "360-oscuro", ancho: 360, alto: 780, tema: "dark", movil: true },
  { nombre: "390-claro", ancho: 390, alto: 844, tema: "light", movil: true },
  { nombre: "390-oscuro", ancho: 390, alto: 844, tema: "dark", movil: true },
  { nombre: "1280-claro", ancho: 1280, alto: 860, tema: "light", movil: false },
] as const;

/** El servicio de la maqueta, con cada estado de la sección 5 y teléfonos. */
async function sembrar(): Promise<Jefatura & { ids: Map<string, string> }> {
  const res: [string, string][] = [
    ["Dra. Julia Prototipo Mora", "R1"],
    ["Dr. Mario Esbozo Vega", "R3"],
    ["Dra. Nora Ficción Rey", "R3"],
    [LARGO, "R2"],
  ];
  const j = await sembrarJefatura({
    otrosResidentes: res.map(([nombre, grado]) => ({ nombre, grado, guardia: "A" })),
  });
  psql(`update public.servicios set nombre = 'Cirugía General' where id = '${j.servicioId}';
        update public.unidades set nombre = 'Hospital General de Zona (demo)'
         where id = (select unidad_id from public.servicios where id = '${j.servicioId}');
        update public.personal set activo = false
         where servicio_id = '${j.servicioId}' and nombre_completo in ('${j.medicos[1]}', '${j.medicos[2]}', '${j.residente}');
        update public.personal set nombre_completo = 'Dr. Héctor Supuesto Río'
         where servicio_id = '${j.servicioId}' and nombre_completo = '${j.medicos[0]}'`);
  const ids = new Map<string, string>();
  for (const n of ["Dr. Héctor Supuesto Río", ...res.map(([n]) => n)])
    ids.set(n, await idDe(j.servicioId, n));
  const id = (n: string) => ids.get(n)!;
  const tel = (n: string, t: string) =>
    psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
          select id, unidad_id, servicio_id, '${t}', id from public.personal where id = '${id(n)}'`);
  // Héctor: PIN apagado, teléfono 0177. Julia: falta PIN, entregado por Telegram. Mario: código
  // vencido. Nora: falta entregar. María de los Ángeles: código anulado por intentos.
  darPin(id("Dr. Héctor Supuesto Río"), PIN_DE_PRUEBA);
  psql(
    `update privado.pines set apagado_en = now() where personal_id = '${id("Dr. Héctor Supuesto Río")}'`,
  );
  tel("Dr. Héctor Supuesto Río", "9995550177");
  tel("Dra. Julia Prototipo Mora", "9995550134");
  tel("Dr. Mario Esbozo Vega", "9995550135");
  crearCodigo(id("Dra. Julia Prototipo Mora"), "alta");
  crearCodigo(id("Dr. Mario Esbozo Vega"), "alta");
  crearCodigo(id("Dra. Nora Ficción Rey"), "alta");
  crearCodigo(id(LARGO), "alta");
  psql(`update privado.codigos_acceso set creado_en = now() - interval '9 days', vence_en = now() - interval '2 days'
         where personal_id = '${id("Dr. Mario Esbozo Vega")}';
        update privado.codigos_acceso set anulado_en = now(), anulado_motivo = 'fallos'
         where personal_id = '${id(LARGO)}';
        insert into public.envios_codigo (unidad_id, servicio_id, personal_id, codigo_id, tipo_codigo, canal,
                                          estado, telefono_final, pedido_por, creado_en)
        select c.unidad_id, c.servicio_id, c.personal_id, c.id, 'alta', 'telegram', 'entregado', '0134',
               (select j.id from public.personal j where j.servicio_id = c.servicio_id and j.tipo = 'jefe'),
               now() - interval '15 minutes'
          from privado.codigos_acceso c where c.personal_id = '${id("Dra. Julia Prototipo Mora")}'`);
  sembrarHospital(j.servicioId);
  return { ...j, ids };
}

async function equipo(navegador: Browser, v: (typeof VARIANTES)[number]) {
  const contexto = await navegador.newContext({
    baseURL: LOCAL,
    viewport: { width: v.ancho, height: v.alto },
    deviceScaleFactor: 2,
    isMobile: v.movil,
    hasTouch: v.movil,
    colorScheme: v.tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await contexto.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await contexto.newPage();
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

/** El menú de compartir del teléfono, simulado (solo en las variantes de teléfono). */
async function conMenuDeCompartir(page: Page, si: boolean) {
  await page.evaluate((hay) => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: hay ? async () => undefined : undefined,
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: hay ? () => true : undefined,
    });
  }, si);
}

/**
 * Colisiones que se pueden medir: la página no se desborda a lo ancho y ningún texto de una línea
 * (nowrap) queda cortado dentro de su caja.
 */
async function revisarColisiones(page: Page, nombre: string) {
  const problemas = await page.evaluate(() => {
    const fuera: string[] = [];
    const raiz = document.documentElement;
    if (raiz.scrollWidth > window.innerWidth + 1)
      fuera.push(`la página mide ${raiz.scrollWidth}px de ancho (ventana ${window.innerWidth})`);
    const dialogos = [...document.querySelectorAll("dialog[open]")].filter(
      (d) => !(d as HTMLElement).inert,
    );
    const ambito = dialogos.length ? dialogos[dialogos.length - 1] : document.body;
    for (const el of ambito.querySelectorAll<HTMLElement>("*")) {
      if (!el.childNodes.length || el.closest("[aria-hidden='true'], svg, [data-hoja-codigos]"))
        continue;
      const texto = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      if (!texto) continue;
      const r = el.getBoundingClientRect();
      // Sin caja, o solo para lectores de pantalla (sr-only: 1 × 1 px).
      if (r.width <= 2 || r.height <= 2 || el.closest(".sr-only")) continue;
      // Fuera de la vista hasta recibir el foco («Saltar al contenido»).
      if (r.bottom <= 0 || r.right <= 0) continue;
      const estilo = getComputedStyle(el);
      if (estilo.visibility === "hidden") continue;
      // Un texto que se sale de su caja (y la caja lo corta) o que sale de la ventana.
      if (el.scrollWidth > el.clientWidth + 1 && estilo.overflowX !== "visible")
        fuera.push(`cortado: «${el.textContent?.trim().slice(0, 50)}»`);
      else if (r.right > window.innerWidth + 1 || r.left < -1)
        fuera.push(`fuera de la ventana: «${el.textContent?.trim().slice(0, 50)}»`);
    }
    return fuera;
  });
  expect(problemas, `colisiones en ${nombre}`).toEqual([]);
}

async function foto(page: Page, nombre: string, completa = false) {
  await page.waitForTimeout(650);
  await revisarColisiones(page, nombre);
  await guardarCaptura(page, `${RAIZ}/${nombre}`, { completa });
}

/** Lleva el renglón a la vista (dentro de la hoja que se desplaza). */
async function aLaVista(l: Locator) {
  await l.scrollIntoViewIfNeeded();
}

for (const [i, v] of VARIANTES.entries()) {
  test(`capturas de códigos por Telegram (${v.nombre})`, async ({ browser }) => {
    const d = await sembrar();
    exigirSegundoFactor(await idDe(d.servicioId, d.jefe));
    const { contexto, page } = await equipo(browser, v);
    const pre = v.nombre;
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(d.correo);
    await page.getByLabel("Contraseña").fill(d.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("button", { name: "Registrar huella o cara" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);

    // ── 5. La lista con el estado del envío; el «⋯» con el teléfono; cambiarlo; otro código ──
    await page.goto("/jefatura/accesos");
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
    await foto(page, `${pre}-01-lista`, true);
    await page.getByRole("button", { name: "Acciones para Dra. Julia Prototipo Mora" }).click();
    await expect(page.getByRole("menuitem", { name: "Teléfono: ···· 0134" })).toBeVisible();
    await foto(page, `${pre}-02-menu`);
    await page.getByRole("menuitem", { name: "Mandar otro código de alta" }).click();
    const julia = page.getByRole("dialog", { name: "Dra. Julia Prototipo Mora" });
    await expect(julia.getByRole("button", { name: "Mejor lo comparto yo" })).toBeVisible();
    await foto(page, `${pre}-03-otro-codigo-de-alta`);
    await julia.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("button", { name: "Acciones para Dra. Julia Prototipo Mora" }).click();
    await page.getByRole("menuitem", { name: "Teléfono: ···· 0134" }).click();
    await expect(julia.getByLabel("Número de 10 dígitos")).toHaveValue("999 555 0134");
    await foto(page, `${pre}-04-cambiar-telefono`);
    await julia.getByLabel("Número de 10 dígitos").fill("99955501");
    await expect(julia.getByText("Faltan 2 números.")).toBeVisible();
    await foto(page, `${pre}-05-cambiar-telefono-error`);
    await julia.getByRole("button", { name: "Cancelar" }).click();
    // El nombre largo da vuelta en el título y en la pregunta (sin cortarse).
    await page.getByRole("button", { name: `Acciones para ${LARGO}` }).click();
    await page.getByRole("menuitem", { name: "Mandar otro código de alta" }).click();
    const larga = page.getByRole("dialog", { name: LARGO });
    await expect(
      larga.getByRole("heading", { name: "¿Mandar otro código a Dra. María de los Ángeles?" }),
    ).toBeVisible();
    await foto(page, `${pre}-05b-nombre-largo`);
    await larga.getByRole("button", { name: "Cancelar" }).click();

    // ── 4A. PIN bloqueado: ficha, confirmar, enviado y «No le llegó» ──
    await page
      .locator("li[data-persona]", { hasText: "Dr. Héctor Supuesto Río" })
      .getByRole("button", { name: /^Dr\. Héctor Supuesto Río/ })
      .click();
    const hector = page.getByRole("dialog", { name: "Dr. Héctor Supuesto Río" });
    await expect(hector.getByText("999 555 0177")).toBeVisible();
    await foto(page, `${pre}-06-ficha`);
    await hector.getByText("Mandar código para crear PIN nuevo").click();
    await expect(hector.getByText("Telegram · ···· 0177")).toBeVisible();
    await foto(page, `${pre}-07-confirmar`);
    await hector.getByRole("button", { name: "Confirmar con huella o cara" }).click();
    await expect(hector.getByRole("heading", { name: /^Código enviado a / })).toBeVisible();
    await foto(page, `${pre}-08-enviado`);
    await hector.getByRole("button", { name: "No le llegó: ver el código" }).click();
    await expect(hector.locator("[data-codigo-pin]")).toBeVisible();
    await foto(page, `${pre}-09-ver-el-codigo`);
    await hector.getByRole("button", { name: "Anular este código" }).click();
    await expect(page.getByText("Código anulado. Ya no sirve.")).toBeVisible();

    // ── 1A. Agregar: el formulario con la revisión al escribir ──
    await page.locator("[data-agregar-personas]:visible").click();
    const alta = page.getByRole("dialog", { name: "Agregar personas" });
    await alta.getByLabel("Termina el").fill("2027-01-31");
    await llenarPersonas(alta, [
      { nombre: "Dra. Wendy Recién Llegada", telefono: "9995550101" },
      { nombre: "Dr. Alan Nuevo Ingreso", telefono: "9995550102" },
      { nombre: "Dra. Bety Rotante Demo", telefono: "9995550102" },
      { nombre: LARGO_NUEVO, telefono: "99955501044" },
      { nombre: "Dra. Laura Boceto Paz" },
    ]);
    await expect(alta.getByText("Corrige 3 renglones para continuar.")).toBeVisible();
    await aLaVista(alta.getByLabel("Termina el"));
    await foto(page, `${pre}-10-agregar`);
    await aLaVista(alta.getByRole("button", { name: "Pegar una lista de nombres" }));
    await foto(page, `${pre}-11-agregar-abajo`);
    await alta.getByRole("button", { name: "Pegar una lista de nombres" }).click();
    const pegar = page.getByRole("dialog", { name: "Pegar una lista" });
    await pegar
      .getByLabel("Nombres, uno por renglón")
      .fill("Dr. Darío Ejemplo Sol\nDra. Eva Muestra Ríos");
    await foto(page, `${pre}-12-pegar-lista`);
    await pegar.getByRole("button", { name: "Cancelar" }).click();
    const renglones = alta.locator("[data-renglon-persona]");
    await renglones
      .nth(2)
      .getByLabel(/^Teléfono de /)
      .fill(`99955${i}0191`);
    await renglones
      .nth(3)
      .getByLabel(/^Teléfono de /)
      .fill("");
    await expect(alta.getByText(/^Corrige /)).toHaveCount(0);
    await foto(page, `${pre}-13-agregar-listo`);
    await alta.getByRole("button", { name: "Vista previa (5)" }).click();
    const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
    await expect(previa.getByText("+52 999 555 0101")).toBeVisible();
    await foto(page, `${pre}-14-revisar`);
    await aLaVista(previa.getByText(/^Lee cada número con calma/));
    await foto(page, `${pre}-15-revisar-abajo`);

    // «Enviando códigos…»: la respuesta del servidor se demora para verla.
    await page.route("**/*", async (ruta) => {
      if (ruta.request().method() === "POST" && ruta.request().headers()["next-action"])
        await new Promise((r) => setTimeout(r, 2500));
      await ruta.fallback();
    });
    await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();
    await expect(page.getByRole("heading", { name: "Enviando códigos…" })).toBeVisible();
    await foto(page, `${pre}-16-enviando`);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const resultado = page.getByRole("dialog", { name: "Códigos", exact: true });
    await expect(resultado.getByRole("heading", { name: "5 personas agregadas" })).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, `${pre}-17-enviados`);
    await aLaVista(resultado.getByRole("button", { name: /^Imprimir hoja/ }));
    await foto(page, `${pre}-18-enviados-abajo`);

    // ── 3. Compartir a mano: al volver y, en computadora, copiar ──
    if (v.movil) {
      await conMenuDeCompartir(page, true);
      await resultado
        .getByRole("button", { name: `Compartir el código de ${LARGO_NUEVO}` })
        .click();
      await expect(
        resultado.getByRole("heading", { name: /^¿Le enviaste su código/ }),
      ).toBeVisible();
      await foto(page, `${pre}-19-compartir-al-volver`);
      await resultado.getByRole("button", { name: "Todavía no" }).click();
    }
    await conMenuDeCompartir(page, false);
    await resultado.getByRole("button", { name: `Compartir el código de ${LARGO_NUEVO}` }).click();
    await expect(
      resultado.getByText("En computadora no hay menú de compartir: copia el mensaje."),
    ).toBeVisible();
    await foto(page, `${pre}-20-compartir-copiar`);
    await resultado.getByRole("button", { name: "Listo", exact: true }).last().click();
    await resultado.getByRole("button", { name: "Sí, ya lo envié" }).click();
    await expect(resultado.getByText(/^Lo compartiste tú ·\s/)).toBeVisible();
    await foto(page, `${pre}-21-enviados-con-compartido`);
    await resultado.getByRole("button", { name: "Listo" }).last().click();

    // ── 1B. Telegram no responde y sin saldo ──
    await page.locator("[data-agregar-personas]:visible").click();
    await llenarPersonas(alta, [
      { nombre: "Dr. Ciro Prueba Final", telefono: `99955${i}0192` },
      { nombre: "Dra. Eva Muestra Ríos", telefono: `99955${i}0193` },
    ]);
    await alta.getByRole("button", { name: "Vista previa (2)" }).click();
    await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();
    await expect(resultado.getByRole("heading", { name: "2 personas agregadas" })).toBeVisible();
    await foto(page, `${pre}-22-sin-telegram`);
    await resultado.getByRole("button", { name: "Listo" }).last().click();
    await foto(page, `${pre}-23-lista-despues`, true);

    // ── 6. La colegiada: el moderador agrega igual ──
    await page.goto("/colegiada");
    await page.getByRole("button", { name: "Estrenar la colegiada" }).click();
    await page.getByRole("button", { name: "Agregar personas" }).first().click();
    await llenarPersonas(alta, [
      { nombre: "Dr. Víctor Boceto Ríos", telefono: "9995550141" },
      { nombre: "Enf. Zoe Ejemplo Mar" },
    ]);
    await alta.getByLabel("Servicio de origen (opcional)").fill("Anestesiología");
    await foto(page, `${pre}-24-colegiada-agregar`);
    await aLaVista(alta.getByLabel("Servicio de origen (opcional)"));
    await foto(page, `${pre}-25-colegiada-agregar-abajo`);
    await alta.getByRole("button", { name: "Vista previa (2)" }).click();
    await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();
    await expect(resultado.getByRole("heading", { name: "2 personas agregadas" })).toBeVisible();
    await resultado.getByRole("button", { name: "Listo" }).last().click();
    await expect(page.getByText(/^Entregado por Telegram ·\s/)).toBeVisible();
    await foto(page, `${pre}-26-colegiada-lista`, true);
    await contexto.close();
  });
}
