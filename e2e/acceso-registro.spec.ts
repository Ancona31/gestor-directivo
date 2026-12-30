import { expect, test, type Page } from "@playwright/test";
import {
  abrirHospital,
  elegirNombre,
  equipoNuevo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import { darFoto } from "./apoyo/mi-acceso";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Registro con un enlace o un QR y bandeja de autorización (1003–1004; maqueta
// acceso-registro.html): el jefe ve su enlace → una persona se registra como residente con su
// PIN → el jefe la ve en el tablero y la autoriza con un toque → la persona entra con nombre + PIN
// en un equipo nuevo. Y «No autorizar». Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1280, height: 900 } });

const PIN = "604827";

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

/** El código del enlace que la jefatura ve en Accesos (se lee de la pantalla, no de la base). */
async function enlaceDeAccesos(page: Page): Promise<string> {
  await page.goto("/jefatura/accesos");
  const enlace = page.locator("[data-invitar] [data-enlace-invitacion]");
  await expect(enlace).toBeVisible();
  const texto = (await enlace.innerText()).replace(/\s+/g, "");
  const codigo = texto.match(/r\/([a-z0-9-]+)$/)?.[1];
  if (!codigo) throw new Error(`Enlace sin código: ${texto}`);
  await expect(page.getByRole("switch", { name: "Recibir solicitudes" })).toBeChecked();
  return codigo;
}

const matriculaNueva = () => String(Math.floor(Math.random() * 9e9) + 1e9);

/** La persona abre el enlace, llena el formulario y crea su PIN (3 toques + nombre + PIN ×2). */
async function pedirAcceso(
  page: Page,
  codigo: string,
  nombre: string,
  categoria: { residente: string; rotante?: boolean } | "base",
  matricula = matriculaNueva(),
) {
  await page.goto(`/r/${codigo}`);
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByRole("heading", { name: "Pide tu acceso" })).toBeVisible();
  // Nunca dice el código en la barra.
  expect(page.url()).not.toContain(codigo);
  await page.getByLabel("Nombre completo").fill(nombre);
  if (categoria === "base") {
    await page.getByRole("radio", { name: /^Médico de base de/ }).click();
    // Sin su matrícula no se sigue.
    await page.getByLabel("Tu matrícula").fill("1234");
    await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await page.getByLabel("Tu matrícula").fill(matricula);
    if (process.env.CAPTURAS)
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `${process.env.CAPTURAS}/registro-${width}.png` });
      }
  } else {
    await page.getByRole("radio", { name: /^Residente/ }).click();
    if (categoria.rotante)
      await page
        .locator("label")
        .filter({ hasText: /^Rotante$/ })
        .click();
    // Sin grado no se sigue, tampoco un rotante.
    await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await page.getByRole("button", { name: categoria.residente, exact: true }).click();
  }
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: /^Crea tu PIN,/ })).toBeVisible();
  await expect(page.getByText("PIN nuevo", { exact: true })).toBeVisible();
  await escribirPin(page, PIN);
  await expect(page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(page, PIN);
  await expect(page.getByRole("heading", { name: "Tu solicitud está con Jefatura" })).toBeVisible();
}

function estadoDe(nombre: string): string {
  return psql(`select coalesce(max(estado), '') from privado.solicitudes_acceso
                where nombre = '${nombre.replace(/'/g, "''")}'`);
}

