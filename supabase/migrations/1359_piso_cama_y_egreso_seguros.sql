-- 1359 · Piso: una cama, un paciente; y cada egreso, cada «Deshacer» y cada cama liberada son los que la persona nombró.
--
-- Vale siempre, también con la protección de guardados apagada y con pantallas de la versión anterior:
--  1. A quien está en otro servicio no se le pone una cama de este: para eso está «Regresa a Ortopedia». La cama que le
--     presta el otro servicio puede llamarse igual que una de aquí y sigue sin ocuparla (0556).
--  2. Un egreso se contesta «repetido» solo a la misma persona con los mismos datos. A los demás se les dice quién lo
--     egresó, cuándo y qué quedó.
--  3. «Deshacer» un egreso deshace ese egreso (p_egreso, la hora de captura que contestó la base): cualquiera hasta el
--     siguiente corte; después solo el jefe y con motivo. El que registró otra persona, además, diciendo cuál y confirmado
--     a propósito (p_de_otra_persona); sin eso contesta quién lo registró y cuándo. «Egresos de hoy» dice qué toca a quien mira.
--  4. Liberar una cama, estando fuera o al salir, libera la que se nombró (p_cama).
--
-- Los parámetros nuevos van al final y son opcionales: quien no los manda sigue igual, salvo por estas reglas.
-- public.camas_por_aclarar: camas de este servicio que ya estaban anotadas en alguien que está en otro. Esta migración no
-- mueve a nadie: las apunta para que se vean, cuenten como ocupadas y una persona las corrija cambiando de cama a uno.

create table public.camas_por_aclarar (
  estancia_id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  cama text not null check (length(trim(cama)) between 1 and 20),
  anotada_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id)
);
comment on table public.camas_por_aclarar is
  'Camas de este servicio que al llegar 1359 estaban anotadas en alguien que está en otro servicio. Deja de contar en cuanto cambia de cama.';
create index camas_por_aclarar_servicio on public.camas_por_aclarar (servicio_id);
alter table public.camas_por_aclarar enable row level security;
alter table public.camas_por_aclarar force row level security;
revoke all on public.camas_por_aclarar from public, anon, authenticated, service_role;
grant select on public.camas_por_aclarar to authenticated;
create policy camas_por_aclarar_leer on public.camas_por_aclarar for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.camas_por_aclarar', llaves => '{estancia_id}');

-- ¿Esa cama es de este servicio? La del catálogo; sin catálogo, la que ha usado un paciente propio en 120 días (como
-- app.camas_libres). En los dos casos, también la que ahora ocupa un paciente propio.
create function app.cama_del_servicio(p_servicio uuid, p_cama text) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.camas c where c.servicio_id = p_servicio and c.activa
                    and upper(c.identificador) = upper(trim(p_cama)))
      or exists (select from public.estancias e
                  where e.servicio_id = p_servicio and not e.cama_ajena and upper(trim(e.cama)) = upper(trim(p_cama))
                    and (e.egreso_en is null
                         or (e.invalidada_en is null and e.ingreso_en > now() - interval '120 days'
                             and not exists (select from public.camas c where c.servicio_id = p_servicio and c.activa))))
$$;

-- Con la sesión de quien lee: la fila la acota la política de la tabla.
create function app.cama_por_aclarar(p_estancia uuid, p_servicio uuid, p_cama text) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.camas_por_aclarar c
                  where c.estancia_id = p_estancia and c.servicio_id = p_servicio
                    and upper(trim(c.cama)) = upper(trim(p_cama)))
$$;

-- La apuntó «Cambio de cama» cuando ya estaba en otro servicio: su último cambio movió la cama y no el servicio.
create function app.apuntar_camas_por_aclarar() returns integer
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
  v_n integer;
begin
  for s in select x.id, x.unidad_id from public.servicios x loop
    insert into public.camas_por_aclarar (estancia_id, unidad_id, servicio_id, cama)
    select e.id, e.unidad_id, e.servicio_id, e.cama
      from public.estancias e
     where e.servicio_id = s.id and e.unidad_id = s.unidad_id and e.cama_ajena and e.cama is not null and e.invalidada_en is null
       and (e.egreso_en is null or e.egreso_capturado_en > now() - interval '2 days')
       and app.cama_del_servicio(s.id, e.cama)
       and (select b.operacion = 'U' and not b.campos @> '{cama_ajena}'
              from auditoria.cambios b
             where b.tabla = 'public.estancias' and b.registro_id = e.id and b.servicio_id = e.servicio_id
               and b.campos && '{cama,cama_ajena}'
             order by b.ocurrido_en desc, b.id desc limit 1)
    on conflict do nothing;
    get diagnostics v_n = row_count;
    n := n + v_n;
  end loop;
  return n;
end $$;
select app.apuntar_camas_por_aclarar();
-- Después de apuntar lo de antes: al llegar la migración no se avisa a ninguna pantalla.
create trigger en_vivo after insert or update on public.camas_por_aclarar
  for each row execute function app.en_vivo_avisar('estancia_id');

-- ── Quién y cuándo, en palabras ────────────────────────────────────────────────
-- Recibe {por, en} como lo da app.guardado_ultimo_cambio y el verbo: «Lo cambió R3 Beto Ficticio a las 11:20», con la fecha
-- si no fue hoy, o «Lo cambiaste tú a las 11:20».
create function app.texto_quien_y_cuando(p jsonb, p_el text, p_tu text) returns text
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := app.zona_horaria_sesion();
  v_en timestamp := (p ->> 'en')::timestamptz at time zone v_zona;
