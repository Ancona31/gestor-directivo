-- 1247 · Programación oficial (3 de 3): el aviso de las 14:00 y el fin de «Publicar día».
--
-- 1. El aviso sale con los de la mesa (app.mesa_avisos, 1175), dentro de la app: a cada moderador,
--    desde las 14:00 de la unidad, mientras quede algo por liberar con cirugías. No necesita tarea
--    programada ni se queda viejo: se calcula al leerlo y desaparece solo al liberar. «Listo» lo
--    guarda leído (una fila de notificaciones por persona y día, el mecanismo de siempre).
-- 2. Nadie publica a mano: app.fn_publicar_dia (0931) queda sin permiso; liberar publica el día de
--    todos los servicios (app.oficial_publicar_servicios, 1246). Lo demás que lee la publicación
--    sigue igual; las hojas quirúrgicas y la del día se imprimen cuando se quiera.

revoke all on function app.fn_publicar_dia(date) from public, anon, authenticated, service_role;
comment on function app.fn_publicar_dia(date) is
  'Sin permiso desde 1247: el día se publica al liberar la programación oficial (app.fn_mesa_liberar_oficial).';

-- El aviso de hoy para esta sesión, o nulo. Interna.
create or replace function app.oficial_aviso(s jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  t record;
  v_dias date[];
  v_filas jsonb;
  v_faltan text;
begin
  if not coalesce((s ->> 'moderador')::boolean, false) then
    return null;
  end if;
  select * into t from app.oficial_momento(v_unidad);
  if exists (select from public.notificaciones n
              where n.unidad_id = v_unidad and n.destinatario_id = (s ->> 'personal_id')::uuid
                and n.tipo = 'mesa_oficial' and n.leida_en is not null
                and n.clave_dedupe = 'mesa_oficial:' || t.corte || ':' || (s ->> 'personal_id')) then
    return null;
  end if;
  select array_agg(x::date order by x) into v_dias
    -- Después de las 14:00 se pide lo que sigue; antes, lo que ayer (o el viernes) se quedó sin liberar.
    from generate_series(t.hoy + (t.corte = t.hoy)::integer, t.hasta, interval '1 day') x
   where not exists (select from public.mesa_liberaciones y where y.unidad_id = v_unidad and y.fecha = x::date);
  if v_dias is null then
    return null;
  end if;
  select jsonb_agg(f) into v_filas from unnest(v_dias) d cross join lateral jsonb_array_elements(app.oficial_filas(v_unidad, d)) f;
  if v_filas is null then
    return null;
  end if;
  select string_agg(format('%s %s sin %s', z.n, case when z.n = 1 then 'cirugía' else 'cirugías' end, z.que), ', '
                    order by z.n desc, z.que collate "C") into v_faltan
    from (select q as que, count(*) as n from jsonb_array_elements(v_filas) f
            cross join lateral jsonb_array_elements_text(f -> 'faltan') q group by q) z;
  return jsonb_build_object(
    'id', md5('mesa_oficial:' || v_unidad || ':' || t.corte)::uuid, 'tipo', 'mesa_oficial',
    'titulo', case when cardinality(v_dias) > 1 then 'Libera la jornada acumulada'
                   when v_dias[1] = t.hoy then 'Falta liberar la programación de hoy'
                   when v_dias[1] = t.hoy + 1 then 'Libera la programación de mañana'
                   else 'Libera la programación' end,
    'cuerpo', coalesce(v_faltan, 'No falta nada'), 'dia', v_dias[1],
    'creadoEn', app.instante_en_unidad(v_unidad, t.corte, app.oficial_minuto()), 'solicitudId', null, 'porAutorizar', false);
end $$;
revoke all on function app.oficial_aviso(jsonb) from public, anon, authenticated, service_role;

-- Los de siempre (cuerpo de 1175, con otro nombre) y, primero, el de la programación oficial.
alter function app.mesa_avisos() rename to mesa_avisos_1175;
revoke all on function app.mesa_avisos_1175() from public, anon, authenticated, service_role;
create or replace function app.mesa_avisos() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v jsonb := app.oficial_aviso(s);
begin
  return case when v is null then '[]'::jsonb else jsonb_build_array(v) end || app.mesa_avisos_1175();
end $$;
revoke all on function app.mesa_avisos() from public, anon, authenticated, service_role;
grant execute on function app.mesa_avisos() to authenticated;

alter function app.fn_mesa_avisos_vistos(uuid[]) rename to fn_mesa_avisos_vistos_1175;
revoke all on function app.fn_mesa_avisos_vistos_1175(uuid[]) from public, anon, authenticated, service_role;
create or replace function app.fn_mesa_avisos_vistos(p_avisos uuid[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  n integer := app.fn_mesa_avisos_vistos_1175(p_avisos);
  v jsonb := app.oficial_aviso(s);
begin
  if v is not null and (v ->> 'id')::uuid = any (p_avisos) then
    insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                       clave_dedupe, leida_en)
    select x.unidad_id, x.servicio_id, x.id, 'mesa_oficial', 'atencion', v ->> 'titulo', left(v ->> 'cuerpo', 2000),
           'mesa_oficial:' || (select t.corte from app.oficial_momento(x.unidad_id) t) || ':' || x.id, now()
      from public.personal x
     where x.id = (s ->> 'personal_id')::uuid and x.unidad_id = (s ->> 'unidad')::uuid
    on conflict (servicio_id, clave_dedupe) do update set leida_en = now();
    n := n + 1;
  end if;
  return n;
end $$;
revoke all on function app.fn_mesa_avisos_vistos(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_mesa_avisos_vistos(uuid[]) to authenticated;
