import { randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { diaDeGuardia, sumarDias } from "../src/lib/dominio/guardias";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// La tarjeta de «otra persona cambió antes el mismo dato» en cada pantalla de Acceso, contra el Supabase local y con
// datos ficticios. La otra persona se simula cambiando el dato directo en la base con la pantalla ya abierta.
//  · La X y Escape no guardan nada y conservan lo escrito: volver a guardar vuelve a chocar, sin pisar.
//  · «Dejar…» tampoco guarda: cierra la tarjeta, quita lo escrito y enseña lo de la otra persona.
//  · «Poner…» guarda lo propio y cierra también la pregunta de atrás.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Abre la pantalla y espera a que lo primero que se va a tocar ya responda. */
async function abrir(page: Page, ruta: string, primero: Locator) {
  await page.goto(ruta);
  await esperarHidratacion(primero);
}

/** Una jefatura con cuatro guardias (hoy cubre la A), la protección de Acceso encendida y el jefe adentro. */
async function conProteccion(page: Page) {
  const sufijo = randomBytes(3).toString("hex");
  const j = await sembrarJefatura({
    otrosResidentes: ["B", "C", "D"].map((guardia) => ({
      nombre: `Residente ${guardia} Ficticio ${sufijo}`,
      grado: "R3",
      guardia,
    })),
  });
  psql(`select app.proteger_guardados('${j.servicioId}', 'acceso', true)`);
  await entrarJefe(page, j);
  return { j, sufijo, residente: await idDe(j.servicioId, j.residente) };
}

const contenido = (page: Page) => page.locator("[data-prueba=choque-de-guardado]:visible");
/** El diálogo de la tarjeta: el de más adentro, porque puede ir montada dentro de la pregunta. */
const tarjeta = (page: Page) => contenido(page).locator("xpath=ancestor::dialog[1]");

/** La tarjeta está arriba de todo y tiene el foco, también con la pregunta abierta detrás. */
async function encimaYConFoco(page: Page) {
  await expect
    .poll(() =>
      contenido(page).evaluate((dl) => {
        const dialogo = dl.closest("dialog")!;
        const r = dl.getBoundingClientRect();
        const arriba = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          arriba: dl.contains(arriba),
          foco: dialogo.contains(document.activeElement),
        };
      }),
    )
    .toEqual({ arriba: true, foco: true });
  // Tab no se sale de la tarjeta.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  expect(
    await contenido(page).evaluate((dl) => dl.closest("dialog")!.contains(document.activeElement)),
  ).toBe(true);
}

interface Caso {
  /** Lo que se escribe o se elige. En la segunda vuelta la pantalla ya enseña lo de la otra persona. */
  escribir: (vuelta: 1 | 2) => Promise<void>;
  guardar: () => Promise<void>;
  /** La otra persona, directo en la base. */
  otra: (vuelta: 1 | 2) => void;
  /** Lo que hay en la base. */
  base: () => string;
  /** Cómo dice la tarjeta lo de ahora (primera vuelta) y lo propio. */
  ahora: string | RegExp;
  tuyo: string | RegExp;
  /** Lo escrito sigue en la pantalla (y la pregunta, si hay, sigue abierta). */
  sigueEscrito: () => Promise<void>;
  /** Lo escrito ya no está y se ve lo de la otra persona. */
  seVeLoOtro: () => Promise<void>;
  /** Tras «Poner…»: lo propio en la base y la pregunta cerrada. */
  quedoLoMio: () => Promise<void>;
}

async function recorrer(page: Page, c: Caso) {
  const chocar = async () => {
    await c.guardar();
    await expect(contenido(page)).toBeVisible();
    await expect(tarjeta(page).locator("[data-choque-renglon=tuyo]")).toContainText(c.tuyo);
  };
  await test.step("la X conserva lo escrito y no guarda", async () => {
    await c.escribir(1);
    c.otra(1);
    await chocar();
    await expect(tarjeta(page).locator("[data-choque-renglon=ahora]")).toContainText(c.ahora);
    await encimaYConFoco(page);
    const suya = c.base();
    await tarjeta(page).getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(contenido(page)).toHaveCount(0);
    await c.sigueEscrito();
    expect(c.base()).toBe(suya);
  });
  await test.step("volver a guardar vuelve a chocar; Escape cierra solo la tarjeta", async () => {
    const suya = c.base();
    await chocar();
    expect(c.base()).toBe(suya);
    await page.keyboard.press("Escape");
    await expect(contenido(page)).toHaveCount(0);
    await c.sigueEscrito();
    expect(c.base()).toBe(suya);
  });
  await test.step("«Dejar…» quita lo escrito y enseña lo de la otra persona", async () => {
    const suya = c.base();
    await chocar();
    await tarjeta(page)
      .getByRole("button", { name: /^Dejar / })
      .click();
    await expect(contenido(page)).toHaveCount(0);
    await c.seVeLoOtro();
    expect(c.base()).toBe(suya);
  });
  await test.step("«Poner…» guarda lo propio y cierra la pregunta", async () => {
    await c.escribir(2);
    c.otra(2);
    await chocar();
    await tarjeta(page)
      .getByRole("button", { name: /^Poner / })
      .click();
    await expect(contenido(page)).toHaveCount(0);
    await c.quedoLoMio();
  });
}

/** Los diálogos abiertos: ninguno cuando la pregunta se cerró. */
const sinDialogos = (page: Page) => expect(page.locator("dialog[open]")).toHaveCount(0);