begin
  if v_en is null then
    return null;
  end if;
  return case when (p #>> '{por,tu}')::boolean then 'Lo ' || p_tu || ' tú'
              else 'Lo ' || p_el || ' ' || coalesce(nullif(concat_ws(' ', p #>> '{por,grado}', p #>> '{por,nombre}'), ''), 'otra persona') end
         || case when v_en::date = (now() at time zone v_zona)::date then '' else to_char(v_en, '" el "DD/MM') end
         || to_char(v_en, '" a las "HH24:MI');
end $$;

-- Qué egreso quedó: «traslado a Hospital Dos, en ambulancia. Lo registró R3 Beto Ficticio a las 11:20.»
create function app.texto_del_egreso(p_estancia uuid) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  e public.estancias;
  v_zona text := app.zona_horaria_sesion();
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = a.servicio_id;
  return case e.egreso_tipo when 'alta' then 'alta a su casa' when 'alta_voluntaria' then 'alta voluntaria'
              when 'defuncion' then 'defunción' when 'traslado' then 'traslado a otra unidad'
              when 'cambio_servicio' then 'pasó a otro servicio' else 'se anuló el registro' end
         || coalesce(' (' || e.egreso_destino || coalesce(', cama ' || e.egreso_cama_destino, '') || ')', '')
         || case e.egreso_medio when 'ambulancia' then ', en ambulancia' when 'propios_medios' then ', por sus medios' else '' end
         || case when e.egreso_registrado_despues then
              ', con hora de salida ' || to_char(e.egreso_en at time zone v_zona, 'DD/MM HH24:MI') else '' end
         || '. ' || app.texto_quien_y_cuando(jsonb_build_object(
              'por', app.guardado_quien(e.egreso_registrado_por), 'en', coalesce(e.egreso_capturado_en, e.egreso_en)),
              'registró', 'registraste') || '.';
end $$;

-- El egreso que se quiso guardar no es el que hay: no se guardó nada. La pista y el detalle, como app.avisar_egreso (1309).
create function app.avisar_ya_egresado(p_estancia uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  e public.estancias;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = a.servicio_id;
  if e.egreso_en is null then
    return;
  end if;
  raise exception 'Ya estaba egresado: % Lo que pusiste no se guardó.', app.texto_del_egreso(e.id)
    using errcode = 'P0001', hint = 'egresado',
          detail = jsonb_build_object('egreso', jsonb_build_object(
            'tipo', e.egreso_tipo, 'por', app.guardado_quien(e.egreso_registrado_por),
            'en', coalesce(e.egreso_capturado_en, e.egreso_en)))::text;
end $$;

revoke all on function app.cama_del_servicio(uuid, text), app.cama_por_aclarar(uuid, uuid, text), app.apuntar_camas_por_aclarar(),
  app.texto_quien_y_cuando(jsonb, text, text), app.texto_del_egreso(uuid), app.avisar_ya_egresado(uuid)
  from public, anon, authenticated, service_role;
-- app.camas_libres corre con la sesión de quien lee.
grant execute on function app.cama_por_aclarar(uuid, uuid, text) to authenticated, service_role;

-- ── 1 · Una cama, un paciente ─────────────────────────────────────────────────────────────────
-- Cambia: cuenta como ocupada la cama por aclarar (censo_cama, camas_libres) y censo_del_dia las nombra.
CREATE OR REPLACE FUNCTION app.censo_cama()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ocupante record;
begin
  -- Vía "de otro servicio": nace en cama ajena. Corregir la vía corrige también la cama ajena.
  if tg_op = 'INSERT' then
    -- «Pasa a cargo de Ortopedia» con cama nueva (0558): la cama es de Ortopedia.
    new.cama_ajena := new.cama_ajena
                      or (new.via_ingreso = 'otro_servicio'
                          and coalesce(current_setting('app.ingreso_cama_propia', true), '') <> 'on');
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
    from public.estancias e join public.pacientes p on p.id = e.paciente_id and p.unidad_id = new.unidad_id
   where e.servicio_id = new.servicio_id and e.egreso_en is null
     and (not e.cama_ajena or app.cama_por_aclarar(e.id, e.servicio_id, e.cama))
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
end $function$;

CREATE OR REPLACE FUNCTION app.camas_libres(servicio uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select case
    when exists (select from public.camas c where c.servicio_id = camas_libres.servicio and c.activa) then
      coalesce((select jsonb_agg(c.identificador order by c.orden nulls last, length(c.identificador), c.identificador)
                  from public.camas c
                 where c.servicio_id = camas_libres.servicio and c.activa
                   and not exists (select from public.estancias e
                                    where e.servicio_id = camas_libres.servicio and e.egreso_en is null
                                      and (not e.cama_ajena or app.cama_por_aclarar(e.id, e.servicio_id, e.cama))
                                      and upper(trim(e.cama)) = upper(c.identificador))), '[]'::jsonb)
    else
      coalesce((select jsonb_agg(c order by length(c), c)
                  from (select distinct e.cama as c from public.estancias e
                         where e.servicio_id = camas_libres.servicio and e.cama is not null
                           and not e.cama_ajena and e.invalidada_en is null
                           and e.ingreso_en > now() - interval '120 days'
                        union
                        -- Liberada por una salida de la unidad (0191): la estancia ya no la tiene.
                        select s.cama_liberada from public.salidas_de_unidad s
                         where s.servicio_id = camas_libres.servicio and s.cama_liberada is not null
                           and s.cama_liberada_en > now() - interval '120 days'
                        except
                        select e.cama from public.estancias e
                         where e.servicio_id = camas_libres.servicio and e.egreso_en is null and e.cama is not null
                           and (not e.cama_ajena or app.cama_por_aclarar(e.id, e.servicio_id, e.cama))) x),
               '[]'::jsonb)
  end
$function$;

CREATE OR REPLACE FUNCTION app.censo_del_dia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), cfg as materialized (
  select app.config_censo((select id from s)) as conf
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_local(desde, app.zona_horaria_sesion()) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'zona_horaria', app.zona_horaria_sesion(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', (select conf from cfg), 'config_labs', app.config_labs((select id from s)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  -- 1359 · Quien está en otro servicio con una cama de aquí anotada, para decir con quién la comparte.
  'camas_por_aclarar', coalesce((select jsonb_agg(c.estancia_id) from public.camas_por_aclarar c
                                  where c.servicio_id = (select id from s)), '[]'::jsonb),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) - interval '24 hours' and e.ingreso_en < (select desde from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by e.cama nulls last, e.ingreso_en)
                           from public.estancias e
                           join app.censo_filas() f on f.estancia_id = e.id
                          where e.servicio_id = (select id from s) and e.egreso_en is null), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo,
                                        'egreso_medio', e.egreso_medio,
                                        'registrado_despues', e.egreso_registrado_despues)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s) and e.invalidada_en is null
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9), 'planeada_cie9', app.cie9_de_cirugia(c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9), 'realizada_cie9', app.cie9_de_cirugia(c.procedimiento_realizado_cie9, c.procedimiento_realizado_id),
             'mayor', (select h from app.cirugia_hb_control_de(c, (select conf from cfg) -> 'hb_control_cie10') h),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cirujano_id and m.servicio_id = c.servicio_id),
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id and so.servicio_id = c.servicio_id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
)
$function$;

