-- 0467 · Cierre del flujo de valoraciones (entregas 5, 6 y 7 de
-- docs/propuestas/flujo-valoraciones-preoperatorias.md; mandan las respuestas de Ángel en
-- docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md): el modelo y las reglas.
--
--  1. public.valoracion_decisiones: lo que el hilo no puede decidir solo y alguien decide, una fila
--     por pregunta abierta. Nace SOLA (disparadores) y se contesta una vez:
--       · no_candidato  El valorador dijo «No es candidato a cirugía» (una vuelta con
--                       siguiente = no_candidato). Solo la jefatura decide: se va sin operarse
--                       (manejo conservador, candado existente), pedir otra opinión (la valoración
--                       pasa a otro servicio que la da) o se opera aceptando el riesgo (nota
--                       obligatoria; entra como urgencia: no pide valoración ni laboratorios).
--       · no_se_pudo    Un pendiente que pidió la valoración se cerró «Ya no aplica» (no se pudo:
--                       no hay ecocardiograma en la unidad…). La madre no avanza como si nada:
--                       pedirlo de otra forma (4-30-8 a otra unidad), pedir la revaloración así,
--                       o que decida el jefe (entonces solo él la contesta).
--     Con unidad y servicio obligatorios, llaves compuestas, RLS forzado por app.servicio_id(), sin
--     escritura directa ni delete. `tras_orden` ata la pregunta a la vuelta en que nació: si la
--     valoración da otra vuelta, la pregunta vieja deja de contar (sin depender de la hora).
--  2. Reglas del hilo (0462) que cambian:
--       · app.hilo_linaje: la madre reabierta en cadena (deshacer «se va sin operarse», anular un
--         apto) conserva sus respuestas: se buscan en su linaje.
--       · app.hilo_dueno: «Pedir otra opinión» también cambia de dueño (después de su vuelta).
--       · app.hilo_fase: jefatura solo mientras la jefatura no decide; fase nueva no_se_pudo;
--         «Pedir revaloración» a un toque (datos.revaloracion) nace en revalorar.
--       · app.hilo_pelota: la de no_se_pudo es del residente (o de la jefatura si se le pasó).
--  3. app.urgencia_de(estancia): la decisión «Se opera aceptando el riesgo» vigente. Con ella el
--     semáforo es verde (sin pedir valoración ni laboratorios: solo en ese caso) y lleva la urgencia
--     para la leyenda; el grave sigue rojo. Programar nace listo, sin tocar Quirófano.
--  4. app.no_apto_vigente(estancia): «En evolución · no apto» (lo deduce la app) también puede
--     actualizarse cada día; y de ahí «Ya está en condiciones de revalorar».

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
create table public.valoracion_decisiones (
  id uuid primary key default gen_random_uuid(),
  orden bigint generated always as identity,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  tipo public.tipo_valoracion not null,
  madre_id uuid not null,
  sobre text not null check (sobre in ('no_candidato', 'no_se_pudo')),
  -- no_candidato: la vuelta que lo dijo. no_se_pudo: el pendiente que no se pudo.
  vuelta_id uuid,
  hijo_id uuid,
  -- Orden de la última vuelta de la madre cuando nació la pregunta (0: ninguna).
  tras_orden bigint not null default 0,
  -- no_se_pudo: «Que decida el jefe». no_candidato: siempre es de la jefatura.
  a_jefatura boolean not null default false,
  --   no_candidato: se_va_sin_operarse · otra_opinion · se_opera_con_riesgo
  --   no_se_pudo:   otra_forma · revalorar_asi
  decision text check (decision in ('se_va_sin_operarse', 'otra_opinion', 'se_opera_con_riesgo', 'otra_forma',
                                    'revalorar_asi')),
  nota text check (nota is null or length(trim(nota)) between 1 and 500),
  pasa_a text check (pasa_a is null or pasa_a in ('Medicina interna', 'Cardiología', 'Anestesiología')),
  decidida_en timestamptz,
  decidida_por uuid,
  a_jefatura_en timestamptz,
  a_jefatura_por uuid,
  clave_idempotencia uuid,
  creado_en timestamptz not null default now(),
  anulada_en timestamptz,
  anulada_por uuid,
  anulada_motivo text check (anulada_motivo is null or length(trim(anulada_motivo)) between 1 and 300),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (madre_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (hijo_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (vuelta_id, servicio_id) references public.valoracion_vueltas (id, servicio_id),
  foreign key (decidida_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (a_jefatura_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (anulada_por, servicio_id) references public.personal (id, servicio_id),
  constraint valoracion_decisiones_id_servicio unique (id, servicio_id),
  check ((sobre = 'no_candidato') = (vuelta_id is not null)),
  check ((sobre = 'no_se_pudo') = (hijo_id is not null)),
  check (decision is null
         or (sobre = 'no_candidato' and decision in ('se_va_sin_operarse', 'otra_opinion', 'se_opera_con_riesgo'))
         or (sobre = 'no_se_pudo' and decision in ('otra_forma', 'revalorar_asi'))),
  check ((decision is null) = (decidida_en is null) and (decidida_en is null) = (decidida_por is null)),
  check ((decision = 'otra_opinion') = (pasa_a is not null)),
  check (decision is distinct from 'se_opera_con_riesgo' or nota is not null),
  check (tipo = 'vpo' or pasa_a is null or pasa_a = 'Anestesiología'),
  check (tipo = 'vpa' or pasa_a is null or pasa_a in ('Medicina interna', 'Cardiología')),
  check ((a_jefatura_en is null) = (a_jefatura_por is null)),
  check (sobre = 'no_candidato' or a_jefatura = (a_jefatura_en is not null)),
  check ((anulada_en is null) = (anulada_por is null) or (anulada_en is not null and anulada_por is null)),
  check (anulada_motivo is null or anulada_en is not null)
);
comment on table public.valoracion_decisiones is
  'Lo que el hilo de una valoración no decide solo (0467): «No es candidato a cirugía» (jefatura) y «No se pudo» un pedido. Nace sola, se decide una vez; deshacer la anula y nace otra.';
-- Una pregunta viva por vuelta (no candidato) y por pedido (no se pudo).
create unique index valoracion_decisiones_vuelta on public.valoracion_decisiones (servicio_id, vuelta_id)
  where vuelta_id is not null and anulada_en is null;
create unique index valoracion_decisiones_hijo on public.valoracion_decisiones (servicio_id, madre_id, hijo_id)
  where hijo_id is not null and anulada_en is null;
create unique index valoracion_decisiones_clave on public.valoracion_decisiones (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index valoracion_decisiones_madre on public.valoracion_decisiones (madre_id) where anulada_en is null;
create index valoracion_decisiones_estancia on public.valoracion_decisiones (estancia_id) where anulada_en is null;

create trigger tocar before update on public.valoracion_decisiones
  for each row execute function app.tocar_fila();

-- Fija: solo se pasa a la jefatura (una vez), se decide (una vez) o se anula (una vez).
create or replace function app.valoracion_decision_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  libres constant text[] := array['a_jefatura', 'a_jefatura_en', 'a_jefatura_por', 'decision', 'nota', 'pasa_a',
                                  'decidida_en', 'decidida_por', 'clave_idempotencia', 'anulada_en', 'anulada_por',
                                  'anulada_motivo', 'version', 'actualizado_en'];
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres)
     or old.anulada_en is not null
     or (old.decidida_en is not null and (new.decision, new.nota, new.pasa_a, new.decidida_en, new.decidida_por,
                                          new.clave_idempotencia)
                                         is distinct from (old.decision, old.nota, old.pasa_a, old.decidida_en,
                                                           old.decidida_por, old.clave_idempotencia))
     or (old.a_jefatura and not new.a_jefatura)
     or (old.a_jefatura_en is not null and new.a_jefatura_en is distinct from old.a_jefatura_en) then
    raise exception 'Lo decidido en una valoración no se edita' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.valoracion_decision_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.valoracion_decisiones
  for each row execute function app.valoracion_decision_fija();
-- Todo del mismo paciente (la función de 0461 revisa madre, nodo e hijos).
create or replace function app.valoracion_decision_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from public.pendientes m
                  where m.id = new.madre_id and m.servicio_id = new.servicio_id and m.estancia_id = new.estancia_id
                    and m.tipo::text = new.tipo::text) then
    raise exception 'La madre no es la valoración de ese paciente' using errcode = '23503';
  end if;
  if new.hijo_id is not null and not exists (select from public.pendientes x
                                              where x.id = new.hijo_id and x.servicio_id = new.servicio_id
                                                and x.estancia_id = new.estancia_id) then
    raise exception 'El pendiente es de otro paciente' using errcode = '23503';
  end if;
  if new.vuelta_id is not null and not exists (select from public.valoracion_vueltas v
                                                where v.id = new.vuelta_id and v.servicio_id = new.servicio_id
                                                  and v.estancia_id = new.estancia_id
                                                  and v.siguiente = 'no_candidato') then
    raise exception 'La vuelta no es un «No es candidato» de ese paciente' using errcode = '23503';
  end if;
  return new;
end $$;
revoke all on function app.valoracion_decision_coherente() from public, anon, authenticated, service_role;
create trigger coherente before insert on public.valoracion_decisiones
  for each row execute function app.valoracion_decision_coherente();

alter table public.valoracion_decisiones enable row level security;
alter table public.valoracion_decisiones force row level security;
revoke all on public.valoracion_decisiones from anon, authenticated, service_role;
grant select on public.valoracion_decisiones to authenticated;
create policy valoracion_decisiones_leer on public.valoracion_decisiones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.valoracion_decisiones', '{version}');

-- ── 2. Reglas ──────────────────────────────────────────────────────────────────
-- La madre y las que la precedieron en cadena (mismo tipo), de la más nueva a la más vieja.
create or replace function app.hilo_linaje(p_madre uuid) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with recursive l as (
    select p.id, p.anterior_id, p.tipo, 1 as n from public.pendientes p where p.id = p_madre
    union all
    select a.id, a.anterior_id, a.tipo, l.n + 1
      from l join public.pendientes a on a.id = l.anterior_id and a.tipo = l.tipo
     where l.n < 12
  )
  select coalesce(array_agg(l.id order by l.n), array[]::uuid[]) from l
$$;

-- La última respuesta viva de la madre (en su linaje).
create or replace function app.hilo_vuelta_madre(p public.pendientes) returns public.valoracion_vueltas
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select v.* from public.valoracion_vueltas v
   where v.nodo_id = any (app.hilo_linaje(p.id)) and v.nodo_id = v.madre_id and v.anulada_en is null
   order by v.orden desc limit 1
$$;

-- La pregunta viva de una vuelta «No es candidato» (decidida o no).
create or replace function app.hilo_decision_de(p_vuelta uuid) returns public.valoracion_decisiones
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.* from public.valoracion_decisiones d
   where d.vuelta_id = p_vuelta and d.anulada_en is null
   order by d.orden desc limit 1
$$;

-- «No se pudo» sin decidir de la madre, en la vuelta actual.
create or replace function app.hilo_no_se_pudo(p public.pendientes) returns public.valoracion_decisiones
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.* from public.valoracion_decisiones d
   where d.madre_id = any (app.hilo_linaje(p.id)) and d.sobre = 'no_se_pudo' and d.anulada_en is null
     and d.decision is null
     and d.tras_orden >= coalesce((app.hilo_vuelta_madre(p)).orden, 0)
   order by d.orden limit 1
$$;

-- Dueño: el último cambio, de una vuelta («pasó a Cardiología») o de una decisión de la jefatura
-- («Pedir otra opinión»), que va justo después de su vuelta.
create or replace function app.hilo_dueno(p_estancia uuid, p_tipo public.tipo_valoracion) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select x.pasa_a from (
       select v.pasa_a, v.orden::numeric as o from public.valoracion_vueltas v
        where v.estancia_id = p_estancia and v.tipo = p_tipo and v.anulada_en is null and v.pasa_a is not null
       union all
       select d.pasa_a, v.orden + 0.5 from public.valoracion_decisiones d
         join public.valoracion_vueltas v on v.id = d.vuelta_id and v.anulada_en is null
        where d.estancia_id = p_estancia and d.tipo = p_tipo and d.anulada_en is null and d.pasa_a is not null
     ) x order by x.o desc limit 1),
    case p_tipo when 'vpa' then 'Anestesiología' else 'Medicina interna' end)
$$;

create or replace function app.hilo_fase(p public.pendientes) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u public.valoracion_vueltas;
  d public.valoracion_decisiones;
  sol boolean;
  abiertos boolean;
begin
  if p.id is null or p.estado <> 'abierto' then
    return 'cerrada';
  end if;
  sol := (app.solicitud_vigente(p.id)).id is not null;
  abiertos := exists (select from app.hilo_descendientes(p.id) x
                        join public.pendientes y on y.id = x.hijo_id
                       where y.estado = 'abierto');
  if p.tipo in ('vpo', 'vpa') then
    u := app.hilo_vuelta_madre(p);
    if u.siguiente = 'no_candidato' then
      d := app.hilo_decision_de(u.id);
    end if;
    if u.siguiente = 'no_candidato' and d.decision is null and not sol then
      return 'jefatura';
    end if;
    if sol then
      return 'revisar';
    end if;
    if abiertos then
      return 'espera';
    end if;
    if (app.hilo_no_se_pudo(p)).id is not null then
      return 'no_se_pudo';
    end if;
    if u.siguiente = 'pasa_a_otro_servicio' or d.decision = 'otra_opinion' then
      return 'pedir';
    end if;
    if u.id is null and p.datos ? 'revaloracion' then
      return 'revalorar';
    end if;
    if u.id is not null
       or app.censo_valoracion_vigente(p.estancia_id, p.tipo::text::public.tipo_valoracion) ->> 'resultado' = 'no_apto' then
      return 'revalorar';
    end if;
    return 'pedir';
  end if;
  select * into u from public.valoracion_vueltas v
   where v.nodo_id = p.id and v.anulada_en is null
   order by v.orden desc limit 1;
  if sol then
    return 'revisar';
  end if;
  if abiertos then
    return 'espera';
  end if;
  if u.respuesta = 'pidio_y_vuelve' then
    return 'revalorar';
  end if;
  return 'pedir';
end $$;

create or replace function app.hilo_pelota(p public.pendientes, p_nivel integer default 0) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  f text := app.hilo_fase(p);
  u public.valoracion_vueltas;
  d public.valoracion_decisiones;
  s public.pendiente_solicitudes;
  x public.pendientes;
  cand jsonb;
  mejor jsonb;
  orden constant jsonb := '{"jefatura": 0, "residente": 1, "interconsultante": 2, "estudio": 3, "paciente": 4}';
begin
  if f = 'cerrada' then
    return null;
  end if;
  if p.tipo in ('vpo', 'vpa') then
    u := app.hilo_vuelta_madre(p);
  else
    select * into u from public.valoracion_vueltas v
     where v.nodo_id = p.id and v.anulada_en is null
     order by v.orden desc limit 1;
  end if;
  if f = 'jefatura' then
    return jsonb_build_object('pelota', 'jefatura', 'quien', 'Jefatura', 'desde', u.creado_en);
  end if;
  if f = 'no_se_pudo' then
    d := app.hilo_no_se_pudo(p);
    return case when d.a_jefatura
                then jsonb_build_object('pelota', 'jefatura', 'quien', 'Jefatura', 'desde', d.a_jefatura_en)
                else jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', d.creado_en) end;
  end if;
  if f = 'revisar' then
    s := app.solicitud_vigente(p.id);
    return jsonb_build_object('pelota', 'interconsultante', 'quien', app.hilo_quien(p), 'desde', s.desde);
  end if;
  if f in ('pedir', 'revalorar') then
    return jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', greatest(
      p.nacio_en, u.creado_en,
      (select max(y.cerrado_en) from app.hilo_descendientes(p.id) z join public.pendientes y on y.id = z.hijo_id),
      (select max(w.contestada_en) from public.pendiente_solicitudes w where w.pendiente_id = p.id),
      (select max(greatest(c.decidida_en, c.creado_en)) from public.valoracion_decisiones c
        where c.madre_id = p.id and c.anulada_en is null and c.decidida_en is not null)));
  end if;
  for x in select y.* from app.hilo_descendientes(p.id) z join public.pendientes y on y.id = z.hijo_id
            where y.estado = 'abierto' loop
    if x.tipo = 'interconsulta' and p_nivel < 6 then
      cand := app.hilo_pelota(x, p_nivel + 1);
    elsif x.tipo = 'en_condiciones' then
      cand := jsonb_build_object('pelota', 'paciente', 'quien', 'El paciente', 'desde', x.nacio_en);
    elsif app.pendiente_de_solicitud(x.tipo) then
      s := app.solicitud_vigente(x.id);
      cand := case when s.id is null
                   then jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', x.nacio_en)
                   else jsonb_build_object('pelota', 'estudio', 'quien', coalesce(x.descripcion, x.tipo::text),
                                           'desde', s.desde) end;
    else
      cand := jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', x.nacio_en);
    end if;
    if cand is not null
       and (mejor is null
            or (orden ->> (cand ->> 'pelota'))::int < (orden ->> (mejor ->> 'pelota'))::int
            or ((orden ->> (cand ->> 'pelota'))::int = (orden ->> (mejor ->> 'pelota'))::int
                and (cand ->> 'desde')::timestamptz < (mejor ->> 'desde')::timestamptz)) then
      mejor := cand;
    end if;
  end loop;
  return mejor;
