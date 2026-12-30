-- 1457 · Atención a pacientes, 6 de 8: «Suspendidos» (docs/especificacion/atencion-a-pacientes.md §5).
--
-- La lista es la de Quirófano, app.cola_suspendidas() (0941), sin copiarla. Aquí va lo que le falta para el jefe: cómo va
-- cada una y, si el paciente ya entró a la página, su contacto, lo que se le ha dicho y cómo contestarle.
--   app.atencion_suspendidas() [jefatura]: [{id (la cirugía), cirugia, entradas: [{persona, entro_en, …lo de un caso}]}].
--   app.fn_contestar_suspendida(cirugía, persona, texto, visto, clave) [jefatura].
-- Y si el paciente falleció, según su expediente: app.atencion_inicio no trae su cirugía, su turno ni lo que se
-- le escribió, no se le escribe, y desde la página no saca turno ni escribe un asunto. No se borra nada: si se corrige el egreso, todo vuelve.
-- Si también coincide el expediente de alguien que vive, puede ser él: tampoco se le dice nada de lo anterior, pero saca turno.

-- Lo que el jefe le escribe a un suspendido no contesta a nada que él haya escrito.
alter table public.atencion_casos drop constraint atencion_casos_texto;
alter table public.atencion_casos add constraint atencion_casos_texto
  check (texto is not null or opcion is not null or motivo::text in ('fecha_cirugia', 'suspendida'));

-- app.atencion_cirugia_de (1456) también dice cómo va una cirugía en particular, sin buscar al paciente por sus datos: con
-- p_cirugia contesta la de cualquier persona del servicio, así que quien la llama ya comprobó de quién es. Si falleció, en ese
-- expediente o en otro de la persona, no contesta.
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
     'where x.servicio_id = p.servicio_id and x.paciente_id = any (v_pacientes) and x.origen <> ''urgencia'' and (p_cirugia is null or x.id = p_cirugia)'),
    ('app.atencion_defuncion(p.unidad_id, v_pacientes)',
     'app.atencion_defuncion(p.unidad_id, case when p_cirugia is null then v_pacientes else v_pacientes || array(select app.atencion_pacientes_de(p)) end)'),
    -- De una en particular se contesta esa o nada, nunca lo de otra estancia suya.
    ('if c.id is null and (e.id is null or', 'if c.id is null and (p_cirugia is not null or e.id is null or')) t(antes, ahora)
  loop
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception 'app.atencion_cirugia_de ya no es la que se esperaba: %', r.antes;
    end if;
    v := replace(v, r.antes, r.ahora);
  end loop;
  drop function app.atencion_cirugia_de(public.atencion_personas);
  execute v;
end $$;

-- A quién se le contesta de cuál cirugía: dos del mismo paciente no comparten lo que se les dijo.
alter table public.atencion_casos add column cirugia_id uuid;
alter table public.atencion_casos add constraint atencion_casos_cirugia foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id);
create index atencion_casos_cirugia on public.atencion_casos (cirugia_id, servicio_id) where cirugia_id is not null;

-- Lo de «Suspendidos» no trae caso: también se le ve lo de antes.
do $$
declare
  v text := pg_get_functiondef('app.atencion_caso_json(public.atencion_casos)'::regprocedure);
begin
  if position(' and x.id <> c.id' in v) = 0 then
    raise exception 'app.atencion_caso_json ya no es la que se esperaba';
  end if;
  execute replace(v, ' and x.id <> c.id', ' and x.id is distinct from c.id');
end $$;

-- Quiénes entraron a la página con los datos del paciente de una cirugía. Con más de uno no se sabe cuál es: lo elige el jefe.
create function app.atencion_personas_suspendidas(c public.cirugias) returns setof public.atencion_personas
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p from public.pacientes pa join public.atencion_personas p on p.nss = pa.nss
   where pa.id = c.paciente_id and pa.unidad_id = c.unidad_id and p.servicio_id = c.servicio_id and p.telefono is not null
     and pa.id in (select app.atencion_pacientes_de(p))
$$;

