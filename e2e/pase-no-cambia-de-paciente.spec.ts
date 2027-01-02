import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { seguirPeticiones, traeLaLista } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Pedido 115: en el pase, lo que se teclea, se toca o se guarda nunca cae en otro paciente que el que se
 * está viendo. Si otra persona lo egresa, la pantalla se queda en él, lo escrito sigue y se dice.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 10_000 };
const TEXTO = "Pedir valoración de medicina interna, hoy";
const LADO = { telefono: [390, 844], ipad: [820, 1180], computadora: [1280, 860] } as const;
type Aparato = keyof typeof LADO;

async function escenario() {
  const s = Math.random().toString(16).slice(2, 6);
  const otro = `Andrea Prueba Chan ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otro, grado: "R4", guardia: "B" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const otra = await dispositivoDe(j.servicioId, otro);
  const pedir = async (de: typeof d, fn: string, args: object) => {
    const r = await de.schema("app").rpc(fn as never, args as never);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as unknown;
  };
  const pacientes: { id: string; nombre: string }[] = [];
  for (const [n, letra] of [..."ABCDE"].entries()) {
    const nombre = `Paciente Prueba ${letra} ${s}`;
    const r = await pedir(d, "fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1968OR",
      p_diagnostico_cie10: "S12.2",
      p_diagnostico_texto: "Fractura de C6 estable, manejo con collarín",
      p_cama: `30${n + 1}`,
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    });
    const id = (r as { estancia_id: string }).estancia_id;
    await pedir(d, "fn_crear_pendiente", { p_estancia: id, p_tipo: "curacion" });
    pacientes.push({ id, nombre });
  }
  const egresar = (n: number) =>
    pedir(otra, "fn_egresar_censo", {
      p_estancia: pacientes[n].id,
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_pendientes: "no_aplican",
    });
  /** Lo de los demás: vistos, pendientes y su estado, altas. Nada de esto debe cambiar. */
  const base = (n: number) =>
    psql(
      `select (select count(*) from public.pase_vistos where estancia_id = e.id) || ' vistos; ' ||
              (select string_agg(tipo || ':' || estado || ':' || coalesce(descripcion, ''), ',' order by creado_en, id)
                 from public.pendientes where estancia_id = e.id) || '; ' || e.estado
         from public.estancias e where e.id = '${pacientes[n].id}'`,
    );
  const agregar = async (n: number, descripcion: string) =>
    (
      (await pedir(d, "fn_crear_pendiente", {
        p_estancia: pacientes[n].id,
        p_tipo: "otro",
        p_descripcion: descripcion,
      })) as { id: string }
    ).id;
  /** El jefe se lo asigna al otro residente: el renglón pasa a decir quién lo pidió y para quién. */
  const asignar = async (pendiente: string) => {
    const jefe = clienteAnonimo();
    const s = await jefe.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
    if (s.error) throw new Error(s.error.message);
    const para = psql(
      `select id from public.personal where servicio_id = '${j.servicioId}' and nombre_completo = '${otro}'`,
    );
    await pedir(jefe as unknown as typeof d, "fn_asignar_pendiente", {
      p_pendiente: pendiente,
      p_para: para,
    });
  };
  return { j, pacientes, egresar, base, agregar, asignar };
}
type Escenario = Awaited<ReturnType<typeof escenario>>;

const tarjeta = (page: Page) => page.locator("[data-tarjeta-pase][data-actual]:visible");
const seVe = (page: Page, e: Escenario, n: number) =>
  expect(tarjeta(page)).toHaveAttribute("data-tarjeta-pase", e.pacientes[n].id);
const yaEgreso = (e: Escenario, n: number) => `${e.pacientes[n].nombre} ya egresó`;

async function abrir(browser: Browser, e: Escenario, aparato: Aparato, n: number) {
  const [width, height] = LADO[aparato];
  const dedo = aparato !== "computadora";
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: dedo,
    isMobile: dedo,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  await page.goto(`/hoy/pase?paciente=${e.pacientes[n].id}&filtro=todos`);
  if (/\/proteger/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.goto(`/hoy/pase?paciente=${e.pacientes[n].id}&filtro=todos`);
  }
  await expect(tarjeta(page)).toHaveAttribute("data-tarjeta-pase", e.pacientes[n].id, {
    timeout: 20_000,
  });
  await expect(page.locator("[data-visto]")).toHaveCount(1);
  await esperarHidratacion(page.locator("[data-visto]:visible"));
  await page.waitForTimeout(2_500); // el canal ya escucha
  return page;
}

/** Otra persona lo egresa y la pantalla ya lo sabe (el riel o la galería ya leyeron). */
async function egresaOtraPersona(page: Page, e: Escenario, n: number) {
  const cuentan = (cuantos: number) =>
    expect(page.getByText(`faltan ${cuantos} de ver`).first()).toBeAttached(EN_VIVO);
  await cuentan(e.pacientes.length);
  const leyo = seguirPeticiones(page, (r) => traeLaLista(r, "/hoy/pase", "pasePorPaciente"));
  await e.egresar(n);
  await leyo();
  await cuentan(e.pacientes.length - 1);
  await page.waitForTimeout(600); // ya se pintó
}

for (const [aparato, n, cual] of [
  ["computadora", 2, "de en medio"],
  ["computadora", 4, "último de la lista"],
  ["ipad", 2, "de en medio"],
  ["telefono", 2, "de en medio"],
] as const)
  test(`${aparato}: egresan al ${cual} mientras se le escribe; se queda, y ninguna tecla cae en otro`, async ({
    browser,
  }) => {
    const e = await escenario();
    const page = await abrir(browser, e, aparato, n);
    const vecinos = [0, 1, 2, 3, 4].filter((x) => x !== n);
    const antes = vecinos.map(e.base);
    const campo = page.getByRole("textbox", {
      name: `Agregar pendiente a ${e.pacientes[n].nombre}`,
    });
    await campo.click();
    await page.keyboard.type(TEXTO.slice(0, 6));
    await egresaOtraPersona(page, e, n);
    await page.keyboard.type(TEXTO.slice(6));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1_500);
    expect(vecinos.map(e.base)).toEqual(antes);
    await seVe(page, e, n);
    await expect(campo).toHaveValue(TEXTO);
    await expect(campo).toBeFocused();
    await expect(tarjeta(page).getByRole("alert")).toContainText(yaEgreso(e, n));

    // Tocar cualquier cosa no basta: los atajos siguen sin hacer nada.
    await tarjeta(page).getByRole("heading", { level: 2 }).click();
    await campo.blur();
    for (const t of ["v", "Enter", "p", "i", "Space", "Escape"]) await page.keyboard.press(t);
    await page.waitForTimeout(1_000);
    await seVe(page, e, n);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(vecinos.map(e.base)).toEqual(antes);
    if (process.env.CAPTURAS_115)
      await page.screenshot({ path: `${process.env.CAPTURAS_115}/${aparato}-${n + 1}.png` });

    // Escoge a otro: el egresado sale de la lista y los atajos vuelven, en el que se ve.
    const otro = 3;
    if (aparato === "telefono") {
      await page.getByRole("button", { name: "Paciente siguiente" }).tap();
      await expect(page.locator(`[data-tarjeta-pase="${e.pacientes[n].id}"]`)).toHaveCount(0);
      await page.waitForTimeout(500);
    } else await page.locator(`[data-cama-lista="${e.pacientes[otro].id}"]`).click();
    await seVe(page, e, otro);
    await expect(page.locator(`[data-cama-lista="${e.pacientes[n].id}"]`)).toHaveCount(0);
    // Con el foco en un botón, Intro es suyo.
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("Enter");
    await expect.poll(() => e.base(otro)).toContain("curacion:resuelto");
    await page.keyboard.press("v");
    await expect.poll(() => e.base(otro)).toContain("1 vistos");
    await page.context().close();
  });

for (const aparato of ["computadora", "telefono"] as const)
  test(`${aparato}: egresan al paciente con «Agregar pendiente» abierta; no se guarda en el siguiente`, async ({
    browser,
  }) => {
    const e = await escenario();
    const page = await abrir(browser, e, aparato, 2);
    const antes = [1, 3, 4].map(e.base);
    await page.locator("[data-agregar-pase]:visible").click();
    const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
    const campo = hoja.getByRole("textbox", { name: "Pendiente" });
    await campo.pressSequentially(TEXTO);
    // Con el tipo ya elegido, lo único que detiene «Agregar» es que egresó.
    await hoja.locator('[data-categoria="simple"]').click();
    await expect(hoja.getByRole("button", { name: "Agregar", exact: true })).toBeEnabled();
    await egresaOtraPersona(page, e, 2);
    await campo.press("Enter");
    await hoja
      .getByRole("button", { name: "Agregar", exact: true })
      .click({ timeout: 2_000 })
      .catch(() => undefined);
    await page.waitForTimeout(1_500);
    expect([1, 3, 4].map(e.base)).toEqual(antes);
    await expect(hoja).toContainText(yaEgreso(e, 2));
    await expect(campo).toHaveValue(TEXTO);
    await page.context().close();
  });

test("computadora: egresan al paciente con «¿Para cuándo?» abierta; no inicia el alta del siguiente", async ({
  browser,
}) => {
  const e = await escenario();
  // «Dar de alta» sale con el paciente al corriente.
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estado = 'abierto'
           and estancia_id in (${e.pacientes.map((p) => `'${p.id}'`).join()})`);
  const page = await abrir(browser, e, "computadora", 2);
  const antes = [1, 3, 4].map(e.base);
  await page.getByRole("button", { name: "Dar de alta" }).click();
  const hoja = page.getByRole("dialog", { name: "¿Para cuándo?" });
  await expect(hoja).toContainText(e.pacientes[2].nombre);
  await egresaOtraPersona(page, e, 2);
  await expect(hoja).toContainText(e.pacientes[2].nombre);
  await expect(hoja.locator("[data-ya-egreso]")).toContainText(yaEgreso(e, 2));
  const dia = hoja.getByRole("button", { name: /Hoy/ }).first();
  await expect(dia).toBeDisabled();
  await dia.evaluate((b: HTMLElement) => b.click());
  await page.waitForTimeout(2_000);
  expect([1, 3, 4].map(e.base)).toEqual(antes);
  await page.context().close();
});

