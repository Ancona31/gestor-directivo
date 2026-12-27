-- 1621 · Atención a pacientes, 2 de 8: la entrada del paciente, su contacto, «Otro asunto», el turno con el QR del día y lo que
-- contesta el jefe (docs/especificacion/atencion-a-pacientes.md §3.1, §3.2, §3.7, §3.8 y §5).
--
--  · atencion_personas: quien escribe, tal como se identificó. Con otro nombre, afiliación o CURP es otra: nadie lee lo ajeno.
--  · atencion_casos: lo que pidió, con su turno si lo tuvo y lo que le contestó el jefe. Uno abierto por persona y motivo.
--  · La dirección del paciente es fija, una por servicio, hasta que el jefe la cambie; la base guarda solo su huella. Qué
--    dirección trae el turno del día lo comprueba el servidor (privilegiado/entrada-del-paciente.ts) antes de llamar aquí.
--  · configuracion_servicio.atencion_respuestas: las respuestas ya escritas del jefe; nulo, las de fábrica, que pone la app.
--  · Un mismo número de afiliación lo comparten varios de la familia: el turno abierto es uno por afiliación y CURP.
--
-- Firmas, SOLO service_role (p_canal: la huella de la dirección; de ella sale el servicio):
--   app.atencion_canal(p_canal bytea, p_ip text) → jsonb. {estado, id, version_clave, hospital, servicio, …turnos_del_servicio}.
--   app.atencion_canal_de_la_tele(p_tele bytea, p_version integer, p_id uuid, p_hash bytea) → jsonb. La crea si no hay con esa clave.
--   app.atencion_entrar(p_canal bytea, p_nombre text, p_nss text, p_curp text, p_ip text) → jsonb. {persona} o {estado: 'espera'}.
--   app.atencion_inicio(p_canal bytea, p_persona uuid) → jsonb. {nombre, telefono: últimos 4, respuesta, turno, …turnos}; nulo si no es de ahí.
--   app.atencion_contacto(p_canal bytea, p_persona uuid, p_telefono text, p_correo text) → jsonb.
--   app.atencion_escribir(p_canal bytea, p_persona uuid, p_motivo motivo_turno, p_texto text, p_con_turno boolean) → jsonb. {turno: n | null}.
-- [jefatura]:
--   app.fn_enlace_del_paciente(p_accion text, p_id uuid, p_hash bytea, p_version integer, p_visto uuid) → jsonb. Como la de la
--     tele (1620), con {hospital, servicio} para imprimirla.
--   app.atencion_del_dia() (1620) agrega `caso` a cada turno, `casa` (lo que nadie ha contestado) y `respuestas`.
--   app.fn_contestar_caso(p_caso uuid, p_texto text, p_visto text, p_clave uuid) → jsonb. {choque: true} si ya se había contestado otra cosa.
--   app.fn_respuestas_de_atencion(p_respuestas jsonb, p_visto jsonb, p_clave uuid) → jsonb. p_visto: {"respuestas": …}.

-- ── Tablas ────────────────────────────────────────────────────────────────────
create table public.atencion_personas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (nombre = trim(nombre) and length(nombre) between 5 and 120),
  nombre_clave text not null,
  nss char(10) not null check (nss ~ '^[0-9]{10}$'),
  agregado text check (agregado is null or app.agregado_valido(agregado)),
  curp char(18) not null check (app.curp_valida(curp::text)),
  telefono text check (telefono ~ '^[0-9]{10}$'),
  telefono_antes text check (telefono_antes ~ '^[0-9]{10}$'),
  correo text check (length(correo) <= 120 and correo ~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$'),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (servicio_id, nss, curp, nombre_clave),
  unique (id, servicio_id)
);

