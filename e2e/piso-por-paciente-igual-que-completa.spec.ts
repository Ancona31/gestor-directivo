import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { leerCambiosAlAbrir, leerCambiosDesde } from "@/lib/datos/cambios";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerEgresosDeHoy } from "@/lib/datos/censo/egresos";
import { leerCensoDelDia, leerPrioritarios, type CensoDelDia } from "@/lib/datos/censo/lectura";
import { leerPorPaciente, type PorPaciente } from "@/lib/datos/censo/leer-renglones";
import {
  bastanRenglones,
  conRenglones,
  juntarCenso,
  prioritariosSueltos,
  SIN_SUELTOS,
  type Sueltos,
  yaLeidos,
} from "@/lib/datos/censo/renglones";
import { leerPendientesDeHoy } from "@/lib/datos/pendientes-de-hoy";
import {
  leerLoDeHoy,
  leerLoDelModo,
  leerLoDelPase,
  leerPasePorPaciente,
  type LoDelPase,
} from "@/lib/datos/piso";
import { loDelCenso } from "@/lib/dominio/lo-del-censo";
import { conLoDelCenso } from "@/lib/dominio/pendientes-de-hoy";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { interesaA, soloDePacientes } from "@/lib/en-vivo/por-cambios";
import { nssFicticio } from "./apoyo/censo";
import { clienteJefe } from "./apoyo/mi-servicio-bloques";
import {
  dispositivoDe,
  haySupabase,
  idDe,
  leerPorCambios,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * 176 · Entra y sale: contra la base de verdad y sin navegador, lo que cada pantalla del piso va juntando por paciente
 * dice lo mismo que su lectura completa, en dos hospitales a la vez y sin releer la página ni una sola vez. Datos
 * ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 600_000 });

type Cliente = Awaited<ReturnType<typeof dispositivoDe>>;
const deLaApp = (c: Cliente) => c as unknown as ClienteSupabase;

async function hospital() {
  const sufijo = Math.random().toString(16).slice(2, 6);
  const otra = `Andrea Prueba Chan ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }],
  });
  leerPorCambios(j.servicioId, true);
  const [hace, mira, jefe] = [
    await dispositivoDe(j.servicioId, otra),
    await dispositivoDe(j.servicioId, j.residente),
    (await clienteJefe(j)) as unknown as Cliente,
  ];
  const llamar = async (c: Cliente, fn: string, args: object): Promise<unknown> => {
    const { data, error } = await c.schema("app").rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  const ingresar = async (cama: string | null, nss = nssFicticio()) => {
    const r = await llamar(hace, "fn_ingresar_paciente", {
      p_via_ingreso: "urgencias",
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S82.6",
      p_diagnostico_texto: "Fractura de tobillo, Weber B",
      p_lado: "izquierdo",
      p_requiere_protocolo: true,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba ${nss.slice(-4)}`,
      p_nss: nss,
      p_cama: cama,
    });
    return (r as { estancia_id: string }).estancia_id;
  };
  const egresar = (e: string) =>
    llamar(hace, "fn_egresar_censo", {
      p_estancia: e,
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_pendientes: "no_aplican",
    });
  return { j, hace, mira, jefe, llamar, ingresar, egresar };
}

/** Lo que cada pantalla lee además del censo: completa, y suelta con la misma función que le contesta la app. */
type Prioritarios = Promise<LecturaPrioritarios>;
interface Pantalla {
  clases: "censo" | "hoy" | "pase" | "pendientes";
  completa: (c: ClienteSupabase, p: Prioritarios) => Promise<unknown>;
  suelta: (c: ClienteSupabase, e: string[]) => Promise<PorPaciente<unknown> | null>;
}
const PANTALLAS: Record<string, Pantalla> = {
  Censo: {
    clases: "censo",
    completa: (c) => leerEgresosDeHoy(c),
    suelta: (c, e) => leerPorPaciente(c, e, () => leerEgresosDeHoy(c)),
  },
  "Resumen de piso": {
    clases: "hoy",
    completa: (c, p) => leerLoDeHoy(c, p),
    suelta: (c, e) =>
      leerPorPaciente(c, e, (piezas) =>
        leerLoDeHoy(
          c,
          piezas.then((x) => x.prioritarios),
          undefined,
          piezas,
        ),
      ),
  },
  Pase: {
    clases: "pase",
    completa: (c) => leerLoDelPase(c),
    suelta: (c, e) => leerPasePorPaciente(c, e),
  },
  "Modo pendientes": {
    clases: "pendientes",
    completa: (c, p) => leerLoDelModo(c, p),
    suelta: (c, e) =>
      leerPorPaciente(c, e, (piezas) =>
        leerLoDelModo(
          c,
          piezas.then((x) => x.prioritarios),
        ),
      ),
  },
  Pendientes: {
    clases: "pendientes",
    completa: (c) => leerPendientesDeHoy(c, Promise.resolve(true)),
    suelta: (c, e) => leerPorPaciente(c, e, () => leerPendientesDeHoy(c, Promise.resolve(true))),
  },
};

