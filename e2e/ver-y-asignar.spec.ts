import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  webkit,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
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
 * a1-ver-y-asignar (docs/estado/reportes/a1-ver-y-asignar.md).
 *  A) «Lo atorado · Ver y asignar» del jefe abre la lista de TODO lo atorado (solicitudes sin
 *     recabar y prioritarios sin tomar); cada renglón tiene «Asignar» a la mano y su nombre abre la
 *     ficha en ese pendiente. Antes saltaba a la ficha del primero (o a nada) sin llevar al
 *     pendiente ni a los demás. Navegando dentro de la app, a 390 px táctil y a 1280.
 *  B) «Agregar pendiente» del jefe en un paso: a quién y/o prioritario en el mismo diálogo; sin
 *     elegir nada, un toque lo guarda como siempre.
 * Datos ficticios; sin depender de la hora: la antigüedad de la solicitud se mueve en la base.
 * Con CAPTURAS_A1=1 deja capturas en docs/capturas/a1-ver-y-asignar/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_A1 === "1";
const RAIZ = resolve("docs/capturas/a1-ver-y-asignar");
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

interface Paciente {
  estanciaId: string;
  nombre: string;
  crear: (tipo: string, texto?: string) => Promise<string>;
}

async function ingresar(j: Jefatura, nombre: string): Promise<Paciente> {
  const s = Math.random().toString(16).slice(2, 6);
  const d = await dispositivoDe(j.servicioId, j.residente);
  const completo = `${nombre} ${s}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: completo,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_cama: `A-${s.slice(0, 3)}`,
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const crear = async (tipo: string, texto?: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(texto ? { p_descripcion: texto } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { estanciaId, nombre: completo, crear };
}

/** Una solicitud impresa hace 14 h y sin recabar: atorada (el umbral es 12 h). */
async function atorar(j: Jefatura, pendienteId: string) {
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = await d.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: pendienteId });
  if (s.error) throw new Error(s.error.message);
  psql(`alter table public.pendiente_solicitudes disable trigger fija;
        alter table public.pendientes disable trigger fila_fija;
        update public.pendientes set creado_en = now() - interval '15 hours', nacio_en = now() - interval '15 hours',
               proceso_desde = now() - interval '15 hours' where id = '${pendienteId}';
        update public.pendiente_solicitudes set desde = now() - interval '14 hours',
               creado_en = now() - interval '14 hours' where pendiente_id = '${pendienteId}';
        alter table public.pendientes enable trigger fila_fija;
        alter table public.pendiente_solicitudes enable trigger fija;`);
}

async function marcarPrioritario(j: Jefatura, pendienteId: string) {
  const c = clienteAnonimo();
  const { error } = await c.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
  if (error) throw new Error(`jefe: ${error.message}`);
  const r = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: pendienteId });
  if (r.error) throw new Error(`marcar: ${r.error.message}`);
}

interface Escenario {
  j: Jefatura;
  a: Paciente;
  b: Paciente;
  /** De a: dos solicitudes atoradas. */
  transfundir: string;
  tele: string;
  /** De b: un prioritario sin tomar. */
  hemato: string;
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const a = await ingresar(j, "Paciente Prueba Atorado");
  const b = await ingresar(j, "Paciente Prueba Prioritario");
  const transfundir = await a.crear("transfundir");
  const tele = await a.crear("rx_torax");
  await atorar(j, transfundir);
  await atorar(j, tele);
  // Un pendiente cualquiera más en b, para que su ficha tenga varios renglones.
  await b.crear("ecg");
  const hemato = await b.crear("otro", "Interconsulta a Hematología");
  await marcarPrioritario(j, hemato);
  return { j, a, b, transfundir, tele, hemato };
}

async function contexto(browser: Browser, telefono: boolean): Promise<BrowserContext> {
  return browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrarJefe(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

/** Dentro de la app, sin recargar: al enlace visible de esa ruta. */
async function irA(page: Page, ruta: string) {
  const enlace = page.locator(`a[href="${ruta}"]:visible`).first();
  await esperarHidratacion(enlace);
  await enlace.click();
  await expect(page).toHaveURL(new RegExp(`${ruta.replace("/", "\\/")}$`), { timeout: 20_000 });
}

async function tocar(page: Page, l: Locator, telefono: boolean) {
  await esperarHidratacion(l);
  if (telefono) await l.tap();
  else await l.click();
}

const fichaDe = (page: Page, nombre: string) =>
  page.getByRole("dialog", { name: nombre, exact: true });

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const asignacion = (pendienteId: string) =>
  psql(`select coalesce(string_agg(asignada_a || ' ' || origen, ','), 'ninguna')
          from public.pendiente_asignaciones where pendiente_id = '${pendienteId}' and retirada_en is null`);

for (const telefono of [true, false]) {
  const ancho = telefono ? 390 : 1280;

  async function verYAsignar(browser: Browser, sufijo = "") {
    const e = await escenario();
    const ctx = await contexto(browser, telefono);
    const page = await entrarJefe(ctx, e.j);
    const errores: string[] = [];
    page.on("pageerror", (x) => errores.push(x.message));
    // Resumen de piso navegando dentro de la app; luego otra pantalla y de vuelta.
    await irA(page, "/hoy");
    await irA(page, "/censo");
    await irA(page, "/hoy");
    const ahora = page.locator("[data-ahora]:visible");
    await expect(ahora).toHaveAttribute("data-ahora", "atorado", { timeout: 20_000 });
    await expect(ahora).toContainText("2 solicitudes sin recabar hace más de 12 h");
    await expect(ahora).toContainText("1 prioritario sin tomar");
    await foto(page, `${ancho}${sufijo}-1-lo-atorado`);
    await tocar(page, ahora.getByRole("button", { name: "Ver y asignar" }), telefono);

    // La lista de TODO lo atorado: el prioritario arriba, luego las solicitudes.
    const lista = page.getByRole("dialog", { name: /Lo atorado/ });
    await expect(lista).toBeVisible({ timeout: 10_000 });
    await expect(lista).toContainText("3 pendientes de 2 pacientes");
    const asignar = lista.locator("[data-asignar-renglon]");
    await expect(asignar).toHaveCount(3);
    // Lo primero de cada renglón es lo que toca hacer; asignar va aparte (Ángel, 26 dic).
    await expect(lista.locator("[data-accion-renglon]")).toHaveCount(3);
    await expect(lista.getByRole("button", { name: /^Cerrar: Transfundir/ })).toBeVisible();
    await expect(lista.getByRole("listitem").first()).toContainText("Interconsulta a Hematología");
    await expect(lista).toContainText(/Sin recabar hace 14 h · Transfundir/);
    await expect(lista).toContainText(/Sin recabar hace 14 h · Recabar tele de tórax/);
    await foto(page, `${ancho}${sufijo}-2-lista-lo-atorado`);

    // «Asignar» del renglón: la hoja de asignar, un residente, «Asignar». Tres toques.
    await tocar(page, lista.getByRole("button", { name: /^Asignar: Transfundir/ }), telefono);
    const hoja = page.getByRole("dialog", { name: /Transfundir/ });
    await expect(hoja.locator("[data-hoja-asignar]")).toBeVisible();
    await foto(page, `${ancho}${sufijo}-3-asignar-desde-lo-atorado`);
    await tocar(page, hoja.getByRole("radio", { name: /R2/ }), telefono);
    await tocar(page, hoja.getByRole("button", { name: "Asignar", exact: true }), telefono);
    await expect(hoja).toBeHidden();
    const residenteId = await idDe(e.j.servicioId, e.j.residente);
    await expect.poll(() => asignacion(e.transfundir)).toBe(`${residenteId} jefe`);
    // La lista sigue a la vista para seguir con las demás.
    await expect(lista).toBeVisible();

    // El nombre del renglón abre la ficha EN su pendiente (a la vista), con «Asignar».
    const renglonTele = lista.getByRole("listitem").filter({ hasText: /tele de tórax/i });
    await tocar(page, renglonTele.getByRole("button").first(), telefono);
    await expect(lista).toBeHidden();
    const ficha = fichaDe(page, e.a.nombre);
    await expect(ficha).toBeVisible({ timeout: 10_000 });
    const enFicha = ficha.locator(`[data-asignar-pendiente="${e.tele}"]`);
    await expect(enFicha).toBeInViewport({ timeout: 10_000 });
    await expect(enFicha).toHaveAccessibleName(/^Asignar: /);
    await expect(ficha.locator(`[id="pendiente-${e.tele}"] > button`)).toHaveAccessibleName(
      /^Cerrar: /,
    );
    await foto(page, `${ancho}${sufijo}-4-ficha-en-el-pendiente`);
    await tocar(page, enFicha, telefono);
    const hoja2 = page.getByRole("dialog", { name: /tele de tórax/i });
    await expect(hoja2.locator("[data-hoja-asignar]")).toBeVisible();
    await tocar(page, hoja2.getByRole("radio", { name: /R2/ }), telefono);
    await tocar(page, hoja2.getByRole("button", { name: "Asignar", exact: true }), telefono);
    await expect(hoja2).toBeHidden();
    await expect.poll(() => asignacion(e.tele)).toBe(`${residenteId} jefe`);
    expect(errores).toEqual([]);
    await ctx.close();
  }

  test(`${ancho}: «Ver y asignar» abre lo atorado; cada renglón asigna y lleva a su pendiente`, async ({
    browser,
  }) => verYAsignar(browser));

  if (telefono)
    test("390 WebKit: «Ver y asignar» abre lo atorado y asigna", async () => {
      test.skip(!existsSync(WEBKIT_LOCAL) && !process.env.PW_WEBKIT, "Sin WebKit en esta máquina");
      const w = await webkit.launch({
        executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
      });
      try {
        await verYAsignar(w, "-webkit");
      } finally {
        await w.close();
      }
    });

  test(`${ancho}: tablero «Mis prioritarios»: «Dirigir» asigna y el renglón abre la ficha en el pendiente`, async ({
    browser,
  }) => {
    const e = await escenario();
    // Varios pendientes más en b: el prioritario queda abajo en su ficha.
    // (Sin «Hb posquirúrgica»: b no está operado y desde 0640 no le nace; un cuarto, «ECG».)
    for (const t of ["actualizar_labs", "rx_control", "curacion", "ecg"]) await e.b.crear(t);
    const ctx = await contexto(browser, telefono);
    const page = await entrarJefe(ctx, e.j);
    // Tablero del servicio: «Mis prioritarios» ya está abierto (sin celda que tocar).
    await expect(page.locator("[data-prioritarios-tablero]:visible")).toBeVisible();
    const fila = page.locator(`[data-prioritario-jefe="${e.hemato}"]:visible`);
    await expect(fila).toBeVisible();
    await tocar(page, fila.getByRole("button", { name: "Dirigir" }), telefono);
    await tocar(page, fila.getByRole("radio", { name: /R2/ }), telefono);
    const residenteId = await idDe(e.j.servicioId, e.j.residente);
    await expect.poll(() => asignacion(e.hemato)).toContain(residenteId);
    await expect(fila).toContainText(/para R2/, { timeout: 15_000 });
    await tocar(page, fila.getByRole("link"), telefono);
    await expect(page).toHaveURL(/\/censo\?paciente=/, { timeout: 20_000 });
    const ficha = fichaDe(page, e.b.nombre);
    await expect(ficha).toBeVisible({ timeout: 20_000 });
    await expect(ficha.locator(`[id="pendiente-${e.hemato}"] > button`)).toBeInViewport({
      timeout: 10_000,
    });
    await ctx.close();
  });

  test(`${ancho}: «Agregar pendiente» del jefe asigna y marca prioritario en el mismo paso`, async ({
    browser,
  }) => {
    const j = await sembrarJefatura();
    const a = await ingresar(j, "Paciente Prueba Agregar");
    const ctx = await contexto(browser, telefono);
    const page = await entrarJefe(ctx, j);
    await page.goto(`/censo?paciente=${a.estanciaId}`);
    const ficha = fichaDe(page, a.nombre);
    await expect(ficha).toBeVisible({ timeout: 20_000 });
    const residenteId = await idDe(j.servicioId, j.residente);
    const abrir = async () => {
      await tocar(
        page,
        ficha.getByRole("button", { name: "Agregar pendiente", exact: true }),
        telefono,
      );
      const d = page.getByRole("dialog", { name: "Agregar pendiente" });
      await expect(d.locator("[data-opciones-jefe]")).toBeVisible();
      // Espera a que la lista de residentes llegue: el renglón «Para» aparece con ella.
      await expect(d.locator('[data-renglon="para"]')).toBeVisible({ timeout: 10_000 });
      return d;
    };
    const pendienteDe = (tipo: string, texto?: string) =>
      psql(`select id from public.pendientes where estancia_id = '${a.estanciaId}' and tipo = '${tipo}'
              ${texto ? `and descripcion = '${texto}'` : ""} and estado = 'abierto' order by creado_en desc limit 1`);

    // 1. Residente + uno con tipo: «Agregar» lo guarda ya asignado.
    let d = await abrir();
    // «Para» se abre en el sitio; elegir cierra la lista y deja el nombre a la derecha.
    await tocar(page, d.locator('[data-renglon="para"] > button'), telefono);
    await tocar(page, d.getByRole("radio", { name: /R2/ }), telefono);
    await expect(d.locator('[data-renglon="para"] [data-valor]')).toContainText("R2");
    await foto(page, `${ancho}-5-agregar-con-residente`);
    await agregarPendiente(d, {
      texto: "Química sanguínea de control",
      tipo: "laboratorio",
      toque: telefono,
    });
    await expect(d).toBeHidden({ timeout: 15_000 });
    await expect.poll(() => pendienteDe("lab_especial")).not.toBe("");
    // Se crea y luego se asigna: la hoja ya no espera a que terminen los dos.
    await expect.poll(() => asignacion(pendienteDe("lab_especial"))).toBe(`${residenteId} jefe`);

    // 2. Prioritario + residente + texto libre, con «Agregar».
    d = await abrir();
    await d.getByRole("textbox", { name: "Pendiente" }).fill("Interconsulta a Cardiología");
    await tocar(page, d.locator('[data-renglon="para"] > button'), telefono);
    await tocar(page, d.getByRole("radio", { name: /R2/ }), telefono);
    await tocar(page, d.getByRole("switch", { name: "Prioritario" }), telefono);
    await expect(d.getByRole("switch", { name: "Prioritario" })).toBeChecked();
    await foto(page, `${ancho}-6-agregar-prioritario`);
    await tocar(page, d.getByRole("button", { name: "Agregar", exact: true }), telefono);
    await expect(d).toBeHidden({ timeout: 15_000 });
    await expect.poll(() => pendienteDe("otro", "Interconsulta a Cardiología")).not.toBe("");
    const cardio = pendienteDe("otro", "Interconsulta a Cardiología");
    expect(
      psql(`select count(*) from public.pendiente_prioridades
             where pendiente_id = '${cardio}' and retirada_en is null`),
    ).toBe("1");
    expect(asignacion(cardio)).toContain(residenteId);

    // 3. Sin elegir nada: texto, tipo y «Agregar» (sin asignar, sin prioridad).
    d = await abrir();
    await agregarPendiente(d, {
      texto: "Rx de control de rodilla",
      tipo: "imagen",
      toque: telefono,
    });
    await expect(d).toBeHidden({ timeout: 15_000 });
    await expect.poll(() => pendienteDe("rx_control")).not.toBe("");
    const control = pendienteDe("rx_control");
    expect(asignacion(control)).toBe("ninguna");
    expect(
      psql(`select count(*) from public.pendiente_prioridades where pendiente_id = '${control}'`),
    ).toBe("0");
    await ctx.close();
  });
}
