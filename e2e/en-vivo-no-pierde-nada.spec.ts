import { expect, test, type Page } from "@playwright/test";
import {
  abrirSemana,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Lo que cambia otra persona llega solo sin quitar nada de lo que se está haciendo, también en las
 * pantallas que cambian su dirección sin navegar (pase, mesa, Mi servicio). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1280, height: 800 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 15_000 };

/** Anota si algo se vuelve a montar, si sale un esqueleto o si se pide el documento entero. */
async function vigilar(page: Page, nodo: string) {
  const documentos: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) documentos.push(r.url());
  });
  await page.evaluate((sel) => {
    const w = window as unknown as { __nodo: Element | null; __esqueleto: boolean };
    w.__nodo = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length > 0)!;
    w.__esqueleto = false;
    const mirar = () => {
      const alguno = [...document.querySelectorAll('[aria-busy="true"]')];
      if (alguno.some((x) => x.getClientRects().length > 0)) w.__esqueleto = true;
      requestAnimationFrame(mirar);
    };
    mirar();
  }, nodo);
  return async () => {
    expect(documentos).toEqual([]);
    expect(
      await page.evaluate(() => {
        const w = window as unknown as { __nodo: Element | null; __esqueleto: boolean };
        return { mismoNodo: !!w.__nodo?.isConnected, esqueleto: w.__esqueleto };
      }),
    ).toEqual({ mismoNodo: true, esqueleto: false });
  };
}

async function piso() {
  const s = await sembrarCensoIngreso();
  const pacientes = [];
  for (const [nombre, cama] of [
    ["Paciente Prueba Uno", "301"],
    ["Paciente Prueba Dos", "302"],
    ["Paciente Prueba Tres", "303"],
  ]) {
    const n = `${nombre} ${s.sufijo}`;
    const p = await pacienteEn(s, { nombre: n, cama, ingresoHaceHoras: 72 });
    pacientes.push({ nombre: n, estanciaId: p.estanciaId });
  }
  const otro = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const agregar = async (estancia: string, texto: string) => {
    const { error } = await otro.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: texto,
      p_datos: { escrito: true },
    } as never);
    expect(error).toBeNull();
  };
  return { s, pacientes, agregar };
}

async function programarAlDePiso(esc: Escenario, fecha: string, sala = esc.sala1) {
  const jefe = await clienteJefe(esc.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: esc.piso,
    p_sala: sala,
    p_fecha: fecha,
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_codigos: {
      procedimiento_cie9: "79.35",
      procedimiento_texto: "RAFI de prueba",
      diagnostico_cie10: "S72.3",
      diagnostico_texto: "Fractura de prueba",
    },
  } as never);
  expect(error).toBeNull();
}

test("pase: en el segundo paciente, con la hoja abierta y texto a medias, llega lo de otro y nada se pierde", async ({
  page,
}) => {
  const { s, agregar } = await piso();
  await entrarComoResidente(page, s);
  await page.goto("/hoy/pase?filtro=todos");
  const tarjeta = page.locator("[data-tarjeta-pase][data-actual]:visible");
  await esperarHidratacion(page.locator("[data-visto]:visible").first());
  const primero = await tarjeta.getAttribute("data-tarjeta-pase");
  await page.locator("body").press("ArrowRight");
  await expect(tarjeta).not.toHaveAttribute("data-tarjeta-pase", primero!);
  const segundo = (await tarjeta.getAttribute("data-tarjeta-pase"))!;
  await expect(page).toHaveURL(new RegExp(`paciente=${segundo}`));
  await page.waitForTimeout(3_000); // el canal ya escucha
  await page.locator("body").press("p");
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
  const campo = hoja.getByRole("textbox", { name: "Pendiente" });
  await campo.fill("Texto a medias");
  await campo.press("Home");
  const estado = () =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLInputElement;
      const desplazados = [...document.querySelectorAll("*")]
        .filter((x) => x.scrollTop > 0)
        .map((x) => `${x.tagName} ${Math.round(x.scrollTop)}`);
      return { foco: a.value, cursor: a.selectionStart, desplazados, y: window.scrollY };
    });
  await page.evaluate(() => {
    for (const x of document.querySelectorAll("dialog[open], dialog[open] *"))
      if (x.scrollHeight > x.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(x).overflowY))
        x.scrollTop = 30;
  });
  const antes = await estado();
  const revisar = await vigilar(page, "dialog[open] textarea, dialog[open] input");
  const nuevo = `Avisar al familiar ${s.sufijo}`;
  await agregar(segundo, nuevo);
  // La hoja sigue encima: lo nuevo se pinta detrás.
  await expect(tarjeta).toContainText(nuevo, T);
  await expect(tarjeta).toHaveAttribute("data-tarjeta-pase", segundo);
  await expect(campo).toHaveValue("Texto a medias");
  expect(await estado()).toEqual(antes);
  await expect(page).toHaveURL(new RegExp(`paciente=${segundo}`));
  await revisar();
  // Y lo que cambia después también llega.
  await agregar(segundo, `Otra cosa ${s.sufijo}`);
  await expect(tarjeta).toContainText(`Otra cosa ${s.sufijo}`, T);
  await expect(campo).toHaveValue("Texto a medias");
  await revisar();
});