interface Vista {
  censo: CensoDelDia;
  resto: unknown;
  avisos: LecturaPrioritarios;
}
interface Abierta {
  quien: string;
  c: ClienteSupabase;
  nombre: string;
  cursor: string;
  pagina: Vista;
  sueltos: Sueltos;
  resto: unknown;
}

async function completa(c: ClienteSupabase, nombre: string): Promise<Vista> {
  const p = leerPrioritarios(c);
  const [censo, resto, avisos] = await Promise.all([
    leerCensoDelDia(c, new Date(), { prioritarios: p }),
    PANTALLAS[nombre].completa(c, p),
    p,
  ]);
  return { censo, resto, avisos };
}

/** Sin la hora a la que se leyó. */
const HORAS = new Set(["generadoEn", "generado_en", "leidoEn", "version", "ahora", "instante"]);
function sinHoras(x: unknown): unknown {
  if (x instanceof Map) return sinHoras([...x]);
  if (Array.isArray(x)) return x.map(sinHoras);
  if (!x || typeof x !== "object") return x;
  const pares = Object.entries(x).filter(([k, v]) => !HORAS.has(k) && v !== undefined);
  return Object.fromEntries(pares.map(([k, v]) => [k, sinHoras(v)]));
}
/** Lo que se ve en ella. */
function seVe(nombre: string, { censo, resto, avisos }: Vista, pagina: Vista) {
  if (nombre === "Pendientes")
    return sinHoras([conLoDelCenso(resto as never, loDelCenso(censo.pacientes)), censo, avisos]);
  if (nombre !== "Pase") return sinHoras([censo, resto, avisos]);
  const { novedades } = pagina.resto as LoDelPase;
  const pacientes = censo.pacientes.map((p) => ({
    ...p,
    novedades: p.novedades ?? novedades?.[p.estancia_id] ?? 0,
  }));
  return sinHoras([{ ...censo, pacientes }, (resto as LoDelPase).lectura, avisos]);
}

