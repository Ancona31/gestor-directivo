import { chipDe } from "./apoyo/mi-servicio";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { EXPLICACION_COMPLEMENTO, NOTA_CODIGO } from "../src/lib/dominio/complemento";
import { colisiones } from "./apoyo/colisiones";
import { textoDePdf } from "./apoyo/impresion";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  clienteAnonimo,
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";
import { porDentro } from "./apoyo/por-dentro";

/**
 * Código y complemento (1134–1135; decisión de Ángel, 18-dic-2026). De cada cirugía se guardan el
 * CÓDIGO (CIE-10 del diagnóstico, CIE-9 de la operación) y el COMPLEMENTO del médico; el nombre del
 * catálogo no se copia. En el buscador: al elegir se ve el código con su nombre OFICIAL; el
 * complemento trae lo tecleado, con el cursor al final (Ángel, 26-dic); «Cambiar» reemplaza código y
 * nombre sin tocar lo que el médico editó. Se comprueba en la BASE y en lo que se ve: el
 * concentrado, el tablero y la hoja quirúrgica (código + complemento; sin complemento —datos de
 * antes—, código + nombre OFICIAL). 1136: el complemento es OBLIGATORIO (la etiqueta dice qué es
 * y por qué); el nombre común de la lista del servicio solo sirve para encontrar el código y nunca
 * es el nombre que se ve. Contra el Supabase local, con datos ficticios; nada depende de la hora.
 *
 * Capturas opcionales: CAPTURAS_DIR=<carpeta> (deviceScaleFactor 2).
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
const cat9 = (c: string) => psql(`select descripcion from public.cat_cie9 where codigo = '${c}'`);
const cat10 = (c: string) =>
  psql(`select descripcion from public.cat_diagnosticos where cie10 = '${c}'`);

/** «AAAA-MM-DD» de hace `dias` días (la base revisa con el día de la unidad: margen amplio). */
function haceDias(dias: number): string {
  return new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
}

async function foto(page: Page, nombre: string, donde?: Locator) {
  const dir = process.env.CAPTURAS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(350);
  const ruta = path.join(dir, `${nombre}.png`);
  if (donde) await donde.screenshot({ path: ruta });
  else await page.screenshot({ path: ruta, fullPage: true });
}

/** Ningún texto encimado en esos anchos, claro y oscuro (regla del jefe). */
async function sinColisiones(page: Page, nombre: string, donde?: string) {
  for (const ancho of [1440, 1280, 820, 390])
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: tema });
      await page.waitForTimeout(200);
      expect(await colisiones(page, donde), `${nombre} · ${ancho} · ${tema}`).toEqual([]);
    }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
}

/** El bloque del buscador de un catálogo dentro de `raiz`. */
const bloque = (raiz: Page | Locator, cat: "cie10" | "cie9") =>
  raiz.locator(`[data-buscador-cie="${cat}"]`);

/** Escribe en el buscador y elige la opción con ese código. */
async function elegir(b: Locator, escrito: string, codigo: string) {
  const campo = b.getByRole("combobox");
  await campo.fill(escrito);
  const opcion = b.getByRole("option").filter({ hasText: codigo }).first();
  await expect(opcion).toBeVisible();
  await opcion.click();
  await expect(b.getByRole("combobox")).toHaveCount(0);
  await expect(b.getByText(codigo, { exact: true })).toBeVisible();
}

async function eleccion(page: Page, grupo: string, opcion: string) {
  const grupoLoc = page.getByRole("radiogroup", { name: grupo });
  await grupoLoc
    .locator("label")
    .filter({ hasText: new RegExp(`^${opcion}$`) })
    .click();
  await expect(grupoLoc.getByRole("radio", { name: opcion, exact: true })).toBeChecked();
}

async function palomear(page: Page, punto: "laboratorios" | "vpo" | "vpa", f: string) {
  const fila = page.locator(`[data-punto="${punto}"]`);
  await fila.locator(`[data-fecha="${punto}"]`).fill(f);
}

