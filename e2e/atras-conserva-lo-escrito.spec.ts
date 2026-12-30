import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { avisoVisto } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { destapado } from "./apoyo/destapado";
import { cierreAbiertoEnBD, enLaEntrega, relojEnVentanaEntrega } from "./apoyo/entrega";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sesionesDe,
} from "./apoyo/supabase";

/**
 * Lo escrito a medias en un embudo del piso sigue ahí con «atrás» y al abrirlo de nuevo (30 minutos); lo que se guardó o se cerró
 * no vuelve; es de ese paciente y de esa persona; y si mientras tanto alguien cambió algo, se avisa antes de guardar.
 * Contra el Supabase local y con datos ficticios.
 *
 * Capturas para Ángel: CAPTURAS_ATRAS=<carpeta> deja, a 390 y a 1280 px, `grave-de-vuelta`, `grave-cambio` y
 * `resumen-a-medias`.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 20_000 };

const paso = (page: Page) =>
  page.locator("[data-paso]:not([data-saliente])").locator("visible=true").first();
const pregunta = (page: Page) => paso(page).locator("[data-pregunta]");
const toca = (page: Page, n: string | RegExp) =>
  paso(page).getByRole("button", { name: n }).first().click();
const guardar = (page: Page) =>
  page
    .getByRole("button", { name: /^Guardar/ })
    .locator("visible=true")
    .last()
    .click();
const campo = (page: Page, etiqueta: string) =>
  page.getByLabel(etiqueta, { exact: true }).locator("visible=true").first();
const motivo = (page: Page) => campo(page, "Motivo");
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
};
const graveDe = (id: string) =>
  psql(`select coalesce(grave_motivo, '') from public.estancias where id = '${uuid(id)}'`);

const ESCRITO = "Motivo de la primera";
const OTRA_PANTALLA = "/mas";

/** Dentro de la app, sin volver a cargarla: como un enlace. */
async function ir(page: Page, ruta: string) {
  await page.waitForFunction(() => "next" in window);
  await page.evaluate(
    (r) =>
      (window as unknown as { next: { router: { push(x: string): void } } }).next.router.push(r),
    ruta,
  );
  await page.waitForURL((u) => u.pathname + u.search === ruta);
}
async function atras(page: Page, ruta: string) {
  await page.goBack();
  await expect(page).toHaveURL((u) => u.pathname === ruta, T);
}
/** Lista para tocar: el embudo ya abrió en la pregunta que toca. */
async function abierto(page: Page) {
  await expect(pregunta(page)).toBeVisible(T);
  await esperarHidratacion(paso(page).getByRole("button").first());
}

/** Lo dejado a medias, como si hubiera pasado ese rato. */
async function envejecer(page: Page, minutos: number) {
  const viejos = await page.evaluate((min) => {
    let n = 0;
    for (const k of Object.keys(sessionStorage)) {
      if (!k.includes("borradores:salidas")) continue;
      const lista = JSON.parse(sessionStorage.getItem(k) ?? "[]");
      for (const b of lista) {
        b.actualizado -= min * 60_000;
        n++;
      }
      sessionStorage.setItem(k, JSON.stringify(lista));
    }
    return n;
  }, minutos);
  expect(viejos).toBe(1);
}

async function dosPacientes() {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301", "302"]);
  const uno = await pacienteEn(s, {
    nombre: `Paciente Prueba Atras Uno ${s.sufijo}`,
    cama: "301",
    ingresoHaceHoras: 72,
  });
  const dos = await pacienteEn(s, {
    nombre: `Paciente Prueba Atras Dos ${s.sufijo}`,
    cama: "302",
    ingresoHaceHoras: 72,
  });
  return { s, id: uno.estanciaId, otro: dos.estanciaId };
}

/** Desde otro equipo, otra persona. */
async function otraPersona(s: ServicioCenso, fn: string, datos: object) {
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  const { error } = await c.schema("app").rpc(fn as never, datos as never);
  expect(error, fn).toBeNull();
}

