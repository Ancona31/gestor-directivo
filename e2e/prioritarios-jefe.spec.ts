import { expect, test, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion, recibeToques } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Prioritarios del jefe (h1; 0380): el jefe marca → todo residente ve el aviso con «Enterado» y la
 * franja fija → «Voy yo» → «Hecho»; dos residentes compiten por «Voy yo» y no hay error; a la hora
 * la realerta interrumpe solo a quien puede actuar (guardia activa); «No se pudo» le llega al jefe;
 * un solo botón relleno por pantalla. Datos ficticios; sin depender de la hora del día: el reloj del
 * prioritario se mueve en la base (la lectura deriva la ronda al leer).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({
  viewport: { width: 1280, height: 860 },
  extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  serviceWorkers: "block",
  actionTimeout: 15_000,
});

const nss = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  /** Guardia A (la de hoy): j.residente (R2) y DOS (R1). Guardia B: TRES (R3), no está de guardia. */
  dos: string;
  tres: string;
  estanciaId: string;
  paciente: string;
  pendienteId: string;
  texto: string;
}

async function escenario(texto = "Interconsulta a Hematología"): Promise<Escenario> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const dos = `Residente Dos ${sufijo}`;
  const tres = `Residente Tres ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: dos, grado: "R1", guardia: "A" },
      { nombre: tres, grado: "R3", guardia: "B" },
    ],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const paciente = `Paciente Prueba Prioritario ${sufijo}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: `P-${sufijo.slice(0, 3)}`,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const r = await d
    .schema("app")
    .rpc("fn_crear_pendiente", { p_estancia: estanciaId, p_tipo: "otro", p_descripcion: texto });
  if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  return { j, dos, tres, estanciaId, paciente, pendienteId: (r.data as { id: string }).id, texto };
}

async function clienteJefe(j: Jefatura) {
  const c = clienteAnonimo();
  const { error } = await c.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
  if (error) throw new Error(`jefe: ${error.message}`);
  return c;
}

async function marcar(e: Escenario, para: string | null = null) {
  const c = await clienteJefe(e.j);
  const paraId = para ? await idDe(e.j.servicioId, para) : undefined;
  const { data, error } = await c.schema("app").rpc("fn_prioridad_marcar", {
    p_pendiente: e.pendienteId,
    ...(paraId ? { p_para: paraId } : {}),
  });
  if (error) throw new Error(`marcar: ${error.message}`);
  return (data as { prioridad_id: string }).prioridad_id;
}

async function entrarPersona(browser: Browser, j: Jefatura, nombre: string): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

const aviso = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.locator("[data-aviso-prioritario]") })
    .last();

/** Hoy con el aviso respondido («Enterado»), si lo hay. */
async function hoyEnterado(page: Page, titulo: RegExp) {
  await page.goto("/hoy");
  const hoja = aviso(page);
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja).toContainText(titulo);
  const enterado = hoja.getByRole("button", { name: "Enterado" });
  await esperarHidratacion(enterado);
  await enterado.click();
  await expect(hoja).toBeHidden();
}

/** Mueve el reloj del prioritario (y de sus vistos) N minutos al pasado, en la base. */
function atrasar(prioridadId: string, minutos: number) {
  if (!/^[0-9a-f-]{36}$/.test(prioridadId)) throw new Error("id inválido");
  const m = Math.trunc(minutos);
  psql(`begin;
        alter table public.pendiente_prioridades disable trigger fija;
        alter table public.prioridad_avisos_vistos disable trigger inmutable;
        update public.pendiente_prioridades set marcada_en = marcada_en - make_interval(mins => ${m})
         where id = '${prioridadId}';
        update public.prioridad_avisos_vistos set desde = desde - make_interval(mins => ${m})
         where prioridad_id = '${prioridadId}';
        alter table public.pendiente_prioridades enable trigger fija;
        alter table public.prioridad_avisos_vistos enable trigger inmutable;
        commit;`);
}

const rellenos = (page: Page) =>
  page.locator("#contenido :is(button, a).bg-acento-solido:not(.sr-only):visible");