test("computadora: egresan al paciente antes de tocar «Dar de alta»; no queda el botón de otro", async ({
  browser,
}) => {
  const e = await escenario();
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estado = 'abierto'
           and estancia_id in (${e.pacientes.map((p) => `'${p.id}'`).join()})`);
  const page = await abrir(browser, e, "computadora", 2);
  const alta = page.getByRole("button", { name: "Dar de alta" });
  await expect(alta).toBeVisible();
  await egresaOtraPersona(page, e, 2);
  await seVe(page, e, 2);
  await expect(alta).toHaveCount(0);
  await page.context().close();
});

for (const aparato of ["computadora", "telefono"] as const)
  test(`${aparato}: egresan al paciente justo antes de tocar «Visto»; no marca al siguiente`, async ({
    browser,
  }) => {
    const e = await escenario();
    const page = await abrir(browser, e, aparato, 2);
    await egresaOtraPersona(page, e, 2);
    await seVe(page, e, 2);
    await expect(page.locator("[data-agregar-pase]:visible")).toBeDisabled();
    await page.locator("[data-visto]:visible").click();
    await seVe(page, e, 3);
    await page.waitForTimeout(1_000);
    expect(e.base(3)).toContain("0 vistos");
    await page.context().close();
  });

test("computadora: Intro sostenido completa un pendiente, no uno tras otro", async ({
  browser,
}) => {
  const e = await escenario();
  psql(`insert into public.pendientes select (p).* from (
          select jsonb_populate_record(p, jsonb_build_object('id', gen_random_uuid(), 'tipo', 'otro',
                   'descripcion', 'Avisar al familiar')) p
            from public.pendientes p
           where estancia_id = '${e.pacientes[2].id}' and tipo = 'curacion') x`);
  const page = await abrir(browser, e, "computadora", 2);
  const resueltos = () => e.base(2).match(/:resuelto:/g)?.length ?? 0;
  for (let n = 0; n < 12; n++) {
    await page.keyboard.down("Enter"); // sin soltar: repite
    await page.waitForTimeout(250);
  }
  await page.keyboard.up("Enter");
  await expect.poll(resueltos).toBe(1);
  await page.waitForTimeout(1_000);
  expect(resueltos()).toBe(1);
  await page.context().close();
});

test("teléfono: egresan al de antes mientras se desliza; no se salta a nadie", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await abrir(browser, e, "telefono", 2);
  const dedo = await page.context().newCDPSession(page);
  const mandar = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    dedo.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y: 330 }],
    });
  await mandar("touchStart", 340);
  for (let x = 330; x >= 180; x -= 15) {
    await mandar("touchMove", x);
    await page.waitForTimeout(16);
  }
  await egresaOtraPersona(page, e, 1);
  for (let x = 170; x >= 60; x -= 15) {
    await mandar("touchMove", x);
    await page.waitForTimeout(16);
  }
  await mandar("touchEnd");
  await page.waitForTimeout(1_500);
  await seVe(page, e, 3);
  await expect(page.locator(`[data-tarjeta-pase="${e.pacientes[1].id}"]`)).toHaveCount(0, EN_VIVO);
  await expect(tarjeta(page)).toBeInViewport({ ratio: 0.8 });
  await page.context().close();
});

test("computadora: egresan al de la ficha abierta; lo dice, no actúa y lo escrito sigue", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await abrir(browser, e, "computadora", 2);
  await tarjeta(page).getByRole("button", { name: /ficha/i }).first().click();
  const ficha = page.locator("dialog[data-tarjeta-paciente]");
  await expect(ficha.locator("[data-acciones-ficha]")).toBeVisible();
  await expect(ficha.locator("[data-riel-tarjeta]")).toContainText("0 de 5 vistos");
  await ficha.locator("[data-agregar-pendiente]").first().click();
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
  const campo = hoja.getByRole("textbox", { name: "Pendiente" });
  await campo.fill(TEXTO);
  await egresaOtraPersona(page, e, 2);
  await expect(campo).toHaveValue(TEXTO);
  await expect(hoja).toContainText(yaEgreso(e, 2));
  await page.keyboard.press("Escape");
  await expect(hoja).toBeHidden();
  await expect(ficha.locator("[data-ya-egreso]")).toContainText(yaEgreso(e, 2));
  await expect(ficha.locator("[data-acciones-ficha]")).toHaveCount(0);
  await expect(ficha.locator("[data-estado-ficha]")).toBeHidden();
  await expect(ficha.locator("[data-riel-tarjeta]")).toContainText("0 de 4 vistos");
  // Sus renglones se leen, pero tocarlos no abre ni guarda nada.
  const renglon = ficha.locator('[id^="pendiente-"] button:visible').first();
  await renglon.click();
  await page.waitForTimeout(1_000);
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  // Pasar al que sigue funciona, y ahí todo vuelve a servir.
  await ficha.locator("[data-tarjeta-siguiente]").click();
  await expect(ficha.locator("[data-ya-egreso]")).toHaveCount(0);
  await expect(ficha.locator("[data-acciones-ficha]")).toBeVisible();
  await page.context().close();
});

test("computadora: en la ficha del que egresó se pliega y se copia; no se corrige", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await abrir(browser, e, "computadora", 2);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await tarjeta(page).getByRole("button", { name: /ficha/i }).first().click();
  const ficha = page.locator("dialog[data-tarjeta-paciente]");
  await expect(ficha.locator("[data-acciones-ficha]")).toBeVisible();
  await egresaOtraPersona(page, e, 2);
  await expect(ficha.locator("[data-ya-egreso]")).toBeVisible();
  const abiertas = () =>
    ficha.locator('[data-seccion-ficha] > h3 > button[aria-expanded="true"]').count();
  await ficha.locator("[data-plegar-todo]").click();
  await expect.poll(abiertas).toBe(0);
  await ficha.locator("[data-abrir-todo]").click();
  await expect.poll(abiertas).toBeGreaterThan(3);
  const copiado = () => page.evaluate(() => navigator.clipboard.readText());
  await ficha.getByRole("button", { name: /^Copiar NSS/ }).click();
  await expect.poll(copiado).toMatch(/^\d{10,11}$/);
  for (const nombre of ["Copiar datos del paciente", "Copiar datos"]) {
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await ficha.getByRole("button", { name: nombre, exact: true }).click();
    await expect.poll(copiado).toContain(e.pacientes[2].nombre);
  }
  await ficha.locator("[data-diagnostico]").click();
  await page.waitForTimeout(500);
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await page.context().close();
});

test("computadora: egresan con «Diagnóstico» abierto; lo dice, no guarda y lo escrito sigue", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await abrir(browser, e, "computadora", 2);
  await tarjeta(page).getByRole("button", { name: /ficha/i }).first().click();
  const ficha = page.locator("dialog[data-tarjeta-paciente]");
  await ficha.locator("[data-diagnostico]").click();
  const hoja = page.getByRole("dialog", { name: "Diagnóstico" });
  const campo = hoja.getByRole("textbox").first();
  await campo.fill("Fractura de prueba corregida");
  await expect(hoja.getByRole("button", { name: "Guardar" })).toBeEnabled();
  await egresaOtraPersona(page, e, 2);
  await expect(hoja.locator("[data-ya-egreso]")).toContainText(yaEgreso(e, 2));
  await expect(campo).toHaveValue("Fractura de prueba corregida");
  await expect(hoja.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await page.context().close();
});

test("computadora: la tarjeta del que egresó dice «Egresó», no su estado de antes", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await abrir(browser, e, "computadora", 2);
  await egresaOtraPersona(page, e, 2);
  await expect(tarjeta(page).locator("[data-chip-estado]")).toHaveText("Egresó");
  await page.context().close();
});

// Al asignarlo, el renglón crece una línea y no llega al círculo de abajo. Aquí crece mucho más, a propósito: el
// texto de un pendiente no se edita en la app, se cambia en la base y la asignación lo trae.
for (const aparato of ["computadora", "ipad", "telefono"] as const)
  for (const ms of [0, 200, 400])
    test(`${aparato}: el renglón del 1.º crece; el toque al 2.º a los ${ms} ms no completa el 1.º`, async ({
      browser,
    }) => {
      const e = await escenario();
      for (const x of ["Avisar al familiar", "Pedir ropa"]) await e.agregar(2, x);
      const page = await abrir(browser, e, aparato, 2);
      const renglones = tarjeta(page).locator("[data-caja-pendientes] [data-vigente]");
      const ids = await renglones.evaluateAll((r) =>
        r.slice(1).map((x) => (x as HTMLElement).dataset.vigente!),
      );
      const estado = (id: string) =>
        psql(`select estado from public.pendientes where id = '${id}'`);
      await page.evaluate(
        ([uno, dos, ms]) => {
          const circulo = (id: string) =>
            [
              ...document.querySelectorAll<HTMLElement>(`[data-vigente="${id}"] [data-circulo]`),
            ].find((x) => x.offsetParent && x.closest("[data-actual]"))!;
          const centro = (id: string) => {
            const c = circulo(id).getBoundingClientRect();
            return [c.x + c.width / 2, c.y + c.height / 2] as const;
          };
          const [clientX, clientY] = centro(dos);
          const mirar = () => {
            if (centro(dos)[1] - clientY < 8) return void requestAnimationFrame(mirar);
            setTimeout(() => {
              const b = document.elementFromPoint(clientX, clientY)!;
              (window as unknown as { __cayo?: boolean }).__cayo = circulo(uno).contains(b);
              b.dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
              );
            }, ms);
          };
          requestAnimationFrame(mirar);
        },
        [ids[0], ids[1], ms] as const,
      );
      psql(`set session_replication_role = replica;
            update public.pendientes set actualizado_en = now(),
                   descripcion = repeat('Avisar al familiar que traiga ropa y zapatos. ', ${aparato === "telefono" ? 4 : 6})
             where id = '${ids[0]}'`);
      await e.asignar(ids[0]);
      const cayo = () => page.evaluate(() => (window as unknown as { __cayo?: boolean }).__cayo);
      await expect.poll(cayo, { timeout: 30_000 }).toBe(true);
      await page.waitForTimeout(1_500);
      expect(ids.map(estado)).toEqual(ids.map(() => "abierto"));
      // Pasado el momento, el segundo sí se completa.
      await renglones.nth(2).locator("[data-circulo]").click();
      await expect.poll(() => estado(ids[1])).toBe("resuelto");
      expect(estado(ids[0])).toBe("abierto");
      await page.context().close();
    });
