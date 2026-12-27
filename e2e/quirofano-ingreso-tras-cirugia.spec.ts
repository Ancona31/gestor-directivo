import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * Ingreso automático tras la cirugía de consulta externa y «Anular cierre» (1260–1263;
 * quirofano-dia.md §3 bis y §3 ter):
 *  1. Con ingreso: «¿A dónde va?» viene contestado (cero toques) y el paciente entra a la bitácora.
 *  2. Ambulatoria: no entra; «Se quedó internado» y «se fue a casa» después de cerrar.
 *  3. Falleció: pide la hora; entra y egresa en el mismo acto.
 *  4. Anular: solo el jefe, con motivo; con cama, primero se retira en Piso.
 *  5. «Falta ingresarlo»: complemento de más de 300 letras, se ve entero y se acorta a mano.
 *  6. La solicitud no pregunta el lado: se lee de lo escrito, avisa si falta y llega a Piso.
 *  7. Ya internado aquí: se liga y pregunta «¿Cómo sale?».
 * Sin encimarse a 390, plegable (600 y 820) y 1366, claro y oscuro. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);

const UUID = /^[0-9a-f-]{36}$/;
const uuid = (v: string) => {
  if (!UUID.test(v)) throw new Error(`uuid inválido: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  salaId: string;
  medicoId: string;
  sufijo: string;
}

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
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  return {
    j,
    servicioId,
    unidadId,
    salaId,
    medicoId: await idDe(servicioId, j.medicos[0]),
    sufijo: randomUUID().slice(0, 6),
  };
}

let n = 0;
/** Una cirugía de consulta externa programada que terminó hace una hora. */
function externa(
  e: Escenario,
  o: { modalidad?: "hospitalizacion" | "ambulatoria"; texto?: string } = {},
): { cirugia: string; paciente: string } {
  const paciente = `Paciente Prueba Externa ${e.sufijo}${n++}`;
  const nss = `90${String(Date.now()).slice(-7)}${n % 10}`;
  const cirugia = uuid(
    psql(`with pa as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
                      values ('${e.unidadId}', '${e.servicioId}', '${nss}', '1M1963OR', '${paciente}', 'M') returning id)
          insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, modalidad, solicitante_id,
                                       cirujano_id, lado, diagnostico_cie10, diagnostico_texto,
                                       procedimiento_planeado_cie9, procedimiento_planeado_texto)
          select '${e.unidadId}', '${e.servicioId}', pa.id, 'externa', 'programada', '${o.modalidad ?? "hospitalizacion"}',
                 '${e.medicoId}', '${e.medicoId}', 'derecho', 'M16.1', '${o.texto ?? "Coxartrosis primaria grado 4"}',
                 '81.51', 'Artroplastia total de cadera no cementada' from pa
          returning id`),
  );
  psql(`with i as (select date_trunc('hour', now() - interval '3 hours') as t),
             u as (select x.* from i, app.quirofano_ubicar('${e.unidadId}', i.t) x),
             p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
                                                                fecha, turno, inicio, fin, cirugia_id, estado)
                   select '${e.unidadId}', '${e.servicioId}', s.fija_servicio_hospital_id, s.id, u.fecha, u.turno,
                          i.t, i.t + interval '2 hours', '${cirugia}', 'programada'
                     from public.salas s, i, u where s.id = '${e.salaId}' returning id)
        update public.cirugias c set programacion_actual_id = p.id from p where c.id = '${cirugia}'`);
  return { cirugia, paciente };
}

const pregunta = (page: Page, id: string) => page.locator(`[data-pregunta="${id}"]`);
const estancia = (cirugia: string) =>
  psql(`select coalesce(estancia_id::text, '') from public.cirugias where id = '${uuid(cirugia)}'`);

async function comoResidente(page: Page, e: Escenario) {
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}
async function comoJefe(page: Page, e: Escenario) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(e.j.correo);
  await page.getByLabel("Contraseña").fill(e.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Lo que siempre se contesta (4 toques). Lo demás viene puesto. */
async function contestar(page: Page, cirugia: string) {
  await page.goto(`/quirofano/cierre/${cirugia}`);
  await pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }).click();
  await pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }).click();
  await pregunta(page, "sangrado").getByRole("button", { name: "200 ml" }).click();
  await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
}
const guardar = (page: Page) => page.getByRole("button", { name: "Guardar" }).click();
const destino = (page: Page) => page.locator("[data-destino-registrado]");

/** Sin encimarse ni recortarse, en cada ancho y tema. Capturas con CAPTURAS_DIR. */
async function revisar(page: Page, nombre: string, raiz: string) {
  const antes = page.viewportSize()!;
  for (const [ancho, alto] of [
    [390, 844],
    [600, 900],
    [820, 1000],
    [1366, 900],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.emulateMedia({ colorScheme: tema });
      await page.waitForTimeout(250);
      expect(await colisiones(page, raiz), `${nombre} · ${ancho} · ${tema}`).toEqual([]);
      const dir = process.env.CAPTURAS_DIR;
      if (dir)
        await page.screenshot({
          path: `${dir}/${nombre}-${ancho}-${tema}.png`,
          fullPage: true,
          animations: "disabled",
        });
    }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(antes);
}

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("con ingreso: viene contestado, entra a la bitácora y el jefe lo anula", async ({ page }) => {
  test.setTimeout(150_000);
  const e = await sembrar();
  const { cirugia, paciente } = externa(e);
  await comoResidente(page, e);
  await contestar(page, cirugia);
  // Cero toques: lo de la solicitud ya está marcado.
  const d = pregunta(page, "destino");
  await expect(d.locator('[data-destino="interna"]')).toHaveAttribute("aria-pressed", "true");
  await expect(d).toContainText("según la solicitud");
  // La ayuda del cirujano, donde se elige.
  await pregunta(page, "cirujano")
    .getByRole("button", { name: /Quién operó/ })
    .click();
  await expect(page.getByText(/Si operó un residente, elige al médico responsable/)).toBeVisible();
  await page.keyboard.press("Escape");
  await revisar(page, "cierre-con-ingreso", "[data-cierre]");
  await guardar(page);

  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "creado", {
    timeout: 20_000,
  });
  await expect(destino(page)).toContainText("Recuperación, espera cama");
  await expect(destino(page)).toContainText(e.j.medicos[0]);
  await expect(destino(page)).toContainText("4 datos");
  // El residente no anula.
  await expect(page.locator("[data-anular-cierre]")).toHaveCount(0);
  await revisar(page, "cerrada-con-ingreso", "[data-cierre-registrado]");
  const primera = uuid(estancia(cirugia));
  await page.getByRole("link", { name: "Ver en la bitácora" }).click();
  await expect(page).toHaveURL(new RegExp(`/censo\\?paciente=${primera}`));
  await expect(page.getByText(paciente).first()).toBeVisible();

  // El jefe anula, con motivo: se retira el ingreso y vuelve el formulario.
  await comoJefe(page, e);
  await page.goto(`/quirofano/cierre/${cirugia}`);
  await page.locator("[data-anular-cierre]").click();
  const hoja = page.getByRole("dialog");
  await expect(hoja).toContainText("También se retira su ingreso");
  await expect(hoja.locator("[data-confirmar-anular]")).toBeDisabled();
  await hoja.getByRole("button", { name: "Paciente equivocado" }).click();
  await page.waitForTimeout(500);
  await revisar(page, "anular", '[role="dialog"]');
  await hoja.locator("[data-confirmar-anular]").click();
  await expect(page.locator("[data-cierre]")).toBeVisible({ timeout: 20_000 });
  expect(
    psql(`select e.invalidada_tipo || '|' || c.estado || '|' || a.motivo from public.estancias e, public.cirugias c,
                 public.cirugia_cierres_anulados a
           where e.id = '${primera}' and c.id = '${cirugia}' and a.cirugia_id = c.id`),
  ).toBe("anulado|programada|Paciente equivocado");

  // Se cierra de nuevo; con cama, ya no se anula desde aquí.
  await contestar(page, cirugia);
  await guardar(page);
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "creado", {
    timeout: 20_000,
  });
  const segunda = uuid(estancia(cirugia));
  expect(segunda).not.toBe(primera);
  psql(`update public.estancias set cama = '312' where id = '${segunda}'`);
  await page.reload();
  await expect(destino(page)).toContainText("Cama 312");
  await expect(page.getByRole("button", { name: /se fue a casa/ })).toHaveCount(0);
  await page.locator("[data-anular-cierre]").click();
  await expect(page.getByRole("dialog")).toContainText("Piso ya trabajó en este ingreso");
  await expect(page.locator("[data-confirmar-anular]")).toHaveCount(0);
});

test("ambulatoria: no entra; después se quedó internado y al final se fue a casa", async ({
  page,
}) => {
  const e = await sembrar();
  const { cirugia } = externa(e, { modalidad: "ambulatoria" });
  await comoResidente(page, e);
  await contestar(page, cirugia);
  await expect(pregunta(page, "destino").locator('[data-destino="casa"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await guardar(page);
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "casa", {
    timeout: 20_000,
  });
  expect(estancia(cirugia)).toBe("");
  await revisar(page, "cerrada-ambulatoria", "[data-cierre-registrado]");
  await page.getByRole("button", { name: "Se quedó internado" }).click();
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "creado");
  expect(estancia(cirugia)).toMatch(UUID);
  await page.getByRole("button", { name: "No se quedó, se fue a casa" }).click();
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "retirado");
  await expect(destino(page)).toContainText("Se fue a casa");
  expect(estancia(cirugia)).toBe("");
});

test("falleció: pide la hora; entra y egresa por defunción en el mismo acto", async ({ page }) => {
  const e = await sembrar();
  const { cirugia } = externa(e);
  await comoResidente(page, e);
  await contestar(page, cirugia);
  const d = pregunta(page, "destino");
  await d.locator('[data-destino="defuncion"]').click();
  await expect(d.getByLabel("Hora de la defunción")).toHaveValue("");
  await guardar(page);
  await expect(d.getByRole("alert")).toHaveText("Falta la hora de la defunción.");
  const hora =
    psql(`select to_char((entra + interval '20 minutes') at time zone app.zona_horaria_unidad('${e.unidadId}'), 'HH24:MI')
                       from (select inicio as entra from public.programaciones_quirofano where cirugia_id = '${cirugia}') x`);
  await d.getByLabel("Hora de la defunción").fill(hora);
  await revisar(page, "cierre-defuncion", "[data-cierre]");
  await guardar(page);
  await expect(destino(page)).toContainText(`A las ${hora}`, { timeout: 20_000 });
  await revisar(page, "cerrada-defuncion", "[data-cierre-registrado]");
  expect(
    psql(`select x.egreso_tipo || '|' || (x.egreso_en = p.inicio + interval '20 minutes') || '|' || coalesce(x.cama, '-')
            from public.estancias x join public.cirugias c on c.estancia_id = x.id
            join public.programaciones_quirofano p on p.cirugia_id = c.id where c.id = '${cirugia}'`),
  ).toBe("defuncion|true|-");
});

test("complemento de más de 300 letras: se cierra, se ve entero y se acorta a mano", async ({
  page,
}) => {
  const e = await sembrar();
  const texto = "Coxartrosis primaria con acortamiento ".repeat(9).trim();
  const { cirugia } = externa(e, { texto });
  await comoResidente(page, e);
  await contestar(page, cirugia);
  await guardar(page);
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "falta", {
    timeout: 20_000,
  });
  await expect(destino(page)).toContainText("Falta ingresarlo");
  const campo = destino(page).getByRole("textbox");
  await expect(campo).toHaveValue(texto);
  await expect(destino(page)).toContainText(`${texto.length} de 300 letras`);
  await expect(page.getByRole("button", { name: "Ingresarlo" })).toBeDisabled();
  await revisar(page, "falta-ingresarlo", "[data-cierre-registrado]");
  await campo.fill("Coxartrosis primaria grado 4");
  await page.getByRole("button", { name: "Ingresarlo" }).click();
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "creado");
  expect(
    psql(`select diagnostico_texto from public.estancias where id = '${estancia(cirugia)}'`),
  ).toBe("Coxartrosis primaria grado 4");
});

test("ya internado aquí: se liga a su ingreso y pregunta cómo sale", async ({ page }) => {
  const e = await sembrar();
  const { cirugia } = externa(e);
  const previa = uuid(
    psql(`insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso,
                                        cama, diagnostico_cie10, diagnostico_texto, lado, medico_tratante_id, ingreso_en,
                                        requiere_protocolo)
          select c.unidad_id, c.servicio_id, c.paciente_id, gen_random_uuid(), 'consulta_externa', 63, '308', 'M16.1',
                 'Coxartrosis primaria grado 4', 'derecho', '${await idDe(e.servicioId, e.j.medicos[1])}',
                 now() - interval '6 hours', false
            from public.cirugias c where c.id = '${cirugia}' returning id`),
  );
  await comoResidente(page, e);
  await contestar(page, cirugia);
  await expect(page.getByText("Ya está internado, cama 308")).toBeVisible();
  await expect(pregunta(page, "destino")).toHaveCount(0);
  await pregunta(page, "sale")
    .getByRole("button", { name: /^Prealta/ })
    .click();
  await revisar(page, "cierre-ya-internado", "[data-cierre]");
  await guardar(page);
  await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible({
    timeout: 20_000,
  });
  expect(estancia(cirugia)).toBe(previa);
  await page.reload();
  await expect(destino(page)).toContainText("mismo ingreso, cama 308");
});

test("solicitud externa: el lado se lee de lo escrito; si falta avisa sin detener, y llega a Piso", async ({
  page,
}) => {
  const e = await sembrar();
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/solicitar");
  const dx = page.locator('[data-buscador-cie="cie10"]');
  const op = page.locator('[data-buscador-cie="cie9"]');
  // En el teléfono el diagnóstico va en el segundo paso.
  const paso = page.locator('[data-paso="1"]');
  await expect(async () => {
    await paso.click();
    await expect(paso).toHaveAttribute("aria-current", "step", { timeout: 500 });
  }).toPass();
  const buscar = async (b: typeof dx, texto: string, codigo: string) => {
    await b.getByRole("combobox").fill(texto);
    await page.getByRole("option").filter({ hasText: codigo }).first().click();
  };
  const falta = page.locator('[data-aviso-lado="falta"]');
  await buscar(dx, "coxartrosis", "M16.1");
  await buscar(op, "protesis total de cadera", "81.51");
  await expect(page.getByText("¿De qué lado?")).toHaveCount(0);
  await expect(falta).toBeVisible();
  // Avisa, pero no cuenta como faltante al enviar.
  await page.locator("[data-enviar]").click();
  await expect(page.getByText("Falta el lado.")).toHaveCount(0);
  await revisar(page, "solicitud-lado", 'section[aria-label="Cirugía"]');
  // Lados distintos: lo dice, y tampoco detiene.
  await dx.getByLabel("Complemento").fill("Coxartrosis primaria derecha grado 4");
  await op.getByLabel("Complemento").fill("Prótesis total de cadera izquierda");
  await expect(page.locator('[data-aviso-lado="distintos"]')).toBeVisible();
  await op.getByLabel("Complemento").fill("Prótesis total de cadera derecha");
  await expect(page.locator("[data-aviso-lado]")).toHaveCount(0);
  // El que no tiene lado no avisa.
  await dx.getByRole("button", { name: "Cambiar" }).click();
  await buscar(dx, "estenosis espinal", "M48.0");
  await dx.getByLabel("Complemento").fill("Estenosis espinal L4-L5");
  await op.getByLabel("Complemento").fill("Descompresión lumbar");
  await expect(page.locator("[data-aviso-lado]")).toHaveCount(0);
});

test("se pierde la respuesta al cambiar a dónde va o al anular: no dice que no se guardó", async ({
  page,
}) => {
  const e = await sembrar();
  const { cirugia } = externa(e, { modalidad: "ambulatoria" });
  await comoJefe(page, e);
  await contestar(page, cirugia);
  await guardar(page);
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "casa", {
    timeout: 20_000,
  });
  // El cambio sí quedó en la base, aunque su respuesta no volvió.
  const cambio = await perderLaSiguienteRespuesta(page, cirugia);
  await page.getByRole("button", { name: "Se quedó internado" }).click();
  await cambio.ocurrio;
  expect(estancia(cirugia)).toMatch(UUID);
  await expect(destino(page).getByRole("alert")).toContainText("No sabemos si se guardó");
  await page.reload();
  await expect(destino(page)).toHaveAttribute("data-destino-registrado", "creado");

  await page.locator("[data-anular-cierre]").click();
  const hoja = page.getByRole("dialog");
  await hoja.getByRole("button", { name: "Paciente equivocado" }).click();
  const anulado = await perderLaSiguienteRespuesta(page, cirugia);
  await hoja.locator("[data-confirmar-anular]").click();
  await anulado.ocurrio;
  expect(psql(`select estado from public.cirugias where id = '${cirugia}'`)).toBe("programada");
  await expect(hoja.getByRole("alert")).toContainText("No sabemos si se guardó");
});
