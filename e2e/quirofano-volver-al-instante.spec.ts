import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  arrastrarRaton,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { TAMANOS } from "./apoyo/dos-personas";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePiso,
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Volver a Mi servicio y a la colegiada por el menú enseña de inmediato lo último que se leyó y lo
 * cambia en su lugar cuando llega lo de ahora. Aquí la lectura de esta visita se detiene a propósito:
 * lo que se vea mientras tanto salió de la memoria de la pestaña.
 * Nunca se enseña lo de antes de lo que guardó quien mira, ni lo que vio otra persona, y la base decide
 * si un lugar sigue libre. Datos ficticios. CAPTURAS_VOLVER=<carpeta> guarda las pantallas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 30_000 };
/** Mucho menos de lo que tarda el servidor más cercano, con margen para un equipo cargado. */
const EN_EL_ACTO = { timeout: 1_500 };

/** La Sala 3 pasa a ser de la colegiada: ahí está la cirugía que se ve en la mesa. */
async function sembrar() {
  const e = await sembrarMiServicio();
  psql(`delete from public.sala_semana_tipo where sala_id = '${e.sala3}';
        insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada'
          from generate_series(1, 5) d`);
  return e;
}

const miServicio = (e: Escenario) => `/quirofano?vista=semana&fecha=${e.lunes}`;
const colegiada = (e: Escenario) => `/quirofano/colegiada?semana=${e.lunes}&vista=semana`;

/** Como lo hace un enlace del menú. */
const tocar = (page: Page, ruta: string) =>
  page.evaluate(
    (r) =>
      (window as unknown as { next: { router: { push(r: string): void } } }).next.router.push(r),
    ruta,
  );
async function irseAHoy(page: Page) {
  await tocar(page, "/hoy");
  await expect(page).toHaveURL(/\/hoy$/, T);
  await expect(page.locator("main [data-esqueleto]:visible")).toHaveCount(0, T);
  await page.waitForLoadState("networkidle");
}
/** La lectura de Quirófano de esta visita no llega hasta `soltar`. */
async function detenerLectura(page: Page) {
  let soltar = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  await page.route(/\/quirofano(\/colegiada)?(\?|$)/, async (ruta) => {
    const r = ruta.request();
    if (r.method() === "GET" && r.headers()["rsc"] && !r.headers()["next-router-prefetch"])
      await espera;
    await ruta.fallback().catch(() => undefined);
  });
  return soltar;
}
const esqueleto = (page: Page) => page.locator("[data-esqueleto]:visible");
const actualizando = (page: Page) => page.locator("[data-actualizando]");

/**
 * La píldora no queda encima de los botones de las barras (arriba, abajo y el pie). Las cirugías y los espacios se
 * deslizan debajo de ella y la píldora deja pasar el toque.
 */
async function noTapaBotones(page: Page) {
  const pildora = actualizando(page);
  await expect(pildora).toBeVisible();
  const tapados = await page.evaluate(() => {
    const a = document.querySelector("[data-actualizando]")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>("button, a[href], [role=button]")]
      .filter((b) => b.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .filter((b) => b.closest(".qt-pie, .qt-toma, header, nav"))
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.left < a.right && a.left < r.right && r.top < a.bottom && a.top < r.bottom;
      })
      .map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));
  });
  expect(tapados).toEqual([]);
}

const PANTALLAS = [
  ["Mi servicio", miServicio, (e: Escenario) => `[data-ms-chip='${e.prog.ana}']:visible`],
  [
    "la colegiada",
    colegiada,
    (e: Escenario) => `[data-programacion='${e.prog.colegiada}']:visible`,
  ],
] as const;

