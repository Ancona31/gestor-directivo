import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { APOYO_POR_HORA } from "./apoyo/por-dentro";
import {
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
  sinFestivosDeFabrica,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";
import { cajaVisible } from "./apoyo/caja-visible";
import { abrirPorProgramar } from "./apoyo/mi-servicio";
import { detenerScripts, ponerAlHidratar } from "./apoyo/antes-de-hidratar";
import { esperarHidratacion } from "./apoyo/reposo";

/**
 * E4D · «Solicitudes de cirugía» (maqueta aprobada quirofano-solicitudes-concentrado.html): el
 * concentrado de todas las solicitudes de consulta externa del servicio, para el jefe. Con datos
 * pesados (nombres y diagnósticos largos, todos los estados): nada encimado ni recortado a 1440,
 * 1280 y 390 px, claro y oscuro; filtros por médico, patología y estado; buscador; detalle; quitar
 * de la cola con motivo; «Programar» abre el tablero con la cirugía tomada. Datos ficticios; no
 * depende del día ni de la hora.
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
const nssFicticio = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const menosDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

interface Pedido {
  paciente: string;
  dx: [string, string];
  cx: [string, string];
  inc?: ["riesgo_trabajo" | "enfermedad_general", number];
  material?: string;
  prioritaria?: boolean;
}

const LARGO = "María de los Ángeles Guadalupe Hernández-Villanueva Sánchez";

/** Del médico para la jefatura, largas y con dos renglones. */
const OBSERVACIONES =
  "Vive fuera de la ciudad y no tiene quién lo traiga entre semana.\nSolo puede internarse de lunes a miércoles; llamar antes a su familiar.";

const MEDICO_LARGO = "Dra. Guadalupe de los Ángeles Ficticia Hernández-Villanueva Sánchez";
const MEDICO_REPETIDO = "Dr. Repetido Ficticio Canto";
const MEDICO_DE_BAJA = "Dr. Baja Ficticio Sin Solicitudes";
const sinTitulo = (nombre: string) => nombre.replace(/^Dra?\. /, "");

/** Capturas del selector (solo si se pide una carpeta). */
const CAPTURAS = process.env.MS_CAPTURAS ?? "";
async function captura(page: Page, nombre: string) {
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

/** Pedidos ficticios: nombres, diagnósticos y operaciones de distinto largo. */
function pedidos(sufijo: string): Pedido[] {
  const p = (n: string) => `${n} ${sufijo}`;
  return [
    {
      paciente: p(LARGO),
      dx: [
        "M16.1",
        "Coxartrosis primaria unilateral derecha con deformidad en flexión y acortamiento",
      ],
      cx: ["81.51", "Reemplazo total de cadera derecha no cementado por abordaje posterolateral"],
      inc: ["riesgo_trabajo", 150],
      material: "Cadera total no cementada con copa de doble movilidad",
    },
    {
      paciente: p("Jorge Luis Pech Canul"),
      dx: ["M75.1", "Síndrome del manguito rotatorio"],
      cx: ["83.63", "Reparación del manguito rotador"],
      inc: ["riesgo_trabajo", 40],
    },
    {
      paciente: p("Ramón Abelardo Cauich Tun"),
      dx: ["G56.0", "Síndrome del túnel carpiano"],
      cx: ["04.43", "Liberación del túnel del carpo"],
    },
    {
      paciente: p("Silvia Guadalupe May Kú"),
      dx: ["M17.1", "Gonartrosis primaria unilateral"],
      cx: ["81.54", "Reemplazo total de rodilla"],
      material: "Rodilla total cementada",
    },
    {
      paciente: p("Héctor Iván Dzul Chan"),
      dx: ["M16.0", "Coxartrosis primaria bilateral"],
      cx: ["81.51", "Reemplazo total de cadera"],
      inc: ["enfermedad_general", 20],
      prioritaria: true,
    },
    {
      paciente: p("Ana Karen Uicab Moo"),
      dx: ["S83.2", "Desgarro de menisco, actual"],
      cx: ["80.6", "Escisión de menisco de rodilla"],
      inc: ["enfermedad_general", 45],
    },
    {
      paciente: p("Luis Alberto Couoh Ku"),
      dx: ["S52.3", "Fractura de la diáfisis del radio"],
      cx: ["79.32", "RAFI de radio"],
      inc: ["riesgo_trabajo", 12],
    },
    {
      paciente: p("Gabriela Itzel Noh Pat"),
      dx: ["M67.4", "Ganglión de muñeca"],
      cx: ["82.21", "Escisión de lesión de vaina tendinosa de mano"],
    },
    {
      paciente: p("Pedro Antonio Kantún Yam"),
      dx: ["M17.1", "Gonartrosis primaria unilateral"],
      cx: ["81.54", "Reemplazo total de rodilla"],
      inc: ["enfermedad_general", 120],
    },
    {
      paciente: p("Claudia Beatriz Tzuc Can"),
      dx: ["M75.1", "Síndrome del manguito rotatorio"],
      cx: ["83.63", "Reparación del manguito rotador"],
    },
    {
      paciente: p("Juan Carlos Balam Cetz"),
      dx: ["M20.1", "Hallux valgus adquirido"],
      cx: ["77.51", "Bunionectomía con osteotomía"],
    },
    {
      paciente: p("Verónica Isabel Chi Euán"),
      dx: ["M16.1", "Coxartrosis primaria unilateral"],
      cx: ["81.51", "Reemplazo total de cadera"],
    },
    {
      paciente: p("Ricardo Manuel Puc Xool"),
      dx: ["S52.3", "Fractura de la diáfisis del radio"],
      cx: ["79.32", "RAFI de radio"],
      inc: ["riesgo_trabajo", 30],
    },
    {
      paciente: p("Teresa de Jesús Can Ucán"),
      dx: ["M65.3", "Dedo en gatillo"],
      cx: ["82.01", "Exploración de vaina tendinosa de mano"],
    },
    {
      paciente: p("Sergio Eduardo Mex Dzib"),
      dx: ["S83.2", "Desgarro de menisco, actual"],
      cx: ["80.6", "Escisión de menisco de rodilla"],
    },
    {
      paciente: p("Leticia Margarita Kumul Ay"),
      dx: ["M17.1", "Gonartrosis primaria unilateral"],
      cx: ["81.54", "Reemplazo total de rodilla"],
    },
    {
      paciente: p("Manuel Jesús Yah Chuc"),
      dx: ["G56.0", "Síndrome del túnel carpiano"],
      cx: ["04.43", "Liberación del túnel del carpo"],
    },
    {
      paciente: p("Patricia Elizabeth Ku Tec"),
      dx: ["M77.1", "Epicondilitis lateral"],
      cx: ["83.14", "Fasciotomía"],
    },
  ];
}

interface Sembrado {
  j: Jefatura;
  sufijo: string;
  cirugias: Map<string, string>;
  nombre: (i: number) => string;
}

async function sembrar(): Promise<Sembrado> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  // El quirófano del hospital con una sala (para programar, suspender y operar).
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  sinFestivosDeFabrica(unidadId, servicioId);
  psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                  fija_servicio_hospital_id, ofrece_huecos)
        select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
          from public.servicios_hospital h
         where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null`);
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const sala = uuid(
    psql(`select id from public.salas where servicio_id = '${servicioId}' limit 1`),
  );
  const hoy = psql(`select app.hoy_de_la_unidad('${unidadId}')`);
  const jefeAuth = uuid(
    psql(
      `select auth_user_id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'`,
    ),
  );
  /** Como el jefe con su cuenta (claims de su usuario), en una transacción. */
  const comoJefe = (sql: string) =>
    psql(`begin;
          select set_config('request.jwt.claim.sub', '${jefeAuth}', true),
                 set_config('request.jwt.claims', '{"sub": "${jefeAuth}"}', true);
          set local role authenticated;
          ${sql};
          commit;`);
  const sufijo = randomUUID().slice(0, 4);
  const lista = pedidos(sufijo);
  const cirugias = new Map<string, string>();
  const clientes = await Promise.all(j.medicos.map((m) => dispositivoDe(servicioId, m)));
  for (const [i, p] of lista.entries()) {
    const cuerpo = {
      p_paciente: {
        nss: nssFicticio(),
        agregado: "2F1963OR",
        nombre: p.paciente,
        edad: 30 + i,
        telefono: "9990000001",
      },
      p_cirugia: {
        diagnostico_cie10: p.dx[0],
        // 1136: el complemento es obligatorio y no puede ser solo el nombre oficial del código.
        diagnostico_texto: `${p.dx[1]} derecha`,
        procedimiento_cie9: p.cx[0],
        procedimiento_texto: `${p.cx[1]} derecha`,
        lado: "derecho",
        prioritaria: !!p.prioritaria,
        observaciones: i ? null : OBSERVACIONES,
        ruta: i % 3 ? "ambulatoria" : "con_ingreso",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: menosDias(hoy, i === 3 ? 80 : 20) },
        vpo: { ok: true, fecha: menosDias(hoy, 30) },
        vpa: { ok: true, fecha: menosDias(hoy, 10) },
      },
      p_incapacidad: p.inc
        ? { tiene: true, tipo: p.inc[0], inicio: menosDias(hoy, p.inc[1]) }
        : { tiene: false },
      p_material: p.material ? { requiere: true, texto: p.material } : { requiere: false },
      p_clave: randomUUID(),
    };
    if (i % 6 === 4) {
      // Algunas las manda el jefe (son «Mis solicitudes» para él).
      const js = (v: unknown) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
      comoJefe(
        `select app.fn_solicitar_externa(${js(cuerpo.p_paciente)}, ${js(cuerpo.p_cirugia)},
           ${js(cuerpo.p_protocolo)}, ${js(cuerpo.p_incapacidad)}, ${js(cuerpo.p_material)}, '${cuerpo.p_clave}')`,
      );
    } else {
      const { error } = await clientes[i % 3].schema("app").rpc("fn_solicitar_externa", cuerpo);
      expect(error).toBeNull();
    }
    cirugias.set(
      p.paciente,
      uuid(
        psql(`select c.id from public.cirugias c join public.pacientes pa on pa.id = c.paciente_id
               where c.servicio_id = '${servicioId}' and pa.nombre_completo = '${p.paciente.replace(/'/g, "''")}'`),
      ),
    );
  }
  const c = (i: number) => cirugias.get(lista[i].paciente)!;
  // Las primeras llevan tiempo esperando (semáforo naranja y rojo).
  psql(`alter table public.solicitudes_externa disable trigger fija;
        update public.solicitudes_externa set enviada_el = enviada_el - 40 where cirugia_id in ('${c(0)}', '${c(1)}');
        update public.solicitudes_externa set enviada_el = enviada_el - 20 where cirugia_id in ('${c(2)}', '${c(8)}');
        alter table public.solicitudes_externa enable trigger fija;`);
  // El instante (como postgres: las funciones de zona no son de authenticated).
  const inicio = (d: number) =>
    `'${psql(`select ((app.hoy_de_la_unidad('${unidadId}') + ${d})::timestamp + interval '8 hours')
                     at time zone app.zona_horaria_unidad('${unidadId}')`)}'::timestamptz`;
  comoJefe(`reset role; ${APOYO_POR_HORA}
            select pg_temp.programar_por_hora('${c(9)}', null, '${sala}', ${inicio(21)}, 120);
            select pg_temp.programar_por_hora('${c(10)}', null, '${sala}', ${inicio(22)}, 120);
            select pg_temp.programar_por_hora('${c(11)}', null, '${sala}', ${inicio(23)}, 120);
            select pg_temp.programar_por_hora('${c(12)}', null, '${sala}', ${inicio(24)}, 120);
            select pg_temp.programar_por_hora('${c(13)}', null, '${sala}', ${inicio(25)}, 120);
            select app.fn_suspender('${c(11)}', 'suspendida', 'falta_insumos', null, 'Gasas y suturas');
            select app.fn_suspender('${c(12)}', 'cancelada', 'negativa_paciente');
            select app.fn_retirar_externa('${c(14)}', 'Solicitud duplicada')`);
  // Protocolo: a una se le pasaron los laboratorios y a otra le pidieron de nuevo la VPA.
  psql(`alter table public.solicitudes_externa disable trigger user;
        update public.solicitudes_externa set labs_fecha = labs_fecha - 200 where cirugia_id = '${c(5)}';
        alter table public.solicitudes_externa enable trigger user;
        alter table public.cirugia_suspensiones disable trigger user;
        update public.cirugia_suspensiones set faltan = '{vpa}' where cirugia_id = '${c(11)}';
        alter table public.cirugia_suspensiones enable trigger user;`);
  psql(`update public.cirugias set estado = 'realizada', entrada_quirofano = ${inicio(25)},
               salida_quirofano = ${inicio(25)} + interval '2 hours', cerrada_en = now()
         where id = '${c(13)}'`);
  // Una retirada por el médico que la mandó.
  const { error } = await clientes[15 % 3].schema("app").rpc("fn_retirar_externa", {
    p_cirugia: c(15),
    p_motivo: "Mejoró con tratamiento conservador",
  });
  expect(error).toBeNull();
  // El selector «Médico de base»: 30 activos (los que no han mandado nada también salen), uno de
  // nombre muy largo, dos del mismo nombre, uno de baja que sí mandó y uno de baja que no.
  const medico = (nombre: string, matricula: number, activo = true) =>
    `with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, activo)
                values ('${unidadId}', '${servicioId}', 'medico_base', '${nombre}', ${activo})
                returning id)
     insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
     select id, '${unidadId}', '${servicioId}', '${matricula}' from p;`;
  psql(
    [
      medico(MEDICO_LARGO, 71_000_000),
      medico(MEDICO_REPETIDO, 71_000_001),
      medico(MEDICO_REPETIDO, 71_000_002),
      medico(MEDICO_DE_BAJA, 71_000_003, false),
      ...Array.from({ length: 25 }, (_, i) =>
        medico(`Dra. Relleno Ficticia ${String(i + 1).padStart(2, "0")}`, 71_000_010 + i),
      ),
      `update public.personal set activo = false
        where servicio_id = '${servicioId}' and nombre_completo = '${j.medicos[2]}';`,
    ].join("\n"),
  );
  return { j, sufijo, cirugias, nombre: (i: number) => lista[i].paciente };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Sin desplazamiento de la página: lo ancho y lo largo se desplazan dentro de la tabla. */
