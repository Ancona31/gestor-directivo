-- 1501 · Piso: cuántos paquetes llegaron de los donadores (pedido 127 e y f).
--   1. Cada cuenta es un renglón nuevo de public.pendiente_donadores: cuántos, comentario, quién y cuándo. Nada se reescribe;
--      «Deshacer» la marca como anulada, o reabre el pendiente si esa cuenta lo cerró.
--   2. Con 0 el pendiente sigue abierto; con 1 o más se cierra, aunque falten.
--   3. Lo que se pide después de completar uno cubre primero lo que le faltó: de 2 llegó 1, se pidió 1 y llegó → «2 de 2».
--      Si el otro seguía abierto al pedirlo, es aparte y se suma: dos abiertos de 2 son 4.
--   4. «Hecho» sin decir cuántos ya no cierra este pendiente. Lo cerrado antes queda «confirmado, sin número».
--   5. A propósito: egresar con «Ya se resolvieron» (app.fn_egresar_censo) sí los cierra sin preguntar cuántos, para no pedir más
--      toques al egreso. Sin cuenta quedan «confirmado, sin número»; con un 0 anotado siguen «0 de 2», nunca completos.

create table public.pendiente_donadores (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  pendiente_id uuid not null,
  llegaron smallint not null,
  comentario text,
  creado_por uuid not null,
  creado_en timestamptz not null default now(),
  anulado_por uuid,
  anulado_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (anulado_por, servicio_id) references public.personal (id, servicio_id),
  constraint pendiente_donadores_llegaron check (llegaron between 0 and 20),
  constraint pendiente_donadores_comentario check (length(comentario) between 1 and 300 and comentario !~ '[[:cntrl:]]'),
  constraint pendiente_donadores_anulado check ((anulado_por is null) = (anulado_en is null))
);
comment on table public.pendiente_donadores is
  'Cuántos paquetes llegaron cada vez que se preguntó por los donadores de un pendiente (1501). Solo se agrega; anulado: «Deshacer».';
create index pendiente_donadores_pendiente on public.pendiente_donadores (servicio_id, pendiente_id);
create index pendiente_donadores_estancia on public.pendiente_donadores (servicio_id, estancia_id);

-- Lo único que cambia de una cuenta es anularla, una vez.
create function app.pendiente_donadores_solo_se_anula() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.anulado_en is null and new.anulado_en is not null
     and to_jsonb(new) - '{anulado_en,anulado_por}'::text[] = to_jsonb(old) - '{anulado_en,anulado_por}'::text[] then
    return new;
  end if;
  raise exception 'La cuenta de donadores no se cambia ni se borra: se anula' using errcode = '42501';
end $$;
revoke all on function app.pendiente_donadores_solo_se_anula() from public, anon, authenticated, service_role;
create trigger solo_se_anula before update or delete on public.pendiente_donadores
  for each row execute function app.pendiente_donadores_solo_se_anula();
create trigger en_vivo after insert or update on public.pendiente_donadores
  for each row execute function app.en_vivo_avisar('estancia_id');

alter table public.pendiente_donadores enable row level security;
alter table public.pendiente_donadores force row level security;
revoke all on public.pendiente_donadores from public, anon, authenticated, service_role;
grant select on public.pendiente_donadores to authenticated;
create policy pendiente_donadores_leer on public.pendiente_donadores for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_donadores');

-- ── La cuenta de un paciente ────────────────────────────────────────────────────
-- Un renglón por pendiente de donadores que cuenta: los completados, en el orden en que se completaron y con lo que iba en ese
-- momento (no cambia con lo que pase después), y al final los abiertos, con lo de hoy. El último es siempre lo de hoy.
-- No cuentan los anulados, los «No aplica», los de consulta externa ni los que se deshicieron.
--   pedidos: 0, no se sabe cuántos. sin_numero: lo último confirmado no dice cuántos. contestado: ya se dijo algo.
--   cuentas: las vigentes de ese pendiente, de la primera a la última.
create function app.donadores_cuenta(p_servicio uuid, p_estancia uuid)
returns table (pendiente_id uuid, abierto boolean, pedidos integer, llegaron integer, sin_numero boolean, contestado boolean,
               cuentas jsonb)
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  r record;
  v_en_espera integer := 0;  -- Lo pedido en los que siguen abiertos en ese momento: no falta, se espera.
