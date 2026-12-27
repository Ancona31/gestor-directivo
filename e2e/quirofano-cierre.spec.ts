import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import {
  abrirPorProgramar,
  chipDe,
  elegirOperacion,
  filaDeCola,
  noRealizadaDe,
  soltarEn,
} from "./apoyo/mi-servicio";
import {
  abrirHospital,
  elegirNombre,
  equipoNuevo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import { FOTO_ESTUDIO } from "./apoyo/censo";
import { pasoRecorte, usarRecorte } from "./apoyo/recorte";
import { esperarHidratacion } from "./apoyo/reposo";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
  sinFestivosDeFabrica,
} from "./apoyo/supabase";

/**
 * Cierre, suspensión y cancelación (Q3B; quirofano-dia.md §3 y §4):
 *  1. El residente escanea el QR de la hoja con su teléfono ya registrado y cierra a su internado en
 *     6 toques («¿Se operó?» ya viene en Sí: Sí · No · 200 ml · herida · Prealta · Guardar). El
 *     material pedido no lo detiene: queda «Falta material usado». La herida no viene marcada; nace la Rx de control y, con más de 100 ml, la Hb. «¿Cómo sale?» (0964) deja la
 *     salida del operado en Piso (ya no la pide). El QR ya no sirve después.
 *  2. Un teléfono sin registrar: el QR pide nombre y PIN (la entrada de Acceso) y abre el cierre.
 *  3. El jefe: «Sin cierre registrado» (fin + 6 h) con su «Cerrar»; «Cerrar a mano» desde el detalle
 *     del tablero → suspendida con su causa oficial en dos toques (no del paciente: vuelve listo);
 *     vuelve a «Suspendidas» con su causa y se reprograma arrastrándola (la misma cirugía).
 *     Cancelada por negativa del paciente: no vuelve a Suspendidas y en Piso queda detenido.
 *  4. Cero colisiones en el formulario a 1440, 1280, 820, 390 y 320, claro y oscuro.
 * Datos ficticios; las horas se siembran relativas a «ahora» (no dependen del día ni de la hora).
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
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  salaId: string;
  lunes: string;
  s: Parameters<typeof pacienteEn>[0];
}

/** Jefe con su servicio, el quirófano estrenado y su sala fija . */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  sinFestivosDeFabrica(unidadId, servicioId);
  const salaId = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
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
  return { j, servicioId, unidadId, salaId, lunes, s };
}

/** Lo planeado de una cirugía: códigos y complementos (null = sin él, como una cirugía vieja). */
interface Planeada {
  diagnostico_cie10: string | null;
  diagnostico_texto: string | null;
  procedimiento_planeado_cie9: string | null;
  procedimiento_planeado_texto: string | null;
}
const lit = (v: string | null) => (v === null ? "null" : `'${v.replace(/'/g, "''")}'`);

/** Un paciente de Piso listo para programar. */
async function pacienteListo(e: Escenario, nombre: string, cama: string): Promise<string> {
  const { estanciaId } = await pacienteEn(e.s, {
    nombre,
    cama,
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(e.s, estanciaId);
  return uuid(estanciaId);
}

/**
 * Lo programa (como lo deja app.fn_programar) en la sala, con inicio = `inicio` (expresión SQL de
 * un instante) y 2 h de duración; el día quirúrgico y el turno los da la base. Devuelve la cirugía.
 */
function programar(
  e: Escenario,
  estanciaId: string,
  inicio: string,
  cx: Planeada = {
    diagnostico_cie10: null,
    diagnostico_texto: "Fractura de prueba",
    procedimiento_planeado_cie9: null,
    procedimiento_planeado_texto: "Osteosíntesis de prueba",
  },
): { cirugia: string; fecha: string } {
  const cirugia = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                       diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9,
                                       procedimiento_planeado_texto, cirujano_id, modalidad)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada',
                 ${lit(cx.diagnostico_cie10)}, ${lit(cx.diagnostico_texto)},
                 ${lit(cx.procedimiento_planeado_cie9)}, ${lit(cx.procedimiento_planeado_texto)},
                 e.medico_tratante_id, 'hospitalizacion'
            from public.estancias e where e.id = '${uuid(estanciaId)}'
          returning id`),
  );
  const dia = fecha(
    psql(`with i as (select date_trunc('hour', ${inicio}) as t),
               u as (select x.* from i, app.quirofano_ubicar('${e.unidadId}', i.t) x),
               p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                                                                  sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
                     select '${e.unidadId}', '${e.servicioId}', s.fija_servicio_hospital_id, s.id, u.fecha, u.turno,
                            i.t, i.t + interval '2 hours', '${cirugia}', 'programada'
                       from public.salas s, i, u where s.id = '${e.salaId}'
                     returning id, fecha)
          update public.cirugias c set programacion_actual_id = p.id from p
           where c.id = '${cirugia}' returning p.fecha`),
  );
  psql(`select app.preparar_cirugia_interna('${cirugia}', '${dia}')`);
  return { cirugia, fecha: dia };
}

const estadoDe = (cirugia: string) =>
  psql(`select estado || '|' || coalesce(herida::text, '-') || '|' || coalesce(cerrada_via, '-')
          from public.cirugias where id = '${uuid(cirugia)}'`);

/** Toque contado. */
function contador() {
  let n = 0;
  return {
    async toca(l: Locator) {
      await l.click();
      n++;
    },
    get n() {
      return n;
    },
  };
}

const pregunta = (page: Page, id: string) => page.locator(`[data-pregunta="${id}"]`);

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Capturas opcionales: CAPTURAS_DIR=<carpeta>. */
async function foto(page: Page, nombre: string) {
  const dir = process.env.CAPTURAS_DIR;
  if (!dir) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${nombre}.png`, fullPage: true });
}

const ANCHOS = [1440, 1280, 820, 390, 320] as const;