end $$;

-- ── Las preguntas nacen solas ──────────────────────────────────────────────────
-- «No es candidato a cirugía»: la jefatura decide.
create or replace function app.valoracion_vuelta_pregunta() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'INSERT' and new.siguiente = 'no_candidato' and new.anulada_en is null then
    insert into public.valoracion_decisiones
      (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, tras_orden, a_jefatura)
    values (new.unidad_id, new.servicio_id, new.estancia_id, new.tipo, new.madre_id, 'no_candidato', new.id, new.orden,
            true)
    on conflict do nothing;
  elsif tg_op = 'UPDATE' and old.anulada_en is null and new.anulada_en is not null then
    -- Se deshizo la respuesta: su pregunta (y lo que se decidió) se anula con ella.
    update public.valoracion_decisiones
       set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo la respuesta'
     where vuelta_id = new.id and anulada_en is null;
  end if;
  return null;
end $$;
revoke all on function app.valoracion_vuelta_pregunta() from public, anon, authenticated, service_role;
create trigger pregunta after insert or update of anulada_en on public.valoracion_vueltas
  for each row execute function app.valoracion_vuelta_pregunta();

-- «No se pudo»: un pendiente pedido por una valoración abierta se cerró «Ya no aplica».
create or replace function app.valoracion_hijo_no_se_pudo() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.pendientes;
begin
  for m in select x.* from public.valoracion_pedidos d
             join public.pendientes x on x.id = d.madre_id and x.estado = 'abierto'
            where d.hijo_id = new.id and d.retirado_en is null and d.servicio_id = new.servicio_id loop
    insert into public.valoracion_decisiones
      (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, hijo_id, tras_orden)
    values (m.unidad_id, m.servicio_id, m.estancia_id, m.tipo::text::public.tipo_valoracion, m.id, 'no_se_pudo', new.id,
            coalesce((app.hilo_vuelta_madre(m)).orden, 0))
    on conflict do nothing;
    perform app.hilo_anotar_pelota(m.id);
  end loop;
  return null;
