-- 0242 · Esperas de cama coherentes para el indicador (docs/indicadores/auditoria-piso-urgencias.md,
-- hallazgos 4, 5 y 6; y la base del hallazgo 1). Lo que ve el usuario no cambia.
--
-- (a) Fin de la espera nunca después del evento que la cerró. Al cerrarse por EGRESO con hora
--     declarada anterior (0215), el fin era la hora de captura (now()), posterior al egreso. Ahora
--     el fin es la menor entre ahora y la hora declarada del egreso; igual con la hora declarada de
--     la SALIDA de la unidad («salió a las 10:30» capturado a las 12:00). Las ya cerradas por
--     egreso con fin posterior al egreso se corrigen aquí.
--     El plazo de «deshacer» (10 min) se medía con el fin; ahora se mide con
--     cierre_registrado_en (cuándo se registró el cierre), que es lo que siempre quiso decir.
-- (b) Salir de la unidad y volver NO reabre la misma espera borrando su cierre (el tiempo fuera
--     contaba como espera). Cada tramo es su propia fila: el que esperaba y salió queda cerrado
--     «fuera» a la hora de la salida; al regresar sin cama empieza un tramo nuevo desde la hora del
--     regreso, con continua_de = el tramo anterior (la cadena se puede consultar). Lo que se muestra
--     («URG · Pasillo 1 · 19 h») sigue contando desde el inicio de la cadena, como antes.
--     Deshacer la salida (no ocurrió) sí reabre el mismo tramo; deshacer el regreso deja el tramo
--     del regreso en cero (hasta = desde).
--     Para lo que ya existía (tramos reabiertos antes de esta migración, con el tiempo fuera
--     dentro) app.espera_tiempo_fuera / app.espera_duracion lo descuentan con las salidas.
-- (c) origen de cada tramo: 'ingreso' (nació con la estancia: urgencias sin cama, o la llegada
--     registrada de quien recibió cama al ingresar), 'regreso_fuera' (regresó de fuera de la unidad
--     sin cama), 'regreso_otro_servicio' (regresó a cargo del servicio sin cama), 'cambio_a_espera'
--     (tenía cama y pasó a «en espera»). Las existentes se rellenan con la misma regla que ya usaba
--     app.llegada_urgencias (0194) y con las salidas y cambios de servicio que coinciden en la hora.
--     El indicador CAISN 01 / CUMAE 02 lee solo origen = 'ingreso'.
-- (1) Base para la hora de llegada en todo ingreso por urgencias (hallazgo 1; NO se toca el embudo
--     de ingreso, es decisión del dueño): app.registrar_llegada_urgencias guarda una espera ya
--     cerrada «desde = llegada, hasta = ingreso, cierre = cama» y app.llegada_urgencias la lee.

-- ── Columnas ───────────────────────────────────────────────────────────────────
alter table public.esperas_de_cama
  add column origen text,
  add column continua_de uuid,
  add column cierre_registrado_en timestamptz;

alter table public.esperas_de_cama add constraint esperas_de_cama_id_servicio unique (id, servicio_id);
alter table public.esperas_de_cama add constraint esperas_de_cama_continua_de
  foreign key (continua_de, servicio_id) references public.esperas_de_cama (id, servicio_id);

-- Rellenos (la tabla es de solo disparador: se apaga «fijo» solo para esto).
alter table public.esperas_de_cama disable trigger fijo;

-- Cuándo se registró el cierre de las ya cerradas: su última actualización (la del cierre).
update public.esperas_de_cama set cierre_registrado_en = greatest(actualizado_en, hasta)
 where hasta is not null;

-- (a) Cerradas por egreso con fin posterior a la hora declarada del egreso.
update public.esperas_de_cama a
   set hasta = greatest(e.egreso_en, a.desde)
  from public.estancias e
 where e.id = a.estancia_id and e.servicio_id = a.servicio_id
   and a.cierre = 'egreso' and e.egreso_en is not null and a.hasta > greatest(e.egreso_en, a.desde);