test("mesa: en otro día elegido, llega lo de otro y sigue el día", async ({ page }) => {
  const esc = await sembrarMiServicio();
  await entrarJefe(page, esc.j);
  await page.goto(`/quirofano/colegiada?semana=${esc.lunes}`);
  await expect(page.locator("[data-mesa-lienzo][data-vista='semana']")).toBeVisible(T);
  await page.getByRole("group", { name: "Vista" }).getByRole("button", { name: "Día" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("vista")).toBe("dia");
  const direccion = page.url();
  const fecha = new URL(direccion).searchParams.get("dia")!;
  await page.waitForTimeout(3_000);
  const lienzo = page.locator("[data-mesa-lienzo]");
  const revisar = await vigilar(page, "[data-mesa-lienzo]");
  await programarAlDePiso(esc, fecha, esc.sala2);
  await expect(lienzo).toContainText("RAFI de prueba", T);
  await expect(lienzo).toHaveAttribute("data-vista", "dia");
  expect(page.url()).toBe(direccion);
  await revisar();
});

test("Mi servicio: en otra semana elegida, llega lo de otro y sigue la semana", async ({
  page,
}) => {
  const esc = await sembrarMiServicio();
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, esc.j);
  await abrirSemana(page, esc);
  await page.waitForTimeout(2_000);
  await page.getByRole("button", { name: "Semana siguiente", exact: true }).click();
  await expect(chip(page, esc.prog.ana)).toHaveCount(0, T);
  await page.waitForTimeout(3_000);
  const direccion = page.url();
  const revisar = await vigilar(page, "[data-ms-turno]");
  await programarAlDePiso(esc, esc.dia(8));
  const turno = page.locator(
    `[data-ms-turno='${esc.sala1}|${esc.dia(8)}|matutino'] [data-ms-chip]`,
  );
  await expect(turno).toHaveCount(1, T);
  expect(page.url()).toBe(direccion);
  await revisar();
});

test("con un ancla en la dirección, lo de otro también llega", async ({ page }) => {
  const { s, pacientes, agregar } = await piso();
  await entrarComoResidente(page, s);
  await page.goto("/censo#fin");
  const fila = page.locator("tr[data-clave]", { hasText: pacientes[0].nombre });
  await expect(fila).toBeVisible();
  await page.waitForTimeout(3_000);
  for (const texto of [`Primero ${s.sufijo}`, `Segundo ${s.sufijo}`]) {
    await agregar(pacientes[0].estanciaId, texto);
    await expect(fila).toContainText(texto, T);
  }
  await expect(page).toHaveURL(/\/censo#fin$/);
});

test("lo que cambió estando en Resumen se ve al abrir lo ya visitado: ficha, censo, «atrás» y Quirófano", async ({
  page,
}) => {
  const esc = await sembrarMiServicio();
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, esc.j);
  const ir = async (href: string) => {
    await page.evaluate((h) => {
      const w = window as unknown as { next: { router: { push: (h: string) => void } } };
      w.next.router.push(h);
    }, href);
    await expect(page).toHaveURL((u) => u.pathname + u.search === href, T);
  };
  const ficha = `/censo?paciente=${esc.piso}`;
  const quirofano = `/quirofano?vista=semana&fecha=${esc.lunes}`;
  const turno = page.locator(
    `[data-ms-turno='${esc.sala1}|${esc.dia(3)}|matutino'] [data-ms-chip]`,
  );
  await page.goto(quirofano);
  await expect(page.locator("[data-ms-turno]").locator("visible=true").first()).toBeVisible(T);
  await expect(turno).toHaveCount(0);
  await ir(ficha);
  await expect(page.locator("dialog[data-tarjeta-paciente][open]")).toBeVisible(T);
  await page.waitForTimeout(1_000);
  await ir("/hoy");
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  await page.waitForTimeout(3_000);
  await programarAlDePiso(esc, esc.dia(3));
  const jefe = await clienteJefe(esc.j);
  const cambio = await jefe
    .schema("app")
    .rpc("fn_cambiar_cama", { p_estancia: esc.piso, p_cama: "377" } as never);
  expect(cambio.error).toBeNull();
  // Resumen ya releyó: se ven los dos cambios.
  const enResumen = page.getByRole("button", { name: /^377/ }).locator("visible=true").first();
  await expect(enResumen).toContainText("RAFI de prueba", T);
  await page.waitForTimeout(1_500);
  await page.goBack();
  const tarjeta = page.locator("dialog[data-tarjeta-paciente][open]");
  await expect(tarjeta).toContainText("377", T);
  await ir("/hoy");
  await ir(quirofano);
  await expect(turno).toHaveCount(1, T);
  await ir(ficha);
  await expect(tarjeta).toContainText("377", T);
});