/** Lo que no es diagnóstico ni operación (todo completo y vigente). */
async function llenarResto(page: Page, nss: string, nombre: string) {
  await page.locator('[data-campo="nss"]').fill(nss);
  await page.locator('[data-campo="agregado"]').fill("1m1985or");
  await page.locator('[data-campo="nombre"]').fill(nombre);
  await page.locator('[data-campo="telefono"]').fill("9990000001");
  await eleccion(page, "¿Requiere material de osteosíntesis?", "No");
  await eleccion(page, "¿Está incapacitado?", "No");
  await eleccion(page, "Prioridad", "Puede esperar");
  await eleccion(page, "Ruta", "Ambulatoria");
  await palomear(page, "laboratorios", haceDias(20));
  await palomear(page, "vpo", haceDias(30));
  await palomear(page, "vpa", haceDias(10));
}

async function enviar(page: Page, nombre: string) {
  await expect(page.getByText("Todo completo y vigente.")).toBeVisible();
  await page.locator("[data-enviar]").click();
  await expect(page.locator("[data-solicitud-enviada]")).toContainText(
    `${nombre} ya está en la cola de consulta externa`,
    { timeout: 30_000 },
  );
}

/** Deja la cirugía de ese paciente sin complemento (como los datos de antes de 1136). */
const vaciarComplemento = (nombre: string) =>
  psql(`update public.cirugias c set diagnostico_texto = null, procedimiento_planeado_texto = null
          from public.pacientes p where p.id = c.paciente_id and p.nombre_completo = '${nombre}'`);

/** Código y complemento guardados de la cirugía de ese paciente («∅» = vacío). */
const guardado = (nombre: string) =>
  psql(`select c.diagnostico_cie10 || '|' || coalesce(c.diagnostico_texto, '∅') || '|'
               || c.procedimiento_planeado_cie9 || '|' || coalesce(c.procedimiento_planeado_texto, '∅')
          from public.cirugias c join public.pacientes p on p.id = c.paciente_id
         where p.nombre_completo = '${nombre}'`);

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** El quirófano de la unidad estrenado y una sala fija del servicio. */
function estrenarQuirofano(j: Jefatura) {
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
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  return { servicioId, unidadId, salaId };
}