test("lo juntado por paciente es la lectura completa, en dos hospitales, y nadie relee la página", async () => {
  const [a, b] = [await hospital(), await hospital()];
  const quedan = [await a.ingresar("301"), await a.ingresar("302"), await a.ingresar("303")];
  const vecina = await b.ingresar("301");
  const pendiente = psql(
    `select id from public.pendientes where estancia_id = '${quedan[0]}' and estado = 'abierto' limit 1`,
  ).trim();
  const [andrea, medico] = [
    await idDe(a.j.servicioId, a.j.residente),
    await idDe(a.j.servicioId, a.j.medicos[2]),
  ];

  const abiertas: Abierta[] = [];
  const abrir = async (c: Cliente, quien: string, nombre: string) => {
    const app = deLaApp(c);
    const { cursor } = (await leerCambiosAlAbrir(app))!;
    const pagina = await completa(app, nombre);
    abiertas.push({
      quien,
      c: app,
      nombre,
      cursor,
      pagina,
      sueltos: SIN_SUELTOS,
      resto: pagina.resto,
    });
  };
  for (const nombre of Object.keys(PANTALLAS)) {
    await abrir(a.mira, "a", nombre);
    if (nombre !== "Modo pendientes") await abrir(a.jefe, "jefe de a", nombre);
    await abrir(b.mira, "b", nombre);
  }

  const revisar = async (paso: string, leen: "a" | "b", sinRenglon = false) => {
    for (const v of abiertas) {
      const donde = `${paso} · ${v.nombre} (${v.quien})`;
      const d = await leerCambiosDesde(v.c, v.sueltos.ultimo?.cursor ?? v.cursor);
      if (!d.acceso || d.cambios === "todo") throw new Error(`${donde}: no dice qué cambió`);
      const suyos = d.cambios.filter(interesaA(PANTALLAS[v.nombre].clases));
      if ((v.quien === "b") !== (leen === "b")) {
        expect(d.cambios, `${donde}: del otro hospital no se entera`).toEqual([]);
        continue;
      }
      if (suyos.length) {
        const quienes = soloDePacientes(suyos);
        expect(quienes, `${donde}: releería la página por ${JSON.stringify(suyos)}`).not.toBeNull();
        expect(bastanRenglones(v.cursor, quienes!, 0), donde).toBe(true);
        if (sinRenglon) expect([...quienes!], donde).toEqual([]);
        const hasta = { tx: [], cursor: d.cursor };
        expect(yaLeidos(v.sueltos, quienes!, hasta), `${donde}: aún no lo tiene`).toBe(false);
        const { cursor } = (await leerCambiosAlAbrir(v.c))!;
        const r = (await PANTALLAS[v.nombre].suelta(v.c, [...quienes!]))!;
        if (sinRenglon) expect(r.renglones.pacientes, donde).toEqual([]);
        v.sueltos = conRenglones(v.sueltos, r.renglones, cursor, quienes!);
        v.resto = r.resto;
        expect(yaLeidos(v.sueltos, quienes!, hasta), donde).toBe(true);
      }
      const censo = juntarCenso(v.pagina.censo, v.cursor, v.sueltos);
      expect(censo, `${donde}: no cuadra y releería la página`).not.toBeNull();
      const avisos = prioritariosSueltos(v.cursor, v.sueltos) ?? v.pagina.avisos;
      const entera = await completa(v.c, v.nombre);
      expect(seVe(v.nombre, { censo: censo!, resto: v.resto, avisos }, v.pagina), donde).toEqual(
        seVe(v.nombre, entera, entera),
      );
    }
  };
  await revisar("al abrir", "a");

  const nss = nssFicticio();
  const entro = await a.ingresar("304", nss);
  await revisar("ingreso", "a");
  await a.llamar(a.hace, "fn_cambiar_cama", { p_estancia: entro, p_cama: "300" });
  await revisar("cambio de cama", "a");
  await a.llamar(a.hace, "fn_cambiar_cama", {
    p_estancia: entro,
    p_cama: "302",
    p_intercambiar: true,
  });
  await revisar("intercambio de camas", "a");
  await a.llamar(a.jefe, "fn_reasignar_medico_tratante", { p_estancia: entro, p_medico: medico });
  await revisar("cambio de tratante", "a");
  await a.egresar(entro);
  await revisar("egreso", "a");
  await a.llamar(a.hace, "fn_deshacer_egreso", { p_estancia: entro, p_motivo: "Prueba" });
  await revisar("deshacer el egreso", "a");
  await a.egresar(entro);
  await revisar("egreso otra vez", "a");
  const regreso = await a.ingresar("302", nss);
  expect(regreso).not.toBe(entro);
  await revisar("reingreso", "a");
  await a.llamar(a.hace, "fn_anular_ingreso", { p_estancia: regreso, p_motivo: "Prueba" });
  await revisar("ingreso anulado", "a");
  await a.ingresar(null);
  await revisar("ingreso sin cama", "a");
  const [, entraron] = [await a.egresar(quedan[2]), await a.ingresar("303")];
  await revisar("uno sale y otro entra en su cama", "a");
  await a.llamar(a.hace, "fn_egresar_cambio_servicio", {
    p_estancia: entraron,
    p_servicio: "Medicina interna",
    p_pendientes: "no_aplican",
  });
  await revisar("pasa a otro servicio", "a");

  await a.llamar(a.jefe, "fn_prioridad_marcar", { p_pendiente: pendiente, p_nota: "Hoy" });
  await revisar("el jefe lo hace prioritario", "a");
  const aviso = (await leerPrioritarios(deLaApp(a.mira))).avisos;
  expect(aviso.length, "le avisa").toBeGreaterThan(0);

  // La guardia no es de ningún paciente: se lee sin renglones, y lo que mueve de los prioritarios llega a todos.
  const guardia = psql(
    `select id from public.guardias where servicio_id = '${a.j.servicioId}' and nombre = 'B'`,
  ).trim();
  await a.llamar(a.jefe, "fn_cambiar_guardia", { p_residente: andrea, p_guardia: guardia });
  await revisar("cambio de guardia", "a", true);
  // Nombrarlo desde la app pide que alguien falte, y eso es de la persona (releería Hoy y el Censo).
  psql(`insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id)
        select p.unidad_id, p.servicio_id, app.fecha_bitacora(now()), p.id from public.personal p where p.id = '${andrea}'`);
  await revisar("suplencia de guardia", "a", true);

  // Del otro hospital: aquí nadie se entera, y aunque pregunten por ellos no viene nada.
  await b.egresar(vecina);
  await b.ingresar("305");
  await revisar("el otro hospital", "b");
  for (const { suelta } of Object.values(PANTALLAS)) {
    const ajena = await suelta(deLaApp(b.mira), [quedan[0], quedan[1]]);
    expect(ajena!.renglones.pacientes).toEqual([]);
    expect(JSON.stringify(ajena)).not.toMatch(new RegExp(quedan.join("|")));
  }
});