end $$;
revoke all on function app.valoracion_hijo_no_se_pudo() from public, anon, authenticated, service_role;
create trigger no_se_pudo after update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'cancelado' and new.cierre_decision = 'no_aplica'
                     and new.tipo not in ('vpo', 'vpa'))
  execute function app.valoracion_hijo_no_se_pudo();

-- ── 3. Urgencia por decisión de la jefatura ─────────────────────────────────────
-- Invocadora (como app.censo_valoracion_vigente): la RLS de quien lee decide; las funciones de la
-- base que la usan (recalcular, sincronizar) corren como su dueño.
create or replace function app.urgencia_de(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tipo', d.tipo, 'nota', d.nota, 'en', d.decidida_en, 'decision_id', d.id,
                            'por', (select x.nombre_completo from public.personal x where x.id = d.decidida_por))
    from public.valoracion_decisiones d
    join public.estancias e on e.id = d.estancia_id and e.servicio_id = d.servicio_id and e.egreso_en is null
   where d.estancia_id = p_estancia and d.decision = 'se_opera_con_riesgo' and d.anulada_en is null
   order by d.decidida_en desc, d.orden desc
   limit 1
$$;

-- El semáforo: con la urgencia decidida, verde (y la urgencia, con lo que se omitió); grave, no.
do $$
declare
  d text := pg_get_functiondef('app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[])'::regprocedure);
  n text;