const servicio = (j: Jefatura) => `servicio_id = '${j.servicioId}'`;

/** La rotación en otro orden, como la dejaría otra persona. */
const ponerOrden = (j: Jefatura, letras: string) =>
  psql(`update public.guardia_rotaciones r
           set orden = array(select g.id from unnest(string_to_array('${letras.split("").join(",")}', ',')) with ordinality l(n, i)
                               join public.guardias g on g.nombre = l.n and g.servicio_id = r.servicio_id order by l.i)
         where ${servicio(j)} and anulado_en is null`);
const ordenEnBase = (j: Jefatura) =>
  psql(`select string_agg(g.nombre, '' order by o.i)
          from unnest((app.rotacion_vigente('${j.servicioId}')).orden) with ordinality o(id, i)
          join public.guardias g on g.id = o.id`);
const cubreHoy = (j: Jefatura) =>
  psql(`select g.nombre from app.guardia_del_dia('${j.servicioId}', app.dia_de_guardia(now())) g`);

test.describe("guardias", () => {
  test("el nombre de la guardia", async ({ page }) => {
    const { j } = await conProteccion(page);
    await abrir(
      page,
      "/configuracion/personas/residentes/guardias",
      page.getByRole("button", { name: /^Opciones de la guardia/ }),
    );
    const campo = page.getByRole("textbox", { name: "Nombre de la guardia" });
    const id = psql(`select id from public.guardias where ${servicio(j)} and nombre = 'A'`);
    let visto = "A";
    const base = () => psql(`select nombre from public.guardias where id = '${id}'`);
    await recorrer(page, {
      escribir: async () => {
        await page.getByRole("button", { name: `Opciones de la guardia ${visto}` }).click();
        await page.getByRole("menuitem", { name: "Renombrar" }).click();
        await campo.fill("Mía");
      },
      guardar: () => page.getByRole("button", { name: "Guardar", exact: true }).click(),
      otra: (v) => {
        visto = v === 1 ? "Suya" : "Suya 2";
        psql(`update public.guardias set nombre = '${visto}' where id = '${id}'`);
      },
      base,
      ahora: "Guardia Suya",
      tuyo: "Guardia Mía",
      sigueEscrito: () => expect(campo).toHaveValue("Mía"),
      seVeLoOtro: async () => {
        await sinDialogos(page);
        await expect(
          page.getByRole("button", { name: "Opciones de la guardia Suya" }),
        ).toBeVisible();
      },
      quedoLoMio: async () => {
        await sinDialogos(page);
        await expect(
          page.getByRole("button", { name: "Opciones de la guardia Mía" }),
        ).toBeVisible();
        expect(base()).toBe("Mía");
      },
    });
  });

  test("el orden de las guardias", async ({ page }) => {
    const { j } = await conProteccion(page);
    await abrir(
      page,
      "/configuracion/personas/residentes/guardias",
      page.getByRole("button", { name: /^Opciones de la guardia/ }),
    );
    const enPantalla = async (letras: string) => {
      for (const [i, l] of letras.split("").entries())
        await expect(page.getByText(`${i + 1}. Guardia ${l}`, { exact: true })).toBeVisible();
    };
    const guardarOrden = page.getByRole("button", { name: "Guardar este orden" });
    await enPantalla("ABCD");
    await recorrer(page, {
      escribir: async (v) => {
        await page
          .getByRole("button", { name: v === 1 ? "Bajar la guardia B" : "Subir la guardia B" })
          .click();
        await enPantalla("ACBD");
      },
      guardar: () => guardarOrden.click(),
      otra: (v) => ponerOrden(j, v === 1 ? "ACDB" : "ABCD"),
      base: () => ordenEnBase(j),
      ahora: "A → C → D → B",
      tuyo: "A → C → B → D",
      sigueEscrito: () => enPantalla("ACBD"),
      seVeLoOtro: async () => {
        await enPantalla("ACDB");
        await expect(guardarOrden).toHaveCount(0);
      },
      quedoLoMio: async () => {
        await expect(guardarOrden).toHaveCount(0);
        await enPantalla("ACBD");
        expect(ordenEnBase(j)).toBe("ACBD");
      },
    });
  });

  test("qué guardia cubre hoy", async ({ page }) => {
    const { j } = await conProteccion(page);
    await abrir(
      page,
      "/configuracion/personas/residentes/guardias",
      page.getByRole("button", { name: /^Opciones de la guardia/ }),
    );
    const pregunta = page.getByRole("dialog", { name: "¿Qué guardia cubre hoy?" });
    const laB = pregunta.getByRole("radio", { name: "Guardia B" });
    let primera = true;
    await recorrer(page, {
      escribir: async (v) => {
        primera = true;
        await page.getByRole("button", { name: `Guardia de hoy: ${v === 1 ? "A" : "C"}` }).click();
        await expect(pregunta).toBeVisible();
      },
      // Un toque en la opción ya guarda; después de la X, el botón.
      guardar: async () => {
        if (primera) await pregunta.getByText("Guardia B", { exact: true }).click();
        else await pregunta.getByRole("button", { name: "Guardar", exact: true }).click();
        primera = false;
      },
      otra: (v) => ponerOrden(j, v === 1 ? "CDAB" : "DCBA"),
      base: () => ordenEnBase(j),
      ahora: "C → D → A → B",
      tuyo: "B",
      sigueEscrito: () => expect(laB).toBeChecked(),
      seVeLoOtro: async () => {
        await sinDialogos(page);
        await expect(page.getByText("Guardia de hoy: C", { exact: true })).toBeVisible();
      },
      quedoLoMio: async () => {
        await sinDialogos(page);
        await expect(page.getByText("Guardia de hoy: B", { exact: true })).toBeVisible();
        expect(cubreHoy(j)).toBe("B");
        // Sobre el orden que dejó la otra persona.
        expect("BADCBADC").toContain(ordenEnBase(j));
      },
    });
  });

  test("con qué día y guardia arrancan", async ({ page }) => {
    const { j } = await conProteccion(page);
    await abrir(
      page,
      "/configuracion/personas/residentes/guardias",
      page.getByRole("button", { name: /^Opciones de la guardia/ }),
    );
    const cual = page.getByRole("dialog", { name: /^¿Con qué guardia arrancan/ });
    let primera = true;
    await recorrer(page, {
      escribir: async () => {
        primera = true;
        await page.getByRole("button", { name: /^Arranque en Argus/ }).click();
        await page
          .getByRole("dialog", { name: "¿Qué día arrancan las guardias en Argus?" })
          .getByRole("button", { name: "Guardar", exact: true })
          .click();
        await expect(cual).toBeVisible();
      },
      guardar: async () => {
        if (primera) await cual.getByText("Guardia B", { exact: true }).click();
        else await cual.getByRole("button", { name: "Guardar", exact: true }).click();
        primera = false;
      },
      otra: (v) => ponerOrden(j, v === 1 ? "CDAB" : "DCBA"),
      base: () => ordenEnBase(j),
      ahora: "C → D → A → B",
      tuyo: "Arranca el",
      sigueEscrito: () => expect(cual.getByRole("radio", { name: "Guardia B" })).toBeChecked(),
      seVeLoOtro: async () => {
        await sinDialogos(page);
        await expect(page.getByText("Guardia de hoy: C", { exact: true })).toBeVisible();
      },
      quedoLoMio: async () => {
        await sinDialogos(page);
        expect(cubreHoy(j)).toBe("B");
      },
    });
  });

  test("iniciar las guardias: la X y «Dejar…» cierran sin guardar", async ({ page }) => {
    for (const salida of ["Cerrar", "Dejar las de ahora"]) {
      const { j } = await conProteccion(page);
      psql(`delete from public.guardia_asignaciones where ${servicio(j)};
            delete from public.guardia_rotaciones where ${servicio(j)};
            delete from public.guardias where ${servicio(j)}`);
      await abrir(
        page,
        "/configuracion/personas/residentes/guardias",
        page.getByRole("button", { name: "4 guardias (A–D)" }),
      );
      await expect(page.getByRole("button", { name: "4 guardias (A–D)" })).toBeVisible();
      psql(`with g as (insert into public.guardias (unidad_id, servicio_id, nombre)
                       select s.unidad_id, s.id, n from public.servicios s, unnest(array['X', 'Y']) n
                        where s.id = '${j.servicioId}' returning id, unidad_id, servicio_id, nombre)
            select 1 from g`);
      psql(`insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
            select unidad_id, servicio_id, app.dia_de_guardia(now()), array_agg(id order by nombre)
              from public.guardias where ${servicio(j)} group by 1, 2`);
      await page.getByRole("button", { name: "4 guardias (A–D)" }).click();
      await expect(contenido(page)).toContainText("X → Y");
      const abierta = await contenido(page).elementHandle();
      await encimaYConFoco(page);
      // Detrás llegan las guardias de la otra persona: la tarjeta es la misma y el foco sigue en su botón.
      const cerrar = tarjeta(page).getByRole("button", { name: "Cerrar", exact: true });
      await cerrar.focus();
      await expect(page.getByText("1. Guardia X", { exact: true })).toBeVisible();
      expect(await abierta!.evaluate((dl) => dl.isConnected)).toBe(true);
      await expect(cerrar).toBeFocused();
      await tarjeta(page).getByRole("button", { name: salida, exact: true }).click();
      await expect(contenido(page)).toHaveCount(0);
      await expect(page.getByText("1. Guardia X", { exact: true })).toBeVisible();
      expect(ordenEnBase(j)).toBe("XY");
      expect(psql(`select count(*) from public.guardias where ${servicio(j)}`)).toBe("2");
      await page.context().clearCookies();
    }
  });
});

