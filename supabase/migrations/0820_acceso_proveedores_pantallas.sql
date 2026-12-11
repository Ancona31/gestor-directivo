-- 0820 · Acceso, pantallas de Proveedores en Jefatura (tanda `acceso-proveedores-pantallas`).
-- Origen: docs/especificacion/origen/acceso.md «Grupo «Proveedores»» y «PIN de 6 definitivo y acceso
-- estandarizado»; maqueta docs/especificacion/origen/maquetas/acceso-telegram.html, sección 9;
-- plan técnico docs/propuestas/acceso-plan-tecnico.md §9.5.
--
-- 1. app.nombres_de_proveedores_con_equipo() → table (personal_id uuid, nombre text,
--      empresa_nombre text)                                                    [authenticated]
--    Jefatura › Dispositivos: las sesiones de un proveedor se ven (política sesiones_leer_jefe), pero
--    su nombre no, porque la RLS de public.personal solo deja leer jefe, médicos de base y residentes.
--    Esta lectura da el nombre y la empresa de los proveedores DEL SERVICIO DE LA SESIÓN que tienen
--    al menos una sesión abierta (no revocada) en ese servicio. Solo el jefe titular o el suplente
--    (app.exigir_jefatura_de_proveedores: 42501 a cualquier otro). Ni ids del cliente ni servicio
--    del cliente: todo sale de la sesión.
--
-- 2. app.proveedores_del_servicio() (misma firma que 0819): agrega el estado 'codigo_anulado'
--    («Código anulado: mándale otro»), igual que app.accesos_del_servicio() desde 0817. Regla del
--    jefe (10 dic): todos los usuarios entran igual; el proveedor tiene los mismos estados que el
--    personal (salvo «termina rotación» y la foto, que no le tocan).

-- ── 1. Nombres de los proveedores con equipo abierto ───────────────────────────
create or replace function app.nombres_de_proveedores_con_equipo()
returns table (personal_id uuid, nombre text, empresa_nombre text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- Primero la sesión: jefe titular o suplente del servicio de la sesión (o 42501).
  j public.personal := app.exigir_jefatura_de_proveedores();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
begin
  return query
    select p.id, p.nombre_completo, pm.empresa_nombre
      from public.proveedores_miembros pm
      join public.personal p on p.id = pm.personal_id and p.servicio_id = pm.servicio_id
                             and p.unidad_id = pm.unidad_id and p.tipo = 'proveedor'
     where pm.servicio_id = v_servicio and pm.unidad_id = v_unidad
       and exists (select from public.sesiones_dispositivo s
                    where s.personal_declarado_id = p.id and s.servicio_id = v_servicio
                      and s.unidad_id = v_unidad and s.revocada_en is null)
     order by p.nombre_completo, p.id;
end $$;

-- ── 2. Lista de proveedores con «Código anulado» (parte de 0819, misma firma) ──
create or replace function app.proveedores_del_servicio()
returns table (personal_id uuid, nombre text, empresa_nombre text, referencia uuid, activo boolean,
               estado text, tiene_pin boolean, codigo_tipo text, codigo_vence_en timestamptz,
               ultimo_ingreso timestamptz, equipos integer, codigo_vencio_en timestamptz,
               tiene_telefono boolean, telefono_tapado text, envio_canal text, envio_estado text,
               envio_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
begin
  return query
    with datos as (
      select p.id, p.nombre_completo, pm.empresa_nombre as empresa, pm.referencia_externa as ref,
             p.activo as act,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.id as c_id, cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select a.anulado_motivo = 'fallos' from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_servicio and a.unidad_id = v_unidad
               order by a.creado_en desc limit 1) as anulado_fallos,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = p.id and s.servicio_id = v_servicio and s.nombre_fijo) as uso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = p.id and s.servicio_id = v_servicio and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos,
             (select t.telefono from privado.telefonos_personal t
               where t.personal_id = p.id and t.servicio_id = v_servicio and t.unidad_id = v_unidad) as tel
        from public.proveedores_miembros pm
        join public.personal p on p.id = pm.personal_id and p.servicio_id = pm.servicio_id
                               and p.unidad_id = pm.unidad_id and p.tipo = 'proveedor'
        left join privado.pines k on k.personal_id = p.id
        left join lateral (
          select a.id, a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = p.id and a.servicio_id = v_servicio
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
       where pm.servicio_id = v_servicio and pm.unidad_id = v_unidad
    )
    select d.id, d.nombre_completo, d.empresa, d.ref, d.act,
           case when not d.act then 'baja'
                when d.c_id is null and coalesce(d.anulado_fallos, false)
                     and not (coalesce(d.con_v2, false) and not d.apagado) then 'codigo_anulado'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.uso, d.n_equipos,
           case when d.act and not coalesce(d.con_v2, false) then d.alta_vencio end,
           d.tel is not null, app.telefono_tapado(d.tel),
           ev.canal, ev.estado, ev.creado_en
      from datos d
      left join lateral (
        select e.canal, e.estado, e.creado_en from public.envios_codigo e
         where e.codigo_id = d.c_id and e.servicio_id = v_servicio
         order by e.creado_en desc limit 1) ev on true
     order by d.act desc, d.empresa, d.nombre_completo, d.id;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.nombres_de_proveedores_con_equipo() from public, anon, authenticated, service_role;
revoke all on function app.proveedores_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.nombres_de_proveedores_con_equipo() to authenticated;
grant execute on function app.proveedores_del_servicio() to authenticated;