for (const [equipo, viewport] of TAMANOS)
  for (const [nombre, ruta, sel] of PANTALLAS)
    test(`${equipo}: volver a ${nombre} enseña lo último en el acto y luego lo de ahora`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const e = await sembrar();
      e.prog.colegiada = psql(
        `select programacion_actual_id from public.cirugias where id = '${e.cx.colegiada}'`,
      );
      await entrarJefe(page, e.j);
      // En el teléfono Mi servicio abre en Día: el lunes; la mesa, en el martes.
      const dir = nombre === "Mi servicio" ? ruta(e) : `${ruta(e)}&dia=${e.dia(1)}`;
      await page.goto(dir);
      const cirugia = page.locator(sel(e)).first();
      await esperarHidratacion(cirugia);
      const antes = (await cirugia.innerText()).trim();
      await page.waitForLoadState("networkidle");
      await irseAHoy(page);

      const soltar = await detenerLectura(page);
      // Mientras tanto, a ese paciente le corrigen el nombre.
      const cual = nombre === "Mi servicio" ? e.cx.ana : e.cx.colegiada;
      psql(`update public.pacientes p set nombre_completo = 'Xóchitl Zapata Quijano'
              from public.cirugias c where c.id = '${cual}' and p.id = c.paciente_id`);
      await tocar(page, dir);
      await expect(cirugia).toBeVisible(EN_EL_ACTO);
      expect((await cirugia.innerText()).trim()).toBe(antes);
      await expect(esqueleto(page)).toHaveCount(0);
      await noTapaBotones(page);
      if (process.env.CAPTURAS_VOLVER) {
        mkdirSync(process.env.CAPTURAS_VOLVER, { recursive: true });
        await page.screenshot({
          path: `${process.env.CAPTURAS_VOLVER}/${nombre.replace(/ /g, "-")}-${equipo}.png`,
        });
      }
      soltar();
      await expect(cirugia).not.toHaveText(antes, T);
      await expect(cirugia).toContainText(/Xóchitl|X\.Z\.Q\./);
      await expect(actualizando(page)).toHaveCount(0, T);
    });

/** Lo que otra persona del servicio programa desde su equipo. */
async function otroPrograma(e: Escenario, cx: string, espacio: [string, string, string, number]) {
  const [sala, fecha, turno, n] = espacio;
  const { error } = await (await clienteJefe(e.j)).schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "cirugia",
    p_ref_id: cx,
    p_sala: sala,
    p_fecha: fecha,
    p_turno: turno,
    p_espacio: n,
    p_duracion_min: 60,
    p_clave: randomUUID(),
  } as never);
  expect(error).toBeNull();
}

test("un lugar que otro ocupó mientras tanto no se puede tomar: lo decide la base", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const e = await sembrarMiServicio();
  await entrarJefe(page, e.j);
  await page.goto(miServicio(e));
  await esperarHidratacion(chip(page, e.prog.ana));
  await page.waitForLoadState("networkidle");
  await irseAHoy(page);
  const soltar = await detenerLectura(page);
  await otroPrograma(e, e.cx.pedro, [e.sala2, e.dia(2), "matutino", 1]);
  await tocar(page, miServicio(e));
  const k = `${e.sala2}|${e.dia(2)}|matutino`;
  // Se ve libre, como estaba: se toca y se elige a alguien.
  await page.locator(`[data-ms-libre='${k}|1']`).click(EN_EL_ACTO);
  await page.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
  const quienes = () =>
    psql(`select coalesce(string_agg(cirugia_id::text, ','), '') from public.programaciones_quirofano
           where sala_id = '${e.sala2}' and fecha = '${e.dia(2)}' and liberada_en is null`);
  const turno = page.locator(`[data-ms-turno='${k}'] [data-ms-chip]`);
  await expect(turno).toContainText("Pedro", T);
  soltar();
  await expect(actualizando(page)).toHaveCount(0, T);
  await expect(turno).toHaveCount(1);
  await expect(turno).toContainText("Pedro");
  expect(quienes()).toBe(e.cx.pedro);
});

test("guardo, me voy y vuelvo: se ve lo guardado en el acto; si otro lo cambió, queda lo del otro", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const e = await sembrarMiServicio();
  await entrarJefe(page, e.j);
  await page.goto(miServicio(e));
  await esperarHidratacion(chip(page, e.prog.jose));
  const k = `${e.sala2}|${e.dia(2)}|matutino`;
  const a = await arrastrarRaton(page, chip(page, e.prog.jose), () =>
    page.locator(`[data-ms-soltar='espacio|${k}|1']:visible`),
  );
  await a.soltar();
  const turno = page.locator(`[data-ms-turno='${k}'] [data-ms-chip]`);
  await expect(turno).toContainText("José", T);
  await expect
    .poll(
      () =>
        psql(`select count(*) from public.programaciones_quirofano where cirugia_id = '${e.cx.jose}'
               and sala_id = '${e.sala2}' and liberada_en is null`),
      T,
    )
    .toBe("1");
  await page.waitForLoadState("networkidle");
  await irseAHoy(page);
  const soltar = await detenerLectura(page);
  // Otro la quita de ahí y pone a Pedro.
  const [id, version] = psql(`select id || '|' || version from public.programaciones_quirofano
     where cirugia_id = '${e.cx.jose}' and liberada_en is null`).split("|");
  const { error } = await (await clienteJefe(e.j)).schema("app").rpc("fn_ms_desprogramar", {
    p_programacion: id,
    p_version: Number(version),
    p_clave: randomUUID(),
  } as never);
  expect(error).toBeNull();
  await otroPrograma(e, e.cx.pedro, [e.sala2, e.dia(2), "matutino", 1]);
  await tocar(page, miServicio(e));
  await expect(turno).toContainText("José", EN_EL_ACTO);
  await expect(esqueleto(page)).toHaveCount(0);
  soltar();
  await expect(turno).toContainText("Pedro", T);
  await expect(turno).toHaveCount(1);
  await page.waitForTimeout(2_500);
  await expect(turno).toContainText("Pedro");
});