test.describe("solicitud de consulta externa (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

  test("código y complemento hasta la base, el concentrado, el tablero y la hoja quirúrgica", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const q = estrenarQuirofano(j);
    const sufijo = randomUUID().slice(0, 5);
    const conComplemento = `Paciente Prueba Complemento ${sufijo}`;
    const sinComplemento = `Paciente Prueba Sin Complemento ${sufijo}`;
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);

    // ── 1. Con complemento: elegir por texto (CIE-10) y por jerga (CIE-9) ───────────────────────
    await page.goto("/quirofano/solicitar");
    const dx = bloque(page, "cie10");
    const op = bloque(page, "cie9");
    await elegir(dx, "estenosis espinal", "M48.0");
    // El nombre del catálogo; lo escrito ya es el complemento, con el cursor al final.
    await expect(dx.locator("[data-nombre-catalogo]")).toHaveText(cat10("M48.0"));
    await expect(dx.getByLabel("Complemento")).toHaveValue("Estenosis espinal");
    await expect(dx.getByLabel("Complemento")).toBeFocused();
    // Una estenosis no tiene lado: ni pregunta ni aviso.
    await expect(page.getByText("¿De qué lado?")).toHaveCount(0);
    await expect(dx.locator("[data-aviso-lado]")).toHaveCount(0);
    // 1136: obligatorio, con su paréntesis de qué es y por qué; bajo el código, la nota.
    await expect(dx.locator("[data-explicacion-complemento]")).toHaveText(
      EXPLICACION_COMPLEMENTO.cie10,
    );
    await expect(dx.locator("[data-nota-codigo]")).toHaveText(NOTA_CODIGO.cie10);
    await page.keyboard.type(" L4-L5 Schizas C");

    // La jerga: «RAFI de radio» → 79.32 con el nombre oficial (NO «RAFI de radio»).
    await elegir(op, "RAFI de radio", "79.32");
    await expect(op.locator("[data-nombre-catalogo]")).toHaveText(cat9("79.32"));
    await expect(op.getByLabel("Complemento")).toHaveValue("RAFI de radio");
    await expect(op.getByRole("button", { name: "Añadir al complemento" })).toHaveCount(0);
    await foto(page, "01-buscador-recien-elegido", page.locator('section[aria-label="Cirugía"]'));
    await page.keyboard.type(" distal");
    await expect(op.getByLabel("Complemento")).toHaveValue("RAFI de radio distal");

    // «Cambiar» por código: el código y el nombre se reemplazan; lo escrito por el médico se queda.
    await op.getByRole("button", { name: "Cambiar" }).click();
    await expect(op.getByRole("combobox")).toBeFocused();
    await expect(op.getByRole("combobox")).toHaveValue("");
    await elegir(op, "81.08", "81.08");
    await expect(op.locator("[data-nombre-catalogo]")).toHaveText(cat9("81.08"));
    await expect(op.getByText("79.32", { exact: true })).toHaveCount(0);
    await expect(op.getByText(cat9("79.32"))).toHaveCount(0);
    await expect(op.getByLabel("Complemento")).toHaveValue("RAFI de radio distal");
    await expect(op.getByText("Cambió solo el código.")).toBeVisible();
    // Borra lo que ya no aplica y escribe el suyo.
    await op
      .getByLabel("Complemento")
      .fill("Instrumentación transpedicular L4-L5 con resección del arco posterior");
    await llenarResto(page, "4316207758", conComplemento);
    await foto(
      page,
      "02-formulario-con-complemento",
      page.locator('section[aria-label="Cirugía"]'),
    );
    await sinColisiones(page, "formulario con complemento", 'section[aria-label="Cirugía"]');
    await enviar(page, conComplemento);
    expect(guardado(conComplemento)).toBe(
      "M48.0|Estenosis espinal L4-L5 Schizas C|81.08|Instrumentación transpedicular L4-L5 con resección del arco posterior",
    );

    // ── 2. Sin complemento no se envía; el lo escrito al buscar ya lo llena ───────────────────────
    await page.goto("/quirofano/solicitar");
    // Buscado por su código no hay texto que poner: el complemento queda vacío.
    await elegir(bloque(page, "cie10"), "S52.5", "S52.5");
    await expect(bloque(page, "cie10").getByLabel("Complemento")).toHaveValue("");
    await elegir(bloque(page, "cie9"), "reduccion abierta femur", "79.35");
    await expect(bloque(page, "cie9").getByLabel("Complemento")).toHaveValue(
      "Reducción abierta fémur",
    );
    await llenarResto(page, "4316207766", sinComplemento);
    await expect(page.getByText("Todo completo y vigente.")).toHaveCount(0);
    await page.locator("[data-enviar]").click();
    await expect(page.getByText(/Falta el complemento del diagnóstico/).first()).toBeVisible();
    await expect(page.getByText(/Falta el complemento de la operación/)).toHaveCount(0);
    // Igual al nombre del código ya se acepta (Ángel, 26-dic); el lado se avisa sin detener.
    await bloque(page, "cie10").getByLabel("Complemento").fill(cat10("S52.5").toUpperCase());
    await expect(page.getByText(/Falta el complemento|no puede ser solo el nombre/)).toHaveCount(0);
    await expect(page.getByText("Todo completo y vigente.")).toBeVisible();
    await expect(bloque(page, "cie9").locator('[data-aviso-lado="falta"]')).toBeVisible();
    await bloque(page, "cie10").getByLabel("Complemento").fill("Fractura de radio distal derecho");
    await expect(bloque(page, "cie9").locator("[data-aviso-lado]")).toHaveCount(0);
    // El lado del diagnóstico pasa solo a la operación, a la vista.
    await expect(bloque(page, "cie9").getByLabel("Complemento")).toHaveValue(
      "Reducción abierta fémur derecho",
    );
    await expect(bloque(page, "cie9").locator("[data-lado-puesto]")).toBeVisible();
    await sinColisiones(
      page,
      "formulario con el lado puesto solo",
      'section[aria-label="Cirugía"]',
    );
    await enviar(page, sinComplemento);
    expect(guardado(sinComplemento)).toBe(
      "S52.5|Fractura de radio distal derecho|79.35|Reducción abierta fémur derecho",
    );
    // Un registro de antes, sin complemento: se ve con el nombre oficial.
    vaciarComplemento(sinComplemento);
    expect(guardado(sinComplemento)).toBe("S52.5|∅|79.35|∅");

    // ── 3. Lo que se ve: concentrado (lista y detalle) ─────────────────────────────────────────
    await entrarJefe(page, j);
    await page.goto("/quirofano/solicitudes");
    const filas = page.locator("[data-tabla] tbody tr[data-solicitud]");
    const fCon = filas.filter({ hasText: conComplemento });
    const fSin = filas.filter({ hasText: sinComplemento });
    await expect(fCon.locator(".cs-c-dx")).toContainText("M48.0");
    await expect(fCon.locator(".cs-c-dx")).toContainText("Estenosis espinal L4-L5 Schizas C");
    await expect(fCon.locator(".cs-c-cx")).toContainText("81.08");
    await expect(fCon.locator(".cs-c-cx")).toContainText("Instrumentación transpedicular L4-L5");
    await expect(fSin.locator(".cs-c-dx")).toContainText("S52.5");
    await expect(fSin.locator(".cs-c-dx")).toContainText(cat10("S52.5"));
    await expect(fSin.locator(".cs-c-cx")).toContainText("79.35");
    await expect(fSin.locator(".cs-c-cx")).toContainText(cat9("79.35"));
    await foto(page, "03-concentrado");
    await fCon.locator(".cs-nom").click();
    const detalle = page.locator("[data-detalle]");
    await expect(detalle).toHaveAttribute("data-abierto", "");
    await expect(detalle).toContainText("CIE-9 81.08");
    await expect(detalle).toContainText("Complemento del médico");
    await expect(detalle).toContainText(
      "Instrumentación transpedicular L4-L5 con resección del arco posterior",
    );
    await expect(detalle).toContainText("Estenosis espinal L4-L5 Schizas C");
    await expect(detalle.locator("[data-sin-complemento]")).toHaveCount(0);
    await page.waitForTimeout(450);
    expect(await colisiones(page, "[data-detalle]")).toEqual([]);
    await foto(page, "04-concentrado-detalle", detalle);
    await detalle.getByRole("button", { name: "Cerrar" }).click();
    // El de antes, sin complemento: la marca discreta en el detalle del jefe.
    await fSin.locator(".cs-nom").click();
    await expect(detalle).toHaveAttribute("data-abierto", "");
    await expect(detalle.locator("[data-sin-complemento]")).toHaveCount(2);
    await detalle.getByRole("button", { name: "Cerrar" }).click();

    // ── 4. Programadas mañana: el tablero y la hoja quirúrgica ─────────────────────────────────
    const manana = fecha(psql(`select app.hoy_de_la_unidad('${q.unidadId}') + 1`));
    const jefe = clienteAnonimo();
    const { error: eJ } = await jefe.auth.signInWithPassword({
      email: j.correo,
      password: j.contrasena,
    });
    expect(eJ).toBeNull();
    const cirugias: Record<string, string> = {};
    for (const [i, nombre] of [conComplemento, sinComplemento].entries()) {
      cirugias[nombre] = uuid(
        psql(`select c.id from public.cirugias c join public.pacientes p on p.id = c.paciente_id
               where p.nombre_completo = '${nombre}'`),
      );
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: manana, p_minuto: i ? 660 : 480 });
      porDentro(j.correo, "fn_programar", {
        p_cirugia: cirugias[nombre]!,
        p_estancia: null,
        p_sala: q.salaId,
        p_inicio: String(inicio),
        p_duracion_min: 120,
        p_clave: randomUUID(),
      });
    }
    await page.goto(`/quirofano?vista=dia&fecha=${manana}`);
    const tCon = chipDe(page, conComplemento);
    const tSin = chipDe(page, sinComplemento);
    await expect(tCon.locator(".ms-chip-c")).toHaveText(
      /^81\.08\s*Instrumentación transpedicular L4-L5/,
    );
    await expect(tSin.locator(".ms-chip-c")).toHaveText(/^79\.35/);
    // El diagnóstico, en la ficha, con su código y su complemento.
    await tCon.click();
    await expect(page.getByRole("dialog").locator("[data-ms-datos]")).toContainText(
      /M48\.0\s*Estenosis espinal L4-L5 Schizas C/,
    );
    await page.keyboard.press("Escape");
    await page.mouse.move(1, 1);
    await foto(page, "05-tablero-dia");
    for (const ancho of [1440, 1280, 820, 390])
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(250);
        expect(await colisiones(page), `tablero · ${ancho} · ${tema}`).toEqual([]);
      }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });

    // La hoja quirúrgica: código y complemento; sin complemento, código y nombre del catálogo.
    const hoja = async (cirugia: string) => {
      const r = await page.request.get(
        `/api/quirofano/pdf?tipo=hoja_quirurgica&cirugia=${cirugia}`,
      );
      expect(r.status()).toBe(200);
      return textoDePdf(Buffer.from(await r.body()));
    };
    const hCon = (await hoja(cirugias[conComplemento]!)).replace(/\s+/g, " ");
    expect(hCon).toContain("CIE-9 81.08");
    expect(hCon).toContain("CIE-10 M48.0");
    expect(hCon).toContain("Instrumentación transpedicular L4-L5 con resección del arco posterior");
    expect(hCon).toContain("Estenosis espinal L4-L5 Schizas C");
    expect(hCon).not.toContain("RAFI de radio");
    const hSin = (await hoja(cirugias[sinComplemento]!)).replace(/\s+/g, " ");
    expect(hSin).toContain("CIE-9 79.35");
    expect(hSin).toContain(cat9("79.35"));
    expect(hSin).toContain("CIE-10 S52.5");
    expect(hSin).toContain(cat10("S52.5"));
    expect(hSin).not.toContain("Reducción abierta fémur");
    if (process.env.CAPTURAS_DIR) {
      // La primera hoja como imagen (pdftoppm), para revisarla a ojo.
      const r = await page.request.get(
        `/api/quirofano/pdf?tipo=hoja_quirurgica&cirugia=${cirugias[conComplemento]}`,
      );
      const archivo = path.join(process.env.CAPTURAS_DIR, "06-hoja-quirurgica.pdf");
      writeFileSync(archivo, Buffer.from(await r.body()));
      execFileSync("pdftoppm", [
        "-r",
        "150",
        "-png",
        "-f",
        "1",
        "-l",
        "1",
        archivo,
        path.join(process.env.CAPTURAS_DIR, "06-hoja-quirurgica"),
      ]);
    }
  });
});