/** Abre su ficha y devuelve cómo encontrar el renglón de un dato. */
async function abrirFicha(page: Page, ruta: string): Promise<(dato: string) => Locator> {
  const enConfiguracion = ruta.startsWith("/configuracion");
  const raiz = enConfiguracion
    ? page.locator('[data-seccion="datos"]:visible')
    : page.locator("aside:visible").last();
  const renglon = (dato: string) =>
    raiz.getByRole("button", { name: new RegExp(`^${dato}`) }).first();
  await abrir(page, ruta, renglon("Nombre"));
  return renglon;
}

test.describe("la ficha de un residente", () => {
  const FICHAS = [
    { donde: "Personas y acceso", ruta: "/configuracion/personas/residentes?persona=" },
    { donde: "Residentes", ruta: "/jefatura/residentes?persona=" },
  ];
  for (const { donde, ruta } of FICHAS) {
    test(`${donde}: su guardia`, async ({ page }) => {
      const { j, residente } = await conProteccion(page);
      const renglon = await abrirFicha(page, ruta + residente);
      const pregunta = page.getByRole("dialog", { name: "Guardia", exact: true });
      // En la ficha única se toca una letra; en la de antes, una opción de la pregunta.
      const enLetras = ruta.startsWith("/configuracion");
      const letra = (l: string) =>
        page.locator("[data-letras-de]:visible").getByRole("button", { name: l, exact: true });
      const base = () =>
        psql(`select g.nombre from public.guardia_asignaciones a
                join public.guardias g on g.id = a.guardia_id
               where a.residente_id = '${residente}' and a.anulado_en is null`);
      let primera = true;
      await recorrer(page, {
        escribir: async (v) => {
          primera = true;
          await expect(renglon("Guardia")).toContainText(v === 1 ? "A" : "C");
          await renglon("Guardia").click();
          await expect(enLetras ? letra("B") : pregunta).toBeVisible();
        },
        guardar: async () => {
          if (enLetras) await letra("B").click();
          else if (primera) await pregunta.getByText("Guardia B", { exact: true }).click();
          else await pregunta.getByRole("button", { name: "Guardar", exact: true }).click();
          primera = false;
        },
        otra: (v) => {
          // Anular y volver a asignar: una fila no cambia de guardia.
          psql(`update public.guardia_asignaciones set anulado_en = now()
                 where residente_id = '${residente}' and anulado_en is null;
                insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
                select unidad_id, servicio_id, '${residente}', id, app.dia_de_guardia(now()) - 3
                  from public.guardias where ${servicio(j)} and nombre = '${v === 1 ? "C" : "D"}'`);
        },
        base,
        ahora: "Guardia C",
        tuyo: "Guardia B",
        // Las letras no guardan un borrador: siguen abiertas para volver a tocar.
        sigueEscrito: () =>
          enLetras
            ? expect(letra("B")).toBeVisible()
            : expect(pregunta.getByRole("radio", { name: "Guardia B" })).toBeChecked(),
        seVeLoOtro: async () => {
          await sinDialogos(page);
          await expect(renglon("Guardia")).toContainText("C");
        },
        quedoLoMio: async () => {
          await sinDialogos(page);
          // Vale desde las 07:00 siguientes: hoy sigue en la que dejó la otra persona.
          await expect(renglon("Guardia")).toContainText("D");
          await expect(
            page
              .getByText(/^Pasa a la B (hoy|mañana) a las 07:00$/)
              .locator("visible=true")
              .first(),
          ).toBeVisible();
          expect(
            psql(`select g.nombre from public.guardia_asignaciones a
                    join public.guardias g on g.id = a.guardia_id
                   where a.residente_id = '${residente}' and a.anulado_en is null and a.hasta is null`),
          ).toBe("B");
        },
      });
    });

    test(`${donde}: su rotación y la fecha en que termina`, async ({ page }) => {
      const { residente } = await conProteccion(page);
      const renglon = await abrirFicha(page, ruta + residente);
      const hoy = diaDeGuardia(new Date());
      const [mia, suya, suya2] = [40, 60, 80].map((n) => sumarDias(hoy, n));
      // En la ficha única, la hoja del periodo; en la de antes, dos preguntas.
      const enHoja = ruta.startsWith("/configuracion");
      const hoja = page.locator("[data-editar-rotacion]");
      const fecha = enHoja
        ? hoja.getByLabel("Último día de su rotación")
        : page.getByRole("dialog", { name: "Fin de rotación" }).locator("input");
      const base = () =>
        psql(`select rotante || ' ' || coalesce(fin_rotacion::text, '') from public.residentes
               where personal_id = '${residente}'`);
      const dia = (f: string) => String(Number(f.slice(8)));
      await recorrer(page, {
        escribir: async () => {
          await renglon("Rotación").click();
          await (
            enHoja
              ? hoja.locator("label").filter({ hasText: /^Rotante$/ })
              : page.getByText("Rotante (con fecha de fin)", { exact: true })
          ).click();
          await fecha.fill(mia);
        },
        guardar: () => page.getByRole("button", { name: "Guardar", exact: true }).click(),
        otra: (v) =>
          void psql(`update public.residentes set rotante = true, fin_rotacion = '${v === 1 ? suya : suya2}'
                      where personal_id = '${residente}'`),
        base,
        ahora: new RegExp(`\\b${dia(suya)}\\b`),
        tuyo: new RegExp(`\\b${dia(mia)}\\b`),
        sigueEscrito: () => expect(fecha).toHaveValue(mia),
        seVeLoOtro: async () => {
          await sinDialogos(page);
          await expect(renglon("Rotación")).toContainText(
            new RegExp(`Rotante hasta el ${dia(suya)}\\b`),
          );
        },
        quedoLoMio: async () => {
          await sinDialogos(page);
          await expect(renglon("Rotación")).toContainText(
            new RegExp(`Rotante hasta el ${dia(mia)}\\b`),
          );
          expect(base()).toBe(`true ${mia}`);
        },
      });
    });
  }
});