-- En vivo: la tabla nueva entra a la huella.
CREATE OR REPLACE FUNCTION app.en_vivo_version()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz := now() - interval '1 day';
  v_vivas uuid[];
  v_pacientes uuid[];
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  -- Los internamientos que las pantallas enseñan: vivos, o que cambiaron (egreso) en el día.
  select coalesce(array_agg(e.id), '{}'), coalesce(array_agg(distinct e.paciente_id), '{}')
    into v_vivas, v_pacientes
    from public.estancias e
   where e.servicio_id = v_servicio and (e.egreso_en is null or e.actualizado_en > v_desde);

  -- Cada renglón: «conteo.suma del hash del xmin» de una tabla que avisa.
  return md5(concat_ws('|',
    -- El paciente y su internamiento.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.estancias x
      where x.servicio_id = v_servicio and x.id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pacientes x
      where x.servicio_id = v_servicio and x.id = any (v_pacientes)),
    -- Pendientes: los de los internamientos a la vista y los abiertos de todo el servicio.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendientes x
      where x.servicio_id = v_servicio and (x.estancia_id = any (v_vivas) or x.estado = 'abierto')),
    -- Lo demás de cada internamiento a la vista (0590, 0599, 0690).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_asignaciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_tomas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_solicitudes x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_prioridades x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_actualizaciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pase_vistos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.altas_iniciadas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.altas_diferidas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.protocolo_inicios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.laboratorios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.laboratorios_personalizados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.esperas_de_cama x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoraciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.manejos_conjuntos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_series x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_serie_vueltas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_resultados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_resultados_agregados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_envios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_aplazamientos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_serie_cambios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    -- Estudios y fotos: el adjunto y su archivo (que queda listo o se anula después; 0700). El
    -- conteo de archivos listos va aparte del xmin: si la reserva y la confirmación cayeran en la
    -- misma transacción (solo pasa en las pruebas SQL), el xmin no se movería y el listo sí.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
            || '.' || coalesce(sum(hashtext(a.xmin::text)::bigint), 0)
            || '.' || count(a.subido_en)
       from public.adjuntos x
       left join public.archivos a on a.id = x.archivo_id and a.servicio_id = x.servicio_id
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.baterias_laboratorio x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.estancia_estados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.estancia_egresos_deshechos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.salidas_de_unidad x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.salidas_operado x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.cambios_de_servicio x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.cirugias x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.cirugia_preparacion x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.programar_eventos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.programar_detenciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.protocolo_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.labs_alterados_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.camas_por_aclarar x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.formatos_emitidos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.entrega_vigilar x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_pedidos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_vueltas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_pelotas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_decisiones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    -- Lo que no es de un paciente: todo lo del servicio.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.camas x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.configuracion_servicio x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.entregas_guardia x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.acuses_entrega x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.entregas_pedidas x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.guardia_asignaciones x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.prioridad_no_se_pudo x
      where x.servicio_id = v_servicio)));
end $function$;

