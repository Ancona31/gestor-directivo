-- 0330 · Entrega clínica (entrevista del 2 dic, puntos 10–12; docs/decisiones/
-- 2026-12-02-entrevista-mesa-de-mejora.md). Sobre 0219–0255.
--
--  10. Graves primero, «qué vigilar» opcional y «Recibido» de la guardia que entra. La cierra la
--      guardia que entrega (o la que recibe si nadie de la que entrega estuvo, 0219: sin cambio).
--  11. Dentro del horario la ven todos en lectura; solo cierra la guardia que entrega (sin cambio).
--  12. Se bloquea TAMBIÉN en la base el cierre fuera del horario: antes de las 05:00 (hora local de
--      la unidad del servicio) del día del relevo. Lo de después del corte ya lo rechazaba 0219.
--
-- 1. app.inicio_entrega(servicio, corte): las 05:00 del día del relevo en la zona de la unidad
--    del servicio (app.zona_horaria_servicio, como app.limite_entrega). Único punto de lectura.
-- 2. public.entrega_vigilar: «qué vigilar» de un paciente en la entrega de un relevo (sugerencias
--    de un toque + texto libre). Una fila por (servicio, relevo, estancia); se guarda al tocar
--    (no se pierde si se cierra la pantalla) y se congela al cerrar la entrega. Solo la escribe
--    app.fn_guardar_vigilar, con la misma regla que «Entregar guardia» (app.estado_entrega →
--    puedo_cerrar): la guardia que cierra, dentro del horario y antes de cerrarla. Nunca obligatorio.
-- 3. public.acuses_entrega: «Recibido» de la guardia que entra. Un acuse por entrega, solo
--    inserción (inmutable). Lo da un residente de la guardia que recibe, con la entrega ya cerrada y
--    mientras sea la del relevo de ahora (hasta las 19:00 del día del corte); no bloquea el cierre.
--    Si la cerró la propia guardia que recibe (0219, nadie de la que entrega estuvo), el cierre
--    deja el acuse a nombre de quien cerró (automático = true).
-- 4. app.entrega_guardia_json agrega «recibida» ({por, en, automatico} o null) y «vigilar» (cuántos
--    pacientes llevan qué vigilar). app.estado_entrega agrega inicio, antes_de_hora y puedo_recibir;
--    puedo_cerrar exige además la ventana.
-- 5. app.fn_entregar_guardia (misma firma): rechaza antes de las 05:00 (P0001, pista antes_de_hora).
-- 6. app.entrega_de_guardia: sección «graves» al principio con TODOS los pacientes graves del
--    servicio (aunque no caigan en otra sección). Un paciente no se repite: el grave sale solo en
--    graves, con lo de las otras secciones donde estaría (cirugía de la guardia, salidas,
--    laboratorios) y la lista «tambien». Cada paciente trae su «vigilar» del relevo de ahora. El
--    día de la guardia sale de app.fecha_local con la zona de la unidad (no app.fecha_merida).
--
-- El servicio y la persona salen SIEMPRE de la sesión; los ids que llegan (estancia, entrega) se
-- buscan dentro de ese servicio.

-- ── 1. Inicio de la ventana ────────────────────────────────────────────────────
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p_corte + time '05:00') at time zone coalesce(app.zona_horaria_servicio(p_servicio), 'UTC')
$$;
revoke all on function app.inicio_entrega(uuid, date) from public, anon, authenticated, service_role;
comment on function app.inicio_entrega(uuid, date) is
  'Desde cuándo se puede cerrar la entrega del relevo de las 07:00 del día corte: las 05:00 locales de la unidad (0330).';

-- Llave compuesta para los acuses (id con su servicio).
do $$
begin
  if not exists (select from pg_constraint where conname = 'entregas_guardia_id_servicio') then
    alter table public.entregas_guardia
      add constraint entregas_guardia_id_servicio unique (id, servicio_id);
  end if;
end $$;

