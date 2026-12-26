import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Alergias, crónicas y anticoagulante en su renglón (Ángel, 26-dic-2026; 1410): «Ninguna» con un toque, agregar suma,
// quitar se confirma, «Deshacer», y dos personas a la vez no pierden nada. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_ANTECEDENTES;
const CELULAR = { width: 390, height: 844 };
const CHICO = { width: 320, height: 700 };
const ESCRITORIO = { width: 1280, height: 900 };

interface Caso {
  j: Jefatura;
  beto: string;
  estancia: string;
  nombre: string;
}

/** Un servicio con Ana (la residente sembrada) y Beto; al paciente lo ingresa otra persona, con las tres preguntas. */
async function sembrar(protegido = true): Promise<Caso> {
  const sufijo = Math.random().toString(36).slice(2, 7);
  const beto = `Beto Prueba ${sufijo}`;
  const quienIngresa = `Ingresa Prueba ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: beto, grado: "R3", guardia: "B" },
      { nombre: quienIngresa, grado: "R1", guardia: "C" },
    ],
  });
  psql(`select app.proteger_guardados('${j.servicioId}', 'piso', ${protegido})`);
  const nombre = `Paciente Prueba ${sufijo}`;
  const d = await dispositivoDe(j.servicioId, quienIngresa);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M2000OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "301",
    p_requiere_protocolo: false,
    p_sin_contestar: ["cronicas", "alergias", "anticoagulante"],
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, beto, nombre, estancia: (data as { estancia_id: string }).estancia_id };
}

async function entrar(
  browser: Browser,
  c: Caso,
  persona: string,
  {
    viewport = CELULAR,
    tema = "light",
    enVivo = true,
  }: { viewport?: typeof CELULAR; tema?: "light" | "dark"; enVivo?: boolean } = {},
) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 700,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  if (!enVivo) await ctx.routeWebSocket(/\/realtime\//, () => undefined);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

async function enFicha(page: Page, c: Caso) {
  await page.goto(`/censo?paciente=${c.estancia}`);
  const f = page.getByRole("dialog", { name: c.nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(f.locator("[data-antecedente] button").first());
  return f;
}
async function enPendientes(page: Page) {
  await page.goto("/pendientes");
  const lista = page.locator("[data-pendientes-de-hoy]");
  await esperarHidratacion(lista.locator("[data-antecedente] button").first());
  return lista;
}
const renglon = (donde: Locator, cual: string) => donde.locator(`[data-antecedente="${cual}"]`);
const dice = (r: Locator) => r.locator("[data-antecedente-anotado]");
const boton = (r: Locator, nombre: string | RegExp) => r.getByRole("button", { name: nombre });

const enBase = (c: Caso) =>
  psql(`select array_to_string(p.alergias, ',') || '|' || p.sin_alergias_conocidas
          || '|' || array_to_string(e.comorbilidades, ',') || '|' || coalesce(e.anticoagulante_detalle, '-')
          from public.estancias e join public.pacientes p on p.id = e.paciente_id where e.id = '${c.estancia}'`);
const abiertas = (c: Caso) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${c.estancia}' and estado = 'abierto' and tipo::text like 'preguntar_%'`);

/** Ningún texto del renglón se corta ni se sale de la pantalla. */
async function nadaSeCorta(page: Page, r: Locator) {
  const mal = await r.evaluate((el) => {
    const ancho = document.documentElement.clientWidth;
    return [el, ...el.querySelectorAll("*")].flatMap((x) => {
      const c = x.getBoundingClientRect();
      if (!c.width) return [];
      const cortado = getComputedStyle(x).overflow !== "visible" && x.scrollWidth > x.clientWidth;
      return c.right > ancho + 0.5 || c.left < -0.5 || cortado ? [x.textContent ?? ""] : [];
    });
  });
  expect(mal).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

test("en la ficha: «Ninguna» con un toque, «Sí» suma sin confirmar, quitar se confirma y «Deshacer» regresa", async ({
  browser,
}) => {
  const c = await sembrar();
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  const alergias = renglon(f, "alergias");
  await expect(dice(alergias)).toHaveText("Sin preguntar");
  await alergias.scrollIntoViewIfNeeded();
  await foto(page, "390-ficha-sin-preguntar");

  // Un toque: guardado. «Deshacer» la regresa a «Sin preguntar», con su pregunta abierta.
  await boton(alergias, "Ninguna: alergias").click();
  await expect(dice(alergias)).toHaveText("Sin alergias conocidas");
  await expect.poll(() => enBase(c)).toBe("|true||-");
  expect(abiertas(c)).toBe("2");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dice(alergias)).toHaveText("Sin preguntar");
  await expect.poll(() => enBase(c)).toBe("|false||-");
  expect(abiertas(c)).toBe("3");

  // «Sí» y dos seguidas, sin esperar: suman y ninguna se pierde.
  await boton(alergias, "Sí: alergias").click();
  await boton(alergias, "Penicilina").click();
  await boton(alergias, "Látex").click();
  await expect(dice(alergias)).toHaveText("Penicilina, Látex");
  await expect.poll(() => enBase(c)).toBe("Penicilina,Látex|false||-");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // Quitar una: enseña lo que tiene; «Dejarla» no cambia nada; «Quitar» sí.
  await boton(alergias, "Penicilina").click();
  const confirma = alergias.getByRole("alertdialog", { name: "¿Quitar «Penicilina»?" });
  await expect(confirma).toContainText("Ya tiene: Penicilina, Látex.");
  await foto(page, "390-ficha-confirmar");
  await boton(confirma, "Dejarla").click();
  await expect(confirma).toHaveCount(0);
  expect(enBase(c)).toBe("Penicilina,Látex|false||-");
  await boton(alergias, "Penicilina").click();
  await boton(confirma, "Quitar").click();
  await expect(dice(alergias)).toHaveText("Látex");
  await expect.poll(() => enBase(c)).toBe("Látex|false||-");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => enBase(c)).toBe("Látex,Penicilina|false||-");
  await boton(alergias, "Listo: alergias").click();
  await expect(boton(alergias, "Cambiar: alergias")).toBeVisible();

  // Anticoagulante: «Sí» y cuál, dos toques; se cambia sin confirmar.
  const anti = renglon(f, "anticoagulante");
  await boton(anti, "Sí: anticoagulante").click();
  await boton(anti, "Apixabán").click();
  await expect(dice(anti)).toHaveText("Apixabán");
  await expect(anti.locator("[data-antecedente-opciones]")).toHaveCount(0);
  await expect.poll(() => enBase(c)).toBe("Látex,Penicilina|false||Apixabán");
});

