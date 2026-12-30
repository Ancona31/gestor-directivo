import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { detenerScripts } from "./apoyo/antes-de-hidratar";
import { colisiones } from "./apoyo/colisiones";
import { fotoDeHoja, jpegDePdf, pasoRecorte, usarRecorte } from "./apoyo/recorte";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  cancelarRecorte,
  cambiarDeModo,
  descargarArchivo,
  elegirCon,
  esLaHojaRecortada,
  recorteSinColisiones,
  tresBotonesEnOrden,
} from "./apoyo/recorte-quirofano";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { elegirSistema, solicitudAbierta } from "./apoyo/material";
import { quitarSesion } from "./apoyo/sesion";

// Q2B · Solicitud de consulta externa (plan técnico §7.3): el médico de base manda a un paciente a
// la cola con el protocolo completo y vigente; lo que falta o venció se dice en llano; los archivos
// del protocolo se suben (PDF, o una captura que el teléfono vuelve PDF); «Mis solicitudes» lo
// muestra en cola; el residente no envía; el jefe cambia las vigencias. Contra el Supabase local,
// con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Un PDF mínimo (su contenido no importa: Storage lo guarda tal cual). */
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
/**
 * El formulario (la página no tiene <main>: sin esto se mira también la barra lateral, cuyo nombre
 * de la persona se recorta con «…» a propósito según lo largo del nombre ficticio).
 */
const FORMULARIO = "[data-formulario-externa]";
/** Capturas del recorte (390 y 1280), solo con QR1_CAPTURAS=<carpeta>; nunca en el repo. */
const CAPTURAS = process.env.QR1_CAPTURAS;

/** «AAAA-MM-DD» de hace `dias` días (la base revisa con el día de la unidad: margen amplio). */
function haceDias(dias: number): string {
  const d = new Date(Date.now() - dias * 86_400_000);
  return d.toISOString().slice(0, 10);
}

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function elegirCie(page: Page, catalogo: "CIE-10" | "CIE-9", texto: string, codigo: string) {
  const campo = page.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) });
  await campo.fill(texto);
  const opcion = page.getByRole("option").filter({ hasText: codigo }).first();
  await expect(opcion).toBeVisible();
  await opcion.click();
  await expect(page.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) })).toHaveCount(
    0,
  );
  // 1136: el complemento es obligatorio; lo escrito ya está puesto
  const complemento = page
    .locator(`[data-buscador-cie="${catalogo === "CIE-10" ? "cie10" : "cie9"}"]`)
    .getByLabel("Complemento");
  // (con los acentos del nombre del código).
  await expect
    .poll(async () =>
      (await complemento.inputValue()).normalize("NFD").replace(/\p{Diacritic}/gu, ""),
    )
    .toBe(texto[0]!.toUpperCase() + texto.slice(1));
}

async function eleccion(page: Page, grupo: string, opcion: string) {
  // Se toca el segmento (la etiqueta con su área táctil), como con el dedo.
  const grupoLoc = page.getByRole("radiogroup", { name: grupo });
  await grupoLoc
    .locator("label")
    .filter({ hasText: new RegExp(`^${opcion}$`) })
    .click();
  await expect(grupoLoc.getByRole("radio", { name: opcion, exact: true })).toBeChecked();
}

/** En el teléfono el formulario va en tres pasos (maqueta de celular, 23-dic); en grande, entero. */
async function irAPaso(page: Page, paso: 0 | 1 | 2) {
  await expect(page.locator("[data-formulario-externa]")).toBeVisible();
  const boton = page.locator(`[data-paso="${paso}"]`);
  if (!(await boton.isVisible())) return;
  await expect(async () => {
    await boton.click();
    await expect(boton).toHaveAttribute("aria-current", "step", { timeout: 500 });
  }).toPass();
}

/** En el teléfono los archivos de un punto se adjuntan desde un solo botón, en su hoja. */
async function abrirAdjuntar(page: Page, punto: "laboratorios" | "vpo" | "vpa") {
  const boton = page.locator(`[data-adjuntar="${punto}"]`);
  if (!(await boton.count())) return;
  await boton.click();
  await expect(page.locator(`[data-subir="${punto}"] [data-elegir="pdf"]`)).toBeVisible();
  await page.waitForTimeout(400);
}

/** El sistema que se pide en el panel. */
const SISTEMA = "DHS";

/** Llena todo menos el protocolo. */
async function llenarSinProtocolo(page: Page, nss: string, nombre: string) {
  await llenarHastaMaterial(page, nss, nombre);
  // Con «Sí», el panel se abre solo: es el paso siguiente.
  await elegirSistema(page, SISTEMA, "Listo");
  await expect(page.locator('[data-campo="material"]')).toContainText(SISTEMA);
  await llenarTrasMaterial(page);
}

async function llenarHastaMaterial(page: Page, nss: string, nombre: string) {
  await irAPaso(page, 0);
  await page.locator('[data-campo="nss"]').fill(nss);
  await page.locator('[data-campo="agregado"]').fill("1m1985or");
  // La edad se propone con el año del agregado.
  await expect(page.locator('[data-campo="edad"]')).not.toHaveValue("");
  await page.locator('[data-campo="nombre"]').fill(nombre);
  await page.locator('[data-campo="telefono"]').fill("9990000001");
  await irAPaso(page, 1);
  await elegirCie(page, "CIE-10", "fractura radio", "S52");
  await elegirCie(page, "CIE-9", "reduccion abierta radio", "79.");
  // Ya no se pregunta el lado (Ángel, 26-dic): se avisa bajo la operación y lo pone un toque.
  await expect(page.getByText("¿De qué lado?")).toHaveCount(0);
  await page.locator('[data-buscador-cie="cie9"] [data-poner-lado="derecho"]').click();
  await expect(page.locator('[data-buscador-cie="cie9"]').getByLabel("Complemento")).toHaveValue(
    /derech[oa]$/,
  );
  await eleccion(page, "¿Requiere material de osteosíntesis?", "Sí");
}

