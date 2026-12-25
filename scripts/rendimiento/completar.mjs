// Contestar las preguntas de «Completar ingreso» de un paciente que ingresó desde quirófano.
//   node scripts/rendimiento/completar.mjs [latencia]
// siguiente = del toque a que entra la pregunta que sigue (la anterior sale con una animación que no
// se espera). Cada corrida crea un paciente ficticio nuevo en la
// base local, porque las respuestas se guardan.
import * as B from "./comun.mjs";

const [, , ms = "15"] = process.argv;

/** Una cirugía externa ya operada: al cerrarla, el paciente queda en Hoy con datos por completar. */
async function sembrar(quien) {
  const { dispositivoDe } = await B.apoyo();
  const nss = `90${String(Date.now()).slice(-8)}`;
  const cirugia = B.psql(
    `with s as (select id, unidad_id from servicios where id = '${B.servicio()}'),
          j as (select p.id from personal p join s on s.id = p.servicio_id where p.tipo = 'jefe' limit 1),
          p as (insert into pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
                select unidad_id, id, '${nss}', '1M1963OR', 'Paciente Ficticio De Medición', 'M' from s
                returning id)
     insert into cirugias (unidad_id, servicio_id, paciente_id, origen, estado, modalidad,
                           solicitante_id, cirujano_id, diagnostico_cie10, diagnostico_texto,
                           procedimiento_planeado_cie9, procedimiento_planeado_texto)
     select s.unidad_id, s.id, p.id, 'externa', 'programada', 'hospitalizacion', j.id, j.id,
            'M16.1', 'Coxartrosis primaria', '81.51', 'Artroplastia total de cadera'
       from s, j, p returning id`,
  );
  const hace = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const persona = await dispositivoDe(B.servicio(), quien);
  const { error } = await persona.schema("app").rpc("fn_cerrar_cirugia", {
    p_cirugia: cirugia,
    p_datos: {
      fue_la_planeada: true,
      complicaciones: false,
      sangrado_ml: 200,
      entrada: hace(3),
      salida: hace(1),
      mayor: true,
      herida: "limpia",
      material: [],
      cirujano_id: B.psql(`select cirujano_id from cirugias where id = '${cirugia}'`),
    },
  });
  if (error) throw error;
  return B.psql(`select estancia_id from cirugias where id = '${cirugia}'`);
}

await B.correr(async (navegador) => {
  const [quien] = B.personas("residente");
  const estancia = await sembrar(quien);
  const { page, ip } = await B.sesion(navegador, quien);
  await page.goto("/hoy");
  await B.dormir(4000);
  await B.cerrarAvisos(page);
  B.latencia(ms);
  const enlace = page.locator(`[data-por-completar="${estancia}"]:visible a[href$="/completar"]`);
  const abrir = await B.desdeElToque(
    page,
    () => enlace.first().click(),
    () => !!document.querySelector("[data-completar]")?.getClientRects().length,
  );
  console.log(`Abrir «Completar» · ${ms} ms · util ${abrir.ms}`);
  await B.dormir(1500);

  const medidas = [];
  for (let i = 0; i < 4; i++) {
    const paso = await page.locator("[data-completar]").getAttribute("data-completar");
    // La primera opción contesta sola en las preguntas de un toque; las demás piden «Continuar».
    const opcion = page.locator("[data-completar] button:visible").first();
    if (!(await opcion.count())) break;
    const { inicio, ms: siguiente } = await B.desdeElToque(
      page,
      () => opcion.click(),
      (p) => {
        const pasos = [...document.querySelectorAll("[data-completar]")];
        const ahora = pasos.find((e) => !e.closest("[data-saliente]"));
        return ahora?.getAttribute("data-completar") !== p;
      },
      paso,
      6000,
    );
    await B.dormir(3000);
    if (Number.isNaN(siguiente)) {
      console.log(`  ${paso}: pide más de un toque; hasta aquí se mide`);
      break;
    }
    medidas.push({ siguiente, viajes: B.viajes(inicio, Date.now(), ip).total });
    console.log(`  ${paso}: ${siguiente} ms`);
  }
  console.log(`Contestar · ${ms} ms · ${B.resumen(medidas, ["siguiente", "viajes"])}`);
});
