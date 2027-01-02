// Graba las consultas que hace cada pantalla de un residente, al entrar y cuando otra persona
// guarda algo. gentio.mjs las repite con muchas personas.
//   node scripts/rendimiento/carga/grabar.mjs
// Queda en .salida/grabacion.json, que no se sube: grábala otra vez con cada versión de la app.
import { randomUUID } from "node:crypto";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import * as B from "../comun.mjs";

const PANTALLAS = {
  hoy: "/hoy",
  censo: "/censo",
  pase: "/hoy/pase",
  quirofano: "/quirofano",
  pendientes: "/pendientes",
};
const MARCA = `${B.SALIDA}grabar`;

await B.correr(async (navegador) => {
  const [quien, otra] = B.personas("residente");
  const { dispositivoDe } = await B.apoyo();
  const ajena = await dispositivoDe(B.servicio(), otra);
  const estancias = B.psql(
    `select id from estancias where egreso_en is null and cama is not null
                              and servicio_id = '${B.servicio()}' order by id limit 3`,
  ).split("\n");
  const conCirugia = B.psql(
    `select e.id from estancias e join cirugias c on c.estancia_id = e.id
      where e.egreso_en is null and e.cama is not null and c.estado <> 'cancelada' and c.cerrada_en is null
        and e.servicio_id = '${B.servicio()}' order by 1 limit 1`,
  );
  const { page } = await B.sesion(navegador, quien);
  await page.goto("/mas");
  await B.dormir(3000);
  await B.cerrarAvisos(page);
  B.latencia(15);
  writeFileSync(MARCA, "");
  const grabacion = {};
  const tomar = async (nombre, hacer) => {
    const inicio = Date.now();
    await hacer();
    await B.dormir(5000);
    grabacion[nombre] = B.viajes(inicio)
      .lista.filter((v) => v.de === "servidor" && v.rutaCompleta && v.estado < 400)
      .sort((a, b) => a.inicio - b.inicio)
      .map((v) => ({
        inicio: v.inicio - inicio,
        fin: v.fin - inicio,
        metodo: v.metodo,
        ruta: v.rutaCompleta,
        cuerpo: v.cuerpo,
        esquemaLee: v.esquemaLee,
        esquemaEscribe: v.esquemaEscribe,
        acepta: v.acepta,
        prefiere: v.prefiere,
        persona: v.persona,
      }));
    console.log(`${nombre}: ${grabacion[nombre].length} consultas`);
  };
  const ir = (ruta) => page.evaluate((r) => window.next.router.push(r), ruta);
  try {
    for (const [nombre, ruta] of Object.entries(PANTALLAS)) {
      await tomar(`entrar_${nombre}`, () => ir(ruta));
      await B.cerrarAvisos(page);
      await tomar(`releer_${nombre}`, async () => {
        // Mi servicio solo se relee por quien sale en ella, y no con cualquier pendiente: ahí, un cambio de cama.
        const { error } =
          nombre === "quirofano" && conCirugia
            ? await ajena.schema("app").rpc("fn_cambiar_cama", {
                p_estancia: conCirugia,
                p_cama: `G${Date.now() % 100000}`,
                p_clave: randomUUID(),
              })
            : await ajena.schema("app").rpc("fn_crear_pendiente", {
                p_estancia: estancias[0],
                p_tipo: "otro",
                p_descripcion: `Grabación ${randomUUID()}`,
                p_datos: { escrito: true },
                p_clave: randomUUID(),
              });
        if (error) throw error;
      });
    }
    for (const e of ["egreso", "protocolo", "programar", "sin-protocolo", "cama"]) {
      await ir("/mas");
      await B.dormir(2500);
      await tomar(`entrar_${e}`, () => ir(`/censo/${estancias[2]}/${e}`));
    }
    await ir("/censo");
    await B.dormir(4000);
    await tomar("entrar_ficha", () => ir(`/censo?paciente=${estancias[2]}`));
  } finally {
    if (existsSync(MARCA)) unlinkSync(MARCA);
  }
  // Una relectura puede no pedir nada: con el registro de cambios, esa pantalla no mira lo que cambió.
  const vacias = Object.keys(grabacion).filter((k) => k.startsWith("entrar_") && !grabacion[k].length);
  if (vacias.length) throw new Error(`Sin consultas en ${vacias.join(", ")}: no se guarda.`);
  writeFileSync(`${B.SALIDA}grabacion.json`, JSON.stringify(grabacion));
});