async function escribirGrave(page: Page) {
  await abierto(page);
  await toca(page, "Otro motivo");
  await motivo(page).fill(ESCRITO);
}
/** «Marcar grave» de cero: la primera pregunta, sin nada escrito. */
async function graveDeCero(page: Page) {
  await abierto(page);
  await expect(paso(page).getByRole("button", { name: "Otro motivo" }).first()).toBeVisible(T);
  // Lo que se retoma llega enseguida; se da tiempo a que no llegue.
  await page.waitForTimeout(1_000);
  await expect(page.getByLabel("Motivo", { exact: true }).locator("visible=true")).toHaveCount(0);
}

for (const ancho of [390, 1280]) {
  const foto = async (page: Page, nombre: string, queVe: Locator) => {
    const carpeta = process.env.CAPTURAS_ATRAS;
    if (!carpeta) return;
    mkdirSync(carpeta, { recursive: true });
    await page.waitForTimeout(900);
    await destapado(queVe);
    await page.screenshot({ path: `${carpeta}/${nombre}-${ancho}.png` });
  };

  test.describe(`${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: ancho < 1024 ? 844 : 900 } });

    test("mismo paciente: con «atrás» y al abrirlo de nuevo sigue lo escrito, y guardado ya no vuelve", async ({
      page,
    }) => {
      const { s, id, otro } = await dosPacientes();
      const ruta = `/censo/${id}/grave`;
      await entrarComoResidente(page, s);
      await page.goto(ruta);
      await escribirGrave(page);

      await ir(page, OTRA_PANTALLA);
      await atras(page, ruta);
      await expect(motivo(page)).toHaveValue(ESCRITO, T);
      await foto(page, "grave-de-vuelta", motivo(page));

      // Otro paciente: nada de lo del primero.
      await ir(page, `/censo/${otro}/grave`);
      await graveDeCero(page);

      // Desde la ficha del primero, abrirlo de nuevo.
      await ir(page, `/censo?paciente=${id}`);
      await ir(page, ruta);
      await expect(motivo(page)).toHaveValue(ESCRITO, T);

      // Nadie cambió nada: guarda a la primera.
      await guardar(page);
      await expect.poll(() => graveDe(id), T).toBe(ESCRITO);
      expect(graveDe(otro)).toBe("");
      const quedan = () =>
        page.evaluate(() =>
          Object.keys(sessionStorage)
            .filter((k) => k.includes("borradores:salidas"))
            .map((k) => sessionStorage.getItem(k))
            .join(),
        );
      await expect.poll(quedan, T).not.toContain(ESCRITO);
    });

    test("otra persona lo marcó mientras tanto: se dice, no se guarda a la primera y con otro toque sí", async ({
      page,
    }) => {
      const { s, id } = await dosPacientes();
      const ruta = `/censo/${id}/grave`;
      await entrarComoResidente(page, s);
      await page.goto(ruta);
      await escribirGrave(page);
      await ir(page, OTRA_PANTALLA);
      await otraPersona(s, "fn_marcar_grave", {
        p_estancia: id,
        p_grave: true,
        p_motivo: "Motivo de la segunda",
      });
      await atras(page, ruta);
      await expect(motivo(page)).toHaveValue(ESCRITO, T);
      await guardar(page);
      await expect(paso(page).locator('[data-cambio="grave"]')).toContainText(
        "Ahora: Grave: Motivo de la segunda",
        T,
      );
      // Lo que cambió puede verse antes de que termine el primer guardado, y un toque de mientras no cuenta.
      await expect(paso(page).getByText("No se guardó", { exact: true })).toBeVisible(T);
      expect(graveDe(id)).toBe("Motivo de la segunda");
      await foto(page, "grave-cambio", paso(page).locator('[data-cambio="grave"]'));
      await avisoVisto(page);
      await guardar(page);
      await expect.poll(() => graveDe(id), T).toBe(ESCRITO);
    });

    test("Resumen de piso enseña lo que quedó a medias y «Continuar» lo abre", async ({ page }) => {
      const { s, id } = await dosPacientes();
      await entrarComoResidente(page, s);
      await page.goto(`/censo/${id}/grave`);
      await escribirGrave(page);
      await ir(page, "/hoy");
      await expect(page.getByText("Lo dejaste a medias").locator("visible=true")).toBeVisible(T);
      await foto(page, "resumen-a-medias", page.getByText("Lo dejaste a medias"));
      await page
        .getByRole("link", { name: /Continuar/ })
        .or(page.getByRole("button", { name: /Continuar/ }))
        .locator("visible=true")
        .first()
        .click();
      await expect(page).toHaveURL((u) => u.pathname === `/censo/${id}/grave`, T);
      await expect(motivo(page)).toHaveValue(ESCRITO, T);
    });

    test("pasada media hora, «Continuar» lo abre con lo escrito aunque no se haya recargado", async ({
      page,
    }) => {
      const { s, id } = await dosPacientes();
      const ruta = `/censo/${id}/grave`;
      await entrarComoResidente(page, s);
      await page.goto(ruta);
      await escribirGrave(page);
      await ir(page, OTRA_PANTALLA);
      await expect
        .poll(() => page.evaluate(() => JSON.stringify({ ...sessionStorage })), T)
        .toContain(ESCRITO);
      await envejecer(page, 40);
      await ir(page, "/hoy");
      await page
        .getByRole("link", { name: /Continuar/ })
        .locator("visible=true")
        .first()
        .click(T);
      await expect(page).toHaveURL((u) => u.pathname === ruta, T);
      await expect(motivo(page)).toHaveValue(ESCRITO, T);
      // La pantalla de antes se asoma un instante con lo escrito: tiene que seguir ahí.
      await page.waitForTimeout(1_500);
      await expect(motivo(page)).toHaveValue(ESCRITO);
    });

    test("«Iniciar protocolo»: lo marcado sigue con «atrás» y se guarda", async ({ page }) => {
      const { s, id } = await dosPacientes();
      psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_nota = 'prueba'
             where estancia_id = '${uuid(id)}' and estado = 'abierto';
            update public.estancias set requiere_protocolo = false, requiere_material = null, estado = 'en_evolucion'
             where id = '${uuid(id)}'`);
      const ruta = `/censo/${id}/iniciar-protocolo`;
      const no = page.locator("#o-material-no").locator("visible=true");
      const iniciar = page.locator("#f-iniciar-protocolo").locator("visible=true");
      await entrarComoResidente(page, s);
      await page.goto(ruta);
      await expect(no).toBeVisible(T);
      await esperarHidratacion(no);
      await no.click();
      await expect(iniciar).toBeEnabled();
      await ir(page, OTRA_PANTALLA);
      await atras(page, ruta);
      // Sin tocar nada más ya se puede iniciar: «No requiere material» sigue contestado.
      await expect(iniciar).toBeEnabled(T);
      await iniciar.click();
      await expect
        .poll(
          () =>
            psql(`select concat_ws(' ', requiere_protocolo, coalesce(requiere_material::text, 'sin contestar'))
                    from public.estancias where id = '${uuid(id)}'`),
          T,
        )
        .toBe("t false");
    });

    test("«Actualizar hoy»: la nota sigue con «atrás»", async ({ page }) => {
      const { s, id } = await dosPacientes();
      const ruta = `/censo/${id}/actualizar`;
      await entrarComoResidente(page, s);
      await page.goto(ruta);
      await abierto(page);
      await campo(page, "Nota (opcional)").fill("Afebril, tolera la dieta");
      await ir(page, OTRA_PANTALLA);
      await atras(page, ruta);
      await expect(campo(page, "Nota (opcional)")).toHaveValue("Afebril, tolera la dieta", T);
    });

    test("«Completar ingreso»: las crónicas marcadas siguen con «atrás»", async ({ page }) => {
      const { s, id } = await porCompletar();
      const ruta = `/censo/${id}/completar`;
      const cual = (c: string) => page.locator(`[data-completar="${c}"]`).locator("visible=true");
      await entrarComoResidente(page, s);
      await page.goto(ruta);
      await expect(cual("lado")).toBeVisible(T);
      const derecho = page.locator("#o-lado-derecho").locator("visible=true");
      await esperarHidratacion(derecho);
      await derecho.click();
      await expect(cual("cronicas")).toBeVisible(T);
      const marcada = cual("cronicas").locator('[aria-pressed="true"], [aria-checked="true"]');
      await expect(marcada).toHaveCount(0);
      await cual("cronicas")
        .locator("button")
        .filter({ hasNotText: /ninguna|Continuar|Seguir después/i })
        .first()
        .click();
      await expect(marcada).toHaveCount(1);
      const nombre = await marcada.innerText();
      await ir(page, OTRA_PANTALLA);
      await atras(page, ruta);
      await expect(cual("cronicas")).toBeVisible(T);
      await expect(marcada).toHaveCount(1, T);
      expect(await marcada.innerText()).toBe(nombre);
    });

    test("entrega de guardia: «Qué vigilar» sigue al volver con «atrás»", async ({ page }) => {
      const s = await sembrarCensoIngreso();
      test.skip(!cierreAbiertoEnBD(s.servicioId), "La base está fuera del horario de la entrega");
      const { estanciaId } = await pacienteEn(s, {
        nombre: `Paciente Prueba Atras Entrega ${s.sufijo}`,
        cama: "301",
        ingresoEn: enLaEntrega(s.servicioId),
      });
      await relojEnVentanaEntrega(page, s.servicioId);
      await entrarComoResidente(page, s);
      await page.goto("/hoy/entrega");
      const tarjeta = paso(page).locator("[data-tarjeta-entrega]");
      const abrir = tarjeta.locator("[data-vigilar-abrir]");
      await esperarHidratacion(abrir);
      await abrir.click();
      await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 12");
      await ir(page, OTRA_PANTALLA);
      await expect
        .poll(
          () =>
            psql(
              `select texto from public.entrega_vigilar where estancia_id = '${uuid(estanciaId)}'`,
            ),
          T,
        )
        .toBe("Hb de control a las 12");
      await atras(page, "/hoy/entrega");
      await expect(tarjeta.locator("[data-vigilar-texto]")).toHaveValue(
        "Hb de control a las 12",
        T,
      );
    });
  });
}

