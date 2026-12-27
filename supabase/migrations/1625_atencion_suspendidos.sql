-- 1625 · Atención a pacientes, 6 de 8: «Suspendidos» (docs/especificacion/atencion-a-pacientes.md §5).
--
-- La lista es la de Quirófano, app.cola_suspendidas() (0941), sin copiarla. Aquí va lo que le falta para el jefe: cómo va
-- cada una y, si el paciente ya entró a la página, su contacto, lo que se le ha dicho y cómo contestarle.
--   app.atencion_suspendidas() [jefatura]: [{id (la cirugía), cirugia, persona, …lo de un caso}].
--   app.fn_contestar_suspendida(cirugía, texto, visto, clave) [jefatura].

-- Lo que el jefe le escribe a un suspendido no contesta a nada que él haya escrito.
alter table public.atencion_casos drop constraint atencion_casos_texto;
alter table public.atencion_casos add constraint atencion_casos_texto
  check (texto is not null or opcion is not null or motivo::text in ('fecha_cirugia', 'suspendida'));

-- app.atencion_cirugia_de (1624) también dice cómo va una cirugía en particular, sin buscar al paciente por sus datos.
do $$
declare
  v text := pg_get_functiondef('app.atencion_cirugia_de(public.atencion_personas)'::regprocedure);
  r record;
begin
  for r in select * from (values
    ('(p atencion_personas)', '(p atencion_personas, p_cirugia uuid DEFAULT NULL::uuid)'),
    ('array(select app.atencion_pacientes_de(p))', 'case when p_cirugia is null then array(select app.atencion_pacientes_de(p))
    else array(select x.paciente_id from public.cirugias x where x.id = p_cirugia and x.servicio_id = p.servicio_id) end'),
    ('where x.servicio_id = p.servicio_id and x.paciente_id = any (v_pacientes) and x.origen <> ''urgencia''',
     'where x.servicio_id = p.servicio_id and x.paciente_id = any (v_pacientes) and x.origen <> ''urgencia'' and (p_cirugia is null or x.id = p_cirugia)')) t(antes, ahora)
  loop
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception 'app.atencion_cirugia_de ya no es la que se esperaba: %', r.antes;
    end if;
    v := replace(v, r.antes, r.ahora);
  end loop;
  drop function app.atencion_cirugia_de(public.atencion_personas);
  execute v;
end $$;

-- Quién es en la página el paciente de una cirugía suspendida; null, nunca ha entrado.
create function app.atencion_persona_suspendida(c public.cirugias) returns public.atencion_personas
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p from public.pacientes pa join public.atencion_personas p on p.nss = pa.nss
   where pa.id = c.paciente_id and pa.unidad_id = c.unidad_id and p.servicio_id = c.servicio_id and p.telefono is not null
     and pa.id in (select app.atencion_pacientes_de(p))
   order by p.actualizado_en desc, p.id limit 1
$$;

-- Lo último que el jefe le escribió desde que se suspendió.
create function app.atencion_dicho_al_suspendido(c public.cirugias, p_persona uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.respuesta from public.atencion_casos x
   where x.persona_id = p_persona and x.servicio_id = c.servicio_id and x.motivo = 'suspendida' and x.respondido_en is not null
     and x.respondido_en >= (select max(s.registrada_en) from public.cirugia_suspensiones s
                              where s.cirugia_id = c.id and s.servicio_id = c.servicio_id and s.tipo = 'suspendida' and s.anulada_en is null)
   order by x.respondido_en desc limit 1
$$;

create function app.atencion_suspendidas() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  c public.cirugias;
  p public.atencion_personas;
  k public.atencion_casos;
  salida jsonb := '[]';
begin
  for c in
    select x.* from public.cirugias x
     where x.servicio_id = j.servicio_id and x.estado = 'suspendida'
       and exists (select from public.cirugia_suspensiones s where s.cirugia_id = x.id and s.servicio_id = x.servicio_id
                      and s.tipo = 'suspendida' and s.resuelta_en is null and s.anulada_en is null)
  loop
    p := app.atencion_persona_suspendida(c);
    k := null;
    k.persona_id := p.id;
    k.servicio_id := c.servicio_id;
    p.servicio_id := c.servicio_id;
    p.unidad_id := c.unidad_id;
    salida := salida || jsonb_build_array(coalesce(app.atencion_caso_json(k), '{}') || jsonb_build_object('id', c.id, 'persona', p.id,
      'respuesta', app.atencion_dicho_al_suspendido(c, p.id), 'cirugia', app.atencion_cirugia_de(p, c.id)));
  end loop;
  return salida;
end $$;
comment on function app.atencion_suspendidas() is '[jefatura] De cada cirugía suspendida sin fecha nueva: cómo va y, si el paciente ya entró a la página, su contacto y lo que se le ha dicho.';

create function app.fn_contestar_suspendida(p_cirugia uuid, p_texto text, p_visto text default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_texto text := trim(p_texto);
  v_previo jsonb := app.guardado_repetido(p_clave, 'contestar_suspendida', jsonb_build_object('cirugia', p_cirugia, 'texto', v_texto, 'visto', p_visto));
  c public.cirugias;
  p public.atencion_personas;
begin
  if v_previo is not null then
    return v_previo;
  end if;
  if coalesce(length(v_texto), 0) not between 3 and 400 then
    raise exception 'La respuesta va de 3 a 400 letras' using errcode = '22023';
  end if;
  select x.* into c from public.cirugias x where x.id = p_cirugia and x.servicio_id = j.servicio_id and x.estado = 'suspendida';
  p := app.atencion_persona_suspendida(c);
  if c.id is null or p.id is null then
    raise exception 'Ya no está suspendida' using errcode = 'P0002';
  end if;
  -- Dos a la vez: uno espera al otro.
  perform from public.atencion_personas x where x.id = p.id and x.servicio_id = j.servicio_id for update;
  if app.atencion_dicho_al_suspendido(c, p.id) is distinct from p_visto then
    return app.guardado_listo(p_clave, '{"choque": true}');
  end if;
  insert into public.atencion_casos (unidad_id, servicio_id, persona_id, motivo, respuesta, respondido_en, respondido_por)
  values (j.unidad_id, j.servicio_id, p.id, 'suspendida', v_texto, now(), j.id);
  return app.guardado_listo(p_clave, '{"listo": true}');
end $$;

comment on function app.fn_contestar_suspendida(uuid, text, text, uuid) is
  'guardado: compara lo último que se le dijo (p_visto); si ya se le dijo otra cosa, no escribe. p_clave evita repetirlo.';

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.atencion_cirugia_de(public.atencion_personas, uuid), app.atencion_persona_suspendida(public.cirugias),
  app.atencion_dicho_al_suspendido(public.cirugias, uuid), app.atencion_suspendidas(), app.fn_contestar_suspendida(uuid, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.atencion_suspendidas(), app.fn_contestar_suspendida(uuid, text, text, uuid) to authenticated;