-- Lo último que el jefe le escribió desde que se suspendió.
create function app.atencion_dicho_al_suspendido(c public.cirugias, p_persona uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.respuesta from public.atencion_casos x
   where x.persona_id = p_persona and x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.motivo = 'suspendida' and x.respondido_en is not null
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
  v_entradas jsonb;
  salida jsonb := '[]';
begin
  for c in
    select x.* from public.cirugias x
     where x.servicio_id = j.servicio_id and x.estado = 'suspendida'
       and exists (select from public.cirugia_suspensiones s where s.cirugia_id = x.id and s.servicio_id = x.servicio_id
                      and s.tipo = 'suspendida' and s.resuelta_en is null and s.anulada_en is null)
  loop
    v_entradas := '[]';
    if not app.atencion_defuncion(c.unidad_id, array[c.paciente_id]) then
      for p in select x.* from app.atencion_personas_suspendidas(c) x order by x.creado_en desc, x.id loop
        k := null;
        k.persona_id := p.id;
        k.servicio_id := c.servicio_id;
        v_entradas := v_entradas || jsonb_build_array(app.atencion_caso_json(k)
          || jsonb_build_object('persona', p.id, 'entro_en', p.creado_en, 'respuesta', app.atencion_dicho_al_suspendido(c, p.id)));
      end loop;
    end if;
    p := null;
    p.servicio_id := c.servicio_id;
    p.unidad_id := c.unidad_id;
    salida := salida || jsonb_build_array(jsonb_build_object('id', c.id, 'cirugia', app.atencion_cirugia_de(p, c.id), 'entradas', v_entradas));
  end loop;
  return salida;
end $$;
comment on function app.atencion_suspendidas() is '[jefatura] De cada cirugía suspendida sin fecha nueva: cómo va y quiénes han entrado a la página con sus datos, cada uno con su contacto y lo que se le ha dicho.';

create function app.fn_contestar_suspendida(p_cirugia uuid, p_persona uuid, p_texto text, p_visto text default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_texto text := trim(p_texto);
  v_previo jsonb := app.guardado_repetido(p_clave, 'contestar_suspendida', jsonb_build_object('cirugia', p_cirugia, 'persona', p_persona, 'texto', v_texto, 'visto', p_visto));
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
  if c.id is null then
    raise exception 'Ya no está suspendida' using errcode = 'P0002';
  end if;
  if app.atencion_defuncion(c.unidad_id, array[c.paciente_id]) then
    return app.guardado_listo(p_clave, '{"cerrado": true}');
  end if;
  -- Solo a quien eligió el jefe, y si sigue siendo uno de los suyos.
  select x.* into p from app.atencion_personas_suspendidas(c) x where x.id = p_persona;
  if p.id is null then
    return app.guardado_listo(p_clave, '{"otro": true}');
  end if;
  -- Dos a la vez: uno espera al otro.
  perform from public.atencion_personas x where x.id = p.id and x.servicio_id = j.servicio_id for update;
  if app.atencion_dicho_al_suspendido(c, p.id) is distinct from p_visto then
    return app.guardado_listo(p_clave, '{"choque": true}');
  end if;
  insert into public.atencion_casos (unidad_id, servicio_id, persona_id, cirugia_id, motivo, respuesta, respondido_en, respondido_por)
  values (j.unidad_id, j.servicio_id, p.id, c.id, 'suspendida', v_texto, now(), j.id);
  return app.guardado_listo(p_clave, '{"listo": true}');
end $$;

comment on function app.fn_contestar_suspendida(uuid, uuid, text, text, uuid) is
  'guardado: compara a quién (p_persona) y lo último que se le dijo (p_visto); si cambió, no escribe. p_clave evita repetirlo.';

-- ── Si falleció, por ningún camino ────────────────────────────────────────────
-- Se busca en todos los expedientes que coinciden, no solo cuando es uno.
create function app.atencion_fallecio(p public.atencion_personas) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.atencion_defuncion(p.unidad_id, array(select pa.id from public.pacientes pa
    where pa.unidad_id = p.unidad_id and pa.nss = p.nss and pa.fusionado_en_id is null and app.mismo_nombre(pa.nombre_completo, p.nombre)))
$$;

-- Falleció y no coincide el expediente de nadie más, que podría ser quien pide el turno.
create function app.atencion_sin_turno(p public.atencion_personas) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(bool_and(app.atencion_defuncion(p.unidad_id, array[pa.id])), false) from public.pacientes pa
   where pa.unidad_id = p.unidad_id and pa.nss = p.nss and pa.fusionado_en_id is null and app.mismo_nombre(pa.nombre_completo, p.nombre)
$$;

-- El turno que se saca desde la página (1456). Si falleció contesta como cuando ya no hay.
create or replace function app.atencion_tomar_turno(p public.atencion_personas, p_motivo public.motivo_turno) returns public.turnos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t public.turnos;
begin
  if app.atencion_sin_turno(p) then
    raise exception 'Por hoy ya no hay turnos' using errcode = 'GT002';
  end if;
  t := app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, p_motivo, 'qr', false);
  update public.atencion_personas x set turno_id = t.id where x.id = p.id and x.servicio_id = p.servicio_id and x.turno_id is distinct from t.id;
  return t;
end $$;

do $$
declare
  v text;
  r record;
begin
  for r in select * from (values
    -- Al jefe no le queda un asunto que ya no puede contestar: los de antes salen de «casa» y no entran nuevos.
    ('app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean)', 'or p.telefono is null then', 'or p.telefono is null
     or app.atencion_sin_turno(p) or (p_con_turno is not true and app.atencion_fallecio(p)) then'),
    -- Lo suyo solo lo ve el jefe con su turno: si se acabaron mientras escribía, no se guarda.
    ('app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean)', '      t := null;
', E'      if app.atencion_fallecio(p) then\n        raise exception \'Ya no hay turno\' using errcode = \'22023\';\n      end if;\n      t := null;\n'),
    ('app.atencion_del_dia()', '                and c.queja_id is null
', E'                and c.queja_id is null and not (d.caso -> \'cerrado\')::boolean\n'),
    -- `general`: la página contesta con su mensaje general; `con_turno`, aun así puede sacarlo.
    ('app.atencion_inicio(bytea, uuid)', $x$t.id = p.turno_id and t.cerrado_en is null));$x$, $x$t.id = p.turno_id and t.cerrado_en is null))
    || case when app.atencion_fallecio(p) then '{"cirugia": null, "respuesta": null, "general": true}'::jsonb
         || case when app.atencion_sin_turno(p) then '{"turno": null}' else '{"con_turno": true}' end::jsonb else '{}' end;$x$),
    ('app.atencion_caso_json(public.atencion_casos)', $x$'veces', c.veces,$x$, $x$'veces', c.veces, 'cerrado', app.atencion_fallecio(p),$x$),
    ('app.fn_contestar_caso(uuid, text, text, uuid)', '  if c.respuesta is distinct from p_visto then',
     E'  if (select app.atencion_fallecio(p) from public.atencion_personas p where p.id = c.persona_id and p.servicio_id = c.servicio_id) then\n    return app.guardado_listo(p_clave, \'{"cerrado": true}\');\n  end if;\n  if c.respuesta is distinct from p_visto then')) t(firma, antes, ahora)
  loop
    v := pg_get_functiondef(r.firma::regprocedure);
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception '% ya no es la que se esperaba', r.firma;
    end if;
    execute replace(v, r.antes, r.ahora);
  end loop;
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.atencion_cirugia_de(public.atencion_personas, uuid), app.atencion_personas_suspendidas(public.cirugias),
  app.atencion_dicho_al_suspendido(public.cirugias, uuid), app.atencion_suspendidas(), app.fn_contestar_suspendida(uuid, uuid, text, text, uuid),
  app.atencion_fallecio(public.atencion_personas), app.atencion_sin_turno(public.atencion_personas)
  from public, anon, authenticated, service_role;
grant execute on function app.atencion_suspendidas(), app.fn_contestar_suspendida(uuid, uuid, text, text, uuid) to authenticated;