test.describe("los datos de la ficha de un médico", () => {
  const RUTAS = [
    { donde: "Personas y acceso", ruta: "/configuracion/personas/medicos?persona=" },
    { donde: "Plantilla", ruta: "/jefatura/plantilla?persona=" },
  ];
  for (const { donde, ruta } of RUTAS) {
    for (const d of [
      {
        dato: "Nombre",
        columna: "nombre_completo",
        mio: "Dr. Mío Ficticio",
        otros: ["Dr. Suyo Ficticio", "Dr. Suyo Ficticio Dos"],
      },
      { dato: "Matrícula", columna: "matricula", mio: "", otros: ["", ""] },
    ]) {
      test(`${donde}: ${d.dato.toLowerCase()}`, async ({ page }) => {
        const { j } = await conProteccion(page);
        const id = await idDe(j.servicioId, j.medicos[0]);
        const esNombre = d.columna === "nombre_completo";
        const matricula = () => String(10_000_000 + Math.floor(Math.random() * 89_999_999));
        const mio = d.mio || matricula();
        const [suyo, suyo2] = d.otros.map((x) => x || matricula());
        const [tabla, llave] = esNombre ? ["personal", "id"] : ["medicos_base", "personal_id"];
        const base = () =>
          psql(`select ${d.columna} from public.${tabla} where ${llave} = '${id}'`);
        const renglon = await abrirFicha(page, ruta + id);
        const campo = page.locator("dialog[open]").getByRole("textbox");
        await recorrer(page, {
          escribir: async () => {
            await renglon(d.dato).click();
            await campo.fill(mio);
          },
          guardar: () => page.getByRole("button", { name: "Guardar", exact: true }).click(),
          otra: (v) =>
            void psql(`update public.${tabla} set ${d.columna} = '${v === 1 ? suyo : suyo2}'
                        where ${llave} = '${id}'`),
          base,
          ahora: suyo,
          tuyo: mio,
          sigueEscrito: () => expect(campo).toHaveValue(mio),
          seVeLoOtro: async () => {
            await sinDialogos(page);
            await expect(renglon(d.dato)).toContainText(suyo);
          },
          quedoLoMio: async () => {
            await sinDialogos(page);
            await expect(renglon(d.dato)).toContainText(mio);
            expect(base()).toBe(mio);
          },
        });
      });
    }

    test(`${donde}: turno`, async ({ page }) => {
      const { j } = await conProteccion(page);
      const id = await idDe(j.servicioId, j.medicos[0]);
      const base = () => psql(`select turno from public.medicos_base where personal_id = '${id}'`);
      const renglon = await abrirFicha(page, ruta + id);
      const pregunta = page.getByRole("dialog", { name: /^Turno/ });
      const nocturno = pregunta.getByRole("radio", { name: "Nocturno" });
      let primera = true;
      await recorrer(page, {
        escribir: async () => {
          primera = true;
          await renglon("Turno").click();
          await expect(pregunta).toBeVisible();
        },
        guardar: async () => {
          if (primera) await pregunta.getByText("Nocturno", { exact: true }).click();
          else await pregunta.getByRole("button", { name: "Guardar", exact: true }).click();
          primera = false;
        },
        otra: (v) =>
          void psql(`update public.medicos_base set turno = '${v === 1 ? "vespertino" : "matutino"}'
                      where personal_id = '${id}'`),
        base,
        ahora: "Vespertino",
        tuyo: "Nocturno",
        sigueEscrito: () => expect(nocturno).toBeChecked(),
        seVeLoOtro: async () => {
          await sinDialogos(page);
          await expect(renglon("Turno")).toContainText("Vespertino");
        },
        quedoLoMio: async () => {
          await sinDialogos(page);
          await expect(renglon("Turno")).toContainText("Nocturno");
          expect(base()).toBe("nocturno");
        },
      });
    });
  }
});

