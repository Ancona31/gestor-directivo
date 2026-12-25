// Fotos: elegir una radiografía, guardarla, abrirla, y ver las cuatro fotos del Pase.
//   node scripts/rendimiento/fotos.mjs [equipo] [latencia] [tomas]
// previa = de que la app recibe el archivo a que se ve (sin contar lo que tarda el navegador de prueba
// en entregárselo); cede = de «Guardar» a que la hoja suelta la pantalla; lista = a que está en la lista.
// Las imágenes son manchas generadas aquí (12 megapíxeles, ~3 MB). Quedan en la base local.
import { createHash } from "node:crypto";
import sharp from "sharp";
import * as B from "./comun.mjs";

const [, , equipo = "computadora", ms = "15", tomas = "4"] = process.argv;

/** Imagen ficticia con peso parecido al de una foto de teléfono. */
const imagen = (ancho, alto) =>
  sharp({
    create: {
      width: Math.round(ancho / 3),
      height: Math.round(alto / 3),
      channels: 3,
      background: "#777",
      noise: { type: "gaussian", mean: 120, sigma: 45 },
    },
  })
    .resize(ancho, alto)
    .jpeg({ quality: 88 })
    .toBuffer();

/** Sube cuatro estudios al paciente, como lo hace la app, si aún no los tiene. */
async function sembrarFotos(estancia, quien) {
  const { dispositivoDe, clienteDePruebas } = await B.apoyo();
  const persona = await dispositivoDe(B.servicio(), quien);
  const base = clienteDePruebas();
  const exigir = ({ data, error }) => {
    if (error) throw error;
    return data;
  };
  for (let i = 1; i <= 4; i++) {
    const foto = await imagen(1600, 1200);
    const lugar = exigir(
      await persona.schema("app").rpc("fn_reservar_adjunto", {
        p_estancia: estancia,
        p_mime: "image/jpeg",
        p_bytes: foto.length,
        p_tipo: "estudio",
        p_modalidad: "rx",
        p_descripcion: `Medición ${i}`,
      }),
    );
    exigir(
      await base.storage.from(lugar.bucket).upload(lugar.ruta, foto, { contentType: "image/jpeg" }),
    );
    exigir(
      await base.schema("app").rpc("fn_confirmar_archivo", {
        p_archivo: lugar.archivo_id,
        p_sha256: `\\x${createHash("sha256").update(foto).digest("hex")}`,
      }),
    );
  }
}

await B.correr(async (navegador) => {
  const [quien] = B.personas("residente");
  const [estancia, otra] = B.psql(
    `select id from estancias where egreso_en is null and cama is not null
        and servicio_id = '${B.servicio()}' order by ingreso_en desc, id limit 2`,
  ).split("\n");
  const hay = B.psql(`select count(*) from adjuntos where estancia_id = '${estancia}'
                       and descripcion like 'Medición %'`);
  if (Number(hay) < 4) await sembrarFotos(estancia, quien);
  const foto = {
    name: "radiografia.jpg",
    mimeType: "image/jpeg",
    buffer: await imagen(4032, 3024),
  };

  const { page } = await B.sesion(navegador, quien, equipo);
  await page.goto(`/censo?paciente=${otra}`);
  await B.dormir(4000);
  await B.cerrarAvisos(page);
  const estudios = page.locator('[data-seccion-ficha="estudios"]:visible').first();
  await estudios.waitFor();
  if ((await estudios.getAttribute("data-abierta")) !== "si")
    await estudios.locator("h3 button").click();
  B.latencia(ms);

  const subir = [];
  const abrir = [];
  for (let i = 0; i <= Number(tomas); i++) {
    const nombre = `Medida ${Date.now() % 1e7}`;
    await estudios.getByRole("button", { name: "Agregar estudio" }).click();
    const hoja = page.getByRole("dialog", { name: "Agregar estudio" });
    const entrada = hoja.locator('input[data-entrada="galeria"]');
    await entrada.evaluate((campo) => {
      window.__previa = 0;
      campo.addEventListener(
        "change",
        () => {
          const recibida = performance.now();
          const mirar = () => {
            const img = document.querySelector('dialog[open] img[alt="Vista previa del estudio"]');
            if (img?.complete && img.naturalWidth) window.__previa = performance.now() - recibida;
            else requestAnimationFrame(mirar);
          };
          mirar();
        },
        { capture: true, once: true },
      );
    });
    await entrada.setInputFiles(foto);
    const previa = await page
      .waitForFunction(() => window.__previa)
      .then((v) => v.jsonValue())
      .then(Math.round);
    await hoja.getByRole("textbox", { name: "Descripción (opcional)" }).fill(nombre);
    await B.vigilarHoja(page);
    const guardar = Date.now();
    await hoja.getByRole("button", { name: "Guardar estudio" }).click();
    const enLista = estudios.getByRole("button", { name: new RegExp(nombre) }).first();
    await enLista.waitFor();
    const lista = Date.now() - guardar;
    await B.dormir(4000);
    const { cede } = await page.evaluate(() => window.__hoja);
    if (i) subir.push({ previa, cede, lista });

    const ver = () =>
      B.desdeElToque(
        page,
        () => enLista.click(),
        () =>
          [...document.querySelectorAll("dialog[open] img")].some(
            (e) => e.src.startsWith("blob:") && e.naturalWidth > 600,
          ),
      );
    const primera = (await ver()).ms;
    await page.keyboard.press("Escape");
    await B.dormir(900);
    const otraVez = (await ver()).ms;
    await page.keyboard.press("Escape");
    await B.dormir(900);
    if (i) abrir.push({ primera, otraVez });
  }
  console.log(`Subir · ${equipo} · ${ms} ms · ${B.resumen(subir, ["previa", "cede", "lista"])}`);
  console.log(`Abrir · ${equipo} · ${ms} ms · ${B.resumen(abrir, ["primera", "otraVez"])}`);

  const pase = [];
  for (let i = 0; i <= Number(tomas); i++) {
    await page.goto(`/hoy/pase?paciente=${estancia}&filtro=todos`, { waitUntil: "commit" });
    const t = await page.evaluate(
      () =>
        new Promise((listo) => {
          const limite = performance.now() + 30000;
          const r = { fotos: 0 };
          const mirar = () => {
            const cuadros = [
              ...document.querySelectorAll(
                "[data-tarjeta-pase][data-actual] [data-evidencia-mini] [data-miniatura]",
              ),
            ];
            const vistas = cuadros.filter((c) => c.querySelector("img")?.naturalWidth).length;
            const ahora = Math.round(performance.now());
            if (cuadros.length) r.cuadros ??= ahora;
            if (vistas) r.una ??= ahora;
            if (vistas && vistas === cuadros.length) {
              r.todas = ahora;
              r.fotos = vistas;
            }
            if (r.todas || ahora > limite) listo(r);
            else requestAnimationFrame(mirar);
          };
          mirar();
        }),
    );
    await B.cerrarAvisos(page);
    if (i) pase.push({ fotos: t.fotos, una: t.una - t.cuadros, todas: t.todas - t.cuadros });
  }
  console.log(
    `Pase, desde los cuadros vacíos · ${equipo} · ${ms} ms · ${B.resumen(pase, ["fotos", "una", "todas"])}`,
  );
});
