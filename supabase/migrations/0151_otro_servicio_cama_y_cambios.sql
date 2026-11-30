-- Otro servicio: cama real, cambio de servicio en las dos direcciones y "¿Va a requerir cirugía?"
-- (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md, secciones 1, 4 y 5).
--
-- 1. Cama de otro servicio. Hasta hoy "estar en cama de otro servicio" era lo mismo que ingresar
--    por la vía "de otro servicio" (via_ingreso), y su cama no se guardaba: viajaba dentro de
--    via_ingreso_detalle ("Medicina Interna · cama 214-B") y el censo decía "Otro". Ahora:
--    · estancias.cama_ajena: la cama del paciente es de OTRO servicio (o aún no se sabe). Nace
--      verdadera al ingresar por "de otro servicio" (disparador censo_cama) y cambia solo con
--      "Pasa a otro servicio" y "Regresa a Ortopedia" (funciones de abajo). La vía de ingreso
--      queda como lo que es: cómo llegó, sin cambiar.
--    · estancias.cama guarda la cama real escrita (texto libre de ese servicio); null = "Sin cama".
--    · La regla de siempre se conserva y se mueve a cama_ajena: esas camas no son del catálogo de
--      Ortopedia, no se validan como únicas contra él, no cuentan en su ocupación ni en sus camas
--      libres y no mueven el rol de tratante (censo_cama, fn_cambiar_cama, ocupacion_servicio,
--      camas_libres, censo_tratante_cama, datos_para_ingreso).
--    · "Sin cama" de otro servicio deja el pendiente "anotar_cama" (nace y se cierra solo).
--    · Estancias existentes: cama_ajena = vía "de otro servicio"; la cama escrita se rescata de
--      via_ingreso_detalle ("… · cama X") y el detalle queda solo con el servicio. Sin tocar estados.
-- 2. public.cambios_de_servicio: registro de cada "Pasa a otro servicio" y "Regresa a Ortopedia"
--    con lo anterior (cama, estado) para deshacer en su plazo (10 min, quien lo hizo o el jefe).
--    Solo inserción salvo la marca de deshecho (que pone su función).
-- 3. Operaciones (security definer, con app.exigir_captura vía censo_tomar_estancia):
--    · fn_pasa_a_otro_servicio: servicio, motivo y cama ("conserva la suya" o la del otro
--      servicio, escrita o "no sé"). Reusa el mecanismo existente de "a cargo de otro servicio"
--      (pendiente + en evolución + actualización diaria). Si se va a una cama del otro servicio su
--      cama de Ortopedia se libera en ese momento.
--    · fn_regresa_ortopedia: cama del catálogo (validada como cualquier cambio de cama: única,
--      intercambio no) o "se queda en la misma" si conservó la suya; cierra "a cargo de otro
--      servicio" con la actualización diaria "Regresa a Ortopedia" de siempre.
--    · fn_deshacer_cambio_servicio: deshace cualquiera de las dos en su plazo.
--    · fn_responder_cirugia: responde la pregunta pendiente "¿Va a requerir cirugía?".
--    · fn_actualizacion_diaria: "regresa_ortopedia" ya no se registra suelto (sin cama): pasa por
--      fn_regresa_ortopedia.

-- ── 1. Cama de otro servicio ───────────────────────────────────────────────────
alter table public.estancias add column cama_ajena boolean not null default false;

create or replace function app.censo_cama() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ocupante record;
begin
  -- Vía "de otro servicio": nace en cama ajena. Corregir la vía corrige también la cama ajena.
  if tg_op = 'INSERT' then
    new.cama_ajena := new.cama_ajena or new.via_ingreso = 'otro_servicio';
  elsif new.via_ingreso is distinct from old.via_ingreso then
    new.cama_ajena := new.via_ingreso = 'otro_servicio';
  end if;
  if new.egreso_en is not null or new.cama is null or new.cama_ajena then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.egreso_en is null and not old.cama_ajena
     and upper(trim(new.cama)) = upper(trim(coalesce(old.cama, ''))) then
    return new;  -- sin cambio de cama
  end if;
  if not coalesce((app.config_censo(new.servicio_id) ->> 'cama_unica')::boolean, true) then
    return new;
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('censo_cama:' || new.servicio_id::text || ':' || upper(trim(new.cama)), 0));
  select e.id, p.nombre_completo into ocupante
    from public.estancias e join public.pacientes p on p.id = e.paciente_id
   where e.servicio_id = new.servicio_id and e.egreso_en is null and not e.cama_ajena
     and upper(trim(e.cama)) = upper(trim(new.cama)) and e.id <> new.id
   limit 1;
  if ocupante.id is not null then
    if tg_op = 'UPDATE' and old.egreso_en is not null then
      new.cama := null;  -- deshacer egreso: la cama ya es de otro paciente; queda en espera
      return new;
    end if;
    raise exception 'La cama % ya está ocupada por %', trim(new.cama), ocupante.nombre_completo
      using errcode = '23505', hint = 'cama_ocupada';
  end if;
  return new;
