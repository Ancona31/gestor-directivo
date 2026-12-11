-- 0807 · Acceso, lecturas de Jefatura › Accesos (plan técnico docs/propuestas/
-- acceso-plan-tecnico.md §2 «Jefatura» y §3.5; especificación docs/especificacion/acceso.md §3.2,
-- §7 y §8). Solo lecturas: las acciones del «⋯» ya existen (0801 cerrar equipos, 0805 códigos;
-- 0809 quitar foto).
--
-- Funciones (firmas para la tanda 2b; todas del jefe o suplente, con el servicio de su sesión):
--
--   app.accesos_del_servicio()
--     → table (personal_id uuid, nombre text, grupo text, estado text, tiene_pin boolean,
--              codigo_tipo text, codigo_vence_en timestamptz, fin_acceso date,
--              ultimo_ingreso timestamptz, equipos integer, falta_foto boolean)  [authenticated]
--     Una fila por médico de base y residente ACTIVO del servicio (el jefe y su suplente no:
--     entran con cuenta), en orden de nombre. grupo ∈ medico_base | residente.
--     estado (uno, en este orden de prioridad):
--       'pin_apagado'       su PIN de 6 se apagó por intentos fallidos.
--       'codigo_vencido'    sin PIN de 6 y su último código de alta venció sin usarse.
--       'falta_pin'         sin PIN de 6 (con o sin código de alta vigente; en la transición,
--                           quien solo tiene el de 4).
--       'termina_rotacion'  con PIN y fecha de fin (rotante): «Termina rotación el fin_acceso».
--       'activo'            con PIN de 6.
--     tiene_pin: PIN de 6 encendido. codigo_tipo y codigo_vence_en: su código vigente sin usar
--     ('alta' o 'pin', el más reciente), o nulos. ultimo_ingreso: lo último que hizo con su acceso
--     (uso de sus equipos o desbloqueo en la computadora del piso). equipos: sus equipos
--     recordados abiertos. falta_foto: nulo hasta 0809 (fotos de perfil).
--     Sin ser jefe o suplente: 42501.
--
--   app.resumen_accesos_del_servicio() → table (total integer, con_pin integer)  [authenticated]
--     El contador de la transición: «con_pin de total ya crearon su PIN» (las mismas personas de
--     accesos_del_servicio). 0808 agrega la fecha en que se apagan los enlaces.
--
--   app.revisar_personas_nuevas(p_nombres text[])
--     → table (orden integer, nombre text, persona uuid)                      [authenticated]
--     Vista previa de «Agregar personas»: por renglón (orden desde 1, nombre ya limpio), la
--     persona ACTIVA del servicio con ese mismo nombre (sin acentos, mayúsculas ni espacios de
--     más) o nulo si es nueva. Los renglones vacíos se omiten (conservan su orden). Hasta 200.
--     Misma regla de coincidencia que app.fn_agregar_personas (0805).

create or replace function app.accesos_del_servicio()
returns table (personal_id uuid, nombre text, grupo text, estado text, tiene_pin boolean,
               codigo_tipo text, codigo_vence_en timestamptz, fin_acceso date,
               ultimo_ingreso timestamptz, equipos integer, falta_foto boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    with personas as (
      select p.id, p.nombre_completo, p.tipo::text as tipo, app.fin_de_acceso(p.id) as fin
        from public.personal p
       where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
         and p.tipo in ('medico_base', 'residente')
    ), datos as (
      select x.*,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select a.vence_en < now() from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencida,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo) as uso_equipos,
             (select max(e.ocurrido_en) from public.eventos_acceso e
               where e.personal_id = x.id and e.servicio_id = v_servicio and e.tipo = 'desbloqueo_piso') as uso_piso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos
        from personas x
        left join privado.pines k on k.personal_id = x.id
        left join lateral (
          select a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = x.id and a.servicio_id = v_servicio
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
    )
    select d.id, d.nombre_completo, d.tipo,
           case when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and coalesce(d.alta_vencida, false) then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                when d.fin is not null then 'termina_rotacion'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.fin,
           nullif(greatest(coalesce(d.uso_equipos, '-infinity'), coalesce(d.uso_piso, '-infinity')), '-infinity'),
           d.n_equipos, null::boolean
      from datos d
     order by d.nombre_completo, d.id;
end $$;

create or replace function app.resumen_accesos_del_servicio()
returns table (total integer, con_pin integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select count(*)::integer,
           count(*) filter (where exists (select from privado.pines k
                                           where k.personal_id = p.id and k.hash is not null
                                             and k.version = 2 and k.apagado_en is null))::integer
      from public.personal p
     where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
       and p.tipo in ('medico_base', 'residente');
end $$;

create or replace function app.revisar_personas_nuevas(p_nombres text[])
returns table (orden integer, nombre text, persona uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_nombres), 0) > 200 then
    raise exception 'Hasta 200 personas' using errcode = '22023';
  end if;
  return query
    select x.i::integer, x.limpio,
           (select p.id from public.personal p
             where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
               and app.nombre_normalizado(p.nombre_completo) = app.nombre_normalizado(x.limpio)
             order by p.creado_en, p.id limit 1)
      from (select btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')) as limpio, n as i
              from unnest(p_nombres) with ordinality as u (t, n)) x
     where x.limpio <> ''
     order by x.i;
end $$;

revoke all on function app.accesos_del_servicio() from public, anon, authenticated, service_role;
revoke all on function app.resumen_accesos_del_servicio() from public, anon, authenticated, service_role;
revoke all on function app.revisar_personas_nuevas(text[]) from public, anon, authenticated, service_role;
grant execute on function app.accesos_del_servicio() to authenticated;
grant execute on function app.resumen_accesos_del_servicio() to authenticated;
grant execute on function app.revisar_personas_nuevas(text[]) to authenticated;
