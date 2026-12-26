// Los guardados que protege la fase 1 (docs/propuestas/fase-1-guardados.md), uno por uno.
//   node scripts/rendimiento/guardados.mjs [latencia] [tomas] [cuáles]
//   cuáles: alergias,cama,estado,egreso,datos,proveedor (por omisión, todos)
// acuse = del toque que guarda al primer cambio en la página; hecho = a que se ve que quedó;
// viajes = los de quien guarda, en los 5 s que siguen; antes = los que terminaron antes de «hecho»;
// cadena = cuántos de esos esperaron uno tras otro. Lo guardado se deshace o se repone, salvo la cama,
// las notas de la cirugía y la respuesta del proveedor, que quedan en la base local.
import { readFileSync } from "node:fs";
import * as B from "./comun.mjs";

const [, , ms = "15", tomas = "5", cuales = "alergias,cama,estado,egreso,datos,proveedor"] =
  process.argv;
const pedidas = cuales.split(",");

/** Hay un aviso nuevo de «quedó» a la vista, con ese texto. */
const quedo = (texto) =>
  [...document.querySelectorAll("[data-prueba=resultado-salida]")].some(
    (e) => e.checkVisibility() && e.innerText.startsWith(texto),
  );

const estancia = (condicion) =>
  B.psql(`select e.id from estancias e where e.egreso_en is null
             and e.servicio_id = '${B.servicio()}' and ${condicion} order by e.id limit 1`);

/**
 * Mide un guardado. preparar(i) deja todo listo para el último toque y devuelve { tocar, listo, dato };
 * reponer() regresa las cosas a como estaban, sin medir.
 */
async function medir(nombre, { page, ip }, preparar, reponer) {
  const medidas = [];
  for (let i = 0; i <= Number(tomas); i++) {
    B.latencia(0);
    const { tocar, listo, dato } = await preparar(i);
    await B.dormir(1500);
    B.latencia(ms);
    const { inicio, ms: hecho, acuse } = await B.desdeElToque(page, tocar, listo, dato);
    if (Number.isNaN(hecho)) throw new Error(`${nombre}: no se vio que quedara guardado`);
    await B.dormir(Math.max(0, 5000 - (Date.now() - inicio)));
    const suyos = B.viajes(inicio, Date.now(), ip);
    const antes = suyos.lista.filter((v) => v.fin <= inicio + hecho);
    if (i)
      medidas.push({
        acuse,
        hecho,
        antes: antes.length,
        cadena: B.viajes(inicio, Math.max(inicio, ...antes.map((v) => v.inicio)), ip).cadena,
        viajes: suyos.total,
        errores: suyos.errores,
      });
    B.latencia(0);
    await reponer?.(i);
  }
  console.log(
    `${nombre} · ${ms} ms · ${B.resumen(medidas, ["acuse", "hecho", "antes", "cadena", "viajes", "errores"])}`,
  );
}

