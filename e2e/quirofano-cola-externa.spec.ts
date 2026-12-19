import { randomUUID } from "node:crypto";
import { abrirPorProgramar, salirDelCajon } from "./apoyo/mi-servicio";
import { expect, test, type Locator, type Page } from "@playwright/test";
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

/**
 * Integración de la tercera tanda (I3): la cola de consulta externa de «Mi servicio» con datos
 * reales. El médico de base manda una solicitud (Q2B, `app.fn_solicitar_externa` con su sesión);
 * el tablero del jefe, ya abierto, la recibe solo (en vivo: disparador y huella de 0904); el jefe
 * la programa arrastrándola (Q2A); sale de la cola y «Mis solicitudes» del médico muestra la
 * fecha. Datos ficticios; las fechas son de la semana siguiente (no dependen del día ni de la hora).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  unidadId: string;
  salaId: string;
  hoy: string;
  /** Lunes de la semana siguiente. */
  lunes: string;
}

/** Jefe con su servicio, el quirófano de la unidad estrenado y su sala fija (como Q2A). */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const salaId = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(
    psql(
      `select app.hoy_de_la_unidad('${unidadId}') + (8 - extract(isodow from app.hoy_de_la_unidad('${unidadId}'))::int)`,
    ),
  );
  return { j, unidadId, salaId, hoy, lunes };
}

const menosDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** NSS ficticio válido de 10 dígitos (prefijo 99). */
const nssFicticio = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const centro = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 30) };
};

async function arrastrar(page: Page, desde: Locator, hasta: Locator) {
  await desde.scrollIntoViewIfNeeded();
  const a = await centro(desde);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 12, a.y + 8, { steps: 3 });
  await salirDelCajon(page, desde, a.y);
  await hasta.scrollIntoViewIfNeeded().catch(() => {});
  const b = await centro(hasta);
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
}

test.describe("Cola de consulta externa en «Mi servicio» (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("solicitud enviada → aparece sola en la cola → se programa → «Mis solicitudes» muestra la fecha", async ({
    page,
    browser,
  }) => {
    const e = await sembrar();
    const medico = e.j.medicos[0];
    const paciente = `Paciente Prueba Externa ${randomUUID().slice(0, 6)}`;

    // El jefe ya tiene abierto su tablero, en la pestaña «Externa» (vacía).
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await abrirPorProgramar(page);
    const cola = page.getByRole("group", { name: "Cola" });
    await cola.getByRole("button", { name: /^Externa/ }).click();
    await expect(cola.getByRole("button", { name: /^Externa/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("[data-cola-lista=externa] [data-fila-cola]")).toHaveCount(0);

    // El médico de base la manda con su sesión (la función de Q2B; la pantalla la prueba Q2B).
    const cliente = await dispositivoDe(e.j.servicioId, medico);
    const { data: solicitud, error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: { nss: nssFicticio(), agregado: "1M1985OR", nombre: paciente, edad: 41 },
      p_cirugia: {
        diagnostico_cie10: "S52.3",
        diagnostico_texto: "Fractura de radio derecho",
        procedimiento_cie9: "79.32",
        procedimiento_texto: "RAFI de radio",
        prioritaria: true,
        ruta: "ambulatoria",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: menosDias(e.hoy, 20) },
        vpo: { ok: true, fecha: menosDias(e.hoy, 30) },
        vpa: { ok: true, fecha: menosDias(e.hoy, 10) },
      },
      p_incapacidad: { tiene: false },
      p_material: { requiere: false },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const cirugiaId = uuid(
      psql(
        `select cirugia_id from public.solicitudes_externa where id = '${uuid(String(solicitud))}'`,
      ),
    );

    // Llega sola al tablero abierto (sin recargar): en vivo o, sin canal, el sondeo de la huella.
    const fila = page.locator(`[data-fila-cola="${cirugiaId}"]`);
    await expect(fila).toContainText(paciente, { timeout: 30_000 });

    // El jefe la programa arrastrándola: la duración y «Programar».
    await arrastrar(page, fila, page.locator(`[data-celda="${e.lunes}|${e.salaId}|matutino"]`));
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "2 h", exact: true })
      .click();
    await hoja.getByRole("button", { name: "Programar", exact: true }).click();
    await expect(hoja).toBeHidden();
    await expect(page.locator(`[data-celda="${e.lunes}|${e.salaId}|matutino"]`)).toContainText(
      paciente,
    );
    // Sale de la cola.
    await expect(page.locator(`[data-fila-cola="${cirugiaId}"]`)).toHaveCount(0);
    await expect
      .poll(() =>
        psql(`select c.estado || '|' || p.fecha || '|' || p.turno
                from public.cirugias c
                join public.programaciones_quirofano p on p.cirugia_id = c.id and p.liberada_en is null
               where c.id = '${cirugiaId}'`),
      )
      .toBe(`programada|${e.lunes}|matutino`);

    // El médico ve la fecha en «Mis solicitudes».
    const contexto = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const suya = await contexto.newPage();
    await suya.goto(`/e/${await crearEnlacePersona(e.j.servicioId, medico)}`);
    await expect(suya).toHaveURL(/\/hoy$/);
    await suya.goto("/quirofano");
    await suya
      .getByRole("navigation", { name: "Secciones" })
      .getByRole("link", { name: "Mis solicitudes" })
      .click();
    await expect(suya).toHaveURL(/\/quirofano\/mis-solicitudes$/);
    const lista = suya.locator("[data-mis-solicitudes]");
    await expect(lista).toContainText(paciente);
    await expect(lista).toContainText(/Programada para el .+, turno matutino, 08:00/);
    await contexto.close();
  });
});
