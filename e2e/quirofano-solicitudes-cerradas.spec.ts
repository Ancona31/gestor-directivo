import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * Quirófano › Solicitudes (Ángel, 23-dic; 1298): las abiertas se ven siempre y las cerradas, de los
 * últimos 3 meses, con «Ver más». Nada queda incompleto sin decirlo: el pie dice qué se ve y cuántas
 * faltan, la cuenta es sobre todas y el buscador encuentra también las viejas. Datos ficticios; no
 * depende del día ni de la hora.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const nssFicticio = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

/** Con los disparadores apagados: en la app, las fechas de una solicitud no se reescriben. */
const sinDisparadores = (sql: string) => {
  const tablas = ["solicitudes_externa", "cirugias", "pacientes"];
  psql(`begin;
        ${tablas.map((t) => `alter table public.${t} disable trigger user;`).join("\n")}
        ${sql}
        ${tablas.map((t) => `alter table public.${t} enable trigger user;`).join("\n")}
        commit;`);
};

interface Sembrado {
  j: Jefatura;
  /** Cirugía de cada nombre. */
  cirugias: Record<string, string>;
}

const NOMBRES = {
  abiertaVieja: "Abierta De Hace Un Año",
  abierta: "Abierta De Hoy",
  reciente: "Cerrada De Hoy",
  cuatro: "Benítez Ñúñez De Hace Cuatro Meses",
  catorce: "Cerrada De Hace Catorce Meses",
} as const;

async function sembrar(): Promise<Sembrado> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  const hoy = psql(`select app.hoy_de_la_unidad('${unidadId}')`);
  const medico = await dispositivoDe(servicioId, j.medicos[0]);
  const cirugias: Record<string, string> = {};
  for (const nombre of Object.values(NOMBRES)) {
    const { error } = await medico.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: {
        nss: nssFicticio(),
        agregado: "2F1963OR",
        nombre,
        edad: 50,
        telefono: "9990000001",
      },
      p_cirugia: {
        diagnostico_cie10: "M17.1",
        diagnostico_texto: "Gonartrosis derecha con dolor",
        procedimiento_cie9: "81.54",
        procedimiento_texto: "Reemplazo de rodilla derecha",
        lado: "derecho",
        prioritaria: false,
        ruta: "con_ingreso",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: hoy },
        vpo: { ok: true, fecha: hoy },
        vpa: { ok: true, fecha: hoy },
      },
      p_incapacidad: { tiene: false },
      p_material: { requiere: false },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const id = uuid(
      psql(`select c.id from public.cirugias c join public.pacientes pa on pa.id = c.paciente_id
             where c.servicio_id = '${servicioId}' and pa.nombre_completo = '${nombre}'`),
    );
    cirugias[nombre] = id;
    if (!nombre.startsWith("Abierta")) {
      const r = await medico
        .schema("app")
        .rpc("fn_retirar_externa", { p_cirugia: id, p_motivo: "Mejoró sin cirugía" });
      expect(r.error).toBeNull();
    }
  }
  sinDisparadores(`
    update public.solicitudes_externa
       set enviada_el = enviada_el - 365, declarado_en = declarado_en - interval '365 days'
     where cirugia_id = '${cirugias[NOMBRES.abiertaVieja]}';
    update public.solicitudes_externa
       set enviada_el = enviada_el - 500, declarado_en = declarado_en - interval '500 days',
           retirada_en = retirada_en - interval '4 months'
     where cirugia_id = '${cirugias[NOMBRES.cuatro]}';
    update public.solicitudes_externa
       set enviada_el = enviada_el - 500, declarado_en = declarado_en - interval '500 days',
           retirada_en = retirada_en - interval '14 months'
     where cirugia_id = '${cirugias[NOMBRES.catorce]}';`);
  return { j, cirugias };
}

