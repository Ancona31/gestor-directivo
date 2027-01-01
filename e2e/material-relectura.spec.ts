import { expect, test, type Browser, type Page } from "@playwright/test";
import { clienteJefe } from "./apoyo/mi-servicio-bloques";
import { esAccion, seguirPeticiones } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

// Configuración › Material cuando otra persona cambió lo mismo y la app vuelve a leer, contra el Supabase local y con datos
// ficticios. Ana usa la pantalla; Beto cambia por las mismas funciones de la base.
//  · Lo que Ana escribe mientras llega la relectura se queda, y al guardarlo no pisa lo de Beto en silencio.
//  · Con la protección apagada, el rechazo enseña lo que hay ahora; guardar otra vez no quita lo que agregó Beto.
// Cada prueba tiene su propio hospital.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

const CLAVE = "060.725.1642";
const RECHAZO = /^Alguien cambió .* al mismo tiempo/;

let alTerminar: (() => unknown)[] = [];
test.afterEach(async () => {
  for (const f of alTerminar) await f();
  alTerminar = [];
});

async function sembrar(encendida: boolean) {
  const j = await sembrarJefatura();
  psql(`select app.proteger_guardados('${j.servicioId}', 'material', ${encendida})`);
  const beto = (await clienteJefe(j)).schema("app");
  return {
    j,
    /** Un cambio de Beto; tiene que entrar. */
    beto: async (funcion: string, args: object) => {
      const r = await beto.rpc(funcion as never, args as never);
      expect(r.error).toBeNull();
      return r.data as unknown;
    },
  };
}

