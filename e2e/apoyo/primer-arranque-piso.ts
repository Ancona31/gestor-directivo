import { existsSync } from "node:fs";
import {
  devices,
  expect,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { estudioDeImagen, irAlCensoTrasIngresar, materialSiLoPide } from "./censo";
import { crearPin } from "./mi-acceso";
import { ipDePrueba, psql, clienteDePruebas } from "./supabase";
import { usarRecorte } from "./recorte";

/**
 * El piso en una base instalada con /instalar (0091) y SIN semilla, como staging: el jefe arma
 * la plantilla y crea el enlace desde Jefatura; el médico de base lo abre en su teléfono,
 * lo protege (passkey en Chromium, PIN en WebKit), ingresa a un paciente con el embudo (a mano)
 * y desde la ficha agrega un estudio de imagen y un documento (foto → Guardar). Así lo probó
 * Ángel en staging (prueba 1). Corre en Chromium (Android) y en WebKit emulando un iPhone
 * (Chrome de iOS usa WebKit; E2E_WEBKIT=0 lo omite). Comprueba también que la foto guardada no
 * quede girada ni en espejo. Datos ficticios.
 */
/** Sintética (cuadros de color), con EXIF Orientation 6 como la guarda la cámara del iPhone. */
const FOTO = "e2e/apoyo/fotos/orientacion-6.jpg";

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

/** Alta de un médico de base desde Jefatura y su enlace personal (lo que copia el jefe). */
async function altaConEnlace(jefe: Page, nombre: string, matricula: string): Promise<string> {
  await jefe.goto("/jefatura/plantilla/alta");
  await jefe.getByRole("textbox").fill(nombre);
  await jefe.getByRole("button", { name: "Siguiente" }).click();
  await jefe.getByRole("textbox").fill(matricula);
  await jefe.getByRole("button", { name: "Siguiente" }).click();
  await jefe.getByText("Matutino", { exact: true }).click();
  await jefe.getByText("Sí, al final del rol").click();
  await jefe.getByRole("button", { name: "Dar de alta" }).click();
  await expect(jefe.getByRole("heading", { name: "Alta guardada" })).toBeVisible();
  await jefe.getByRole("button", { name: "Crear su enlace" }).click();
  const tarjeta = jefe.getByRole("dialog", { name: `Enlace de ${nombre}` });
  await expect(tarjeta.locator("[data-enlace]")).toBeVisible();
  const enlace = ((await tarjeta.locator("[data-enlace]").textContent()) ?? "").trim();
  expect(enlace).toMatch(/\/e\/[A-Za-z0-9_-]{43}$/);
  return new URL(enlace).pathname;
}

/**
 * El teléfono del médico: canje, protección (passkey con huella o cara, o PIN), ingreso a mano
 * y un estudio desde la ficha.
 */
async function telefono(
  ctx: BrowserContext,
  ruta: string,
  paciente: string,
  nss: string,
  passkey: boolean,
) {
  const page = await ctx.newPage();
  if (passkey) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
  }
  await page.goto(ruta);
  // Desde 0808 el enlace de alguien sin PIN de 6 lleva a crearlo (transición): aviso, PIN de 6,
  // foto (opcional para el médico de base) y, con autenticador, la huella o cara.
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.getByRole("button", { name: "Crear mi PIN ahora" }).click();
  await crearPin(page, "583920");
  await expect(page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await page.getByRole("button", { name: "Ahora no" }).click();
  if (passkey) {
    await page.getByRole("button", { name: "Activar" }).click();
  }
  await expect(page.getByRole("heading", { name: "Listo", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);

  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(paciente);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  // Complemento diagnóstico (obligatorio desde f1-complemento-dx); sin lado escrito, se pregunta.
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  // Queda para cirugía: «Ir al resumen» pasa antes por «¿Requiere material?» (0968).
  await materialSiLoPide(page);
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);

  // En el teléfono la ficha es una hoja (región); en escritorio, un panel lateral.
  const ficha = page.getByRole("region", { name: paciente, exact: true });
  await expect(ficha).toBeVisible();
  const pestana = ficha.getByRole("radio", { name: /^Estudios y laboratorios/ });
  await pestana.evaluate((r: HTMLInputElement) => r.click());
  await expect(pestana).toBeChecked();
  await ficha
    .getByRole("region", { name: "Estudios y documentos" })
    .getByRole("button", { name: "Agregar estudio" })
    .click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  // "Tomar foto": la entrada de la cámara (capture="environment").
  // Foto vertical de la cámara trasera: píxeles de lado + EXIF Orientation 6.
  await tarjeta.locator('input[data-entrada="camara"]').setInputFiles(FOTO);
  // Estudio: se guarda la foto completa por omisión (esta prueba revisa la orientación de cada esquina).
  await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeVisible();

  // Staging (prueba de Ángel): a la clave de servicio le faltaba leer public.archivos y la
  // confirmación fallaba con 42501; en el iPhone el error quedaba fuera de la vista y "no pasaba
  // nada". Se recrea quitando el grant de 0102: el error debe VERSE, con su referencia, y la foto
  // seguir ahí; al devolver el grant, Reintentar lo guarda.
  psql("revoke select (id, bucket, ruta) on public.archivos from service_role");
  try {
    await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
    const aviso = tarjeta.getByText(/ref\.: confirmacion · 42501/);
    await expect(aviso).toBeVisible({ timeout: 30_000 });
    await expect(aviso).toBeInViewport();
    await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeAttached();
  } finally {
    psql("grant select (id, bucket, ruta) on public.archivos to service_role");
  }
  await tarjeta.getByRole("button", { name: "Reintentar" }).click();
  await expect(tarjeta.getByText(/no tiene permiso|ref\./)).toHaveCount(0);
  await expect(tarjeta).toBeHidden({ timeout: 30_000 });

  // Y un documento (foto de la página → PDF), por la misma ruta de adjuntos.
  await ficha.getByRole("button", { name: "Agregar documento" }).click();
  const doc = page.getByRole("dialog", { name: "Agregar documento" });
  await doc.locator('input[data-entrada="camara"]').setInputFiles(FOTO);
  await usarRecorte(page);
  await expect(doc.getByRole("list", { name: "Páginas" }).getByText(/^Página 1$/)).toBeVisible();
  await doc.getByRole("textbox", { name: "Título" }).fill("Valoración de prueba");
  await doc.getByRole("button", { name: "Guardar documento" }).click();
  await expect(doc.getByText(/no tiene permiso/)).toHaveCount(0);
  await expect(doc).toBeHidden({ timeout: 30_000 });
  return page;
}

/**
 * La foto guardada del estudio, pintada en el mismo navegador: debe verse como la escena real
 * (orientación 6 aplicada), nunca girada ni en espejo. En los píxeles guardados de la foto de
 * prueba el rojo está arriba a la izquierda, el azul arriba a la derecha y el verde abajo a la
 * izquierda; orientada: verde arriba a la izquierda, rojo arriba a la derecha y azul abajo a la
 * derecha. En espejo, el rojo quedaría arriba a la izquierda.
 */
async function comprobarOrientacion(page: Page, nombre: string) {
  const ruta = psql(`select a.bucket || '/' || a.ruta from public.adjuntos j
                       join public.archivos a on a.id = j.archivo_id
                       join public.personal p on p.id = j.creado_por
                      where j.tipo = 'estudio' and p.nombre_completo = '${nombre}'`);
  const [bucket, ...resto] = ruta.split("/");
  const { data, error } = await clienteDePruebas().storage.from(bucket).download(resto.join("/"));
  if (error || !data) throw new Error(`descarga: ${error?.message}`);
  const b64 = Buffer.from(await data.arrayBuffer()).toString("base64");
  const esquinas = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const color = (px: number, py: number) => {
      const [r, g, b] = x.getImageData(px, py, 1, 1).data;
      return r > 180 && g < 90 && b < 90
        ? "rojo"
        : b > 180 && r < 90
          ? "azul"
          : g > 180 && r < 90
            ? "verde"
            : "otro";
    };
    const w = c.width;
    const h = c.height;
    return {
      vertical: h > w,
      arribaIzq: color(8, 8),
      arribaDer: color(w - 9, 8),
      abajoDer: color(w - 9, h - 9),
    };
  }, b64);
  expect(esquinas).toEqual({
    vertical: true,
    arribaIzq: "verde",
    arribaDer: "rojo",
    abajoDer: "azul",
  });
}