-- (c) Origen de las existentes.
update public.esperas_de_cama a
   set origen = case
     -- La del ingreso: la primera, iniciada a más tardar con el ingreso (regla de 0194).
     when a.id = (select x.id from public.esperas_de_cama x
                   where x.estancia_id = a.estancia_id and x.servicio_id = a.servicio_id
                     and x.desde <= e.ingreso_en + interval '2 minutes'
                   order by x.secuencia limit 1) then 'ingreso'
     when exists (select from public.salidas_de_unidad s
                   where s.estancia_id = a.estancia_id and s.servicio_id = a.servicio_id
                     and s.cierre = 'regreso' and abs(extract(epoch from s.cerrada_en - a.desde)) <= 120)
       then 'regreso_fuera'
     when exists (select from public.cambios_de_servicio c
                   where c.estancia_id = a.estancia_id and c.servicio_id = a.servicio_id
                     and c.sentido = 'regresa' and c.deshecho_en is null
                     and abs(extract(epoch from c.creado_en - a.desde)) <= 120)
       then 'regreso_otro_servicio'
     else 'cambio_a_espera' end
  from public.estancias e
 where e.id = a.estancia_id and e.servicio_id = a.servicio_id;

alter table public.esperas_de_cama enable trigger fijo;

alter table public.esperas_de_cama alter column origen set not null;
alter table public.esperas_de_cama add constraint esperas_de_cama_origen
  check (origen in ('ingreso', 'regreso_fuera', 'regreso_otro_servicio', 'cambio_a_espera'));
alter table public.esperas_de_cama add constraint esperas_de_cama_cierre_registrado
  check ((cierre_registrado_en is null) = (hasta is null));
alter table public.esperas_de_cama add constraint esperas_de_cama_continua_solo_regreso
  check (continua_de is null or origen = 'regreso_fuera');
-- Una sola espera del ingreso por estancia.
create unique index esperas_de_cama_del_ingreso on public.esperas_de_cama (estancia_id) where origen = 'ingreso';

comment on column public.esperas_de_cama.origen is
  'ingreso | regreso_fuera | regreso_otro_servicio | cambio_a_espera. El indicador de espera en urgencias lee solo ingreso.';
comment on column public.esperas_de_cama.continua_de is
  'Tramo anterior de la misma espera (cerrado al salir de la unidad): el regreso sin cama la continúa.';
comment on column public.esperas_de_cama.cierre_registrado_en is
  'Cuándo se registró el cierre (hasta es la hora del evento: cama, egreso o salida declarados).';

-- Lo de la espera (paciente, origen, cadena) no cambia.
create or replace function app.espera_cama_fija() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Una espera de cama no se borra' using errcode = 'P0001';
  end if;
  if (new.unidad_id, new.servicio_id, new.estancia_id, new.secuencia, new.creado_en, new.creado_por,
      new.origen, new.continua_de)
     is distinct from (old.unidad_id, old.servicio_id, old.estancia_id, old.secuencia, old.creado_en,
                       old.creado_por, old.origen, old.continua_de) then
    raise exception 'Una espera de cama no cambia de paciente ni de origen' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── Abrir y cerrar, desde la estancia y la salida ──────────────────────────────
-- p_desde : inicio si se abre un tramo nuevo (ingreso o regreso; por omisión, ahora).
-- p_hasta : hora declarada del evento que la cierra (salida de la unidad); el egreso usa egreso_en.
-- p_evento: 'ingreso' | 'estancia' | 'regreso_otro_servicio' | 'deshace_egreso' | 'salida' |
--           'regreso_fuera' | 'deshace_salida' | 'deshace_regreso'.
drop function app.sincronizar_espera_cama(uuid, timestamptz);
create function app.sincronizar_espera_cama(p_estancia uuid, p_desde timestamptz default null,
                                            p_hasta timestamptz default null,
                                            p_evento text default 'estancia')
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  a public.esperas_de_cama;
  u public.esperas_de_cama;
  v_fuera boolean;
  v_debe boolean;
  v_reabre boolean;
  v_hasta timestamptz;
  v_origen text;