/** Una externa «con ingreso» que el residente ya cerró: entra al censo con lo suyo por completar. */
async function porCompletar() {
  const s = await sembrarCensoIngreso();
  const [unidad, servicio, jefe] = [s.unidadId, s.servicioId, s.jefe.id].map(uuid);
  const nss = `90${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidad}', '${servicio}')
          on conflict do nothing;
        select app.quirofano_sembrar('${unidad}', '${servicio}');`);
  const cirugia = uuid(
    psql(`with pa as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
                      values ('${unidad}', '${servicio}', '${nss}', '1M1963OR',
                              'Paciente Prueba Atras Completar ${randomUUID().slice(0, 6)}', 'M') returning id)
          insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, modalidad, solicitante_id,
                                       cirujano_id, diagnostico_cie10, diagnostico_texto,
                                       procedimiento_planeado_cie9, procedimiento_planeado_texto)
          select '${unidad}', '${servicio}', pa.id, 'externa', 'programada', 'hospitalizacion',
                 '${jefe}', '${jefe}', 'M16.1', 'Coxartrosis primaria grado 4', '81.51',
                 'Artroplastia total de cadera no cementada' from pa
          returning id`),
  );
  const c = await dispositivoDe(s.servicioId, s.residente);
  const { error } = await c.schema("app").rpc("fn_cerrar_cirugia", {
    p_cirugia: cirugia,
    p_datos: {
      fue_la_planeada: true,
      complicaciones: false,
      sangrado_ml: 200,
      entrada: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      salida: new Date(Date.now() - 3_600_000).toISOString(),
      mayor: true,
      herida: "limpia",
      material: [],
      cirujano_id: jefe,
    },
  } as never);
  if (error) throw new Error(`cerrar la cirugía: ${error.message}`);
  return {
    s,
    id: uuid(psql(`select estancia_id from public.cirugias where id = '${cirugia}'`)),
  };
}