alter table public.turnos add constraint turnos_id_servicio unique (id, servicio_id);
create table public.atencion_casos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  persona_id uuid not null,
  motivo public.motivo_turno not null,
  texto text not null check (texto = trim(texto) and length(texto) between 3 and 600),
  escrito_en timestamptz not null default now(),
  turno_id uuid,
  -- Pasó con el jefe.
  atendido_en timestamptz,
  respuesta text check (respuesta = trim(respuesta) and length(respuesta) between 3 and 400),
  respondido_en timestamptz,
  respondido_por uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.atencion_personas (id, servicio_id),
  foreign key (turno_id, servicio_id) references public.turnos (id, servicio_id),
  foreign key (respondido_por, unidad_id) references public.personal (id, unidad_id),
  check ((respuesta is null) = (respondido_en is null) and (respuesta is null) = (respondido_por is null))
);
create unique index atencion_casos_abierto on public.atencion_casos (servicio_id, persona_id, motivo)
  where atendido_en is null and respondido_en is null;
create index atencion_casos_de_persona on public.atencion_casos (persona_id, servicio_id);
create index atencion_casos_turno on public.atencion_casos (turno_id, servicio_id) where turno_id is not null;

create trigger tocar before update on public.atencion_personas for each row execute function app.tocar_fila();
create trigger tocar before update on public.atencion_casos for each row execute function app.tocar_fila();
alter table public.atencion_personas enable row level security;
alter table public.atencion_personas force row level security;
alter table public.atencion_casos enable row level security;
alter table public.atencion_casos force row level security;
revoke all on public.atencion_personas, public.atencion_casos from public, anon, authenticated;
grant select on public.atencion_personas, public.atencion_casos to authenticated;
create policy atencion_personas_leer_jefe on public.atencion_personas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create policy atencion_casos_leer_jefe on public.atencion_casos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
call auditoria.activar('public.atencion_personas');
call auditoria.activar('public.atencion_casos');
comment on table public.atencion_personas is 'Quien usa la entrada del paciente, como se identificó. Solo la lee el jefe.';
comment on table public.atencion_casos is 'Lo que un paciente pidió a jefatura, su turno y lo que se le contestó. Solo lo lee el jefe.';

alter table public.configuracion_servicio add column atencion_respuestas jsonb
  check (jsonb_typeof(atencion_respuestas) = 'array' and jsonb_array_length(atencion_respuestas) <= 30);
comment on column public.configuracion_servicio.atencion_respuestas is 'Respuestas ya escritas para contestar a pacientes; nulo, las de fábrica.';

create table privado.atencion_enlaces (
  id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  version_clave integer not null check (version_clave between 1 and 32767),
  creado_en timestamptz not null default now(),
  -- Cambiada por otra: ya no abre y no vuelve.
  cambiado_por uuid,
  cambiado_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cambiado_por, unidad_id) references public.personal (id, unidad_id),
  check ((cambiado_en is null) = (cambiado_por is null))
);
create unique index atencion_enlaces_vigente on privado.atencion_enlaces (servicio_id, version_clave) where cambiado_en is null;
alter table privado.atencion_enlaces enable row level security;
alter table privado.atencion_enlaces force row level security;
revoke all on privado.atencion_enlaces from public, anon, authenticated, service_role;
comment on table privado.atencion_enlaces is 'La dirección fija del paciente, una por servicio y clave del servidor; abre hasta que el jefe la cambia. Solo la huella.';

-- ── El turno: uno abierto por afiliación y CURP ───────────────────────────────
drop index public.turnos_abierto_por_afiliacion;
create unique index turnos_abierto_por_afiliacion on public.turnos (jornada_id, nss, coalesce(curp, ''))
  where cerrado_en is null and nss is not null;
do $$
declare
  v text := pg_get_functiondef('app.tomar_turno(uuid, text, text, text, public.motivo_turno, public.canal_turno, boolean)'::regprocedure);
  v_antes constant text := 't.nss = v_nss and t.cerrado_en is null';
begin
  if position(v_antes in v) = 0 then
    raise exception 'app.tomar_turno ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, 't.nss = v_nss and t.curp is not distinct from v_curp and t.cerrado_en is null');
end $$;

