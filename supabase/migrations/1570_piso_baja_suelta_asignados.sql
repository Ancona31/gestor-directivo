-- Al dar de baja a alguien, lo suyo que sigue abierto queda sin asignar y le aparece a la guardia, con su prioridad.
-- Aprobado por Ángel (2-ene-2027).
--
--  · La asignación se retira a nombre de quien da la baja y su «Voy yo» se suelta; las filas se quedan, para el historial.
--  · Lo que ya estaba cerrado no cambia. Si después se reabre, queda para la guardia.
--  · Si lo reactivan, nada regresa solo: ni lo que otra persona ya tomó ni lo que nadie tomó. Puede volver a recibir.
--  · Vale para cualquier camino de baja, porque va en la persona. Revocar un acceso no es una baja.

-- ¿Sigue activo, sin una baja de por medio desde entonces?
create function app.sigue_desde(p_persona uuid, p_servicio uuid, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.personal x where x.id = p_persona and x.servicio_id = p_servicio and x.activo)
     and not exists (select from auditoria.cambios b
                      where p_desde < now() and b.tabla = 'public.personal' and b.registro_id = p_persona and b.servicio_id = p_servicio and b.operacion = 'U'
                        and b.campos && '{activo}' and b.despues ->> 'activo' = 'false' and b.ocurrido_en > p_desde)
$$;

create function app.baja_suelta_pendientes() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_por uuid := (select x.id from public.personal x where x.id = app.personal_actual() and x.servicio_id = new.servicio_id);
begin
  -- Espera a quien le esté asignando algo; desde aquí, nadie más le asigna (app.lo_suyo_si_sigue).
  perform pg_advisory_xact_lock(hashtextextended('baja:' || new.id, 0));
  -- Mismo orden de candados que al completar: la estancia y luego sus filas hijas.
  perform from public.estancias e
   where e.servicio_id = new.servicio_id and e.id in (
     select a.estancia_id from public.pendiente_asignaciones a join public.pendientes p on p.id = a.pendiente_id and p.servicio_id = a.servicio_id
      where a.servicio_id = new.servicio_id and a.asignada_a = new.id and a.retirada_en is null and p.estado = 'abierto'
     union all
     select t.estancia_id from public.pendiente_tomas t join public.pendientes p on p.id = t.pendiente_id and p.servicio_id = t.servicio_id
      where t.servicio_id = new.servicio_id and t.persona_id = new.id and t.soltada_en is null and p.estado = 'abierto')
   order by e.id for no key update;
  perform from public.pendiente_asignaciones a
   where a.servicio_id = new.servicio_id and a.asignada_a = new.id and a.retirada_en is null order by a.id for update;
  update public.pendiente_asignaciones a set retirada_en = now(), retirada_por = coalesce(v_por, a.asignada_por)
    from public.pendientes p
   where p.id = a.pendiente_id and p.servicio_id = new.servicio_id and p.estado = 'abierto'
     and a.servicio_id = new.servicio_id and a.asignada_a = new.id and a.retirada_en is null;
  update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'retirada'
   where t.servicio_id = new.servicio_id and t.id in (select x.id from public.pendiente_tomas x
                    join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.estado = 'abierto'
                   where x.servicio_id = new.servicio_id and x.persona_id = new.id and x.soltada_en is null and x.origen = 'prioritario'
                   order by x.id for update of x);
  -- Las del modo no se esperan: su tanda se mueve sin la estancia, y la que se esté moviendo caduca sola (app.modo_toma_caduca).
  update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'retirada'
   where t.servicio_id = new.servicio_id and t.id in (select x.id from public.pendiente_tomas x
                    join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.estado = 'abierto'
                   where x.servicio_id = new.servicio_id and x.persona_id = new.id and x.soltada_en is null and x.origen = 'modo'
                   order by x.id for update of x skip locked);
  return null;
end $$;