async function llenarTrasMaterial(page: Page) {
  await eleccion(page, "¿Está incapacitado?", "Sí");
  await eleccion(page, "Tipo de incapacidad", "Riesgo de trabajo");
  await page.locator('[data-campo="inicio-incapacidad"]').fill(haceDias(132));
  await eleccion(page, "Prioridad", "Prioritario");
  await eleccion(page, "Ruta", "Ambulatoria");
  await irAPaso(page, 2);
}

async function palomear(page: Page, punto: "laboratorios" | "vpo" | "vpa", fecha: string) {
  const fila = page.locator(`[data-punto="${punto}"]`);
  // Poner la fecha ya es palomearlo (Ángel, 26-dic).
  await fila.locator(`[data-fecha="${punto}"]`).fill(fecha);
  const palomita = fila.getByRole("checkbox");
  if (await palomita.count()) await expect(palomita).toBeChecked();
}

/** En «Mis solicitudes»: el archivo es de la fecha que ya tenía; se guarda. */
async function laMismaFecha(page: Page, detalle: Locator, punto: string) {
  await detalle
    .locator(`[data-estudio="${punto}"]`)
    .getByRole("button", { name: "La misma", exact: true })
    .click();
  await page.locator("[data-guardar]:visible").click();
  await expect(detalle.locator(`[data-actualizar="${punto}"]`)).toBeVisible({ timeout: 20_000 });
}