/** `n` copias de una cerrada, con otro paciente, cerradas desde `hace` para atrás. */
function clonarCerrada(cirugia: string, n: number, nombre: string, hace: string) {
  const desde = Number(nssFicticio()) - 1_000_000_000;
  sinDisparadores(`
    create temp table copias on commit drop as
      select i, gen_random_uuid() as pa, gen_random_uuid() as cx from generate_series(1, ${n}) i;
    insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
      select k.pa, p.unidad_id, p.servicio_id, (${desde} + k.i)::text, p.agregado, '${nombre} ' || k.i
        from copias k, public.cirugias c join public.pacientes p on p.id = c.paciente_id
       where c.id = '${uuid(cirugia)}';
    insert into public.cirugias
      select (jsonb_populate_record(c, jsonb_build_object('id', k.cx, 'paciente_id', k.pa, 'codigo_qr',
               replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))).*
        from copias k, public.cirugias c where c.id = '${cirugia}';
    insert into public.solicitudes_externa
      select (jsonb_populate_record(s, jsonb_build_object('id', gen_random_uuid(), 'cirugia_id', k.cx,
               'clave_idempotencia', gen_random_uuid(),
               'retirada_en', now() - interval '${hace}' - k.i * interval '1 hour'))).*
        from copias k, public.solicitudes_externa s where s.cirugia_id = '${cirugia}';`);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const filas = (page: Page) => page.locator("[data-tabla] tbody tr[data-solicitud]");
const tarjetas = (page: Page) => page.locator("[data-tarjetas] [data-solicitud]");
const pie = (page: Page) => page.locator("[data-pie-cerradas]");

test("las abiertas siempre, las cerradas de 3 meses, «Ver más» y el buscador", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const d = await sembrar();
  await entrarJefe(page, d.j);
  await page.goto("/quirofano/solicitudes");
  await expect(filas(page)).toHaveCount(3);
  const fila = (nombre: string) => filas(page).filter({ hasText: nombre });
  await expect(fila(NOMBRES.abiertaVieja)).toBeVisible();
  await expect(fila(NOMBRES.reciente)).toBeVisible();
  await expect(fila(NOMBRES.cuatro)).toHaveCount(0);
  await expect(pie(page)).toContainText("Cerradas: últimos 3 meses. Faltan 2 anteriores.");
  // La cuenta es sobre todas, también las que faltan.
  await expect(page.locator("[data-cuenta]")).toHaveText("3 de 5");

  // El buscador encuentra las que no se han cargado, sin acentos, y lo dice.
  await page.locator("[data-buscador]").fill("benitez nun");
  await expect(fila(NOMBRES.cuatro)).toBeVisible();
  await expect(filas(page)).toHaveCount(1);
  await expect(pie(page)).toHaveText("La búsqueda incluye todas las cerradas.");
  // Su detalle abre como el de cualquiera.
  await fila(NOMBRES.cuatro).click();
  const detalle = page.locator("[data-detalle]");
  await expect(detalle.getByRole("heading", { name: NOMBRES.cuatro })).toBeVisible();
  await detalle.getByRole("button", { name: "Cerrar" }).click();
  await page.getByRole("button", { name: "Borrar búsqueda" }).click();
  await expect(filas(page)).toHaveCount(3);

  // «Ver más»: el tramo que sigue, sin recargar la página ni perder el filtro.
  await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1));
  await page.locator("[data-filtros] [data-filtro-estado]").selectOption("retirada");
  await expect(filas(page)).toHaveCount(1);
  await pie(page).getByRole("button", { name: "Ver más" }).click();
  await expect(fila(NOMBRES.cuatro)).toBeVisible();
  await expect(filas(page)).toHaveCount(2);
  await expect(pie(page)).toContainText("Cerradas: últimos 6 meses. Falta 1 anterior.");
  await expect(page.locator("[data-cuenta]")).toHaveText("2 de 5");
  // De 6 a 12 meses no hay ninguna: llega directo a la de 14.
  await pie(page).getByRole("button", { name: "Ver más" }).click();
  await expect(fila(NOMBRES.catorce)).toBeVisible();
  await expect(pie(page)).toHaveText("Cerradas: todas.");
  expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1);
});

