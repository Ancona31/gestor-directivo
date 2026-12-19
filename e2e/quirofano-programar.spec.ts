import { randomUUID } from "node:crypto";
import { abrirPorProgramar, elegirOperacionEnLaHoja, salirDelCajon } from "./apoyo/mi-servicio";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * «Mi servicio» de Quirófano con datos reales (Q2A): el jefe programa a un paciente de Piso
 * arrastrándolo de la cola (un arrastre, la duración y «Programar»: menos de 3 toques más la
 * duración) y el paciente queda «Programado» en Piso; mover al instante con «Deshacer»; soltar donde
 * no cabe (lo dice y no mueve); un festivo no bloquea (pide confirmar); desprogramar lo regresa a
 * la cola y a su estado en Piso. El residente ve el tablero y
 * no arrastra. Datos ficticios; las fechas son de la semana siguiente (no dependen del día ni de la
 * hora en que corre).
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
  estanciaId: string;
  paciente: string;
  /** Lunes de la semana siguiente (todo lo de la prueba cae en esa semana). */
  lunes: string;
}

/** Jefe con su servicio, el quirófano de la unidad estrenado, su sala fija y un paciente listo. */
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
  const lunes = fecha(
    psql(
      `select app.hoy_de_la_unidad('${unidadId}') + (8 - extract(isodow from app.hoy_de_la_unidad('${unidadId}'))::int)`,
    ),
  );
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  const s = {
    servicioId,
    unidadId,
    residente: j.residente,
    medicos,
    sufijo: randomUUID().slice(0, 6),
  };
  const paciente = `Paciente Prueba Quirófano ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre: paciente,
    cama: "301",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(s, estanciaId);
  expect(psql(`select estado from public.estancias where id = '${uuid(estanciaId)}'`)).toBe(
    "listo_para_programar",
  );
  return { j, unidadId, salaId, estanciaId, paciente, lunes };
}

/** Capturas opcionales: CAPTURAS_DIR=<carpeta>. */
async function foto(page: Page, nombre: string) {
  const dir = process.env.CAPTURAS_DIR;
  if (!dir) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${nombre}.png` });
}

const masDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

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

const celda = (page: Page, e: Escenario, f: string, turno: string) =>
  page.locator(`[data-celda="${f}|${e.salaId}|${turno}"]`);
const tarjeta = (page: Page, e: Escenario) =>
  page.locator(".qx-cx[data-cirugia]", { hasText: e.paciente });

const programacion = (e: Escenario) =>
  psql(`select coalesce(string_agg(p.fecha || ' ' || to_char(p.inicio at time zone u.zona_horaria, 'HH24:MI')
                                   || ' ' || p.duracion_min, ','), '')
          from public.programaciones_quirofano p
          join public.cirugias c on c.id = p.cirugia_id
          join public.unidades u on u.id = p.unidad_id
         where c.estancia_id = '${uuid(e.estanciaId)}' and p.liberada_en is null`);

