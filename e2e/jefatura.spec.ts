import { expect, test, type Page } from "@playwright/test";
import { darFoto } from "./apoyo/mi-acceso";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
  clienteDePruebas,
} from "./apoyo/supabase";

// Pantallas de la jefatura (F0-13 y bloque C1) contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

function bd() {
  return clienteDePruebas();
}

async function entrar(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function ordenDelRol(servicioId: string): Promise<string[]> {
  const [{ data: rol }, { data: personas }] = await Promise.all([
    bd()
      .from("medicos_base")
      .select("personal_id, orden_rol")
      .eq("servicio_id", servicioId)
      .not("orden_rol", "is", null)
      .order("orden_rol"),
    bd().from("personal").select("id, nombre_completo").eq("servicio_id", servicioId),
  ]);
  const nombres = new Map((personas ?? []).map((p) => [p.id, p.nombre_completo]));
  return (rol ?? []).map((m) => nombres.get(m.personal_id) ?? "");
}

/** Fecha de Mérida (UTC−6) dentro de `dias` días, AAAA-MM-DD. */
function fechaEn(dias: number): string {
  return new Date(Date.now() - 6 * 3_600_000 + dias * 86_400_000).toISOString().slice(0, 10);
}

test("el jefe entra con su cuenta, ve su inicio y sale", async ({ page }) => {
  const j = await sembrarJefatura();
  await page.goto("/jefatura/rol");
  await expect(page).toHaveURL(/\/entrar\?siguiente=%2Fjefatura%2Frol$/);

  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill("contraseña-equivocada");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("El correo o la contraseña no son correctos.")).toBeVisible();
  await expect(page.getByLabel("Correo")).toHaveValue(j.correo); // no se borra

  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  // Regresa a donde quería ir.
  await expect(page).toHaveURL(/\/jefatura\/rol$/);
  await page.goto("/jefatura");
  await expect(page.getByRole("heading", { level: 1, name: "Tablero del servicio" })).toBeVisible();
  await expect(page.getByText(j.jefe).first()).toBeVisible();
  // Lo que antes estaba en el inicio de la jefatura vive en Configuración › Piso › Guardias y rol.
  await page.goto("/configuracion/piso/guardias");
  await expect(page.getByText(`Sigue: ${j.medicos[0]}`)).toBeVisible(); // sigue en el rol

  // Las pantallas del personal lo mandan a las suyas, sin cerrarle la sesión.
  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/jefatura$/);

  // Salir: en Configuración › Mi cuenta.
  await page.goto("/configuracion/cuenta");
  await page.getByRole("button", { name: "Salir de la jefatura" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/jefatura");
  await expect(page).toHaveURL(/\/entrar/);
});

test("un dispositivo con el enlace del personal no entra a la jefatura", async ({ page }) => {
  const j = await sembrarJefatura();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/jefatura/plantilla");
  await expect(page).toHaveURL(/\/entrar/);
  // Y conserva su sesión de dispositivo.
  await page.goto("/inicio");
  await expect(page.getByText(j.residente).first()).toBeVisible(); // Hoy en el piso, con su nombre
});

test("alta de un médico de base en embudo: entra a la lista y al final del rol", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  await page.goto("/jefatura/plantilla/alta");
  await page.getByRole("textbox").fill("Dr. Alta Prueba Ficticia");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("textbox").fill("88001122");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByText("Vespertino", { exact: true }).click();
  await page.getByText("Sí, al final del rol").click();
  await expect(page.getByRole("heading", { name: "Revisa antes de guardar" })).toBeVisible();
  await page.getByRole("button", { name: "Dar de alta" }).click();
  await expect(page.getByRole("heading", { name: "Alta guardada" })).toBeVisible();

  expect(await ordenDelRol(j.servicioId)).toEqual([...j.medicos, "Dr. Alta Prueba Ficticia"]);
  await page.getByRole("link", { name: "Ver médicos de base" }).click();
  await expect(
    page.locator("tr[data-clave]", { hasText: "Dr. Alta Prueba Ficticia" }),
  ).toBeVisible();
});

test("el rol se reordena con flechas y se deshace en un toque", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  await page.goto("/jefatura/rol");
  const [uno, dos, tres] = j.medicos;
  await page.getByRole("button", { name: `Bajar a ${uno}` }).click();
  await expect(page.getByText(`${uno} bajó al lugar 2.`)).toBeVisible();
  await expect.poll(() => ordenDelRol(j.servicioId)).toEqual([dos, uno, tres]);

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByText("Se deshizo el cambio.")).toBeVisible();
  await expect.poll(() => ordenDelRol(j.servicioId)).toEqual([uno, dos, tres]);
});