-- ── 2. Qué vigilar ─────────────────────────────────────────────────────────────
create table public.entrega_vigilar (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  -- Día del corte de las 07:00 del relevo (como entregas_guardia.relevo).
  relevo date not null,
  estancia_id uuid not null,
  etiquetas text[] not null default '{}'
    check (cardinality(etiquetas) <= 8 and char_length(array_to_string(etiquetas, '|')) <= 400),
  texto text check (texto is null or char_length(texto) between 1 and 280),
  escrito_por uuid not null,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (servicio_id, relevo, estancia_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (escrito_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.entrega_vigilar is
  '«Qué vigilar» de un paciente en la entrega de un relevo (0330). Opcional. La escribe app.fn_guardar_vigilar; se congela al cerrar la entrega.';
create index entrega_vigilar_estancia on public.entrega_vigilar (estancia_id);

create trigger tocar before update on public.entrega_vigilar
  for each row execute function app.tocar_fila();

-- La fila no cambia de servicio, relevo ni paciente.
create or replace function app.entrega_vigilar_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.relevo, new.estancia_id)
     is distinct from (old.unidad_id, old.servicio_id, old.relevo, old.estancia_id) then
    raise exception 'Lo que vigilar no cambia de servicio, relevo ni paciente' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.entrega_vigilar_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.entrega_vigilar
  for each row execute function app.entrega_vigilar_fija();
create trigger sin_borrar before delete on public.entrega_vigilar
  for each row execute function app.impedir_cambios();

alter table public.entrega_vigilar enable row level security;
alter table public.entrega_vigilar force row level security;
revoke all on public.entrega_vigilar from public, anon, authenticated, service_role;
grant select on public.entrega_vigilar to authenticated;
-- Como las entregas: jefe y personal de su servicio (todos leen la entrega).
create policy entrega_vigilar_leer on public.entrega_vigilar for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.entrega_vigilar', '{version}');

-- ── 3. Acuse «Recibido» ────────────────────────────────────────────────────────
create table public.acuses_entrega (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  entrega_id uuid not null,
  recibio_por uuid not null,
  recibido_en timestamptz not null default now(),
  -- true: la cerró alguien de la guardia que recibía (0219); su cierre es el acuse.
  automatico boolean not null default false,
  unique (servicio_id, entrega_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (entrega_id, servicio_id) references public.entregas_guardia (id, servicio_id),
  foreign key (recibio_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.acuses_entrega is
  '«Recibido» de la guardia que entra (0330): quién y cuándo. Uno por entrega; solo inserción con app.fn_acusar_entrega. No bloquea el cierre.';

create trigger inmutable before update or delete on public.acuses_entrega
  for each row execute function app.impedir_cambios();

alter table public.acuses_entrega enable row level security;
alter table public.acuses_entrega force row level security;
revoke all on public.acuses_entrega from public, anon, authenticated, service_role;
grant select on public.acuses_entrega to authenticated;
create policy acuses_entrega_leer on public.acuses_entrega for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.acuses_entrega');

-- ── 4. Lo que se dice de una entrega cerrada ───────────────────────────────────
create or replace function app.entrega_guardia_json(e public.entregas_guardia) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', e.id,
    'entregada_en', e.entregada_en,
    'pacientes', e.pacientes,
    'relevo', e.relevo,
    'guardia_entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                          from public.guardias g
                         where g.id = e.guardia_entrega_id and g.servicio_id = e.servicio_id),
    'guardia_recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                         from public.guardias g
                        where g.id = e.guardia_recibe_id and g.servicio_id = e.servicio_id),
    'cierre_fuera_del_relevo', e.cierre_fuera_del_relevo,
    'cerro_quien_recibe', e.cerro_quien_recibe,
    'recibida', (select jsonb_build_object('por', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo),
                                           'en', a.recibido_en, 'automatico', a.automatico)
                   from public.acuses_entrega a
                   join public.personal p on p.id = a.recibio_por and p.servicio_id = a.servicio_id
                  where a.entrega_id = e.id and a.servicio_id = e.servicio_id),
    'vigilar', (select count(*) from public.entrega_vigilar v
                 where v.servicio_id = e.servicio_id and v.relevo = e.relevo
                   and (cardinality(v.etiquetas) > 0 or v.texto is not null)))
$$;
revoke all on function app.entrega_guardia_json(public.entregas_guardia)
  from public, anon, authenticated, service_role;

-- ── 5. Cerrar la entrega (misma firma que 0219; agrega el horario y el acuse automático) ───
create or replace function app.fn_entregar_guardia(
  p_clave_idempotencia uuid, p_pacientes integer default 0, p_secciones jsonb default '{}',
  p_entrega uuid default null, p_recibe uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_zona text;
  v_relevo record;
  v_nombre text;
  v_nombre_recibe text;
  v_de_entrega boolean;
  v_recibe_cierra boolean := false;
  v_previa public.entregas_guardia;
  r public.entregas_guardia;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la entrega' using errcode = '22023';
  end if;
  -- Doble toque o reintento: la misma entrega.
  select * into r from public.entregas_guardia
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return app.entrega_guardia_json(r);
  end if;
  -- Solo residentes (ni el jefe, ni los médicos de base, ni la computadora del piso sin nombre).
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = v_servicio and p.tipo = 'residente' and p.activo) then
    raise exception 'La entrega la cierran los residentes de la guardia'
      using errcode = '42501', hint = 'solo_residentes';
  end if;
  if jsonb_typeof(coalesce(p_secciones, '{}'::jsonb)) <> 'object' then
    raise exception 'Secciones inválidas' using errcode = '22023';
  end if;
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  if v_relevo.entrega is null or v_relevo.recibe is null then
    raise exception 'Faltan las guardias del servicio: el jefe las configura en Configuración › Guardias'
      using errcode = 'P0001', hint = 'sin_guardias';
  end if;
  select g.nombre into v_nombre from public.guardias g
   where g.id = v_relevo.entrega and g.servicio_id = v_servicio;
  select g.nombre into v_nombre_recibe from public.guardias g
   where g.id = v_relevo.recibe and g.servicio_id = v_servicio;
  if (p_entrega is not null and p_entrega is distinct from v_relevo.entrega)
     or (p_recibe is not null and p_recibe is distinct from v_relevo.recibe) then
    raise exception 'Cambió el relevo: ahora entrega la Guardia % a la Guardia %', v_nombre, v_nombre_recibe
      using errcode = 'P0001', hint = 'relevo_cambio';
  end if;
  -- Quién: la guardia que entrega (pertenencia vigente al cerrar, 0187); si nadie de ella estuvo
  -- presente, también la que recibe (y queda anotado).
  v_de_entrega := app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, v_relevo.corte - 1);
  if not v_de_entrega then
    if app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) = 'recibe'
       and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.recibe, v_relevo.corte) then
      v_recibe_cierra := true;
    elsif app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) = 'recibe' then
      raise exception 'Nadie de la Guardia % estuvo: la cierra la Guardia %', v_nombre, v_nombre_recibe
        using errcode = '42501', hint = 'otra_guardia';
    else
      raise exception 'La entrega la cierra la Guardia %', v_nombre
        using errcode = '42501', hint = 'otra_guardia';
    end if;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  -- Una sola por relevo.
  v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  if v_previa.id is not null then
    raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
      using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  -- Horario (0330): desde las 05:00 del día del relevo…
  if v_ahora < app.inicio_entrega(v_servicio, v_relevo.corte) then
    raise exception 'La entrega se cierra de las 05:00 a las %; todavía no es hora',
      to_char(app.hora_corte_entrega(v_servicio), 'HH24:MI')
      using errcode = 'P0001', hint = 'antes_de_hora';
  end if;
  -- …hasta la hora de corte (0219).
  if v_ahora > app.limite_entrega(v_servicio, v_relevo.corte) then
    raise exception 'La entrega de las 07:00 se podía cerrar hasta las %; queda como no entregada',
      to_char(app.hora_corte_entrega(v_servicio), 'HH24:MI')
      using errcode = 'P0001', hint = 'fuera_de_hora';
  end if;
  begin
    insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                         entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                         cierre_fuera_del_relevo, relevo, cerro_quien_recibe)
    select s.unidad_id, s.id, p_clave_idempotencia, app.guardia_desde(), v_yo, auth.uid(), null,
           greatest(coalesce(p_pacientes, 0), 0), coalesce(p_secciones, '{}'::jsonb), v_ahora, false,
           v_relevo.corte, v_recibe_cierra
      from public.servicios s where s.id = v_servicio
    returning * into r;
  exception when unique_violation then
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if r.id is null then
      v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
      raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
        using errcode = 'P0001', hint = 'ya_entregada';
    end if;
    return app.entrega_guardia_json(r);
  end;
  -- La cerró la guardia que recibe: su cierre es el acuse.
  if v_recibe_cierra then
    insert into public.acuses_entrega (unidad_id, servicio_id, entrega_id, recibio_por, recibido_en, automatico)
    values (r.unidad_id, r.servicio_id, r.id, v_yo, r.entregada_en, true)
    on conflict (servicio_id, entrega_id) do nothing;
  end if;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid) to authenticated;