for (const tamano of [
  { nombre: "escritorio 1280", viewport: { width: 1280, height: 800 }, telefono: false },
  { nombre: "teléfono 390", viewport: { width: 390, height: 844 }, telefono: true },
] as const) {
  test.describe(tamano.nombre, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use(
      tamano.telefono
        ? { userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: tamano.viewport }
        : { viewport: tamano.viewport },
    );

    test("protocolo: la fecha palomea el estudio; nunca uno sin la otra", async ({ page }) => {
      const j = await sembrarJefatura();
      await entrarComo(page, j, j.medicos[0]);
      await page.goto("/quirofano/solicitar");
      await irAPaso(page, 2);
      const fila = (k: string) => page.locator(`[data-punto="${k}"]`);
      const fecha = (k: string) => page.locator(`[data-fecha="${k}"]`);

      if (tamano.telefono) {
        // Un toque por estudio con «Hoy» o «Ayer»; tocarlo otra vez lo quita.
        const ayer = fila("laboratorios").getByRole("button", { name: "Ayer" });
        await ayer.tap();
        await expect(ayer).toHaveAttribute("aria-pressed", "true");
        await expect(fila("laboratorios")).toContainText("vigente hasta");
        await ayer.tap();
        await expect(fecha("laboratorios")).toHaveValue("");
        // «Otra fecha» abre el selector del teléfono; lo que se elige o se borra ahí manda.
        await fecha("vpo").evaluate((el) =>
          el.addEventListener("click", () => el.setAttribute("data-tocado", "")),
        );
        await fecha("vpo").tap();
        await expect(fecha("vpo")).toHaveAttribute("data-tocado", "");
        await fecha("vpo").fill(haceDias(30));
        await expect(fila("vpo")).toContainText("vigente hasta");
        await fecha("vpo").fill("");
        await expect(fila("vpo")).toContainText("Vigencia: 6 meses");
        for (const k of ["laboratorios", "vpo", "vpa"])
          await fila(k).getByRole("button", { name: "Hoy" }).tap();
        await expect(page.locator("[data-enviar]")).not.toHaveText(/laboratorios|preoperatoria/);
        return;
      }

      const paloma = (k: string) => fila(k).getByRole("checkbox");
      // Sin tocar la paloma: la fecha la pone y borrarla la quita. También la que se puso antes de
      // que la página respondiera.
      const soltar = await detenerScripts(page);
      await page.reload({ waitUntil: "commit" });
      await fecha("laboratorios").fill(haceDias(20));
      soltar();
      await expect(paloma("laboratorios")).toBeChecked();
      await expect(fecha("laboratorios")).toHaveValue(haceDias(20));
      await expect(fila("laboratorios")).toContainText("vigente hasta");
      await fecha("laboratorios").fill("");
      await expect(paloma("laboratorios")).not.toBeChecked();

      // Palomear vacía lleva a la fecha, con su calendario, y todavía no queda palomeada.
      await fecha("vpo").evaluate((el: HTMLInputElement) => {
        el.showPicker = () => el.setAttribute("data-calendario", "");
      });
      await paloma("vpo").click();
      await expect(fecha("vpo")).toBeFocused();
      await expect(fecha("vpo")).toHaveAttribute("data-calendario", "");
      await expect(paloma("vpo")).not.toBeChecked();
      await fecha("vpo").fill(haceDias(30));
      await expect(paloma("vpo")).toBeChecked();
      // Quitar la paloma borra la fecha.
      await paloma("vpo").click();
      await expect(paloma("vpo")).not.toBeChecked();
      await expect(fecha("vpo")).toHaveValue("");

      // Solo con teclado: espacio en la paloma, se escribe la fecha, se borra una parte.
      await fecha("vpa").evaluate((el: HTMLInputElement) => {
        el.showPicker = () => el.setAttribute("data-calendario", "");
      });
      await paloma("vpa").focus();
      await page.keyboard.press("Space");
      await expect(fecha("vpa")).toBeFocused();
      await expect(fecha("vpa")).not.toHaveAttribute("data-calendario", "");
      const [a, m, d] = haceDias(10).split("-");
      await page.keyboard.type(`${m}${d}${a}`);
      await expect(fecha("vpa")).toHaveValue(haceDias(10));
      await expect(paloma("vpa")).toBeChecked();
      await page.keyboard.press("Backspace");
      await expect(fecha("vpa")).toHaveValue("");
      await expect(paloma("vpa")).not.toBeChecked();
      // Tab desde la paloma llega a la fecha.
      await paloma("vpa").focus();
      await page.keyboard.press("Tab");
      await expect(fecha("vpa")).toBeFocused();

      // Una vencida y una futura no se dan por buenas; tras el aviso al enviar, todo sigue igual.
      await fecha("laboratorios").fill(haceDias(200));
      await fecha("vpo").fill(haceDias(-5));
      await page.locator("[data-enviar]").click();
      const faltas = page.locator("[data-faltas]");
      await expect(faltas).toContainText("Laboratorios: venció el");
      await expect(faltas).toContainText(
        "Valoración preoperatoria: la fecha no puede ser después de hoy",
      );
      await expect(faltas).toContainText("Valoración preanestésica: falta la fecha");
      await expect(paloma("laboratorios")).toBeChecked();
      await expect(fecha("laboratorios")).toHaveValue(haceDias(200));
      await expect(paloma("vpa")).not.toBeChecked();
    });

    test("el médico de base la envía completa y la ve en «Mis solicitudes»", async ({ page }) => {
      const j = await sembrarJefatura();
      await entrarComo(page, j, j.medicos[0]);
      if (tamano.telefono) {
        // En el teléfono: «Más» → Quirófano → «Solicitar cirugía» (en «Mi servicio»; «Más» de
        // Piso no cambia).
        await page
          .getByRole("navigation", { name: "Secciones" })
          .getByRole("link", { name: "Más" })
          .click();
        await expect(
          page.locator("#contenido").getByRole("link", { name: "Solicitar cirugía" }),
        ).toHaveCount(0);
        await page.locator("#contenido").getByRole("link", { name: "Quirófano" }).click();
        await expect(page).toHaveURL(/\/quirofano$/);
        await expect(
          page.locator("#contenido").getByRole("link", { name: "Mis solicitudes" }),
        ).toBeVisible();
        expect(await colisiones(page)).toEqual([]);
        await page.locator("#contenido").getByRole("link", { name: "Solicitar cirugía" }).click();
      } else {
        await page.goto("/quirofano");
        await page
          .getByRole("navigation", { name: "Secciones" })
          .getByRole("link", { name: "Solicitar cirugía" })
          .click();
      }
      await expect(page).toHaveURL(/\/quirofano\/solicitar$/);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: tamano.telefono ? "Solicitar cirugía" : "Solicitud de consulta externa",
        }),
      ).toBeVisible();
      await expect(page.locator("[data-mensaje-archivos]")).toHaveText(
        "Se recomienda ampliamente subir el documento o una captura para corroborar el protocolo si hiciera falta.",
      );

      // Vacío: dice todo lo que falta, en llano, y no manda nada.
      await page.locator("[data-enviar]").click();
      const faltas = page.locator("[data-faltas]");
      await expect(faltas).toContainText("El NSS, de 10 dígitos");
      await expect(faltas).toContainText("Laboratorios: falta la fecha");

      // NSS: 10 dígitos; el 11.º (verificador) es opcional y se comprueba: si no cuadra, se dice.
      const nss = page.locator('[data-campo="nss"]');
      await nss.fill("4316207");
      await expect(page.getByText("7 de 10 dígitos")).toBeVisible();
      await nss.fill("43162077581");
      await expect(
        page.getByText("El dígito verificador no coincide; revisa el número."),
      ).toBeVisible();
      await page.locator("[data-enviar]").click();
      await expect(faltas).toContainText(
        "El NSS: el dígito verificador no coincide; revisa el número",
      );
      // Con el verificador bueno se acepta y se guardan solo los 10.
      await llenarSinProtocolo(page, "43162077580", "Paciente Prueba Externa Uno");
      await irAPaso(page, 0);
      await expect(page.getByText("Verificador correcto")).toBeVisible();
      await irAPaso(page, 2);
      await palomear(page, "laboratorios", haceDias(20));
      await palomear(page, "vpo", haceDias(30));
      // La VPA de hace cuatro meses ya venció (3 meses de fábrica).
      await palomear(page, "vpa", haceDias(125));
      await page.locator("[data-enviar]").click();
      await expect(faltas).toHaveText(
        /Valoración preanestésica: venció el .+; hace falta una nueva/,
      );
      await expect(faltas.locator("li")).toHaveCount(1);
      if (tamano.telefono)
        await expect(page.locator("[data-enviar]")).toHaveText(/Falta: preanestésica vigente$/);
      await page.locator('[data-fecha="vpa"]').fill(haceDias(10));
      // Lo que la jefatura debe saber: al final, opcional (vacío no falta).
      await page
        .getByLabel("Observaciones para la jefatura")
        .fill("Vive fuera de la ciudad.\nSolo puede internarse de lunes a miércoles.");
      // Archivos: un PDF en laboratorios y una foto en la VPA (pasa por el recorte de Piso).
      await abrirAdjuntar(page, "laboratorios");
      await elegirCon(page.locator('[data-subir="laboratorios"]'), "pdf", {
        name: "laboratorios.pdf",
        mimeType: "application/pdf",
        buffer: PDF,
      });
      await abrirAdjuntar(page, "vpa");
      await elegirCon(page.locator('[data-subir="vpa"]'), "camara", {
        name: "foto-vpa.jpg",
        mimeType: "image/jpeg",
        buffer: await fotoDeHoja(page),
      });
      await usarRecorte(page, { detectada: true });
      await expect(page.locator("[data-archivo]")).toHaveCount(2);
      if (tamano.telefono)
        await expect(page.locator("[data-enviar]")).toHaveText(/Enviar a la cola$/);
      else await expect(page.getByText("Todo completo y vigente.")).toBeVisible();
      if (tamano.telefono) expect(await colisiones(page)).toEqual([]);

      await page.locator("[data-enviar]").click();
      const enviada = page.locator("[data-solicitud-enviada]");
      await expect(enviada).toContainText(
        "Paciente Prueba Externa Uno ya está en la cola de consulta externa",
        { timeout: 30_000 },
      );
      await expect(enviada).not.toContainText("no se subieron");
      // El pedido completo quedó con su folio: su vale está a un toque.
      // Se ofrece imprimir; nada se abre solo.
      await expect(enviada.locator("[data-imprimir-solicitud]")).toHaveText("Imprimir solicitud");
      await expect(solicitudAbierta(page)).toHaveCount(0);
      expect(
        psql(`select string_agg(o.orden || ':' || o.nombre, ',') from public.solicitud_material_opciones o
               where o.servicio_id = '${j.servicioId}' and o.anulada_en is null`),
      ).toBe(`1:${SISTEMA}`);

      expect(
        psql(
          `select observaciones from public.solicitudes_externa where servicio_id = '${j.servicioId}'`,
        ),
      ).toBe("Vive fuera de la ciudad.\nSolo puede internarse de lunes a miércoles.");

      // La base: la cirugía en cola, su incapacidad, el material solicitado y dos archivos.
      const fila =
        psql(`select c.estado || '|' || c.origen || '|' || (select count(*) from public.incapacidades i
                                where i.cirugia_id = c.id) || '|' || coalesce(m.estado::text, '-') || '|'
                               || (select count(*) from public.archivos a where a.recurso_id = s.id
                                     and a.subido_en is not null and a.tipo = 'documento')
                           from public.solicitudes_externa s join public.cirugias c on c.id = s.cirugia_id
                           left join public.solicitudes_material m on m.cirugia_id = c.id
                          where s.servicio_id = '${j.servicioId}'`);
      expect(fila).toBe("en_cola|externa|1|solicitado|2");
      expect(
        psql(`select p.nss from public.solicitudes_externa s
                join public.cirugias c on c.id = s.cirugia_id
                join public.pacientes p on p.id = c.paciente_id
               where s.servicio_id = '${j.servicioId}'`),
      ).toBe("4316207758");

      await enviada.locator("[data-ver-mis]").click();
      await expect(page).toHaveURL(/\/quirofano\/mis-solicitudes$/);
      const lista = page.locator("[data-mis-solicitudes]");
      await expect(lista).toContainText("Paciente Prueba Externa Uno");
      if (tamano.telefono) {
        await expect(lista.locator('[data-grupo="en_espera"]')).toContainText(
          "0 de 20 días hábiles",
        );
      } else {
        const renglon = lista.locator("tr[data-solicitud]");
        await expect(renglon).toContainText("En cola");
        await expect(renglon.locator(".cs-c-sol")).toContainText("0 días háb.");
      }
      // La píldora RT sale en rojo (más de 100 días).
      if (tamano.telefono)
        await expect(lista.locator('[data-grupo] [data-incapacidad="RT"]')).toHaveAttribute(
          "data-tono",
          "prolongada",
        );
      else await expect(lista.locator("tr[data-solicitud] .cs-c-inc")).toContainText("RT");
      await lista
        .locator("[data-solicitud]:visible")
        .first()
        .click({ position: { x: 24, y: 18 } });
      const detalle = page.locator("[data-detalle-solicitud]");
      await expect(detalle.locator('[data-archivos-punto="laboratorios"]')).toContainText("Ver");
      await expect(detalle.locator('[data-archivos-punto="vpa"]')).toContainText("Ver");
      await expect(detalle.locator('[data-archivos-punto="vpo"]')).toHaveCount(0);
      // Se sube después lo que faltó, con la fecha que ya tenía.
      await detalle.locator('[data-actualizar="vpo"]').click();
      await elegirCon(detalle.locator('[data-subir="vpo"]'), "pdf", {
        name: "vpo.pdf",
        mimeType: "application/pdf",
        buffer: PDF,
      });
      await laMismaFecha(page, detalle, "vpo");
      await expect(detalle.locator('[data-archivos-punto="vpo"]')).toContainText("Ver", {
        timeout: 20_000,
      });
      if (tamano.telefono) expect(await colisiones(page)).toEqual([]);
    });
  });
}

