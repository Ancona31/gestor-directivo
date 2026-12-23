import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  compartirCodigoDe,
  esperarResultado,
  llenarPersonas,
  simularMenuDeCompartir,
  textosCompartidos,
} from "./apoyo/agregar-personas";
import { abrirHospital, escribirCodigo, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Proveedores en Jefatura › Accesos (maqueta acceso-telegram.html, 9A y 9B; 0819–0820) y el botón
// «Entregar códigos a los N que faltan». Telegram es el simulador de las pruebas
// (TELEGRAM_GATEWAY_SIMULADO=1): …91 sin Telegram; otro, entregado. Nombres, empresas y teléfonos
// (999 555 01xx) ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

function proveedorId(servicioId: string, nombre: string): string {
  return psql(`select id from public.personal
                where servicio_id = '${uuid(servicioId)}' and tipo = 'proveedor' and activo
                  and nombre_completo = '${nombre.replace(/'/g, "''")}'`);
}

function telefono(personaId: string, numero: string) {
  psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
        select id, unidad_id, servicio_id, '${numero}', id from public.personal where id = '${uuid(personaId)}'`);
}

test("proveedores: alta con resultados mixtos, entrada hasta /proveedor, dispositivos, datos y baja", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const sufijo = randomBytes(2).toString("hex");
  const empresa = `Osteosíntesis Demo ${sufijo}, S.A.`;
  const pablo = `Lic. Pablo Representante ${sufijo}`;
  const rita = `Ing. Rita Ventas ${sufijo}`;
  const saul = `Lic. Saúl Implantes ${sufijo}`;
  await simularMenuDeCompartir(page);
  await entrarJefe(page, j);
  await page.goto("/jefatura/accesos");
  const contador = page.getByRole("region", { name: "Cambio a PIN" });
  const antes = (await contador.textContent())?.match(/(\d+) de (\d+)/)?.[0];
  expect(antes).toBeTruthy();
  const seccion = page.locator("[data-proveedores]");
  await expect(seccion.getByText("Aún no hay proveedores con acceso.")).toBeVisible();
  await expect(
    seccion.getByText(
      "Solo ven su página de solicitudes de material. No ven Piso ni la colegiada.",
    ),
  ).toBeVisible();

  // ── 9B. Agregar proveedores: la empresa arriba y el mismo formulario por persona ──
  await seccion.getByRole("button", { name: "Agregar proveedores" }).click();
  const alta = page.getByRole("dialog", { name: "Agregar proveedores" });
  await expect(alta.getByText("La misma para toda la lista")).toBeVisible();
  await llenarPersonas(alta, [
    { nombre: pablo, telefono: "9995550101" },
    { nombre: rita, telefono: "9995550191" },
    { nombre: saul },
  ]);
  // Sin empresa no se avanza.
  await expect(alta.getByRole("button", { name: "Vista previa (3)" })).toBeDisabled();
  await expect(alta.getByText("Escribe la empresa para continuar.")).toBeVisible();
  await alta.getByLabel("Empresa").fill(empresa);
  await alta.getByRole("button", { name: "Vista previa (3)" }).click();
  const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
  await expect(previa.getByText("+52 999 555 0101")).toBeVisible();
  await expect(previa.getByText(`3 proveedores de ${empresa}.`, { exact: false })).toBeVisible();
  await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();

  // Resultado mixto: entregado por Telegram, sin Telegram y sin teléfono.
  const resultado = await esperarResultado(page, "3 personas agregadas");
  const entregados = resultado.getByRole("region", { name: "Entregados" });
  const faltan = resultado.getByRole("region", { name: "Faltan por entregar" });
  await expect(entregados.locator("li", { hasText: pablo })).toBeVisible();
  await expect(faltan.locator("li", { hasText: rita })).toContainText(
    "Ese número no tiene Telegram",
  );
  await expect(faltan.locator("li", { hasText: saul })).toContainText("Sin teléfono");
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (2)" })).toBeVisible();
  // Compartir a mano el de Saúl: el mensaje completo trae su código de 4 números.
  await compartirCodigoDe(page, resultado, saul);
  await expect(resultado.getByRole("heading", { name: /^¿Le enviaste su código/ })).toBeVisible();
  const [mensaje] = await textosCompartidos(page);
  expect(mensaje).toContain("Toca «Tengo un código» y escribe tu nombre");
  const codigo = mensaje.match(/Tu código: (\d{4})\b/)?.[1];
  expect(codigo).toMatch(/^\d{4}$/);
  await resultado.getByRole("button", { name: "Sí, ya lo envié" }).click();
  await resultado.getByRole("button", { name: "Listo" }).last().click();

  // En la base: tres proveedores del servicio, de esa empresa; los envíos en la bitácora.
  expect(
    psql(`select count(*) from public.proveedores_miembros
           where servicio_id = '${j.servicioId}' and empresa_nombre = '${empresa}'`),
  ).toBe("3");
  expect(
    psql(`select string_agg(estado, ',' order by estado) from public.envios_codigo
           where servicio_id = '${j.servicioId}'`),
  ).toBe("compartido,entregado,sin_telegram");

  // La lista: debajo del personal, con su empresa y su estado; el contador no cambia.
  await expect(seccion.locator("li[data-persona]")).toHaveCount(3);
  const filaSaul = seccion.locator("li[data-persona]", { hasText: saul });
  await expect(filaSaul).toContainText(empresa);
  await expect(filaSaul).toContainText("Falta crear PIN");
  await expect(seccion.locator("li[data-persona]", { hasText: pablo })).toContainText(
    "Entregado por Telegram",
  );
  expect((await contador.textContent())?.match(/(\d+) de (\d+)/)?.[0]).toBe(antes);
  // Tampoco entran en los filtros del personal.
  await expect(page.getByRole("list", { name: "Personas" }).getByText(saul)).toHaveCount(0);

  // ── El proveedor entra con su nombre, el código de 4 y su PIN de 6, hasta /proveedor ──
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await contexto.newPage();
  await abrirHospital(tel, hospital);
  await tel.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(tel, saul, codigo!);
  await expect(tel.getByRole("heading", { name: `Hola, ${saul}` })).toBeVisible();
  await tel.getByRole("button", { name: "Continuar" }).click();
  await expect(tel).toHaveURL(/\/bienvenida$/);
  await escribirPin(tel, "482615");
  await expect(tel.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(tel, "482615");
  await tel.getByRole("button", { name: "Empezar" }).click();
  await expect(tel).toHaveURL(/\/proveedor$/);
  await expect(tel.getByRole("heading", { name: empresa, exact: true })).toBeVisible();
  await expect(tel.getByText(`${saul} · Proveedor de material`, { exact: true })).toBeVisible();

  // ── Jefatura › Dispositivos: su nombre y «Proveedor · empresa» (0820) ──
  await page.goto("/jefatura/dispositivos");
  const suFila = page.getByRole("listitem").filter({ hasText: saul });
  await expect(suFila).toBeVisible();
  await expect(suFila).toContainText(`Proveedor · ${empresa}`);
  await expect(page.getByText("Sin nombre elegido")).toHaveCount(0);

  // ── «Cambiar datos»: nombre y empresa; las empresas que ya existen se sugieren ──
  await page.goto("/jefatura/accesos");
  await page.getByRole("button", { name: `Acciones para ${saul}` }).click();
  await expect(
    page.getByRole("menuitem", { name: "Mandar código para crear PIN nuevo" }),
  ).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Cerrar sus equipos" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Cambiar datos" }).click();
  const ficha = page.getByRole("dialog", { name: saul });
  await expect(
    ficha.getByRole("heading", { name: /^Datos de Lic\. Saúl Implantes/ }),
  ).toBeVisible();
  // Su empresa no está en Material: la cuenta existe, pero lo dice.
  await expect(ficha.getByText(/^Esta empresa no está activa en Material/)).toBeVisible();
  const nueva = `Placas y Clavos ${sufijo}`;
  await ficha.getByLabel("Empresa").fill(nueva);
  await ficha.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Datos guardados.")).toBeVisible();
  await expect(seccion.locator("li[data-persona]", { hasText: saul })).toContainText(nueva);
  await tel.reload();
  await expect(tel.getByRole("heading", { name: nueva, exact: true })).toBeVisible();
  // Al agregar más, al escribir aparecen las empresas que ya existen.
  await seccion.getByRole("button", { name: "Agregar proveedores" }).click();
  await alta.getByLabel("Empresa").fill("osteo");
  await alta.getByRole("option").getByRole("button", { name: empresa }).click();
  await expect(alta.getByLabel("Empresa")).toHaveValue(empresa);
  await alta.getByRole("button", { name: "Cancelar" }).click();

  // ── «Dar de baja»: su confirmación; deja de entrar ──
  const sesiones = psql(`select count(*) from public.sesiones_dispositivo
                          where personal_declarado_id = '${proveedorId(j.servicioId, saul)}'
                            and revocada_en is null`);
  expect(sesiones).toBe("1");
  await page.getByRole("button", { name: `Acciones para ${saul}` }).click();
  await page.getByRole("menuitem", { name: "Dar de baja" }).click();
  const alerta = page.getByRole("alertdialog");
  await expect(alerta).toContainText(
    "Deja de entrar desde este momento, en todos sus equipos. Lo que confirmó se conserva.",
  );
  await alerta.getByRole("button", { name: "Dar de baja" }).click();
  await expect(page.getByText("Dado de baja.")).toBeVisible();
  await expect(seccion.locator("li[data-persona]", { hasText: saul })).toHaveCount(0);
  await tel.goto("/proveedor");
  await expect(tel).not.toHaveURL(/\/proveedor$/);
  await contexto.close();
});

test("alta en un paso: con una empresa de Material la cuenta queda ligada, y cambiar el nombre no la suelta", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  const sufijo = randomBytes(2).toString("hex");
  const empresa = `Implantes Ficticios ${sufijo}`;
  const nombre = `Lic. Nora Representante ${sufijo}`;
  const jefe = `(select id from public.personal where servicio_id = '${uuid(j.servicioId)}'
                  and tipo = 'medico_base' order by creado_en, id limit 1)`;
  const id = psql(`insert into public.empresas_proveedoras
                     (unidad_id, servicio_id, nombre, creado_por, actualizado_por)
                   select unidad_id, id, '${empresa}', ${jefe}, ${jefe}
                     from public.servicios where id = '${j.servicioId}' returning id`);
  const ligadaA = () =>
    psql(`select m.referencia_externa from public.proveedores_miembros m
           where m.servicio_id = '${j.servicioId}'`);
  await entrarJefe(page, j);
  await page.goto("/jefatura/accesos");
  const seccion = page.locator("[data-proveedores]");
  await seccion.getByRole("button", { name: "Agregar proveedores" }).click();
  const alta = page.getByRole("dialog", { name: "Agregar proveedores" });
  await llenarPersonas(alta, [{ nombre }]);
  // Sin escribir: al enfocar el campo vacío ya se ve la de Material.
  await alta.getByLabel("Empresa").click();
  await alta.getByRole("option").getByRole("button", { name: empresa }).click();
  await expect(alta.getByText(/^Esta empresa no está activa/)).toHaveCount(0);
  await alta.getByRole("button", { name: "Vista previa (1)" }).click();
  await page
    .getByRole("dialog", { name: "Revisa antes de enviar" })
    .getByRole("button", { name: "Agregar y enviar códigos", exact: true })
    .click();
  const resultado = await esperarResultado(page, "1 persona agregada");
  expect(ligadaA()).toBe(id);
  await resultado.getByRole("button", { name: "Listo" }).last().click();

  await page.getByRole("button", { name: `Acciones para ${nombre}` }).click();
  await page.getByRole("menuitem", { name: "Cambiar datos" }).click();
  const ficha = page.getByRole("dialog", { name: nombre });
  await expect(ficha.getByText("Verá las solicitudes de material de esa empresa.")).toBeVisible();
  await ficha.getByLabel("Nombre").fill(`${nombre} Bis`);
  await ficha.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Datos guardados.")).toBeVisible();
  expect(ligadaA()).toBe(id);
});

test("«Entregar códigos a los N que faltan»: código nuevo a cada quien sin PIN, por Telegram si se puede", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  const ids = await Promise.all([...j.medicos, j.residente].map((n) => idDe(j.servicioId, n)));
  // Uno ya tiene PIN (no le toca); dos tienen teléfono (…0101 entregado, …0191 sin Telegram).
  darPin(ids[0], "246810");
  telefono(ids[1], "9995550101");
  telefono(ids[2], "9995550191");
  // Un proveedor sin PIN no cuenta aquí (tiene su propia lista).
  psql(`with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                   select unidad_id, id, 'proveedor', 'Proveedor Fuera Lista' from public.servicios
                    where id = '${j.servicioId}' returning id, unidad_id, servicio_id)
        insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
        select id, unidad_id, servicio_id, 'Empresa Demo' from p`);
  await entrarJefe(page, j);
  await page.goto("/jefatura/accesos");
  const boton = page.getByRole("button", { name: "Entregar códigos a los 3 que faltan" });
  await expect(boton).toBeVisible();
  await boton.click();
  const alerta = page.getByRole("alertdialog");
  await expect(alerta).toContainText(
    "Se mandará un código nuevo a 3 personas; su código anterior deja de servir.",
  );
  await alerta.getByRole("button", { name: "Entregar" }).click();
  const resultado = await esperarResultado(page, "3 códigos nuevos");
  await expect(
    resultado.getByRole("region", { name: "Entregados" }).locator("li", { hasText: j.medicos[1] }),
  ).toBeVisible();
  const faltan = resultado.getByRole("region", { name: "Faltan por entregar" });
  await expect(faltan.locator("li", { hasText: j.medicos[2] })).toContainText(
    "Ese número no tiene Telegram",
  );
  await expect(faltan.locator("li", { hasText: j.residente })).toContainText("Sin teléfono");
  await expect(
    faltan.getByRole("button", { name: `Compartir el código de ${j.residente}` }),
  ).toBeVisible();
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (2)" })).toBeVisible();
  expect(
    psql(`select count(*) from privado.codigos_acceso
           where servicio_id = '${j.servicioId}' and tipo = 'alta' and usado_en is null and anulado_en is null`),
  ).toBe("3");
  expect(
    psql(`select string_agg(estado, ',' order by estado) from public.envios_codigo
           where servicio_id = '${j.servicioId}'`),
  ).toBe("entregado,sin_telegram");
  // La hoja de respaldo: solo los que faltan.
  await resultado.getByRole("button", { name: "Imprimir hoja (2)" }).click();
  const hoja = page.locator("[data-hoja-codigos]");
  await expect(hoja.getByText(j.residente).first()).toBeVisible();
  await expect(hoja.getByText(j.medicos[2]).first()).toBeVisible();
  await expect(hoja.getByText(j.medicos[1])).toHaveCount(0);
});