test("una ausencia saca al médico del rol mientras dura", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  await page.goto("/jefatura/plantilla");
  await page.locator("tr[data-clave]", { hasText: j.medicos[0] }).locator("td").nth(3).click();
  const ficha = page.getByRole("complementary", { name: j.medicos[0] });
  await expect(ficha).toBeVisible();
  await ficha.getByRole("link", { name: "Registrar ausencia…" }).click();

  await page.getByText("Vacaciones", { exact: true }).click();
  await expect(page.getByLabel("¿Desde qué día?")).toHaveValue(fechaEn(0));
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByLabel("¿Hasta qué día?").fill(fechaEn(7));
  await page.getByRole("button", { name: "Revisar" }).click();
  await page.getByRole("button", { name: "Guardar ausencia" }).click();
  await expect(page.getByRole("heading", { name: "Ausencia guardada" })).toBeVisible();

  await page.goto("/jefatura/rol");
  const fila = page.getByRole("listitem").filter({ hasText: j.medicos[0] });
  await expect(fila.getByText(/Ausente hasta el/)).toBeVisible();
  const sigue = page.getByRole("listitem").filter({ hasText: j.medicos[1] });
  await expect(sigue.getByText("Sigue", { exact: true })).toBeVisible();
});

test("camas censables: se guardan como versión nueva y se deshacen", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  await page.goto("/jefatura/servicio");
  await page.getByRole("button", { name: /Camas censables/ }).click();
  const tarjeta = page.getByRole("dialog", { name: "Camas censables" });
  await tarjeta.getByRole("spinbutton").fill("24");
  await tarjeta.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Camas censables: 24.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Camas censables\s*24/ })).toBeVisible();
  await expect(page.getByText("Versión 2", { exact: true })).toBeVisible();

  const { data } = await bd()
    .from("configuracion_historial")
    .select("version")
    .eq("servicio_id", j.servicioId);
  expect(data?.map((v) => v.version).sort()).toEqual([1, 2]);

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(
    page.getByRole("button", { name: /Camas censables\s*Sin configurar/ }),
  ).toBeVisible();
});