test("con «Sí» sigue elegir el material, y sin él no se envía; con «No», ningún toque de más", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarComo(page, j, j.medicos[1]);
  await page.goto("/quirofano/solicitar");
  await llenarSinProtocolo(page, "1234567890", "Paciente Prueba Externa Elegir");
  for (const k of ["laboratorios", "vpo", "vpa"] as const) await palomear(page, k, haceDias(5));
  const cirugias = () =>
    psql(`select count(*) from public.cirugias where servicio_id = '${j.servicioId}'`);
  const panel = page.locator("dialog[open]").filter({ has: page.locator("[data-panel-material]") });
  // Lo ya elegido no se vuelve a preguntar al ir y venir.
  await eleccion(page, "¿Requiere material de osteosíntesis?", "No");
  await expect(panel).toHaveCount(0);
  await eleccion(page, "¿Requiere material de osteosíntesis?", "Sí");
  await expect(panel).toHaveCount(0);
  const elegido = page.locator('[data-campo="material"]');
  await expect(elegido).toContainText(SISTEMA);
  await expect(elegido.getByRole("button", { name: "Cambiar" })).toBeVisible();
  // Tampoco al salir de la pantalla y volver: solo lo abre el toque.
  await page.goto("/quirofano");
  await page.goBack();
  await expect(page.locator("[data-formulario-externa]")).toBeVisible();
  await expect(panel).toHaveCount(0);

  // De nuevo desde cero: se abre solo; si se cierra sin elegir, queda «Sí» y se ve que falta.
  await page.reload();
  await llenarHastaMaterial(page, "1234567890", "Paciente Prueba Externa Elegir");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Cerrar" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator("[data-falta-material]")).toBeVisible();
  await expect(
    page
      .getByRole("radiogroup", { name: "¿Requiere material de osteosíntesis?" })
      .getByRole("radio", { name: "Sí", exact: true }),
  ).toBeChecked();
  await llenarTrasMaterial(page);
  for (const k of ["laboratorios", "vpo", "vpa"] as const) await palomear(page, k, haceDias(5));
  await page.locator("[data-enviar]").click();
  await expect(page.getByText("Qué material de osteosíntesis").first()).toBeVisible();
  expect(cirugias()).toBe("0");

  // Con el teclado: las flechas solo recorren «No / Sí»; Espacio o Enter en «Sí» abre el panel.
  const grupo = page.getByRole("radiogroup", { name: "¿Requiere material de osteosíntesis?" });
  const si = grupo.getByRole("radio", { name: "Sí", exact: true });
  for (const tecla of ["Space", "Enter"]) {
    await grupo.getByRole("radio", { checked: true }).focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    if (!(await si.isChecked())) await page.keyboard.press("ArrowRight");
    await expect(si).toBeChecked();
    await expect(page.locator("[data-falta-material]")).toBeVisible();
    await expect(panel).toHaveCount(0);
    await page.keyboard.press(tecla);
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Cerrar" }).click();
    await expect(panel).toHaveCount(0);
  }

  // Con «No» se envía sin más.
  await eleccion(page, "¿Requiere material de osteosíntesis?", "No");
  await expect(panel).toHaveCount(0);
  await page.locator("[data-enviar]").click();
  await expect(page.locator("[data-solicitud-enviada]")).toBeVisible({ timeout: 30_000 });
  expect(cirugias()).toBe("1");
});

