-- 0814 · Acceso, cierre: dos lecturas al día con la maqueta. Solo lecturas; nada nuevo que escribir.
--
-- 1. «Venció el 5 dic» en Jefatura › Accesos y en la lista del moderador (maqueta J;
-- especificación docs/especificacion/acceso.md §7). app.accesos_del_servicio() (última definición:
-- 0809) y app.personas_de_la_colegiada() (0810) agregan al final la columna
-- `codigo_vencio_en timestamptz`: cuándo venció el código de alta más reciente de quien aún no crea
-- su PIN (estado 'codigo_vencido'); nulo en cualquier otro caso. El resto del cuerpo es el de su
-- última definición (servicio y unidad de la sesión; el anfitrión, del moderador). Cambia el tipo
-- de retorno: se borran y se vuelven a crear con los mismos permisos (solo authenticated).
--
-- 2. «Mis equipos · N de M» (maqueta H1 y A1): app.mis_equipos() (0806) agrega al final la columna
-- `maximo integer`, el parámetro `dispositivos_por_persona` del servicio de la sesión (el mismo que
-- aplican app.canjear_boleto y app.fn_recordar_este_equipo; 2 de fábrica). Así la app no fija el 2.
-- Mismo cuerpo, mismo filtro por la sesión; mismos permisos (solo authenticated).

-- ── 1. Código vencido con su fecha ─────────────────────────────────────────────
drop function app.accesos_del_servicio();
create function app.accesos_del_servicio()
returns table (personal_id uuid, nombre text, grupo text, estado text, tiene_pin boolean,
               codigo_tipo text, codigo_vence_en timestamptz, fin_acceso date,
               ultimo_ingreso timestamptz, equipos integer, falta_foto boolean,
               codigo_vencio_en timestamptz)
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
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo) as uso_equipos,
             (select max(e.ocurrido_en) from public.eventos_acceso e
               where e.personal_id = x.id and e.servicio_id = v_servicio and e.tipo = 'desbloqueo_piso') as uso_piso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos,
             exists (select from public.fotos_perfil f
                      where f.servicio_id = v_servicio and f.unidad_id = v_unidad and f.personal_id = x.id
                        and f.confirmada_en is not null and f.retirada_en is null) as con_foto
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
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                when d.fin is not null then 'termina_rotacion'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.fin,
           nullif(greatest(coalesce(d.uso_equipos, '-infinity'), coalesce(d.uso_piso, '-infinity')), '-infinity'),
           d.n_equipos, d.tipo = 'residente' and not d.con_foto,
           case when not coalesce(d.con_v2, false) then d.alta_vencio end
      from datos d
     order by d.nombre_completo, d.id;
end $$;

drop function app.personas_de_la_colegiada();
create function app.personas_de_la_colegiada()
returns table (personal_id uuid, nombre text, grupo text, servicio_origen_nombre text, referencia uuid,
               activo boolean, estado text, tiene_pin boolean, codigo_tipo text,
               codigo_vence_en timestamptz, ultimo_ingreso timestamptz, equipos integer,
               codigo_vencio_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
begin
  return query
    with datos as (
      select p.id, p.nombre_completo, p.tipo::text as tipo, c.servicio_origen_nombre as origen,
             c.referencia_externa as ref, p.activo as act,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_anfitrion and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = p.id and s.servicio_id = v_anfitrion and s.nombre_fijo) as uso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = p.id and s.servicio_id = v_anfitrion and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos
        from public.colegiada_miembros c
        join public.personal p on p.id = c.personal_id and p.servicio_id = c.servicio_id
                               and p.unidad_id = c.unidad_id
        left join privado.pines k on k.personal_id = p.id
        left join lateral (
          select a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = p.id and a.servicio_id = v_anfitrion
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
       where c.servicio_id = v_anfitrion and c.unidad_id = m.unidad_id
    )
    select d.id, d.nombre_completo, d.tipo, d.origen,
           case when d.ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then d.ref::uuid end,
           d.act,
           case when not d.act then 'baja'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.uso, d.n_equipos,
           case when d.act and not coalesce(d.con_v2, false) then d.alta_vencio end
      from datos d
     order by d.act desc, d.nombre_completo, d.id;
end $$;

-- ── 2. Mis equipos con su tope ─────────────────────────────────────────────────
drop function app.mis_equipos();
create function app.mis_equipos()
returns table (sesion_id uuid, navegador text, creado_en timestamptz, ultimo_uso timestamptz,
               es_este boolean, recordado boolean, huella boolean, creado_dia date, uso_dia date,
               hoy date, maximo integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  v_zona text;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    return;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(yo.servicio_id), 'UTC');
  return query
    with equipos as (
      select s.id, s.navegador, s.creado_en,
             greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en) as uso,
             s.id = yo.id as este,
             -- Un teléfono de enlace sin migrar no es «solo esta vez»: se comporta como recordado.
             s.recordado or not (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null) as rec,
             exists (select from privado.credenciales_webauthn c
                      where c.sesion_id = s.id and c.personal_id = yo.personal_declarado_id
                        and c.auth_user_id is null and c.revocada_en is null) as con_huella
        from public.sesiones_dispositivo s
        left join privado.actividad_sesiones a on a.sesion_id = s.id
       where s.personal_declarado_id = yo.personal_declarado_id
         and s.servicio_id = yo.servicio_id and s.unidad_id = yo.unidad_id
         and s.nombre_fijo and not s.compartida and s.revocada_en is null
         and app.estado_de_sesion(s) <> 'cerrada'
    )
    select e.id, e.navegador, e.creado_en, e.uso, e.este, e.rec, e.con_huella,
           (e.creado_en at time zone v_zona)::date, (e.uso at time zone v_zona)::date,
           app.hoy_del_servicio(yo.servicio_id),
           app.parametro_acceso(yo.servicio_id, 'dispositivos_por_persona', 2)
      from equipos e
     order by e.este desc, e.rec desc, e.creado_en, e.id;
end $$;

revoke all on function app.mis_equipos() from public, anon, authenticated, service_role;
revoke all on function app.accesos_del_servicio() from public, anon, authenticated, service_role;
revoke all on function app.personas_de_la_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.mis_equipos() to authenticated;
grant execute on function app.accesos_del_servicio() to authenticated;
grant execute on function app.personas_de_la_colegiada() to authenticated;
