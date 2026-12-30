import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
import { esAccion, perderLaSiguienteRespuesta } from "./apoyo/red";
import { esperarHidratacion, recibeToques, seAlcanzaALeer } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// «Al recabarla… debe de darse una opción de tomar foto o selección de foto de galería para que la imagen quede
// guardada» (Ángel, 26-dic-2026): toda imagen por recabar abre su hoja de fotos, desde donde se toque, y al guardar
// queda hecha. «Deshacer» regresa las dos cosas. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const TAM = { tel: { width: 390, height: 844 }, pc: { width: 1280, height: 860 } } as const;
type Tam = keyof typeof TAM;
const CAPTURAS = process.env.CAPTURAS_FOTO;

const NOMBRES = {
  control: "Estudio de imagen",
  lesion: "Radiografía de la lesión",
  torax: "Tele de tórax",
  ecg: "Electrocardiograma",
  tac: "TAC de tobillo",
  conFoto: "Rx de muñeca",
  valorador: "Radiografía de pelvis",
  eco: "Ecocardiograma",
} as const;
type Cual = keyof typeof NOMBRES;
const CUALES = Object.keys(NOMBRES) as Cual[];
const ESPERADA: Record<Cual, string> = { ...NOMBRES };

/** Un operado con sus imágenes ya solicitadas: la de la cirugía la pide la base sola (0139). */
async function sembrar(cama: string, cuales: Cual[] = CUALES) {
  const j = await sembrarJefatura();
  const d = (await dispositivoDe(j.servicioId, j.residente)).schema("app");
  const nombre = "Paciente Prueba Imagen";
  const { data, error } = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "derecho",
    p_cama: cama,
    p_requiere_protocolo: true,
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const e = (data as { estancia_id: string }).estancia_id;
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                                     diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
        select unidad_id, servicio_id, paciente_id, id, 'piso', medico_tratante_id, 'realizada', 'S52.5',
               medico_tratante_id, now() - interval '3 hours', now() - interval '2 hours', 50
          from public.estancias where id = '${e}'`);
  const crear = async (tipo: string, texto: string, datos: object) => {
    const r = await d.rpc("fn_crear_pendiente", {
      p_estancia: e,
      p_tipo: tipo,
      p_descripcion: texto,
      p_datos: datos,
    } as never);
    if (r.error) throw new Error(`${tipo}: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  const deLaBase = (w: string) =>
    psql(
      `select id from public.pendientes where estancia_id = '${e}' and estado = 'abierto' and ${w}`,
    );
  const deValoracion = (tipo: string, texto: string, datos: string) =>
    psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos)
          select unidad_id, servicio_id, id, '${tipo}', '${texto}', 'manual', '${datos}'
            from public.estancias where id = '${e}' returning id`);
  const nace: Record<Cual, () => string | Promise<string>> = {
    control: () => deLaBase("tipo = 'rx_control' and datos ? 'cirugia_id'"),
    lesion: () => deLaBase("tipo = 'rx_lesion'"),
    torax: () => deLaBase("tipo = 'rx_torax'"),
    ecg: () => deLaBase("tipo = 'ecg'"),
    tac: () => crear("rx_control", NOMBRES.tac, { escrito: true }),
    conFoto: () => crear("rx_control", NOMBRES.conFoto, { escrito: true, exige_foto: true }),
    valorador: () => deValoracion("rx_control", NOMBRES.valorador, '{"para":"vpo"}'),
    eco: () =>
      deValoracion("estudio_gabinete", NOMBRES.eco, '{"para":"vpo","formato":"servicios"}'),
  };
  const ids = {} as Record<Cual, string>;
  for (const c of cuales) ids[c] = await nace[c]();
  const suyos = Object.values(ids)
    .map((x) => `'${x}'`)
    .join(",");
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${e}' and estado = 'abierto' and id not in (${suyos})`);
  for (const id of Object.values(ids)) {
    const r = await d.rpc("fn_pendiente_solicitar", { p_pendiente: id } as never);
    if (r.error) throw new Error(`solicitar: ${r.error.message}`);
  }
  return { j, e, ids, nombre, d };
}