drop function app.fn_cambiar_cama(uuid, text, boolean, integer);
CREATE OR REPLACE FUNCTION app.fn_cambiar_cama(p_estancia uuid, p_cama text, p_intercambiar boolean DEFAULT false, p_version integer DEFAULT NULL::integer, p_de_otro_servicio boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
  -- 1359 · A quien está en otro servicio no se le pone cama de aquí, y al que ya regresó no se le anota una de allá.
  -- Sin saber qué veía la pantalla (versión anterior), basta que la cama sea de este servicio.
  if coalesce(p_de_otro_servicio <> e.cama_ajena,
              e.cama_ajena and v_cama is not null and upper(v_cama) is distinct from upper(trim(e.cama))
                and app.cama_del_servicio(v_servicio, v_cama)) then
    raise exception 'No se cambió la cama: %.% %',
      case when e.cama_ajena then 'el paciente está ' || coalesce('con ' || (
              select m.servicio_conjunto from public.manejos_conjuntos m
               where m.estancia_id = e.id and m.servicio_id = v_servicio and m.concluido_en is null), 'en otro servicio')
                || coalesce(', en la cama ' || e.cama, ', sin cama anotada')
           else 'el paciente ya regresó a este servicio' || coalesce(' y está en la ' || e.cama, ' y espera cama') end,
      coalesce(' ' || app.texto_quien_y_cuando(
        app.guardado_ultimo_cambio('public.estancias', e.id, array['cama_ajena']), 'cambió', 'cambiaste') || '.', ''),
      case when e.cama_ajena then 'Para ponerlo en una cama de aquí, usa «Regresa a Ortopedia».'
           else 'Vuelve a elegir la cama.' end
      using errcode = 'P0001', hint = 'cambio_de_servicio';
  end if;
  v_anterior := e.cama;
  if v_otra is not null and not e.cama_ajena then
    select * into o from public.estancias where id = v_otra and servicio_id = v_servicio;
    if o.egreso_en is null and upper(trim(o.cama)) = upper(v_cama) then
      update public.estancias set cama = null where id = e.id and servicio_id = v_servicio;
      update public.estancias set cama = v_anterior where id = o.id and servicio_id = v_servicio;
    else
      v_otra := null;
    end if;
  else
    v_otra := null;
  end if;
  update public.estancias set cama = v_cama where id = e.id and servicio_id = v_servicio returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'version', e.version, 'cama_ajena', e.cama_ajena,
                            'intercambiada_con', v_otra, 'cama_de_la_otra', case when v_otra is not null then v_anterior end);
end $function$;
revoke all on function app.fn_cambiar_cama(uuid, text, boolean, integer, boolean) from public, anon, service_role;
grant execute on function app.fn_cambiar_cama(uuid, text, boolean, integer, boolean) to authenticated;

CREATE OR REPLACE FUNCTION app.fn_pasa_a_otro_servicio(p_estancia uuid, p_servicio text, p_motivo text, p_conserva boolean DEFAULT true, p_cama text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_servicio text := left(nullif(trim(p_servicio), ''), 100);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_cama text := upper(nullif(trim(p_cama), ''));
  v_previo public.manejos_conjuntos;
  m public.manejos_conjuntos;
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
  -- 1359 · Su cama de aquí no pasa a contarse como del otro servicio: si se queda en ella, la conserva.
  if not p_conserva and not e.cama_ajena and v_cama = upper(trim(e.cama)) then
    raise exception 'La % es su cama de este servicio: elige que se queda en ella, o escribe la del otro servicio.', e.cama
      using errcode = '22023', hint = 'cama_de_aqui';
  end if;
  select * into v_previo from public.manejos_conjuntos x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.concluido_en is null;
  m := app.manejo_conjunto_iniciar(e, v_servicio, v_motivo, 'pasa');
  if not p_conserva then
    -- Su cama de Ortopedia se libera en este momento.
    update public.estancias set cama_ajena = true, cama = v_cama where id = e.id and servicio_id = e.servicio_id;
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = e.servicio_id;
  insert into public.cambios_de_servicio
    (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, motivo, cama_anterior, cama_ajena_anterior,
     cama_nueva, cama_ajena_nueva, estado_anterior, estado_motivo_anterior, estado_manual_anterior,
     manejo_id, manejo_creado, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'pasa', v_servicio, v_motivo, antes.cama, antes.cama_ajena,
          e.cama, e.cama_ajena, antes.estado, antes.estado_motivo, antes.estado_manual,
          m.id, v_previo.id is distinct from m.id, app.personal_actual())
  returning * into c;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'manejo_id', m.id, 'estado', e.estado,
                            'cama', e.cama, 'cama_ajena', e.cama_ajena, 'cama_liberada',
                            case when antes.cama is not null and not antes.cama_ajena and e.cama_ajena then antes.cama end,
                            'version', e.version);
end $function$;