test.describe("Mis solicitudes (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

  // 1136: «Mis solicitudes» pinta código + complemento o, sin complemento (datos de antes), código
  // + el nombre OFICIAL, nunca el de la lista del servicio. Elegir una opción «del servicio» en el
  // buscador fija el código con su nombre oficial.
  test("código y complemento; sin complemento, el oficial (nunca el de la lista del servicio)", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const q = estrenarQuirofano(j);
    const sufijo = randomUUID().slice(0, 5);
    const conComplemento = `Paciente Prueba Mis Con ${sufijo}`;
    const sinComplemento = `Paciente Prueba Mis Sin ${sufijo}`;
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);

    await page.goto("/quirofano/solicitar");
    await elegir(bloque(page, "cie10"), "M48.0", "M48.0");
    await bloque(page, "cie10").getByLabel("Complemento").fill("Estenosis L4-L5 Schizas C");
    await elegir(bloque(page, "cie9"), "81.08", "81.08");
    await bloque(page, "cie9").getByLabel("Complemento").fill("Artrodesis L4-L5 con TLIF");
    await llenarResto(page, "4316207774", conComplemento);
    await enviar(page, conComplemento);
    // Una opción de la lista del servicio («nombre común»): se encuentra por ese nombre, pero al
    // elegir queda el código con su nombre OFICIAL.
    const propio = `Clavo de fémur ficticio ${sufijo}`;
    psql(`insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, cie9mc, region_anatomica, complejidad)
          values ('${q.unidadId}', '${q.servicioId}', '${propio}', '79.35', 'femur', 'mayor')`);
    await page.goto("/quirofano/solicitar");
    await elegir(bloque(page, "cie10"), "S52.5", "S52.5");
    const op = bloque(page, "cie9");
    await op.getByRole("combobox").fill(propio);
    const delServicio = op.getByRole("option").filter({ hasText: "del servicio" }).first();
    await expect(delServicio).toContainText(propio);
    await delServicio.click();
    await expect(op.locator("[data-nombre-catalogo]")).toHaveText(cat9("79.35"));
    await expect(op.locator("[data-nombre-catalogo]")).not.toContainText(propio);
    // Lo que se escribió (su nombre común) ya es el complemento.
    await expect(op.getByLabel("Complemento")).toHaveValue(propio);
    await bloque(page, "cie10").getByLabel("Complemento").fill("Fractura de radio provisional");
    await op.getByLabel("Complemento").fill("Provisional");
    await llenarResto(page, "4316207782", sinComplemento);
    await enviar(page, sinComplemento);
    vaciarComplemento(sinComplemento);
    expect(guardado(sinComplemento)).toBe("S52.5|∅|79.35|∅");
    // Elegido de la lista del servicio: su id y el código oficial.
    expect(
      psql(`select c.procedimiento_planeado_id is not null from public.cirugias c
              join public.pacientes x on x.id = c.paciente_id where x.nombre_completo = '${sinComplemento}'`),
    ).toBe("t");

    const fila = (nombre: string) => page.locator("tr[data-solicitud]", { hasText: nombre });
    const detalle = page.locator("[data-detalle-solicitud]");
    async function abrir(nombre: string) {
      await fila(nombre).click({ position: { x: 24, y: 18 } });
      await expect(detalle).toBeVisible();
    }
    async function cerrar() {
      await page.keyboard.press("Escape");
      await expect(detalle).toHaveCount(0);
    }

    // ── Con complemento: código + complemento (lista y detalle) ─────────────────────────────────
    await page.goto("/quirofano/mis-solicitudes");
    await expect(page.locator("[data-mis-solicitudes]")).toBeVisible();
    await expect(fila(conComplemento).locator(".cs-c-cx")).toHaveText(
      /^(CIE-9 )?81\.08\s*Artrodesis L4-L5 con TLIF$/,
    );
    await expect(fila(conComplemento).locator(".cs-c-cx .cs-cod")).toHaveText("81.08");
    await abrir(conComplemento);
    // El mismo detalle que la jefatura: el nombre oficial y, aparte, el complemento.
    await expect(detalle.locator(".cs-bloque").nth(0)).toContainText("CIE-10 M48.0");
    await expect(detalle.locator(".cs-bloque").nth(1)).toContainText("CIE-9 81.08");
    await expect(detalle.locator(".cs-comp").nth(0)).toContainText("Estenosis L4-L5 Schizas C");
    await expect(detalle.locator(".cs-comp").nth(1)).toContainText("Artrodesis L4-L5 con TLIF");
    await foto(page, "07-mis-solicitudes-detalle-con-complemento");
    await sinColisiones(page, "mis solicitudes · detalle con complemento", "[data-detalle]");
    await cerrar();

    // ── Sin complemento (elegido de la lista del servicio): el nombre OFICIAL, nunca el de la lista ─
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await expect(fila(sinComplemento).locator(".cs-c-cx")).toHaveText(
      new RegExp(`^(CIE-9 )?79\\.35\\s*${esc(cat9("79.35"))}$`),
    );
    await expect(fila(sinComplemento)).not.toContainText(propio);
    await abrir(sinComplemento);
    await expect(detalle.locator(".cs-bloque").nth(0)).toHaveText(
      new RegExp(`^CIE-10 S52\\.5\\s*${esc(cat10("S52.5"))}$`),
    );
    await expect(detalle.locator(".cs-bloque").nth(1)).toHaveText(
      new RegExp(`^(CIE-9 )?79\\.35\\s*${esc(cat9("79.35"))}$`),
    );
    await expect(detalle).not.toContainText(propio);
    await foto(page, "08-mis-solicitudes-detalle-sin-complemento");
    await sinColisiones(page, "mis solicitudes · detalle sin complemento", "[data-detalle]");
    await cerrar();
    await foto(page, "09-mis-solicitudes");
    await sinColisiones(page, "mis solicitudes · lista", "[data-concentrado]");
  });
});