end $$;
revoke all on function app.censo_cama() from public;

drop trigger censo_cama on public.estancias;
create trigger censo_cama before insert or update of cama, cama_ajena, egreso_en, via_ingreso
  on public.estancias for each row execute function app.censo_cama();

-- Estancias existentes: la cama escrita vivía en el detalle de la vía ("Servicio · cama X").
alter table public.estancias disable trigger estancia_historial;
update public.estancias e
   set cama_ajena = true,
       cama = coalesce(e.cama, nullif(left(trim(substring(e.via_ingreso_detalle from ' · cama (.+)$')), 20), '')),
       via_ingreso_detalle = coalesce(nullif(trim(regexp_replace(e.via_ingreso_detalle, ' · cama .*$', '')), ''),
                                      e.via_ingreso_detalle)
 where e.via_ingreso = 'otro_servicio' and not e.cama_ajena;
-- "cama sin anotar" no es una cama.
update public.estancias e set cama = null
 where e.via_ingreso = 'otro_servicio' and upper(e.cama) = 'SIN ANOTAR';
alter table public.estancias enable trigger estancia_historial;

-- Cambio de cama: la de otro servicio se escribe libre (no se valida contra el catálogo).
create or replace function app.fn_cambiar_cama(p_estancia uuid, p_cama text, p_intercambiar boolean default false,
                                               p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cama text := left(nullif(trim(p_cama), ''), 20);
  e public.estancias;
  o public.estancias;
  v_otra uuid;
  v_anterior text;
begin
  if coalesce(p_intercambiar, false) and v_cama is not null then
    select x.id into v_otra from public.estancias x
     where x.servicio_id = v_servicio and x.egreso_en is null and not x.cama_ajena
       and upper(trim(x.cama)) = upper(v_cama) and x.id <> p_estancia
     limit 1;
  end if;
  if v_otra is not null then
    perform from public.estancias x where x.id in (p_estancia, v_otra) and x.servicio_id = v_servicio
     order by x.id for update;
  end if;
  e := app.censo_tomar_estancia(p_estancia, p_version);
  v_anterior := e.cama;
  if v_otra is not null and not e.cama_ajena then
    select * into o from public.estancias where id = v_otra;
    if o.egreso_en is null and upper(trim(o.cama)) = upper(v_cama) then
      update public.estancias set cama = null where id = e.id;
      update public.estancias set cama = v_anterior where id = o.id;
    else
      v_otra := null;
    end if;
  else
    v_otra := null;
  end if;
  update public.estancias set cama = v_cama where id = e.id returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'version', e.version, 'cama_ajena', e.cama_ajena,
                            'intercambiada_con', v_otra, 'cama_de_la_otra', case when v_otra is not null then v_anterior end);
end $$;

create or replace function app.ocupacion_servicio(servicio uuid)
returns table (estancias_activas integer, en_cama_ajena integer, camas_censables integer, porcentaje numeric,
               en_espera_cama integer, camas_fuente text, sobreocupacion numeric)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.ocupan, o.ajenas, c.camas,
         case when c.camas is not null then round(100.0 * o.ocupan / c.camas, 1) end,
         o.espera, c.fuente,
         case when c.camas is not null then greatest(round(100.0 * o.ocupan / c.camas, 1) - 100, 0) end
    from (select count(*) filter (where not e.cama_ajena)::integer as ocupan,
                 count(*) filter (where e.cama_ajena)::integer as ajenas,
                 count(*) filter (where not e.cama_ajena and e.cama is null)::integer as espera
            from public.estancias e
           where e.servicio_id = ocupacion_servicio.servicio and e.egreso_en is null) o
    cross join lateral app.camas_censables_servicio(ocupacion_servicio.servicio) c
$$;