/** Ningún texto encimado ni recortado, en cada ancho y tema. */
async function sinColisiones(page: Page, nombre: string) {
  for (const ancho of ANCHOS)
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.emulateMedia({ colorScheme: tema });
      await page.waitForTimeout(150);
      expect(await colisiones(page, "[data-cierre]"), `${nombre} · ${ancho} · ${tema}`).toEqual([]);
      if (ancho === 390) await foto(page, `q3b-${nombre}-${ancho}-${tema}`);
    }
  await page.emulateMedia({ colorScheme: "light" });
}

test.describe("cierre en el teléfono (390)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("el residente cierra por QR en 6 toques (internado); el QR ya no sirve", async ({
    page,
  }) => {
    const e = await sembrar();
    const estancia = await pacienteListo(e, `Paciente Prueba Cierre ${e.s.sufijo}`, "301");
    // Terminó hace una hora (2 h en sala): dentro del tope, horas reales precargadas.
    const { cirugia, fecha: dia } = programar(e, estancia, "now() - interval '3 hours'");
    psql(`insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado)
          values ('${e.unidadId}', '${e.servicioId}', 'piso', '${cirugia}', '${estancia}', 'DHS', 'solicitado')`);
    const token = psql(
      `select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = '${cirugia}'`,
    );

    // Su teléfono ya registrado (su enlace personal).
    await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(`/q/${token}`);
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}\\?via=qr$`));
    await expect(page.getByRole("heading", { level: 1, name: "¿Cómo terminó?" })).toBeVisible();
    await expect(page.locator(".cz-top")).toContainText(`Paciente Prueba Cierre ${e.s.sufijo}`);

    const t = contador();
    // «¿Se operó?» ya viene en Sí: su día llegó (QW).
    await expect(
      pregunta(page, "realizada").getByRole("button", { name: "Sí", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await sinColisiones(page, "cierre");
    await page.setViewportSize({ width: 390, height: 844 });
    // Quién operó viene puesto con el programado (sin toque extra); la lista, cerrada.
    await expect(pregunta(page, "cirujano")).toContainText("precargado");
    // Solo «Cambiar» y la ayuda de a quién elegir.
    await expect(pregunta(page, "cirujano").getByRole("button")).toHaveCount(2);
    // La herida nunca viene marcada.
    await expect(pregunta(page, "herida").locator('button[aria-pressed="true"]')).toHaveCount(0);
    await t.toca(pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }));
    await t.toca(pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }));
    await t.toca(pregunta(page, "sangrado").getByRole("button", { name: "200 ml" }));
    // Sin herida no se guarda: lo dice y no cuenta como cierre.
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(pregunta(page, "herida").getByRole("alert")).toHaveText(
      "Falta elegir el tipo de herida.",
    );
    // «Falta:» nombra cada pregunta tal como se lee en la pantalla.
    await expect(page.locator(".cz-g small")).toHaveText("Falta: Tipo de herida · ¿Cómo sale?");
    // En el teléfono lo dice el mismo botón (maqueta de celular, 23-dic).
    await expect(
      page.getByRole("button", { name: /Falta: tipo de herida y cómo sale$/ }),
    ).toBeVisible();
    expect(estadoDe(cirugia)).toBe("programada|-|-");
    await t.toca(
      pregunta(page, "herida").getByRole("button", { name: "Contaminada", exact: true }),
    );
    // El material usado no detiene (Ángel, 22-dic): dice qué quedará pendiente.
    await expect(pregunta(page, "material")).toContainText("Se pidió escrito: DHS.");
    // «¿Cómo sale?» (internado): en evolución pide por qué; «por petición del médico de base», su
    // razón. Sin encimarse a ningún ancho; luego se queda en prealta (un toque).
    await pregunta(page, "sale")
      .getByRole("button", { name: /^En evolución/ })
      .click();
    await pregunta(page, "razon")
      .getByRole("button", { name: "Por petición del médico de base" })
      .click();
    await expect(page.getByLabel("Razón del médico de base")).toBeVisible();
    await sinColisiones(page, "cierre-como-sale");
    await page.setViewportSize({ width: 390, height: 844 });
    await t.toca(pregunta(page, "sale").getByRole("button", { name: /^Prealta/ }));
    await expect(pregunta(page, "razon")).toHaveCount(0);
    await t.toca(page.getByRole("button", { name: "Guardar" }));
    await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
    expect(t.n).toBe(6);
    await expect(page.locator(`[data-material-usado-de="${cirugia}"]`)).toContainText(
      "Falta material usado",
    );
    await expect(page.getByText("Sale: Prealta")).toBeVisible();
    // Piso ya tiene su salida del operado (no vuelve a preguntar) y el paciente está en prealta.
    expect(
      psql(
        `select string_agg(salida::text, ',') from public.salidas_operado where cirugia_id = '${cirugia}'`,
      ),
    ).toBe("prealta");
    expect(psql(`select estado from public.estancias where id = '${estancia}'`)).toBe("prealta");
    await expect(page.getByText("Se pidió radiografía de control y Hb de control")).toBeVisible();
    await foto(page, "q3b-cerrada-390");

    expect(estadoDe(cirugia)).toBe("realizada|contaminada|qr");
    // QC1: en el tablero, cerrada por QR, el evento pasa a verde («Operada», con palabra e icono).
    await page.goto(`/quirofano?vista=dia&fecha=${dia}`);
    const evento = chipDe(page, `Paciente Prueba Cierre ${e.s.sufijo}`);
    await expect(evento).toHaveAttribute("data-estado", "operada");
    await expect(evento).toHaveAttribute("aria-label", /operada/i);
    expect(
      psql(`select p.nombre_completo from public.cirugias c join public.personal p on p.id = c.cerrada_por
             where c.id = '${cirugia}'`),
    ).toBe(e.j.residente);
    const clave = cirugia.replace(/-/g, "");
    expect(
      psql(`select string_agg(tipo::text, ',' order by tipo::text) from public.pendientes
             where estancia_id = '${estancia}' and regla_clave in ('rxc_${clave}', 'hbc_${clave}')`),
    ).toBe("hb_posquirurgica,rx_control");

    // El QR ya no sirve.
    await page.goto(`/q/${token}`);
    await expect(page).toHaveURL(/\/q\/entrar\?r=realizada$/);
    await expect(page.getByRole("heading", { name: "Esta cirugía ya se cerró" })).toBeVisible();
    expect(await colisiones(page)).toEqual([]);
  });

  /**
   * «Resultado posquirúrgico · AP y lateral» (1129): entre «Material usado» y «¿Cómo sale?», no
   * detiene Guardar. Con fotos cierra su «Estudio de imagen»; «Aún no hay» lo deja abierto.
   */
  for (const como of ["fotos", "en_espera"] as const)
    test(`cierre con el resultado posquirúrgico: ${como === "fotos" ? "AP y lateral" : "en espera"}`, async ({
      page,
    }) => {
      const e = await sembrar();
      const nombre = `Paciente Prueba Resultado ${e.s.sufijo}`;
      const estancia = await pacienteListo(e, nombre, "303");
      const { cirugia } = programar(e, estancia, "now() - interval '3 hours'");
      const token = psql(
        `select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = '${cirugia}'`,
      );
      await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
      await expect(page).toHaveURL(/\/hoy$/);
      await page.goto(`/q/${token}`);
      await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}\\?via=qr$`));
      await pregunta(page, "planeada")
        .getByRole("button", { name: "Sí, esa", exact: true })
        .click();
      await pregunta(page, "complicaciones")
        .getByRole("button", { name: "No", exact: true })
        .click();
      await pregunta(page, "sangrado").getByRole("button", { name: "50 ml" }).click();
      await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
      // El bloque va entre «Material usado» y «¿Cómo sale?».
      const orden = await page
        .locator("[data-pregunta]")
        .evaluateAll((xs) => xs.map((x) => x.getAttribute("data-pregunta")));
      expect(orden.indexOf("resultado")).toBe(orden.indexOf("material") + 1);
      expect(orden.indexOf("sale")).toBe(orden.indexOf("resultado") + 1);
      const bloque = pregunta(page, "resultado");
      await expect(bloque.locator("h3")).toContainText("Resultado posquirúrgico · AP y lateral");
      if (como === "fotos") {
        for (const v of ["ap", "lateral"]) {
          const elegir = page.waitForEvent("filechooser");
          await bloque.locator(`#resultado-${v}`).click();
          await (await elegir).setFiles(FOTO_ESTUDIO);
          await expect(bloque.locator(`#resultado-${v}`)).toHaveAccessibleName(/Repetir foto/, {
            timeout: 15_000,
          });
        }
        // Completas por omisión; «Recortar» bajo cada una abre el recorte en el marco recto (el
        // mismo de «Agregar estudio» en Piso). Se recorta la AP; la lateral va completa.
        await expect(bloque.locator("[data-recortada]")).toHaveCount(0);
        await expect(bloque.getByRole("button", { name: "Recortar · Lateral" })).toBeVisible();
        const recortarAp = bloque.getByRole("button", { name: "Recortar · AP" });
        await esperarHidratacion(recortarAp);
        await recortarAp.click();
        const paso = pasoRecorte(page);
        await expect(paso).toHaveAttribute("data-modo-recorte", "marco", { timeout: 20_000 });
        await expect(paso.getByRole("heading", { name: "Recortar el estudio" })).toBeVisible();
        await usarRecorte(page);
        await expect(bloque.locator("#resultado-ap")).toHaveAttribute("data-recortada", "", {
          timeout: 15_000,
        });
        await expect(bloque.locator("#resultado-lateral")).not.toHaveAttribute(
          "data-recortada",
          "",
        );
        await sinColisiones(page, "cierre-resultado");
        await page.setViewportSize({ width: 390, height: 844 });
      } else {
        await bloque.locator("#resultado-en-espera").click();
        await expect(bloque.locator("#resultado-en-espera")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      }
      await pregunta(page, "sale")
        .getByRole("button", { name: /^Prealta/ })
        .click();
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible({
        timeout: 30_000,
      });
      expect(estadoDe(cirugia)).toBe("realizada|limpia|qr");
      const clave = cirugia.replace(/-/g, "");
      const rx = () =>
        psql(`select estado || '|' || (datos ? 'en_espera')::text from public.pendientes
               where estancia_id = '${estancia}' and regla_clave = 'rxc_${clave}'`);
      if (como === "fotos") {
        await expect(page.getByText("Resultado posquirúrgico: Rx AP y lateral")).toBeVisible();
        await expect(page.getByText("Se cerró «Estudio de imagen» con sus fotos")).toBeVisible();
        expect(rx()).toBe("resuelto|false");
        expect(
          psql(`select string_agg(a.vista, ',' order by a.vista) from public.adjuntos a
                  join public.pendientes p on p.id = a.pendiente_id
                 where p.regla_clave = 'rxc_${clave}' and a.estancia_id = '${estancia}'`),
        ).toBe("ap,lateral");
      } else {
        await expect(page.getByText("Resultado posquirúrgico en espera")).toBeVisible();
        await expect(page.getByText("Se pidió radiografía de control")).toBeVisible();
        expect(rx()).toBe("abierto|true");
      }
    });

  /**
   * 1241: quién operó es obligatorio. Sin cirujano programado (o si el programado ya se dio de baja)
   * se pide con la lista ya abierta, sin proponer a quien captura; suspender no lo pide.
   */
  for (const caso of ["sin programado", "programado dado de baja"] as const)
    test(`quién operó, ${caso}: se pide y sin él no se guarda`, async ({ page }) => {
      const e = await sembrar();
      const estancia = await pacienteListo(e, `Paciente Prueba Operó ${e.s.sufijo}`, "307");
      const { cirugia } = programar(e, estancia, "now() - interval '3 hours'");
      if (caso === "sin programado")
        psql(`update public.cirugias set cirujano_id = null where id = '${cirugia}'`);
      else
        psql(`update public.personal set activo = false
               where id = (select cirujano_id from public.cirugias where id = '${cirugia}')`);
      await abrirPorQr(page, e, cirugia);
      const quien = pregunta(page, "cirujano");
      const opciones = quien.getByRole("group", { name: "Quién operó" }).getByRole("button");
      // La lista ya abierta: el jefe y los médicos, nadie marcado, y no está quien captura.
      await expect(opciones).toHaveCount(caso === "sin programado" ? 4 : 3);
      await expect(quien.locator('button[aria-pressed="true"]')).toHaveCount(0);
      await expect(quien).not.toContainText("precargado");
      await expect(quien).not.toContainText(e.j.residente);

      await pregunta(page, "planeada")
        .getByRole("button", { name: "Sí, esa", exact: true })
        .click();
      await pregunta(page, "complicaciones")
        .getByRole("button", { name: "No", exact: true })
        .click();
      await pregunta(page, "sangrado").getByRole("button", { name: "50 ml" }).click();
      await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
      await pregunta(page, "sale")
        .getByRole("button", { name: /^Prealta/ })
        .click();
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(quien).toHaveAttribute("data-falta", "");
      await expect(quien.getByRole("alert")).toHaveText("Falta decir quién operó.");
      await expect(page.getByRole("button", { name: "Falta: quién operó" })).toBeVisible();
      expect(estadoDe(cirugia)).toBe("programada|-|-");
      await sinColisiones(page, "cierre-quien-opero");
      await page.setViewportSize({ width: 390, height: 844 });

      const elegido = (await opciones.last().textContent())!.trim();
      await opciones.last().click();
      await expect(quien.locator(".cz-k")).toHaveText(elegido);
      await expect(quien).not.toHaveAttribute("data-falta");
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
      expect(
        psql(`select o.nombre_completo || '|' || q.nombre_completo from public.cirugias c
                join public.personal o on o.id = c.cirujano_id
                join public.personal q on q.id = c.cerrada_por
               where c.id = '${cirugia}'`),
      ).toBe(`${elegido}|${e.j.residente}`);
    });

  test("se pierde la respuesta al guardar: no dice que no se guardó y repetir no duplica", async ({
    page,
  }) => {
    const e = await sembrar();
    const estancia = await pacienteListo(e, `Paciente Prueba Señal ${e.s.sufijo}`, "307");
    const { cirugia } = programar(e, estancia, "now() - interval '3 hours'");
    await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(`/quirofano/cierre/${cirugia}`);
    await expect(page.getByRole("heading", { level: 1, name: "¿Cómo terminó?" })).toBeVisible();
    const elegir = (cual: string, nombre: string) =>
      pregunta(page, cual).getByRole("button", { name: nombre, exact: true }).click();
    await elegir("planeada", "Sí, esa");
    await elegir("complicaciones", "No");
    await pregunta(page, "sangrado").getByRole("button", { name: "200 ml" }).click();
    await elegir("herida", "Contaminada");
    await pregunta(page, "sale")
      .getByRole("button", { name: /^Prealta/ })
      .click();
    const guardar = page.locator(".cz-guardar");
    await expect(guardar).toHaveText(/Guardar$/);
    const perdida = await perderLaSiguienteRespuesta(page, cirugia);
    await guardar.click();
    await perdida.ocurrio;
    const cierres = () =>
      estadoDe(cirugia) +
      "|" +
      psql(`select count(*) from public.salidas_operado where cirugia_id = '${cirugia}'`);
    await expect(page.locator(".cz-g").getByRole("alert")).toContainText("No sabemos si se guardó");
    expect(cierres()).toBe("realizada|contaminada|mano|1");
    await guardar.click();
    await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
    expect(cierres()).toBe("realizada|contaminada|mano|1");
  });

  test("teléfono sin registrar: pide nombre y PIN y abre el cierre", async ({ browser }) => {
    const e = await sembrar();
    const estancia = await pacienteListo(e, `Paciente Prueba Sin Registro ${e.s.sufijo}`, "302");
    const { cirugia } = programar(e, estancia, "now() - interval '3 hours'");
    const token = psql(
      `select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = '${cirugia}'`,
    );
    // Un médico de base (el residente del acceso nuevo pasa antes por «Tu foto», de Acceso).
    const medico = e.j.medicos[0];
    darPin(await idDe(e.servicioId, medico), PIN_DE_PRUEBA);
    const codigo = sembrarHospital(e.servicioId);

    const { contexto, page } = await equipoNuevo(browser);
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirHospital(page, codigo);
    await page.goto(`/q/${token}`);
    await expect(page).toHaveURL(/\/q\/entrar\?r=identificarse$/);
    await expect(page.getByRole("heading", { name: "¿Quién registra la cirugía?" })).toBeVisible();
    expect(await colisiones(page)).toEqual([]);
    await foto(page, "q3b-qr-sin-registro-390");
    await elegirNombre(page, medico);
    await escribirPin(page, PIN_DE_PRUEBA);
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}\\?via=qr$`), {
      timeout: 20_000,
    });
    await expect(page.getByRole("heading", { level: 1, name: "¿Cómo terminó?" })).toBeVisible();
    await contexto.close();
  });
});

test.describe("el jefe en computadora (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("sin cierre, «Cerrar a mano», suspender con su causa y reprogramar; cancelar no vuelve", async ({
    page,
  }) => {
    const e = await sembrar();
    const suf = e.s.sufijo;
    const pSin = await pacienteListo(e, `Paciente Prueba Olvidada ${suf}`, "303");
    const pSus = await pacienteListo(e, `Paciente Prueba Suspendida ${suf}`, "304");
    const pCan = await pacienteListo(e, `Paciente Prueba Cancelada ${suf}`, "305");
    // Olvidada: terminó hace dos días y nadie la cerró.
    const olvidada = programar(e, pSin, "now() - interval '2 days'");
    // La tarea programada (cada 15 min) la vuelve un pendiente prioritario de su guardia en Piso.
    psql(`select app.quirofano_pendientes_sin_cierre_todos()`);
    expect(
      psql(`select count(*) from public.pendientes p
              join public.pendiente_prioridades x on x.pendiente_id = p.id and x.retirada_en is null
             where p.estancia_id = '${pSin}' and p.estado = 'abierto'
               and p.regla_clave = 'cierre_${olvidada.cirugia.replace(/-/g, "")}'`),
    ).toBe("1");
    // Las de hoy, esta noche (21:00 y 23:00 de la unidad): se registran sin capturar horas.
    const hoy = fecha(psql(`select app.hoy_de_la_unidad('${e.unidadId}')`));
    const noche = (h: number) => `app.instante_en_unidad('${e.unidadId}', '${hoy}', ${h * 60})`;
    const sus = programar(e, pSus, noche(21));
    const can = programar(e, pCan, noche(23));

    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${sus.fecha}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeAttached();

    // 1. «Sin cierre registrado»: un renglón; al tocarlo, la lista con su «Cerrar».
    // QY: un botón compacto en la barra («N sin cierre») que abre su hoja.
    await expect(page.locator("[data-sin-cierre]")).toContainText("sin cierre");
    await page.locator("[data-sin-cierre]").click();
    const sin = page.getByRole("dialog", { name: "Sin cierre registrado" });
    await expect(sin).toContainText(`Paciente Prueba Olvidada ${suf}`);
    await expect(sin).not.toContainText(`Paciente Prueba Suspendida ${suf}`);
    expect(await colisiones(page)).toEqual([]);
    await foto(page, "q3b-sin-cierre-1280");
    await sin
      .locator(".cz-set", { hasText: `Paciente Prueba Olvidada ${suf}` })
      .getByRole("link", { name: "Cerrar" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${olvidada.cirugia}$`));
    await expect(page.locator(".cz-top")).toContainText(`Paciente Prueba Olvidada ${suf}`);

    // 2. «Cerrar a mano» desde el detalle → no se operó → se suspendió → grupo → motivo → Guardar.
    await page.goto(`/quirofano?vista=dia&fecha=${sus.fecha}`);
    // QC1: programada de Piso, en su azul de siempre.
    await expect(chipDe(page, `Paciente Prueba Suspendida ${suf}`)).toHaveAttribute(
      "data-estado",
      "programada",
    );
    await chipDe(page, `Paciente Prueba Suspendida ${suf}`).click();
    await page.locator("[data-ms-cierre]").click();
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${sus.cirugia}$`));
    const t = contador();
    await t.toca(
      pregunta(page, "realizada").getByRole("button", { name: "No se operó", exact: true }),
    );
    await t.toca(page.getByRole("button", { name: /^Se suspendió/ }));
    await t.toca(pregunta(page, "grupo").getByRole("button", { name: "Recursos del hospital" }));
    await sinColisiones(page, "suspender");
    await page.setViewportSize({ width: 1280, height: 900 });
    await t.toca(
      pregunta(page, "causa").getByRole("button", { name: "Falta de tiempo quirúrgico" }),
    );
    await page.getByLabel("Nota").fill("Se alargó la cirugía anterior");
    await t.toca(page.getByRole("button", { name: "Guardar" }));
    await expect(page.getByRole("heading", { name: "Suspendida" })).toBeVisible();
    expect(t.n).toBe(5);
    await expect(
      page.getByText("Recursos del hospital · falta de tiempo quirúrgico"),
    ).toBeVisible();
    expect(estadoDe(sus.cirugia)).toBe("suspendida|-|-");
    // Piso: causa que no es del paciente → vuelve a listo (y se reprograma sin recapturar).
    await expect(page.getByText("En Piso vuelve a listo para programar")).toBeVisible();
    expect(psql(`select estado from public.estancias where id = '${pSus}'`)).toBe(
      "listo_para_programar",
    );

    // 1141 (Ángel, 18-dic): la suspendida libera su hueco (ya no es una cirugía del tablero), pero
    // en su día se sigue viendo ATENUADA en su lugar, en rojo y con su palabra.
    await page.goto(`/quirofano?vista=dia&fecha=${sus.fecha}`);
    await expect(noRealizadaDe(page, `Paciente Prueba Suspendida ${suf}`)).toHaveAttribute(
      "data-estado",
      "suspendida",
    );
    await expect(chipDe(page, `Paciente Prueba Suspendida ${suf}`)).toHaveCount(0);

    // 3. Vuelve a «Suspendidas» y se reprograma arrastrándola (la misma cirugía, sin recapturar).
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await abrirPorProgramar(page, "suspendidas");
    const fila = filaDeCola(page, sus.cirugia);
    await expect(fila).toContainText(`Paciente Prueba Suspendida ${suf}`);
    await foto(page, "q3b-suspendidas-1280");
    await soltarEn(page, fila, `${e.salaId}|${e.lunes}|matutino|1`);
    // Se sembró sin código (como las de antes de 1138): se pide en el mismo paso.
    await elegirOperacion(page.locator("[data-ms-hoja='codigo']"));
    await page.locator("[data-ms-guardar-codigo]").click();
    const dx = page.locator("[data-ms-hoja='codigo'] [data-codigo-diagnostico]");
    await dx.getByRole("combobox").fill("S52.5");
    await dx.locator('[role="option"][data-codigo="S52.5"]').first().click();
    await dx.getByRole("textbox", { name: /Complemento/ }).fill("Fractura de radio de prueba");
    await page.locator("[data-ms-guardar-codigo]").click();
    await expect
      .poll(() =>
        psql(`select c.estado || '|' || p.fecha from public.cirugias c
                join public.programaciones_quirofano p on p.cirugia_id = c.id and p.liberada_en is null
               where c.id = '${sus.cirugia}'`),
      )
      .toBe(`programada|${e.lunes}`);
    await expect
      .poll(() =>
        psql(`select procedimiento_planeado_cie9 from public.cirugias where id = '${sus.cirugia}'`),
      )
      .toBe("79.35");
    await expect(filaDeCola(page, sus.cirugia)).toHaveCount(0);

    // 4. Cancelada: no vuelve a ninguna cola.
    await page.goto(`/quirofano/cierre/${can.cirugia}`);
    await pregunta(page, "realizada")
      .getByRole("button", { name: "No se operó", exact: true })
      .click();
    await page.getByRole("button", { name: /^Se canceló/ }).click();
    await pregunta(page, "causa").getByRole("button", { name: "Negativa del paciente" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { name: "Cancelada" })).toBeVisible();
    // La cancelación es definitiva (el jefe, 11-dic; I4): no queda detenido ni vuelve a la cola.
    await expect(page.getByText("En Piso sigue en evolución, sin cirugía pendiente")).toBeVisible();
    expect(estadoDe(can.cirugia)).toBe("cancelada|-|-");
    expect(
      psql(`select count(*) from public.programar_detenciones
             where estancia_id = '${pCan}' and terminada_en is null`),
    ).toBe("0");
    expect(
      psql(`select estado || '|' || requiere_protocolo from public.estancias where id = '${pCan}'`),
    ).toBe("en_evolucion|false");
    // 1141: la cancelada tampoco ocupa su hueco; en su día se ve atenuada y tachada en su lugar.
    await page.goto(`/quirofano?vista=dia&fecha=${can.fecha}`);
    await expect(noRealizadaDe(page, `Paciente Prueba Cancelada ${suf}`)).toHaveAttribute(
      "data-estado",
      "cancelada",
    );
    await expect(chipDe(page, `Paciente Prueba Cancelada ${suf}`)).toHaveCount(0);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await abrirPorProgramar(page, "suspendidas");
    await expect(filaDeCola(page, can.cirugia)).toHaveCount(0);
    // Ya registrada: el cierre se ve, no se vuelve a llenar.
    await page.goto(`/quirofano/cierre/${can.cirugia}`);
    await expect(page.locator("[data-cierre-registrado='cancelada']")).toContainText(
      "Negativa del paciente",
    );
  });
});

/**
 * «¿Se hizo la cirugía planeada?» (Ángel, 18-dic: el médico que cierra tiene que ver cuál era la
 * planeada para contestar): un recuadro con «Planeada», el procedimiento con su código y
 * complemento, y el diagnóstico con el suyo; texto largo en dos renglones con «Ver todo»; la
 * cirugía vieja sin complemento muestra el nombre oficial. «No, fue otra» deja la planeada a la
 * vista y pide código y complemento de lo que se hizo. Al terminar y ya registrada: «Planeada» y
 * «Realizada». El encabezado corto (paciente · sala · hora) se queda pegado arriba al desplazar.
 * Las horas se siembran relativas a «ahora» (terminó hace una hora): no dependen del día ni la hora.
 */
const PLANEADA: Planeada = {
  diagnostico_cie10: "S52.5",
  diagnostico_texto: "Fractura de radio distal derecho",
  procedimiento_planeado_cie9: "79.32",
  procedimiento_planeado_texto: "RAFI de radio distal derecho con placa volar",
};
const LARGO =
  "RAFI de radio distal derecho con placa volar de ángulo fijo de 2.4 mm por abordaje de Henry modificado, " +
  "injerto óseo de cresta ilíaca ipsilateral, reparación del pronador cuadrado, revisión del túnel del carpo " +
  "con liberación del ligamento transverso y férula antebraquial en posición funcional";
const cat9 = (c: string) => psql(`select descripcion from public.cat_cie9 where codigo = '${c}'`);
const cat10 = (c: string) =>
  psql(`select descripcion from public.cat_diagnosticos where cie10 = '${c}'`);

/** Foto de lo que se ve (no de la página entera): CAPTURAS_DIR=<carpeta>. */
async function fotoVista(page: Page, nombre: string) {
  const dir = process.env.CAPTURAS_DIR;
  if (!dir) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/${nombre}.png` });
}