begin
  if position('urgencia_de' in d) > 0 then
    return;
  end if;
  n := replace(d, $a$
  return jsonb_build_object(
    'color', case when hay_rojo$a$, $a$
  -- 0467: «Se opera aceptando el riesgo» (jefatura): entra como urgencia, sin valoración ni laboratorios.
  if not e.grave and app.urgencia_de(e.id) is not null then
    return jsonb_build_object('color', 'verde', 'motivos', '[]'::jsonb,
                              'urgencia', app.urgencia_de(e.id) || jsonb_build_object('omitidos', motivos));
  end if;
  return jsonb_build_object(
    'color', case when hay_rojo$a$);
  if n = d then
    raise exception '0467: semaforo_de cambió; revisa el parche de la urgencia';
  end if;
  execute n;
end $$;

-- ── 4. No apto vigente (la app lo lee «En evolución · no apto») ──────────────────
create or replace function app.no_apto_vigente(e public.estancias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.egreso_en is null
     and app.urgencia_de(e.id) is null
     and not exists (select from public.cirugias c
                      where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada')
     and (coalesce(app.censo_valoracion_vigente(e.id, 'vpo') ->> 'resultado', '') = 'no_apto'
          or coalesce(app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado', '') = 'no_apto')
$$;

-- «Actualizar hoy» también para quien está en evolución por un no apto (la base guarda su estado
-- prequirúrgico; la app lo lee en evolución).
do $$
declare
  d text := pg_get_functiondef('app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text)'::regprocedure);
  n text;
begin
  if position('no_apto_vigente' in d) > 0 then
    return;
  end if;
  n := replace(d, $a$if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada') then$a$,
                  $a$if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')
     and not app.no_apto_vigente(e) then$a$);
  if n = d then
    raise exception '0467: fn_actualizacion_diaria cambió; revisa el parche del no apto';
  end if;
  execute n;
end $$;

-- ── Privilegios: internas ──────────────────────────────────────────────────────
revoke all on function app.hilo_linaje(uuid) from public, anon, authenticated, service_role;
revoke all on function app.hilo_vuelta_madre(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.hilo_decision_de(uuid) from public, anon, authenticated, service_role;
revoke all on function app.hilo_no_se_pudo(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.hilo_dueno(uuid, public.tipo_valoracion) from public, anon, authenticated, service_role;
revoke all on function app.hilo_fase(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.hilo_pelota(public.pendientes, integer) from public, anon, authenticated, service_role;
-- La lee el semáforo (security invoker) de quien consulta el censo: como app.censo_valoracion_vigente.
revoke all on function app.urgencia_de(uuid) from public, anon;
grant execute on function app.urgencia_de(uuid) to authenticated, service_role;
revoke all on function app.no_apto_vigente(public.estancias) from public, anon, authenticated, service_role;