async function paginaQuieta(page: Page) {
  return page.evaluate(() => ({
    ancho: document.documentElement.scrollWidth <= window.innerWidth + 1,
    alto: document.documentElement.scrollHeight <= window.innerHeight + 1,
  }));
}

const filas = (page: Page) => page.locator("[data-tabla] tbody tr[data-solicitud]");
const tarjetas = (page: Page) => page.locator("[data-tarjetas] [data-solicitud]");

let datos: Sembrado | null = null;
async function sembrado() {
  datos ??= await sembrar();
  return datos;
}

for (const tamano of [
  { nombre: "1440", viewport: { width: 1440, height: 900 }, telefono: false },
  { nombre: "1280", viewport: { width: 1280, height: 800 }, telefono: false },
  { nombre: "390", viewport: { width: 390, height: 844 }, telefono: true },
] as const) {
  test.describe(`a ${tamano.nombre} px`, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use(
      tamano.telefono
        ? { userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: tamano.viewport }
        : { viewport: tamano.viewport },
    );

    for (const tema of ["light", "dark"] as const) {
      test(`tema ${tema === "light" ? "claro" : "oscuro"}: sin colisiones, con filtros y detalle`, async ({
        page,
      }) => {
        const d = await sembrado();
        await page.emulateMedia({ colorScheme: tema });
        await entrarJefe(page, d.j);
        await page.goto("/quirofano/solicitudes");
        await expect(
          page.getByRole("heading", { level: 1, name: "Solicitudes de cirugía" }),
        ).toBeVisible();
        const lista = tamano.telefono ? tarjetas(page) : filas(page);
        await expect(lista).toHaveCount(18);
        await page.waitForTimeout(300);
        expect(await colisiones(page)).toEqual([]);
        // En el teléfono la lista usa toda la página (maqueta de celular, 23-dic).
        expect(await paginaQuieta(page)).toEqual({ ancho: true, alto: !tamano.telefono });

        // Desplazada hasta el final (de lado y hacia abajo): la columna Paciente y el encabezado
        // siguen fijos y nada se encima.
        await page.locator("[data-concentrado] [data-desplazable]").evaluate((el) => {
          el.scrollLeft = el.scrollWidth;
          el.scrollTop = el.scrollHeight;
        });
        await page.waitForTimeout(200);
        expect(await colisiones(page)).toEqual([]);
        if (!tamano.telefono) {
          const pac = page.locator("[data-tabla] thead th").first();
          const caja = page.locator("[data-concentrado] [data-desplazable]");
          const a = await cajaVisible(pac);
          const b = await cajaVisible(caja);
          expect(Math.abs(a.x - b.x)).toBeLessThan(2);
          expect(Math.abs(a.y - b.y)).toBeLessThan(2);
        }

        // El detalle de la más larga: todo cabe.
        await page.locator("[data-concentrado] [data-desplazable]").evaluate((el) => {
          el.scrollLeft = 0;
          el.scrollTop = 0;
        });
        await lista
          .filter({ hasText: d.nombre(0) })
          .first()
          .locator(".cs-nom")
          .click();
        const detalle = page.locator("[data-detalle]");
        await expect(detalle).toHaveAttribute("data-abierto", "");
        await expect(detalle.getByRole("heading", { name: d.nombre(0) })).toBeVisible();
        await page.waitForTimeout(450);
        expect(await colisiones(page)).toEqual([]);
        expect(await colisiones(page, "[data-detalle]")).toEqual([]);
        // Los teléfonos, en el detalle; en la lista, no.
        await expect(detalle.locator('[data-telefonos] a[href="tel:9990000001"]')).toHaveText(
          "999 000 0001",
        );
        await expect(page.locator("[data-telefonos]")).toHaveCount(1);
        await expect(detalle.locator("[data-observaciones]")).toHaveText(OBSERVACIONES);
        await captura(page, `observaciones-${tamano.nombre}-${tema}`);
        await detalle.getByRole("button", { name: "Cerrar" }).click();
        await expect(detalle).not.toHaveAttribute("data-abierto", "");

        if (tamano.telefono) {
          // La hoja de filtros con el selector de patología abierto.
          await page.locator("[data-abrir-filtros]").click();
          const hoja = page.locator("[data-hoja-filtros]");
          await expect(hoja).toHaveAttribute("data-abierto", "");
          await hoja.locator("[data-abrir-patologia]").click();
          await expect(hoja.locator("[data-panel-patologia]")).toBeVisible();
          await page.waitForTimeout(450);
          expect(await colisiones(page, "[data-hoja-filtros]")).toEqual([]);
        } else {
          await page.locator("[data-filtros] [data-abrir-patologia]").click();
          await expect(page.locator("[data-panel-patologia]")).toBeVisible();
          expect(await colisiones(page)).toEqual([]);
          await page.keyboard.press("Escape");
        }

        // «Protocolo»: cuántas hay de cada uno, y la lista queda en las que se eligen.
        const zona = page.locator(tamano.telefono ? "[data-hoja-filtros]" : "[data-filtros]");
        const abrir = zona.locator('[data-filtro="protocolo"]');
        const menu = zona.locator("[data-panel-protocolo]");
        if (tamano.telefono) await zona.locator("[data-abrir-patologia]").click();
        await abrir.click();
        await expect(menu.getByRole("option")).toHaveText([
          "Todos",
          "Por vencer1",
          "Vencido1",
          "Incompleto1",
        ]);
        await page.waitForTimeout(200);
        await captura(page, `protocolo-${tamano.nombre}-${tema}`);
        expect(await colisiones(page, "[data-panel-protocolo]")).toEqual([]);
        // Esc cierra solo el menú.
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        if (tamano.telefono) await expect(zona).toHaveAttribute("data-abierto", "");
        await expect(abrir).toBeFocused();
        for (const [opcion, i] of [
          ["Por vencer", 3],
          ["Vencido", 5],
          ["Incompleto", 11],
        ] as const) {
          await abrir.click();
          await menu.getByRole("option", { name: opcion }).click();
          await expect(abrir).toHaveText(`Protocolo · ${opcion}`);
          await expect(lista).toHaveCount(1);
          await expect(lista.first()).toHaveAttribute(
            "data-solicitud",
            d.cirugias.get(d.nombre(i))!,
          );
        }
        // Con el teclado: arriba hasta «Todos».
        await abrir.click();
        for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
        await page.keyboard.press("Enter");
        await expect(lista).toHaveCount(18);

        // Material y sangre: qué es lo que no requiere, siempre con su nombre.
        if (!tamano.telefono) {
          const de = (i: number) =>
            page.locator(`[data-tabla] tr[data-solicitud="${d.cirugias.get(d.nombre(i))}"]`);
          await expect(de(1).locator('[data-requiere="material"]')).toHaveText(
            "Material: no requiere",
          );
          await expect(de(1).locator('[data-requiere="sangre"]')).toHaveText("Sangre: no requiere");
          await expect(de(0).locator('[data-requiere="material"]')).not.toContainText(
            "no requiere",
          );
          await page.locator("[data-concentrado] [data-desplazable]").evaluate((el) => {
            el.scrollLeft = el.scrollWidth;
          });
          await page.waitForTimeout(200);
          await captura(page, `material-${tamano.nombre}-${tema}`);
          expect(await colisiones(page)).toEqual([]);
        }
      });
    }
  });
}