test("en Pendientes: un toque cierra la pregunta; con «Sí», el renglón se queda hasta «Listo»", async ({
  browser,
}) => {
  const c = await sembrar();
  const page = await entrar(browser, c, c.j.residente);
  const lista = await enPendientes(page);
  await foto(page, "390-pendientes-sin-preguntar");
  await boton(renglon(lista, "anticoagulante"), "No: anticoagulante").click();
  await expect(renglon(lista, "anticoagulante")).toHaveCount(0);
  await expect.poll(() => abiertas(c)).toBe("2");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dice(renglon(lista, "anticoagulante"))).toHaveText("Sin preguntar");
  expect(abiertas(c)).toBe("3");

  const cronicas = renglon(lista, "cronicas");
  await boton(cronicas, "Sí: enfermedades crónicas").click();
  await boton(cronicas, "Diabetes").click();
  await expect.poll(() => enBase(c)).toBe("|false|diabetes|-");
  // Ya contestada, sigue ahí para marcar otra.
  await boton(cronicas, "Hipertensión").click();
  await expect(dice(cronicas)).toHaveText("Diabetes, Hipertensión");
  await foto(page, "390-pendientes-abierta");
  await expect.poll(() => enBase(c)).toBe("|false|diabetes,hipertension|-");
  await boton(cronicas, "Listo: enfermedades crónicas").click();
  await expect(cronicas).toHaveCount(0);
  await expect.poll(() => abiertas(c)).toBe("2");
});

test("dos personas a la vez: nada se pierde y «Ninguna» enseña lo que la otra anotó", async ({
  browser,
}) => {
  const c = await sembrar();
  const ana = await entrar(browser, c, c.j.residente);
  // El en vivo no le llega a Beto: trabaja con la pantalla de antes.
  const beto = await entrar(browser, c, c.beto, { enVivo: false });
  const fAna = await enFicha(ana, c);
  const lBeto = await enPendientes(beto);
  // Las dos anotan una alergia distinta en el mismo momento.
  await boton(renglon(fAna, "alergias"), "Sí: alergias").click();
  await boton(renglon(lBeto, "alergias"), "Sí: alergias").click();
  await Promise.all([
    boton(renglon(fAna, "alergias"), "Penicilina").click(),
    boton(renglon(lBeto, "alergias"), "Látex").click(),
  ]);
  await expect
    .poll(() => enBase(c).split("|")[0].split(",").sort().join())
    .toBe("Látex,Penicilina");
  await expect(dice(renglon(lBeto, "alergias"))).toContainText("Látex");
  await beto.waitForTimeout(1_500); // la lectura que trajo su guardado ya está pintada

  // Crónicas: Ana anota diabetes y Beto, con la pantalla vieja, toca «Ninguna».
  await boton(renglon(fAna, "cronicas"), "Sí: enfermedades crónicas").click();
  await boton(renglon(fAna, "cronicas"), "Diabetes").click();
  await expect.poll(() => enBase(c)).toContain("|diabetes|");
  const cBeto = renglon(lBeto, "cronicas");
  await boton(cBeto, "Ninguna: enfermedades crónicas").click();
  const confirma = cBeto.getByRole("alertdialog");
  await expect(confirma).toContainText("Ya tiene: Diabetes.");
  await expect(confirma).toContainText(/hace/);
  await foto(beto, "390-dos-a-la-vez-confirmar");
  expect(enBase(c)).toContain("|diabetes|");

  // Mientras lo piensa, Ana agrega otra: su confirmación ya no vale y se pregunta con la nueva.
  await boton(renglon(fAna, "cronicas"), "Tiroides").click();
  await expect.poll(() => enBase(c)).toContain("|diabetes,tiroides|");
  await boton(confirma, "Quitarla").click();
  await expect(confirma).toContainText("Ya tiene: Diabetes, Tiroides.");
  await boton(confirma, "Dejarlas").click();
  expect(enBase(c)).toContain("|diabetes,tiroides|");

  // Anticoagulante: Ana, Apixabán; Beto, «No». Se le dice quién contestó y gana lo que ya está.
  await boton(renglon(fAna, "anticoagulante"), "Sí: anticoagulante").click();
  await boton(renglon(fAna, "anticoagulante"), "Apixabán").click();
  await expect.poll(() => enBase(c)).toContain("|Apixabán");
  await boton(renglon(lBeto, "anticoagulante"), "No: anticoagulante").click();
  const choque = beto.getByRole("dialog", { name: "Otra persona ya lo contestó" });
  await expect(choque).toContainText("Apixabán");
  await foto(beto, "390-dos-a-la-vez-anticoagulante");
  await choque.getByRole("button", { name: "Dejar «Apixabán»" }).click();
  expect(enBase(c)).toContain("|Apixabán");
});