test("enlace → registro con PIN → aviso del tablero → autorizar → entra con nombre + PIN", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nombre = `Mariana Euán Pech ${sufijo}`;
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);
  // Sin nadie esperando, la bandeja no se muestra.
  await expect(page.locator("[data-bandeja-solicitudes]")).toHaveCount(0);

  // La persona, en su teléfono.
  const telefono = await equipoNuevo(browser);
  await pedirAcceso(telefono.page, codigo, nombre, { residente: "R2" });
  expect(estadoDe(nombre)).toBe("pendiente");
  // Su PIN pendiente no entra a nada: no hay persona con ese nombre todavía.
  expect(psql(`select count(*) from public.personal where nombre_completo = '${nombre}'`)).toBe(
    "0",
  );

  // El jefe: el aviso en el tablero y «Revisar» (1 toque) lleva a la bandeja.
  await page.goto("/jefatura");
  const aviso = page.locator('[data-decision="solicitudes"]');
  await expect(aviso).toContainText(`${nombre} espera tu autorización`);
  await expect(aviso).toContainText("Residente R2");
  await aviso.getByRole("link", { name: "Revisar" }).click();
  // Lleva a Configuración › Personas y acceso › Solicitudes (entrega 2A).
  await expect(page).toHaveURL(/\/configuracion\/personas$/);
  const bandeja = page.locator("[data-bandeja-solicitudes]");
  await expect(bandeja.getByText(nombre)).toBeVisible();
  // «Asignar después» (1 toque) autoriza sin guardia; 5 s para deshacer y se manda.
  await bandeja
    .getByRole("button", { name: `Asignar después la guardia de ${nombre} y autorizar` })
    .click();
  await expect(
    page.getByText(`${nombre}: acceso autorizado; queda sin guardia`, { exact: true }),
  ).toBeVisible();
  await expect.poll(() => estadoDe(nombre), { timeout: 15_000 }).toBe("autorizada");
  await page.reload();
  await expect(page.getByText("Nadie espera autorización")).toBeVisible();
  // Ya está entre los residentes (y en Jefatura › Accesos, como siempre).
  await page.goto("/configuracion/personas/residentes");
  await expect(page.locator("[data-persona]").filter({ hasText: nombre })).toBeVisible();
  await page.goto("/jefatura/accesos");
  await expect(page.locator("[data-bandeja-solicitudes]")).toHaveCount(0);
  await expect(page.locator("[data-persona]").filter({ hasText: nombre })).toBeVisible();

  // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  const persona = psql(`select id from public.personal where nombre_completo = '${nombre}'`);
  darFoto(persona);

  // En su teléfono, al volver a abrir el enlace: «Ya tienes acceso».
  await telefono.page.goto(`/r/${codigo}`);
  await expect(
    telefono.page.getByRole("heading", { name: "Ya tienes acceso, Mariana" }),
  ).toBeVisible();
  await telefono.contexto.close();

  // En un equipo nuevo, por el flujo de siempre: dirección del hospital, su nombre y su PIN.
  const otro = await equipoNuevo(browser);
  await abrirHospital(otro.page, hospital);
  await elegirNombre(otro.page, nombre, "Mariana Euán");
  await escribirPin(otro.page, PIN);
  await expect(otro.page.getByRole("heading", { name: "Listo" })).toBeVisible();
  await otro.page.getByRole("button", { name: "Empezar" }).click();
  await expect(otro.page).toHaveURL(/\/hoy$/);
  await otro.contexto.close();
});

test("rotante: dice su grado; Jefatura lo corrige, pone su periodo y su guardia, y se ve cuándo entra", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nombre = `Emilio Tun Cauich ${sufijo}`;
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);
  const telefono = await equipoNuevo(browser);
  await pedirAcceso(telefono.page, codigo, nombre, { residente: "R5", rotante: true });
  await expect(telefono.page.getByText(/Residente rotante R5/)).toBeVisible();
  await telefono.contexto.close();

  await page.goto("/configuracion/personas");
  const renglon = page.locator("[data-solicitud]").filter({ hasText: nombre });
  const enA = renglon.getByRole("button", { name: `A: autorizar a ${nombre} en esta guardia` });
  // Sin su último día no se autoriza; con el periodo al revés, tampoco, y se dice.
  await expect(enA).toBeDisabled();
  const dia = (n: number) =>
    psql(
      `select ((now() at time zone app.zona_horaria_servicio('${j.servicioId}'))::date + ${n})::text`,
    );
  await expect(renglon.getByLabel("Rota del")).toHaveValue(dia(0));
  await renglon.getByLabel("Rota del").fill(dia(10));
  await renglon.getByLabel("Último día de su rotación").fill(dia(5));
  await expect(renglon.getByText("El último día va después del primero.")).toBeVisible();
  await expect(enA).toBeDisabled();
  await renglon.getByLabel("Último día de su rotación").fill(dia(40));
  // El grado llega puesto y se corrige tocándolo.
  await renglon.getByRole("button", { name: `Grado de ${nombre}: R5. Cambiar` }).click();
  await page.getByRole("menuitem", { name: "R4" }).click();
  if (process.env.CAPTURAS)
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: `${process.env.CAPTURAS}/rotante-${width}.png` });
    }
  await enA.click();
  await expect.poll(() => estadoDe(nombre), { timeout: 15_000 }).toBe("autorizada");
  expect(
    psql(`select concat_ws(' ', r.grado, r.rotante, r.inicio_rotacion, r.fin_rotacion, g.nombre, a.desde)
            from public.personal p join public.residentes r on r.personal_id = p.id
            join public.guardia_asignaciones a on a.residente_id = p.id and a.anulado_en is null
            join public.guardias g on g.id = a.guardia_id where p.nombre_completo = '${nombre}'`),
  ).toBe(`R4 t ${dia(10)} ${dia(40)} A ${dia(10)}`);
  // En la lista no sale «Sin guardia»: dice cuándo entra.
  await page.goto("/configuracion/personas/residentes");
  await expect(page.locator("[data-persona]").filter({ hasText: nombre })).toContainText(
    /R4 · Entra a la A el .* a las 07:00/,
  );
});