for (const telefono of [false, true]) {
  test.describe(`selector «Médico de base» a ${telefono ? 390 : 1280} px`, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use(
      telefono
        ? {
            userAgent,
            deviceScaleFactor,
            isMobile,
            hasTouch,
            viewport: { width: 390, height: 844 },
          }
        : { viewport: { width: 1280, height: 800 } },
    );

    test("todos los del servicio, filtrar, combinar y quitar", async ({ page }) => {
      const d = await sembrado();
      await entrarJefe(page, d.j);
      await page.goto("/quirofano/solicitudes");
      const lista = telefono ? tarjetas(page) : filas(page);
      await expect(lista).toHaveCount(18);

      // En el teléfono, dentro de «Filtros y orden»; al cerrar la hoja se ve la lista.
      const hoja = page.locator("[data-hoja-filtros]");
      const zona = telefono ? hoja : page.locator("[data-filtros]");
      const abrir = async () => {
        if (!telefono) return;
        await page.locator("[data-abrir-filtros]").click();
        await expect(hoja).toHaveAttribute("data-abierto", "");
      };
      const cerrar = async () => {
        if (!telefono) return;
        await hoja.getByRole("button", { name: /^Ver \d+$/ }).click();
        await expect(hoja).not.toHaveAttribute("data-abierto", "");
      };
      await abrir();
      await expect(zona.getByText("Médico de base", { exact: true })).toBeVisible();
      const selector = zona.getByRole("combobox", { name: "Médico de base" });
      const [uno, dos, tres] = d.j.medicos.map(sinTitulo);
      const largo = sinTitulo(MEDICO_LARGO);
      const repetido = sinTitulo(MEDICO_REPETIDO);
      const opciones = await selector.locator("option").allTextContents();
      expect(opciones.slice(0, 2)).toEqual(["Todos (18)", "Mis solicitudes (3)"]);
      // Los 30 activos, más el de baja que sí mandó; ni el de baja sin nada ni los de otro servicio.
      expect(opciones).toHaveLength(2 + 30 + 1);
      expect(new Set(opciones).size).toBe(opciones.length);
      expect(opciones).toEqual(
        expect.arrayContaining([
          `${uno} (6)`,
          `${dos} (3)`,
          `${tres} (6)`,
          `${largo} (0)`,
          `${repetido}, matrícula 71000001 (0)`,
          `${repetido}, matrícula 71000002 (0)`,
        ]),
      );
      expect(opciones.join()).not.toContain(sinTitulo(MEDICO_DE_BAJA));

      // Con teclado: se llega tecleando el nombre (sin «Dr.»).
      await selector.focus();
      await page.keyboard.type("Guadalupe");
      await expect(selector.locator("option:checked")).toHaveText(`${largo} (0)`);
      await expect(lista).toHaveCount(0);
      await expect(page.locator("[data-vacio]:visible")).toBeVisible();
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(450);
        const caja = await cajaVisible(selector);
        expect(caja.x).toBeGreaterThanOrEqual(0);
        expect(caja.x + caja.width).toBeLessThanOrEqual(telefono ? 390 : 1280);
        expect(await colisiones(page, telefono ? "[data-hoja-filtros]" : undefined)).toEqual([]);
        await captura(page, `${telefono ? 390 : 1280}-${tema}-elegido-con-0`);
      }
      if (telefono) {
        // Con el nombre más largo, la «×» no se encoge.
        const x = await cajaVisible(zona.getByRole("button", { name: "Quitar médico" }));
        expect(Math.min(x.width, x.height)).toBeGreaterThanOrEqual(44);
      }
      await cerrar();
      if (telefono) {
        await expect(page.locator("[data-activos]")).toContainText(largo);
        for (const tema of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(450);
          await captura(page, `390-${tema}-hoja-cerrada`);
        }
      }

      // Cambiar de médico no pide nada a la red: sin conexión filtra igual.
      await abrir();
      await page.context().setOffline(true);
      await selector.selectOption({ label: `${dos} (3)` });
      await expect(lista).toHaveCount(3);
      await selector.selectOption({ label: "Todos (18)" });
      await expect(lista).toHaveCount(18);
      await page.context().setOffline(false);

      // Combinado con el estado y con otro orden: cuentan los demás filtros y el orden no se mueve.
      await selector.selectOption({ label: `${uno} (6)` });
      await expect(lista).toHaveCount(6);
      if (!telefono)
        for (const tema of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: tema });
          await captura(page, `1280-${tema}-con-solicitudes`);
        }
      const orden = zona.getByRole("combobox", { name: "Orden" });
      await orden.selectOption({ label: "Más días de incapacidad" });
      await zona.locator("[data-filtro-estado]").selectOption("programada");
      await expect(lista).toHaveCount(1);
      await expect(lista.first()).toContainText(d.nombre(9));
      await expect(selector.locator("option:checked")).toHaveText(`${uno} (1)`);
      await expect(selector.locator("option").first()).toHaveText("Todos (2)");
      await selector.selectOption({ label: "Mis solicitudes (1)" });
      await expect(lista.first()).toContainText(d.nombre(10));

      // Se quita solo el médico: lo demás sigue puesto y el foco queda en el selector.
      await zona.getByRole("button", { name: "Quitar médico" }).click();
      await expect(selector).toBeFocused();
      await expect(selector).toHaveValue("");
      await expect(lista).toHaveCount(2);
      await expect(zona.getByRole("button", { name: "Quitar médico" })).toHaveCount(0);
      await zona.locator("[data-filtro-estado]").selectOption("todas");
      await expect(orden.locator("option:checked")).toHaveText("Más días de incapacidad");
      await expect(lista).toHaveCount(18);

      if (telefono) {
        // Fuera de la hoja también se ve y se quita.
        await selector.selectOption({ label: `${tres} (6)` });
        await cerrar();
        await expect(page.locator("[data-abrir-filtros]")).toHaveAccessibleName(
          "Filtros y orden, 1 puesto",
        );
        await page.locator("[data-activos] button").filter({ hasText: tres }).click();
        await expect(page.locator("[data-activos]")).toHaveCount(0);
        await expect(lista).toHaveCount(18);
      }
    });
  });
}

