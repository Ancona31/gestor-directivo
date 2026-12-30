import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  abrirCola,
  capturar,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Egresar a un paciente con cirugía programada (1424), con la programación del día ya liberada. Piso
 * todavía no llama estas piezas: aquí se guarda el egreso y se llama la pieza, juntos, como hará Piso.
 *  1. Sin recargar: el espacio queda libre en «Mi servicio» y en la mesa; la oficial lo marca; en el
 *     enlace público «ya no va», sin decir por qué; y al jefe le llega el aviso.
 *  2. Otra persona programa en ese lugar: el aviso deja de decir que está libre.
 *  3. Al deshacer: esa se queda y la nuestra pasa a «Por programar»; la de la colegiada, cuyo lugar
 *     siguió libre, regresa.
 * A la vez, en otra pestaña: una que ya estaba suspendida sale de «Suspendidas» al egresar, sin aviso
 * al jefe, y vuelve al deshacer.
 * MS_CAPTURAS=<carpeta> guarda las pantallas. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
test.beforeAll(() => conRelojDeLaOficial());
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Tres internados: el martes, uno en la Sala 2 (propia) y otro en la Sala 3 (colegiada); el miércoles, otro. */
async function programados(e: Escenario) {
  const medicos = await Promise.all(
    e.j.medicos.map(async (nombre) => ({ id: await idDe(e.servicioId, nombre), nombre })),
  );
  const s = {
    servicioId: e.servicioId,
    unidadId: e.unidadId,
    residente: e.j.residente,
    medicos,
    sufijo: randomBytes(3).toString("hex"),
  };
  const uno = async (
    nombre: string,
    cama: string,
    sala: string,
    espacio: number,
    min: number,
    d = 1,
  ) => {
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama,
      protocolo: true,
      ingresoHaceHoras: 30,
    });
    await completarProtocolo(s, estanciaId);
    const cx = uuid(
      psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen,
              procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto, cirujano_id)
            select unidad_id, servicio_id, paciente_id, id, 'piso', '79.36', 'Placa de tobillo', 'S82.6',
                   'Fractura de tobillo', '${uuid(medicos[0]!.id)}'
              from public.estancias where id = '${uuid(estanciaId)}' returning id`),
    );
    const inicio = `('${e.dia(d)}'::timestamp + interval '${min} minutes') at time zone app.zona_horaria_unidad('${e.unidadId}')`;
    const prog = uuid(
      psql(`begin; select set_config('app.mesa_escribe', '1', true) is null;
            insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
              inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
            values ('${e.unidadId}', '${e.servicioId}', '${e.sh}', '${sala}', '${e.dia(d)}', 'matutino', ${inicio},
              ${inicio} + interval '60 minutes', '${cx}', 'programada', ${espacio}, 'mi_servicio', now(), '${e.jefePersonal}')
            returning id; commit;`)
        .split("\n")
        .find((x) => /^[0-9a-f-]{36}$/.test(x)) ?? "",
    );
    psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${prog}' where id = '${cx}';
          select app.preparar_cirugia_interna('${cx}', '${e.dia(d)}') is null`);
    return { nombre, estancia: uuid(estanciaId), cx, prog };
  };
  return {
    propia: await uno("Wilberth Tun Ek", "341", e.sala2, 2, 600),
    colegiada: await uno("Silvia Poot Can", "342", e.sala3, 2, 540),
    antigua: await uno("Rosaura Cen May", "343", e.sala3, 2, 540, 2),
  };
}

/** Lo que hará Piso, en un solo guardado y con la sesión del jefe. Da lo que contestó la pieza. */
function comoPiso(e: Escenario, sql: string) {
  const jefe = uuid(
    psql(`select auth_user_id from public.personal where id = '${e.jefePersonal}'`),
  );
  const r = psql(`begin;
    select set_config('request.jwt.claim.sub', '${jefe}', true) || set_config('request.jwt.claims', '{"session_id":"${jefe}"}', true) is null;
    ${sql}
    commit;`);
  return JSON.parse(
    r
      .split("\n")
      .filter((x) => x.startsWith("{"))
      .at(-1)!,
  );
}
const egresar = (e: Escenario, estancia: string) =>
  comoPiso(
    e,
    `update public.estancias set egreso_en = now(), egreso_tipo = 'alta_voluntaria', egreso_medio = 'propios_medios' where id = '${estancia}';
     select app.egreso_quitar_cirugias('${estancia}', 'alta_voluntaria');`,
  );
const deshacer = (e: Escenario, estancia: string) =>
  comoPiso(
    e,
    `update public.estancias set egreso_en = null, egreso_tipo = null where id = '${estancia}';
     select app.egreso_regresar_cirugias('${estancia}');`,
  );