test("si el material no se guarda, no se pierde lo elegido ni se duplica la cirugía", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarComo(page, j, j.medicos[1]);
  await page.goto("/quirofano/solicitar");
  await llenarSinProtocolo(page, "1234567890", "Paciente Prueba Externa Material");
  for (const k of ["laboratorios", "vpo", "vpa"] as const) await palomear(page, k, haceDias(5));
  // Entre elegir y enviar, la jefatura desactivó el sistema: la cirugía entra y el pedido no.
  const activo = (v: boolean) =>
    psql(`update public.sistemas_material set activo = ${v}
           where servicio_id = '${j.servicioId}' and nombre = '${SISTEMA}'`);
  activo(false);
  // Si a la captura le faltó algo, se dice aquí qué y no treinta segundos después.
  await expect(page.locator("[data-formulario-externa]")).toContainText("Todo completo y vigente");
  await page.locator("[data-enviar]").click();
  const enviada = page.locator("[data-solicitud-enviada]");
  await expect(enviada).toContainText("Falta completar el material", { timeout: 30_000 });
  await expect(enviada).toContainText("Ese sistema ya no se puede pedir");
  const cuenta = () =>
    psql(`select (select count(*) from public.cirugias where servicio_id = '${j.servicioId}') || '|' ||
                 (select count(*) from public.solicitudes_material where servicio_id = '${j.servicioId}') || '|' ||
                 (select count(*) from public.solicitud_material_opciones where servicio_id = '${j.servicioId}')`);
  expect(cuenta()).toBe("1|1|0");
  activo(true);
  await enviada.locator("[data-reintentar-material]").click();
  await expect(enviada.locator("[data-imprimir-solicitud]")).toBeVisible();
  await expect(enviada).not.toContainText("Falta completar el material");
  expect(cuenta()).toBe("1|1|1");
});

test("el mismo paciente no entra dos veces; la misma clave no duplica", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrarComo(page, j, j.medicos[1]);
  await page.goto("/quirofano/solicitar");
  await llenarSinProtocolo(page, "1234567890", "Paciente Prueba Externa Dos");
  await palomear(page, "laboratorios", haceDias(5));
  await palomear(page, "vpo", haceDias(5));
  await palomear(page, "vpa", haceDias(5));
  // Doble toque: una sola solicitud.
  await page.locator("[data-enviar]").dblclick();
  await expect(page.locator("[data-solicitud-enviada]")).toBeVisible({ timeout: 30_000 });
  expect(
    psql(`select count(*) from public.solicitudes_externa where servicio_id = '${j.servicioId}'`),
  ).toBe("1");
  await page.getByRole("button", { name: "Mandar otra" }).click();
  await llenarSinProtocolo(page, "1234567890", "Paciente Prueba Externa Dos");
  await palomear(page, "laboratorios", haceDias(5));
  await palomear(page, "vpo", haceDias(5));
  await palomear(page, "vpa", haceDias(5));
  await page.locator("[data-enviar]").click();
  await expect(page.locator("[data-formulario-externa]").getByRole("alert")).toContainText(
    "Este paciente ya está en la cola",
  );
});

