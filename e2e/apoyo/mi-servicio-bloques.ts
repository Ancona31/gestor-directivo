import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  clienteAnonimo,
  idDe,
  psql,
  sembrarJefatura,
  sinFestivosDeFabrica,
  type Jefatura,
} from "./supabase";
import { completarProtocolo, pacienteEn } from "./salidas";
import { quitarSesion } from "./sesion";
import { cajaVisible } from "./caja-visible";
import { esperarHidratacion } from "./reposo";

/**
 * «Mi servicio» por bloques en las pruebas: un hospital ficticio con dos salas propias (Sala 1 y
 * Sala 2), una de la colegiada (Sala 3), la cola con de todo y la semana que viene ya empezada.
 */
const CAPTURAS = process.env.MS_CAPTURAS ?? "";
export const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
export const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};
export const sql = (v: string) => v.replace(/'/g, "''");
export const nssFicticio = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

export interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  sh: string;
  jefePersonal: string;
  lunes: string;
  dia: (n: number) => string;
  sala1: string;
  sala2: string;
  sala3: string;
  /** Cirugías de consulta externa por nombre corto. */
  cx: Record<string, string>;
  /** Programaciones sembradas por nombre corto. */
  prog: Record<string, string>;
  piso: string;
}

/**
 * Las tareas de cada minuto tocan por primera vez al hospital recién sembrado (la junta y la copia de la
 * programación de ayer) y avisan. Es un cambio de verdad que no es de nadie en particular: la pantalla se lee
 * completa. Quien espera o cuenta lecturas las adelanta aquí, para que no caigan a media prueba.
 */
export function adelantarTareasDelMinuto(esc: Pick<Escenario, "unidadId">) {
  psql(`select app.colegiada_al_dia('${uuid(esc.unidadId)}', now())`);
  psql("select app.guardar_programaciones()");
}

export async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

export const NOMBRES: Record<string, [string, string]> = {
  ana: ["Ana Sofía Pech Tzuc", "Rodilla izq."],
  luis: ["Luis Chan May", "Cadera der."],
  rosa: ["Rosa May Kú", "Hombro izq."],
  jose: ["José Guadalupe Chuc Canché", "Tibia der."],
  maria: ["María de los Ángeles Concepción Hernández", "Fémur izq."],
  larga: ["Bartolomé Eustaquio Hernández", "Revisión de artroplastia total de cadera"],
  pedro: ["Pedro Ek Balam", "Clavícula der."],
  karla: ["Karla Puc Tun", "Muñeca der."],
  operada: ["Ismael Couoh Pech", "Rodilla izq."],
  suspendida: ["Jacinto Ek Tun", "Tobillo der."],
  colegiada: ["Damaris Uc Tec", "Rodilla izq."],
};

/** Una cirugía de consulta externa del servicio, en cola, con su protocolo al día (ficticia). */
export function externa(
  e: Pick<Escenario, "unidadId" | "servicioId" | "jefePersonal">,
  clave: string,
  persona?: { nombre: string; nss: string; agregado: string },
): string {
  const [suNombre, complemento] = NOMBRES[clave];
  const { nombre, nss, agregado } = persona ?? {
    nombre: suNombre,
    nss: nssFicticio(),
    agregado: "1M1980OR",
  };
  const pa = uuid(
    psql(`insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
          values ('${e.unidadId}', '${e.servicioId}', '${sql(nss)}', '${sql(agregado)}', '${sql(nombre)}')
          returning id`),
  );
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
            procedimiento_planeado_texto)
          values ('${e.unidadId}', '${e.servicioId}', '${pa}', 'externa', '81.54', '${sql(complemento)}')
          returning id`),
  );
  psql(`insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha,
          vpa_fecha, declarado_por, declarado_en, enviada_el, clave_idempotencia)
        values ('${e.unidadId}', '${e.servicioId}', '${cx}', 47, app.hoy_de_la_unidad('${e.unidadId}') - 2,
          app.hoy_de_la_unidad('${e.unidadId}') - 2, app.hoy_de_la_unidad('${e.unidadId}') - 2,
          '${e.jefePersonal}', now() - interval '2 days', app.hoy_de_la_unidad('${e.unidadId}') - 3,
          gen_random_uuid())`);
  return cx;
}

/** Una sala con sus turnos; `propia`: chips de un solo servicio (el de la prueba). */
function sala(
  e: Pick<Escenario, "unidadId" | "servicioId" | "sh">,
  nombre: string,
  turnos: string[],
  propia: boolean,
) {
  return uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          values ('${e.unidadId}', '${e.servicioId}', '${nombre}', '{${turnos.join(",")}}', false,
                  ${propia ? `'${e.sh}'` : "null"}, false)
          returning id`),
  );
}