test.describe("Mi servicio en computadora (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("programar desde la cola, mover con «Deshacer», no cabe y festivo", async ({ page }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();

    // 1. Programar: abrir «Por programar», arrastrar el renglón a su lugar, la duración y
    //    «Programar».
    await abrirPorProgramar(page);
    const fila = page.locator(`[data-fila-cola="${e.estanciaId}"]`);
    await expect(fila).toContainText(e.paciente);
    let toques = 0;
    await arrastrar(page, fila, celda(page, e, e.lunes, "matutino"));
    toques++;
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    // 1138: el paciente aún no tiene el código de su operación: la hoja lo pide (con su
    // complemento) antes de dar fecha. Con código, la hoja es la de siempre (ver
    // quirofano-codigo-al-programar.spec.ts).
    await elegirOperacionEnLaHoja(hoja);
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "2 h", exact: true })
      .click();
    await hoja.getByRole("button", { name: "Programar", exact: true }).click();
    toques++;
    expect(toques).toBeLessThanOrEqual(3);
    await expect(hoja).toBeHidden();
    await expect(celda(page, e, e.lunes, "matutino")).toContainText(e.paciente);
    await expect(page.locator(`[data-fila-cola="${e.estanciaId}"]`)).toHaveCount(0);
    await expect.poll(() => programacion(e)).toBe(`${e.lunes} 08:00 120`);
    await foto(page, "q2a-programado-1280");
    // En Piso ya es «Programado», con su fecha.
    expect(psql(`select estado from public.estancias where id = '${uuid(e.estanciaId)}'`)).toBe(
      "programado",
    );

    // 2. Mover al instante: sin hoja; aviso con «Deshacer».
    const martes = masDias(e.lunes, 1);
    await arrastrar(page, tarjeta(page, e), celda(page, e, martes, "matutino"));
    await expect(page.getByRole("dialog", { name: "Programar" })).toHaveCount(0);
    await expect(celda(page, e, martes, "matutino")).toContainText(e.paciente);
    await expect.poll(() => programacion(e)).toBe(`${martes} 08:00 120`);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(() => programacion(e)).toBe(`${e.lunes} 08:00 120`);
    await expect(celda(page, e, e.lunes, "matutino")).toContainText(e.paciente);

    // 3. No cabe: el miércoles en la mañana ya lo ocupa otra cirugía (sembrada como dueño).
    const miercoles = masDias(e.lunes, 2);
    psql(`with pa as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
                      values ('${e.unidadId}', '${uuid(e.j.servicioId)}', app.normalizar_nss('9900000017'), '1M1990OR',
                              'Paciente Prueba Ocupa')
                      returning id),
               cx as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado)
                      select '${e.unidadId}', '${uuid(e.j.servicioId)}', pa.id, 'externa', 'programada' from pa
                      returning id)
          insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
                                                       turno, inicio, fin, cirugia_id, estado)
          select '${e.unidadId}', '${uuid(e.j.servicioId)}', s.fija_servicio_hospital_id, s.id, '${miercoles}',
                 'matutino', app.instante_en_unidad(s.unidad_id, '${miercoles}', 480),
                 app.instante_en_unidad(s.unidad_id, '${miercoles}', 840), cx.id, 'programada'
            from public.salas s, cx where s.id = '${e.salaId}'`);
    await page.reload();
    await expect(celda(page, e, miercoles, "matutino")).toContainText("Paciente Prueba Ocupa");
    // Soltar encima de la otra (E4B): no se encima; la app pregunta «Intercambiar las dos» o
    // «Recorrer las siguientes». Cancelar no cambia nada.
    await arrastrar(page, tarjeta(page, e), celda(page, e, miercoles, "matutino"));
    const ocupado = page.getByRole("alertdialog", { name: "Ese horario está ocupado" });
    await expect(ocupado).toBeVisible();
    await expect(ocupado.getByRole("button", { name: "Intercambiar las dos" })).toBeVisible();
    await expect(ocupado.getByRole("button", { name: "Recorrer las siguientes" })).toBeVisible();
    await ocupado.getByRole("button", { name: "Cancelar" }).click();
    await expect(ocupado).toHaveCount(0);
    expect(programacion(e)).toBe(`${e.lunes} 08:00 120`);

    // 4. Festivo: no bloquea; pide confirmar y mueve.
    const jueves = masDias(e.lunes, 3);
    psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
          values ('${e.unidadId}', '${uuid(e.j.servicioId)}', '${jueves}', 'Día de prueba', 'agregado')`);
    await page.reload();
    await arrastrar(page, tarjeta(page, e), celda(page, e, jueves, "matutino"));
    await expect(
      page.getByText("Es día festivo. ¿Seguro que quieres programar aquí?"),
    ).toBeVisible();
    await page
      .getByRole("alertdialog")
      .or(page.getByRole("dialog", { name: /Es día festivo/ }))
      .getByRole("button", { name: "Programar" })
      .click();
    await expect.poll(() => programacion(e)).toBe(`${jueves} 08:00 120`);
    await expect(celda(page, e, jueves, "matutino")).toContainText(e.paciente);
    await foto(page, "q2a-festivo-1280");

    // 5. Desprogramar: vuelve a la cola y en Piso deja de estar «Programado».
    await tarjeta(page, e).click();
    await page.getByRole("button", { name: "Desprogramar" }).click();
    await page
      .getByRole("alertdialog")
      .or(page.getByRole("dialog", { name: /Quitarle la fecha/ }))
      .getByRole("button", { name: "Desprogramar" })
      .click();
    await expect.poll(() => programacion(e)).toBe("");
    await expect(page.locator(`[data-fila-cola="${e.estanciaId}"]`)).toContainText(e.paciente);
    expect(psql(`select estado from public.estancias where id = '${uuid(e.estanciaId)}'`)).toBe(
      "listo_para_programar",
    );
  });

  test("el residente ve el tablero y no arrastra", async ({ page }) => {
    const e = await sembrar();
    await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    const fila = page.locator(`[data-fila-cola="${e.estanciaId}"]`);
    await expect(fila).toContainText(e.paciente);
    await arrastrar(page, fila, celda(page, e, e.lunes, "matutino"));
    await expect(page.getByRole("dialog", { name: "Programar" })).toHaveCount(0);
    expect(programacion(e)).toBe("");
    await foto(page, "q2a-residente-1280");
  });
});