async function piso(navegador) {
  const s = await B.sesion(navegador, B.personas("residente")[0]);
  const { page } = s;
  // Si la persona no ha tocado «Enterado», el aviso de prioritarios del jefe espera a que se cierre la
  // ficha y se abre justo después de guardar, encima de «Deshacer». Se contesta antes de medir.
  await page.goto("/hoy");
  const enterado = page.getByRole("button", { name: "Enterado", exact: true });
  if (
    await enterado.waitFor({ timeout: 8000 }).then(
      () => true,
      () => false,
    )
  ) {
    await enterado.click();
    await enterado.waitFor({ state: "hidden" });
    await B.dormir(1500);
  }
  const paso = page.locator("[data-paso]:not([data-saliente])");
  const opcion = (nombre) => paso.getByRole("button", { name: nombre }).first();
  const deshacer = async () => {
    await page
      .locator("[data-barra-sigue]:visible")
      .getByRole("button", { name: "Deshacer" })
      .click();
    await B.dormir(2500);
  };
  /** Desde la ficha del paciente entra al embudo con el enrutador, como lo hace su enlace. */
  const embudo = async (id, cual) => {
    await page.goto(`/censo?paciente=${id}`);
    await page.locator("dialog[data-tarjeta-paciente][open]").waitFor();
    await B.dormir(2000);
    await B.cerrarAvisos(page);
    await page.evaluate((r) => window.next.router.push(r), `/censo/${id}/${cual}`);
    await paso.first().waitFor();
  };

  if (pedidas.includes("alergias")) {
    const id = estancia("e.cama is not null and e.estado = 'en_evolucion'");
    const sinContestar = () =>
      B.psql(`update pacientes set alergias = '{}', sin_alergias_conocidas = false
               where id = (select paciente_id from estancias where id = '${id}')`);
    for (const [nombre, respuesta] of [
      ["Alergias, «Sin alergias conocidas»", null],
      ["Alergias, una marcada y «Guardar»", "Penicilina"],
    ])
      await medir(nombre, s, async () => {
        sinContestar();
        await page.goto(`/censo?paciente=${id}`);
        await B.dormir(2500);
        await B.cerrarAvisos(page);
        await page.locator("[data-contestar-alergias]:visible").first().click();
        const hoja = page.locator("[data-hoja-pregunta=alergias]");
        await hoja.waitFor();
        if (respuesta) await hoja.getByRole("button", { name: respuesta }).click();
        const boton = respuesta
          ? page.locator("dialog[open]").last().getByRole("button", { name: "Guardar" })
          : hoja.getByRole("button", { name: "Sin alergias conocidas" });
        return {
          tocar: () => boton.click(),
          // El aviso «Anotado»; cada toma empieza con la página recién cargada, sin avisos.
          listo: () => /\bAnotado\b/.test(document.body.innerText),
        };
      });
    B.psql(`update pacientes set alergias = '{}', sin_alergias_conocidas = true
             where id = (select paciente_id from estancias where id = '${id}')`);
  }

  if (pedidas.includes("cama")) {
    const id = estancia("e.cama is not null and e.estado = 'en_evolucion'");
    await medir("Cambiar de cama", s, async (i) => {
      const cama = `9${i % 2}${String(Date.now()).slice(-2)}`;
      await embudo(id, "cama");
      await opcion("Otra").click();
      await page.getByRole("dialog").getByLabel("Cama", { exact: true }).fill(cama);
      return { tocar: () => opcion("Guardar").click(), listo: quedo, dato: `Cama ${cama}` };
    });
  }

  if (pedidas.includes("estado")) {
    const id = estancia("e.cama is not null and e.estado = 'en_evolucion'");
    for (const [nombre, cual, boton, texto] of [
      ["Estado, «Alta demorada»", "alta-demorada", "Papeleo", "Alta demorada"],
      ["Estado, «Empeoró»", "actualizar", "Empeoró", "Actualizado"],
    ])
      await medir(
        nombre,
        s,
        async () => {
          await embudo(id, cual);
          return { tocar: () => opcion(boton).click(), listo: quedo, dato: texto };
        },
        deshacer,
      );
  }

  if (pedidas.includes("egreso")) {
    const id = estancia("e.estado = 'listo_para_alta'");
    await medir(
      "Egreso por sus medios",
      s,
      async () => {
        await embudo(id, "egreso");
        return { tocar: () => opcion(/^Por sus medios/).click(), listo: quedo, dato: "Egresado" };
      },
      deshacer,
    );
  }
  await s.ctx.close();
}

/** Cirujano, sangre y notas de una cirugía programada, desde su ficha en Mi servicio. */
async function datos(navegador) {
  const s = await B.sesion(navegador, "jefe");
  const { page } = s;
  await page.goto("/quirofano?vista=semana");
  await page.waitForSelector("[data-ms-periodo]");
  await B.dormir(3000);
  await B.cerrarAvisos(page);
  await (await B.cirugiaALaVista(page)).click();
  const ficha = page.locator("dialog[open]").last();
  const mas = ficha.locator("[data-ms-mas-datos]");
  if (await mas.isVisible()) await mas.click();
  await medir("Cirujano, sangre y notas", s, async () => {
    const nota = `Medición ${Date.now() % 1e7}`;
    await ficha.locator("[data-ms-cambiar-datos]").click();
    await ficha.getByRole("textbox", { name: "Notas" }).fill(nota);
    return {
      tocar: () => ficha.locator("[data-ms-guardar-datos]").click(),
      listo: (n) =>
        [...document.querySelectorAll('[data-ms-datos=""]')].some((e) => e.innerText.includes(n)),
      dato: nota,
    };
  });
  await s.ctx.close();
}

const EMPRESA = "Proveedora Ficticia De Medición";
const PIEZAS = ["060.725.1642", "060.211.1718"];