begin
  pedidos := 0; llegaron := 0; sin_numero := false; contestado := false;
  for r in
    with p as materialized (
      select x.id, x.creado_en, x.estado = 'abierto' as abierto, coalesce((x.datos ->> 'paquetes')::integer, 0) as n,
             h.pedido_en, h.cerrado_en, d.llego, d.cuentas
        from public.pendientes x
        cross join lateral (select app.pendiente_con_lo_deshecho(x) as ids) c
        -- El que se deshizo conserva su lugar.
        cross join lateral (select min(y.creado_en) as pedido_en, min(y.cerrado_en) as cerrado_en from public.pendientes y
                             where y.servicio_id = p_servicio and y.id = any (c.ids)) h
        -- Lo que llegó en un pendiente que se deshizo ya no cuenta; sus «0» con comentario sí se siguen leyendo.
        cross join lateral (
          select coalesce(sum(z.llegaron), 0)::integer as llego,
                 jsonb_agg(jsonb_build_object('id', z.id, 'llegaron', z.llegaron, 'comentario', z.comentario, 'en', z.creado_en,
                                              'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                                                        from public.personal m where m.id = z.creado_por and m.servicio_id = p_servicio))
                           order by z.creado_en, z.id) as cuentas
            from public.pendiente_donadores z
           where z.servicio_id = p_servicio and z.pendiente_id = any (c.ids) and z.anulado_en is null
             and (z.llegaron = 0 or z.pendiente_id = x.id)) d
       where x.servicio_id = p_servicio and x.estancia_id = p_estancia and x.tipo = 'donadores' and x.estado <> 'cancelado'
         and coalesce(x.cierre_decision, 'hecho') = 'hecho'
         and not exists (select from public.pendientes s
                          where s.anterior_id = x.id and s.servicio_id = p_servicio and s.tipo = 'donadores' and app.pendiente_deshecho(s)))
    select p.*, m.que
      from p cross join lateral (values ('pide', p.pedido_en), (case when p.abierto then 'abierto' else 'cierra' end,
                                                               case when not p.abierto then greatest(p.cerrado_en, p.pedido_en) end)) m (que, en)
     order by m.en nulls last, m.que = 'pide' desc, p.creado_en, p.id
  loop
    if r.que = 'pide' then
      -- Cubre primero lo que les faltó a los ya completados; lo demás se suma.
      pedidos := pedidos + r.n - least(r.n, greatest(pedidos - llegaron - v_en_espera, 0));
      v_en_espera := v_en_espera + r.n;
      continue;
    end if;
    if r.que = 'cierra' then
      v_en_espera := v_en_espera - r.n;
      sin_numero := r.cuentas is null;
      if sin_numero then
        pedidos := v_en_espera; llegaron := 0;
      else
        llegaron := llegaron + r.llego;
      end if;
      contestado := true;
    elsif r.cuentas is not null then
      sin_numero := false;
      contestado := true;
    end if;
    pendiente_id := r.id;
    abierto := r.abierto;
    cuentas := r.cuentas;
    return next;
  end loop;
end $$;
revoke all on function app.donadores_cuenta(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.donadores_cuenta(uuid, uuid) to authenticated;

-- Lo de cada paciente: sin decir de quiénes, los internados que tienen algo de donadores. Los abiertos llevan sus cuentas, para
-- que quien guarda diga qué veía. La usan la ficha y las listas de Piso; Quirófano la pide con sus pacientes.
create function app.donadores_de_pacientes(p_estancias uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', q.estancia_id, 'pedidos', c.pedidos, 'llegaron', c.llegaron,
                                        'sin_numero', c.sin_numero, 'contestado', c.contestado, 'abiertos', c.abiertos)
                     order by q.estancia_id)
      from (select distinct x.estancia_id
              from public.pendientes x join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio
             where x.servicio_id = v_servicio and x.tipo = 'donadores'
               and case when p_estancias is null then e.egreso_en is null else e.id = any (p_estancias) end) q
      cross join lateral (
        select (array_agg(d.pedidos order by d.n desc))[1] pedidos, (array_agg(d.llegaron order by d.n desc))[1] llegaron,
               (array_agg(d.sin_numero order by d.n desc))[1] sin_numero, bool_or(d.contestado) contestado,
               coalesce(jsonb_object_agg(d.pendiente_id, d.cuentas) filter (where d.abierto and d.cuentas is not null), '{}') abiertos
          from app.donadores_cuenta(v_servicio, q.estancia_id) with ordinality
               d (pendiente_id, abierto, pedidos, llegaron, sin_numero, contestado, cuentas, n)
        having count(*) > 0) c), '[]'::jsonb);