test("el jefe marca desde la ficha → aviso a todos con «Enterado» → «Voy yo» → «Hecho» → el jefe ve cuánto tardó", async ({
  page,
  browser,
}) => {
  const e = await escenario();
  // El jefe marca desde la ficha (bandera del renglón), «a quien lo tome», con nota.
  await entrarJefe(page, e.j);
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  const ficha = page.getByRole("dialog", { name: e.paciente, exact: true });
  await expect(ficha).toBeVisible({ timeout: 20_000 });
  const bandera = ficha.locator(`[data-marcar-prioritario="${e.pendienteId}"]`);
  await esperarHidratacion(bandera);
  await bandera.click();
  const hojaMarcar = page.getByRole("dialog", { name: "Marcar como prioritario" });
  await expect(hojaMarcar).toBeVisible();
  // «Para» en su renglón (z1): «A quien lo tome» por omisión, a la derecha.
  await expect(hojaMarcar.locator('[data-renglon="para"] [data-valor]')).toHaveText(
    "A quien lo tome",
  );
  await hojaMarcar.getByLabel("Nota (opcional)").fill("antes del pase");
  await hojaMarcar.getByRole("button", { name: "Marcar prioritario" }).click();
  await expect(page.getByText(/Tienes 1 prioritario abierto/)).toBeVisible();
  // En la ficha: la marca destacada, distinta de «Del jefe».
  await expect(ficha.locator(`[data-prioritario-ficha="${e.pendienteId}"]`)).toContainText(
    "El jefe marcó esto como prioritario",
  );

  // Res Dos (guardia de hoy) y Res Tres (otra guardia): los dos reciben el primer aviso.
  const dos = await entrarPersona(browser, e.j, e.dos);
  const tres = await entrarPersona(browser, e.j, e.tres);
  await hoyEnterado(dos, /El jefe marcó un pendiente como prioritario/);
  await hoyEnterado(tres, /El jefe marcó un pendiente como prioritario/);
  // Enterado una vez por persona: al volver, ya no sale; la franja se queda.
  await dos.reload();
  const franja = dos.locator("[data-franja-prioritarios]");
  await expect(franja).toHaveAttribute("data-franja-prioritarios", "tarjeta");
  await expect(franja).toContainText(e.texto);
  await expect(franja).toContainText("«antes del pase»");
  await expect(aviso(dos)).toHaveCount(0);
  // El panel ES la tarjeta «Ahora»; el único botón relleno es «Ir a Pendientes».
  await expect(dos.locator("[data-ahora]")).toHaveCount(1);
  await expect(rellenos(dos)).toHaveCount(1);

  const voy = franja.getByRole("button", { name: "Voy yo" });
  await esperarHidratacion(voy);
  await voy.click();
  await expect(dos.getByText("Es tuyo")).toBeVisible();
  const hecho = franja.getByRole("button", { name: "Hecho" });
  await expect(hecho).toBeVisible();
  await expect(rellenos(dos)).toHaveCount(1);
  // Para Res Tres ya no es libre: lo ve en una línea con quién lo tiene (sin botón relleno propio).
  await tres.reload();
  const lineaTres = tres.locator("[data-franja-prioritarios]");
  await expect(lineaTres).toHaveAttribute("data-franja-prioritarios", "linea");
  await expect(lineaTres).toContainText("Lo tiene R1");
  await expect(rellenos(tres)).toHaveCount(1);

  await recibeToques(dos);
  await hecho.click();
  // «Otro» se cierra con un toque (p9): sin «¿Quedó hecho?».
  await expect(dos.getByRole("dialog", { name: "¿Quedó hecho?" })).toHaveCount(0);
  await expect(dos.locator("[data-franja-prioritarios]")).toHaveCount(0, { timeout: 20_000 });

  // El jefe: «Mis prioritarios» dice el hecho del día y cuánto tardó.
  await page.goto("/jefatura");
  const tarjeta = page.locator("[data-prioritarios-tablero]");
  await expect(tarjeta.locator("[data-resumen-prioritarios]")).toContainText("1 hecho hoy");
  await expect(page.locator("[data-prioritarios-del-dia]")).toContainText(
    /Hecho por R1 \S+ en \d+ min/,
  );
  await dos.context().close();
  await tres.context().close();
});

test("dos residentes tocan «Voy yo» a la vez: uno se lo queda y el otro lee quién; sin error", async ({
  browser,
}) => {
  const e = await escenario("Llamar a banco de sangre");
  const uno = await entrarPersona(browser, e.j, e.j.residente);
  const dos = await entrarPersona(browser, e.j, e.dos);
  await uno.goto("/hoy");
  await dos.goto("/hoy");
  await expect(uno.locator("[data-franja-prioritarios]")).toHaveCount(0);
  // Con Resumen de piso abierto, el sondeo (25 s) trae el aviso sin recargar: menos de 30 s.
  await marcar(e);
  for (const p of [uno, dos]) {
    const hoja = aviso(p);
    await expect(hoja).toBeVisible({ timeout: 35_000 });
    await expect(hoja).toContainText("El jefe marcó un pendiente como prioritario");
    await hoja.getByRole("button", { name: "Enterado" }).click();
    await expect(hoja).toBeHidden();
  }
  const b1 = uno.locator("[data-franja-prioritarios]").getByRole("button", { name: "Voy yo" });
  const b2 = dos.locator("[data-franja-prioritarios]").getByRole("button", { name: "Voy yo" });
  await esperarHidratacion(b1);
  await esperarHidratacion(b2);
  await Promise.all([b1.click(), b2.click()]);
  // Cada quien recibe su respuesta: uno «Es tuyo», el otro «Ya lo tomó …» (nunca un error).
  const respuesta = async (p: Page) => {
    const r = p.getByText("Es tuyo").or(p.getByText(/Ya lo tomó/));
    await expect(r.first()).toBeVisible({ timeout: 20_000 });
    return (await p.getByText("Es tuyo").count()) > 0 ? "gano" : "perdio";
  };
  const resultados = [await respuesta(uno), await respuesta(dos)].sort();
  expect(resultados).toEqual(["gano", "perdio"]);
  const vigentes = psql(`select count(*) from public.pendiente_tomas
                          where pendiente_id = '${e.pendienteId}' and soltada_en is null`);
  expect(vigentes).toBe("1");
  await uno.context().close();
  await dos.context().close();
});