/** Una empresa con contrato, su proveedor y un pedido para una cirugía futura; devuelve cómo entra. */
async function sembrarProveedor() {
  const { clienteAnonimo, darPin, PIN_DE_PRUEBA } = await B.apoyo();
  const exigir = ({ data, error }) => {
    if (error) throw error;
    return data;
  };
  const jefe = clienteAnonimo();
  exigir(
    await jefe.auth.signInWithPassword({
      email: "jefe.staging@ejemplo.invalid",
      password: readFileSync(`${B.SALIDA}contrasena`, "utf8"),
    }),
  );
  const empresa = () =>
    B.psql(`select id from empresas_proveedoras where servicio_id = '${B.servicio()}'
               and nombre = '${EMPRESA}'`);
  const anio = new Date().getFullYear();
  if (!empresa())
    exigir(
      await jefe.schema("app").rpc("fn_agregar_contrato_material", {
        p_empresa: null,
        p_proveedor: { nombre: EMPRESA },
        p_contrato: {
          numero: "LP-MEDICION-1",
          anio,
          vigente_desde: `${anio}-01-01`,
          vigente_hasta: `${anio + 1}-12-31`,
        },
        p_grupos: [{ nombre: "Medición", claves: PIEZAS }],
      }),
    );
  const cirugia = B.psql(`select c.id from cirugias c
      join programaciones_quirofano q on q.cirugia_id = c.id and q.liberada_en is null
     where c.servicio_id = '${B.servicio()}' and c.estado = 'programada'
       and q.fecha between current_date + 1 and current_date + 25 order by q.fecha, c.id limit 1`);
  if (!cirugia) throw new Error("Falta una cirugía programada: mide antes «datos».");
  const hay = B.psql(`select count(*) from solicitud_material_claves k
      join solicitudes_material m on m.id = k.solicitud_id
     where m.cirugia_id = '${cirugia}' and m.anulada_en is null and k.empresa_id = '${empresa()}'`);
  if (!Number(hay))
    exigir(
      await jefe.schema("app").rpc("fn_pedir_material", {
        p_cirugia: cirugia,
        p_estancia: null,
        p_opciones: [{ renglones: PIEZAS.map((clave) => ({ tipo: "pieza", clave })) }],
      }),
    );
  // Su sesión, como la deja Acceso: su fila, su liga con la empresa y su equipo.
  const cliente = clienteAnonimo();
  const { session, user } = exigir(await cliente.auth.signInAnonymously());
  B.psql(`with p as (insert into personal (unidad_id, servicio_id, tipo, nombre_completo)
                     select unidad_id, id, 'proveedor', 'Proveedor Ficticio De Medición'
                       from servicios where id = '${B.servicio()}'
                     returning id, unidad_id, servicio_id),
               m as (insert into proveedores_miembros
                       (personal_id, unidad_id, servicio_id, empresa_nombre, referencia_externa)
                     select id, unidad_id, servicio_id, '${EMPRESA}', '${empresa()}' from p)
          insert into sesiones_dispositivo
            (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, origen)
          select '${user.id}', servicio_id, unidad_id, 'proveedor', id, true, 'codigo' from p`);
  darPin(
    B.psql(`select personal_declarado_id from sesiones_dispositivo where id = '${user.id}'`),
    PIN_DE_PRUEBA,
  );
  const valor = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const partes = valor.match(/.{1,3000}/g);
  return async (page) => {
    await page.context().addCookies(
      partes.map((value, i) => ({
        name: partes.length > 1 ? `sb-127-auth-token.${i}` : "sb-127-auth-token",
        value,
        url: B.APP,
      })),
    );
  };
}

/** El proveedor abre una cirugía y contesta: una vez con todo, la siguiente sin una pieza. */
async function proveedor(navegador) {
  const s = await B.sesion(navegador, await sembrarProveedor(), "computadora");
  const { page } = s;
  await page.goto("/proveedor");
  await B.dormir(2500);
  const otroDia = page.getByRole("button", { name: /^Ver el / });
  if (await otroDia.isVisible()) await otroDia.click();
  await page.locator(".prv-cirugia").first().click();
  const detalle = page.locator(".prv-detalle");
  await medir("Respuesta del proveedor", s, async () => {
    const todo = detalle.getByRole("button", { name: "Tengo todo" });
    if (await todo.isVisible()) await todo.click();
    else await detalle.getByRole("checkbox").first().click();
    return {
      tocar: () => detalle.getByRole("button", { name: /^(Confirmar|Guardar cambio)$/ }).click(),
      listo: () =>
        document
          .querySelector(".prv-pie [role=status]")
          ?.innerText.startsWith("Listo. La jefatura ya lo ve."),
    };
  });
  await s.ctx.close();
}

await B.correr(async (navegador) => {
  if (pedidas.some((p) => ["alergias", "cama", "estado", "egreso"].includes(p)))
    await piso(navegador);
  if (pedidas.includes("datos")) await datos(navegador);
  if (pedidas.includes("proveedor")) await proveedor(navegador);
});