test("los filtros en la computadora: un renglón a 1280 y 1440; «Orden» nunca se separa de su lista", async ({
  page,
}) => {
  const d = await sembrado();
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, d.j);
  await page.goto("/quirofano/solicitudes");
  await expect(filas(page)).toHaveCount(18);
  const zona = page.locator("[data-filtros]");
  const medico = zona.locator("[data-filtro-medico]");
  const orden = zona.getByRole("combobox", { name: "Orden" });
  const revisar = async (cual: string) => {
    for (const ancho of [640, 1280, 1440]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.waitForTimeout(400);
      const alto = (await cajaVisible(zona)).height;
      if (ancho >= 1280) expect(alto, `${cual} a ${ancho}`).toBeLessThan(40);
      const etiqueta = await cajaVisible(zona.getByText("Orden", { exact: true }));
      const lista = await cajaVisible(orden);
      expect(etiqueta.y).toBeGreaterThanOrEqual(lista.y);
      expect(etiqueta.y + etiqueta.height).toBeLessThanOrEqual(lista.y + lista.height);
      expect(lista.x - (etiqueta.x + etiqueta.width)).toBeLessThan(12);
      expect(lista.x + lista.width).toBeLessThanOrEqual(ancho);
      await expect(page.locator("[data-cuenta]")).toBeVisible();
      expect(await colisiones(page)).toEqual([]);
      await captura(page, `filtros-${ancho}-${cual}`);
    }
  };
  await revisar("sin-filtros");
  await medico.selectOption({ label: `${sinTitulo(MEDICO_LARGO)} (0)` });
  await orden.selectOption({ label: "Sugerido: RT y prolongadas, luego EG" });
  await revisar("con-filtros");
});