create or replace function app.camas_libres(servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when exists (select from public.camas c where c.servicio_id = camas_libres.servicio and c.activa) then
      coalesce((select jsonb_agg(c.identificador order by c.orden nulls last, length(c.identificador), c.identificador)
                  from public.camas c
                 where c.servicio_id = camas_libres.servicio and c.activa
                   and not exists (select from public.estancias e
                                    where e.servicio_id = camas_libres.servicio and e.egreso_en is null
                                      and not e.cama_ajena
                                      and upper(trim(e.cama)) = upper(c.identificador))), '[]'::jsonb)
    else
      coalesce((select jsonb_agg(c order by length(c), c)
                  from (select distinct e.cama as c from public.estancias e
                         where e.servicio_id = camas_libres.servicio and e.cama is not null
                           and not e.cama_ajena and e.invalidada_en is null
                           and e.ingreso_en > now() - interval '120 days'
                        except
                        select e.cama from public.estancias e
                         where e.servicio_id = camas_libres.servicio and e.egreso_en is null and e.cama is not null
                           and not e.cama_ajena) x),
               '[]'::jsonb)
  end
$$;

create or replace function app.censo_tratante_cama() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.rol_tratante;
  v uuid;
begin
  if new.egreso_en is not null or not new.tratante_temporal then
    return new;
  end if;
  if new.medico_tratante_id is distinct from old.medico_tratante_id then
    new.tratante_temporal := false;
    return new;
  end if;
  if (old.cama is null or old.cama_ajena) and new.cama is not null and not new.cama_ajena then
    insert into public.rol_tratante (servicio_id, unidad_id) values (new.servicio_id, new.unidad_id)
    on conflict (servicio_id) do nothing;
    select * into r from public.rol_tratante where servicio_id = new.servicio_id for update;
    v := app.asignar_medico_rol(new.servicio_id, app.fecha_merida(now()));
    if v is not null then
      new.medico_tratante_id := v;
      new.tratante_temporal := false;
      new.rol_consumido_orden := (select p.orden_rol from public.personal p where p.id = v);
      new.rol_previo_orden := r.ultimo_orden;
      new.rol_previo_personal_id := r.ultimo_personal_id;
    end if;
  end if;
  return new;
end $$;
revoke all on function app.censo_tratante_cama() from public;
drop trigger censo_tratante_cama on public.estancias;
create trigger censo_tratante_cama before update of cama, cama_ajena, medico_tratante_id on public.estancias
  for each row execute function app.censo_tratante_cama();

-- "Sin cama" en otro servicio: pendiente "Anotar la cama", que se cierra solo al escribirla (o al
-- regresar a una cama de Ortopedia). Nace de regla (no es "nuevo" de nadie) con clave propia.
create or replace function app.censo_anotar_cama() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.egreso_en is not null or new.invalidada_en is not null then
    return null;
  end if;
  if new.cama_ajena and new.cama is null then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave)
    values (new.unidad_id, new.servicio_id, new.id, 'anotar_cama', 'regla',
            'acama_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
    on conflict do nothing;
  else
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = case when new.cama_ajena then 'Cama anotada: ' || new.cama
                              else 'En cama de Ortopedia' end
     where estancia_id = new.id and tipo = 'anotar_cama' and estado = 'abierto';
  end if;
  return null;
end $$;
revoke all on function app.censo_anotar_cama() from public;
create trigger censo_anotar_cama after insert or update of cama, cama_ajena on public.estancias
  for each row execute function app.censo_anotar_cama();

-- Existentes en otro servicio sin cama conocida: su pendiente "Anotar la cama".
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave)
select e.unidad_id, e.servicio_id, e.id, 'anotar_cama', 'regla',
       'acama_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)
  from public.estancias e
 where e.cama_ajena and e.cama is null and e.egreso_en is null and e.invalidada_en is null
on conflict do nothing;

-- Datos para el ingreso: camas ocupadas de Ortopedia (las de otro servicio no cuentan).
do $$
declare
  def text := pg_get_functiondef('app.datos_para_ingreso()'::regprocedure);
  nueva text := replace(def, 'and e.via_ingreso <> ''otro_servicio''', 'and not e.cama_ajena');
begin
  if nueva = def then
    raise exception 'app.datos_para_ingreso cambió: revisa el filtro de camas ocupadas';
  end if;
  execute nueva;
end $$;