-- ── 6. Estado de la entrega de ahora ───────────────────────────────────────────
create or replace function app.estado_entrega() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
  v_relevo record;
  v_yo uuid;
  v_inicio timestamptz;
  v_limite timestamptz;
  v_cierra text;
  v_puedo boolean;
  v_recibir boolean := false;
  r public.entregas_guardia;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  r := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  v_inicio := app.inicio_entrega(v_servicio, v_relevo.corte);
  v_limite := app.limite_entrega(v_servicio, v_relevo.corte);
  v_cierra := case when v_relevo.entrega is not null
                   then app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) end;
  -- La misma regla que exige app.fn_entregar_guardia.
  v_puedo := r.id is null and v_ahora >= v_inicio and v_ahora <= v_limite
             and v_relevo.recibe is not null and v_relevo.entrega is not null
             and (app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, v_relevo.corte - 1)
                  or (v_cierra = 'recibe'
                      and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.recibe, v_relevo.corte)));
  -- La misma regla que exige app.fn_acusar_entrega.
  if r.id is not null and r.relevo = v_relevo.corte
     and not exists (select from public.acuses_entrega a
                      where a.entrega_id = r.id and a.servicio_id = v_servicio) then
    v_recibir := app.es_de_la_guardia(v_servicio, v_yo, r.guardia_recibe_id, r.relevo);
  end if;
  return jsonb_build_object(
    'corte', v_relevo.corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = v_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = v_relevo.recibe and g.servicio_id = v_servicio),
    'inicio', v_inicio,
    'limite', v_limite,
    'antes_de_hora', r.id is null and v_ahora < v_inicio,
    'vencida', r.id is null and v_ahora > v_limite,
    'cierra', v_cierra,
    'puedo_cerrar', coalesce(v_puedo, false),
    'puedo_recibir', coalesce(v_recibir, false),
    'cerrada', case when r.id is not null then app.entrega_guardia_json(r) end);