create trigger baja_suelta_pendientes after update of activo on public.personal for each row
  when (old.activo and not new.activo) execute function app.baja_suelta_pendientes();

-- Lo que nace o se reabre a nombre de alguien solo queda a su nombre si sigue; si no, es de la guardia. Nunca espera a la baja.
create function app.lo_suyo_si_sigue() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  f jsonb := to_jsonb(new);
  v_persona uuid := coalesce(f ->> 'asignada_a', f ->> 'persona_id')::uuid;
  v_desde timestamptz := coalesce(f ->> 'asignada_en', f ->> 'tomada_en')::timestamptz;
begin
  if coalesce(f ->> 'retirada_en', f ->> 'soltada_en') is not null
     or pg_try_advisory_xact_lock_shared(hashtextextended('baja:' || v_persona, 0))
        and app.sigue_desde(v_persona, new.servicio_id, v_desde) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    return null;
  elsif tg_table_name = 'pendiente_asignaciones' then
    new.retirada_en := now();
    new.retirada_por := new.asignada_por;
  else
    new.soltada_en := now();
    new.soltada_motivo := 'retirada';
  end if;
  return new;
end $$;

-- Por su nombre, corre después de «coherente» y de «fija».
create trigger suyo_si_sigue before insert or update of pendiente_id on public.pendiente_asignaciones
  for each row execute function app.lo_suyo_si_sigue();
create trigger suyo_si_sigue before insert or update of pendiente_id on public.pendiente_tomas
  for each row execute function app.lo_suyo_si_sigue();

revoke all on function app.sigue_desde(uuid, uuid, timestamptz), app.baja_suelta_pendientes(), app.lo_suyo_si_sigue()
  from public, anon, authenticated, service_role;

-- Una serie que se le había asignado antes de su baja sigue, y sus vueltas son de la guardia (solo cambia «sigue_desde»).
CREATE OR REPLACE FUNCTION app.serie_nueva_vuelta(s pendiente_series, p_desde timestamp with time zone, p_hasta timestamp with time zone)
 RETURNS pendiente_serie_vueltas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_numero integer := coalesce((select max(x.numero) from public.pendiente_serie_vueltas x
                                 where x.servicio_id = s.servicio_id and x.serie_id = s.id), 0) + 1;
  p public.pendientes;
  v public.pendiente_serie_vueltas;