test("los archivos se suben a la vez (tres a lo más); el que se quitó no deja nada", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarComo(page, j, j.medicos[1]);
  await page.goto("/quirofano/solicitar");
  await llenarSinProtocolo(page, "1234567890", "Paciente Prueba Externa Archivos");
  for (const k of ["laboratorios", "vpo", "vpa"] as const) {
    await palomear(page, k, haceDias(5));
    for (const n of [1, 2])
      await elegirCon(page.locator(`[data-subir="${k}"]`), "pdf", {
        name: `${k}-${n}.pdf`,
        mimeType: "application/pdf",
        buffer: PDF,
      });
  }
  await expect(page.locator("[data-archivo]")).toHaveCount(6);
  await page.getByRole("button", { name: "Quitar vpo-1.pdf" }).click();
  await expect(page.locator("[data-archivo]")).toHaveCount(5);
  let aLaVez = 0;
  let maximo = 0;
  await page.route("**/storage/v1/object/upload/sign/**", async (ruta) => {
    if (ruta.request().method() !== "PUT") return ruta.fallback();
    maximo = Math.max(maximo, ++aLaVez);
    await new Promise((r) => setTimeout(r, 2500));
    aLaVez--;
    await ruta.fallback();
  });
  await page.locator("[data-enviar]").click();
  const enviada = page.locator("[data-solicitud-enviada]");
  await expect(enviada).toBeVisible({ timeout: 40_000 });
  await expect(enviada).not.toContainText("no se subieron");
  expect(maximo).toBeGreaterThan(1);
  expect(maximo).toBeLessThanOrEqual(3);
  // Ni una reserva de más: el quitado nunca llegó a la base ni a Storage.
  expect(
    psql(`select string_agg(t || n, ',' order by t) from (
            select right(recurso_tipo, 3) as t, count(*) || '/' || count(subido_en) as n
              from public.archivos where servicio_id = '${j.servicioId}' group by 1) x`),
  ).toBe("ios2/2,vpa2/2,vpo1/1");
});

test("el residente no la manda: por la URL vuelve a «Mi servicio»; no ve los destinos", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarComo(page, j, j.residente);
  // Decisión del jefe (11 dic, QX): lo que no le toca lo regresa a «Mi servicio».
  await page.goto("/quirofano/solicitar");
  await expect(page).toHaveURL(/\/quirofano$/);
  await page.goto("/quirofano");
  await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar cirugía" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Mis solicitudes" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Vigencias" })).toHaveCount(0);
});

test("el jefe cambia las vigencias en Configuración y el médico las ve al solicitar", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  // Una sola pantalla: Configuración › Quirófano › Vigencias del protocolo (entrega 2A; la ruta de
  // antes lleva ahí), aunque el servicio no sea el anfitrión ni el quirófano esté estrenado (las
  // vigencias son del servicio; este grupo no estrena nada).
  await page.goto("/quirofano/configuracion/vigencias");
  await expect(page).toHaveURL(/\/configuracion\/quirofano\/vigencias$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Vigencias del protocolo" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Disminuir Laboratorios" }).click();
  await expect(page.getByText("Guardado.")).toBeVisible();
  expect(
    psql(`select quirofano ->> 'vigencia_labs_meses' from public.configuracion_servicio
           where servicio_id = '${j.servicioId}'`),
  ).toBe("2");
  // El médico de base las ve, sin poder cambiarlas.
  await entrarComo(page, j, j.medicos[0]);
  await page.goto("/quirofano");
  await page
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("link", { name: "Vigencias" })
    .click();
  await expect(page).toHaveURL(/\/quirofano\/configuracion\/vigencias$/);
  await expect(page.getByRole("heading", { level: 1, name: "Vigencias" })).toBeVisible();
  await expect(page.getByText("Solo la jefatura y su suplente las cambian")).toBeVisible();
  await expect(page.getByRole("button", { name: "Disminuir Laboratorios" })).toHaveCount(0);
  await page.goto("/quirofano/solicitar");
  await expect(page.getByText(/laboratorios 2 meses/)).toBeVisible();
});

// ── Recorte de las fotos del protocolo (Ángel, 18 dic: «quiero todo como lo tiene Piso») ──────────
// La foto pasa por el mismo recorte de Piso: abre en los cuatro puntos (es papel), se cambia al
// marco recto (libre o cuadrado) y de vuelta; «Usar así» deja la hoja enderezada, «Cancelar» no
// agrega nada y el PDF pasa sin recorte. Foto sintética (fotoDeHoja), nunca real.

/** Ids de los archivos subidos de un punto de la solicitud del servicio, en orden. */
function archivosDelPunto(servicioId: string, punto: "laboratorios" | "vpo" | "vpa"): string[] {
  const r = psql(`select a.id || '|' || a.mime from public.archivos a
                    join public.solicitudes_externa s on s.id = a.recurso_id
                   where s.servicio_id = '${servicioId}' and a.subido_en is not null
                     and a.recurso_tipo = 'solicitud_externa_${punto}'
                   order by a.subido_en`);
  return r ? r.split("\n") : [];
}