test.describe("lo que no vuelve, y el bloqueo", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("✕ lo borra", async ({ page }) => {
    const { s, id } = await dosPacientes();
    const ruta = `/censo/${id}/grave`;
    await entrarComoResidente(page, s);
    await page.goto(`/censo?paciente=${id}`);
    await ir(page, ruta);
    await escribirGrave(page);
    // Ya conservado: lo que se comprueba es que ✕ lo quita.
    await page.waitForTimeout(500);
    await page
      .getByRole("button", { name: "Cerrar y guardar borrador" })
      .locator("visible=true")
      .click();
    await expect(page).toHaveURL((u) => u.pathname === "/censo", T);
    await ir(page, ruta);
    await graveDeCero(page);
    expect(graveDe(id)).toBe("");
  });

  test("a los 30 minutos ya no se retoma solo", async ({ page }) => {
    const { s, id } = await dosPacientes();
    const ruta = `/censo/${id}/grave`;
    await entrarComoResidente(page, s);
    await page.goto(ruta);
    await escribirGrave(page);
    await ir(page, OTRA_PANTALLA);
    await expect
      .poll(() => page.evaluate(() => JSON.stringify({ ...sessionStorage })), T)
      .toContain(ESCRITO);
    await envejecer(page, 31);
    await atras(page, ruta);
    await graveDeCero(page);
  });

  test("tras el bloqueo y su PIN, sigue lo escrito; y después, también con «atrás»", async ({
    page,
  }) => {
    const { s, id } = await dosPacientes();
    const ruta = `/censo/${id}/grave`;
    await entrarComoResidente(page, s);
    await page.goto(ruta);
    await escribirGrave(page);
    const sesiones = await sesionesDe(s.servicioId);
    envejecerSesion(sesiones[sesiones.length - 1].id, 16);
    await page.evaluate(
      (r) => window.location.replace(`/desbloquear?siguiente=${encodeURIComponent(r)}`),
      ruta,
    );
    await expect(page).toHaveURL(/\/desbloquear/);
    await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
    await expect(page).toHaveURL((u) => u.pathname === ruta, T);
    await expect(motivo(page)).toHaveValue(ESCRITO, T);
    await ir(page, OTRA_PANTALLA);
    await atras(page, ruta);
    await expect(motivo(page)).toHaveValue(ESCRITO, T);
  });
});