test("«No autorizar»: la persona lo ve al volver y su PIN se borra", async ({ page, browser }) => {
  const j = await sembrarJefatura();
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nombre = `Jorge Canché Dzul ${sufijo}`;
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);

  const telefono = await equipoNuevo(browser);
  await pedirAcceso(telefono.page, codigo, nombre, "base");

  // Accesos ya estaba abierta: se vuelve a leer.
  await page.reload();
  const bandeja = page.locator("[data-bandeja-solicitudes]");
  const renglon = bandeja.locator("[data-solicitud]").filter({ hasText: nombre });
  await expect(renglon).toContainText("Médico de base de");
  await renglon.getByRole("button", { name: "No autorizar" }).click();
  await expect.poll(() => estadoDe(nombre), { timeout: 15_000 }).toBe("rechazada");
  expect(
    psql(
      `select (pin_hash is null)::text from privado.solicitudes_acceso where nombre = '${nombre}'`,
    ),
  ).toBe("true");
  expect(psql(`select count(*) from public.personal where nombre_completo = '${nombre}'`)).toBe(
    "0",
  );

  await telefono.page.goto(`/r/${codigo}`);
  await expect(
    telefono.page.getByRole("heading", { name: "Jefatura no autorizó esta solicitud" }),
  ).toBeVisible();
  await telefono.contexto.close();
});

test("médico de base: su matrícula es obligatoria, entra con ella y la de alguien que ya está no se autoriza", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const sufijo = j.jefe.split(" ").at(-1)!;
  const [nueva, repetida] = [`Úrsula Quintal Baas ${sufijo}`, `Hilario Zetina Mex ${sufijo}`];
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);
  const matricula = matriculaNueva();
  const [suya, dueno] =
    psql(`select m.matricula || '|' || p.nombre_completo from public.medicos_base m
    join public.personal p on p.id = m.personal_id where m.servicio_id = '${j.servicioId}' and p.activo limit 1`).split(
      "|",
    ) as [string, string];
  for (const [n, m] of [
    [nueva, matricula],
    [repetida, suya],
  ] as const) {
    const t = await equipoNuevo(browser);
    // A quien se registra no se le dice que ya es de alguien.
    await pedirAcceso(t.page, codigo, n, "base", m);
    await t.contexto.close();
  }

  await page.goto("/configuracion/personas");
  const bandeja = page.locator("[data-bandeja-solicitudes]");
  const de = (n: string) => bandeja.locator("[data-solicitud]").filter({ hasText: n });
  await expect(de(nueva)).toContainText(`matrícula ${matricula}`);
  await expect(de(repetida)).toContainText(`Tiene la matrícula de ${dueno}`);
  await expect(
    de(repetida).getByRole("button", { name: `Autorizar a ${repetida}` }),
  ).toBeDisabled();
  if (process.env.CAPTURAS)
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 860 });
      await page.screenshot({ path: `${process.env.CAPTURAS}/bandeja-${width}.png` });
    }
  await de(nueva)
    .getByRole("button", { name: `Autorizar a ${nueva}` })
    .click();
  await expect.poll(() => estadoDe(nueva), { timeout: 15_000 }).toBe("autorizada");
  expect(
    psql(`select m.matricula from public.medicos_base m join public.personal p on p.id = m.personal_id
           where p.nombre_completo = '${nueva}'`),
  ).toBe(matricula);
  expect(estadoDe(repetida)).toBe("pendiente");
});

