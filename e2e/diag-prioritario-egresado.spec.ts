import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { nssFicticio } from "./apoyo/censo";
import {
  dispositivoDe,
  haySupabase,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Diagnóstico (5 dic, staging): un prioritario del jefe de un paciente ya egresado sigue en la
 * banda «Prioritarios del jefe» para siempre; «No se pudo» responde «El paciente ya egresó del
 * censo». Solo base (RPC como el residente). Documenta el comportamiento ACTUAL. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

test("DEFECTO: egresar sin cerrar pendientes deja el prioritario vivo e intocable", async () => {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const ing = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Paciente Prueba Egresado ${randomUUID().slice(0, 4)}`,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Trauma de prueba",
    p_lado: "izquierdo",
    p_cama: "306",
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (ing.error) throw new Error(ing.error.message);
  const e = uuid((ing.data as { estancia_id: string }).estancia_id);
  const p = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: e,
    p_tipo: "solicitar_ambulancia",
  } as never);
  if (p.error) throw new Error(p.error.message);
  const pid = uuid((p.data as { id: string }).id);
  // El jefe lo marca prioritario (lo que hace app.prioridad_marcar, sin la sesión del jefe).
  const prio =
    psql(`insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por)
     select e.unidad_id, e.servicio_id, '${pid}', e.id,
            (select id from public.personal where servicio_id = e.servicio_id and nombre_completo = '${j.jefe}')
       from public.estancias e where e.id = '${e}' returning id`);
  const tomar = await d.schema("app").rpc("fn_prioridad_tomar", { p_prioridad: prio } as never);
  expect(tomar.error).toBeNull();

  const abiertosAntes = Number(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${e}' and estado = 'abierto'`,
    ),
  );
  // Egreso sin decir qué pasa con los pendientes (p_pendientes omitido): la base lo acepta.
  const eg = await d.schema("app").rpc("fn_egresar_censo", {
    p_estancia: e,
    p_tipo: "alta",
    p_medio: "propios_medios",
  } as never);
  expect(eg.error).toBeNull();
  expect((eg.data as { pendientes_cerrados: number }).pendientes_cerrados).toBe(0);
  expect(
    Number(
      psql(
        `select count(*) from public.pendientes where estancia_id = '${e}' and estado = 'abierto'`,
      ),
    ),
  ).toBe(abiertosAntes);

  // La banda lo sigue mostrando.
  const lect = await d.schema("app").rpc("prioritarios");
  expect(lect.error).toBeNull();
  const activos = (lect.data as { activos: { id: string }[] }).activos;
  expect(activos.map((a) => a.id)).toContain(prio);

  // «No se pudo» y «Voy yo» fallan con «El paciente ya egresó del censo».
  const nsp = await d.schema("app").rpc("fn_prioridad_no_se_pudo", {
    p_prioridad: prio,
    p_motivo: "paciente_no_disponible",
  } as never);
  expect(nsp.error?.message).toBe("El paciente ya egresó del censo");

  // ¿Y el modo pendientes? Sus tareas salen del censo (estancias activas): no aparece ahí.
  const modo = await d.schema("app").rpc("modo_estado", {} as never);
  expect(JSON.stringify(modo.data ?? {})).not.toContain(pid);
});