test.describe("computadora del piso", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("otra persona abre el mismo embudo: no ve lo de la primera", async ({ page }) => {
    const { s, id } = await dosPacientes();
    const ruta = `/censo/${id}/grave`;
    const [uno, dos] = [s.residente, s.medicos[0].nombre];
    for (const n of [uno, dos]) darPin(await idDe(s.servicioId, n), PIN_DE_PRUEBA);
    const entra = async (nombre: string) => {
      const quien = page.getByLabel("Escribe tu nombre");
      await expect(quien).toBeVisible(T);
      await esperarHidratacion(quien);
      await quien.fill(nombre);
      await page.getByRole("button", { name: new RegExp(nombre) }).click();
      await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
      await expect(page).not.toHaveURL(/\/desbloquear/, T);
    };
    await page.goto(`/e/${await crearEnlacePiso(s.servicioId)}`);
    await entra(uno);
    await ir(page, ruta);
    await escribirGrave(page);
    await page.waitForTimeout(500);
    for (const x of await sesionesDe(s.servicioId)) if (!x.revocada_en) envejecerSesion(x.id, 16);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page).toHaveURL(/\/desbloquear/, T);
    await expect(page.locator("body")).not.toContainText(ESCRITO);
    await entra(dos);
    await ir(page, OTRA_PANTALLA);
    await ir(page, ruta);
    await graveDeCero(page);
    expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain(ESCRITO);
  });
});