async function sana(page: Page, nombre: string) {
  // La burbuja de alergias se acomoda un instante después de pintarse: antes, está donde termina su texto.
  await expect(
    page.locator(".aqx:not([data-listo])").filter({ visible: true }),
    `${nombre}: las alergias en su lugar`,
  ).toHaveCount(0);
  await capturar(page, nombre);
  expect(await colisiones(page), nombre).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${nombre}: sin desplazamiento lateral`,
  ).toBe(true);
}

for (const t of [
  { nombre: "1280", tamano: { width: 1280, height: 800 } },
  { nombre: "390", tamano: { width: 390, height: 844 } },
])
  test(`${t.nombre}: egresar libera el lugar al momento y deshacer nunca encima a otra`, async ({
    page,
    context,
    browser,
  }) => {
    const e = await sembrarMiServicio();
    const { propia, colegiada, antigua } = await programados(e);
    ponerHora(e.unidadId, e.dia(0), "14:05");
    // La sala de la colegiada, abierta a los servicios.
    psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
          values ('${e.unidadId}', '${e.servicioId}', '${e.sala3}', 2, 'matutino', 'colegiada')`);
    // El día, ya liberado, y la dirección pública (la base guarda solo la huella).
    const token = randomBytes(32).toString("base64url");
    psql(`update public.programaciones_quirofano set estado = 'programada' where unidad_id = '${e.unidadId}' and liberada_en is null;
          select app.oficial_guardar(p, '${e.dia(1)}', app.oficial_ahora('${e.unidadId}')) is null from public.personal p where p.id = '${e.jefePersonal}';
          insert into privado.programacion_enlaces (id, unidad_id, servicio_id, que, token_hash, version_clave, creado_por)
            values (gen_random_uuid(), '${e.unidadId}', '${e.servicioId}', 'programacion', sha256('${token}'::bytea), 1, '${e.jefePersonal}')`);

    // Una se suspendió antes, por otra causa: espera nueva fecha.
    const jefe = await clienteJefe(e.j);
    const antes = await jefe.schema("app").rpc("fn_suspender", {
      p_cirugia: antigua.cx,
      p_tipo: "suspendida",
      p_causa: "falta_insumos",
      p_que_falta: "Placa ficticia",
    });
    expect(antes.error).toBeNull();

    await page.setViewportSize(t.tamano);
    await entrarJefe(page, e.j);
    const abrir = async (ruta: string) => {
      const p = await context.newPage();
      await p.setViewportSize(t.tamano);
      await p.goto(ruta);
      return p;
    };
    const vista = t.nombre === "390" ? "dia" : "semana";
    await page.goto(`/quirofano?vista=${vista}&fecha=${e.dia(1)}`);
    await expect(chip(page, propia.prog)).toBeVisible({ timeout: 30_000 });
    const suspendidas = await abrir(`/quirofano?vista=${vista}&fecha=${e.dia(1)}`);
    await expect(chip(suspendidas, propia.prog)).toBeVisible({ timeout: 30_000 });
    if (t.nombre === "390") await suspendidas.locator("[data-boton-por-programar]").click();
    await abrirCola(suspendidas, "suspendidas");
    const espera = suspendidas.locator(`[data-ms-cola-item='${antigua.cx}']`);
    await expect(espera).toBeVisible();
    await sana(suspendidas, `${t.nombre}-0-suspendidas`);
    const mesa = await abrir(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`);
    const enMesa = mesa
      .locator(`[data-programacion='${colegiada.prog}'], [data-ms-chip='${colegiada.prog}']`)
      .first();
    await expect(enMesa).toBeVisible({ timeout: 30_000 });
    const jefatura = await abrir("/jefatura");
    const aviso = jefatura.locator("[data-decision^='cirugia:']:visible");
    await expect(jefatura.locator("[data-pide-decision]")).toBeVisible({ timeout: 30_000 });
    await expect(aviso).toHaveCount(0);
    const anonimo = await browser.newContext({
      viewport: t.tamano,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const publico = await anonimo.newPage();
    const recibido: Promise<string>[] = [];
    // Los datos se piden aparte (el código de la página no trae ninguno).
    publico.on("response", (r) => {
      if (r.url().includes("/api/quirofano/dia")) recibido.push(r.text().catch(() => ""));
    });
    await publico.goto(`/dia/${token}`);
    // La tabla o las tarjetas, según el ancho: la otra está en la página sin verse.
    const quitadas = publico.locator("[data-quitada]").filter({ visible: true });
    const fila = (n: string) =>
      publico.locator("[data-lugar]", { hasText: n }).filter({ visible: true });
    await expect(fila(propia.nombre)).toBeVisible({ timeout: 30_000 });
    await expect(quitadas).toHaveCount(0);

    // 1. Se egresan los dos.
    expect(egresar(e, propia.estancia).quitadas).toMatchObject([
      { que: "Placa de tobillo", sala: "Sala 2", tipo: "suspendida" },
    ]);
    egresar(e, colegiada.estancia);
    expect(egresar(e, antigua.estancia)).toMatchObject({
      quitadas: [],
      ya_suspendidas: [{ cirugia_id: antigua.cx, resultado: "fuera" }],
    });
    await expect(espera).toHaveCount(0, { timeout: 15_000 });
    await sana(suspendidas, `${t.nombre}-1-suspendidas`);
    await expect(chip(page, propia.prog)).toHaveCount(0, { timeout: 15_000 });
    await expect(enMesa).toHaveCount(0, { timeout: 15_000 });
    await expect(quitadas).toHaveCount(2, { timeout: 30_000 });
    const yaNoVa = publico.getByText("YA NO VA", { exact: true }).filter({ visible: true });
    await expect(yaNoVa).toHaveCount(2);
    await expect(fila(propia.nombre).locator("del").first()).toBeAttached();
    await expect(fila(propia.nombre)).toContainText("341");
    await expect(aviso).toHaveCount(2, { timeout: 20_000 });
    const suyo = aviso.filter({ hasText: propia.nombre });
    await expect(suyo).toContainText(`Cirugía suspendida: ${propia.nombre}`);
    await expect(suyo).toContainText("Egresó: alta voluntaria. Quedó libre: Sala 2");
    await sana(page, `${t.nombre}-1-mi-servicio`);
    await sana(mesa, `${t.nombre}-1-mesa`);
    await aviso.first().scrollIntoViewIfNeeded();
    await sana(jefatura, `${t.nombre}-1-aviso-jefe`);
    await sana(publico, `${t.nombre}-1-enlace-del-dia`);
    const datos = (await Promise.all(recibido)).join("|");
    expect(datos).toContain("quitada");
    expect(datos).not.toMatch(/egres|suspend|alta voluntaria/i);
    const oficial = await abrir(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
    await expect(oficial.locator("[data-programacion-oficial]")).toBeVisible({ timeout: 30_000 });
    await expect(
      oficial
        .getByText(/2 cambios|Publicar versión 2/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await sana(oficial, `${t.nombre}-1-oficial`);
    await oficial.close();
    // No espera en «Suspendidas».
    const cola = await jefe.schema("app").rpc("cola_suspendidas");
    expect(JSON.stringify(cola.data)).not.toContain(propia.cx);

    // 2. Otra persona ocupa el de la sala propia.
    const { data, error } = await jefe.schema("app").rpc("fn_ms_programar", {
      p_ref_tipo: "cirugia",
      p_ref_id: e.cx.pedro,
      p_sala: e.sala2,
      p_fecha: e.dia(1),
      p_turno: "matutino",
      p_espacio: 2,
      p_duracion_min: 60,
    } as never);
    expect(error).toBeNull();
    const otra = uuid(String((data as { programacion_id: string }).programacion_id));
    await expect(chip(page, otra)).toBeVisible({ timeout: 15_000 });
    await jefatura.reload();
    await expect(suyo).toContainText("Su lugar ya se ocupó: Sala 2", { timeout: 20_000 });

    // 3. Se deshacen los dos egresos.
    expect(deshacer(e, propia.estancia).cirugias).toMatchObject([
      { resultado: "por_programar", motivo: "ocupado" },
    ]);
    expect(deshacer(e, colegiada.estancia).cirugias).toMatchObject([{ resultado: "en_su_lugar" }]);
    expect(deshacer(e, antigua.estancia)).toMatchObject({
      cirugias: [],
      ya_suspendidas: [{ cirugia_id: antigua.cx, resultado: "en_suspendidas" }],
    });
    await expect(espera).toBeVisible({ timeout: 15_000 });
    await sana(suspendidas, `${t.nombre}-2-suspendidas`);
    await expect(enMesa).toBeVisible({ timeout: 15_000 });
    await expect(chip(page, otra)).toBeVisible();
    await expect(chip(page, propia.prog)).toHaveCount(0);
    await expect(quitadas).toHaveCount(0, { timeout: 30_000 });
    await expect(yaNoVa).toHaveCount(0);
    await expect(fila(colegiada.nombre)).toBeVisible();
    await jefatura.reload();
    await expect(aviso).toContainText(`Egreso deshecho: ${propia.nombre}`, { timeout: 20_000 });
    await expect(aviso).toContainText("Su lugar ya se ocupó: quedó por programar");
    const piso = await jefe.schema("app").rpc("cola_piso");
    expect(JSON.stringify(piso.data)).toContain(propia.cx);
    await sana(page, `${t.nombre}-2-mi-servicio`);
    await sana(mesa, `${t.nombre}-2-mesa`);
    await aviso.first().scrollIntoViewIfNeeded();
    await sana(jefatura, `${t.nombre}-2-aviso-jefe`);
    // «Listo» lo quita; el de la que regresó a su lugar ya se había retirado solo.
    await expect(aviso).toHaveCount(1);
    await aviso.getByRole("button", { name: /Enterado/ }).click();
    await jefatura.getByRole("button", { name: /Marcar leído: Egreso deshecho/ }).click();
    await expect(aviso).toHaveCount(0, { timeout: 15_000 });
    await anonimo.close();
  });