test.describe("cierre: no fue la planeada (390)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });

  test("otra operación: código del catálogo y complemento obligatorio; cambiar no deja el anterior", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const q = estrenarQuirofano(j);
    const medicos = await Promise.all(
      j.medicos.map(async (nombre) => ({ id: await idDe(q.servicioId, nombre), nombre })),
    );
    const s = {
      servicioId: q.servicioId,
      unidadId: q.unidadId,
      residente: j.residente,
      medicos,
      sufijo: randomUUID().slice(0, 6),
    };
    const nombre = `Paciente Prueba Cierre Código ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: "311",
      protocolo: true,
      ingresoHaceHoras: 30,
    });
    await completarProtocolo(s, estanciaId);
    // Programada en el código 79.35 con su complemento; terminó hace una hora.
    const cirugia = uuid(
      psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                         diagnostico_cie10, procedimiento_planeado_cie9,
                                         procedimiento_planeado_texto, cirujano_id, modalidad)
            select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'S72.3', '79.35',
                   'Clavo centromedular de fémur', e.medico_tratante_id, 'hospitalizacion'
              from public.estancias e where e.id = '${uuid(estanciaId)}'
            returning id`),
    );
    const dia = fecha(
      psql(`with i as (select date_trunc('hour', now() - interval '3 hours') as t),
                 u as (select x.* from i, app.quirofano_ubicar('${q.unidadId}', i.t) x),
                 p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                                                                    sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
                       select '${q.unidadId}', '${q.servicioId}', s.fija_servicio_hospital_id, s.id, u.fecha, u.turno,
                              i.t, i.t + interval '2 hours', '${cirugia}', 'programada'
                         from public.salas s, i, u where s.id = '${q.salaId}'
                       returning id, fecha)
            update public.cirugias c set programacion_actual_id = p.id from p
             where c.id = '${cirugia}' returning p.fecha`),
    );
    psql(`select app.preparar_cirugia_interna('${cirugia}', '${dia}')`);
    const token = psql(
      `select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = '${cirugia}'`,
    );
    await page.goto(`/e/${await crearEnlacePersona(q.servicioId, j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(`/q/${token}`);
    await expect(page.getByRole("heading", { level: 1, name: "¿Cómo terminó?" })).toBeVisible();

    const pregunta = (id: string) => page.locator(`[data-pregunta="${id}"]`);
    await pregunta("planeada").getByRole("button", { name: "No, fue otra", exact: true }).click();
    const op = bloque(page, "cie9");
    // Por jerga: «RAFI de fémur» → 79.35 no; se hizo otra: «retiro de clavo centromedular de fémur».
    await elegir(op, "retiro de clavo centromedular de fémur", "78.65");
    await expect(op.locator("[data-nombre-catalogo]")).toHaveText(cat9("78.65"));
    await expect(op.getByLabel("Complemento")).toHaveValue(
      "Retiro de clavo centromedular de fémur",
    );
    // Se equivocó y no había tocado el texto: cambia por código; nada del anterior queda.
    await op.getByRole("button", { name: "Cambiar" }).click();
    await elegir(op, "79.36", "79.36");
    await expect(op.locator("[data-nombre-catalogo]")).toHaveText(cat9("79.36"));
    await expect(op.getByText("78.65", { exact: true })).toHaveCount(0);
    await expect(op.getByLabel("Complemento")).toHaveValue("");
    expect(await colisiones(page, "[data-cierre]")).toEqual([]);

    await pregunta("complicaciones").getByRole("button", { name: "No", exact: true }).click();
    await pregunta("sangrado").getByRole("button", { name: "100 ml" }).click();
    await pregunta("herida").getByRole("button", { name: "Limpia", exact: true }).click();
    await pregunta("sale")
      .getByRole("button", { name: /^Prealta/ })
      .click();
    // 1136: sin el complemento de lo que se hizo no se guarda.
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(pregunta("planeada")).toContainText("Falta el complemento de la operación");
    await expect(op.locator("[data-explicacion-complemento]")).toHaveText(
      EXPLICACION_COMPLEMENTO.cie9,
    );
    expect(await colisiones(page, "[data-cierre]")).toEqual([]);
    await op.getByLabel("Complemento").fill("RAFI de platillo tibial con placa en L");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
    // En la base: lo realizado con SU código y su complemento; lo planeado, intacto.
    expect(
      psql(`select fue_la_planeada || '|' || procedimiento_realizado_cie9 || '|'
                   || coalesce(procedimiento_realizado_texto, '∅') || '|' || procedimiento_planeado_cie9 || '|'
                   || procedimiento_planeado_texto
              from public.cirugias where id = '${cirugia}'`),
    ).toBe("false|79.36|RAFI de platillo tibial con placa en L|79.35|Clavo centromedular de fémur");
  });
});