end $$;
revoke all on function app.estado_entrega() from public, anon, authenticated, service_role;
grant execute on function app.estado_entrega() to authenticated;

-- ── 7. «Recibido» ──────────────────────────────────────────────────────────────
create or replace function app.fn_acusar_entrega(p_entrega uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_corte date;
  v_nombre text;
  r public.entregas_guardia;
begin
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = v_servicio and p.tipo = 'residente' and p.activo) then
    raise exception 'El acuse lo da un residente de la guardia que recibe'
      using errcode = '42501', hint = 'solo_residentes';
  end if;
  select * into r from public.entregas_guardia e
   where e.id = p_entrega and e.servicio_id = v_servicio;
  if r.id is null then
    raise exception 'Entrega no encontrada' using errcode = 'P0002';
  end if;
  -- Solo la guardia que recibe (pertenencia en su día de guardia: el del corte).
  if r.relevo is null or not app.es_de_la_guardia(v_servicio, v_yo, r.guardia_recibe_id, r.relevo) then
    select g.nombre into v_nombre from public.guardias g
     where g.id = r.guardia_recibe_id and g.servicio_id = v_servicio;
    raise exception 'El acuse lo da la Guardia %', coalesce(v_nombre, 'que recibe')
      using errcode = '42501', hint = 'otra_guardia';
  end if;
  -- Ya tiene acuse: el mismo (doble toque, o alguien más de la guardia ya lo dio).
  if exists (select from public.acuses_entrega a where a.entrega_id = r.id and a.servicio_id = v_servicio) then
    return app.entrega_guardia_json(r);
  end if;
  -- Hasta que termina el relevo (las 19:00 del día del corte).
  select x.corte into v_corte from app.relevo_de_entrega(v_servicio, now()) x;
  if r.relevo is distinct from v_corte then
    raise exception 'Esa entrega es de un relevo anterior: ya no se acusa'
      using errcode = 'P0001', hint = 'otro_relevo';
  end if;
  insert into public.acuses_entrega (unidad_id, servicio_id, entrega_id, recibio_por)
  values (r.unidad_id, v_servicio, r.id, v_yo)
  on conflict (servicio_id, entrega_id) do nothing;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_acusar_entrega(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_acusar_entrega(uuid) to authenticated;

-- ── 8. «Qué vigilar» ───────────────────────────────────────────────────────────
create or replace function app.fn_guardar_vigilar(p_estancia uuid, p_etiquetas text[], p_texto text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_estado jsonb;
  v_corte date;
  v_etiquetas text[];
  v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
  f public.entrega_vigilar;
begin
  v_estado := app.estado_entrega();
  if v_estado -> 'cerrada' is not null and jsonb_typeof(v_estado -> 'cerrada') = 'object' then
    raise exception 'La entrega ya se cerró: lo que vigilar quedó como estaba'
      using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  if not coalesce((v_estado ->> 'puedo_cerrar')::boolean, false) then
    if coalesce((v_estado ->> 'antes_de_hora')::boolean, false)
       or coalesce((v_estado ->> 'vencida')::boolean, false) then
      raise exception 'Fuera del horario de la entrega: no se anota qué vigilar'
        using errcode = 'P0001', hint = 'fuera_de_hora';
    end if;
    raise exception 'Qué vigilar lo anota la guardia que entrega'
      using errcode = '42501', hint = 'otra_guardia';
  end if;
  v_corte := (v_estado ->> 'corte')::date;
  perform from public.estancias e
   where e.id = p_estancia and e.servicio_id = v_servicio and e.egreso_en is null;
  if not found then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(x order by o), '{}') into v_etiquetas
    from (select distinct on (lower(btrim(t))) btrim(t) as x, o
            from unnest(coalesce(p_etiquetas, '{}')) with ordinality u (t, o)
           where btrim(coalesce(t, '')) <> ''
           order by lower(btrim(t)), o) d;
  if cardinality(v_etiquetas) > 8
     or exists (select from unnest(v_etiquetas) t where char_length(t) > 40) then
    raise exception 'Hasta 8 sugerencias de 40 letras' using errcode = '22023';
  end if;
  if char_length(v_texto) > 280 then
    raise exception 'Lo que vigilar cabe en 280 letras' using errcode = '22023';
  end if;
  insert into public.entrega_vigilar as v (unidad_id, servicio_id, relevo, estancia_id, etiquetas, texto, escrito_por)
  select s.unidad_id, s.id, v_corte, p_estancia, v_etiquetas, v_texto, v_yo
    from public.servicios s where s.id = v_servicio
  on conflict (servicio_id, relevo, estancia_id) do update
     set etiquetas = excluded.etiquetas, texto = excluded.texto, escrito_por = excluded.escrito_por
   where (v.etiquetas, v.texto) is distinct from (excluded.etiquetas, excluded.texto)
  returning * into f;
  if f.id is null then
    select * into f from public.entrega_vigilar x
     where x.servicio_id = v_servicio and x.relevo = v_corte and x.estancia_id = p_estancia;
  end if;
  return jsonb_build_object(
    'estancia_id', f.estancia_id, 'etiquetas', to_jsonb(f.etiquetas), 'texto', f.texto,
    'por', (select p.nombre_completo from public.personal p
             where p.id = f.escrito_por and p.servicio_id = v_servicio),
    'en', f.actualizado_en);
end $$;
revoke all on function app.fn_guardar_vigilar(uuid, text[], text) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_vigilar(uuid, text[], text) to authenticated;

-- Lo que vigilar del relevo de ahora, por estancia ({estancia_id: {etiquetas, texto, por, en}}),
-- solo lo que dice algo. Para la lectura de la entrega (que corre con la sesión de quien mira).
create or replace function app.vigilar_del_relevo() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_corte date;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '{}'::jsonb;
  end if;
  select x.corte into v_corte from app.relevo_de_entrega(v_servicio, now()) x;
  return coalesce((
    select jsonb_object_agg(v.estancia_id::text, jsonb_build_object(
             'etiquetas', to_jsonb(v.etiquetas), 'texto', v.texto,
             'por', (select p.nombre_completo from public.personal p
                      where p.id = v.escrito_por and p.servicio_id = v.servicio_id),
             'en', v.actualizado_en))
      from public.entrega_vigilar v
     where v.servicio_id = v_servicio and v.relevo = v_corte
       and (cardinality(v.etiquetas) > 0 or v.texto is not null)), '{}'::jsonb);
end $$;
revoke all on function app.vigilar_del_relevo() from public, anon, authenticated, service_role;
grant execute on function app.vigilar_del_relevo() to authenticated;

-- ── 9. La entrega: graves primero, sin repetir, con qué vigilar ─────────────────
create or replace function app.entrega_de_guardia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), vig as (
  select app.vigilar_del_relevo() as m
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
), graves as materialized (
  -- Todos los graves del servicio, caigan o no en otra sección (entrevista del 2 dic, punto 10).
  select e.* from act e where e.grave
), ingresos as materialized (
  select e.* from act e
   where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), posoperados as materialized (
  select e.id, c.entrada_quirofano, jsonb_build_object('cirugia_guardia', jsonb_build_object(
           'cirugia_id', c.id,
           'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                     (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                     c.procedimiento_planeado_texto),
           'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
           'paciente_estable', c.paciente_estable,
           'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por))) as extra
    from public.cirugias c join act e on e.id = c.estancia_id
   where c.estado = 'realizada'
     and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
     and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g)
), altas as materialized (
  select e.* from act e
   where e.estado = 'listo_para_alta' or (e.estado = 'prealta' and e.prealta_hasta <= now())
), prealtas as materialized (
  select e.* from act e where e.estado = 'prealta' and e.prealta_hasta > now()
), detenidos as materialized (
  select e.* from act e where e.estado = 'alta_demorada' or e.envio_tercer_nivel
), fuera as materialized (
  select e.id, e.cama, e.ingreso_en, fa.salio_en, fg.lista
    from act e
    left join lateral (
      select x.salio_en from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre is null) fa on true
    cross join lateral (
      select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
             count(*) as n
        from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre = 'regreso'
         and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
   where fa.salio_en is not null or fg.n > 0
), laboratorios as materialized (
  select e.id, e.cama, e.ingreso_en, lg.lista
    from act e
    cross join lateral (
      select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
        from public.laboratorios_personalizados l
       where l.estancia_id = e.id and l.anulado_en is null
         and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
         and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
   where lg.lista is not null
), filas as materialized (
  select f.estancia_id,
         f.fila || jsonb_build_object('vigilar', (select m from vig) -> f.estancia_id::text) as fila
    from app.censo_filas(array(select id from graves union select id from ingresos
                               union select id from posoperados
                               union select id from altas union select id from prealtas
                               union select id from detenidos union select id from fuera
                               union select id from laboratorios)) f
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_local(desde, app.zona_horaria_sesion()),
                                        'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'secciones', jsonb_build_array(
    jsonb_build_object('clave', 'graves', 'titulo', 'Graves', 'pacientes', coalesce((
      select jsonb_agg(
               (select f.fila from filas f where f.estancia_id = e.id)
               || coalesce((select p.extra from posoperados p where p.id = e.id
                             order by p.entrada_quirofano desc nulls last limit 1), '{}'::jsonb)
               || coalesce((select jsonb_build_object('salidas_guardia', x.lista) from fuera x where x.id = e.id), '{}'::jsonb)
               || coalesce((select jsonb_build_object('laboratorios_guardia', x.lista) from laboratorios x where x.id = e.id), '{}'::jsonb)
               || jsonb_build_object('tambien', to_jsonb(array_remove(array[
                    case when exists (select from ingresos x where x.id = e.id) then 'ingresos' end,
                    case when exists (select from posoperados x where x.id = e.id) then 'posoperados' end,
                    case when exists (select from altas x where x.id = e.id) then 'altas' end,
                    case when exists (select from prealtas x where x.id = e.id) then 'prealtas' end,
                    case when exists (select from detenidos x where x.id = e.id) then 'detenidos' end,
                    case when exists (select from fuera x where x.id = e.id) then 'fuera' end,
                    case when exists (select from laboratorios x where x.id = e.id) then 'laboratorios' end
                  ], null)))
               order by e.cama nulls last, e.ingreso_en)
        from graves e), '[]'::jsonb)),
    jsonb_build_object('clave', 'ingresos', 'titulo', 'Ingresos de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.ingreso_en)
        from ingresos e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || e.extra order by e.entrada_quirofano)
        from posoperados e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from altas e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.prealta_hasta)
        from prealtas e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from detenidos e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('salidas_guardia', e.lista)
                       order by e.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from fuera e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('laboratorios_guardia', e.lista)
                       order by e.cama nulls last, e.ingreso_en)
        from laboratorios e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)))
)
$$;