test("si «Ver más» o el buscador fallan, se dice y se puede reintentar", async ({ page }) => {
  const d = await sembrar();
  await entrarJefe(page, d.j);
  await page.goto("/quirofano/solicitudes");
  await expect(filas(page)).toHaveCount(3);
  const cortar = async () =>
    page.route("**/quirofano/solicitudes", (ruta) =>
      ruta.request().method() === "POST" ? ruta.abort() : ruta.continue(),
    );
  await cortar();
  await pie(page).getByRole("button", { name: "Ver más" }).click();
  await expect(pie(page)).toContainText("No se pudieron traer más.");
  await page.locator("[data-buscador]").fill("benitez");
  await expect(pie(page)).toContainText("No se pudo buscar en las cerradas anteriores.");
  await page.unroute("**/quirofano/solicitudes");
  await pie(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(filas(page).filter({ hasText: NOMBRES.cuatro })).toBeVisible();
});

test("mil cerradas viejas: la carga inicial pesa lo mismo", async ({ page }) => {
  const d = await sembrar();
  await entrarJefe(page, d.j);
  const peso = async () => {
    const r = await page.request.get("/quirofano/solicitudes");
    expect(r.ok()).toBe(true);
    const html = await r.text();
    expect(html).toContain(NOMBRES.abiertaVieja);
    return Buffer.byteLength(html);
  };
  const antes = await peso();
  clonarCerrada(d.cirugias[NOMBRES.catorce], 1000, "Paciente Ficticio Antiguo", "14 months");
  const despues = await peso();
  console.log(`peso inicial: ${antes} bytes; con 1000 cerradas viejas: ${despues} bytes`);
  expect(despues).toBeLessThan(antes * 1.02);
  await page.goto("/quirofano/solicitudes");
  await expect(pie(page)).toContainText("Faltan 1,002 anteriores.");
  // El buscador avisa cuando coinciden más de las que trae.
  await page.locator("[data-buscador]").fill("ficticio antiguo");
  await expect(pie(page)).toHaveText(
    "Coinciden 1,000 cerradas anteriores; se ven las 50 más recientes.",
  );
  await expect(filas(page)).toHaveCount(50);
});

test("quien no es jefatura no llega", async ({ page }) => {
  const d = await sembrar();
  await quitarSesion(page);
  const { crearEnlacePersona } = await import("./apoyo/supabase");
  await page.goto(`/e/${await crearEnlacePersona(d.j.servicioId, d.j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/solicitudes");
  await expect(page).toHaveURL(/\/quirofano$/);
});

for (const tamano of [
  { nombre: "computadora", viewport: { width: 1440, height: 900 }, movil: false },
  { nombre: "plegable", viewport: { width: 720, height: 780 }, movil: true },
  { nombre: "teléfono", viewport: { width: 390, height: 844 }, movil: true },
] as const) {
  test.describe(tamano.nombre, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use(
      tamano.movil
        ? { userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: tamano.viewport }
        : { viewport: tamano.viewport },
    );

    test("«Ver más» no pierde el lugar y nada se recorta, claro y oscuro", async ({ page }) => {
      const angosto = tamano.viewport.width < 640;
      const d = await sembrar();
      // Listas largas antes y después de «Ver más», para que haya de qué desplazarse.
      clonarCerrada(d.cirugias[NOMBRES.reciente], 40, "Paciente Ficticio Reciente", "1 day");
      clonarCerrada(d.cirugias[NOMBRES.cuatro], 40, "Paciente Ficticio De Antes", "4 months");
      await entrarJefe(page, d.j);
      await page.goto("/quirofano/solicitudes");
      const lista = angosto ? tarjetas(page) : filas(page);
      await expect(lista.first()).toBeVisible();
      await expect(lista).toHaveCount(43);
      await expect(pie(page)).toContainText("Cerradas: últimos 3 meses. Faltan 42 anteriores.");

      // Al final de la lista, con el pie a la vista.
      const boton = pie(page).getByRole("button", { name: "Ver más" });
      await expect(boton).toBeVisible();
      await lista.last().scrollIntoViewIfNeeded();
      await boton.scrollIntoViewIfNeeded();
      await expect(lista.last()).toBeInViewport();
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(300);
        expect(await colisiones(page)).toEqual([]);
        const m = await pie(page).evaluate((el) => {
          const c = el.getBoundingClientRect();
          return {
            dentro: c.left >= 0 && c.right <= window.innerWidth,
            sinRecorte:
              el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
            pagina: document.documentElement.scrollWidth <= window.innerWidth + 1,
          };
        });
        expect(m).toEqual({ dentro: true, sinRecorte: true, pagina: true });
        if (process.env.CAPTURAS)
          await page.screenshot({ path: `${process.env.CAPTURAS}/${tamano.nombre}-${tema}.png` });
      }

      // La primera fila a la vista sigue a la misma altura al traer más.
      const primera = await lista.evaluateAll((els) => {
        const tope =
          (els[0].closest("table")?.querySelector("thead th")?.getBoundingClientRect().bottom ??
            0) + 1;
        const el = els.find((x) => x.getBoundingClientRect().bottom > tope)!;
        return { id: el.getAttribute("data-solicitud")!, y: el.getBoundingClientRect().top };
      });
      await boton.click();
      await expect(lista).toHaveCount(84);
      await page.waitForTimeout(300);
      const y = await lista
        .and(page.locator(`[data-solicitud="${primera.id}"]`))
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(Math.abs(y - primera.y)).toBeLessThan(3);
      expect(await colisiones(page)).toEqual([]);
    });
  });
}
