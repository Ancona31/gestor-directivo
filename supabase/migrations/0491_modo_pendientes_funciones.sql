-- 0491 · Modo pendientes: operaciones y lectura (0490).
--
-- El ORDEN no vive en la base: es lógica pura con sus pruebas (src/lib/dominio/pendientera/). La
-- base guarda lo que pasó (quién tomó qué, quién dijo «No ahora», quién está trabajando y desde qué
-- aparato) y lo entrega en una sola lectura (app.modo_estado) más una versión barata para el sondeo
-- de ~8 s (app.modo_version, devuelta también por el latido). «Hecho» es la operación de siempre
-- (app.fn_resolver_pendiente, la solicitud de 0401 o el embudo del tipo): dos disparadores sellan la
-- toma del modo cuando el pendiente se cierra o pasa a su siguiente tiempo.
--
-- Solo residentes (decisión 4 del 3 dic: el tipo «interno» no existe; el jefe y el médico de base no
-- tienen modo). Toda función security definer toma el servicio de la sesión en su primera línea y
-- filtra por él en cada búsqueda; ningún servicio, unidad ni persona llega del cliente. Sin tareas
-- programadas: la vigencia de una toma (45 min sin avance) se evalúa al leer y quien vuelve a tomar
-- sella la vieja. Sin zonas horarias: todo son restas de instantes, salvo «hechos hoy», que cuenta
-- desde el inicio de la guardia en la zona de la unidad (app.guardia_desde, 0245).

-- ── 1. Ajustes de fábrica (minutos) ────────────────────────────────────────────
-- Los horarios reales del hospital (hasta qué hora recibe laboratorio, ventanilla…) no existen aún:
-- el modo no inventa ninguno. Cuando se dicten, entran a la configuración del servicio y al
-- dominio (`HorariosDelServicio`), no aquí.
create or replace function app.modo_ajustes() returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('liberar_min', 45, 'sigues_min', 35, 'mas_tarde_min', 60,
                            'presencia_min', 3, 'latido_seg', 30, 'atorado_veces', 3, 'tanda_max', 6,
                            'nota_max', 140)
$$;