/** Captura (solo con QR1_CAPTURAS); con `centro`, la desplaza antes para que se vea ese bloque. */
async function captura(page: Page, nombre: string, centro?: Locator) {
  if (!CAPTURAS) return;
  if (centro) await centro.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

test.describe("recorte de las fotos · escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("solicitud y «Mis solicitudes»: la foto abre el recorte en cuatro puntos, cambia de modo, cancelar no sube, «Recortar» rehace, el PDF pasa directo y se sube la hoja recortada", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarComo(page, j, j.medicos[0]);
    await page.goto("/quirofano/solicitar");
    await llenarSinProtocolo(page, "3216549870", "Paciente Prueba Recorte");
    for (const k of ["laboratorios", "vpo", "vpa"] as const) await palomear(page, k, haceDias(5));
    const foto = await fotoDeHoja(page);
    const jpg = (name: string) => ({ name, mimeType: "image/jpeg", buffer: foto });

    // Tres botones por punto, como en Piso: «Tomar foto» (cámara), «Galería» y «PDF».
    expect(await tresBotonesEnOrden(page.locator('[data-subir="vpa"]'), "solicitud")).toEqual([]);
    // VPA con «Tomar foto»: se abre el recorte (papel: cuatro puntos), se cambia de modo y se usa.
    await elegirCon(page.locator('[data-subir="vpa"]'), "camara", jpg("vpa.jpg"));
    await cambiarDeModo(page, "hoja");
    await expect(pasoRecorte(page).getByRole("heading")).toHaveText("Recortar la VPA");
    await usarRecorte(page);
    const chipVpa = page.locator('[data-archivo="vpa"]');
    await expect(chipVpa).toHaveCount(1);
    await expect(chipVpa.locator("img[data-vista-recorte]")).toBeVisible();

    // Laboratorios con «Galería»: también al recorte; cancelarlo no agrega nada.
    await elegirCon(page.locator('[data-subir="laboratorios"]'), "galeria", jpg("labs.jpg"));
    await expect(pasoRecorte(page)).toHaveAttribute("data-modo-recorte", "hoja");
    await cancelarRecorte(page);
    await expect(page.locator('[data-archivo="laboratorios"]')).toHaveCount(0);
    // «PDF» pasa sin recorte.
    await elegirCon(page.locator('[data-subir="laboratorios"]'), "pdf", {
      name: "laboratorios.pdf",
      mimeType: "application/pdf",
      buffer: PDF,
    });
    await expect(page.locator('[data-archivo="laboratorios"]')).toHaveCount(1);
    await expect(pasoRecorte(page)).toHaveCount(0);
    await expect(page.locator('[data-recortar-archivo="laboratorios"]')).toHaveCount(0);

    // «Recortar» sobre la foto ya elegida: el recorte vuelve a abrir desde la original.
    await chipVpa.getByRole("button", { name: "Recortar la foto 1" }).click();
    await expect(pasoRecorte(page)).toHaveAttribute("data-modo-recorte", "hoja");
    await usarRecorte(page, { detectada: true });
    await expect(chipVpa).toHaveCount(1);
    expect(await colisiones(page, FORMULARIO)).toEqual([]);

    await page.locator("[data-enviar]").click();
    const enviada = page.locator("[data-solicitud-enviada]");
    await expect(enviada).toBeVisible({ timeout: 30_000 });
    await expect(enviada).not.toContainText("no se subieron");

    // Lo subido: la VPA es la hoja recortada y enderezada (otras medidas que la foto); el PDF, tal
    // cual.
    const [vpa] = archivosDelPunto(j.servicioId, "vpa");
    expect(vpa).toMatch(/\|application\/pdf$/);
    await esLaHojaRecortada(page, jpegDePdf((await descargarArchivo(vpa.split("|")[0])).bytes));
    const [labs] = archivosDelPunto(j.servicioId, "laboratorios");
    expect((await descargarArchivo(labs.split("|")[0])).bytes.equals(PDF)).toBe(true);
    expect(archivosDelPunto(j.servicioId, "vpo")).toEqual([]);

    // «Mis solicitudes»: los mismos tres botones; la foto de la VPO pasa por el mismo recorte.
    await page.goto("/quirofano/mis-solicitudes");
    await page
      .locator("[data-mis-solicitudes] [data-solicitud]:visible")
      .first()
      .click({ position: { x: 24, y: 18 } });
    const detalle = page.locator("[data-detalle-solicitud]");
    await detalle.locator('[data-actualizar="vpo"]').click();
    const subirVpo = detalle.locator('[data-subir="vpo"]');
    expect(await tresBotonesEnOrden(subirVpo, "mis solicitudes")).toEqual([]);
    await elegirCon(subirVpo, "camara", jpg("vpo.jpg"));
    await cambiarDeModo(page, "hoja");
    await expect(pasoRecorte(page).getByRole("heading")).toHaveText("Recortar la VPO");
    await cancelarRecorte(page);
    await expect(subirVpo).toBeVisible();
    await elegirCon(subirVpo, "galeria", jpg("vpo.jpg"));
    await usarRecorte(page, { detectada: true });
    // Nada se sube hasta guardar.
    await page.waitForTimeout(1500);
    expect(archivosDelPunto(j.servicioId, "vpo")).toEqual([]);
    await laMismaFecha(page, detalle, "vpo");
    await expect(detalle.locator('[data-archivos-punto="vpo"]')).toContainText("Ver", {
      timeout: 20_000,
    });
    const [vpo] = archivosDelPunto(j.servicioId, "vpo");
    await esLaHojaRecortada(page, jpegDePdf((await descargarArchivo(vpo.split("|")[0])).bytes));
    // «PDF», sin recorte.
    await detalle.locator('[data-actualizar="vpa"]').click();
    await elegirCon(detalle.locator('[data-subir="vpa"]'), "pdf", {
      name: "vpa.pdf",
      mimeType: "application/pdf",
      buffer: PDF,
    });
    await expect(pasoRecorte(page)).toHaveCount(0);
    await laMismaFecha(page, detalle, "vpa");
    await expect(detalle.locator('[data-archivos-punto="vpa"]')).toContainText("Ver 2", {
      timeout: 20_000,
    });
    expect(archivosDelPunto(j.servicioId, "vpa")).toHaveLength(2);
  });
});