export async function pisoTrasPrimerArranque(jefe: BrowserContext, navegador: Browser) {
  const pagina = jefe.pages()[0] ?? (await jefe.newPage());
  const origen = new URL(pagina.url()).origin;
  // Nada sembrado: solo lo que creó /instalar (el jefe) y, antes de esta prueba, la persona que
  // agregó el jefe en «despliegue vacío» (e2e/primer-arranque.spec.ts), nada por psql.
  expect(psql("select count(*) from public.personal where tipo = 'jefe'")).toBe("1");

  const motores: {
    nombre: string;
    passkey: boolean;
    abrir: () => Promise<{ b: Browser; ctx: BrowserContext }>;
  }[] = [
    {
      nombre: "chromium",
      passkey: true,
      abrir: async () => ({
        b: navegador,
        ctx: await navegador.newContext({
          ...devices["Pixel 7"],
          baseURL: origen,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        }),
      }),
    },
  ];
  // WebKit: en CI siempre (si falta, la prueba falla); en local, solo si está instalado (si no, se
  // omite ese motor y se dice). E2E_WEBKIT=0 lo omite en cualquier lado.
  const hayWebkit = existsSync(webkit.executablePath());
  if (process.env.E2E_WEBKIT !== "0" && !process.env.CI && !hayWebkit)
    console.warn(
      "primer arranque, piso sin semilla: WebKit no está instalado; se prueba solo con Chromium.",
    );
  if (process.env.E2E_WEBKIT !== "0" && (process.env.CI || hayWebkit)) {
    motores.push({
      nombre: "webkit",
      // WebKit no tiene autenticador virtual: PIN.
      passkey: false,
      abrir: async () => {
        // La configuración fija el ejecutable de Chromium para todos los lanzamientos: aquí el de WebKit.
        const b = await webkit.launch({ executablePath: webkit.executablePath() });
        const ctx = await b.newContext({
          ...devices["iPhone 15"],
          baseURL: origen,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
        return { b, ctx };
      },
    });
  }
  for (const [i, m] of motores.entries()) {
    const nombre = `Dr. Base Prueba ${m.nombre}`;
    const ruta = await altaConEnlace(pagina, nombre, String(88_001_120 + i));
    const { b, ctx } = await m.abrir();
    try {
      const paciente = `Paciente Prueba ${m.nombre}`;
      const page = await telefono(
        ctx,
        ruta,
        paciente,
        `99${String(10_000_000 + i).padStart(8, "0")}`,
        m.passkey,
      );
      // Estudio y documento subidos y confirmados, a nombre del médico.
      expect(
        psql(`select string_agg(j.tipo::text, ',' order by j.tipo)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                join public.personal p on p.id = j.creado_por
               where a.subido_en is not null and a.sha256 is not null
                 and p.nombre_completo = '${nombre}'`),
        `adjuntos subidos desde ${m.nombre}`,
      ).toBe("estudio,documento");
      await comprobarOrientacion(page, nombre);
    } finally {
      await ctx.close();
      if (b !== navegador) await b.close();
    }
  }
}
