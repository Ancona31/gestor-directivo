-- 1526 · La página de los pacientes se puede apagar (docs/especificacion/atencion-a-pacientes.md §7). Apagada, no contesta nada de lo que
-- pacientes y familiares abren sin cuenta: ni su entrada, ni los comprobantes ya hechos, ni el QR de la tele o de un papel. No borra
-- nada, y cada servicio apaga solo la suya. Va aparte de la dirección: renovarla no la enciende, y encender no la cambia.

create table privado.atencion_pagina (
  servicio_id uuid not null,
  numero integer not null check (numero > 0),
  unidad_id uuid not null,
  encendida boolean not null,
  por uuid not null,
  en timestamptz not null default now(),
  primary key (servicio_id, numero),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (por, unidad_id) references public.personal (id, unidad_id)
);
comment on table privado.atencion_pagina is
  'Cada vez que la jefatura apagó o encendió la página de los pacientes; manda el último renglón y, sin ninguno, está encendida. Solo se agrega.';
create index on privado.atencion_pagina (por, unidad_id);
alter table privado.atencion_pagina enable row level security;
alter table privado.atencion_pagina force row level security;
revoke all on privado.atencion_pagina from public, anon, authenticated, service_role;
create trigger en_vivo after insert on privado.atencion_pagina for each row execute function app.en_vivo_avisar('-');

create function app.atencion_apagada(p_servicio uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select not x.encendida from privado.atencion_pagina x where x.servicio_id = p_servicio order by x.numero desc limit 1), false)
$$;
comment on function app.atencion_apagada(uuid) is 'Interna: si la página de los pacientes de ese servicio está apagada.';

-- Todo lo que lee o escribe quien ya entró parte de aquí: apagada, no hay nadie.
create or replace function app.atencion_persona_de(p_canal bytea, p_persona uuid) returns public.atencion_personas
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.* from app.atencion_enlace_de(p_canal) e
    join public.atencion_personas p on p.servicio_id = e.servicio_id and p.unidad_id = e.unidad_id and p.id = p_persona
   where not app.atencion_apagada(e.servicio_id)
$$;

-- Lo que dice una hoja, ya encontrada y comprobado de quién es.
create function app.atencion_hoja(p_servicio uuid, p_hash bytea) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('estado', 'abierta', 'identidad', app.atencion_identidad(c.servicio_id),
    'documento', (select jsonb_build_object('tipo', c.tipo, 'anio', c.anio, 'numero', c.numero, 'fecha', c.fecha, 'vence', c.vence,
                         'paciente', p.nombre, 'nss', p.nss, 'agregado', p.agregado, 'medico', m.nombre_completo,
                         'detalle', c.detalle, 'empresa', c.empresa, 'de', c.de, 'a', c.a)
                    from public.atencion_personas p, public.personal m
                   where p.id = c.persona_id and p.servicio_id = c.servicio_id and m.id = c.medico_id and m.unidad_id = c.unidad_id))
    from (select k.unidad_id, k.servicio_id, k.persona_id, k.medico_id, k.anio, k.numero, k.fecha, k.vence, k.tipo, k.detalle, k.empresa, k.de, k.a
            from public.atencion_comprobantes k where k.token_hash = p_hash and k.servicio_id = p_servicio
          union all
          select q.unidad_id, q.servicio_id, q.persona_id, q.medico_id, q.anio, q.numero, q.cambio_fecha, q.cambio_vence, 'cambio', q.cambio_motivo, null, null, null
            from public.atencion_quejas q where q.token_hash = p_hash and q.servicio_id = p_servicio) c
   where c.vence >= (now() at time zone app.zona_horaria_servicio(c.servicio_id))::date
$$;
comment on function app.atencion_hoja(uuid, bytea) is 'Interna: lo que dice la hoja de un paciente de ese servicio, si no ha vencido.';