export async function sembrarMiServicio(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const sh = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and servicio_argus_id = '${servicioId}' and quitado_en is null`),
  );
  const jefePersonal = uuid(
    psql(`select id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'
           order by creado_en limit 1`),
  );
  const base = { unidadId, servicioId, sh, jefePersonal };
  const sala1 = sala(base, "Sala 1", ["matutino", "vespertino"], true);
  const sala2 = sala(base, "Sala 2", ["matutino"], true);
  const sala3 = sala(base, "Sala 3", ["matutino", "vespertino"], false);
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  const dia = (n: number) => fecha(psql(`select '${lunes}'::date + ${n}`));
  // El viernes es festivo; el jueves, la Sala 2 está cerrada (mantenimiento).
  psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
        values ('${unidadId}', '${servicioId}', '${dia(4)}', 'Día ficticio', 'agregado')`);
  sinFestivosDeFabrica(unidadId, servicioId);
  const cx: Record<string, string> = {};
  for (const k of Object.keys(NOMBRES)) cx[k] = externa(base, k);
  // La larga pide 6 h de sala: no cabe en un turno de 5 h 30.
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id,
          duracion_min)
        values ('${unidadId}', '${servicioId}', 'cirugia', '${cx.larga}', '${sh}', 360)`);
  const jefe = await clienteJefe(j);
  const { error: eCierre } = await jefe.schema("app").rpc("fn_ms_cerrar_fecha", {
    p_sala: sala2,
    p_fecha: dia(3),
    p_motivo: "Mantenimiento",
  } as never);
  expect(eCierre).toBeNull();
  const prog: Record<string, string> = {};
  const programar = async (
    k: string,
    salaId: string,
    d: number,
    turno: "matutino" | "vespertino",
    espacio: number,
    duracion: number,
  ) => {
    const { data, error } = await jefe.schema("app").rpc("fn_ms_programar", {
      p_ref_tipo: "cirugia",
      p_ref_id: cx[k],
      p_sala: salaId,
      p_fecha: dia(d),
      p_turno: turno,
      p_espacio: espacio,
      p_duracion_min: duracion,
      p_clave: randomUUID(),
    } as never);
    if (error) throw new Error(`programar ${k}: ${error.message}`);
    prog[k] = uuid(String((data as { programacion_id: string }).programacion_id));
  };
  await programar("ana", sala1, 0, "matutino", 1, 150);
  await programar("luis", sala1, 0, "matutino", 2, 90);
  await programar("rosa", sala2, 1, "matutino", 1, 120);
  await programar("jose", sala1, 2, "vespertino", 1, 60);
  // «En la colegiada»: una del servicio en la Sala 3 (apartada en la mesa), el martes.
  const p = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
            turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
          values ('${unidadId}', '${servicioId}', '${sh}', '${sala3}', '${dia(1)}', 'matutino',
            ('${dia(1)}'::timestamp + interval '8 hours') at time zone app.zona_horaria_unidad('${unidadId}'),
            ('${dia(1)}'::timestamp + interval '9 hours') at time zone app.zona_horaria_unidad('${unidadId}'),
            '${cx.colegiada}', 'propuesta', 1, 'apartado', now() - interval '1 day', '${jefePersonal}')
          returning id`),
  );
  psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${p}'
         where id = '${cx.colegiada}'`);
  // La semana pasada: una operada (✓) y una suspendida (atenuada bajo su turno), en la Sala 1.
  const pasado = fecha(psql(`select '${lunes}'::date - 7`));
  const instante = (min: number) =>
    `('${pasado}'::timestamp + interval '${min} minutes') at time zone app.zona_horaria_unidad('${unidadId}')`;
  for (const [k, e1, e2, liberada] of [
    ["operada", 480, 630, false],
    ["suspendida", 630, 720, true],
  ] as const) {
    const id = uuid(
      psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
              fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por,
              liberada_en, liberada_motivo)
            values ('${unidadId}', '${servicioId}', '${sh}', '${sala1}', '${pasado}', 'matutino',
              ${instante(e1)}, ${instante(e2)}, '${cx[k]}', 'programada', ${liberada ? 2 : 1}, 'mi_servicio',
              now() - interval '9 days', '${jefePersonal}', ${liberada ? "now() - interval '7 days'" : "null"},
              ${liberada ? "'suspendida'" : "null"})
            returning id`),
    );
    psql(`update public.cirugias set estado = '${liberada ? "suspendida" : "realizada"}',
            programacion_actual_id = ${liberada ? "null" : `'${id}'`} where id = '${cx[k]}'`);
  }
  // Un paciente de Piso listo para programar.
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
  const { estanciaId } = await pacienteEn(s, {
    nombre: "Teodoro Balam Ek",
    cama: "306",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(s, estanciaId);
  return {
    j,
    servicioId,
    unidadId,
    sh,
    jefePersonal,
    lunes,
    dia,
    sala1,
    sala2,
    sala3,
    cx,
    prog,
    piso: uuid(estanciaId),
  };
}

export async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

export const clave = (salaId: string, f: string, turno: string, espacio: number) =>
  `${salaId}|${f}|${turno}|${espacio}`;

export async function abrirSemana(page: Page, e: Escenario) {
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await expect(page.locator("[data-ms='tablero'][data-ms-vista='semana']")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(`[data-ms-chip='${e.prog.ana}']`)).toBeVisible();
  await esperarHidratacion(chip(page, e.prog.ana));
}

/** Recarga y espera a que esa tarjeta ya responda: un toque antes de eso se pierde. */
export async function recargar(page: Page, tarjeta: Locator) {
  await page.reload();
  await esperarHidratacion(tarjeta);
}

/**
 * Que terminen las animaciones (cajón, aviso, chips) antes de medir. Solo las que corren con el reloj: el título que se encoge al
 * desplazar la página no termina hasta que alguien la desplaza.
 */
export async function quieto(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.timeline === document.timeline)
              .map((a) => a.finished.catch(() => undefined)),
          ).then(() => r()),
        ),
      ),
  );
  await page.waitForTimeout(150);
}