test("se cae la señal al guardar: «Reintentar» no duplica ni pisa, y «Deshacer» conserva lo de la otra persona", async ({
  browser,
}) => {
  const c = await sembrar();
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  const alergias = renglon(f, "alergias");
  await boton(alergias, "Sí: alergias").click();
  const { ocurrio } = await perderLaSiguienteRespuesta(page, "Otra");
  await boton(alergias, "Otra").click();
  await ocurrio;
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(dice(alergias)).toHaveText("Otra");
  expect(enBase(c)).toBe("Otra|false||-");
  expect(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${c.estancia}' and tipo = 'otro'`,
    ),
  ).toBe("1");

  await boton(alergias, "Penicilina").click();
  await expect.poll(() => enBase(c)).toBe("Otra,Penicilina|false||-");
  psql(`update public.pacientes set alergias = alergias || '{Mariscos}'
         where id = (select paciente_id from public.estancias where id = '${c.estancia}')`);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => enBase(c)).toBe("Otra,Mariscos|false||-");
  await expect(dice(alergias)).toHaveText("Otra, Mariscos");
});

test("el jefe contesta en el renglón y conserva «Asignar»", async ({ browser }) => {
  const c = await sembrar();
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(c.j.correo);
  await page.getByLabel("Contraseña").fill(c.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  const lista = await enPendientes(page);
  const alergias = renglon(lista, "alergias");
  await expect(alergias.getByRole("button", { name: /^Asignar: / })).toBeVisible();
  await foto(page, "1280-jefe-pendientes");
  await boton(alergias, "Ninguna: alergias").click();
  await expect.poll(() => enBase(c)).toBe("|true||-");
  const f = await enFicha(page, c);
  await expect(renglon(f, "cronicas").getByRole("button", { name: /^Asignar: / })).toBeVisible();
  await foto(page, "1280-jefe-ficha");
});

for (const tema of ["light", "dark"] as const)
  for (const viewport of [CHICO, CELULAR, ESCRITORIO])
    test(`nada se corta a ${viewport.width} px, ${tema === "dark" ? "oscuro" : "claro"}`, async ({
      browser,
    }) => {
      const c = await sembrar();
      const page = await entrar(browser, c, c.j.residente, { viewport, tema });
      const donde = {
        pendientes: () => enPendientes(page),
        ficha: () => enFicha(page, c),
      };
      for (const [nombre, ir] of Object.entries(donde)) {
        const lugar = await ir();
        for (const cual of ["alergias", "cronicas", "anticoagulante"])
          await nadaSeCorta(page, renglon(lugar, cual));
        const cual = nombre === "ficha" ? "cronicas" : "alergias";
        const r = renglon(lugar, cual);
        await boton(r, /^Sí: /).click();
        const opciones = r.locator("[data-antecedente-opciones] button");
        const lugares = async () =>
          Promise.all((await opciones.all()).map(async (b) => (await b.boundingBox())!.x));
        const antes = await lugares();
        await opciones.nth(1).click();
        await opciones.nth(4).click();
        await expect(r.locator("[data-antecedente-opciones] [aria-pressed=true]")).toHaveCount(2);
        // Nada se mueve bajo el dedo al marcar.
        expect(await lugares()).toEqual(antes);
        await opciones.nth(1).click();
        await expect(r.getByRole("alertdialog")).toBeVisible();
        await nadaSeCorta(page, r);
        // El dedo cabe: 44 px en el teléfono.
        if (viewport.width < 700)
          for (const b of await r.locator("[data-antecedente-opciones] button").all())
            expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await foto(page, `${viewport.width}-${tema}-${nombre}`);
      }
    });