begin
  -- Llamada solo desde los disparadores: la estancia (y con ella el servicio) es la de la fila.
  select * into e from public.estancias where id = p_estancia;
  if e.id is null then
    return;
  end if;
  -- Fuera: salida abierta. Una salida cerrada «por egreso» con la estancia ya sin egreso es el
  -- instante de deshacer ese egreso (la salida se reabre en el disparador siguiente).
  v_fuera := exists (select from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.servicio_id = e.servicio_id
                        and (s.cierre is null or (s.cierre = 'egreso' and e.egreso_en is null)));
  v_debe := e.egreso_en is null and e.invalidada_en is null and e.cama is null and not e.cama_ajena
            and not v_fuera;
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.hasta is null for update;
  if v_debe and a.id is null then
    select * into u from public.esperas_de_cama x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id
     order by x.secuencia desc limit 1 for update;
    -- ¿Se reabre la última? Solo cuando se deshace lo que la cerró: el egreso, la salida, o un
    -- cambio de cama o de servicio de hace menos de 10 minutos. Regresar de fuera NO la reabre.
    v_reabre := u.id is not null and case
      when p_evento = 'deshace_salida' then u.cierre = 'fuera'
      when p_evento = 'deshace_egreso' and u.cierre = 'egreso' then true
      when p_evento in ('regreso_fuera', 'deshace_regreso') then false
      else u.cierre in ('cama', 'otro_servicio', 'egreso')
           and u.cierre_registrado_en > now() - interval '10 minutes' end;
    if v_reabre then
      update public.esperas_de_cama
         set hasta = null, cierre = null, cama = null, cerrada_por = null, cierre_registrado_en = null,
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = u.id;
    else
      v_origen := case p_evento
        when 'ingreso' then 'ingreso'
        when 'regreso_fuera' then 'regreso_fuera'
        when 'regreso_otro_servicio' then 'regreso_otro_servicio'
        else 'cambio_a_espera' end;
      -- Una sola del ingreso: si ya hubo (p. ej. la llegada registrada con cama), es otra cosa.
      if v_origen = 'ingreso' and exists (select from public.esperas_de_cama x
                                           where x.estancia_id = e.id and x.origen = 'ingreso') then
        v_origen := 'cambio_a_espera';
      end if;
      insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde, creado_por, origen,
                                          continua_de, ubicacion)
      values (e.unidad_id, e.servicio_id, e.id, least(coalesce(p_desde, now()), now()), app.personal_actual(),
              v_origen,
              -- El regreso sin cama de quien esperaba y salió continúa su espera (mismo lugar).
              case when v_origen = 'regreso_fuera' and u.cierre = 'fuera' then u.id end,
              case when v_origen = 'regreso_fuera' and u.cierre = 'fuera' then u.ubicacion else 'URG' end);
    end if;
  elsif not v_debe and a.id is not null then
    -- El fin es la hora del evento, nunca después: egreso declarado o salida declarada.
    v_hasta := least(now(), coalesce(case when e.egreso_en is not null then e.egreso_en end, p_hasta, now()));
    -- Deshacer el regreso: el tramo de ese regreso no ocurrió (queda en cero).
    if p_evento = 'deshace_regreso' and a.origen = 'regreso_fuera' then
      v_hasta := a.desde;
    end if;
    update public.esperas_de_cama
       set hasta = greatest(v_hasta, desde),
           cierre = case when e.egreso_en is not null or e.invalidada_en is not null then 'egreso'
                         when e.cama_ajena then 'otro_servicio'
                         when e.cama is not null then 'cama'
                         else 'fuera' end,
           cama = case when e.egreso_en is null and e.invalidada_en is null and not e.cama_ajena then e.cama end,
           cerrada_por = app.personal_actual(), cierre_registrado_en = now(),
           actualizado_en = now(), actualizado_por = app.personal_actual()
     where id = a.id;
  end if;
end $$;
revoke all on function app.sincronizar_espera_cama(uuid, timestamptz, timestamptz, text)
  from public, anon, authenticated, service_role;

create or replace function app.espera_cama_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform app.sincronizar_espera_cama(new.id, new.ingreso_en, null, 'ingreso');
  elsif old.egreso_en is not null and new.egreso_en is null then
    perform app.sincronizar_espera_cama(new.id, null, null, 'deshace_egreso');
  elsif old.cama_ajena and not new.cama_ajena then
    perform app.sincronizar_espera_cama(new.id, null, null, 'regreso_otro_servicio');
  else
    perform app.sincronizar_espera_cama(new.id, null, null, 'estancia');
  end if;
  return null;
end $$;

-- Salir de la unidad la cierra a la hora declarada de la salida; regresar sin cama abre un tramo
-- nuevo desde la hora del regreso; deshacer la salida la reabre; deshacer el regreso la deja en cero.
create or replace function app.espera_cama_salida() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform app.sincronizar_espera_cama(new.estancia_id, null, new.salio_en, 'salida');
  elsif new.cierre = 'regreso' then
    perform app.sincronizar_espera_cama(new.estancia_id, new.cerrada_en, null, 'regreso_fuera');
  elsif new.cierre = 'deshecho' then
    perform app.sincronizar_espera_cama(new.estancia_id, null, null, 'deshace_salida');
  elsif new.cierre is null and old.cierre = 'regreso' then
    perform app.sincronizar_espera_cama(new.estancia_id, null, null, 'deshace_regreso');
  else
    perform app.sincronizar_espera_cama(new.estancia_id, null, null, 'salida');
  end if;
  return null;