test("recorte de las fotos sin encimados (solicitud y «Mis solicitudes»): 1440, 1280, 820 y 390, claro y oscuro", async ({
  browser,
}) => {
  test.setTimeout(480_000);
  const j = await sembrarJefatura();
  const fallas: string[] = [];
  let enviada = false;
  for (const ancho of [1440, 1280, 820, 390] as const)
    for (const tema of ["light", "dark"] as const) {
      const marca = `${ancho} ${tema === "light" ? "claro" : "oscuro"}`;
      const telefono = ancho < 600;
      const { userAgent } = devices["iPhone 15"];
      const contexto = await browser.newContext({
        viewport: { width: ancho, height: telefono ? 844 : 900 },
        deviceScaleFactor: 2,
        colorScheme: tema,
        ...(telefono ? { userAgent, isMobile: true, hasTouch: true } : {}),
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await contexto.newPage();
      await entrarComo(page, j, j.medicos[0]);
      await page.goto("/quirofano/solicitar");
      if (!enviada) await llenarSinProtocolo(page, "4567890123", "Paciente Prueba Recorte Dos");
      const foto = await fotoDeHoja(page);
      // Los tres botones de cada punto, completos y sin encimarse, antes de elegir nada.
      await irAPaso(page, 2);
      for (const k of ["laboratorios", "vpo", "vpa"] as const) {
        await abrirAdjuntar(page, k);
        // En la hoja del teléfono van uno debajo del otro, a todo lo ancho.
        if (!telefono)
          fallas.push(
            ...(await tresBotonesEnOrden(page.locator(`[data-subir="${k}"]`), `${marca} ${k}`)),
          );
        else {
          for (const f of await colisiones(page)) fallas.push(`${marca} adjuntar ${k}: ${f}`);
          await page.keyboard.press("Escape");
          await expect(page.locator("dialog[open]")).toHaveCount(0);
        }
      }
      for (const f of await colisiones(page, FORMULARIO)) fallas.push(`${marca} solicitud: ${f}`);
      if (ancho === 390 || ancho === 1280)
        await captura(
          page,
          `botones-solicitud-${ancho}-${tema === "light" ? "claro" : "oscuro"}`,
          page.locator('[data-subir="vpo"]'),
        );
      await esperarHidratacion(page.locator('[data-subir="vpo"] [data-elegir]').first());
      await page.locator('[data-subir="vpo"] [data-entrada="camara"]').setInputFiles({
        name: "valoracion-preoperatoria.jpg",
        mimeType: "image/jpeg",
        buffer: foto,
      });
      fallas.push(...(await recorteSinColisiones(page, `${marca} solicitud`)));
      if (ancho === 390 || ancho === 1280)
        await captura(page, `solicitud-${ancho}-${tema === "light" ? "claro" : "oscuro"}`);
      await usarRecorte(page);
      await expect(page.locator('[data-archivo="vpo"]')).toHaveCount(1);
      await page.waitForTimeout(250);
      for (const f of await colisiones(page, FORMULARIO))
        fallas.push(`${marca} solicitud con la foto: ${f}`);
      if (!enviada) {
        // Una solicitud para «Mis solicitudes» (sin archivos: lo de arriba fue solo para mirar).
        for (const k of ["laboratorios", "vpo", "vpa"] as const)
          await palomear(page, k, haceDias(5));
        await page
          .locator('[data-archivo="vpo"]')
          .getByRole("button", { name: /^Quitar/ })
          .click();
        await page.locator("[data-enviar]").click();
        await expect(page.locator("[data-solicitud-enviada]")).toBeVisible({ timeout: 30_000 });
        enviada = true;
      }
      await page.goto("/quirofano/mis-solicitudes");
      await page
        .locator("[data-mis-solicitudes] [data-solicitud]:visible")
        .first()
        .click({ position: { x: 24, y: 18 } });
      const detalle = page.locator("[data-detalle-solicitud]");
      for (const k of ["laboratorios", "vpo", "vpa"])
        await detalle.locator(`[data-actualizar="${k}"]`).click();
      await esperarHidratacion(detalle.locator('[data-subir="vpa"] [data-elegir]').first());
      // Se mide ya abierto, no mientras el panel entra.
      await detalle.evaluate((el) =>
        Promise.all(
          (el.closest("[data-detalle], dialog") ?? el)
            .getAnimations()
            .map((x) => x.finished.catch(() => null)),
        ),
      );
      for (const k of ["laboratorios", "vpo", "vpa"] as const)
        fallas.push(
          ...(await tresBotonesEnOrden(
            detalle.locator(`[data-subir="${k}"]`),
            `${marca} mis solicitudes ${k}`,
          )),
        );
      for (const f of await colisiones(page)) fallas.push(`${marca} mis solicitudes: ${f}`);
      if (ancho === 390 || ancho === 1280)
        await captura(
          page,
          `botones-mis-solicitudes-${ancho}-${tema === "light" ? "claro" : "oscuro"}`,
          detalle,
        );
      await detalle
        .locator('[data-subir="vpa"] [data-entrada="galeria"]')
        .setInputFiles({ name: "vpa.jpg", mimeType: "image/jpeg", buffer: foto });
      fallas.push(...(await recorteSinColisiones(page, `${marca} mis solicitudes`)));
      if (ancho === 390 || ancho === 1280)
        await captura(page, `mis-solicitudes-${ancho}-${tema === "light" ? "claro" : "oscuro"}`);
      await cancelarRecorte(page);
      await contexto.close();
    }
  expect(fallas).toEqual([]);
});