-- ── 2 · El egreso dice lo que de verdad quedó ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.fn_egresar_censo(p_estancia uuid, p_tipo tipo_egreso, p_medio medio_egreso DEFAULT NULL::medio_egreso, p_ambulancia text DEFAULT NULL::text, p_pendientes text DEFAULT NULL::text, p_decisiones jsonb DEFAULT '[]'::jsonb, p_destino text DEFAULT NULL::text, p_egreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  d record;
  n integer := 0;
  v_ambulancia text := coalesce(p_ambulancia, 'disponible');
  v_destino text := app.texto_destino(p_destino);
  v_prio jsonb;
  v_quedan jsonb;
  v_n integer;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  if p_tipo = 'registro_invalido' then
    raise exception 'Un registro inválido se retira o se anula, no se egresa' using errcode = '22023';
  end if;
  -- 1359 · Con el renglón apartado: dos a la vez se contestan uno tras otro.
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  -- 1359 · Solo es «repetido» el mismo egreso de la misma persona, y contesta la hora que quedó. Lo demás no se guardó:
  -- dice quién, cuándo y qué quedó.
  if e.egreso_en is not null then
    if e.egreso_registrado_por is distinct from app.personal_actual() or e.egreso_tipo <> p_tipo
       or e.egreso_medio is distinct from p_medio or e.egreso_destino is distinct from v_destino
       or (p_medio = 'ambulancia' and v_ambulancia <> 'disponible') then
      perform app.avisar_ya_egresado(e.id);
    end if;
    return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', true, 'estado', e.estado,
                              'pendientes_cerrados', 0, 'egreso_en', e.egreso_en,
                              'egreso_capturado_en', e.egreso_capturado_en,
                              'registrado_despues', e.egreso_registrado_despues, 'destino', e.egreso_destino);
  end if;
  if p_egreso_en is not null and p_egreso_en > now() then
    raise exception 'La hora del egreso no puede ser futura' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < now() - interval '72 hours' then
    raise exception 'La hora del egreso no puede ser de hace más de 72 horas' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < e.ingreso_en then
    raise exception 'La hora del egreso no puede ser anterior al ingreso' using errcode = '22023';
  end if;
  if p_tipo = 'defuncion' and p_medio is not null then
    raise exception 'El medio de egreso no aplica en defunción' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and p_medio is not null then
    raise exception 'El medio de egreso no aplica al cambio de servicio: sigue en el hospital' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and v_destino is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if p_tipo not in ('defuncion', 'cambio_servicio') and p_medio is null then
    raise exception 'Indica el medio de egreso (por sus medios o ambulancia)' using errcode = '22023';
  end if;
  if v_destino is not null and p_tipo not in ('traslado', 'cambio_servicio') then
    raise exception 'La unidad de destino solo aplica al traslado' using errcode = '22023';
  end if;
  if v_ambulancia not in ('disponible', 'solicitada', 'no_solicitada') then
    raise exception 'Ambulancia: disponible, solicitada o no_solicitada' using errcode = '22023';
  end if;
  if p_pendientes is not null and p_pendientes not in ('resueltos', 'no_aplican', 'uno_por_uno') then
    raise exception 'Pendientes: resueltos, no_aplican o uno_por_uno' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);

  -- Necesita ambulancia y no está: alta demorada "Sin ambulancia", sin egresar.
  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    -- 1126 · «No, hay que pedirla»: un solo «Solicitar ambulancia» abierto. «Ya se pidió»: lo cierra.
    if v_ambulancia = 'no_solicitada' then
      if not exists (select from public.pendientes x
                      where x.estancia_id = e.id and x.servicio_id = v_servicio
                        and x.tipo = 'solicitar_ambulancia' and x.estado = 'abierto') then
        perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
      end if;
    else
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = 'Ya se pidió la ambulancia'
       where estancia_id = e.id and servicio_id = v_servicio
         and tipo = 'solicitar_ambulancia' and estado = 'abierto';
    end if;
    -- 1126 · Ya demorada por lo mismo: no se toca (ni intervalo ni sello nuevo).
    if e.estado <> 'alta_demorada' or not app.es_sin_ambulancia(e.estado_motivo) then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id and servicio_id = v_servicio returning * into e;
    end if;
    -- 1126 · Quién pidió la ambulancia y cuándo (la primera vez); «hay que pedirla» lo borra.
    update public.estancia_estados h
       set ambulancia_pedida_en = case when v_ambulancia = 'solicitada'
                                       then coalesce(h.ambulancia_pedida_en, now()) end,
           ambulancia_pedida_por = case when v_ambulancia <> 'solicitada' then null
                                        when h.ambulancia_pedida_en is not null then h.ambulancia_pedida_por
                                        else (select m.id from public.personal m
                                               where m.id = app.personal_actual() and m.servicio_id = v_servicio) end
     where h.estancia_id = e.id and h.servicio_id = v_servicio and h.hasta is null
       and h.estado = 'alta_demorada'
       and (h.ambulancia_pedida_en is null) = (v_ambulancia = 'solicitada');
    return jsonb_build_object('estancia_id', e.id, 'egresado', false, 'repetido', false, 'estado', e.estado,
                              'pendientes_cerrados', 0);
  end if;

  -- 0593 · Con un prioritario del jefe activo no sale del censo, salvo por defunción (Ángel, 5 dic).
  select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo, 'texto', app.texto_breve_pendiente(x)))
    into v_prio from app.prioritarios_activos_de(e) x;
  -- 0602 · Bloquea alta y cambio de servicio; defunción, alta voluntaria y traslado salen (Ángel, 6 dic).
  if v_prio is not null and p_tipo not in ('defuncion', 'alta_voluntaria', 'traslado') then
    raise exception 'No puede salir del censo: el jefe marcó como prioritario «%». Hay que resolverlo, o que el jefe le quite la prioridad.',
      (select string_agg(z ->> 'texto', '», «') from jsonb_array_elements(v_prio) z)
      using errcode = 'P0001', hint = 'prioritario_abierto', detail = jsonb_build_object('prioritarios', v_prio)::text;
  end if;
  if v_prio is not null then
    n := n + app.cerrar_prioritarios_al_salir(e, case p_tipo
      when 'alta_voluntaria' then 'Al egreso: no se completó (alta voluntaria)'
      when 'traslado' then 'Al egreso: no se completó (traslado a otra unidad)'
      else 'Al egreso: ya no aplica (defunción)' end);
  end if;

  -- 0599 · Las series terminan con el egreso; su vuelta abierta se cierra sin pedir decisión.
  perform app.series_terminar(e.id, v_servicio, 'egreso', app.personal_actual());

  if p_medio = 'ambulancia' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ambulancia disponible al egreso', cerrado_al_egreso = true
     where estancia_id = e.id and servicio_id = v_servicio and tipo = 'solicitar_ambulancia' and estado = 'abierto';
  end if;
  -- 0670 · El egreso cierra todo, también la VPA sin resultado (app.vpa_pide_resultado).
  perform set_config('argus.cierre_al_egreso', e.id::text || '@' || statement_timestamp()::text, true);
  if p_pendientes in ('resueltos', 'no_aplican') then
    update public.pendientes
       set estado = case p_pendientes when 'resueltos' then 'resuelto' else 'cancelado' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = case p_pendientes when 'resueltos' then 'hecho' else 'no_aplica' end::public.decision_pendiente,
           cierre_nota = 'Al egreso: ' || case p_pendientes when 'resueltos' then 'ya se resolvieron' else 'ya no aplican' end,
           cerrado_al_egreso = true
     where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto';
    get diagnostics v_n = row_count;
    n := n + v_n;
  elsif p_pendientes = 'uno_por_uno' then
    if jsonb_typeof(coalesce(p_decisiones, '[]'::jsonb)) <> 'array' then
      raise exception 'Decisiones inválidas' using errcode = '22023';
    end if;
    for d in select (x ->> 'pendiente_id')::uuid as id, (x ->> 'decision')::public.decision_pendiente as decision
               from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) x loop
      update public.pendientes
         set estado = case d.decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
             cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = d.decision,
             cierre_nota = 'Al egreso: ' || case d.decision when 'hecho' then 'hecho' when 'no_aplica' then 'ya no aplica'
                                                            else 'se resuelve en consulta externa' end,
             cerrado_al_egreso = true
       where id = d.id and estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto';
      n := n + (case when found then 1 else 0 end);
    end loop;
  end if;

  -- 0593 · Ningún egreso deja pendientes sin decidir (p. ej. uno nuevo que la pantalla no conocía).
  select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo, 'texto', app.texto_breve_pendiente(x))
                   order by x.nacio_en, x.id)
    into v_quedan
    from public.pendientes x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto';
  if v_quedan is not null then
    raise exception 'Todavía tiene pendientes abiertos: %. Di qué pasa con cada uno antes de egresar.',
      (select string_agg(z ->> 'texto', ' · ') from jsonb_array_elements(v_quedan) z)
      using errcode = 'P0001', hint = 'pendientes_abiertos', detail = jsonb_build_object('pendientes', v_quedan)::text;
  end if;

  -- Como app.fn_egresar, con la hora declarada si la hay (la captura la sella el disparador).
  update public.estancias
     set egreso_en = coalesce(p_egreso_en, greatest(now(), e.ingreso_en)), egreso_tipo = p_tipo,
         egreso_medio = p_medio, egreso_destino = v_destino
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'egreso_capturado_en', e.egreso_capturado_en,
                            'registrado_despues', e.egreso_registrado_despues,
                            'pendientes_cerrados', n, 'destino', e.egreso_destino);