test.describe("lo que se elige antes de que la página responda no se pierde", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("médico, estado, orden y buscador puestos sin React se aplican al cargar", async ({
    page,
  }) => {
    const d = await sembrado();
    await entrarJefe(page, d.j);
    await page.goto("/quirofano/solicitudes");
    await expect(filas(page)).toHaveCount(18);
    const zona = page.locator("[data-filtros]");
    const medico = zona.locator("[data-filtro-medico]");
    const orden = zona.getByRole("combobox", { name: "Orden" });

    let soltar = await detenerScripts(page);
    await page.reload({ waitUntil: "commit" });
    await medico.selectOption({ label: "Mis solicitudes (3)" });
    await zona.locator("[data-filtro-estado]").selectOption("programada");
    await orden.selectOption({ label: "Solicitud más antigua" });
    soltar();
    await expect(filas(page)).toHaveCount(1);
    await expect(filas(page)).toContainText(d.nombre(10));
    await expect(medico.locator("option:checked")).toHaveText("Mis solicitudes (1)");
    await expect(zona.locator("[data-filtro-estado]")).toHaveValue("programada");
    await expect(orden.locator("option:checked")).toHaveText("Solicitud más antigua");

    soltar = await detenerScripts(page);
    await page.reload({ waitUntil: "commit" });
    await page.locator("[data-buscador]").fill("kantun");
    soltar();
    await expect(filas(page)).toHaveCount(1);
    await expect(page.locator("[data-buscador]")).toHaveValue("kantun");
  });

  test("elegir el estado justo mientras React toma la página", async ({ page }) => {
    const d = await sembrado();
    await entrarJefe(page, d.j);
    await ponerAlHidratar(page, "[data-filtros] [data-filtro-estado]", "programada");
    // El instante dura muy poco: se recarga hasta alcanzarlo, y en todas debe quedar aplicado.
    await expect(async () => {
      await page.goto("/quirofano/solicitudes");
      await page.waitForFunction(() => "__momento" in window);
      const momento = await page.evaluate(
        () => (window as unknown as { __momento: string }).__momento,
      );
      test.info().annotations.push({ type: "momento", description: momento });
      expect.soft(await filas(page).count()).toBeGreaterThan(0);
      await page.waitForTimeout(500);
      expect
        .soft(await page.locator("[data-filtro-estado]:visible").inputValue())
        .toBe("programada");
      expect.soft(await filas(page).count()).toBe(2);
      expect(momento).toBe("justo");
    }).toPass({ timeout: 60_000 });
  });
});