test("a la hora, la realerta interrumpe solo a quien puede actuar; los demás lo ven fijo", async ({
  browser,
}) => {
  const e = await escenario("Solicitar ambulancia para traslado");
  const prioridad = await marcar(e);
  const uno = await entrarPersona(browser, e.j, e.j.residente);
  const tres = await entrarPersona(browser, e.j, e.tres);
  await hoyEnterado(uno, /El jefe marcó/);
  await hoyEnterado(tres, /El jefe marcó/);
  // Sin «Voy yo» ni dirigido: quien puede actuar es la guardia activa (A: Uno), no Tres (B).
  atrasar(prioridad, 61);
  await uno.reload();
  const hojaUno = aviso(uno);
  await expect(hojaUno).toBeVisible({ timeout: 20_000 });
  await expect(hojaUno).toContainText("Este pendiente prioritario sigue sin resolver");
  await expect(hojaUno).toContainText(/Lleva 1 h \d+ min sin resolverse/);
  await tres.reload();
  await expect(tres.locator("[data-franja-prioritarios]")).toContainText(e.texto);
  await expect(tres.locator("[data-franja-prioritarios]")).toContainText(/hace 1 h/);
  await expect(aviso(tres)).toHaveCount(0);
  // «Enterado» de la ronda: no vuelve a salir en esa hora.
  const enterado = hojaUno.getByRole("button", { name: "Enterado" });
  await esperarHidratacion(enterado);
  await enterado.click();
  await uno.reload();
  await expect(uno.locator("[data-franja-prioritarios]")).toBeVisible();
  await expect(aviso(uno)).toHaveCount(0);
  await uno.context().close();
  await tres.context().close();
});

test("«No se pudo» con motivo le llega al jefe; sigue fijo hasta que él decide", async ({
  page,
  browser,
}) => {
  const e = await escenario("Recabar consentimiento con la familia");
  const res = await entrarPersona(browser, e.j, e.j.residente);
  await marcar(e, e.j.residente);
  await hoyEnterado(res, /El jefe asignó un pendiente prioritario/);
  const franja = res.locator("[data-franja-prioritarios]");
  await expect(franja).toContainText("Te lo asignó el jefe");
  const voy = franja.getByRole("button", { name: "Voy yo" });
  await esperarHidratacion(voy);
  await voy.click();
  await expect(franja.getByRole("button", { name: "Hecho" })).toBeEnabled();
  await recibeToques(res);
  await franja.getByRole("button", { name: "No se pudo" }).click();
  const hoja = res.getByRole("dialog", { name: "No se pudo" });
  await hoja.getByRole("radio", { name: "Falta material o insumo" }).click();
  await hoja.getByLabel("Nota (opcional)").fill("sin formato en el piso");
  await hoja.getByRole("button", { name: "Avisar al jefe" }).click();
  await expect(res.getByText("Le avisamos al jefe")).toBeVisible();
  await expect(franja).toHaveAttribute("data-franja-prioritarios", "linea", { timeout: 20_000 });
  await expect(franja).toContainText(
    "No se pudo: falta material o insumo («sin formato en el piso») · espera al jefe",
  );

  await entrarJefe(page, e.j);
  const tarjeta = page.locator("[data-prioritarios-tablero]");
  await expect(tarjeta.locator("[data-resumen-prioritarios]")).toContainText("1 no se pudo");
  const renglon = page.locator(`[data-prioritario-jefe="${e.pendienteId}"]`);
  await expect(renglon).toHaveAttribute("data-estado-jefe", "no-se-pudo");
  await expect(renglon).toContainText("No se pudo · R2");
  await expect(renglon).toContainText("falta material o insumo («sin formato en el piso»)");
  await renglon.getByRole("button", { name: "Reintentar" }).click();
  await expect(renglon).toHaveAttribute("data-estado-jefe", /abierto|sin-tomar/, {
    timeout: 20_000,
  });
  await res.reload();
  await expect(res.locator("[data-franja-prioritarios]")).toHaveAttribute(
    "data-franja-prioritarios",
    "tarjeta",
  );
  await res.context().close();
});