-- ── 2. Registro de cambios de servicio ─────────────────────────────────────────
create table public.cambios_de_servicio (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  secuencia bigint generated always as identity,
  sentido text not null check (sentido in ('pasa', 'regresa')),
  -- "Pasa": a qué servicio y por qué (texto corto). "Regresa": el servicio que lo tenía.
  servicio_destino text check (length(trim(servicio_destino)) between 1 and 100),
  motivo text check (length(trim(motivo)) between 1 and 300),
  cama_anterior text,
  cama_ajena_anterior boolean not null,
  cama_nueva text,
  cama_ajena_nueva boolean not null,
  estado_anterior public.estado_estancia not null,
  estado_motivo_anterior text,
  estado_manual_anterior boolean not null,
  -- "Pasa": el pendiente "a cargo de otro servicio" (creado aquí o el que ya estaba abierto).
  -- "Regresa": el que se cerró.
  pendiente_id uuid references public.pendientes (id),
  pendiente_creado boolean not null default false,
  actualizacion_id uuid references public.pendiente_actualizaciones (id),
  creado_en timestamptz not null default now(),
  creado_por uuid,
  deshecho_en timestamptz,
  deshecho_por uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecho_por, servicio_id) references public.personal (id, servicio_id),
  check (sentido = 'regresa' or (servicio_destino is not null and motivo is not null)),
  check (deshecho_en is not null or deshecho_por is null)
);
create index cambios_de_servicio_estancia on public.cambios_de_servicio (estancia_id, secuencia desc);

-- Solo inserción; lo único que cambia, una vez, es la marca de deshecho.
create or replace function app.cambio_servicio_fijo() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un cambio de servicio no se borra' using errcode = 'P0001';
  end if;
  if old.deshecho_en is not null
     or (to_jsonb(new) - array['deshecho_en', 'deshecho_por']) is distinct from
        (to_jsonb(old) - array['deshecho_en', 'deshecho_por']) then
    raise exception 'Un cambio de servicio no se edita: se deshace en su plazo' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.cambio_servicio_fijo() from public;
create trigger fijo before update or delete on public.cambios_de_servicio
  for each row execute function app.cambio_servicio_fijo();

alter table public.cambios_de_servicio enable row level security;
alter table public.cambios_de_servicio force row level security;
revoke all on public.cambios_de_servicio from anon, authenticated;
revoke delete, truncate on public.cambios_de_servicio from service_role;
grant select on public.cambios_de_servicio to authenticated;
create policy cambios_de_servicio_leer on public.cambios_de_servicio for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.cambios_de_servicio');

-- ── 3. Operaciones ─────────────────────────────────────────────────────────────
-- Pasa a otro servicio / manejo conjunto. p_conserva: sigue en su cama; si no, p_cama es la del
-- otro servicio (null = "no sé": queda "Sin cama" y el pendiente de anotarla).
create or replace function app.fn_pasa_a_otro_servicio(p_estancia uuid, p_servicio text, p_motivo text,
                                                       p_conserva boolean default true, p_cama text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_servicio text := left(nullif(trim(p_servicio), ''), 100);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_cama text := upper(left(nullif(trim(p_cama), ''), 20));
  v_previo public.pendientes;
  p public.pendientes;
  c public.cambios_de_servicio;
  antes public.estancias := e;
begin
  if v_servicio is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if v_motivo is null then
    raise exception 'Escribe el motivo: es obligatorio' using errcode = '22023';
  end if;
  if p_conserva is null then
    raise exception 'Indica si conserva su cama o pasa a una cama del otro servicio' using errcode = '22023';
  end if;
  select * into v_previo from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto';
  -- El mecanismo de siempre: pendiente "a cargo de otro servicio", en evolución, actualización diaria.
  perform app.fn_a_cargo_otro_servicio(e.id, v_motivo, v_servicio);
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto';
  if not p_conserva then
    -- Su cama de Ortopedia se libera en este momento.
    update public.estancias set cama_ajena = true, cama = v_cama where id = e.id;
  end if;
  select * into e from public.estancias where id = e.id;
  insert into public.cambios_de_servicio
    (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, motivo, cama_anterior, cama_ajena_anterior,
     cama_nueva, cama_ajena_nueva, estado_anterior, estado_motivo_anterior, estado_manual_anterior,
     pendiente_id, pendiente_creado, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'pasa', v_servicio, v_motivo, antes.cama, antes.cama_ajena,
          e.cama, e.cama_ajena, antes.estado, antes.estado_motivo, antes.estado_manual,
          p.id, v_previo.id is null, app.personal_actual())
  returning * into c;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'pendiente_id', p.id, 'estado', e.estado,
                            'cama', e.cama, 'cama_ajena', e.cama_ajena, 'cama_liberada',
                            case when antes.cama is not null and not antes.cama_ajena and e.cama_ajena then antes.cama end,
                            'version', e.version);