test.describe("filtros, buscador, quitar de la cola y «Programar»", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("escritorio", async ({ page }) => {
    const d = await sembrado();
    await entrarJefe(page, d.j);
    await page.goto("/quirofano/solicitudes");
    await expect(filas(page)).toHaveCount(18);
    // Estados derivados de la base.
    const estadoDe = (i: number) =>
      filas(page)
        .filter({ hasText: d.nombre(i) })
        .first()
        .getAttribute("data-estado");
    expect(await estadoDe(9)).toBe("programada");
    expect(await estadoDe(11)).toBe("suspendida");
    expect(await estadoDe(12)).toBe("cancelada");
    expect(await estadoDe(13)).toBe("operada");
    expect(await estadoDe(14)).toBe("cancelada");
    expect(await estadoDe(15)).toBe("retirada");
    // El semáforo de las que llevan tiempo.
    await expect(
      filas(page)
        .filter({ hasText: d.nombre(0) })
        .locator(".cs-esp"),
    ).toHaveAttribute("data-tono", "rojo");

    // Médico: «Mis solicitudes» (las que mandó el jefe) y un médico de base.
    const medico = page.locator("[data-filtros] [data-filtro-medico]");
    await medico.selectOption({ label: "Mis solicitudes (3)" });
    await expect(filas(page)).toHaveCount(3);
    await medico.selectOption({ label: `${sinTitulo(d.j.medicos[1])} (3)` });
    await expect(filas(page)).toHaveCount(3);
    await medico.selectOption({ label: "Todos (18)" });
    await expect(filas(page)).toHaveCount(18);

    // Patología: la categoría M16 (cadera) y luego un solo código.
    await page.locator("[data-filtros] [data-abrir-patologia]").click();
    const panel = page.locator("[data-panel-patologia]");
    await panel.getByLabel("Buscar patología").fill("M16");
    await panel.locator('[data-patologia="g:M16"]').click();
    await expect(filas(page)).toHaveCount(3);
    await expect(page.locator("[data-filtros] [data-abrir-patologia]")).toContainText("M16");
    await page.locator("[data-filtros] [data-abrir-patologia]").click();
    await panel.getByLabel("Buscar patología").fill("menisco");
    await panel.locator('[data-patologia="c:S83.2"]').click();
    await expect(filas(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Quitar patología" }).click();
    await expect(filas(page)).toHaveCount(18);

    // Estado: sin fecha (en cola y suspendidas); luego programadas.
    await page.locator("[data-filtros] [data-filtro-estado]").selectOption("sin_fecha");
    await expect(filas(page)).toHaveCount(12);
    await page.locator("[data-filtros] [data-filtro-estado]").selectOption("programada");
    await expect(filas(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Quitar filtros" }).click();
    await expect(filas(page)).toHaveCount(18);

    // Buscador: por nombre sin acentos y por diagnóstico.
    await page.locator("[data-buscador]").fill("kantun");
    await expect(filas(page)).toHaveCount(1);
    await page.locator("[data-buscador]").fill("tunel carpiano");
    await expect(filas(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Borrar búsqueda" }).click();
    await expect(filas(page)).toHaveCount(18);

    // Detalle: historial de la suspendida, sus acciones y quitarla de la cola con motivo.
    await filas(page)
      .filter({ hasText: d.nombre(11) })
      .first()
      .click();
    const detalle = page.locator("[data-detalle]");
    await expect(detalle.locator("[data-historial] li")).toHaveCount(3);
    await expect(detalle.locator("[data-programar]")).toHaveText("Reprogramar");
    await detalle.locator("[data-quitar]").click();
    const confirmar = detalle.locator("[data-confirmar-quitar]");
    await expect(confirmar).toBeDisabled();
    await detalle.getByRole("radio", { name: "Paciente no localizable" }).check();
    await expect(confirmar).toBeEnabled();
    await confirmar.click();
    await expect(page.getByText(`${d.nombre(11)} salió de la cola`)).toBeVisible();
    await expect(filas(page).filter({ hasText: d.nombre(11) })).toHaveAttribute(
      "data-estado",
      "cancelada",
    );
    await expect(detalle.locator("[data-historial]")).toContainText(
      "Quitada de la cola por la jefatura",
    );
    expect(
      psql(
        `select retiro_motivo from public.solicitudes_externa where cirugia_id = '${d.cirugias.get(d.nombre(11))}'`,
      ),
    ).toBe("Paciente no localizable");
    await detalle.getByRole("button", { name: "Cerrar" }).click();

    // Una programada: «Ver en el tablero».
    await filas(page)
      .filter({ hasText: d.nombre(9) })
      .first()
      .click();
    await expect(detalle.locator("[data-ver-tablero]")).toHaveAttribute("href", /vista=dia&fecha=/);
    await detalle.getByRole("button", { name: "Cerrar" }).click();

    // «Programar» una en cola: el tablero abre con ella tomada en «Consulta externa».
    const nombre = d.nombre(6);
    await filas(page).filter({ hasText: nombre }).first().click();
    await detalle.locator("[data-programar]").click();
    const banda = page.locator("[data-ms-banda='tomada']");
    await expect(banda).toContainText(nombre, { timeout: 30_000 });
    await expect.poll(() => page.url()).not.toContain("programar=");
    const destino = page.locator('[data-ms-libre][data-ms-destino="ok"]').first();
    await expect(destino).toBeVisible();
    await destino.click();
    await expect(banda).toHaveCount(0);
    await expect
      .poll(() => psql(`select estado from public.cirugias where id = '${d.cirugias.get(nombre)}'`))
      .toBe("programada");
    await page.goto("/quirofano/solicitudes");
    await expect(filas(page).filter({ hasText: nombre })).toHaveAttribute(
      "data-estado",
      "programada",
    );
  });

  test("prioritaria: la jefatura la marca, sube al principio de externa, se filtra y se quita", async ({
    page,
  }) => {
    const d = await sembrado();
    const nombre = d.nombre(17);
    const cirugia = d.cirugias.get(nombre)!;
    const marcada = () =>
      psql(
        `select prioritaria_en is not null from public.solicitudes_externa where cirugia_id = '${cirugia}'`,
      );
    const primeraEnCola = async () => {
      await page.goto("/quirofano?vista=semana");
      await abrirPorProgramar(page, "externa");
      return page.locator("[data-ms-cola='externa'] [data-ms-cola-item]").first();
    };
    await entrarJefe(page, d.j);
    await expect(await primeraEnCola()).not.toContainText(nombre);

    await page.goto("/quirofano/solicitudes");
    const fila = filas(page).filter({ hasText: nombre });
    await expect(fila).toBeVisible();
    await expect(page.locator("[data-tabla] [data-prioritaria]")).toHaveCount(0);
    await esperarHidratacion(fila);
    await fila.click();
    const detalle = page.locator("[data-detalle]");
    await expect(detalle).toHaveAttribute("data-abierto", "");
    await expect(detalle).toContainText("Prioridad del médico");
    const marca = detalle.getByRole("switch", { name: "Marcar como prioritaria" });
    await expect(marca).not.toBeChecked();
    await marca.click();
    await expect(detalle.getByText(/^La marcó la jefatura hoy, \d{2}:\d{2}$/)).toBeVisible();
    await expect(marca).toBeChecked();
    expect(marcada()).toBe("t");
    await captura(page, "prioritaria-detalle");
    await detalle.getByRole("button", { name: "Cerrar" }).click();
    await expect(fila.locator("[data-prioritaria]")).toHaveText("Prioritaria · Jefatura");
    await captura(page, "prioritaria-lista");

    const filtro = page.locator("[data-filtros] [data-filtro='prioritarias']");
    await filtro.click();
    await expect(filtro).toHaveAttribute("aria-pressed", "true");
    await expect(filas(page)).toHaveCount(1);
    await expect(fila).toBeVisible();
    await filtro.click();

    await expect(await primeraEnCola()).toContainText(nombre);

    await page.goto("/quirofano/solicitudes");
    await esperarHidratacion(fila);
    await fila.click();
    await expect(detalle).toHaveAttribute("data-abierto", "");
    await marca.click();
    await expect(detalle.getByText("Va al principio de consulta externa.")).toBeVisible();
    await expect(marca).not.toBeChecked();
    expect(marcada()).toBe("f");
    await detalle.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.locator("[data-tabla] [data-prioritaria]")).toHaveCount(0);
  });

  test("médico de base: no ve el destino y la dirección lo regresa", async ({ page }) => {
    const d = await sembrado();
    await quitarSesion(page);
    const { crearEnlacePersona } = await import("./apoyo/supabase");
    await page.goto(`/e/${await crearEnlacePersona(d.j.servicioId, d.j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto("/quirofano/solicitudes");
    await expect(page).toHaveURL(/\/quirofano$/);
    await expect(page.getByRole("link", { name: "Solicitudes", exact: true })).toHaveCount(0);
  });
});

for (const tamano of [
  { nombre: "1280", ancho: 1280, alto: 800, celular: false },
  { nombre: "390", ancho: 390, alto: 844, celular: true },
])
  test.describe(`los detalles desde la cola, a ${tamano.nombre} px`, () => {
    const { userAgent, isMobile, hasTouch } = devices["iPhone 14"];
    const viewport = { width: tamano.ancho, height: tamano.alto };
    test.use(tamano.celular ? { userAgent, isMobile, hasTouch, viewport } : { viewport });
    test("«i» abre la ficha con el protocolo punto por punto y no toma la cirugía", async ({
      page,
    }) => {
      const d = await sembrado();
      const id = (i: number) => d.cirugias.get(d.nombre(i))!;
      await entrarJefe(page, d.j);
      await page.goto("/quirofano?vista=semana");
      await abrirPorProgramar(page, "externa");
      const boton = page.locator(`[data-ms-detalles="${id(5)}"]`).filter({ visible: true });
      await boton.scrollIntoViewIfNeeded();
      if (tamano.celular) await boton.tap();
      else await boton.click();
      const ficha = page.locator(`[data-ms-detalles-de="${id(5)}"]`);
      await expect(ficha).toBeVisible();
      await expect(ficha).toContainText("35 años");
      await expect(ficha).toContainText("2F1963OR");
      await expect(ficha).toContainText("S83.2 Desgarro de menisco, actual derecha");
      await expect(ficha).toContainText("80.6 Escisión de menisco de rodilla derecha");
      await expect(ficha.getByRole("heading", { name: "Protocolo: falta 1" })).toBeVisible();
      await expect(ficha.locator("[data-punto='laboratorios']")).toHaveAttribute(
        "data-estado",
        "falta",
      );
      await expect(ficha.locator("[data-punto='laboratorios']")).toContainText(/Vencieron el \d/);
      await expect(ficha.locator("[data-punto='vpo']")).toContainText(/Vigente hasta el \d/);
      await expect(ficha.locator("[data-punto='donadores']")).toContainText("No se pidió sangre");
      // Entra completa en la ventana, y nada quedó tomado.
      await page.waitForTimeout(500);
      const caja = (await ficha.boundingBox())!;
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.width).toBeLessThanOrEqual(tamano.ancho);
      if (!tamano.celular) expect(caja.y + caja.height).toBeLessThanOrEqual(tamano.alto);
      await expect(page.locator("[data-ms-banda='tomada']")).toHaveCount(0);
      await captura(page, `cola-detalles-${tamano.nombre}`);
      if (tamano.celular)
        await page
          .locator("dialog[open]")
          .filter({ has: ficha })
          .last()
          .getByRole("button", { name: "Cerrar" })
          .last()
          .tap();
      else await page.keyboard.press("Escape");
      // En celular la hoja cerrada conserva su contenido, oculto.
      await expect(ficha).toBeHidden();
      await expect(boton).toBeVisible();
    });
  });