end $$;

-- ── Lectura ────────────────────────────────────────────────────────────────────
-- Primer tramo de la cadena (el mismo tramo si no continúa a otro).
create or replace function app.espera_inicio(a public.esperas_de_cama) returns public.esperas_de_cama
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.esperas_de_cama := a;
  p public.esperas_de_cama;
begin
  while r.continua_de is not null loop
    select * into p from public.esperas_de_cama x where x.id = r.continua_de and x.servicio_id = a.servicio_id;
    exit when p.id is null;
    r := p;
  end loop;
  return r;
end $$;
revoke all on function app.espera_inicio(public.esperas_de_cama) from public, anon;
grant execute on function app.espera_inicio(public.esperas_de_cama) to authenticated;

-- Misma forma que 0195. 'desde' y 'aproximada' son los del inicio de la cadena: lo que se muestra
-- («URG · 19 h», «~») no cambia al regresar de fuera.
create or replace function app.espera_cama_json(a public.esperas_de_cama) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', a.id, 'ubicacion', a.ubicacion, 'desde', r.desde, 'hasta', a.hasta,
                            'cierre', a.cierre, 'cama', a.cama, 'aproximada', r.llegada_aproximada)
    from app.espera_inicio(a) r
$$;

-- Tiempo fuera de la unidad dentro de un tramo (salidas que no se deshicieron). Con 0242 los tramos
-- nuevos no lo tienen; los reabiertos antes de 0242 sí, y así se descuenta.
create or replace function app.espera_tiempo_fuera(a public.esperas_de_cama) returns interval
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(least(coalesce(s.cerrada_en, now()), coalesce(a.hasta, now()))
                      - greatest(s.salio_en, a.desde)), interval '0')
    from public.salidas_de_unidad s
   where s.estancia_id = a.estancia_id and s.servicio_id = a.servicio_id
     and s.cierre is distinct from 'deshecho'
     and s.salio_en < coalesce(a.hasta, now())
     and coalesce(s.cerrada_en, now()) > a.desde
$$;
revoke all on function app.espera_tiempo_fuera(public.esperas_de_cama) from public, anon;
grant execute on function app.espera_tiempo_fuera(public.esperas_de_cama) to authenticated;

-- Lo que de verdad esperó el tramo: de desde a hasta (o ahora), sin el tiempo fuera de la unidad.
create or replace function app.espera_duracion(a public.esperas_de_cama) returns interval
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select greatest(coalesce(a.hasta, now()) - a.desde - app.espera_tiempo_fuera(a), interval '0')
$$;
revoke all on function app.espera_duracion(public.esperas_de_cama) from public, anon;
grant execute on function app.espera_duracion(public.esperas_de_cama) to authenticated;

-- Llegada a urgencias: la espera del INGRESO (origen), abierta o cerrada. Misma regla que 0194
-- (las existentes se rellenaron con ella); ahora explícita.
create or replace function app.llegada_urgencias(e public.estancias) returns timestamptz
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.desde from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.origen = 'ingreso'
$$;