/** El guardado de esa cirugía no sale hacia la base hasta que se diga: sigue, o se corta sin llegar. */
async function detenerGuardado(page: Page, cx: string) {
  let decidir: (sale: boolean) => void = () => {};
  const espera = new Promise<boolean>((r) => (decidir = r));
  let ocurrio = false;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (!esAccion(r) || !r.postData()?.includes(cx)) return ruta.fallback();
    ocurrio = true;
    if (await espera) await ruta.continue().catch(() => undefined);
    else await ruta.abort().catch(() => undefined);
  });
  return { decidir, ocurrio: () => ocurrio };
}
const dondeEsta = (cx: string) =>
  psql(`select coalesce(string_agg(sala_id || '|' || fecha, ','), '') from public.programaciones_quirofano
         where cirugia_id = '${cx}' and liberada_en is null`);

for (const llega of [true, false])
  test(`el guardado ${llega ? "tarda" : "falla"} mientras voy a otra pantalla y vuelvo: queda lo que dice la base`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const e = await sembrarMiServicio();
    await entrarJefe(page, e.j);
    await page.goto(miServicio(e));
    await esperarHidratacion(chip(page, e.prog.jose));
    await page.waitForLoadState("networkidle");
    const antes = dondeEsta(e.cx.jose);
    const g = await detenerGuardado(page, e.prog.jose);
    const k = `${e.sala2}|${e.dia(2)}|matutino`;
    const a = await arrastrarRaton(page, chip(page, e.prog.jose), () =>
      page.locator(`[data-ms-soltar='espacio|${k}|1']:visible`),
    );
    await a.soltar();
    await expect.poll(() => g.ocurrio(), T).toBe(true);
    await tocar(page, "/hoy");
    await page.waitForTimeout(1_000);
    await tocar(page, miServicio(e));
    await page.waitForTimeout(1_000);
    g.decidir(llega);
    const nuevo = page.locator(`[data-ms-turno='${k}'] [data-ms-chip]`);
    if (llega) {
      await expect.poll(() => dondeEsta(e.cx.jose), T).toBe(`${e.sala2}|${e.dia(2)}`);
      await expect(nuevo).toContainText("José", T);
    }
    await expect(actualizando(page)).toHaveCount(0, T);
    await expect(page.locator("[data-ms]:visible").first()).toBeVisible(T);
    await page.waitForTimeout(3_000);
    await expect(nuevo).toHaveCount(llega ? 1 : 0);
    if (!llega) {
      expect(dondeEsta(e.cx.jose)).toBe(antes);
      await expect(chip(page, e.prog.jose)).toBeVisible();
    }
  });

test("teléfono: lo que guardo con «Actualizando» no regresa cuando llega la página que se pidió antes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const e = await sembrarMiServicio();
  await entrarJefe(page, e.j);
  const dir = `/quirofano?vista=dia&fecha=${e.dia(2)}`;
  await page.goto(dir);
  const libre = page.locator(`[data-ms-libre='${e.sala2}|${e.dia(2)}|matutino|1']:visible`);
  await esperarHidratacion(libre);
  await page.waitForLoadState("networkidle");
  await irseAHoy(page);

  // La página de esta visita se lee ya, antes del guardado, y llega después.
  let soltar = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  let leida = false;
  await page.route(/\/quirofano\?/, async (ruta) => {
    const r = ruta.request();
    if (leida || r.method() !== "GET" || !r.headers()["rsc"] || r.headers()["next-router-prefetch"])
      return ruta.fallback();
    const respuesta = await ruta.fetch();
    leida = true;
    await espera;
    await ruta.fulfill({ response: respuesta }).catch(() => undefined);
  });
  await tocar(page, dir);
  await expect(libre).toBeVisible(EN_EL_ACTO);
  await expect.poll(() => leida, T).toBe(true);
  const porProgramar = page.locator("[data-boton-por-programar]");
  const cuantas = (await porProgramar.textContent())!.trim();
  await libre.click();
  const elegir = page.getByRole("dialog", { name: "¿A quién pones?" });
  await elegir.getByRole("tab", { name: /^Externa/ }).click();
  await elegir.locator(`[data-ms-cola-item='${e.cx.maria}']`).click();
  await expect.poll(() => dondeEsta(e.cx.maria), T).toBe(`${e.sala2}|${e.dia(2)}`);
  await expect(porProgramar).not.toHaveText(cuantas, T);
  const despues = (await porProgramar.textContent())!.trim();
  // Desde aquí, el botón nunca vuelve a decir la cuenta de antes.
  await page.evaluate(() => {
    const w = window as unknown as { cuentas: string[] };
    w.cuentas = [];
    const ver = () => {
      const t = [...document.querySelectorAll("[data-boton-por-programar]")]
        .find((b) => b.checkVisibility())
        ?.textContent?.trim();
      if (t && w.cuentas.at(-1) !== t) w.cuentas.push(t);
      requestAnimationFrame(ver);
    };
    ver();
  });
  soltar();
  await expect(actualizando(page)).toHaveCount(0, T);
  await page.waitForTimeout(2_500);
  await expect(porProgramar).toHaveText(despues);
  expect(
    await page.evaluate(() => (window as unknown as { cuentas: string[] }).cuentas),
  ).not.toContain(cuantas);
});