/** El «⋯» de una persona y su acción. */
async function accionDe(page: Page, nombre: string, etiqueta: string | RegExp) {
  await page.getByRole("button", { name: `Acciones para ${nombre}` }).click();
  await page.getByRole("menuitem", { name: etiqueta }).click();
}

/** Un teléfono ficticio que nadie más tiene. */
const telefonoNuevo = () => `999${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;

function ponerTelefono(persona: string, telefono: string) {
  psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
        select id, unidad_id, servicio_id, '${telefono}', id from public.personal where id = '${persona}'
        on conflict (personal_id) do update set telefono = excluded.telefono, actualizado_en = now()`);
}

/** El recorrido del teléfono, igual en Accesos y en la colegiada. */
async function recorrerTelefono(page: Page, persona: string, nombre: string) {
  const [mio, suyo, suyo2] = [telefonoNuevo(), telefonoNuevo(), telefonoNuevo()];
  const campo = page.locator("[data-vista-telefono] input");
  const escrito = async (t: string) =>
    expect.poll(async () => (await campo.inputValue()).replace(/\D/g, "")).toBe(t);
  const base = () =>
    psql(`select telefono from privado.telefonos_personal where personal_id = '${persona}'`);
  await recorrer(page, {
    escribir: async (v) => {
      if (v === 1) await accionDe(page, nombre, /teléfono/i);
      await expect(campo).toBeEnabled();
      await campo.fill(mio);
    },
    guardar: () =>
      page
        .locator("[data-vista-telefono]")
        .getByRole("button", { name: "Guardar", exact: true })
        .click(),
    otra: (v) => ponerTelefono(persona, v === 1 ? suyo : suyo2),
    base,
    ahora: suyo.slice(-4),
    tuyo: mio.slice(-4),
    sigueEscrito: () => escrito(mio),
    // La ficha sigue abierta, con el número de la otra persona.
    seVeLoOtro: () => escrito(suyo),
    quedoLoMio: async () => {
      await sinDialogos(page);
      await expect(page.getByText("Teléfono guardado.")).toBeVisible();
      expect(base()).toBe(mio);
    },
  });
}

