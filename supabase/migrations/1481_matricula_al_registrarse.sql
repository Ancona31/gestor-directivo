-- 1481 · Acceso: la matrícula del médico de base es obligatoria al registrarse (pedido 2026-12-30-133).
-- El alta de la jefatura (0171) y la del suplente de fuera ya la pedían; faltaba el registro con enlace.
-- A quien se registra no se le dice si esa matrícula ya es de alguien; lo ve la jefatura en su bandeja.
-- Los médicos que ya existen sin matrícula se quedan como están.

alter table privado.solicitudes_acceso
  add column matricula text,
  add constraint solicitudes_acceso_matricula check (matricula is null or (categoria = 'medico_base' and matricula ~ '^[0-9]{5,12}$'));
comment on column privado.solicitudes_acceso.matricula is 'Solo el médico de base. Se borra con su nombre.';

-- Ningún médico de base nuevo sin matrícula, entre por donde entre.
create function app.exigir_matricula_al_alta() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.matricula is null then
    raise exception 'El médico de base lleva matrícula' using errcode = '23502', hint = 'falta_matricula';
  end if;
  return new;
end $$;
create trigger con_matricula before insert on public.medicos_base
  for each row execute function app.exigir_matricula_al_alta();

-- Lo que manda quien se registra: igual que en la 1422, más su matrícula.
do $$
declare
  c record;
  f regprocedure := 'app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid)';
  v text := pg_get_functiondef(f);
begin
  for c in select * from (values
    ('p_servicio_hospital uuid DEFAULT NULL::uuid)', 'p_servicio_hospital uuid DEFAULT NULL::uuid, p_matricula text DEFAULT NULL::text)'),
    ('  v_rotante boolean := coalesce(p_rotante, false);
', '  v_rotante boolean := coalesce(p_rotante, false);
  v_matricula text := nullif(regexp_replace(coalesce(p_matricula, ''''), ''[\s.-]'', '''', ''g''), '''');
'),
    ('  if v_colegiada then
', '  if (p_categoria = ''medico_base'') is distinct from (v_matricula is not null) or v_matricula !~ ''^[0-9]{5,12}$'' then
    raise exception ''Matrícula inválida'' using errcode = ''22023'', hint = ''matricula'';
  end if;
  if v_colegiada then
'),
    ('pin_hash, pimienta_version, equipo)
', 'pin_hash, pimienta_version, equipo, matricula)
'),
    ('          p_equipo);
', '          p_equipo, v_matricula);
')) z (antes, despues)
  loop
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception 'app.fn_registrar_solicitud ya no es la que se esperaba: %', c.antes;
    end if;
    v := replace(v, c.antes, c.despues);
  end loop;
  execute 'drop function ' || f;
  execute v;
end $$;
revoke all on function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid, text) to service_role;

-- Al autorizar, su matrícula entra con la persona; a los 30 días de resuelta se borra con lo demás.
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.dar_alta_solicitud(privado.solicitudes_acceso, uuid)',
     '      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
      values (s.id, s.unidad_id, s.servicio_id, null);
',
     '      perform app.exigir_matricula_sin_suplente(s.servicio_id, null, s.matricula);
      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
      values (s.id, s.unidad_id, s.servicio_id, s.matricula);
'),
    ('app.mantener_registro_servicio(uuid)',
     'set nombre = null, nombre_buscable = null, equipo = null,',
     'set nombre = null, nombre_buscable = null, matricula = null, equipo = null,')) z (f, antes, despues)
  loop
    v := pg_get_functiondef(c.f::regprocedure);
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '% ya no es la que se esperaba', c.f;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;

-- La bandeja de la jefatura, con la matrícula y de quién es si ya la tiene alguien.
-- matricula_de: 'persona' o 'baja' (de este servicio), 'solicitud' (otra que espera) u 'otro_servicio' (sin decir quién).
-- En las tres primeras, «se parece a» es esa persona: pesa más que un nombre parecido.
drop function app.solicitudes_de_mi_servicio();
create function app.solicitudes_de_mi_servicio()
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean, servicio_hospital text, matricula text, matricula_de text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
begin
  return query
  select r.id, r.nombre, r.categoria, r.grado, r.rotante, r.estado, r.creada_en, r.resuelta_en,
         case when x.de in ('persona', 'baja', 'solicitud') then x.nombre else r.parecido_nombre end,
         case when x.de in ('persona', 'baja', 'solicitud') then x.tipo else r.parecido_tipo end,
         case when x.de in ('persona', 'baja', 'solicitud') then x.desde else r.parecido_desde end,
         case when x.de in ('persona', 'baja', 'solicitud') then x.de = 'solicitud' else r.parecido_es_solicitud end,
         r.servicio_hospital, s.matricula, x.de
    from app.renglones_de_solicitudes(j.unidad_id, v_servicio, false) r
    join privado.solicitudes_acceso s on s.id = r.id and s.servicio_id = v_servicio and s.unidad_id = j.unidad_id
    left join lateral (
      select q.de, q.nombre, q.tipo, q.desde from (
        select case when p.servicio_id <> v_servicio then 'otro_servicio' when p.activo then 'persona' else 'baja' end as de,
               case when p.servicio_id = v_servicio then p.nombre_completo end as nombre,
               p.tipo::text as tipo, p.creado_en as desde, 1 as orden, p.creado_en as cuando
          from public.personal p
         where p.unidad_id = j.unidad_id and p.tipo in ('jefe', 'medico_base', 'residente')
           and p.id in (select m.personal_id from public.medicos_base m where m.unidad_id = j.unidad_id and m.matricula = s.matricula
                        union all
                        select y.personal_id from public.residentes y where y.unidad_id = j.unidad_id and y.matricula = s.matricula
                        union all
                        select z.personal_id from public.jefes z where z.unidad_id = j.unidad_id and z.matricula = s.matricula)
        union all
        select 'solicitud', o.nombre, null, null, 2, o.creada_en
          from privado.solicitudes_acceso o
         where s.estado = 'pendiente' and o.servicio_id = v_servicio and o.estado = 'pendiente'
           and o.id <> s.id and o.matricula = s.matricula) q
       order by q.orden, q.cuando
       limit 1) x on s.matricula is not null
   order by r.estado, r.creada_en desc, r.id;
end $$;
revoke all on function app.solicitudes_de_mi_servicio() from public, anon, authenticated, service_role;
grant execute on function app.solicitudes_de_mi_servicio() to authenticated;