test("turnos: se encienden y el jefe da uno fuera de cupo", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  await page.goto("/jefatura/turnos");
  await page.getByRole("switch", { name: "Dar turnos" }).check();
  await expect(page.getByText("Turnos encendidos. Revisa días, horario y cupo.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Días\s*Lun a vie/ })).toBeVisible();

  await page.getByRole("button", { name: "Dar un turno fuera de cupo…" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Turno fuera de cupo" });
  await tarjeta.getByLabel("Nombre del paciente").fill("Paciente Ficticio Turno");
  await tarjeta.getByText("Conflicto", { exact: true }).click();
  await tarjeta.getByRole("button", { name: "Dar turno" }).click();
  await expect(page.getByText(/^Turno 1 para Paciente Ficticio Turno/)).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Paciente Ficticio Turno" }),
  ).toBeVisible();
});

test("turnos: el cierre puede ser 24:00 (fin del día) de un toque", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  await page.goto("/jefatura/turnos");
  await page.getByRole("switch", { name: "Dar turnos" }).check();
  await expect(page.getByText("Turnos encendidos. Revisa días, horario y cupo.")).toBeVisible();
  await page.getByRole("button", { name: /^Cierra/ }).click();
  const tarjeta = page.getByRole("dialog", { name: "Hora de cierre" });
  await tarjeta.getByRole("button", { name: "Hasta el fin del día (24:00)" }).click();
  await expect(page.getByText("Hora de cierre: 24:00.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Cierra\s*24:00/ })).toBeVisible();
  const { data } = await bd()
    .from("configuracion_servicio")
    .select("turnos_atencion")
    .eq("servicio_id", j.servicioId)
    .single();
  expect((data?.turnos_atencion as { cierra: string }).cierra).toBe("24:00");
});

test("cada persona tiene su enlace: crear, copiar, revocar y cerrar sin tocar a otros", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  await entrar(page, j);

  // Otra persona ya tiene su dispositivo dentro.
  const ajeno = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const celularMedico = await ajeno.newPage();
  await celularMedico.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(celularMedico.getByText(j.medicos[0]).first()).toBeVisible(); // Hoy en el piso, con su nombre

  // El jefe crea el enlace del residente desde su ficha.
  await page.goto("/jefatura/residentes");
  await page.locator("tr[data-clave]", { hasText: j.residente }).locator("td").nth(3).click();
  const ficha = page.getByRole("complementary", { name: j.residente });
  await ficha.getByRole("button", { name: "Crear enlace" }).click();
  const tarjeta = page.getByRole("dialog", { name: `Enlace de ${j.residente}` });
  // La tarjeta se materializa con resorte: hasta su primer cuadro tiene visibility:hidden y
  // innerText devuelve "" (así falló en CI). Se espera a que se vea y se lee el texto del nodo.
  await expect(tarjeta.locator("[data-enlace]")).toBeVisible();
  await expect(tarjeta.locator("[data-enlace]")).toHaveText(
    /^https?:\/\/[^/\s]+\/e\/[A-Za-z0-9_-]{43}$/,
  );
  const enlace = ((await tarjeta.locator("[data-enlace]").textContent()) ?? "").trim();
  await tarjeta.getByRole("button", { name: "Listo" }).click();

  // Al abrirlo entra directo con su nombre, sin elegirlo. Sin PIN de 6 todavía, la transición de
  // Acceso (0808) le ofrece crearlo; «Después» entra con el enlace esta vez (su foto ya está: el
  // paso de la foto se prueba en acceso-transicion.spec.ts).
  darFoto(await idDe(j.servicioId, j.residente));
  const propio = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const celular = await propio.newPage();
  await celular.goto(new URL(enlace).pathname);
  await expect(celular).toHaveURL(/\/bienvenida$/);
  await celular.getByRole("button", { name: "Después" }).click();
  await celular.getByRole("button", { name: "Continuar" }).click();
  // Teléfono recién dado de alta: primero lo protege (aquí sin huella: PIN; 0081).
  await expect(celular).toHaveURL(/\/proteger$/);
  await celular.getByRole("button", { name: "Crear mi PIN" }).click();
  await celular.getByLabel("PIN nuevo").fill("583920");
  await celular.getByLabel("Escríbelo otra vez").fill("583920");
  await celular.getByRole("button", { name: "Guardar PIN" }).click();
  await expect(celular).toHaveURL(/\/hoy$/);
  await expect(celular.getByText(j.residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  // Revocar saca su dispositivo y no el del médico («Regenerar enlace» ya no existe:
  // especificación de Acceso §7).
  await page.reload();
  await page.locator("tr[data-clave]", { hasText: j.residente }).locator("td").nth(3).click();
  await expect(ficha.getByRole("button", { name: "Regenerar enlace…" })).toHaveCount(0);
  await ficha.getByRole("button", { name: "Revocar enlace…" }).click();
  await page.getByRole("button", { name: "Revocar", exact: true }).click();
  await expect(page.getByText(`Enlace de ${j.residente} revocado`).first()).toBeVisible();
  await celular.goto("/inicio");
  await expect(celular).toHaveURL(/\/sin-acceso$/);
  await celularMedico.goto("/inicio");
  await expect(celularMedico.getByText(j.medicos[0]).first()).toBeVisible(); // Hoy en el piso, con su nombre

  // La lista de dispositivos permite cerrar el del médico.
  await page.goto("/jefatura/dispositivos");
  const fila = page.getByRole("listitem").filter({ hasText: j.medicos[0] });
  await fila.getByRole("button", { name: `Opciones de ${j.medicos[0]}` }).click();
  await page.getByRole("menuitem", { name: "Cerrar este dispositivo" }).click();
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(page.getByText(`Se cerró el dispositivo de ${j.medicos[0]}.`)).toBeVisible();
  await celularMedico.goto("/inicio");
  await expect(celularMedico).toHaveURL(/\/sin-acceso$/);
  await propio.close();
  await ajeno.close();
});

test("dar de baja a alguien cierra solo sus dispositivos", async ({ page, browser }) => {
  const j = await sembrarJefatura();
  await entrar(page, j);
  const contexto = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const suyo = await contexto.newPage();
  await suyo.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  const otroContexto = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const otro = await otroContexto.newPage();
  await otro.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[1])}`);
  await expect(otro.getByText(j.medicos[1]).first()).toBeVisible(); // Hoy en el piso, con su nombre

  await page.goto("/jefatura/residentes");
  await page.locator("tr[data-clave]", { hasText: j.residente }).locator("td").nth(3).click();
  await page
    .getByRole("complementary", { name: j.residente })
    .getByRole("button", { name: "Dar de baja…" })
    .click();
  await page.getByRole("button", { name: "Dar de baja", exact: true }).click();
  await expect(page.getByText(`${j.residente} quedó inactivo.`).first()).toBeVisible();

  await suyo.goto("/inicio");
  await expect(suyo).toHaveURL(/\/sin-acceso$/);
  await otro.goto("/inicio");
  await expect(otro.getByText(j.medicos[1]).first()).toBeVisible(); // Hoy en el piso, con su nombre
  await contexto.close();
  await otroContexto.close();
});