async function entrar(browser: Browser, j: Jefatura, t: Tam, persona = j.residente) {
  const ctx = await browser.newContext({
    viewport: TAM[t],
    hasTouch: t === "tel",
    isMobile: t === "tel",
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    reducedMotion: "reduce",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  return page;
}
const captura = async (page: Page, nombre: string) => {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
};
async function aPendientes(page: Page) {
  await page.goto("/pendientes");
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await expect(todos).toHaveAttribute("aria-pressed", "true");
}
const enLista = (page: Page, id: string) => page.locator(`[data-vigente="${id}"]:visible`).first();
const circulo = (page: Page, id: string) => enLista(page, id).locator("[data-circulo]");
const deshacer = (page: Page) => page.getByRole("button", { name: "Deshacer", exact: true });
const hoja = (page: Page, cual: Cual) =>
  page.getByRole("dialog", { name: ESPERADA[cual], exact: true });

const cadena = (id: string) =>
  psql(`with recursive c as (select id, estado, 1 as n from public.pendientes where id = '${id}'
          union all select x.id, x.estado, c.n + 1 from public.pendientes x join c on x.anterior_id = c.id)
        select string_agg(estado::text, ',' order by n) from c`);
const fotosVivas = (e: string) =>
  Number(
    psql(`select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
           where j.estancia_id = '${e}' and a.subido_en is not null and a.anulado_en is null`),
  );
const quedo = (id: string, e: string) => `${cadena(id)} · ${fotosVivas(e)}`;

const archivo = async (page: Page) => ({
  name: "rx.jpg",
  mimeType: "image/jpeg",
  buffer: await fotoDeHoja(page),
});
/** Elige la foto en la hoja abierta. La de la lesión y el control se guarda ahí; la otra, al recortarla. */
async function elegir(page: Page, h: Locator, conVistas: boolean, origen: "camara" | "galeria") {
  const f = await archivo(page);
  const espera = page.waitForEvent("filechooser");
  // Un TAC abre en sus cortes; lo demás, en AP.
  if (conVistas)
    await h
      .locator(origen === "camara" ? "#tarjeta-ap, #tarjeta-corte" : "#tarjeta-galeria")
      .click();
  else await h.locator(origen === "camara" ? "[data-tomar-foto]" : "[data-elegir-galeria]").click();
  await (await espera).setFiles(f);
}
const VISTAS: Cual[] = ["control", "lesion", "tac", "conFoto", "valorador"];
async function guardarSuFoto(page: Page, cual: Cual, origen: "camara" | "galeria" = "camara") {
  const h = hoja(page, cual);
  await expect(h).toBeVisible();
  const conVistas = VISTAS.includes(cual);
  await elegir(page, h, conVistas, origen);
  if (conVistas) {
    await expect(h.locator("[data-guardar-estudio]")).toBeEnabled({ timeout: 25_000 });
    await h.locator("[data-guardar-estudio]").click();
  } else await guardarLaElegida(page, cual);
}
/** La tele de tórax va completa, a «Guardar»; el papel del electro o del eco se recorta («Usar así»). */
async function guardarLaElegida(page: Page, cual: Cual) {
  if (cual === "torax") await page.getByRole("button", { name: "Guardar estudio" }).click();
  else await usarRecorte(page);
}
const aviso = (page: Page, texto: string | RegExp) =>
  page.getByRole("status").filter({ hasText: texto }).first();

/** La hoja, con el nombre del pendiente, cámara y galería, y sus salidas; y se cierra sin tocar nada. */
async function esSuHoja(page: Page, cual: Cual, noAplica = true) {
  const h = hoja(page, cual);
  await expect(h, cual).toBeVisible();
  await expect(page.locator("[data-hoja-cierre]")).toHaveCount(0);
  await expect(h.getByRole("button", { name: /Tomar foto|^AP|^Corte 1/ }).first()).toBeVisible();
  await expect(h.getByRole("button", { name: /galería/ })).toBeVisible();
  const salidas = h.locator("[data-salidas-foto]");
  await expect(salidas.getByRole("button", { name: "Ya está, sin foto" })).toHaveCount(
    cual === "conFoto" ? 0 : 1,
  );
  if (cual === "conFoto") await expect(h.getByText(/Se pidió con foto/)).toBeVisible();
  if (noAplica)
    await expect(salidas.getByRole("button", { name: /No aplica|Anular/ })).toBeVisible();
  for (const b of await h
    .locator(
      "[data-salidas-foto] button, button[id^='tarjeta-']:not([role='radio']), [data-hoja-una-foto] button",
    )
    .all()) {
    const caja = await b.boundingBox();
    if (caja) expect(caja.height, await b.innerText()).toBeGreaterThanOrEqual(43.5);
  }
  await page.keyboard.press("Escape");
  await expect(h).toBeHidden();
}

for (const t of ["tel", "pc"] as Tam[])
  test(`${t}: cada imagen abre su hoja de fotos en Pendientes, el pase, la ficha, el Resumen y Prioritarios`, async ({
    browser,
  }) => {
    const s = await sembrar(t === "tel" ? "F-1" : "F-2");
    const jefe = clienteAnonimo();
    await jefe.auth.signInWithPassword({ email: s.j.correo, password: s.j.contrasena });
    const m = await jefe
      .schema("app")
      .rpc("fn_prioridad_marcar", { p_pendiente: s.ids.tac } as never);
    expect(m.error).toBeNull();
    const page = await entrar(browser, s.j, t);

    await test.step("Prioritarios", async () => {
      const enterado = page.locator("[data-enterado]");
      await enterado.click({ timeout: 8_000 }).catch(() => {});
      await page.locator("[data-voy-yo]:visible").first().click();
      await expect(page.locator("[data-hecho-prioritario]:visible").first()).toBeEnabled();
      await recibeToques(page);
      await page.locator("[data-hecho-prioritario]:visible").first().click();
      await esSuHoja(page, "tac");
    });

    await test.step("Pendientes, con el círculo", async () => {
      await aPendientes(page);
      for (const c of CUALES) {
        await circulo(page, s.ids[c]).click();
        await esSuHoja(page, c);
      }
    });

    await test.step("Pendientes, desde la tarjeta: «Completar»", async () => {
      await enLista(page, s.ids.ecg).locator("[data-abrir-pendiente]").first().click();
      await seAlcanzaALeer(page); // ahí estaba el pendiente de abajo
      await page.locator('[data-panel-pendiente] [data-paso="completar"]:visible').click();
      await esSuHoja(page, "ecg");
    });

    await test.step("el pase", async () => {
      await page.goto(`/hoy/pase?paciente=${s.e}&filtro=todos`);
      const tarjeta = page.locator("[data-tarjeta-pase][data-actual]:visible");
      if (t === "tel") {
        const pestana = tarjeta.getByRole("tab", { name: /^Pendientes/ });
        await esperarHidratacion(pestana);
        await pestana.click();
      }
      for (const c of CUALES) {
        const b = tarjeta.locator(`[data-renglon-pase="${s.ids[c]}"] [data-renglon-accion]`);
        await esperarHidratacion(b);
        await b.click();
        await esSuHoja(page, c);
      }
    });

    await test.step("la ficha", async () => {
      await page.goto(`/censo?paciente=${s.e}`);
      const f = page.getByRole("dialog", { name: s.nombre, exact: true });
      await expect(f).toBeVisible();
      await page.waitForTimeout(1500);
      for (const b of await f.locator('[data-abierta="no"] > h3 > button').all())
        await b.click().catch(() => {});
      await page.waitForTimeout(800);
      // La lesión y el control del operado viven en «Resultado de la cirugía», con su «Tomar foto».
      for (const c of CUALES.filter((x) => x !== "control" && x !== "lesion")) {
        const b = f.locator(`[id="pendiente-${s.ids[c]}"] > button`).first();
        await (t === "tel" ? b.tap() : b.click());
        await esSuHoja(page, c);
      }
    });

    await test.step("Resumen de piso", async () => {
      for (const [grupo, cuales] of [
        [/^Rayos X/, ["control", "lesion", "torax", "tac", "conFoto", "valorador"]],
        [/^Electrocardiograma/, ["ecg"]],
        [/^Interconsultas/, ["eco"]],
      ] as [RegExp, Cual[]][]) {
        await page.goto("/hoy");
        const g = page
          .locator('[data-seccion="pendientes"]')
          .getByRole("button", { name: grupo })
          .first();
        await esperarHidratacion(g);
        await g.click();
        for (const c of cuales) {
          await page
            .getByRole("button", {
              name: new RegExp(
                `^Cerrar: .*${ESPERADA[c].replace(/^Radiografía /, "")} de ${s.nombre}`,
                "i",
              ),
            })
            .first()
            .click();
          await esSuHoja(page, c);
        }
      }
    });
    for (const c of CUALES) expect(cadena(s.ids[c]), c).toBe("abierto");
    expect(fotosVivas(s.e)).toBe(0);
    await page.context().close();
  });

test("la queja: el control de la cirugía con el círculo → cámara → guardar queda hecho, la foto en la ficha; «Deshacer» regresa las dos", async ({
  browser,
}) => {
  const s = await sembrar("F-3", ["control"]);
  const id = s.ids.control;
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  await circulo(page, id).click();
  await guardarSuFoto(page, "control");
  await expect(aviso(page, "Hecho con foto")).toContainText("Estudio de imagen");
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto · 1");
  await expect(enLista(page, id)).toHaveCount(0);
  await deshacer(page).click();
  await expect(aviso(page, "Se deshizo")).toBeVisible();
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto,abierto · 0");

  // Otra vez, y ahora se queda: la foto se ve en la ficha.
  await page.waitForTimeout(600);
  await page.locator("[data-circulo]:visible").first().click();
  await guardarSuFoto(page, "control", "galeria");
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto,resuelto · 1");
  await page.goto(`/censo?paciente=${s.e}`);
  const f = page.getByRole("dialog", { name: s.nombre, exact: true });
  await expect(f.getByRole("button", { name: "Ver foto: Control, después" })).toBeVisible();
  await page.context().close();
});

test("lo pedido «Con foto»: guarda, cierra y se deshace desde esa hoja", async ({ browser }) => {
  const s = await sembrar("F-4", ["conFoto"]);
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  await circulo(page, s.ids.conFoto).click();
  await guardarSuFoto(page, "conFoto");
  await expect(aviso(page, "Hecho con foto")).toContainText("Rx de muñeca");
  await expect.poll(() => quedo(s.ids.conFoto, s.e)).toBe("resuelto · 1");
  await deshacer(page).click();
  await expect.poll(() => quedo(s.ids.conFoto, s.e)).toBe("resuelto,abierto · 0");
  await page.context().close();
});

for (const cual of ["torax", "ecg", "eco"] as const)
  test(`${ESPERADA[cual]}: la foto lo deja hecho, desde el círculo y desde «Foto»; «Deshacer» regresa las dos`, async ({
    browser,
  }) => {
    const s = await sembrar(`F-${cual}`, [cual]);
    const id = s.ids[cual];
    const page = await entrar(browser, s.j, "tel");
    await aPendientes(page);
    await circulo(page, id).click();
    await guardarSuFoto(page, cual, "galeria");
    await expect(aviso(page, "Hecho con foto")).toContainText(ESPERADA[cual]);
    await expect.poll(() => quedo(id, s.e)).toBe("resuelto · 1");
    await deshacer(page).click();
    await expect.poll(() => quedo(id, s.e)).toBe("resuelto,abierto · 0");
    // La cámara de la tarjeta («Agregar evidencia»): la misma foto, el mismo cierre.
    await page.waitForTimeout(600);
    await page.locator("[data-abrir-pendiente]:visible").first().click();
    const espera = page.waitForEvent("filechooser");
    await page.locator("[data-panel-pendiente] [data-foto]:visible").click();
    await (await espera).setFiles(await archivo(page));
    await guardarLaElegida(page, cual);
    await expect.poll(() => quedo(id, s.e)).toBe("resuelto,resuelto · 1");
    await page.context().close();
  });

test("las salidas: «Ya está, sin foto» y «No aplica…» no guardan foto", async ({ browser }) => {
  const s = await sembrar("F-5", ["tac", "torax", "ecg"]);
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  for (const c of ["tac", "ecg"] as const) {
    await circulo(page, s.ids[c]).click();
    await hoja(page, c).getByRole("button", { name: "Ya está, sin foto" }).click();
    await expect.poll(() => cadena(s.ids[c]), c).toBe("resuelto");
    await expect(hoja(page, c)).toBeHidden();
    await page.waitForTimeout(2500);
  }
  await deshacer(page).last().click();
  await expect.poll(() => cadena(s.ids.ecg)).toBe("resuelto,abierto");
  await page.waitForTimeout(600);
  await circulo(page, s.ids.torax).click();
  await hoja(page, "torax")
    .getByRole("button", { name: /No aplica/ })
    .click();
  const porque = page.getByRole("dialog").last();
  await expect(porque).toBeVisible();
  expect(cadena(s.ids.torax)).toBe("abierto");
  expect(fotosVivas(s.e)).toBe(0);
  await page.context().close();
});

test("si otra persona cambió algo después, «Deshacer» no toca ni la foto ni el pendiente: dice qué y quién", async ({
  browser,
}) => {
  const s = await sembrar("F-6", ["torax", "tac"]);
  const page = await entrar(browser, s.j, "pc");
  await aPendientes(page);
  // Otra persona vuelve a pedir lo mismo.
  await circulo(page, s.ids.torax).click();
  await guardarSuFoto(page, "torax");
  await expect(deshacer(page)).toBeVisible();
  await expect.poll(() => quedo(s.ids.torax, s.e)).toBe("resuelto · 1");
  const otra = (await dispositivoDe(s.j.servicioId, s.j.medicos[0])).schema("app");
  const nuevo = await otra.rpc("fn_crear_pendiente", {
    p_estancia: s.e,
    p_tipo: "rx_torax",
  } as never);
  expect(nuevo.error).toBeNull();
  await deshacer(page).click();
  await expect(aviso(page, /ya agregó otro igual/)).toBeVisible();
  await expect(page.getByText("Se deshizo", { exact: true })).toHaveCount(0);
  expect(quedo(s.ids.torax, s.e)).toBe("resuelto · 1");

  // El jefe anula la foto.
  await page.reload();
  await circulo(page, s.ids.tac).click();
  await guardarSuFoto(page, "tac");
  await expect(deshacer(page)).toBeVisible();
  await expect.poll(() => quedo(s.ids.tac, s.e)).toBe("resuelto · 2");
  const jefe = clienteAnonimo();
  await jefe.auth.signInWithPassword({ email: s.j.correo, password: s.j.contrasena });
  const anula = await jefe.schema("app").rpc("fn_anular_archivo", {
    p_archivo: psql(`select archivo_id from public.adjuntos where pendiente_id = '${s.ids.tac}'`),
    p_motivo: "De prueba",
  } as never);
  expect(anula.error).toBeNull();
  await deshacer(page).click();
  await expect(aviso(page, /ya anuló esa foto/)).toBeVisible();
  expect(quedo(s.ids.tac, s.e)).toBe("resuelto · 1");
  await page.context().close();
});

test("el «Deshacer» de la lista también regresa las dos, y deja la foto que ya tenía", async ({
  browser,
}) => {
  const s = await sembrar("F-7", ["tac"]);
  const page = await entrar(browser, s.j, "pc");
  await aPendientes(page);
  await circulo(page, s.ids.tac).click();
  await guardarSuFoto(page, "tac");
  await expect.poll(() => quedo(s.ids.tac, s.e)).toBe("resuelto · 1");
  // Tocar «Completados» antes de que responda pierde el toque: con el equipo cargado, la lista no se abría.
  await deshacerDeLaLista(page);
  await expect.poll(() => quedo(s.ids.tac, s.e)).toBe("resuelto,abierto · 0");
  await page.context().close();
});

// ── Lo que falla a medias ───────────────────────────────────────────────────────────

/** Una foto ya guardada en ese pendiente (de otro aparato, o de un guardado que se cortó antes de cerrar). */
async function yaConFoto(s: Awaited<ReturnType<typeof sembrar>>, id: string, vista?: string) {
  const r = await s.d.rpc("fn_reservar_adjunto", {
    p_estancia: s.e,
    p_tipo: "estudio",
    p_mime: "image/jpeg",
    p_bytes: 50_000,
    p_modalidad: vista === "corte" ? "tac" : "rx",
    p_pendiente: id,
    ...(vista ? { p_vista: vista } : {}),
  } as never);
  if (r.error) throw new Error(`reservar: ${r.error.message}`);
  const a = (r.data as { archivo_id: string }).archivo_id;
  psql(`set session_replication_role = replica;
        update public.archivos set subido_en = now(), sha256 = sha256('${a}') where id = '${a}'`);
  return a;
}
const viva = (archivo: string) =>
  psql(`select anulado_en is null from public.archivos where id = '${archivo}'`) === "t";
/** «Deshacer» en la lista, donde solo se sabe qué pendiente es. */
async function deshacerDeLaLista(page: Page) {
  await page.reload();
  const plegados = page.locator("[data-plegados]:visible").first();
  await esperarHidratacion(plegados);
  await plegados.click();
  await page.locator("[data-deshacer-hecho]:visible").first().click();
}
const noSabemos = (page: Page) => page.locator("[data-sin-respuesta]");

/** La conexión con la base se corta mientras corre esa función, antes de que termine. */
async function cortarLaBase(estancia: string, funcion: string, tocar: () => Promise<void>) {
  const puerto = process.env.SUPABASE_BD_PUERTO ?? "54322";
  const otra = spawn(
    "psql",
    [
      "-X",
      "-q",
      "-c",
      "begin",
      "-c",
      `select from public.estancias where id = '${estancia}' for update`,
    ].concat(["-c", "select pg_sleep(60)"]),
    {
      env: {
        ...process.env,
        PGHOST: "127.0.0.1",
        PGPORT: puerto,
        PGUSER: "postgres",
        PGPASSWORD: "postgres",
        PGDATABASE: "postgres",
        PGAPPNAME: "corta-la-base",
      },
      stdio: "ignore",
    },
  );
  const matar = (w: string) =>
    psql(
      `select count(pg_terminate_backend(pid)) from pg_stat_activity where pid <> pg_backend_pid() and ${w}`,
    );
  const durmiendo = "application_name = 'corta-la-base' and query like '%pg_sleep%'";
  try {
    await expect
      .poll(() => psql(`select count(*) from pg_stat_activity where ${durmiendo}`))
      .toBe("1");
    await tocar();
    await expect
      .poll(() => matar(`wait_event_type = 'Lock' and query like '%${funcion}%'`), {
        timeout: 20_000,
      })
      .toBe("1");
  } finally {
    matar("application_name = 'corta-la-base'");
    otra.kill();
  }
}

test("«Deshacer» se corta entre el servidor y la base: el aviso se queda, sin texto técnico, y «Reintentar» lo termina", async ({
  browser,
}) => {
  const s = await sembrar("F-9", ["torax"]);
  const id = s.ids.torax;
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  await circulo(page, id).click();
  await guardarSuFoto(page, "torax");
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto · 1");
  await cortarLaBase(s.e, "fn_deshacer_", () => deshacer(page).click());
  await expect(noSabemos(page)).toContainText("No sabemos si se guardó");
  await page.waitForTimeout(5_000);
  await expect(noSabemos(page)).toBeVisible();
  await expect(page.getByText(/TypeError|fetch failed|terminating|PGRST/)).toHaveCount(0);
  expect(quedo(id, s.e)).toBe("resuelto · 1");
  await noSabemos(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(aviso(page, "Se deshizo")).toBeVisible();
  await expect(noSabemos(page)).toHaveCount(0);
  expect(quedo(id, s.e)).toBe("resuelto,abierto · 0");
  await page.context().close();
});

test("la foto se subió mucho antes que el cierre: «Deshacer» de la lista también la quita", async ({
  browser,
}) => {
  const s = await sembrar("F-10", ["torax"]);
  const id = s.ids.torax;
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  await circulo(page, id).click();
  await guardarSuFoto(page, "torax");
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto · 1");
  // El cierre se reintentó a los cuatro minutos.
  psql(`set session_replication_role = replica;
        update public.archivos set subido_en = subido_en - interval '4 minutes'
         where id = (select archivo_id from public.adjuntos where pendiente_id = '${id}')`);
  await deshacerDeLaLista(page);
  await expect(aviso(page, "Se deshizo")).toBeVisible();
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto,abierto · 0");
  await page.context().close();
});

test("«Deshacer» de la lista no quita la foto que ya tenía, tampoco al reintentar", async ({
  browser,
}) => {
  const s = await sembrar("F-11", ["torax", "control"]);
  // Guardadas hace menos de dos minutos, por la misma persona.
  const antes = {
    torax: await yaConFoto(s, s.ids.torax),
    control: await yaConFoto(s, s.ids.control, "ap"),
  };
  const page = await entrar(browser, s.j, "pc");
  for (const c of ["control", "torax"] as const) {
    await aPendientes(page);
    await circulo(page, s.ids[c]).click();
    const h = hoja(page, c);
    await expect(h.getByText("Ya tiene 1 foto guardada")).toBeVisible();
    await guardarSuFoto(page, c);
    await expect.poll(() => cadena(s.ids[c])).toBe("resuelto");
    await expect(deshacer(page).first()).toBeVisible();
    const suya = psql(`select archivo_id from public.adjuntos
      where pendiente_id = '${s.ids[c]}' and archivo_id <> '${antes[c]}'`);
    await page.reload();
    await perderLaSiguienteRespuesta(page, s.ids[c]);
    const plegados = page.locator("[data-plegados]:visible").first();
    await esperarHidratacion(plegados);
    await plegados.click();
    await page.locator("[data-deshacer-hecho]:visible").first().click();
    await noSabemos(page).getByRole("button", { name: "Reintentar" }).click();
    await expect(noSabemos(page)).toHaveCount(0);
    expect(cadena(s.ids[c])).toBe("resuelto,abierto");
    expect(viva(suya), `${c}: la de ese toque`).toBe(false);
    expect(viva(antes[c]), `${c}: la de antes`).toBe(true);
    // Fuera de la lista para la vuelta que sigue.
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
           where anterior_id = '${s.ids[c]}' and estado = 'abierto'`);
  }
  await page.context().close();
});

test("cerrado antes de que la base anotara su foto: se reabre y dice «La foto se queda»", async ({
  browser,
}) => {
  const s = await sembrar("F-12", ["torax"]);
  const id = s.ids.torax;
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  await circulo(page, id).click();
  await guardarSuFoto(page, "torax");
  await expect.poll(() => quedo(id, s.e)).toBe("resuelto · 1");
  psql(`update public.pendientes set datos = datos - 'fotos_del_cierre' where id = '${id}'`);
  await deshacerDeLaLista(page);
  await expect(aviso(page, "Se deshizo")).toContainText("La foto se queda");
  expect(quedo(id, s.e)).toBe("resuelto,abierto · 1");
  await page.context().close();
});

test("ya tiene foto: la hoja lo dice, se cierra con ella y no ofrece «sin foto»", async ({
  browser,
}) => {
  const s = await sembrar("F-13", ["torax", "tac"]);
  await yaConFoto(s, s.ids.torax);
  await yaConFoto(s, s.ids.tac, "corte");
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  for (const c of ["torax", "tac"] as const) {
    await circulo(page, s.ids[c]).click();
    const h = hoja(page, c);
    await expect(h.getByText("Ya tiene 1 foto guardada")).toBeVisible();
    await expect(h.getByRole("button", { name: "Ya está, sin foto" })).toHaveCount(0);
    await captura(page, `ya-tiene-foto-${c}`);
    await h.getByRole("button", { name: "Ya está, con su foto" }).click();
    await expect(aviso(page, "Hecho con foto")).toContainText(ESPERADA[c]);
    await expect.poll(() => cadena(s.ids[c])).toBe("resuelto");
  }
  expect(fotosVivas(s.e)).toBe(2);
  await page.context().close();
});

test("un TAC abre en «TAC»; lo demás, en «Radiografía»", async ({ browser }) => {
  const s = await sembrar("F-14", ["tac", "control"]);
  const page = await entrar(browser, s.j, "tel");
  await aPendientes(page);
  for (const [c, tipo] of [
    ["tac", "TAC"],
    ["control", "Radiografía"],
  ] as const) {
    await circulo(page, s.ids[c]).click();
    await expect(hoja(page, c).getByRole("radio", { name: tipo })).toBeChecked();
    await captura(page, `abre-en-${c}`);
    await page.keyboard.press("Escape");
    await expect(hoja(page, c)).toBeHidden();
  }
  await page.context().close();
});

test("médico de base: en la ficha, «Completarlo yo» lleva a la misma hoja", async ({ browser }) => {
  const s = await sembrar("F-8", ["tac"]);
  const page = await entrar(browser, s.j, "pc", s.j.medicos[0]);
  await page.goto(`/censo?paciente=${s.e}`);
  const f = page.getByRole("dialog", { name: s.nombre, exact: true });
  const asignar = f.locator(`[data-asignar-pendiente="${s.ids.tac}"]`);
  await esperarHidratacion(asignar);
  await asignar.click();
  await page.locator("[data-completar-yo]").click();
  await esSuHoja(page, "tac");
  await page.context().close();
});

// Capturas para Ángel: CAPTURAS_FOTO=<carpeta>.
for (const t of ["tel", "pc"] as Tam[])
  test(`capturas ${t}`, async ({ browser }) => {
    test.skip(!CAPTURAS, "Solo con CAPTURAS_FOTO");
    const ancho = TAM[t].width;
    const s = await sembrar(t === "tel" ? "304" : "305", ["control", "ecg", "torax"]);
    const page = await entrar(browser, s.j, t);
    await aPendientes(page);
    // El renglón completo a la vista: la tarjeta se desplaza por dentro.
    const alCentro = () =>
      enLista(page, s.ids.control).evaluate((e) => e.scrollIntoView({ block: "center" }));
    await alCentro();
    await captura(page, `1-pendientes-control-de-la-cirugia-${ancho}`);
    await circulo(page, s.ids.control).click();
    const h = hoja(page, "control");
    await captura(page, `2-hoja-al-tocar-el-circulo-${ancho}`);
    await elegir(page, h, true, "camara");
    await expect(h.locator("[data-guardar-estudio]")).toBeEnabled({ timeout: 25_000 });
    await captura(page, `3-foto-elegida-antes-de-guardar-${ancho}`);
    await h.locator("[data-guardar-estudio]").click();
    await expect(deshacer(page)).toBeVisible();
    await alCentro();
    await captura(page, `4-hecho-con-deshacer-${ancho}`);
    await page.waitForTimeout(2500);
    for (const [c, n] of [
      ["ecg", "6-electrocardiograma"],
      ["torax", "7-tele-de-torax"],
    ] as const) {
      await circulo(page, s.ids[c]).click();
      await captura(page, `${n}-hoja-${ancho}`);
      await guardarSuFoto(page, c, "galeria");
      await expect(aviso(page, ESPERADA[c])).toBeVisible();
      await captura(page, `${n}-hecho-${ancho}`);
      await page.waitForTimeout(2500);
    }
    await page.goto(`/censo?paciente=${s.e}`);
    const f = page.getByRole("dialog", { name: s.nombre, exact: true });
    const ver = f.getByRole("button", { name: "Ver foto: Control, después" });
    await expect(ver).toBeVisible();
    await captura(page, `5-la-foto-en-la-ficha-${ancho}`);
    await page.context().close();
  });

/**
 * La lista se queda como está hasta soltarla: cada acción contesta lo suyo sin la pantalla releída que viene con ella
 * (`t`), y nada llega en vivo. Así pasa un momento con la red lenta. `sinId`: la base no dijo cuál quedó abierto.
 */
async function conLaListaDeAntes(page: Page, sinId = false) {
  let soltar = () => {};
  const suelta = new Promise<void>((ok) => (soltar = ok));
  let detenida = true;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (!detenida) return ruta.fallback();
    if (r.method() === "GET" && r.headers()["rsc"]) {
      await suelta;
      return ruta.fallback();
    }
    if (!esAccion(r)) return ruta.fallback();
    const respuesta = await ruta.fetch().catch(() => null);
    if (!respuesta) return ruta.abort().catch(() => {});
    const headers = respuesta.headers();
    delete headers["x-action-revalidated"];
    // Lo que contesta cuando la prueba ya cerró su página no se lee.
    const texto = await respuesta.text().catch(() => null);
    if (texto === null) return ruta.abort().catch(() => {});
    const body = texto.replace(/^0:(\{.*\})$/m, (_, fila: string) => {
      return `0:${JSON.stringify({ ...JSON.parse(fila), t: undefined })}`;
    });
    return ruta.fulfill({
      status: respuesta.status(),
      headers,
      body: sinId ? body.replace(/"pendienteId":"[^"]+"/g, '"pendienteId":null') : body,
    });
  });
  return () => {
    detenida = false;
    soltar();
  };
}
const sinEnVivo = (page: Page) => page.context().routeWebSocket(/\/realtime\//, () => undefined);
async function sinFoto(page: Page, boton: Locator, cual: Cual) {
  await boton.click();
  await hoja(page, cual).getByRole("button", { name: "Ya está, sin foto" }).click();
}
const deshacerEn = (page: Page) =>
  aviso(page, "Hecho").getByRole("button", { name: "Deshacer", exact: true });
const elNuevo = (id: string) =>
  psql(`select id from public.pendientes where anterior_id = '${id}'`);

for (const seCae of [false, true])
  test(`recién deshecho, con la lista de antes: «Foto» se guarda una vez y lo deja hecho${seCae ? ", también si se reintenta el cierre" : ""}`, async ({
    browser,
  }) => {
    const s = await sembrar(seCae ? "F-25" : "F-20", ["torax"]);
    const id = s.ids.torax;
    const page = await entrar(browser, s.j, "tel");
    await sinEnVivo(page);
    await aPendientes(page);
    await conLaListaDeAntes(page);
    await sinFoto(page, circulo(page, id), "torax");
    await deshacerEn(page).click();
    await expect(aviso(page, "Se deshizo")).toBeVisible();
    // El renglón vuelve en el acto, todavía con el id de antes.
    await enLista(page, id).locator("[data-abrir-pendiente]").first().click();
    const espera = page.waitForEvent("filechooser");
    await page.locator("[data-panel-pendiente] [data-foto]:visible").click();
    await (await espera).setFiles(await archivo(page));
    if (seCae) {
      // El cierre lleva el pendiente, su foto y su clave: se guarda y su respuesta se pierde.
      const cierre = new RegExp(`^\\["${elNuevo(id)}","[0-9a-f-]{36}","[0-9a-f-]{36}"\\]$`);
      let perdida = false;
      await page.route("**/*", async (ruta) => {
        const r = ruta.request();
        if (perdida || !esAccion(r) || !cierre.test(r.postData() ?? "")) return ruta.fallback();
        perdida = true;
        await ruta.fetch().catch(() => null);
        await ruta.abort().catch(() => {});
      });
    }
    await guardarLaElegida(page, "torax");
    if (seCae) {
      await expect(noSabemos(page)).toBeVisible({ timeout: 25_000 });
      await noSabemos(page).getByRole("button", { name: "Reintentar" }).click();
    }
    await expect(aviso(page, "Hecho con foto")).toBeVisible({ timeout: 25_000 });
    expect(quedo(id, s.e)).toBe("resuelto,resuelto · 1");
    expect(psql(`select pendiente_id from public.adjuntos where estancia_id = '${s.e}'`)).toBe(
      elNuevo(id),
    );
    await page.context().close();
  });

test("recién deshecho, con su tarjeta abierta: llega la lectura y sigue abierta", async ({
  browser,
}) => {
  const s = await sembrar("F-21", ["torax"]);
  const id = s.ids.torax;
  const page = await entrar(browser, s.j, "tel");
  await sinEnVivo(page);
  await aPendientes(page);
  const soltar = await conLaListaDeAntes(page);
  await sinFoto(page, circulo(page, id), "torax");
  await deshacerEn(page).click();
  await expect(aviso(page, "Se deshizo")).toBeVisible();
  await enLista(page, id).locator("[data-abrir-pendiente]").first().click();
  await expect(page.locator("[data-panel-pendiente]:visible")).toHaveCount(1);
  soltar();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator(`[data-vigente="${elNuevo(id)}"]`)).toHaveCount(1, { timeout: 60_000 });
  await expect(page.locator("[data-panel-pendiente]:visible")).toHaveCount(1);
  await page.context().close();
});

for (const donde of ["Pendientes", "el pase"] as const)
  test(`recién deshecho, con la lista de antes, en ${donde}: el círculo lo completa otra vez`, async ({
    browser,
  }) => {
    const s = await sembrar(donde === "el pase" ? "F-22" : "F-23", ["torax"]);
    const id = s.ids.torax;
    const page = await entrar(browser, s.j, "pc");
    await sinEnVivo(page);
    let boton = circulo(page, id);
    if (donde === "el pase") {
      await page.goto(`/hoy/pase?paciente=${s.e}&filtro=todos`);
      boton = page.locator(
        `[data-tarjeta-pase][data-actual]:visible [data-renglon-pase="${id}"] [data-renglon-accion]`,
      );
      await esperarHidratacion(boton);
    } else await aPendientes(page);
    await conLaListaDeAntes(page);
    await sinFoto(page, boton, "torax");
    await deshacerEn(page).click();
    await expect(aviso(page, "Se deshizo")).toBeVisible();
    await sinFoto(page, boton, "torax");
    await expect(deshacerEn(page)).toBeVisible();
    expect(cadena(id)).toBe("resuelto,resuelto");
    await page.context().close();
  });

test("recién deshecho y sin saber cuál quedó abierto: no actúa con el de antes, y con la lectura sí", async ({
  browser,
}) => {
  const s = await sembrar("F-24", ["torax"]);
  const id = s.ids.torax;
  const page = await entrar(browser, s.j, "tel");
  await sinEnVivo(page);
  await aPendientes(page);
  const soltar = await conLaListaDeAntes(page, true);
  await sinFoto(page, circulo(page, id), "torax");
  await deshacerEn(page).click();
  await expect(aviso(page, "Se deshizo")).toBeVisible();
  await circulo(page, id).click();
  await expect(aviso(page, "Se está poniendo al día")).toBeVisible();
  await expect(hoja(page, "torax")).toHaveCount(0);
  expect(cadena(id)).toBe("resuelto,abierto");
  // Ese toque pidió la lectura: al llegar, ya se puede completar.
  soltar();
  await expect(enLista(page, elNuevo(id))).toBeVisible();
  await sinFoto(page, circulo(page, elNuevo(id)), "torax");
  await expect.poll(() => cadena(id)).toBe("resuelto,resuelto");
  await page.context().close();
});

/**
 * Toca el círculo a los 0.12 s de que aparece el renglón: por reloj de la página, que el de la prueba llega tarde.
 * `id`: el que regresa; null, uno que no estaba en `habia`. Contesta si el toque contó.
 */
const tocarAlAparecer = (page: Page, id: string | null, habia: string[]) =>
  page.evaluate(
    ([id, habia]) => {
      const ventana = window as unknown as { conto?: Promise<boolean | null> };
      ventana.conto = new Promise((listo) => {
        const limite = performance.now() + 20_000;
        let faltaba = false;
        const mirar = () => {
          const renglon = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].find(
            (r) =>
              r.offsetHeight &&
              !r.closest("[data-cerrados]") &&
              (id ? r.dataset.vigente === id : !habia.includes(r.dataset.vigente!)),
          );
          faltaba ||= !renglon;
          if (performance.now() > limite) return listo(null);
          if (!renglon || !faltaba) return void requestAnimationFrame(mirar);
          setTimeout(() => {
            const circulo = renglon.querySelector<HTMLElement>("[data-circulo]")!;
            const c = circulo.getBoundingClientRect();
            const toque = {
              clientX: c.left + c.width / 2,
              clientY: c.top + c.height / 2,
              detail: 1,
            };
            listo(
              circulo.dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true, ...toque }),
              ),
            );
          }, 120);
        };
        mirar();
      });
    },
    [id, habia] as const,
  );
const conto = (page: Page) =>
  page.evaluate(() => (window as unknown as { conto: Promise<boolean | null> }).conto);

// El que regresa con su «Deshacer» recibe el toque en el acto, también la segunda vez: en la pantalla sigue el
// renglón con el id de antes.
for (const t of ["tel", "pc"] as Tam[])
  for (const cuando of ["al volver", "al llegar la lectura"] as const)
    test(`${t}: segundo «Deshacer» con la lista de antes; ${cuando}, el toque cuenta`, async ({
      browser,
    }) => {
      const s = await sembrar(t === "tel" ? "F-26" : "F-27", ["torax", "ecg"]);
      const page = await entrar(browser, s.j, t);
      await sinEnVivo(page);
      await aPendientes(page);
      const soltar = await conLaListaDeAntes(page);
      // El de arriba: al irse, el otro ocupa su lugar.
      const habia = await page
        .locator("[data-vigente]:visible")
        .evaluateAll((r) => r.map((x) => (x as HTMLElement).dataset.vigente!));
      const id = habia[0];
      const cual = id === s.ids.torax ? "torax" : "ecg";
      const completar = async () => {
        await sinFoto(page, circulo(page, id), cual);
        await expect(deshacerEn(page)).toBeVisible();
        await expect(enLista(page, id)).toHaveCount(0);
        await page.waitForTimeout(800); // lo que se recorrió al irse ya no detiene ningún toque
      };
      await completar();
      await deshacerEn(page).click();
      await expect(enLista(page, id)).toBeVisible();
      // Lo de la primera vez deja de contar a los 10 s: que valga por la segunda.
      await page.waitForTimeout(cuando === "al volver" ? 1_200 : 10_500);
      await completar();
      if (cuando === "al volver") await tocarAlAparecer(page, id, habia);
      await deshacerEn(page).click();
      if (cuando !== "al volver") {
        await expect(enLista(page, id)).toBeVisible();
        await page.waitForTimeout(1_200);
        await tocarAlAparecer(page, null, habia);
        soltar();
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
      }
      expect(await conto(page)).toBe(true);
      await expect(hoja(page, cual)).toBeVisible();
      expect(cadena(id)).toBe("resuelto,resuelto,abierto");
      await page.context().close();
    });