end $function$;

CREATE OR REPLACE FUNCTION app.fn_egresar_cambio_servicio(p_estancia uuid, p_servicio text, p_cama text DEFAULT NULL::text, p_pendientes text DEFAULT NULL::text, p_decisiones jsonb DEFAULT '[]'::jsonb, p_egreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_destino text := app.texto_destino(p_servicio);
  v_cama text := upper(nullif(btrim(p_cama), ''));
  r jsonb;
begin
  if v_destino is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if v_cama is not null and char_length(v_cama) > 8 then
    raise exception 'La cama admite hasta 8 caracteres («%» tiene %).', v_cama, char_length(v_cama)
      using errcode = '22023', hint = 'cama_larga';
  end if;
  r := app.fn_egresar_censo(p_estancia, 'cambio_servicio', null, null, p_pendientes, p_decisiones, v_destino,
                            p_egreso_en);
  if coalesce((r ->> 'repetido')::boolean, false) then
    -- 1359 · Con otra cama de destino no es el mismo egreso.
    if exists (select from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio
                  and e.egreso_cama_destino is distinct from v_cama) then
      perform app.avisar_ya_egresado(p_estancia);
    end if;
  elsif (r ->> 'egresado')::boolean then
    update public.estancias set egreso_cama_destino = v_cama
     where id = p_estancia and servicio_id = v_servicio and egreso_tipo = 'cambio_servicio';
  end if;
  return r || jsonb_build_object('cama_destino', v_cama);
end $function$;

-- ── 3 · «Deshacer» deshace ese egreso ─────────────────────────────────────────────────────────
drop function app.fn_deshacer_egreso(uuid, text);
CREATE OR REPLACE FUNCTION app.fn_deshacer_egreso(p_estancia uuid, p_motivo text DEFAULT NULL::text, p_egreso timestamp with time zone DEFAULT NULL::timestamp with time zone, p_de_otra_persona boolean DEFAULT false)
 RETURNS estancias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
  v_captura timestamptz;
  v_ya text;
  v_otra public.estancias;
  n integer;
begin
  perform from public.pacientes p
   where p.id = (select e.paciente_id from public.estancias e
                  where e.id = p_estancia and e.servicio_id = v_servicio)
     and p.unidad_id = app.unidad_id()
     for update;
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is null then
    select app.texto_quien_y_cuando(jsonb_build_object('por', app.guardado_quien(d.personal_declarado_id), 'en', d.deshecho_en),
                                    'deshizo', 'deshiciste')
      into v_ya from public.estancia_egresos_deshechos d
     where d.estancia_id = v_e.id and d.servicio_id = v_servicio order by d.deshecho_en desc limit 1;
    if v_ya is not null then
      raise exception 'Ese egreso ya no está: el paciente volvió al censo. %.', v_ya using errcode = 'P0001';
    end if;
    raise exception 'La estancia no está egresada' using errcode = 'P0001';
  end if;
  if v_e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló; el jefe puede devolverlo al censo'
      using errcode = 'P0001';
  end if;
  v_captura := coalesce(v_e.egreso_capturado_en, v_e.egreso_en);
  v_despues := app.dia_de_guardia_de(v_servicio, now()) <> app.dia_de_guardia_de(v_servicio, v_captura);
  if v_despues and not app.es_jefe() then
    raise exception 'Pasado el corte de las 07:00 solo el jefe puede deshacer el egreso'
      using errcode = '42501';
  end if;
  -- 1359 · Solo se deshace ese egreso: el que nombra la pantalla.
  if p_egreso <> v_captura then
    raise exception 'Ahora hay otro egreso, que no se tocó: %', app.texto_del_egreso(v_e.id) using errcode = 'P0001', hint = 'otro_egreso';
  end if;
  if v_despues and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer un egreso después del corte requiere motivo' using errcode = '22023';
  end if;
  -- 1359 · El que registró otra persona: a propósito, diciendo cuál.
  if v_e.egreso_registrado_por is distinct from app.personal_actual()
     and not (coalesce(p_de_otra_persona, false) and p_egreso is not null) then
    raise exception 'Este egreso lo registró otra persona y no se tocó: % Se regresa desde «Egresos de hoy», confirmándolo.',
      app.texto_del_egreso(v_e.id) using errcode = 'P0001', hint = 'egreso_de_otra_persona';
  end if;
  select * into v_otra from public.estancias
   where paciente_id = v_e.paciente_id and unidad_id = v_e.unidad_id and egreso_en is null limit 1;
  if v_otra.id is not null then
    raise exception 'El paciente ya tiene otra estancia activa: volvió a ingresar y está %. Este egreso no se tocó.',
      case when v_otra.servicio_id <> v_servicio then 'en otro servicio'
           when v_otra.cama is null then 'en espera de cama' else 'en la cama ' || v_otra.cama end
      using errcode = 'P0001', hint = 'ya_reingreso';
  end if;

  insert into public.estancia_egresos_deshechos
    (unidad_id, servicio_id, estancia_id, egreso_en, egreso_tipo, despues_del_corte, motivo,
     sesion_id, personal_declarado_id)
  values (v_e.unidad_id, v_e.servicio_id, v_e.id, v_e.egreso_en, v_e.egreso_tipo, v_despues,
          nullif(trim(p_motivo), ''), auth.uid(), app.personal_declarado());

  update public.estancias set egreso_en = null, egreso_tipo = null
   where id = p_estancia and servicio_id = v_servicio returning * into v_e;

  -- 0602 · Las series que terminaron solas con este egreso vuelven como estaban (Ángel, 6 dic).
  perform app.series_vuelven_al_deshacer(v_e, v_captura);

  -- Lo que cerró ese egreso vuelve abierto, con su nacimiento (reapertura, 0141). Se cerró al
  -- capturarlo, no a la hora declarada.
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'egreso_deshecho'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = v_e.id and x.servicio_id = v_servicio and x.estado <> 'abierto'
     and app.lo_cerro_el_egreso(x, v_captura)
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = v_servicio and s.tipo = x.tipo)
     and not exists (select from public.pendiente_serie_vueltas v
                      where v.servicio_id = v_servicio and v.pendiente_id = x.id)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(v_e.id);
    select * into v_e from public.estancias where id = v_e.id and servicio_id = v_servicio;
  end if;
  return v_e;