-- ── 2. Ayudas internas (sin grant) ─────────────────────────────────────────────
-- Quien mira es residente activo del servicio de la sesión; si no, 42501.
create or replace function app.modo_exigir_residente(p_servicio uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_yo uuid := app.personal_actual();
begin
  if p_servicio is null or v_yo is null or (app.residente_activo(p_servicio, v_yo)).id is null then
    raise exception 'El modo pendientes es solo para residentes' using errcode = '42501', hint = 'solo_residentes';
  end if;
  return v_yo;
end $$;

-- Toma que ya no vale: del modo sin avance en 45 min, o de antes de una entrega de guardia cerrada.
create or replace function app.modo_toma_caduca(p_servicio uuid, t public.pendiente_tomas) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (t.origen = 'modo'
          and t.ultimo_avance_en <= now() - make_interval(mins => (app.modo_ajustes() ->> 'liberar_min')::int))
      or exists (select from public.entregas_guardia g
                  where g.servicio_id = p_servicio and g.entregada_en > t.tomada_en)
$$;

-- Sella las tomas caducas de esos pendientes (constancia; la vigencia ya se evalúa al leer).
create or replace function app.modo_sellar_caducas(p_servicio uuid, p_pendientes uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.pendiente_tomas t
     set soltada_en = now(),
         soltada_motivo = case when exists (select from public.entregas_guardia g
                                             where g.servicio_id = p_servicio and g.entregada_en > t.tomada_en)
                               then 'entrega' else 'inactividad' end
   where t.servicio_id = p_servicio and t.pendiente_id = any(p_pendientes) and t.soltada_en is null
     and app.modo_toma_caduca(p_servicio, t);
end $$;

-- Lo que sigue en la tanda de las tomas recién selladas se refresca: avanzar en una avanza a todas.
create or replace function app.modo_avanzar_tandas(p_servicio uuid, p_tandas uuid[]) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update public.pendiente_tomas o set ultimo_avance_en = now()
   where o.servicio_id = p_servicio and o.tanda_clave = any(p_tandas) and o.soltada_en is null
     and o.ultimo_avance_en < now()
$$;

-- ── 3. Disparadores: «Hecho» por el camino de siempre sella la toma ────────────
-- El pendiente se cerró: 'hecho' si lo resolvió quien lo tenía; si no, 'otro_lo_hizo'. No toca la
-- fila del pendiente (AFTER, solo escribe en pendiente_tomas).
create or replace function app.modo_toma_al_cerrar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_tandas uuid[];
begin
  if old.estado <> 'abierto' or new.estado = 'abierto' then
    return null;
  end if;
  with selladas as (
    update public.pendiente_tomas t
       set soltada_en = now(),
           soltada_motivo = case when new.estado = 'resuelto' and t.persona_id = new.cerrado_por
                                 then 'hecho' else 'otro_lo_hizo' end
     where t.servicio_id = new.servicio_id and t.pendiente_id = new.id and t.soltada_en is null
       and t.origen = 'modo'
    returning t.tanda_clave)
  select array_agg(distinct tanda_clave) into v_tandas from selladas;
  if v_tandas is not null then
    perform app.modo_avanzar_tandas(new.servicio_id, v_tandas);
  end if;
  return null;
end $$;
create trigger modo_toma_al_cerrar after update of estado on public.pendientes
  for each row execute function app.modo_toma_al_cerrar();

-- Se imprimió (o se entregó sin imprimir) la solicitud: el pendiente pasa a «recabar». Ese paso ya
-- se hizo; el de recabar se propone después, cuando toque.
create or replace function app.modo_toma_al_pedir() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_tandas uuid[];
begin
  if new.heredada_de is not null then
    return null;
  end if;
  with selladas as (
    update public.pendiente_tomas t
       set soltada_en = now(),
           soltada_motivo = case when t.persona_id = new.registrada_por then 'paso' else 'otro_lo_hizo' end
     where t.servicio_id = new.servicio_id and t.pendiente_id = new.pendiente_id and t.soltada_en is null
       and t.origen = 'modo'
    returning t.tanda_clave)
  select array_agg(distinct tanda_clave) into v_tandas from selladas;
  if v_tandas is not null then
    perform app.modo_avanzar_tandas(new.servicio_id, v_tandas);
  end if;
  return null;
end $$;
create trigger modo_toma_al_pedir after insert on public.pendiente_solicitudes
  for each row execute function app.modo_toma_al_pedir();

revoke all on function app.modo_toma_al_cerrar() from public, anon, authenticated, service_role;
revoke all on function app.modo_toma_al_pedir() from public, anon, authenticated, service_role;
revoke all on function app.modo_exigir_residente(uuid) from public, anon, authenticated, service_role;
revoke all on function app.modo_toma_caduca(uuid, public.pendiente_tomas) from public, anon, authenticated, service_role;
revoke all on function app.modo_sellar_caducas(uuid, uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.modo_avanzar_tandas(uuid, uuid[]) from public, anon, authenticated, service_role;

-- ── 4. Operaciones del residente ───────────────────────────────────────────────
-- «Empezar»: toma la tanda (hasta 12 pendientes). Nunca falla por carrera: el índice único decide y
-- se devuelve lo que ya tenía otra persona, con su nombre. Una tanda en curso a la vez: lo mío de
-- otra tanda se suelta ('otra_tanda'). Repetir la llamada con la misma tanda solo refresca el avance
-- («¿Sigues con esto?» → «Sí»). Los prioritarios del jefe no se toman aquí: tienen su «Voy yo».
create or replace function app.fn_modo_tomar(p_pendientes uuid[], p_tanda uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.modo_exigir_residente(v_servicio);
  v_ids uuid[];
begin
  if p_tanda is null or coalesce(cardinality(p_pendientes), 0) = 0 or cardinality(p_pendientes) > 12 then
    raise exception 'Una tanda lleva de 1 a 12 pendientes' using errcode = '22023';
  end if;
  select coalesce(array_agg(x.id order by x.id), '{}') into v_ids
    from public.pendientes x
   where x.servicio_id = v_servicio and x.id = any(p_pendientes) and x.estado = 'abierto'
     and not exists (select from public.pendiente_prioridades r
                      where r.servicio_id = v_servicio and r.pendiente_id = x.id and r.retirada_en is null);
  perform app.modo_sellar_caducas(v_servicio, v_ids);
  update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'otra_tanda'
   where t.servicio_id = v_servicio and t.persona_id = v_yo and t.origen = 'modo' and t.soltada_en is null
     and t.tanda_clave is distinct from p_tanda;
  update public.pendiente_tomas t set ultimo_avance_en = now()
   where t.servicio_id = v_servicio and t.persona_id = v_yo and t.tanda_clave = p_tanda
     and t.soltada_en is null and t.ultimo_avance_en < now();
  insert into public.pendiente_tomas
    (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tanda_clave)
  select x.unidad_id, v_servicio, x.id, x.estancia_id, v_yo, 'modo', p_tanda
    from public.pendientes x
   where x.servicio_id = v_servicio and x.id = any(v_ids)
  on conflict (servicio_id, pendiente_id) where soltada_en is null do nothing;
  return jsonb_build_object(
    'tanda', p_tanda,
    'tomados', coalesce((select jsonb_agg(t.pendiente_id order by t.pendiente_id)
                           from public.pendiente_tomas t
                          where t.servicio_id = v_servicio and t.tanda_clave = p_tanda
                            and t.persona_id = v_yo and t.soltada_en is null), '[]'::jsonb),
    'de_otros', coalesce((select jsonb_agg(jsonb_build_object(
                                   'pendiente_id', t.pendiente_id,
                                   'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo))
                                 order by t.pendiente_id)
                            from public.pendiente_tomas t
                            join public.personal p on p.id = t.persona_id and p.servicio_id = v_servicio
                           where t.servicio_id = v_servicio and t.pendiente_id = any(v_ids)
                             and t.soltada_en is null and t.persona_id <> v_yo), '[]'::jsonb),
    'no_disponibles', coalesce((select jsonb_agg(u order by u) from unnest(p_pendientes) u
                                 where not (u = any(v_ids))), '[]'::jsonb));
end $$;

-- Soltar lo mío (sin motivo): vuelve a proponerse a todos.
create or replace function app.fn_modo_soltar(p_pendientes uuid[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.modo_exigir_residente(v_servicio);
  n integer;
begin
  update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'otra_tanda'
   where t.servicio_id = v_servicio and t.persona_id = v_yo and t.origen = 'modo' and t.soltada_en is null
     and t.pendiente_id = any(coalesce(p_pendientes, '{}'));
  get diagnostics n = row_count;
  return n;
end $$;

-- «No ahora»: «Más tarde» (sin motivo; solo cambia lo que me propone a mí durante una hora) o «No
-- se pudo» (motivo de un toque; «Otro» dice cuál). Suelta mi toma de esos pendientes y avanza lo
-- demás de la tanda. Un prioritario del jefe no se pospone aquí: tiene su propio «No se pudo».
-- Idempotente por clave (con el servicio). Devuelve cuántas veces se ha pospuesto cada uno.
create or replace function app.fn_modo_aplazar(
  p_pendientes uuid[], p_clase text, p_motivo text default null, p_nota text default null,
  p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.modo_exigir_residente(v_servicio);
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_tandas uuid[];
begin
  if p_clase not in ('mas_tarde', 'no_se_pudo') then
    raise exception '«No ahora» es «Más tarde» o «No se pudo»' using errcode = '22023';
  end if;
  if (p_clase = 'no_se_pudo') <> (p_motivo is not null) then
    raise exception '«No se pudo» lleva motivo; «Más tarde», no' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_nota is null then
    raise exception 'Escribe qué pasó' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_pendientes), 0) = 0 or cardinality(p_pendientes) > 12 then
    raise exception 'De 1 a 12 pendientes' using errcode = '22023';
  end if;
  if exists (select from public.pendiente_prioridades r
              join public.pendientes x on x.id = r.pendiente_id and x.estado = 'abierto'
             where r.servicio_id = v_servicio and r.pendiente_id = any(p_pendientes)
               and r.retirada_en is null) then
    raise exception 'Un prioritario del jefe no se deja para más tarde' using errcode = '22023';
  end if;
  if exists (select from unnest(p_pendientes) u
              where not exists (select from public.pendientes x
                                 where x.id = u and x.servicio_id = v_servicio and x.estado = 'abierto')) then
    raise exception 'Ese pendiente ya no está abierto' using errcode = 'P0002';
  end if;
  insert into public.pendiente_aplazamientos
    (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, clase, motivo, nota, clave_idempotencia)
  select x.unidad_id, v_servicio, x.id, x.estancia_id, v_yo, p_clase, p_motivo, v_nota, p_clave
    from public.pendientes x
   where x.servicio_id = v_servicio and x.id = any(p_pendientes)
  on conflict (servicio_id, clave_idempotencia, pendiente_id) where clave_idempotencia is not null do nothing;
  with selladas as (
    update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = p_clase
     where t.servicio_id = v_servicio and t.persona_id = v_yo and t.origen = 'modo'
       and t.soltada_en is null and t.pendiente_id = any(p_pendientes)
    returning t.tanda_clave)
  select array_agg(distinct tanda_clave) into v_tandas from selladas;
  if v_tandas is not null then
    perform app.modo_avanzar_tandas(v_servicio, v_tandas);
  end if;
  return jsonb_build_object(
    'clase', p_clase,
    'veces', coalesce((select jsonb_object_agg(u, (select count(*) from public.pendiente_aplazamientos a
                                                     where a.servicio_id = v_servicio and a.pendiente_id = u))
                         from unnest(p_pendientes) u), '{}'::jsonb));
end $$;

-- ── 5. Lectura ─────────────────────────────────────────────────────────────────
-- Versión barata para el sondeo: cambia cuando cambia algo que mueve el orden o lo que se ve del
-- equipo (pendientes, solicitudes, tomas y su vigencia, «No ahora», quién está y desde dónde, y los
-- prioritarios del jefe). Solo servicio de la sesión.
create or replace function app.modo_version() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ajustes jsonb := app.modo_ajustes();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return md5(concat_ws('|',
    (select count(*) || '.' || coalesce(max(x.actualizado_en)::text, '') from public.pendientes x
      where x.servicio_id = v_servicio and x.estado = 'abierto'),
    (select coalesce(max(x.cerrado_en)::text, '') from public.pendientes x
      where x.servicio_id = v_servicio and x.cerrado_en > now() - interval '1 day'),
    (select count(*) || '.' || coalesce(max(s.actualizado_en)::text, '') from public.pendiente_solicitudes s
      where s.servicio_id = v_servicio and s.creado_en > now() - interval '7 days'),
    (select count(*) || '.' || coalesce(max(t.actualizado_en)::text, '') from public.pendiente_tomas t
      where t.servicio_id = v_servicio and t.tomada_en > now() - interval '1 day'),
    (select count(*) from public.pendiente_tomas t
      where t.servicio_id = v_servicio and t.soltada_en is null and t.origen = 'modo'
        and t.ultimo_avance_en > now() - make_interval(mins => (v_ajustes ->> 'liberar_min')::int)),
    (select count(*) from public.pendiente_aplazamientos a
      where a.servicio_id = v_servicio and a.creado_en > now() - interval '1 day'),
    (select count(*) from public.pendiente_aplazamientos a
      where a.servicio_id = v_servicio
        and a.creado_en > now() - make_interval(mins => (v_ajustes ->> 'mas_tarde_min')::int)),
    (select string_agg(concat(p.persona_id, ':', p.dispositivo, ':', p.activa_desde), ',' order by p.persona_id)
       from public.pendientera_presencias p
      where p.servicio_id = v_servicio
        and p.visto_en > now() - make_interval(mins => (v_ajustes ->> 'presencia_min')::int)),
    app.prioritarios_version()));
end $$;

-- Latido del modo: estoy trabajando desde este aparato. Solo residentes (los demás no cuentan como
-- presentes). Escribe a lo más cada 30 s o al cambiar de aparato. Devuelve la versión.
create or replace function app.fn_modo_latido(p_dispositivo text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.modo_exigir_residente(v_servicio);
  v_ajustes jsonb := app.modo_ajustes();
begin
  if p_dispositivo not in ('telefono', 'computadora') then
    raise exception 'Aparato desconocido' using errcode = '22023';
  end if;
  insert into public.pendientera_presencias as pr (unidad_id, servicio_id, persona_id, dispositivo)
  select s.unidad_id, v_servicio, v_yo, p_dispositivo from public.servicios s where s.id = v_servicio
  on conflict (servicio_id, persona_id) do update
     set dispositivo = excluded.dispositivo,
         visto_en = now(),
         activa_desde = case
           when pr.dispositivo <> excluded.dispositivo
             or pr.visto_en <= now() - make_interval(mins => (v_ajustes ->> 'presencia_min')::int)
           then now() else pr.activa_desde end
   where pr.dispositivo <> excluded.dispositivo
      or pr.visto_en <= now() - make_interval(secs => (v_ajustes ->> 'latido_seg')::int);
  return app.modo_version();
end $$;

-- Todo lo del modo que no está en el censo, en una sola lectura: tomas del modo de la guardia (con
-- su vigencia calculada aquí), «No ahora» de los pendientes abiertos, quién está trabajando y desde
-- dónde, y cuántos pasos llevo hoy. La usan el modo y la tarjeta «Ahora» (el mismo cálculo).
create or replace function app.modo_estado() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_ajustes jsonb := app.modo_ajustes();
  v_desde timestamptz;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_desde := app.guardia_desde();
  return jsonb_build_object(
    'generado_en', now(),
    'yo', v_yo,
    'soy_residente', v_yo is not null and (app.residente_activo(v_servicio, v_yo)).id is not null,
    'ajustes', v_ajustes,
    'tomas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', t.pendiente_id, 'estancia_id', t.estancia_id, 'tanda', t.tanda_clave,
               'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', re.grado),
               'tomada_en', t.tomada_en, 'ultimo_avance_en', t.ultimo_avance_en,
               'soltada_en', t.soltada_en, 'soltada_motivo', t.soltada_motivo,
               'vigente', t.soltada_en is null and x.estado = 'abierto'
                          and not app.modo_toma_caduca(v_servicio, t))
             order by t.tomada_en, t.pendiente_id)
        from public.pendiente_tomas t
        join public.pendientes x on x.id = t.pendiente_id and x.servicio_id = v_servicio
        join public.personal p on p.id = t.persona_id and p.servicio_id = v_servicio
        left join public.residentes re on re.personal_id = p.id and re.servicio_id = v_servicio
       where t.servicio_id = v_servicio and t.origen = 'modo'
         and (t.soltada_en is null or t.tomada_en >= least(v_desde, now() - interval '12 hours'))),
      '[]'::jsonb),
    'aplazamientos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', a.pendiente_id, 'estancia_id', a.estancia_id, 'clase', a.clase,
               'motivo', a.motivo, 'nota', a.nota, 'en', a.creado_en,
               'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', re.grado))
             order by a.creado_en, a.id)
        from public.pendiente_aplazamientos a
        join public.pendientes x on x.id = a.pendiente_id and x.servicio_id = v_servicio and x.estado = 'abierto'
        join public.personal p on p.id = a.persona_id and p.servicio_id = v_servicio
        left join public.residentes re on re.personal_id = p.id and re.servicio_id = v_servicio
       where a.servicio_id = v_servicio), '[]'::jsonb),
    'presencias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', re.grado),
               'dispositivo', pr.dispositivo, 'activa_desde', pr.activa_desde, 'visto_en', pr.visto_en)
             order by pr.activa_desde, p.id)
        from public.pendientera_presencias pr
        join public.personal p on p.id = pr.persona_id and p.servicio_id = v_servicio
        left join public.residentes re on re.personal_id = p.id and re.servicio_id = v_servicio
       where pr.servicio_id = v_servicio
         and pr.visto_en > now() - make_interval(mins => (v_ajustes ->> 'presencia_min')::int)), '[]'::jsonb),
    'hechos_hoy', case when v_yo is null then 0 else
        (select count(*) from public.pendientes x
          where x.servicio_id = v_servicio and x.estado = 'resuelto' and x.cerrado_por = v_yo
            and x.cerrado_en >= v_desde)
      + (select count(*) from public.pendiente_solicitudes s
          where s.servicio_id = v_servicio and s.registrada_por = v_yo and s.heredada_de is null
            and s.deshecha_en is null and s.creado_en >= v_desde) end);
end $$;

-- ── 6. Privilegios ─────────────────────────────────────────────────────────────
revoke all on function app.modo_ajustes() from public, anon, service_role;
grant execute on function app.modo_ajustes() to authenticated;
revoke all on function app.fn_modo_tomar(uuid[], uuid) from public, anon, service_role;
grant execute on function app.fn_modo_tomar(uuid[], uuid) to authenticated;
revoke all on function app.fn_modo_soltar(uuid[]) from public, anon, service_role;
grant execute on function app.fn_modo_soltar(uuid[]) to authenticated;
revoke all on function app.fn_modo_aplazar(uuid[], text, text, text, uuid) from public, anon, service_role;
grant execute on function app.fn_modo_aplazar(uuid[], text, text, text, uuid) to authenticated;
revoke all on function app.fn_modo_latido(text) from public, anon, service_role;
grant execute on function app.fn_modo_latido(text) to authenticated;
revoke all on function app.modo_version() from public, anon, service_role;
grant execute on function app.modo_version() to authenticated;
revoke all on function app.modo_estado() from public, anon, service_role;
grant execute on function app.modo_estado() to authenticated;