end $$;
revoke all on function app.donadores_de_pacientes(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.donadores_de_pacientes(uuid[]) to authenticated;

-- ── Decir cuántos llegaron ──────────────────────────────────────────────────────
-- p_visto: la última cuenta que se veía de ese pendiente (null: ninguna). Si otra persona anotó después, no se guarda y lo dice.
create function app.fn_registrar_donadores(p_pendiente uuid, p_llegaron integer, p_comentario text default null,
                                           p_visto uuid default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_comentario text := nullif(regexp_replace(trim(coalesce(p_comentario, '')), '\s+', ' ', 'g'), '');
  p public.pendientes;
  d public.pendiente_donadores;
  r jsonb;
begin
  perform app.exigir_quien_completa();
  if p_llegaron is null or p_llegaron not between 0 and 20 then
    raise exception 'Di cuántos paquetes llegaron (0 a 20)' using errcode = '22023';
  end if;
  if length(v_comentario) > 300 or v_comentario ~ '[[:cntrl:]]' then
    raise exception 'El comentario cabe en 300 letras' using errcode = '22023';
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.tipo <> 'donadores' then
    raise exception 'Solo los donadores dicen cuántos paquetes llegaron' using errcode = '22023';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);

  -- El reintento de un guardado sin respuesta contesta lo mismo, si sigue en pie.
  r := app.guardado_repetido(p_clave, 'registrar_donadores',
                             jsonb_build_object('pendiente', p_pendiente, 'llegaron', p_llegaron, 'comentario', v_comentario));
  if r is not null then
    if exists (select from public.pendiente_donadores x
                where x.id = (r ->> 'registro_id')::uuid and x.servicio_id = v_servicio and x.anulado_en is null)
       and (app.pendiente_de_ahora((r ->> 'pendiente_id')::uuid, v_servicio) = (r ->> 'pendiente_id')::uuid
            or not (r ->> 'cerrado')::boolean) then
      return r || '{"repetido": true}';
    end if;
    raise exception 'Eso se deshizo: anótalo de nuevo' using errcode = 'P0001';
  end if;

  -- Un equipo sin actualizar trae el que se deshizo; el mismo pendiente sigue en otra fila (1386).
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio for update;
  select * into d from public.pendiente_donadores x
   where x.servicio_id = v_servicio and x.pendiente_id = any (app.pendiente_con_lo_deshecho(p)) and x.anulado_en is null
     and (x.llegaron = 0 or x.pendiente_id = p.id)
   order by x.creado_en desc, x.id desc limit 1;

  if app.pendiente_ya_cerrado_por_mi(p) then
    if d.llegaron = p_llegaron and d.comentario is not distinct from v_comentario then
      return app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id, 'registro_id', d.id, 'cerrado', true, 'repetido', true));
    end if;
    raise exception 'Ya lo habías completado%: deshazlo para cambiarlo', coalesce(' con ' || d.llegaron, '') using errcode = 'P0001';
  end if;
  if d.id is distinct from p_visto and d.creado_por is distinct from v_yo and d.id is not null then
    raise exception '%', concat_ws(' · ', coalesce(nullif(concat_ws(' ', app.persona_breve(d.creado_por, v_servicio) ->> 'grado',
                                                                    app.persona_breve(d.creado_por, v_servicio) ->> 'nombre'), ''), 'Otra persona')
                                          || ' ya anotó que llegaron ' || d.llegaron, d.comentario, app.hace_cuanto(d.creado_en))
      using errcode = 'P0001', hint = 'ya_avanzado';
  end if;

  insert into public.pendiente_donadores (unidad_id, servicio_id, estancia_id, pendiente_id, llegaron, comentario, creado_por, creado_en)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, p_llegaron, v_comentario, v_yo, clock_timestamp())
  returning * into d;
  if p_llegaron > 0 then
    -- El que pide foto espera la suya, como siempre (app.exige_su_foto).
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'hecho', cierre_nota = v_comentario
     where id = p.id and servicio_id = v_servicio;
    perform app.recalcular_estado(p.estancia_id);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id, 'registro_id', d.id, 'cerrado', p_llegaron > 0,
                                                        'repetido', false));