export async function capturar(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await quieto(page);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

export const chip = (page: Page, id: string) => page.locator(`[data-ms-chip='${id}']`);
export const espacio = (page: Page, k: string) => page.locator(`[data-ms-soltar='espacio|${k}']`);

/** Arrastra con el ratón de `desde` a `hasta`, con pasos (1:1) y esperando el pintado de destinos. */
export async function arrastrarRaton(page: Page, desde: Locator, hasta: () => Locator) {
  await expect(desde).toBeVisible({ timeout: 15_000 });
  await quieto(page);
  const a = await cajaVisible(desde);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 6, { steps: 4 });
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  const destino = hasta();
  await destino.scrollIntoViewIfNeeded().catch(() => undefined);
  const b = await cajaVisible(destino);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  return {
    soltar: async () => {
      await page.mouse.up();
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
    },
  };
}

export async function abrirCola(page: Page, cola: "piso" | "externa" | "suspendidas") {
  const tira = page.locator(`[data-ms-tira-cola='${cola}']`);
  if (await tira.isVisible()) {
    await tira.click();
    await expect(page.locator("[data-ms-cajon]")).toHaveAttribute("data-abierto");
  } else await page.locator(`[data-ms-pestana='${cola}']`).click();
  await quieto(page);
}

/** Semana en escritorio: cuántos días se ven enteros y cuántos cortados en el calendario. */
export async function diasALaVista(page: Page) {
  await expect(page.locator(".ms-dia[data-dia]").first()).toBeVisible();
  return page.evaluate(() => {
    const l = document.querySelector<HTMLElement>("[data-ms-lienzo]")!;
    const b = l.getBoundingClientRect();
    // Lo que tapa la columna fija de salas (margen, columna y hueco).
    const izq = document.querySelector(".ms-canal")!.getBoundingClientRect().right;
    let enteros = 0;
    let cortados = 0;
    for (const d of document.querySelectorAll(".ms-dia[data-dia]")) {
      const r = d.getBoundingClientRect();
      const ve = Math.min(r.right, b.left + l.clientWidth) - Math.max(r.left, izq);
      if (ve >= r.width - 1) enteros++;
      else if (ve > 1) cortados++;
    }
    return { enteros, cortados };
  });
}