create or replace function app.atencion_documento(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid;
  v_hoja jsonb;
begin
  select k.servicio_id into v_servicio
    from public.atencion_comprobantes k join public.servicios s on s.id = k.servicio_id and s.unidad_id = k.unidad_id and s.activo
   where k.token_hash = p_hash
  union all
  select q.servicio_id from public.atencion_quejas q join public.servicios s on s.id = q.servicio_id and s.unidad_id = q.unidad_id and s.activo
   where q.token_hash = p_hash;
  if not found then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  v_hoja := app.atencion_hoja(v_servicio, p_hash);
  return case when v_hoja is null then '{"estado": "no_disponible"}' when app.atencion_apagada(v_servicio) then '{"estado": "apagada"}' else v_hoja end;
end $$;

-- La jefatura abre la misma hoja con su sesión, también apagada.
create function app.fn_hoja_del_paciente(p_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
begin
  return coalesce(app.atencion_hoja(j.servicio_id, p_hash), '{"estado": "no_disponible"}');
end $$;
comment on function app.fn_hoja_del_paciente(bytea) is 'La hoja que hizo un paciente del servicio de la sesión, para la jefatura; abre aunque la página esté apagada.';

create or replace function app.fn_direccion_para_el_paciente() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not coalesce(app.ambito() in ('jefe', 'personal'), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  return (select jsonb_build_object('id', x.id, 'version_clave', x.version_clave) from privado.atencion_enlaces x
           where x.servicio_id = v_servicio and x.unidad_id = app.unidad_id() and x.cambiado_en is null and not app.atencion_apagada(v_servicio)
           order by x.creado_en desc, x.id limit 1);
end $$;
comment on function app.fn_direccion_para_el_paciente() is
  'La dirección vigente de la entrada del paciente del servicio de la sesión, o null si todavía no hay o la página está apagada. Solo lee.';

create function app.fn_pagina_de_pacientes(p_encendida boolean, p_visto integer, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'pagina_de_pacientes', jsonb_build_object('encendida', p_encendida, 'visto', p_visto));
  v_ultimo integer;
begin
  if p_encendida is null or p_visto is null then
    raise exception 'Falta qué hacer o lo que se vio' using errcode = '22023';
  end if;
  if v_previo is not null then
    return v_previo;
  end if;
  -- De uno en uno por servicio.
  perform pg_advisory_xact_lock(hashtextextended('atencion_pagina:' || j.servicio_id, 0));
  select coalesce(max(x.numero), 0) into v_ultimo from privado.atencion_pagina x where x.servicio_id = j.servicio_id;
  -- Si ya quedó como se quería, no hay nada que hacer. Si alguien la movió después de verla, no se le quita lo suyo.
  if app.atencion_apagada(j.servicio_id) = p_encendida then
    if v_ultimo <> p_visto then
      raise exception 'Alguien lo cambió mientras lo veías' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    v_ultimo := v_ultimo + 1;
    insert into privado.atencion_pagina (servicio_id, numero, unidad_id, encendida, por) values (j.servicio_id, v_ultimo, j.unidad_id, p_encendida, j.id);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('cambio', v_ultimo));
end $$;
comment on function app.fn_pagina_de_pacientes(boolean, integer, uuid) is
  'guardado: agrega un renglón; si otro la apagó o la encendió después de lo que se vio, avisa y no guarda. Solo la jefatura.';

create function pg_temp.cambiar_1526(f regprocedure, variadic pares text[]) returns text language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1526: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  return v;
end $$;

do $$
declare
  v_despues constant text := $b$'espera' end);
  end if;
  if app.atencion_apagada(e.servicio_id) then
    return '{"estado": "apagada"}';
  end if;
$b$;
begin
  -- Antes de leer nada más, y sin contar como intento.
  execute pg_temp.cambiar_1526('app.atencion_canal(bytea, text)', E'\'espera\' end);\n  end if;\n', v_despues);
  execute pg_temp.cambiar_1526('app.atencion_entrar(bytea, text, text, text, text, bytea)', E'\'espera\' end);\n  end if;\n', v_despues);
  -- La tele sigue sin su QR, y sin crear una dirección.
  execute pg_temp.cambiar_1526('app.atencion_canal_de_la_tele(bytea, integer, uuid, bytea)', 'if t.id is null then', 'if t.id is null or app.atencion_apagada(t.servicio_id) then');
  execute pg_temp.cambiar_1526('app.atencion_del_dia()', $a$    'quejas', app.atencion_quejas_del_mes(),$a$, $b$    'quejas', app.atencion_quejas_del_mes(),
    'pagina', (select jsonb_build_object('cambio', x.numero, 'encendida', x.encendida, 'en', x.en,
                                          'por', (select p.nombre_completo from public.personal p where p.id = x.por and p.unidad_id = x.unidad_id))
                 from privado.atencion_pagina x
                where x.servicio_id = j.servicio_id order by x.numero desc limit 1),$b$);
  execute pg_temp.cambiar_1526('app.en_vivo_version()', $a$ from public.atencion_anuncios x
      where x.servicio_id = v_servicio),$a$, $b$ from public.atencion_anuncios x
      where x.servicio_id = v_servicio),
    (select count(*)::text from privado.atencion_pagina x where x.servicio_id = v_servicio),$b$);
end $$;
drop function pg_temp.cambiar_1526(regprocedure, text[]);

revoke all on function app.atencion_apagada(uuid), app.atencion_hoja(uuid, bytea), app.fn_hoja_del_paciente(bytea),
  app.fn_pagina_de_pacientes(boolean, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_hoja_del_paciente(bytea), app.fn_pagina_de_pacientes(boolean, integer, uuid) to authenticated;