test.describe("accesos", () => {
  test("la fecha en que termina la rotación", async ({ page }) => {
    const { j, residente } = await conProteccion(page);
    const hoy = diaDeGuardia(new Date());
    const [antes, mia, suya, suya2] = [20, 40, 60, 80].map((n) => sumarDias(hoy, n));
    const poner = (f: string) =>
      psql(`update public.residentes set rotante = true, fin_rotacion = '${f}'
             where personal_id = '${residente}'`);
    const base = () =>
      psql(`select fin_rotacion from public.residentes where personal_id = '${residente}'`);
    poner(antes);
    darPin(residente, PIN_DE_PRUEBA);
    await abrir(page, "/jefatura/accesos", page.getByRole("button", { name: /^Acciones para / }));
    const campo = page.locator("#fin-de-rotacion");
    const abrirFecha = () => accionDe(page, j.residente, /fecha de fin/i);
    const dia = (f: string) => String(Number(f.slice(8)));
    await recorrer(page, {
      escribir: async () => {
        await abrirFecha();
        await campo.fill(mia);
      },
      guardar: () => page.getByRole("button", { name: "Guardar", exact: true }).click(),
      otra: (v) => void poner(v === 1 ? suya : suya2),
      base,
      ahora: new RegExp(`\\b${dia(suya)}\\b`),
      tuyo: new RegExp(`\\b${dia(mia)}\\b`),
      sigueEscrito: () => expect(campo).toHaveValue(mia),
      seVeLoOtro: async () => {
        await sinDialogos(page);
        // Al volver a abrirla ya dice la de la otra persona.
        await abrirFecha();
        await expect(campo).toHaveValue(suya);
        await page.getByRole("button", { name: "Cancelar", exact: true }).click();
        await sinDialogos(page);
      },
      quedoLoMio: async () => {
        await sinDialogos(page);
        expect(base()).toBe(mia);
      },
    });
  });

  test("el teléfono de una persona", async ({ page }) => {
    const { j, residente } = await conProteccion(page);
    ponerTelefono(residente, telefonoNuevo());
    await abrir(page, "/jefatura/accesos", page.getByRole("button", { name: /^Acciones para / }));
    await recorrerTelefono(page, residente, j.residente);
  });

  test("los datos de un proveedor: «Dejar…» solo quita el dato que chocó", async ({ page }) => {
    const { j, sufijo } = await conProteccion(page);
    const nombre = `Lic. Nora Ficticia ${sufijo}`;
    const id = psql(`with p as (
        insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
        select unidad_id, id, 'proveedor', '${nombre}' from public.servicios where id = '${j.servicioId}'
        returning id, unidad_id, servicio_id)
      insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
      select id, unidad_id, servicio_id, 'Implantes Ficticios' from p returning personal_id`);
    const base = () =>
      psql(`select p.nombre_completo || ' · ' || m.empresa_nombre from public.personal p
              join public.proveedores_miembros m on m.personal_id = p.id where p.id = '${id}'`);
    await abrir(page, "/jefatura/accesos", page.getByRole("button", { name: /^Acciones para / }));
    const form = page.locator("[data-vista-datos]");
    const campo = form.getByLabel("Nombre");
    const empresa = form.getByLabel("Empresa");
    await recorrer(page, {
      escribir: async (v) => {
        if (v === 1) {
          await accionDe(page, nombre, "Cambiar datos");
          await empresa.fill("Empresa Mía");
        }
        await campo.fill(`Nora Mía ${sufijo}`);
      },
      guardar: () => form.getByRole("button", { name: "Guardar", exact: true }).click(),
      otra: (v) =>
        void psql(
          `update public.personal set nombre_completo = 'Nora Suya ${v} ${sufijo}' where id = '${id}'`,
        ),
      base,
      ahora: `Nora Suya 1 ${sufijo}`,
      tuyo: `Nora Mía ${sufijo}`,
      sigueEscrito: async () => {
        await expect(campo).toHaveValue(`Nora Mía ${sufijo}`);
        await expect(empresa).toHaveValue("Empresa Mía");
      },
      seVeLoOtro: async () => {
        await expect(campo).toHaveValue(`Nora Suya 1 ${sufijo}`);
        // Nadie más tocó la empresa: lo escrito ahí no chocó y se queda.
        await expect(empresa).toHaveValue("Empresa Mía");
      },
      quedoLoMio: async () => {
        await sinDialogos(page);
        expect(base()).toBe(`Nora Mía ${sufijo} · Empresa Mía`);
      },
    });
  });

  test("autorizar una solicitud que alguien no autorizó: la X y «Dejar…» no la autorizan", async ({
    page,
  }) => {
    const { j, sufijo } = await conProteccion(page);
    const nombres = [`Ana Prueba Pech ${sufijo}`, `Beto Prueba Canul ${sufijo}`];
    await abrir(page, "/jefatura/accesos", page.getByRole("button", { name: /^Acciones para / }));
    await expect(page.locator("[data-enlace-invitacion]")).toBeVisible();
    for (const n of nombres)
      psql(`insert into privado.solicitudes_acceso
              (id, unidad_id, servicio_id, invitacion_id, nombre, categoria, grado, equipo)
            select gen_random_uuid(), unidad_id, servicio_id, id, '${n}', 'residente', 'R1',
                   sha256(gen_random_uuid()::text::bytea)
              from privado.invitaciones_registro where ${servicio(j)} and revocado_en is null`);
    const estado = (n: string) =>
      psql(`select estado from privado.solicitudes_acceso where nombre = '${n}'`);
    for (const [n, salida] of [
      [nombres[0], "Cerrar"],
      [nombres[1], "Dejar sin autorizar"],
    ]) {
      await abrir(page, "/jefatura/accesos", page.getByRole("button", { name: /^Acciones para / }));
      const autorizar = page.getByRole("button", {
        name: `A: autorizar a ${n} en esta guardia`,
      });
      await expect(autorizar).toBeVisible();
      psql(`update privado.solicitudes_acceso set estado = 'rechazada', resuelta_en = now()
             where nombre = '${n}'`);
      await autorizar.click();
      // Se manda al terminar los segundos de «Deshacer».
      await expect(contenido(page)).toBeVisible({ timeout: 15_000 });
      await encimaYConFoco(page);
      await tarjeta(page).getByRole("button", { name: salida, exact: true }).click();
      await expect(contenido(page)).toHaveCount(0);
      await expect(autorizar).toHaveCount(0);
      expect(estado(n)).toBe("rechazada");
      expect(psql(`select count(*) from public.personal where nombre_completo = '${n}'`)).toBe("0");
    }
  });
});