end $$;

-- Regresa a Ortopedia: cama del catálogo (o escrita; validada como cualquier cambio de cama),
-- null = en espera, o p_misma = se queda en la misma (solo si conservó su cama de Ortopedia).
create or replace function app.fn_regresa_ortopedia(p_estancia uuid, p_cama text default null,
                                                    p_misma boolean default false, p_nota text default null,
                                                    p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_cama text := upper(left(nullif(trim(p_cama), ''), 20));
  p public.pendientes;
  c public.cambios_de_servicio;
  v_actualizacion uuid;
  antes public.estancias := e;
begin
  if p_clave_idempotencia is not null then
    select x.* into c from public.cambios_de_servicio x
      join public.pendiente_actualizaciones u on u.id = x.actualizacion_id
     where u.clave_idempotencia = p_clave_idempotencia and x.estancia_id = e.id;
    if c.id is not null then
      return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                                'cama_ajena', e.cama_ajena, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto' for update;
  if p.id is null and not e.cama_ajena then
    raise exception 'Ya está a cargo de Ortopedia en su cama' using errcode = 'P0001';
  end if;
  if coalesce(p_misma, false) then
    if e.cama_ajena then
      raise exception 'Su cama es de otro servicio: elige una cama de Ortopedia' using errcode = '22023';
    end if;
  else
    -- Cama de Ortopedia: el disparador censo_cama valida que esté libre (cama única).
    update public.estancias set cama_ajena = false, cama = v_cama where id = e.id;
  end if;
  if p.id is not null then
    -- La actualización diaria "Regresa a Ortopedia" de siempre, que cierra "a cargo de otro servicio".
    insert into public.pendiente_actualizaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia, creado_por)
    values (e.unidad_id, e.servicio_id, p.id, e.id, app.fecha_bitacora(now()), 'regresa_ortopedia',
            left(nullif(trim(p_nota), ''), 1000), p_clave_idempotencia, app.personal_actual())
    returning id into v_actualizacion;
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Regresa a Ortopedia'
     where id = p.id;
    update public.estancias set estado_motivo = 'Regresó a Ortopedia'
     where id = e.id and estado = 'en_evolucion';
  end if;
  select * into e from public.estancias where id = e.id;
  insert into public.cambios_de_servicio
    (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, cama_anterior, cama_ajena_anterior,
     cama_nueva, cama_ajena_nueva, estado_anterior, estado_motivo_anterior, estado_manual_anterior,
     pendiente_id, actualizacion_id, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'regresa',
          coalesce(left(nullif(trim(p.datos ->> 'servicio'), ''), 100),
                   case when e.via_ingreso = 'otro_servicio' then left(e.via_ingreso_detalle, 100) end),
          antes.cama, antes.cama_ajena, e.cama, e.cama_ajena,
          antes.estado, antes.estado_motivo, antes.estado_manual, p.id,
          v_actualizacion, app.personal_actual())
  returning * into c;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                            'cama_ajena', e.cama_ajena, 'repetida', false, 'version', e.version);
end $$;

-- Deshacer un cambio de servicio: 10 minutos, quien lo hizo o el jefe. Regresa cama y estado.
create or replace function app.fn_deshacer_cambio_servicio(p_cambio uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  c public.cambios_de_servicio;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
begin
  select x.estancia_id into v_estancia from public.cambios_de_servicio x
   where x.id = p_cambio and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Cambio de servicio no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into c from public.cambios_de_servicio where id = p_cambio for update;
  if c.deshecho_en is not null then
    return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                              'cama_ajena', e.cama_ajena, 'repetido', true);
  end if;
  if c.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo hizo (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if c.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; registra el cambio contrario' using errcode = 'P0001';
  end if;
  if exists (select from public.cambios_de_servicio x
              where x.estancia_id = c.estancia_id and x.secuencia > c.secuencia and x.deshecho_en is null) then
    raise exception 'Hubo otro cambio de servicio después; deshaz primero el más reciente' using errcode = 'P0001';
  end if;

  if c.sentido = 'pasa' then
    if c.pendiente_creado then
      update public.pendientes
         set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el cambio de servicio'
       where id = c.pendiente_id and estado = 'abierto';
    end if;
  elsif c.pendiente_id is not null then
    -- Regresa: vuelve a estar a cargo del otro servicio (el mismo pendiente, encadenado).
    select * into p from public.pendientes where id = c.pendiente_id;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                   creado_por)
    values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
            p.datos || jsonb_build_object('deshace', p.id), app.personal_actual())
    on conflict do nothing
    returning * into n;
    if n.id is not null then
      insert into public.pendiente_actualizaciones
        (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, texto, creado_por)
      values (e.unidad_id, e.servicio_id, n.id, e.id, app.fecha_bitacora(now()),
              'Se deshizo «Regresa a Ortopedia»', app.personal_actual());
    end if;
  end if;
  -- Cama: la de antes. Si su cama de Ortopedia ya la ocupó otro paciente, censo_cama lo impide.
  update public.estancias set cama_ajena = c.cama_ajena_anterior, cama = c.cama_anterior where id = e.id;
  update public.estancias
     set estado = c.estado_anterior, estado_manual = c.estado_manual_anterior, estado_motivo = c.estado_motivo_anterior
   where id = e.id;
  perform app.recalcular_estado(e.id);
  update public.cambios_de_servicio set deshecho_en = now(), deshecho_por = app.personal_actual() where id = c.id;
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                            'cama_ajena', e.cama_ajena, 'repetido', false, 'version', e.version);
end $$;