create or replace function app.llegada_urgencias_aproximada(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.llegada_aproximada from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.origen = 'ingreso'
$$;

-- ── Operación: dónde espera y desde cuándo (misma firma y reglas que 0195) ─────
-- La hora de llegada es la del inicio de la cadena: si el tramo abierto continúa a otro (regresó de
-- fuera), anotar la hora corrige el inicio, como antes corregía la única fila.
create or replace function app.fn_espera_cama(p_estancia uuid, p_ubicacion text default null,
                                              p_desde timestamptz default null,
                                              p_aproximada boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_ubicacion text := coalesce(left(nullif(regexp_replace(trim(p_ubicacion), '\s+', ' ', 'g'), ''), 40), 'URG');
  e public.estancias;
  a public.esperas_de_cama;
  r public.esperas_de_cama;
begin
  e := app.censo_tomar_estancia(p_estancia);
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.hasta is null for update;
  if a.id is null then
    raise exception 'No está esperando cama' using errcode = 'P0001';
  end if;
  if coalesce(p_aproximada, false) and p_desde is not null then
    raise exception 'O se sabe la hora de llegada o es aproximada, no ambas' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde > now() + interval '2 minutes' then
    raise exception 'La hora de llegada no puede ser después de ahora' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde < now() - interval '72 hours' then
    raise exception 'La hora de llegada es de hace más de 72 horas' using errcode = '22023';
  end if;
  r := app.espera_inicio(a);
  -- Solo la espera del ingreso tiene «llegada» anterior: en las demás (se quedó sin cama después)
  -- la hora no puede ser anterior a cuando se quedó sin cama (cierre de Piso, hallazgo 6).
  if p_desde is not null and r.origen <> 'ingreso'
     and p_desde < least(r.desde, r.creado_en) - interval '2 minutes' then
    raise exception 'La hora no puede ser antes de que se quedara sin cama (%)',
      to_char(least(r.desde, r.creado_en) at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
      using errcode = '22023';
  end if;
  update public.esperas_de_cama
     set ubicacion = v_ubicacion, actualizado_en = now(), actualizado_por = app.personal_actual()
   where id = a.id;
  if coalesce(p_aproximada, false) or p_desde is not null then
    update public.esperas_de_cama
       -- (El inicio de un tramo ya cerrado no pasa de su fin.)
       set desde = least(case when coalesce(p_aproximada, false) and r.origen <> 'ingreso' then least(r.desde, r.creado_en)
                              when coalesce(p_aproximada, false) then least(e.ingreso_en, now())
                              else least(p_desde, now()) end, coalesce(hasta, 'infinity')),
           llegada_aproximada = coalesce(p_aproximada, false),
           actualizado_en = now(), actualizado_por = app.personal_actual()
     where id = r.id;
  end if;
  select * into a from public.esperas_de_cama where id = a.id;
  return app.espera_cama_json(a);
end $$;

-- ── Base del hallazgo 1: llegada de quien recibió cama al ingresar ────────────────
-- Guarda la espera del ingreso ya cerrada: desde = llegada a urgencias (o, si no se sabe, el
-- ingreso, marcada aproximada), hasta = ingreso, cierre = cama (u otro_servicio si su cama es de
-- otro servicio). No la llama nadie todavía: la llamará el embudo de ingreso por urgencias cuando
-- el dueño decida preguntar la llegada siempre. Sin grant: solo desde funciones security definer
-- (el ingreso). La estancia sale de la sesión: debe ser del servicio de quien captura.
create or replace function app.registrar_llegada_urgencias(p_estancia uuid, p_llegada timestamptz,
                                                           p_aproximada boolean default false)
returns public.esperas_de_cama
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  a public.esperas_de_cama;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if coalesce(p_aproximada, false) = (p_llegada is not null) then
    raise exception 'O se sabe la hora de llegada o es aproximada' using errcode = '22023';
  end if;
  if p_llegada > now() + interval '2 minutes' or p_llegada > e.ingreso_en then
    raise exception 'La hora de llegada no puede ser después del ingreso' using errcode = '22023';
  end if;
  if p_llegada < now() - interval '72 hours' then
    raise exception 'La hora de llegada es de hace más de 72 horas' using errcode = '22023';
  end if;
  if e.cama is null and not e.cama_ajena then
    raise exception 'Sin cama: la llegada se anota en su espera (app.fn_espera_cama)' using errcode = 'P0001';
  end if;
  if exists (select from public.esperas_de_cama x where x.estancia_id = e.id and x.origen = 'ingreso') then
    raise exception 'La llegada de este ingreso ya está anotada' using errcode = 'P0001';
  end if;
  insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, origen, desde, hasta, cierre, cama,
                                      llegada_aproximada, creado_por, cerrada_por, cierre_registrado_en,
                                      actualizado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'ingreso', coalesce(p_llegada, e.ingreso_en), e.ingreso_en,
          case when e.cama_ajena then 'otro_servicio' else 'cama' end,
          case when not e.cama_ajena then e.cama end,
          coalesce(p_aproximada, false), app.personal_actual(), app.personal_actual(), now(), app.personal_actual())
  returning * into a;
  return a;
end $$;
revoke all on function app.registrar_llegada_urgencias(uuid, timestamptz, boolean)
  from public, anon, authenticated, service_role;