test("lo guardado en otra pantalla borra lo recordado: no se enseña lo de antes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const e = await sembrar();
  await entrarJefe(page, e.j);
  await page.goto(colegiada(e));
  await expect(page.locator(".mesa-pantalla").first()).toBeVisible(T);
  await page.waitForLoadState("networkidle");
  await tocar(page, miServicio(e));
  await esperarHidratacion(chip(page, e.prog.jose));
  const k = `${e.sala2}|${e.dia(2)}|matutino`;
  const a = await arrastrarRaton(page, chip(page, e.prog.jose), () =>
    page.locator(`[data-ms-soltar='espacio|${k}|1']:visible`),
  );
  await a.soltar();
  await expect(page.locator(`[data-ms-turno='${k}'] [data-ms-chip]`)).toContainText("José", T);
  await page.waitForLoadState("networkidle");
  const soltar = await detenerLectura(page);
  await tocar(page, colegiada(e));
  await expect(esqueleto(page).first()).toBeVisible(T);
  soltar();
  await expect(page.locator(`[data-programacion]:visible`).first()).toBeVisible(T);
});

test("computadora compartida: la siguiente persona no ve lo que dejó la anterior", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const e = await sembrarMiServicio();
  const [uno, dos] = [e.j.residente, e.j.medicos[0]];
  const id = (n: string) =>
    psql(`select id from public.personal where nombre_completo = '${n}'
           and servicio_id = '${e.servicioId}'`);
  darPin(id(uno), "135792");
  darPin(id(dos), "246813");
  await page.goto(`/e/${await crearEnlacePiso(e.servicioId)}`);
  const entrar = async (nombre: string, pin: string) => {
    const campo = page.getByLabel("Escribe tu nombre");
    await esperarHidratacion(campo);
    const persona = page.getByRole("button", { name: new RegExp(nombre) });
    await expect(async () => {
      await campo.fill(nombre);
      await expect(persona).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await persona.click();
    const destino = new URL(page.url()).searchParams.get("siguiente") ?? "/hoy";
    await page.getByLabel("Tu PIN").fill(pin);
    await expect(page).toHaveURL((u) => destino.startsWith(u.pathname), T);
  };
  await entrar(uno, "135792");
  await page.evaluate(() => ((window as unknown as { misma: boolean }).misma = true));
  await tocar(page, miServicio(e));
  await expect(chip(page, e.prog.ana)).toBeVisible(T);
  await page.waitForLoadState("networkidle");
  await irseAHoy(page);
  // La sesión se bloquea sin recargar la página y entra otra persona.
  psql(`begin; set local session_replication_role = replica;
        update public.sesiones_dispositivo set creado_en = now() - interval '20 min',
               ultimo_uso_en = now() - interval '20 min'
         where servicio_id = '${e.servicioId}' and revocada_en is null and compartida;
        update privado.actividad_sesiones a set actividad_en = now() - interval '20 min',
               desbloqueada_en = now() - interval '20 min'
          from public.sesiones_dispositivo s
         where s.id = a.sesion_id and s.servicio_id = '${e.servicioId}' and s.compartida; commit;`);
  await tocar(page, "/censo");
  await expect(page).toHaveURL(/\/desbloquear/, T);
  await entrar(dos, "246813");
  const soltar = await detenerLectura(page);
  await tocar(page, miServicio(e));
  await expect(esqueleto(page).first()).toBeVisible(T);
  await expect(chip(page, e.prog.ana).filter({ visible: true })).toHaveCount(0);
  soltar();
  await expect(chip(page, e.prog.ana)).toBeVisible(T);
});