end $function$;
revoke all on function app.fn_deshacer_egreso(uuid, text, timestamptz, boolean) from public, anon, service_role;
grant execute on function app.fn_deshacer_egreso(uuid, text, timestamptz, boolean) to authenticated;
comment on function app.fn_deshacer_egreso(uuid, text, timestamptz, boolean) is
  'guardado: deshace solo el egreso que se nombra; el de otra persona, solo confirmado; si ya es otro o ya se deshizo, no cambia nada y dice quién y cuándo';

-- «Egresos de hoy» dice, de cada uno, cómo lo regresa quien mira: 'directo' (es suyo), 'confirmar' (es de otra persona),
-- 'motivo' (ya pasó el corte y es el jefe) o null (no puede). Lo decide aquí; la función de arriba lo vuelve a comprobar.
CREATE OR REPLACE FUNCTION app.egresos_de_hoy()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid := app.personal_actual();
  v_captura boolean := v_yo is not null and coalesce(app.ambito(), '') in ('jefe', 'personal');
  v_jefe boolean := app.es_jefe();
  v_zona text;
  v_dia date;
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if v_servicio is null or not (v_jefe or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), app.zona_horaria_de_fabrica());
  v_dia := (now() at time zone v_zona)::date;
  v_desde := v_dia::timestamp at time zone v_zona;
  v_hasta := (v_dia + 1)::timestamp at time zone v_zona;
  return jsonb_build_object('dia', v_dia, 'zona', v_zona, 'desde', v_desde, 'hasta', v_hasta,
                            'generado_en', now(),
                            'egresos', (
    select coalesce(jsonb_agg(x.e || jsonb_build_object('deshacer',
             case when not v_captura then null
                  when app.dia_de_guardia_de(v_servicio, now()) <> app.dia_de_guardia_de(v_servicio,
                         coalesce(x.e ->> 'egreso_capturado_en', x.e ->> 'egreso_en')::timestamptz)
                    then case when v_jefe then 'motivo' end
                  when x.e #>> '{registrado_por,id}' = v_yo::text then 'directo'
                  else 'confirmar' end) order by x.n), '[]'::jsonb)
      from jsonb_array_elements(app.egresos_entre(v_servicio, v_desde, v_hasta)) with ordinality x (e, n)));
end $function$;