test.describe("la colegiada", () => {
  function sembrarExterno(j: Jefatura, nombre: string): string {
    return psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
                   select unidad_id, id from public.servicios where id = '${j.servicioId}'
                   on conflict do nothing;
                 with p as (
                   insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                   select unidad_id, id, 'colegiada_medico', '${nombre}' from public.servicios
                    where id = '${j.servicioId}'
                   returning id, unidad_id, servicio_id, tipo)
                 insert into public.colegiada_miembros
                   (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
                 select id, unidad_id, servicio_id, tipo, 'Urología' from p
                 returning personal_id`);
  }

  test("los datos de una persona", async ({ page }) => {
    const { j, sufijo } = await conProteccion(page);
    const nombre = `Dr. Víctor Boceto ${sufijo}`;
    const id = sembrarExterno(j, nombre);
    await abrir(page, "/colegiada", page.getByRole("button", { name: /^Acciones para / }));
    const pregunta = page.getByRole("dialog", { name: "Cambiar datos" });
    const origen = pregunta.getByLabel("Servicio de origen");
    const campo = pregunta.getByLabel("Nombre");
    const base = () =>
      psql(`select p.nombre_completo || ' · ' || m.servicio_origen_nombre from public.personal p
              join public.colegiada_miembros m on m.personal_id = p.id where p.id = '${id}'`);
    await recorrer(page, {
      escribir: async (v) => {
        if (v === 1) {
          await accionDe(page, nombre, "Cambiar datos");
          await campo.fill(`Víctor Mío ${sufijo}`);
        }
        await origen.fill("Servicio Mío");
      },
      guardar: () => pregunta.getByRole("button", { name: "Guardar", exact: true }).click(),
      otra: (v) =>
        void psql(`update public.colegiada_miembros set servicio_origen_nombre = 'Servicio Suyo ${v}'
                    where personal_id = '${id}'`),
      base,
      ahora: "Servicio Suyo 1",
      tuyo: "Servicio Mío",
      sigueEscrito: async () => {
        await expect(origen).toHaveValue("Servicio Mío");
        await expect(campo).toHaveValue(`Víctor Mío ${sufijo}`);
      },
      seVeLoOtro: async () => {
        await expect(origen).toHaveValue("Servicio Suyo 1");
        await expect(campo).toHaveValue(`Víctor Mío ${sufijo}`);
      },
      quedoLoMio: async () => {
        await sinDialogos(page);
        expect(base()).toBe(`Víctor Mío ${sufijo} · Servicio Mío`);
      },
    });
  });

  test("el teléfono de una persona", async ({ page }) => {
    const { j, sufijo } = await conProteccion(page);
    const nombre = `Dra. Zoe Boceto ${sufijo}`;
    const id = sembrarExterno(j, nombre);
    ponerTelefono(id, telefonoNuevo());
    await abrir(page, "/colegiada", page.getByRole("button", { name: /^Acciones para / }));
    await recorrerTelefono(page, id, nombre);
  });
});

test.describe("configuración", () => {
  test("la identidad de la unidad", async ({ page }) => {
    const { j } = await conProteccion(page);
    await abrir(page, "/configuracion/hospital/identidad", page.getByLabel("Delegación"));
    const delegacion = page.getByLabel("Delegación");
    const ciudad = page.getByLabel("Ciudad");
    const guardar = page.locator("[data-guardar-identidad]");
    const base = () =>
      psql(`select concat_ws(' · ', membrete ->> 'delegacion', membrete ->> 'ciudad')
              from public.configuracion_servicio where ${servicio(j)}`);
    await recorrer(page, {
      escribir: async (v) => {
        await delegacion.fill("Delegación Mía");
        if (v === 1) await ciudad.fill("Ciudad Mía");
      },
      guardar: () => guardar.click(),
      otra: (v) =>
        void psql(`update public.configuracion_servicio
                      set membrete = membrete || '{"delegacion": "Delegación Suya ${v}"}' where ${servicio(j)}`),
      base,
      ahora: "Delegación Suya 1",
      tuyo: "Delegación Mía",
      sigueEscrito: async () => {
        await expect(delegacion).toHaveValue("Delegación Mía");
        await expect(ciudad).toHaveValue("Ciudad Mía");
      },
      seVeLoOtro: async () => {
        await expect(delegacion).toHaveValue("Delegación Suya 1");
        await expect(ciudad).toHaveValue("Ciudad Mía");
      },
      quedoLoMio: async () => {
        await expect(guardar).toBeDisabled();
        await expect(delegacion).toHaveValue("Delegación Mía");
        expect(base()).toBe("Delegación Mía · Ciudad Mía");
      },
    });
  });

  test("los textos de los formatos, y «Guardar los dos»", async ({ page }) => {
    const { j } = await conProteccion(page);
    await abrir(page, "/configuracion/piso/impresos", page.getByLabel("Riesgos más frecuentes"));
    const riesgos = page.getByLabel("Riesgos más frecuentes");
    const guardar = page.locator("[data-guardar-catalogos]");
    const base = () =>
      psql(`select coalesce(banderas #>> '{formatos,riesgos}', '')
              from public.configuracion_servicio where ${servicio(j)}`);
    const otra = (texto: string) =>
      psql(`update public.configuracion_servicio
               set banderas = banderas || '{"formatos": {"riesgos": "${texto}"}}' where ${servicio(j)}`);
    await recorrer(page, {
      escribir: () => riesgos.fill("Riesgos míos"),
      guardar: () => guardar.click(),
      otra: (v) => void otra(`Riesgos suyos ${v}`),
      base,
      ahora: "Riesgos suyos 1",
      tuyo: "Riesgos míos",
      sigueEscrito: () => expect(riesgos).toHaveValue("Riesgos míos"),
      seVeLoOtro: async () => {
        await expect(riesgos).toHaveValue("Riesgos suyos 1");
        await expect(guardar).toBeDisabled();
      },
      quedoLoMio: async () => {
        await expect(guardar).toBeDisabled();
        await expect(riesgos).toHaveValue("Riesgos míos");
        expect(base()).toBe("Riesgos míos");
      },
    });
    await riesgos.fill("Otros míos");
    otra("Otros suyos");
    await guardar.click();
    await tarjeta(page).getByRole("button", { name: "Guardar los dos" }).click();
    await expect(contenido(page)).toHaveCount(0);
    await expect(riesgos).toHaveValue(/Otros suyos[\s\S]*Otros míos/);
    expect(base()).toMatch(/Otros suyos[\s\S]*Otros míos/);
  });

  test("el tipo de hospital: la X y «Dejar…» cierran sin guardar", async ({ page }) => {
    const { j } = await conProteccion(page);
    const tipo = () =>
      psql(`select u.tipo_hospital from public.unidades u join public.servicios s on s.unidad_id = u.id
             where s.id = '${j.servicioId}'`);
    await abrir(
      page,
      "/configuracion/hospital",
      page.getByRole("button", { name: /^Tipo de hospital/ }),
    );
    for (const [salida, suyo, sigla] of [
      ["Cerrar", "hgz", "HGZ"],
      ["Dejar lo de ahora", "hgr", "HGR"],
    ]) {
      await page.getByRole("button", { name: /^Tipo de hospital/ }).click();
      const pregunta = page.getByRole("dialog", { name: "Tipo de hospital" });
      await expect(pregunta).toBeVisible();
      psql(`update public.unidades set tipo_hospital = '${suyo}'
             where id = (select unidad_id from public.servicios where id = '${j.servicioId}')`);
      await pregunta.getByText(/UMAE/).first().click();
      await expect(contenido(page)).toContainText(sigla);
      await encimaYConFoco(page);
      await tarjeta(page).getByRole("button", { name: salida, exact: true }).click();
      await sinDialogos(page);
      await expect(page.getByRole("button", { name: /^Tipo de hospital/ })).toContainText(sigla);
      expect(tipo()).toBe(suyo);
    }
  });

  test("el rol de médico tratante: la X y «Dejar…» cierran sin guardar", async ({ page }) => {
    const { j } = await conProteccion(page);
    const [uno, dos, tres] = j.medicos;
    const poner = (nombres: string[]) =>
      psql(`begin; set constraints all deferred;
            update public.medicos_base set orden_rol = null where ${servicio(j)};
            ${nombres
              .map(
                (
                  n,
                  i,
                ) => `update public.medicos_base m set orden_rol = ${i + 1} from public.personal p
                            where p.id = m.personal_id and p.nombre_completo = '${n}';`,
              )
              .join("\n")}
            commit;`);
    const base = () =>
      psql(`select string_agg(p.nombre_completo, ', ' order by m.orden_rol)
              from public.medicos_base m join public.personal p on p.id = m.personal_id
             where m.${servicio(j)} and m.orden_rol is not null`);
    await abrir(page, "/jefatura/rol", page.getByRole("button", { name: /^Bajar a / }));
    const primero = (n: string) =>
      expect(page.getByRole("button", { name: `Subir a ${n}` })).toBeDisabled();
    await primero(uno);
    // Los dos mueven a la misma persona a lugares distintos.
    for (const [salida, mover, suyo] of [
      ["Cerrar", `Subir a ${dos}`, [uno, tres, dos]],
      ["Dejar el de ahora", `Subir a ${dos}`, [dos, uno, tres]],
    ] as const) {
      poner([...suyo]);
      await page.getByRole("button", { name: mover }).click();
      await expect(contenido(page)).toBeVisible();
      await encimaYConFoco(page);
      await tarjeta(page).getByRole("button", { name: salida, exact: true }).click();
      await sinDialogos(page);
      await primero(suyo[0]);
      expect(base()).toBe(suyo.join(", "));
    }
  });
});