-- "Regresa a Ortopedia" ya no se registra suelto: necesita la cama (fn_regresa_ortopedia).
do $$
declare
  def text := pg_get_functiondef('app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid)'::regprocedure);
  viejo text := $v$  if p_valor = 'regresa_ortopedia' and p.id is null then
    raise exception 'Solo regresa a Ortopedia quien está a cargo de otro servicio' using errcode = '22023';$v$;
  nuevo text := $v$  if p_valor = 'regresa_ortopedia' then
    raise exception 'Para regresar a Ortopedia indica la cama («Regresa a Ortopedia»)' using errcode = '22023';$v$;
begin
  if position(viejo in def) = 0 then
    raise exception 'app.fn_actualizacion_diaria cambió: revisa la regla de regresa_ortopedia';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- "¿Va a requerir cirugía?" pendiente (ingreso por otro servicio con "No se sabe").
-- Sí: entra al protocolo prequirúrgico (fn_requiere_protocolo) y deja de pedir la actualización
-- diaria de otro servicio. No: seguimiento con actualización diaria (sin protocolo).
create or replace function app.fn_responder_cirugia(p_estancia uuid, p_requiere boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  if p_requiere is null then
    raise exception 'Indica si va a requerir cirugía' using errcode = '22023';
  end if;
  if p_requiere and e.via_ingreso = 'posquirurgico' then
    raise exception 'El posquirúrgico no lleva protocolo prequirúrgico' using errcode = '22023';
  end if;
  update public.pendientes
     set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
         cierre_nota = case when p_requiere then 'Sí va a requerir cirugía'
                            else 'No requiere cirugía: seguimiento con actualización diaria' end
   where estancia_id = e.id and tipo = 'preguntar_cirugia' and estado = 'abierto';
  if p_requiere then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Requiere cirugía: entra al protocolo prequirúrgico'
     where estancia_id = e.id and tipo = 'a_cargo_otro_servicio' and estado = 'abierto';
    update public.estancias
       set estado = 'recien_ingresado', estado_manual = false, estado_motivo = null
     where id = e.id and estado = 'en_evolucion';
    e := app.fn_requiere_protocolo(e.id, true);
    perform app.asegurar_pendientes_regla(e, true);  -- idempotente; por si ya tenía protocolo
  else
    e := app.fn_requiere_protocolo(e.id, false);
  end if;
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'estado', e.estado, 'requiere_protocolo', e.requiere_protocolo,
                            'version', e.version);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.fn_pasa_a_otro_servicio(uuid, text, text, boolean, text) from public;
grant execute on function app.fn_pasa_a_otro_servicio(uuid, text, text, boolean, text) to authenticated;
revoke all on function app.fn_regresa_ortopedia(uuid, text, boolean, text, uuid) from public;
grant execute on function app.fn_regresa_ortopedia(uuid, text, boolean, text, uuid) to authenticated;
revoke all on function app.fn_deshacer_cambio_servicio(uuid) from public;
grant execute on function app.fn_deshacer_cambio_servicio(uuid) to authenticated;
revoke all on function app.fn_responder_cirugia(uuid, boolean) from public;
grant execute on function app.fn_responder_cirugia(uuid, boolean) to authenticated;