-- ── 4 · Se libera la cama que se nombró ───────────────────────────────────────────────────────
drop function app.fn_liberar_cama_fuera(uuid, uuid);
CREATE OR REPLACE FUNCTION app.fn_liberar_cama_fuera(p_estancia uuid, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_cama text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  s public.salidas_de_unidad;
  v_cama text;
  v_cambio jsonb;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_liberacion = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null for update;
  if s.id is null then
    raise exception 'No está fuera de la unidad: su cama no se libera desde aquí' using errcode = 'P0001';
  end if;
  if e.cama_ajena or e.cama is null then
    raise exception 'No tiene cama apartada: ya está sin cama' using errcode = 'P0001';
  end if;
  -- 1359 · Solo se libera la cama que se nombró. Sin nombre (versión anterior), la que tenía al salir o puso esta persona.
  v_cambio := app.guardado_ultimo_cambio('public.estancias', e.id, array['cama']);
  if coalesce(upper(trim(p_cama)) <> upper(trim(e.cama)),
              (v_cambio ->> 'en')::timestamptz > s.creado_en and not coalesce((v_cambio #>> '{por,tu}')::boolean, false)) then
    raise exception 'No se liberó ninguna cama: el paciente ya está en la %.%', e.cama,
      coalesce(' ' || app.texto_quien_y_cuando(v_cambio, 'cambió', 'cambiaste') || '.', '') using errcode = 'P0001', hint = 'otra_cama';
  end if;
  if s.cama_liberada_en is not null then
    raise exception 'Su cama ya se liberó una vez en esta salida; para dejarlo sin cama usa «Cambiar de cama»'
      using errcode = 'P0001';
  end if;
  v_cama := e.cama;
  update public.salidas_de_unidad
     set cama_liberada = v_cama, cama_liberada_en = now(), cama_liberada_por = app.personal_actual(),
         clave_liberacion = p_clave_idempotencia
   where id = s.id and servicio_id = v_servicio
  returning * into s;
  update public.estancias set cama = null where id = e.id and servicio_id = v_servicio;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetida', false);
end $function$;
revoke all on function app.fn_liberar_cama_fuera(uuid, uuid, text) from public, anon, service_role;
grant execute on function app.fn_liberar_cama_fuera(uuid, uuid, text) to authenticated;
comment on function app.fn_liberar_cama_fuera(uuid, uuid, text) is
  'guardado: libera solo la cama que se nombra; si el paciente ya está en otra, no cambia nada y dice en cuál y quién lo cambió';

drop function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean);
CREATE OR REPLACE FUNCTION app.fn_sale_de_unidad(p_estancia uuid, p_destino text, p_motivo motivo_salida_unidad, p_motivo_texto text DEFAULT NULL::text, p_salio_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_guarda_cama boolean DEFAULT NULL::boolean, p_cama text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_destino text := left(nullif(regexp_replace(trim(p_destino), '\s+', ' ', 'g'), ''), 120);
  v_texto text := left(nullif(trim(p_motivo_texto), ''), 120);
  v_salio timestamptz := coalesce(p_salio_en, now());
  v_libera boolean;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_salida = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      select * into e from public.estancias x where x.id = s.estancia_id and x.servicio_id = v_servicio;
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'cama', e.cama,
                                                             'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if e.cama_ajena then
    raise exception 'Está en cama de otro servicio: no se marca fuera de la unidad' using errcode = 'P0001';
  end if;
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null;
  if s.id is not null then
    raise exception 'Ya está fuera de la unidad desde las %',
      to_char(s.salio_en at time zone app.zona_horaria_servicio(v_servicio), 'HH24:MI') using errcode = 'P0001';
  end if;
  if v_destino is null then
    raise exception 'Indica a qué unidad va' using errcode = '22023';
  end if;
  if p_motivo is null then
    raise exception 'Indica a qué va (estudio, interconsulta, procedimiento u otro)' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_texto is null then
    raise exception 'Escribe a qué va' using errcode = '22023';
  end if;
  if p_motivo <> 'otro' then
    v_texto := null;
  end if;
  if v_salio > now() + interval '2 minutes' then
    raise exception 'La hora de salida no puede ser después de ahora' using errcode = '22023';
  end if;
  if v_salio < e.ingreso_en then
    raise exception 'La hora de salida es antes de su ingreso' using errcode = '22023';
  end if;
  if v_salio < now() - interval '48 hours' then
    raise exception 'La hora de salida es de hace más de 48 horas' using errcode = '22023';
  end if;
  -- 1359 · Solo se libera la cama que se nombró.
  if p_cama is not null and not coalesce(p_guarda_cama, true)
     and upper(trim(p_cama)) is distinct from upper(trim(e.cama)) then
    raise exception 'No se anotó la salida ni se liberó cama: el paciente ya %.%',
      coalesce('está en la ' || e.cama, 'no tiene la ' || trim(p_cama)),
      coalesce(' ' || app.texto_quien_y_cuando(
        app.guardado_ultimo_cambio('public.estancias', e.id, array['cama']), 'cambió', 'cambiaste') || '.', '')
      using errcode = 'P0001', hint = 'otra_cama';
  end if;
  v_libera := e.cama is not null and not coalesce(p_guarda_cama, true);
  if e.cama is not null and p_guarda_cama is null then
    raise exception 'Indica si se guarda su cama % o se libera', e.cama using errcode = '22023';
  end if;
  insert into public.salidas_de_unidad
    (unidad_id, servicio_id, estancia_id, destino, motivo, motivo_texto, salio_en, creado_por, clave_salida,
     cama_liberada, cama_liberada_en, cama_liberada_por)
  values (e.unidad_id, e.servicio_id, e.id, v_destino, p_motivo, v_texto, least(v_salio, now()),
          app.personal_actual(), p_clave_idempotencia,
          case when v_libera then e.cama end, case when v_libera then now() end,
          case when v_libera then app.personal_actual() end)
  returning * into s;
  if v_libera then
    -- Su cama queda libre en este momento; él sigue en el censo, sin cama.
    update public.estancias set cama = null where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $function$;
revoke all on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text)
  from public, anon, service_role;
grant execute on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text)
  to authenticated;
comment on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text) is
  'guardado: agrega una salida, con una sola abierta por paciente, y libera solo la cama que se nombra';