test("colegiada: médico de otro servicio elige su servicio de la lista, el jefe lo autoriza y entra a la colegiada", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nombre = `Andrea Poot Chan ${sufijo}`;
  // La colegiada del hospital (anfitrión: este servicio) y dos servicios del hospital (Quirófano):
  // uno que opera y uno que solo asiste. Sembrados para la prueba.
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
          select unidad_id, id from public.servicios where id = '${j.servicioId}';
        insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera)
          select unidad_id, id, 'Anestesiología E2E', 'ZAE', 1, true from public.servicios where id = '${j.servicioId}'
          union all
          select unidad_id, id, 'CEyE E2E', 'ZCE', 2, false from public.servicios where id = '${j.servicioId}'`);
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);

  const telefono = await equipoNuevo(browser);
  const t = telefono.page;
  await t.goto(`/r/${codigo}`);
  await expect(t.getByRole("heading", { name: "Pide tu acceso" })).toBeVisible();
  await t.getByLabel("Nombre completo").fill(nombre);
  await t.getByRole("radio", { name: /^Médico de otra especialidad/ }).click();
  // Lista cerrada de un toque: al médico solo los servicios que operan.
  await expect(t.getByRole("radio", { name: "CEyE E2E" })).toHaveCount(0);
  await t.getByRole("radio", { name: "Anestesiología E2E" }).click();
  await t.getByRole("button", { name: "Continuar" }).click();
  await expect(t.getByText("Médico · Anestesiología E2E · Colegiada")).toBeVisible();
  await escribirPin(t, PIN);
  await expect(t.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(t, PIN);
  await expect(t.getByRole("heading", { name: "Tu solicitud está con Jefatura" })).toBeVisible();

  // El jefe: en su bandeja, con el filtro «Colegiada».
  await page.goto("/configuracion/personas");
  const bandeja = page.locator("[data-bandeja-solicitudes]");
  await bandeja
    .locator("label")
    .filter({ hasText: /^Colegiada$/ })
    .click();
  await expect(bandeja.getByRole("radio", { name: "Colegiada" })).toBeChecked();
  const renglon = bandeja.locator("[data-solicitud]").filter({ hasText: nombre });
  await expect(renglon).toContainText("Médico · Anestesiología E2E");
  await renglon.getByRole("button", { name: `Autorizar a ${nombre}` }).click();
  await expect.poll(() => estadoDe(nombre), { timeout: 15_000 }).toBe("autorizada");
  // En la colegiada del hospital, con su ficha de Quirófano.
  expect(
    psql(`select p.tipo || ':' || (f.servicio_hospital_id is not null)
            from public.personal p join public.colegiada_personas f on f.personal_id = p.id
           where p.nombre_completo = '${nombre}'`),
  ).toBe("colegiada_medico:true");

  // En su teléfono: «Ya tienes acceso», su PIN y cae en la colegiada (nunca en Piso).
  await t.goto(`/r/${codigo}`);
  await expect(t.getByRole("heading", { name: "Ya tienes acceso, Andrea" })).toBeVisible();
  await escribirPin(t, PIN);
  await expect(t.getByRole("heading", { name: "Listo" })).toBeVisible();
  await t.getByRole("button", { name: "Empezar" }).click();
  await expect(t).toHaveURL(/\/colegiada/);
  await telefono.contexto.close();
});

test("colegiada: «Autorizar a todos» deja esperando la que va por separado, y esa se autoriza sola", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
          select unidad_id, id from public.servicios where id = '${j.servicioId}';
        insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera)
          select unidad_id, id, 'Anestesiología E2E', 'ZAE', 1, true from public.servicios where id = '${j.servicioId}'`);
  await entrarJefe(page, j);
  await enlaceDeAccesos(page);
  const sufijo = j.jefe.split(" ").at(-1)!;
  const aparte = `${j.medicos[0]} Bis`;
  const nombres = [aparte, `Úrsula Quintal Baas ${sufijo}`, `Hilario Zetina Mex ${sufijo}`];
  psql(`insert into privado.solicitudes_acceso
          (id, unidad_id, servicio_id, invitacion_id, nombre, nombre_buscable, categoria, equipo, servicio_hospital_id)
        select gen_random_uuid(), i.unidad_id, i.servicio_id, i.id, n, app.nombre_normalizado(n), 'colegiada_medico', sha256(convert_to(n, 'UTF8')),
               (select h.id from public.servicios_hospital h where h.servicio_id = i.servicio_id limit 1)
          from privado.invitaciones_registro i, unnest(array[${nombres.map((n) => `'${n}'`).join(", ")}]) n
         where i.servicio_id = '${j.servicioId}'`);

  await page.goto("/colegiada/personas");
  const bandeja = page.locator("[data-bandeja-colegiada]");
  const suya = bandeja.locator("[data-solicitud]").filter({ hasText: aparte });
  await expect(suya).toContainText("Revísala por separado");
  await expect(bandeja.getByText("Se parece a")).toHaveCount(0);
  await expect(bandeja.getByText("Revísala por separado")).toHaveCount(1);

  await bandeja.getByRole("button", { name: "Autorizar a todos (2)" }).click();
  const alerta = page.getByRole("alertdialog");
  await expect(alerta).toContainText(`${aparte} no se incluye: revísala por separado.`);
  await alerta.getByRole("button", { name: "Autorizar", exact: true }).click();
  await expect.poll(() => estadoDe(nombres[1]!), { timeout: 15_000 }).toBe("autorizada");
  expect(estadoDe(nombres[2]!)).toBe("autorizada");
  expect(estadoDe(aparte)).toBe("pendiente");

  await suya.getByRole("button", { name: `Autorizar a ${aparte}` }).click();
  await expect.poll(() => estadoDe(aparte), { timeout: 15_000 }).toBe("autorizada");
});