-- Al cerrarse el turno de quien pasó, su caso queda atendido.
create function app.atencion_caso_atendido() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.atencion_casos c set atendido_en = new.cerrado_en
   where c.turno_id = new.id and c.servicio_id = new.servicio_id and c.atendido_en is null;
  return null;
end $$;
create trigger caso_atendido after update of cerrado_en on public.turnos for each row
  when (old.cerrado_en is null and new.cerrado_en is not null and new.llamado_en is not null)
  execute function app.atencion_caso_atendido();

-- ── En vivo ───────────────────────────────────────────────────────────────────
create trigger en_vivo after insert or update on public.atencion_casos for each row execute function app.en_vivo_avisar('-');
create trigger en_vivo after insert or update on public.atencion_personas for each row execute function app.en_vivo_avisar('-');
do $$
declare
  v text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  v_fin constant text := 'from public.turnos_jornadas x
      where x.servicio_id = v_servicio)';
  v_mas text;
begin
  if position(v_fin in v) = 0 then
    raise exception 'app.en_vivo_version ya no es la que se esperaba';
  end if;
  select string_agg(format(',
    (select count(*) || ''.'' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.%I x
      where x.servicio_id = v_servicio)', t), '' order by t) into v_mas
    from unnest(array['atencion_casos', 'atencion_personas']) t;
  execute replace(v, v_fin, v_fin || v_mas);
end $$;

-- ── La dirección del paciente ─────────────────────────────────────────────────
create function app.atencion_enlace_de(p_canal bytea) returns privado.atencion_enlaces
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.* from privado.atencion_enlaces e
    join public.servicios s on s.id = e.servicio_id and s.unidad_id = e.unidad_id and s.activo
   where e.token_hash = p_canal and e.cambiado_en is null
$$;

create function app.atencion_persona_de(p_canal bytea, p_persona uuid) returns public.atencion_personas
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.* from app.atencion_enlace_de(p_canal) e
    join public.atencion_personas p on p.servicio_id = e.servicio_id and p.unidad_id = e.unidad_id and p.id = p_persona
$$;

create function app.atencion_canal(p_canal bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e privado.atencion_enlaces := app.atencion_enlace_de(p_canal);
begin
  if e.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  return app.turnos_del_servicio(e.servicio_id) || jsonb_build_object(
    'estado', 'abierta', 'id', e.id, 'version_clave', e.version_clave,
    'hospital', (select u.nombre from public.unidades u where u.id = e.unidad_id),
    'servicio', (select s.nombre from public.servicios s where s.id = e.servicio_id and s.unidad_id = e.unidad_id));
end $$;

create function app.atencion_canal_de_la_tele(p_tele bytea, p_version integer, p_id uuid default null, p_hash bytea default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t privado.tele_enlaces;
  e privado.atencion_enlaces;
begin
  select x.* into t from privado.tele_enlaces x join public.servicios s on s.id = x.servicio_id and s.unidad_id = x.unidad_id and s.activo
   where x.token_hash = p_tele and x.cambiado_en is null;
  if t.id is null then
    return null;
  end if;
  select * into e from privado.atencion_enlaces x where x.servicio_id = t.servicio_id and x.version_clave = p_version and x.cambiado_en is null;
  if e.id is null and p_id is not null and length(p_hash) = 32 and p_version between 1 and 32767 then
    insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
    values (p_id, t.unidad_id, t.servicio_id, p_hash, p_version) on conflict (servicio_id, version_clave) where cambiado_en is null do nothing;
    select * into e from privado.atencion_enlaces x where x.servicio_id = t.servicio_id and x.version_clave = p_version and x.cambiado_en is null;
  end if;
  return case when e.id is not null then jsonb_build_object('id', e.id, 'version_clave', e.version_clave) end;
end $$;

-- La misma dirección, para el jefe: la mira, la crea o la cambia. Al cambiarla dejan de abrir todas las de antes.
create function app.fn_enlace_del_paciente(p_accion text, p_id uuid default null, p_hash bytea default null, p_version integer default null,
                                           p_visto uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  e privado.atencion_enlaces;
  v_choque boolean := false;
begin
  if coalesce(p_accion, '') not in ('leer', 'abrir', 'cambiar') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  -- De uno en uno por servicio: dos toques a la vez, una sola dirección.
  perform pg_advisory_xact_lock(hashtextextended('atencion_enlace:' || j.servicio_id, 0));
  select * into e from privado.atencion_enlaces x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.cambiado_en is null
   order by x.creado_en desc, x.id limit 1;
  v_choque := p_accion = 'cambiar' and e.id is distinct from p_visto;
  if (p_accion = 'abrir' and e.id is null) or (p_accion = 'cambiar' and not v_choque) then
    if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null or p_version not between 1 and 32767 then
      raise exception 'Enlace inválido' using errcode = '22023';
    end if;
    update privado.atencion_enlaces x set cambiado_en = now(), cambiado_por = j.id
     where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.cambiado_en is null;
    insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
    values (p_id, j.unidad_id, j.servicio_id, p_hash, p_version) returning * into e;
  end if;
  return jsonb_build_object(
           'hospital', (select u.nombre from public.unidades u where u.id = j.unidad_id),
           'servicio', (select s.nombre from public.servicios s where s.id = j.servicio_id and s.unidad_id = j.unidad_id),
           'enlace', case when e.id is not null then jsonb_build_object('id', e.id, 'version_clave', e.version_clave) end)
         || case when v_choque then '{"choque": true}'::jsonb else '{}' end;
end $$;
comment on function app.fn_enlace_del_paciente(text, uuid, bytea, integer, uuid) is
  'guardado: cambiar compara la dirección que se veía (p_visto) con la vigente; si ya es otra, no la toca.';

-- ── El paciente ───────────────────────────────────────────────────────────────
-- Cuenta una vez en esa clave y dice si todavía cabía. De la clave queda solo la huella, sin ids: así la borra la tarea diaria. Interna.
create function app.atencion_cabe(p_clave text, p_maximo integer, p_intervalo interval) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_clave constant text := 'atencion:' || encode(sha256(convert_to(p_clave, 'UTF8')), 'hex');
begin
  if app.cuenta_reciente(v_clave, p_intervalo) >= p_maximo then
    return false;
  end if;
  perform app.sumar_al_minuto(v_clave);
  return true;
end $$;

create function app.atencion_entrar(p_canal bytea, p_nombre text, p_nss text, p_curp text, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e privado.atencion_enlaces := app.atencion_enlace_de(p_canal);
  v_origen text := coalesce(app.origen_de_ip(case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end), 'sin_ip');
  v_nombre text := trim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_junto text := upper(regexp_replace(p_nss, '[\s-]', '', 'g'));
  -- «0000 00 0014 0F0000OR»: los 10 u 11 números y, si lo escribió, el agregado.
  v_agregado text := substring(v_junto from '^[0-9]{10,11}([1-6][MF][0-9]{4}(?:OR|ES|PE))$');
  v_nss text := app.nss_canonico(left(v_junto, length(v_junto) - coalesce(length(v_agregado), 0)));
  v_curp text := app.normalizar_curp(p_curp);
  -- En cualquier orden es la misma persona: «Luna María» y «María Luna».
  v_clave text := (select string_agg(x, ' ' order by x) from regexp_split_to_table(app.nombre_busqueda(v_nombre), '\s+') x);
  v_persona uuid;
begin
  if e.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if length(v_nombre) not between 5 and 120 or position(' ' in v_nombre) = 0 or v_nss is null or not coalesce(app.curp_valida(v_curp), false) then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_entrar:' || e.servicio_id || ':' || v_origen, 120, interval '10 minutes') then
    return '{"estado": "espera"}';
  end if;
  select p.id into v_persona from public.atencion_personas p
   where p.servicio_id = e.servicio_id and p.nss = v_nss and p.curp = v_curp and p.nombre_clave = v_clave;
  if v_persona is null then
    if not (app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss || ':' || v_origen, 6, interval '1 day')
            and app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss, 30, interval '1 day')) then
      return '{"estado": "espera"}';
    end if;
    insert into public.atencion_personas (unidad_id, servicio_id, nombre, nombre_clave, nss, agregado, curp)
    values (e.unidad_id, e.servicio_id, v_nombre, v_clave, v_nss, v_agregado, v_curp)
    on conflict (servicio_id, nss, curp, nombre_clave) do update set nombre = excluded.nombre returning id into v_persona;
  elsif v_agregado is not null then
    update public.atencion_personas p set agregado = v_agregado
     where p.id = v_persona and p.servicio_id = e.servicio_id and p.agregado is distinct from v_agregado;
  end if;
  return jsonb_build_object('persona', v_persona);
end $$;

-- Todo lo que lee el paciente: la lista completa de lo permitido.
create function app.atencion_inicio(p_canal bytea, p_persona uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v jsonb;
begin
  if p.id is null then
    return null;
  end if;
  v := app.turnos_del_servicio(p.servicio_id);
  return v || jsonb_build_object(
    'nombre', p.nombre, 'telefono', right(p.telefono, 4),
    'respuesta', (select jsonb_build_object('texto', c.respuesta, 'en', c.respondido_en) from public.atencion_casos c
                   where c.persona_id = p.id and c.servicio_id = p.servicio_id and c.respondido_en is not null
                   order by c.respondido_en desc limit 1),
    'turno', (select jsonb_build_object('numero', t.numero, 'quien', app.nombre_para_la_tele(t.nombre), 'pasa', t.llamado_en is not null,
                'antes', (select count(*) from public.turnos o where o.jornada_id = t.jornada_id and o.servicio_id = t.servicio_id
                             and o.cerrado_en is null and o.llamado_en is null and o.numero < t.numero))
                from public.turnos t join public.turnos_jornadas j on j.id = t.jornada_id and j.servicio_id = t.servicio_id
               where t.servicio_id = p.servicio_id and j.fecha = (v ->> 'hoy')::date and t.nss = p.nss and t.curp = p.curp and t.cerrado_en is null
                 and exists (select from public.atencion_casos c where c.turno_id = t.id and c.servicio_id = t.servicio_id and c.persona_id = p.id)));
end $$;

create function app.atencion_contacto(p_canal bytea, p_persona uuid, p_telefono text, p_correo text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_correo text := nullif(lower(trim(p_correo)), '');
begin
  if p.id is null then
    return null;
  end if;
  if coalesce(p_telefono, '') !~ '^[0-9]{10}$' or length(v_correo) > 120 or v_correo !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$' then
    raise exception 'Teléfono o correo no válido' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_contacto:' || p.id, 10, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  update public.atencion_personas x
     set telefono = p_telefono, correo = coalesce(v_correo, x.correo),
         telefono_antes = case when x.telefono <> p_telefono then x.telefono else x.telefono_antes end
   where x.id = p.id and x.servicio_id = p.servicio_id;
  return '{"estado": "listo"}';
end $$;

-- El turno en que va ese caso. Quien ya tenía uno abierto recibe el mismo, y ese ya enseña al jefe otro asunto: el caso se queda
-- entonces sin turno, a la vista en su lista. Interna.
create function app.atencion_turno_para(t public.turnos, p_persona uuid, p_motivo public.motivo_turno) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.id where not exists (select from public.atencion_casos c
                                 where c.turno_id = t.id and c.servicio_id = t.servicio_id and (c.persona_id, c.motivo) <> (p_persona, p_motivo))
$$;

create function app.atencion_escribir(p_canal bytea, p_persona uuid, p_motivo public.motivo_turno, p_texto text, p_con_turno boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_texto text := trim(p_texto);
  v_caso uuid;
  t public.turnos;
begin
  if p.id is null then
    return null;
  end if;
  if p_motivo is distinct from 'otro' or coalesce(length(v_texto), 0) not between 3 and 600 or p.telefono is null then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_escribir:' || p.id, 10, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  -- El que ya tenía abierto es el mismo: queda lo último que escribió.
  insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, texto)
  values (p.unidad_id, p.servicio_id, p.id, p_motivo, v_texto)
  on conflict (servicio_id, persona_id, motivo) where atendido_en is null and respondido_en is null
  do update set texto = excluded.texto, escrito_en = now()
  returning c.id into v_caso;
  if p_con_turno then
    begin
      t := app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, p_motivo, 'qr', false);
      update public.atencion_casos c set turno_id = app.atencion_turno_para(t, p.id, p_motivo) where c.id = v_caso and c.servicio_id = p.servicio_id;
    exception when sqlstate 'GT001' or sqlstate 'GT002' then
      t := null;
    end;
  end if;
  return jsonb_build_object('estado', 'listo', 'turno', t.numero);
end $$;

-- ── El jefe ───────────────────────────────────────────────────────────────────
create function app.atencion_caso_json(c public.atencion_casos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', c.id, 'motivo', c.motivo, 'texto', c.texto, 'escrito_en', c.escrito_en, 'respuesta', c.respuesta,
           'nombre', p.nombre, 'corto', app.nombre_para_la_tele(p.nombre), 'nss', p.nss, 'agregado', p.agregado, 'telefono', p.telefono, 'telefono_antes', p.telefono_antes, 'correo', p.correo,
           'antes', (select coalesce(jsonb_agg(jsonb_build_object('en', a.en, 'motivo', a.motivo, 'acuerdo', a.respuesta) order by a.en desc), '[]')
                       from (select coalesce(x.respondido_en, x.atendido_en) as en, x.motivo, x.respuesta from public.atencion_casos x
                              where x.persona_id = p.id and x.servicio_id = p.servicio_id and x.id <> c.id
                                and coalesce(x.respondido_en, x.atendido_en) is not null
                              order by 1 desc limit 5) a))
    from public.atencion_personas p where p.id = c.persona_id and p.servicio_id = c.servicio_id
$$;

create or replace function app.atencion_del_dia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v jsonb := app.turnos_del_servicio(j.servicio_id);
begin
  return v || jsonb_build_object(
    'aviso_min', (select (c.umbrales ->> 'turnos_aviso_inactividad_min')::integer from public.configuracion_servicio c
                   where c.servicio_id = j.servicio_id),
    'respuestas', (select c.atencion_respuestas from public.configuracion_servicio c where c.servicio_id = j.servicio_id),
    'dias', (select coalesce(jsonb_object_agg(x.fecha, x.cupo), '{}') from public.turnos_jornadas x
              where x.servicio_id = j.servicio_id and x.fecha >= (v ->> 'hoy')::date and x.cupo is not null),
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', t.id, 'numero', t.numero, 'nombre', t.nombre, 'corto', app.nombre_para_la_tele(t.nombre), 'motivo', t.motivo,
                   'fuera_de_cupo', t.fuera_de_cupo, 'tomado_en', t.tomado_en, 'llamado_en', t.llamado_en,
                   'caso', (select app.atencion_caso_json(c) from public.atencion_casos c
                             where c.turno_id = t.id and c.servicio_id = t.servicio_id order by c.creado_en desc limit 1)) order by t.numero), '[]')
                 from public.turnos t join public.turnos_jornadas x on x.id = t.jornada_id and x.servicio_id = t.servicio_id
                where t.servicio_id = j.servicio_id and x.fecha = (v ->> 'hoy')::date and t.cerrado_en is null),
    -- Sin contestar y sin turno de hoy: quien escribió desde su casa, o tuvo turno y ese día ya no pasó.
    'casa', (select coalesce(jsonb_agg(app.atencion_caso_json(c) order by c.escrito_en), '[]') from public.atencion_casos c
              where c.servicio_id = j.servicio_id and c.atendido_en is null and c.respondido_en is null
                and not exists (select from public.turnos t join public.turnos_jornadas x on x.id = t.jornada_id and x.servicio_id = t.servicio_id
                                 where t.id = c.turno_id and t.servicio_id = c.servicio_id and x.fecha = (v ->> 'hoy')::date and t.cerrado_en is null)));
end $$;

create function app.fn_contestar_caso(p_caso uuid, p_texto text, p_visto text default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_texto text := trim(p_texto);
  v_previo jsonb := app.guardado_repetido(p_clave, 'contestar_caso', jsonb_build_object('caso', p_caso, 'texto', v_texto, 'visto', p_visto));
  c public.atencion_casos;
begin
  if v_previo is not null then
    return v_previo;
  end if;
  if coalesce(length(v_texto), 0) not between 3 and 400 then
    raise exception 'La respuesta va de 3 a 400 letras' using errcode = '22023';
  end if;
  select * into c from public.atencion_casos x where x.id = p_caso and x.servicio_id = j.servicio_id for update;
  if c.id is null then
    raise exception 'Ese caso no existe' using errcode = 'P0002';
  end if;
  if c.respuesta is distinct from p_visto then
    return app.guardado_listo(p_clave, '{"choque": true}');
  end if;
  update public.atencion_casos x set respuesta = v_texto, respondido_en = now(), respondido_por = j.id
   where x.id = c.id and x.servicio_id = j.servicio_id;
  return app.guardado_listo(p_clave, '{"listo": true}');
end $$;
comment on function app.fn_contestar_caso(uuid, text, text, uuid) is
  'guardado: compara la respuesta que se veía (p_visto); si ya se contestó otra cosa, no la pisa. p_clave evita repetirla.';

create function app.fn_respuestas_de_atencion(p_respuestas jsonb, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'respuestas_de_atencion', jsonb_build_object('respuestas', p_respuestas, 'visto', p_visto));
  v_ahora jsonb;
  v_nuevo jsonb := jsonb_build_object('respuestas', p_respuestas);
  v_columnas constant jsonb := '{"respuestas": ["atencion_respuestas"]}';
begin
  if jsonb_typeof(p_respuestas) is distinct from 'array' or jsonb_array_length(p_respuestas) > 30
     or exists (select from jsonb_array_elements(p_respuestas) x
                 where jsonb_typeof(x) <> 'string' or x #>> '{}' <> trim(x #>> '{}') or length(x #>> '{}') not between 3 and 400) then
    raise exception 'Cada respuesta va de 3 a 400 letras' using errcode = '22023';
  end if;
  select jsonb_build_object('respuestas', c.atencion_respuestas) into v_ahora from public.configuracion_servicio c
   where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if v_previo is not null then
    perform app.revisar_repetido('public.configuracion_servicio', j.servicio_id, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.configuracion_servicio', j.servicio_id, p_visto, v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.configuracion_servicio c set atencion_respuestas = p_respuestas where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.atencion_caso_atendido(), app.atencion_enlace_de(bytea), app.atencion_persona_de(bytea, uuid), app.atencion_canal(bytea, text),
  app.atencion_canal_de_la_tele(bytea, integer, uuid, bytea), app.atencion_cabe(text, integer, interval),
  app.atencion_turno_para(public.turnos, uuid, public.motivo_turno),
  app.atencion_entrar(bytea, text, text, text, text), app.atencion_inicio(bytea, uuid), app.atencion_contacto(bytea, uuid, text, text),
  app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean), app.atencion_caso_json(public.atencion_casos),
  app.fn_contestar_caso(uuid, text, text, uuid), app.fn_respuestas_de_atencion(jsonb, jsonb, uuid),
  app.fn_enlace_del_paciente(text, uuid, bytea, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_contestar_caso(uuid, text, text, uuid), app.fn_respuestas_de_atencion(jsonb, jsonb, uuid),
  app.fn_enlace_del_paciente(text, uuid, bytea, integer, uuid) to authenticated;
grant execute on function app.atencion_canal(bytea, text), app.atencion_canal_de_la_tele(bytea, integer, uuid, bytea),
  app.atencion_entrar(bytea, text, text, text, text), app.atencion_inicio(bytea, uuid), app.atencion_contacto(bytea, uuid, text, text),
  app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean) to service_role;