end $$;
revoke all on function app.fn_registrar_donadores(uuid, integer, text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_registrar_donadores(uuid, integer, text, uuid, uuid) to authenticated;
comment on function app.fn_registrar_donadores(uuid, integer, text, uuid, uuid) is
  'guardado: solo agrega una cuenta; compara la última que se veía (p_visto) con la vigente y, si otra persona anotó después, no escribe y lo dice. p_clave evita repetirlo.';

-- «Deshacer» de una cuenta de 0, que no cerró nada: 10 minutos, solo la propia. La que cerró se deshace como cualquier hecho.
create function app.fn_deshacer_donadores(p_registro uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  d public.pendiente_donadores;
begin
  select * into d from public.pendiente_donadores x where x.id = p_registro and x.servicio_id = v_servicio;
  if d.id is null then
    raise exception 'No se encontró esa cuenta de donadores' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(d.estancia_id);
  select * into d from public.pendiente_donadores x where x.id = p_registro and x.servicio_id = v_servicio for update;
  if d.creado_por <> v_yo then
    raise exception 'Solo quien lo anotó puede deshacerlo' using errcode = '42501';
  end if;
  -- El segundo toque, o el reintento sin respuesta.
  if d.anulado_en is not null then
    return;
  end if;
  if d.llegaron > 0 then
    raise exception 'Se deshace desde su pendiente' using errcode = 'P0001';
  end if;
  if d.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
  end if;
  update public.pendiente_donadores set anulado_en = now(), anulado_por = v_yo where id = d.id and servicio_id = v_servicio;
end $$;
revoke all on function app.fn_deshacer_donadores(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_donadores(uuid) to authenticated;
comment on function app.fn_deshacer_donadores(uuid) is
  'guardado: cada quien anula solo la cuenta que anotó; repetirlo deja lo mismo.';

-- ── Lo que ya existía ───────────────────────────────────────────────────────────
-- Cada función parte de su versión vigente. Si el texto donde entra lo nuevo ya no está, o está dos veces, se detiene.
create function pg_temp.cambiar(p_firma text, p_antes text, p_despues text) returns void language plpgsql as $$
declare
  d text := pg_get_functiondef(p_firma::regprocedure);
begin
  if (length(d) - length(replace(d, p_antes, ''))) / length(p_antes) <> 1 then
    raise exception '1501: % cambió; revisa dónde entra: %', p_firma, p_antes;
  end if;
  execute replace(d, p_antes, p_despues);
end $$;

-- «Hecho» pregunta cuántos. El que además pide foto sigue diciendo primero que la pide.
select pg_temp.cambiar('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)',
$a$  -- «Pendiente simple» (otro): la nota de cierre es opcional (0565).
$a$,
$b$  -- 1501: los donadores se completan diciendo cuántos llegaron (app.fn_registrar_donadores).
  if p.estado = 'abierto' and p_decision = 'hecho' and p.tipo = 'donadores' and not app.le_falta_su_foto(p) then
    raise exception 'Di cuántos paquetes llegaron' using errcode = 'P0001', hint = 'falta_cuantos';
  end if;
  -- «Pendiente simple» (otro): la nota de cierre es opcional (0565).
$b$);

-- El resultado de lo ya hecho: cuántos van con ese pendiente y lo que se comentó antes de cerrarlo.
select pg_temp.cambiar('app.resultado_de_pendiente(public.pendientes)',
$a$    'llegada', case when app.material_es_llegada(p) then true end,
$a$,
$b$    'llegada', case when app.material_es_llegada(p) then true end,
    'donadores', case when p.tipo = 'donadores' and p.estado = 'resuelto' then (
                   select jsonb_build_object('pedidos', d.pedidos, 'llegaron', d.llegaron, 'sin_numero', d.sin_numero,
                                             'cuentas', d.cuentas)
                     from app.donadores_cuenta(p.servicio_id, p.estancia_id) d where d.pendiente_id = p.id) end,
$b$);

-- El «en vivo» también ve las cuentas.
select pg_temp.cambiar('app.en_vivo_version()',
$a$    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_envios x
$a$,
$b$    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_donadores x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_envios x
$b$);