begin
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos,
                                 creado_por, del_jefe)
  values (s.unidad_id, s.servicio_id, s.estancia_id, s.tipo, s.descripcion, 'manual',
          s.datos || jsonb_build_object('serie', jsonb_build_object(
            'id', s.id, 'frecuencia', s.frecuencia, 'numero', v_numero, 'exige_foto', s.exige_foto,
            'hasta', p_hasta)),
          s.creada_por, s.del_jefe)
  on conflict do nothing
  returning * into p;
  if p.id is null then
    -- Ya había uno igual abierto (alguien lo agregó a mano): ese es la vuelta de este periodo.
    select * into p from public.pendientes x
     where x.estancia_id = s.estancia_id and x.servicio_id = s.servicio_id and x.tipo = s.tipo
       and x.estado = 'abierto' and not (x.datos ? 'escrito')
       and (not (s.tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(s.descripcion)), ''))
       for update;
    if p.id is null or exists (select from public.pendiente_serie_vueltas w
                                where w.servicio_id = s.servicio_id and w.pendiente_id = p.id) then
      raise exception 'Ese pendiente ya está abierto como parte de otra serie' using errcode = '23505';
    end if;
  end if;
  insert into public.pendiente_serie_vueltas
    (unidad_id, servicio_id, estancia_id, serie_id, pendiente_id, numero, periodo_desde, periodo_hasta)
  values (s.unidad_id, s.servicio_id, s.estancia_id, s.id, p.id, v_numero, p_desde, p_hasta)
  returning * into v;
  -- Asignada a un residente (como «Agregar pendiente» del jefe o del médico de base, 0352/0401): cada
  -- vuelta nace asignada, si sigue activo en el servicio y nadie la asignó ya.
  if s.asignada_a is not null and (app.residente_activo(s.servicio_id, s.asignada_a)).id is not null
     and app.sigue_desde(s.asignada_a, s.servicio_id, s.creada_en)
     and not exists (select from public.pendiente_asignaciones a
                      where a.servicio_id = s.servicio_id and a.pendiente_id = p.id and a.retirada_en is null) then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen)
    values (s.unidad_id, s.servicio_id, p.id, s.estancia_id, s.asignada_a, s.creada_por,
            case when s.del_jefe then 'jefe' else 'medico_base' end);
  end if;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION app.serie_resumen(s pendiente_series)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  with v as (
    select x.* from public.pendiente_serie_vueltas x where x.servicio_id = s.servicio_id and x.serie_id = s.id
  ), cerradas as (
    select v.*, row_number() over (order by v.periodo_desde desc) as atras from v where v.resultado is not null
  )
  select jsonb_build_object(
    'id', s.id, 'estancia_id', s.estancia_id, 'tipo', s.tipo, 'descripcion', s.descripcion, 'datos', s.datos,
    'nombre', app.serie_nombre(s.tipo, s.descripcion),
    'frecuencia', s.frecuencia, 'estado', s.estado, 'exige_foto', s.exige_foto,
    'hasta', s.hasta, 'veces', s.veces, 'hasta_fecha', s.hasta_fecha,
    'terminada_en', s.terminada_en, 'terminada_motivo', s.terminada_motivo,
    'asignada_a', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                     from public.personal m where m.id = s.asignada_a and m.servicio_id = s.servicio_id
                      and app.sigue_desde(m.id, m.servicio_id, s.creada_en)),
    'creada_por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'tipo', m.tipo)
                     from public.personal m where m.id = s.creada_por and m.servicio_id = s.servicio_id),
    'creada_en', s.creada_en,
    'vigente', (select jsonb_build_object('pendiente_id', v.pendiente_id, 'numero', v.numero,
                                          'desde', v.periodo_desde, 'hasta', v.periodo_hasta)
                  from v where v.resultado is null),
    'vueltas', (select count(*) from v),
    'hechas', (select count(*) from v where v.resultado = 'hecha'),
    'omisiones', (select count(*) from v where v.resultado = 'no_realizada'),
    -- Seguidas: las no realizadas al final, sin contar la vigente.
    'racha', coalesce((select min(c.atras) - 1 from cerradas c where c.resultado <> 'no_realizada'),
                      (select count(*) from cerradas)),
    'ultima_omision', (select jsonb_build_object('numero', c.numero, 'desde', c.periodo_desde,
                                                 'hasta', c.periodo_hasta, 'motivo', c.motivo)
                         from cerradas c where c.resultado = 'no_realizada' order by c.atras limit 1))
$function$;

-- Solo cambia el orden de sus candados.
CREATE OR REPLACE FUNCTION app.fn_asignados_vistos(p_pendientes uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  n integer;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  if v_yo is null or p_pendientes is null or cardinality(p_pendientes) = 0 then
    return 0;
  end if;
  if cardinality(p_pendientes) > 200 then
    raise exception 'Demasiados pendientes de una vez' using errcode = '22023';
  end if;
  -- En el mismo orden que la baja (app.baja_suelta_pendientes).
  perform from public.pendiente_asignaciones a
   where a.servicio_id = v_servicio and a.asignada_a = v_yo and a.retirada_en is null and a.vista_en is null
     and a.pendiente_id = any (p_pendientes) order by a.id for update;
  update public.pendiente_asignaciones a
     set vista_en = now()
   where a.servicio_id = v_servicio and a.asignada_a = v_yo and a.retirada_en is null and a.vista_en is null
     and a.pendiente_id = any (p_pendientes);
  get diagnostics n = row_count;
  return n;
end $function$;