/** Sin colisiones a 1440, 1280, 820 y 390, claro y oscuro, con `enfoque` a la vista. */
async function revisar(page: Page, nombre: string, donde: string, enfoque?: Locator) {
  const tam = page.viewportSize()!;
  for (const ancho of [1440, 1280, 820, 390] as const)
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: tam.height });
      await page.emulateMedia({ colorScheme: tema });
      if (enfoque)
        await enfoque.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(150);
      expect(await colisiones(page, donde), `${nombre} · ${ancho} · ${tema}`).toEqual([]);
      if (ancho === 390 || ancho === 1280) await fotoVista(page, `${nombre}-${ancho}-${tema}`);
    }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(tam);
}

/** El residente abre el cierre con el QR de la hoja, en su teléfono ya registrado. */
async function abrirPorQr(page: Page, e: Escenario, cirugia: string) {
  const token = psql(
    `select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = '${cirugia}'`,
  );
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto(`/q/${token}`);
  await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}\\?via=qr$`));
}

/** El encabezado se ve entero, debajo de la barra de arriba, y nada lo tapa. */
async function encabezadoALaVista(page: Page) {
  return page.locator(".cz-top").evaluate((cab) => {
    const r = cab.getBoundingClientRect();
    const arriba = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const barra = [...document.querySelectorAll("header")]
      .filter((h) => h !== cab && getComputedStyle(h).position === "sticky")
      .map((h) => h.getBoundingClientRect())
      .filter((b) => b.height > 0)
      .reduce((m, b) => Math.max(m, b.bottom), 0);
    return {
      scrollY: Math.round(window.scrollY),
      tapado: !arriba || !cab.contains(arriba),
      debajoDeLaBarra: r.top >= barra - 1,
      top: Math.round(r.top),
      alto: Math.round(r.height),
    };
  });
}

test.describe("la planeada a la vista, por QR (390)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });

  test("código, complemento y diagnóstico; «No, fue otra» pide código y complemento; Planeada y Realizada al final", async ({
    page,
  }) => {
    const e = await sembrar();
    const nombre = `Paciente Prueba Planeada ${e.s.sufijo}`;
    const estancia = await pacienteListo(e, nombre, "306");
    const { cirugia } = programar(e, estancia, "now() - interval '3 hours'", PLANEADA);
    await abrirPorQr(page, e, cirugia);

    // Encabezado corto: paciente · sala · hora; el procedimiento ya no va ahí.
    await expect(page.locator(".cz-top")).toContainText(nombre);
    await expect(page.locator(".cz-top small")).toHaveText(/^Sala 1 · \d{2}:\d{2}$/);
    const p = pregunta(page, "planeada");
    await expect(p.locator("h3")).toHaveText("¿Se hizo la cirugía planeada?");
    const tarjeta = p.locator("[data-planeada]");
    await expect(tarjeta.locator(".cz-plan-k")).toHaveText("Planeada");
    await expect(tarjeta.locator("[data-procedimiento-planeado]")).toHaveText(
      "79.32 · RAFI de radio distal derecho con placa volar",
    );
    await expect(tarjeta.locator("[data-diagnostico-planeado]")).toHaveText(
      "Dx S52.5 · Fractura de radio distal derecho",
    );
    await expect(tarjeta.getByRole("button", { name: "Ver todo" })).toHaveCount(0);
    await expect(p.getByRole("button", { name: "Sí, esa", exact: true })).toBeVisible();
    await expect(p.getByRole("button", { name: "No, fue otra", exact: true })).toBeVisible();
    await revisar(page, "qk1-pregunta", "[data-cierre]", p);

    // «No, fue otra»: la planeada se queda a la vista; debajo, «¿Cuál se hizo?» con el buscador.
    await p.getByRole("button", { name: "No, fue otra", exact: true }).click();
    await expect(tarjeta).toBeVisible();
    await expect(p.locator("[data-cual-se-hizo] h4")).toHaveText("¿Cuál se hizo?");
    const op = p.locator('[data-buscador-cie="cie9"]');
    await expect(op.getByRole("combobox")).toBeVisible();
    await pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }).click();
    await pregunta(page, "sangrado").getByRole("button", { name: "100 ml" }).click();
    await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
    await pregunta(page, "sale")
      .getByRole("button", { name: /^Prealta/ })
      .click();
    // Sin código no se guarda; «Falta:» dice el nombre de la pregunta.
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.locator(".cz-g small")).toHaveText("Falta: ¿Cuál se hizo?");
    await expect(p.getByRole("alert")).toHaveText("Falta buscar la cirugía que se hizo.");
    await op.getByRole("combobox").fill("79.35");
    await op.getByRole("option").filter({ hasText: "79.35" }).first().click();
    await expect(op.getByRole("combobox")).toHaveCount(0);
    // Con código y sin complemento, tampoco.
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.locator(".cz-g small")).toHaveText("Falta: ¿Cuál se hizo? (complemento)");
    await expect(p).toContainText("Falta el complemento de la operación");
    await expect(tarjeta).toBeVisible();
    await revisar(page, "qk1-no-fue-otra", "[data-cierre]", tarjeta);
    // El lado se compara con el del diagnóstico planeado: se avisa, sin detener.
    await op.getByLabel("Complemento").fill("Clavo centromedular de fémur izquierdo");
    await expect(op.locator('[data-aviso-lado="distintos"]')).toBeVisible();
    await op.getByLabel("Complemento").fill("Clavo centromedular de fémur derecho");
    await expect(op.locator("[data-aviso-lado]")).toHaveCount(0);
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();

    // Al terminar: lo que quedó registrado, planeada y realizada.
    const fin = page.locator("[data-cirugia-registrada]");
    await expect(fin.locator('[data-cirugia-fila="Planeada"]')).toHaveText(
      "Planeada79.32 · RAFI de radio distal derecho con placa volar",
    );
    await expect(fin.locator('[data-cirugia-fila="Realizada"]')).toHaveText(
      "Realizada79.35 · Clavo centromedular de fémur derecho",
    );
    await revisar(page, "qk1-cerrada", "[data-cierre-terminado]");
    expect(
      psql(`select fue_la_planeada || '|' || procedimiento_realizado_cie9 || '|' || procedimiento_realizado_texto
              from public.cirugias where id = '${cirugia}'`),
    ).toBe("false|79.35|Clavo centromedular de fémur derecho");

    // Ya registrada: lo mismo.
    await page.goto(`/quirofano/cierre/${cirugia}`);
    const reg = page.locator("[data-cierre-registrado='realizada']");
    await expect(reg.locator('[data-cirugia-fila="Planeada"]')).toContainText(
      "79.32 · RAFI de radio distal derecho con placa volar",
    );
    await expect(reg.locator('[data-cirugia-fila="Realizada"]')).toContainText(
      "79.35 · Clavo centromedular de fémur derecho",
    );
    await expect(reg.locator(".cz-top")).not.toContainText("RAFI");
    await revisar(page, "qk1-registrada", "[data-cierre-registrado]");
  });

  test("complemento largo: dos renglones y «Ver todo»; el encabezado se queda arriba y no tapa lo enfocado", async ({
    page,
  }) => {
    const e = await sembrar();
    const nombre = `Paciente Prueba Largo ${e.s.sufijo}`;
    const estancia = await pacienteListo(e, nombre, "307");
    const { cirugia } = programar(e, estancia, "now() - interval '3 hours'", {
      ...PLANEADA,
      procedimiento_planeado_texto: LARGO,
    });
    psql(`insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado)
          values ('${e.unidadId}', '${e.servicioId}', 'piso', '${cirugia}', '${estancia}', 'Placa volar 2.4 mm', 'solicitado')`);
    await abrirPorQr(page, e, cirugia);
    const p = pregunta(page, "planeada");
    const tarjeta = p.locator("[data-planeada]");
    const texto = tarjeta.locator(".cz-plan-p");
    // Dos renglones (21 px cada uno) con «…»; el texto completo está en la página.
    await expect(tarjeta.locator("[data-procedimiento-planeado]")).toHaveText(`79.32 · ${LARGO}`);
    const ver = tarjeta.getByRole("button", { name: "Ver todo" });
    await expect(ver).toBeVisible();
    await expect(ver).toHaveAttribute("aria-expanded", "false");
    expect(await texto.evaluate((el) => Math.round(el.getBoundingClientRect().height))).toBe(42);
    await revisar(page, "qk1-largo", "[data-cierre]", p);
    await ver.click();
    await expect(tarjeta.getByRole("button", { name: "Ver menos" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(
      await texto.evaluate(
        (el) => el.getBoundingClientRect().height > 42 && el.scrollHeight <= el.clientHeight + 1,
      ),
    ).toBe(true);
    await revisar(page, "qk1-largo-abierto", "[data-cierre]", p);
    await tarjeta.getByRole("button", { name: "Ver menos" }).click();
    await expect(ver).toBeVisible();

    // Encabezado fijo: al bajar hasta «Material usado» sigue arriba, debajo de la barra, sin taparse.
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: 390, height: 700 });
      await page.emulateMedia({ colorScheme: tema });
      await pregunta(page, "material").evaluate((el) =>
        el.scrollIntoView({ block: "start", behavior: "instant" }),
      );
      await page.waitForTimeout(200);
      const cab = await encabezadoALaVista(page);
      expect(cab.scrollY, tema).toBeGreaterThan(400);
      expect(cab.tapado, tema).toBe(false);
      expect(cab.debajoDeLaBarra, tema).toBe(true);
      // Y no tapa la pregunta que se trajo a la vista.
      const tituloMaterial = await pregunta(page, "material")
        .locator("h3")
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(tituloMaterial, tema).toBeGreaterThanOrEqual(cab.top + cab.alto);
      await expect(page.locator(".cz-top")).toContainText(nombre);
      expect(await colisiones(page, "[data-cierre]"), `encabezado fijo · ${tema}`).toEqual([]);
      await fotoVista(page, `qk1-encabezado-fijo-390-${tema}`);
    }
    await page.emulateMedia({ colorScheme: "light" });

    // Con el teclado abierto (la ventana se encoge): lo enfocado queda entre el encabezado y «Guardar».
    await pregunta(page, "complicaciones").getByRole("button", { name: "Sí", exact: true }).click();
    await page.setViewportSize({ width: 390, height: 420 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByLabel("Cuál complicación").focus();
    await page.waitForTimeout(200);
    const caja = await page.getByLabel("Cuál complicación").evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cab = document.querySelector(".cz-top")!.getBoundingClientRect();
      const pie = document.querySelector(".cz-g")!.getBoundingClientRect();
      return { arriba: r.top >= cab.bottom - 1, abajo: r.bottom <= pie.top + 1 };
    });
    expect(caja).toEqual({ arriba: true, abajo: true });
    expect((await encabezadoALaVista(page)).tapado).toBe(false);
    await fotoVista(page, "qk1-teclado-390-light");
  });
});

test.describe("la planeada a la vista, a mano (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

  test("cirugía vieja sin complemento: el nombre oficial; complemento largo con «Ver todo»; encabezado fijo", async ({
    page,
  }) => {
    const e = await sembrar();
    const suf = e.s.sufijo;
    const pVieja = await pacienteListo(e, `Paciente Prueba Vieja ${suf}`, "308");
    const pLarga = await pacienteListo(e, `Paciente Prueba Larga ${suf}`, "309");
    const vieja = programar(e, pVieja, "now() - interval '3 hours'", {
      diagnostico_cie10: "S72.3",
      diagnostico_texto: null,
      procedimiento_planeado_cie9: "79.35",
      procedimiento_planeado_texto: null,
    });
    const larga = programar(e, pLarga, "now() - interval '6 hours'", {
      ...PLANEADA,
      procedimiento_planeado_texto: LARGO,
    });
    await entrarJefe(page, e.j);

    await page.goto(`/quirofano/cierre/${vieja.cirugia}`);
    const p = pregunta(page, "planeada");
    const tarjeta = p.locator("[data-planeada]");
    await expect(tarjeta.locator("[data-procedimiento-planeado]")).toHaveText(
      `79.35 · ${cat9("79.35")}`,
    );
    await expect(tarjeta.locator("[data-diagnostico-planeado]")).toHaveText(
      `Dx S72.3 · ${cat10("S72.3")}`,
    );
    await revisar(page, "qk1-sin-complemento", "[data-cierre]", p);

    await page.goto(`/quirofano/cierre/${larga.cirugia}`);
    await expect(tarjeta.getByRole("button", { name: "Ver todo" })).toBeVisible();
    expect(
      await tarjeta
        .locator(".cz-plan-p")
        .evaluate((el) => Math.round(el.getBoundingClientRect().height)),
    ).toBe(42);
    await revisar(page, "qk1-largo-mano", "[data-cierre]", p);

    // El encabezado se queda debajo de la barra superior del jefe al desplazar.
    await pregunta(page, "material").evaluate((el) =>
      el.scrollIntoView({ block: "start", behavior: "instant" }),
    );
    await page.waitForTimeout(200);
    const cab = await encabezadoALaVista(page);
    expect(cab.scrollY).toBeGreaterThan(200);
    expect(cab.tapado).toBe(false);
    expect(cab.debajoDeLaBarra).toBe(true);
    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      await fotoVista(page, `qk1-encabezado-fijo-1280-${tema}`);
    }
  });
});