async function entrar(browser: Browser, j: { correo: string; contrasena: string }, ancho: number) {
  const contexto = await browser.newContext({
    viewport: { width: ancho, height: ancho < 700 ? 844 : 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  alTerminar.push(() => contexto.close());
  const page = await contexto.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  return page;
}

/** Detiene la acción que sigue después de dejar pasar `antes`, hasta que se suelte. */
async function detener(page: Page, antes = 0) {
  let soltar = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  let llego = () => {};
  const entregada = new Promise<void>((r) => (llego = r));
  const estado = { vistas: 0, detenida: false };
  await page.route("**/configuracion/material/**", async (ruta) => {
    const p = ruta.request();
    if (p.method() === "POST" && p.headers()["next-action"] && estado.vistas++ === antes) {
      estado.detenida = true;
      await espera;
      // La trae completa la prueba y se la entrega a la página. No se espera con `response().finished()`: en GitHub no
      // terminaba nunca, aunque la respuesta ya se había pintado.
      const respuesta = await ruta.fetch();
      expect(respuesta.ok()).toBe(true);
      await ruta.fulfill({ response: respuesta });
      return llego();
    }
    await ruta.fallback();
  });
  return {
    detenida: () => expect.poll(() => estado.detenida).toBe(true),
    /** La suelta y espera a que llegue y se pinte. */
    soltar: async () => {
      soltar();
      await entregada;
      await page.waitForTimeout(500);
    },
  };
}

const guardar = (page: Page) => page.getByRole("button", { name: "Guardar", exact: true });
const tarjeta = (page: Page) => page.locator("dialog[open]:has([data-prueba=choque-de-guardado])");

for (const ancho of [390, 1280]) {
  test.describe(`a ${ancho}`, () => {
    const nombreEnBase = (servicio: string) =>
      psql(
        `select nombre_corto from public.claves_material where servicio_id = '${servicio}' and clave = '${CLAVE}'`,
      );
    /** La ficha de una clave abierta en la pantalla de Ana, y Beto que ya le cambió el nombre. */
    async function claveCambiada(browser: Browser, encendida: boolean) {
      const { j, beto } = await sembrar(encendida);
      const ana = await entrar(browser, j, ancho);
      await ana.goto(`/configuracion/material/claves?clave=${CLAVE}`);
      const nombre = ana.getByRole("textbox", { name: "Nombre corto", exact: true });
      await esperarHidratacion(nombre);
      const renombrar = async (n: string) => {
        const version = psql(
          `select coalesce((select version from public.claves_material where servicio_id = '${j.servicioId}' and clave = '${CLAVE}'), 0)`,
        );
        await beto("fn_editar_clave_material", {
          p_clave: CLAVE,
          p_nombre_corto: n,
          p_otros_nombres: [],
          p_oculta: false,
          p_version: Number(version),
        });
      };
      await renombrar("Nombre de Beto");
      return { ana, nombre, renombrar, enBase: () => nombreEnBase(j.servicioId) };
    }

    test("clave, encendida: lo escrito después de «Dejar» se queda aunque la relectura tarde", async ({
      browser,
    }) => {
      const { ana, nombre, enBase } = await claveCambiada(browser, true);
      await nombre.fill("Nombre de Ana");
      await nombre.press("Enter");
      await expect(tarjeta(ana)).toBeVisible();
      const relectura = await detener(ana);
      await tarjeta(ana)
        .getByRole("button", { name: /^Dejar/ })
        .click();
      await expect(tarjeta(ana)).toHaveCount(0);
      await expect(nombre).toHaveValue("Nombre de Beto");
      await relectura.detenida();
      await nombre.fill("Otro nombre de Ana");
      await relectura.soltar();
      await expect(nombre).toHaveValue("Otro nombre de Ana");
      // Ya vio el de Beto: el suyo es un cambio nuevo y se guarda.
      await nombre.press("Enter");
      await expect.poll(enBase).toBe("Otro nombre de Ana");
      await expect(nombre).toHaveValue("Otro nombre de Ana");
    });

    test("clave, encendida: si al salir de la pantalla chocó, lo escrito sigue al volver con «atrás»", async ({
      browser,
    }) => {
      const { ana, nombre, enBase } = await claveCambiada(browser, true);
      await nombre.fill("Nombre de Ana");
      // Salir guarda solo, y choca con lo de Beto.
      await ana.evaluate(() => {
        const w = window as unknown as { next: { router: { push: (h: string) => void } } };
        w.next.router.push("/mas");
      });
      await expect(ana).toHaveURL(/\/mas$/);
      await ana.waitForTimeout(1_000);
      const releida = seguirPeticiones(ana, esAccion);
      await ana.goBack();
      await releida();
      await expect(tarjeta(ana)).toContainText("Nombre de Beto");
      await expect(nombre).toHaveValue("Nombre de Ana");
      // Cerrar el aviso no lo pierde, y guardarlo vuelve a avisar.
      await tarjeta(ana).getByRole("button", { name: "Cerrar", exact: true }).click();
      await expect(tarjeta(ana)).toHaveCount(0);
      await expect(nombre).toHaveValue("Nombre de Ana");
      await nombre.press("Enter");
      await expect(tarjeta(ana)).toContainText("Nombre de Beto");
      expect(enBase()).toBe("Nombre de Beto");
    });

    test("clave, apagada: lo escrito mientras se relee se queda y no pisa lo de la otra persona", async ({
      browser,
    }) => {
      const { ana, nombre, enBase } = await claveCambiada(browser, false);
      const relectura = await detener(ana, 1);
      await nombre.fill("Nombre de Ana");
      await nombre.press("Enter");
      await relectura.detenida();
      await expect(ana.getByText(RECHAZO)).toBeVisible();
      await nombre.fill("Otro nombre de Ana");
      await relectura.soltar();
      await expect(nombre).toHaveValue("Otro nombre de Ana");
      await expect(ana.getByText("Nombre sin guardar")).toBeVisible();
      // No llegó a ver el de Beto: guardar no lo pisa, se lo enseña.
      await nombre.press("Enter");
      await expect(nombre).toHaveValue("Nombre de Beto");
      await expect(ana.getByText(RECHAZO)).toBeVisible();
      expect(enBase()).toBe("Nombre de Beto");
      await nombre.fill("Otro nombre de Ana");
      await nombre.press("Enter");
      await expect.poll(enBase).toBe("Otro nombre de Ana");
    });

    /** Un proveedor con su contrato y una clave, protección apagada, y su ficha abierta en la pantalla de Ana. */
    async function conProveedor(browser: Browser) {
      const { j, beto } = await sembrar(false);
      const anio = new Date().getFullYear();
      const alta = (await beto("fn_agregar_contrato_material", {
        p_empresa: null,
        p_proveedor: { nombre: "Ortopédica Ficticia" },
        p_contrato: {
          numero: "LP-RELEE-1",
          anio,
          vigente_desde: `${anio - 1}-01-01`,
          vigente_hasta: `${anio + 1}-12-31`,
        },
        p_grupos: [{ nombre: "Grupo uno", claves: [CLAVE] }],
      })) as { empresa_id: string; contrato_id: string }[];
      const { empresa_id: empresa, contrato_id: contrato } = alta[0];
      const de = (tabla: string, id: string, que: string) =>
        psql(`select ${que} from public.${tabla} where id = '${id}'`);
      const ana = await entrar(browser, j, ancho);
      await ana.goto("/configuracion/material/proveedores");
      const abrir = ana
        .getByRole("list", { name: "Proveedores" })
        .getByRole("button", { name: /Ortopédica Ficticia/ });
      await esperarHidratacion(abrir);
      await abrir.click();
      const telefono = ana.getByLabel("Teléfono");
      await expect(telefono).toBeVisible();

      return { ana, beto, empresa, contrato, anio, de, telefono };
    }

    test("datos del proveedor, apagada: lo escrito mientras se relee se queda; lo demás se pone al día", async ({
      browser,
    }) => {
      const { ana, beto, empresa, de, telefono } = await conProveedor(browser);
      await beto("fn_guardar_empresa_proveedora", {
        p_id: empresa,
        p_nombre: "Ortopédica Ficticia",
        p_contacto: "Contacto de Beto",
        p_telefono: "999 444",
        p_correo: null,
        p_version: Number(de("empresas_proveedoras", empresa, "version")),
      });
      const relectura = await detener(ana, 1);
      await telefono.fill("999 333");
      await guardar(ana).click();
      await relectura.detenida();
      await telefono.fill("999 555");
      await relectura.soltar();
      await expect(ana.getByLabel("Persona", { exact: true })).toHaveValue("Contacto de Beto");
      await expect(telefono).toHaveValue("999 555");
      // El teléfono de Beto no se había visto: guardar lo enseña en vez de pisarlo.
      await guardar(ana).click();
      await expect(telefono).toHaveValue("999 444");
      expect(de("empresas_proveedoras", empresa, "telefono")).toBe("999 444");
      await telefono.fill("999 555");
      await guardar(ana).click();
      await expect.poll(() => de("empresas_proveedoras", empresa, "telefono")).toBe("999 555");
      expect(de("empresas_proveedoras", empresa, "contacto")).toBe("Contacto de Beto");
    });

    test("datos del contrato, apagada: lo escrito mientras se relee se queda y no pisa lo de la otra persona", async ({
      browser,
    }) => {
      const { ana, beto, contrato, anio, de } = await conProveedor(browser);
      await ana.getByRole("button", { name: /^Editar datos del contrato/ }).click();
      const hoja = ana.getByRole("dialog", { name: "Datos del contrato" });
      const partida = hoja.getByLabel("Partida (opcional)");
      await expect(partida).toBeVisible();
      await beto("fn_guardar_contrato_material", {
        p_id: contrato,
        p_numero: "LP-RELEE-1",
        p_anio: anio,
        p_desde: `${anio - 1}-01-01`,
        p_hasta: `${anio + 1}-12-31`,
        p_partida: "Partida de Beto",
        p_monto_minimo: null,
        p_monto_maximo: null,
        p_version: Number(de("contratos_material", contrato, "version")),
      });
      const relectura = await detener(ana, 1);
      await partida.fill("Partida de Ana");
      await hoja.getByRole("button", { name: "Guardar" }).click();
      await relectura.detenida();
      await partida.fill("Otra partida de Ana");
      await relectura.soltar();
      await expect(partida).toHaveValue("Otra partida de Ana");
      await hoja.getByRole("button", { name: "Guardar" }).click();
      await expect(partida).toHaveValue("Partida de Beto");
      expect(de("contratos_material", contrato, "partida")).toBe("Partida de Beto");
    });

    test("juego, apagada: tras el rechazo se ve la pieza de la otra persona y guardar no la quita", async ({
      browser,
    }) => {
      const { j, beto } = await sembrar(false);
      const [juego, clavesAntes] = psql(
        `select g.id || '~' || string_agg(c.clave, ',' order by c.orden, c.clave)
           from public.juegos_material g join public.juego_claves c on c.juego_id = g.id and c.activo
          where g.servicio_id = '${j.servicioId}' and g.nombre = 'Tornillería 3.5 completa' group by g.id`,
      ).split("~");
      const antes = clavesAntes.split(",");
      const enBase = () =>
        psql(
          `select string_agg(clave, ',' order by orden, clave) from public.juego_claves where juego_id = '${juego}' and activo`,
        ).split(",");
      expect(antes).not.toContain(CLAVE);
      const ana = await entrar(browser, j, ancho);
      await ana.goto("/configuracion/material/sistemas");
      const juegos = ana.getByRole("button", { name: /^Juegos completos/ });
      await esperarHidratacion(juegos);
      await juegos.click();
      await ana.getByRole("button", { name: /^Tornillería 3\.5 completa/ }).click();
      const piezas = ana.getByRole("list", { name: "Piezas del juego" });
      await expect(piezas.getByRole("listitem")).toHaveCount(antes.length);

      await beto("fn_guardar_juego_material", {
        p_id: juego,
        p_nombre: "Tornillería 3.5 completa",
        p_claves: [...antes, CLAVE],
        p_version: Number(psql(`select version from public.juegos_material where id = '${juego}'`)),
      });
      await ana.getByLabel("Nombre del juego").fill("Tornillería de Ana");
      await piezas
        .getByRole("button", { name: /^Quitar / })
        .first()
        .click();
      await guardar(ana).click();
      await expect(ana.getByText(RECHAZO)).toBeVisible();
      // La de Beto ya se ve, y sigue lo que Ana había cambiado.
      await expect(piezas.getByText(CLAVE)).toBeVisible();
      await expect(piezas.getByText(antes[0])).toHaveCount(0);
      await expect(ana.getByLabel("Nombre del juego")).toHaveValue("Tornillería de Ana");
      expect(enBase()).toEqual([...antes, CLAVE]);

      await guardar(ana).click();
      await expect(ana.getByText("«Tornillería de Ana» quedó guardado.")).toBeVisible();
      expect(enBase()).toEqual([...antes.slice(1), CLAVE]);
    });

    test("sistema, apagada: tras el rechazo se ve la pieza de la otra persona y guardar no la quita", async ({
      browser,
    }) => {
      const { j, beto } = await sembrar(false);
      const sistema = psql(
        `select id from public.sistemas_material where servicio_id = '${j.servicioId}' and nombre = 'DHS'`,
      );
      const renglones = () =>
        JSON.parse(
          psql(`select jsonb_agg(jsonb_build_object('tipo', tipo, 'clave', clave, 'medida', medida, 'juego_id', juego_id,
                                 'opcional', opcional, 'nota', nota) order by orden, id)
                  from public.sistema_renglones where sistema_id = '${sistema}' and activo`),
        ) as { clave: string | null }[];
      const antes = renglones();
      const ana = await entrar(browser, j, ancho);
      await ana.goto(`/configuracion/material/sistemas?sistema=${sistema}`);
      const nombre = ana.getByLabel("Nombre corto del sistema");
      await esperarHidratacion(nombre);

      const [region, para, version] = psql(
        `select region || '~' || coalesce(para, '') || '~' || version from public.sistemas_material where id = '${sistema}'`,
      ).split("~");
      const suya = { tipo: "pieza", clave: CLAVE, medida: null, opcional: true, nota: null };
      expect(antes.map((r) => r.clave)).not.toContain(CLAVE);
      await beto("fn_guardar_sistema_material", {
        p_id: sistema,
        p_nombre: "DHS",
        p_region: region,
        p_para: "Lo que puso Beto",
        p_renglones: [...antes, suya],
        p_cie9_prefijos: [],
        p_version: Number(version),
      });
      await nombre.fill("DHS de Ana");
      await guardar(ana).click();
      await expect(ana.getByText(RECHAZO)).toBeVisible();
      await expect(
        ana.getByText(`${antes.length + 1} de ${antes.length + 1} prendidos`),
      ).toBeVisible();
      await expect(nombre).toHaveValue("DHS de Ana");
      expect(para).not.toBe("Lo que puso Beto");

      await guardar(ana).click();
      await expect(ana.getByText("«DHS de Ana» quedó guardado.")).toBeVisible();
      expect(renglones().map((r) => r.clave)).toEqual([...antes.map((r) => r.clave), CLAVE]);
      expect(psql(`select para from public.sistemas_material where id = '${sistema}'`)).toBe(
        "Lo que puso Beto",
      );
    });
  });
}
