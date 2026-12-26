-- 1368 · Piso: una cama, un paciente; y cada egreso, cada «Deshacer» y cada cama liberada son los que la persona nombró.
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
--  5. El egreso lleva clave contra repetidos (p_clave, vale dentro de su servicio): repetirlo cuando otra persona ya regresó
--     al paciente no lo vuelve a sacar; dice quién lo regresó y cuándo.
--  6. «Deshacer» un egreso regresa todo lo que cambió ese toque, también el protocolo de quien se va sin operarse
--     (p_sin_cirugia: se cierra en el mismo guardado) y quién tenía, pidió o detenía cada pendiente.
--     Cada pendiente es el mismo en un renglón nuevo: conserva sus horas, su origen y su regla, y lo que colgaba de él lo sigue.
--  7. Ningún «Deshacer» deja a dos en una cama: si la suya ya es de otro, a ese no se le mueve y el que regresa espera cama.
--  8. «S 6» y «S6» son la misma cama, salvo que el catálogo tenga las dos (app.clave_de_cama).
--  9. «Egresos de hoy» va desde el último corte de las 07:00; al jefe le trae aparte la guardia anterior.
--
-- Candados: primero la estancia y luego el paciente, y el más débil que baste (for no key update).
-- Los parámetros nuevos van al final y son opcionales: quien no los manda sigue igual, salvo por estas reglas.
-- public.camas_por_aclarar: camas de este servicio que ya estaban anotadas en alguien que está en otro. Esta migración no
-- mueve a nadie: las apunta para que se vean, cuenten como ocupadas y una persona las corrija cambiando de cama a uno.

create table public.camas_por_aclarar (
  estancia_id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  cama text not null check (length(trim(cama)) between 1 and 20),
  anotada_en timestamptz not null default now(),
  -- Cambió de cama o volvió a este servicio: ya no cuenta. Se queda por si se deshace.
  aclarada_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id)
);
comment on table public.camas_por_aclarar is
  'Camas de este servicio que al llegar 1368 estaban anotadas en alguien que está en otro servicio. Deja de contar en cuanto cambia de cama, regresa o egresa.';
create index camas_por_aclarar_servicio on public.camas_por_aclarar (servicio_id);
alter table public.camas_por_aclarar enable row level security;
alter table public.camas_por_aclarar force row level security;
revoke all on public.camas_por_aclarar from public, anon, authenticated, service_role;
grant select on public.camas_por_aclarar to authenticated;
create policy camas_por_aclarar_leer on public.camas_por_aclarar for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.camas_por_aclarar', llaves => '{estancia_id}');

-- La cama como se compara, no como se escribe: sin mayúsculas ni espacios de ningún tipo. Si el catálogo tiene por separado
-- «1 A» y «1A», son dos camas y el espacio cuenta.
create function app.clave_de_cama(p_servicio uuid, p_cama text) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when x.junta = x.suelta then x.junta
              when (select count(distinct upper(btrim(regexp_replace(c.identificador, '[\s\u0085\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f\u2060\u3000\ufeff]+', ' ', 'g'))))
                      from public.camas c
                     where c.servicio_id = p_servicio and c.activa
                       and upper(regexp_replace(c.identificador, '[\s\u0085\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f\u2060\u3000\ufeff]+', '', 'g')) = x.junta) > 1
                then x.suelta
              else x.junta end
    from (select upper(regexp_replace(p_cama, '[\s\u0085\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f\u2060\u3000\ufeff]+', '', 'g')) as junta,
                 upper(btrim(regexp_replace(p_cama, '[\s\u0085\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f\u2060\u3000\ufeff]+', ' ', 'g'))) as suelta) x
$$;
comment on function app.clave_de_cama(uuid, text) is 'Con esto se comparan dos camas de un servicio; nunca se guarda ni se enseña';

-- ¿Esa cama es de este servicio? La del catálogo; sin catálogo, la que ha usado un paciente propio en 120 días (como
-- app.camas_libres). En los dos casos, también la que ahora ocupa un paciente propio.
create function app.cama_del_servicio(p_servicio uuid, p_cama text) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.camas c where c.servicio_id = p_servicio and c.activa
                    and app.clave_de_cama(p_servicio, c.identificador) = app.clave_de_cama(p_servicio, p_cama))
      or exists (select from public.estancias e
                  where e.servicio_id = p_servicio and not e.cama_ajena
                    and app.clave_de_cama(p_servicio, e.cama) = app.clave_de_cama(p_servicio, p_cama)
                    and (e.egreso_en is null
                         or (e.invalidada_en is null and e.ingreso_en > now() - interval '120 days'
                             and not exists (select from public.camas c where c.servicio_id = p_servicio and c.activa))))
$$;

-- Con la sesión de quien lee: la fila la acota la política de la tabla.
create function app.cama_por_aclarar(p_estancia uuid, p_servicio uuid, p_cama text) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.camas_por_aclarar c
                  where c.estancia_id = p_estancia and c.servicio_id = p_servicio and c.aclarada_en is null
                    and app.clave_de_cama(p_servicio, c.cama) = app.clave_de_cama(p_servicio, p_cama))
$$;

-- En cuanto el paciente cambia de cama o vuelve a este servicio, deja de contar. Mientras está egresado tampoco cuenta (solo se
-- miran los que están en el censo); si se deshace el egreso, sigue por aclarar.
create function app.cama_por_aclarar_al_cambiar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.camas_por_aclarar c set aclarada_en = now()
   where c.estancia_id = new.id and c.servicio_id = new.servicio_id and c.aclarada_en is null
     and (not new.cama_ajena
          or app.clave_de_cama(new.servicio_id, new.cama) is distinct from app.clave_de_cama(new.servicio_id, c.cama));
  return null;
end $$;
create trigger cama_por_aclarar after update on public.estancias for each row
  when (new.cama is distinct from old.cama or new.cama_ajena is distinct from old.cama_ajena)
  execute function app.cama_por_aclarar_al_cambiar();

-- La apuntó «Cambio de cama» cuando ya estaba en otro servicio: su último cambio movió la cama y no el servicio. O pasó a otro
-- servicio escribiendo su misma cama de aquí, y aquí ya entró otro.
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
       and (select b.operacion = 'U'
                   and (not b.campos @> '{cama_ajena}'
                        or (not b.campos @> '{cama}'
                            or app.clave_de_cama(s.id, b.antes ->> 'cama') = app.clave_de_cama(s.id, e.cama))
                           and exists (select from public.estancias o
                                        where o.servicio_id = s.id and o.egreso_en is null and not o.cama_ajena and o.id <> e.id
                                          and app.clave_de_cama(s.id, o.cama) = app.clave_de_cama(s.id, e.cama)))
              from auditoria.cambios b
             where b.tabla = 'public.estancias' and b.registro_id = e.id and b.servicio_id = e.servicio_id
               and b.campos && '{cama,cama_ajena}'
             order by b.ocurrido_en desc, b.id desc limit 1)
    on conflict (estancia_id) do update set cama = excluded.cama, anotada_en = now(), aclarada_en = null
     where camas_por_aclarar.aclarada_en is not null;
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
  app.clave_de_cama(uuid, text), app.cama_por_aclarar_al_cambiar(),
  app.texto_quien_y_cuando(jsonb, text, text), app.texto_del_egreso(uuid), app.avisar_ya_egresado(uuid)
  from public, anon, authenticated, service_role;
-- app.camas_libres corre con la sesión de quien lee.
grant execute on function app.cama_por_aclarar(uuid, uuid, text), app.clave_de_cama(uuid, text) to authenticated, service_role;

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
  v_regresa boolean := false;  -- se deshace un egreso (o el jefe devuelve un registro retirado)
  v_apuntada boolean := false; -- está en otro servicio con una cama de aquí por aclarar: también la ocupa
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
  if tg_op = 'UPDATE' then
    v_regresa := old.egreso_en is not null and new.egreso_en is null;
    v_apuntada := new.cama_ajena and new.egreso_en is null and new.cama is not null
                  and app.cama_por_aclarar(new.id, new.servicio_id, new.cama);
  end if;
  if new.egreso_en is not null or new.cama is null or (new.cama_ajena and not v_apuntada) then
    return new;
  end if;
  if tg_op = 'UPDATE' and not v_regresa and old.cama_ajena = new.cama_ajena
     and app.clave_de_cama(new.servicio_id, new.cama) = app.clave_de_cama(new.servicio_id, old.cama) then
    return new;  -- sin cambio de cama
  end if;
  if not coalesce((app.config_censo(new.servicio_id) ->> 'cama_unica')::boolean, true) then
    return new;
  end if;
  -- El turno del rol va antes que la cama, como en el ingreso.
  if tg_op = 'UPDATE' and new.tratante_temporal and (old.cama is null or old.cama_ajena) and not new.cama_ajena then
    perform from public.rol_tratante x where x.servicio_id = new.servicio_id for update;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('censo_cama:' || new.servicio_id::text || ':' ||
    regexp_replace(app.clave_de_cama(new.servicio_id, new.cama), ' ', '', 'g'), 0));
  select e.id, p.nombre_completo into ocupante
    from public.estancias e join public.pacientes p on p.id = e.paciente_id and p.unidad_id = new.unidad_id
   where e.servicio_id = new.servicio_id and e.egreso_en is null
     and (not e.cama_ajena or app.cama_por_aclarar(e.id, e.servicio_id, e.cama))
     and app.clave_de_cama(new.servicio_id, e.cama) = app.clave_de_cama(new.servicio_id, new.cama) and e.id <> new.id
   limit 1;
  if ocupante.id is not null then
    if v_regresa then
      -- La cama ya es de otro paciente: a ese no se le mueve; el que regresa queda en espera de cama.
      new.cama := null;
      new.cama_ajena := false;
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
  with ocupadas as materialized (
    select app.clave_de_cama(e.servicio_id, e.cama) as clave from public.estancias e
     where e.servicio_id = camas_libres.servicio and e.egreso_en is null and e.cama is not null
       and (not e.cama_ajena or app.cama_por_aclarar(e.id, e.servicio_id, e.cama)))
  select case
    when exists (select from public.camas c where c.servicio_id = camas_libres.servicio and c.activa) then
      coalesce((select jsonb_agg(c.identificador order by c.orden nulls last, length(c.identificador), c.identificador)
                  from public.camas c
                 where c.servicio_id = camas_libres.servicio and c.activa
                   and app.clave_de_cama(c.servicio_id, c.identificador) not in (select o.clave from ocupadas o)), '[]'::jsonb)
    else
      coalesce((select jsonb_agg(y.c order by length(y.c), y.c)
                  from (select distinct on (app.clave_de_cama(camas_libres.servicio, x.c)) x.c
                          from (select e.cama as c from public.estancias e
                                 where e.servicio_id = camas_libres.servicio and e.cama is not null
                                   and not e.cama_ajena and e.invalidada_en is null
                                   and e.ingreso_en > now() - interval '120 days'
                                union
                                -- Liberada por una salida de la unidad (0191): la estancia ya no la tiene.
                                select s.cama_liberada from public.salidas_de_unidad s
                                 where s.servicio_id = camas_libres.servicio and s.cama_liberada is not null
                                   and s.cama_liberada_en > now() - interval '120 days') x
                         where app.clave_de_cama(camas_libres.servicio, x.c) not in (select o.clave from ocupadas o)
                         order by app.clave_de_cama(camas_libres.servicio, x.c), length(x.c), x.c) y),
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
  -- 1368 · Quien está en otro servicio con una cama de aquí anotada y con quién la comparte: {estancia: [las otras]}.
  'camas_por_aclarar', coalesce((
    select jsonb_object_agg(e.id, coalesce((
             select jsonb_agg(x.id order by x.id) from public.estancias x
              where x.servicio_id = (select id from s) and x.egreso_en is null and x.id <> e.id
                and app.clave_de_cama(x.servicio_id, x.cama) = app.clave_de_cama(e.servicio_id, e.cama)
                and (not x.cama_ajena or app.cama_por_aclarar(x.id, x.servicio_id, x.cama))), '[]'::jsonb))
      from public.camas_por_aclarar c
      join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id and e.egreso_en is null
     where c.servicio_id = (select id from s) and c.aclarada_en is null), '{}'::jsonb),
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

-- Comparan camas con app.clave_de_cama; lo demás, igual.
CREATE OR REPLACE FUNCTION app.cama_censable(servicio uuid, cama text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  return (
  select case when not exists (select from public.camas c where c.servicio_id = cama_censable.servicio and c.activa)
              then null
              when cama_censable.cama is null then null
              else exists (select from public.camas c where c.servicio_id = cama_censable.servicio and c.activa
                              and app.clave_de_cama(cama_censable.servicio, c.identificador)
                                  = app.clave_de_cama(cama_censable.servicio, cama_censable.cama)) end
  );
end $function$;

CREATE OR REPLACE FUNCTION app.ocupacion_en(p_servicio uuid, p_instante timestamp with time zone)
 RETURNS TABLE(instante timestamp with time zone, en_vivo boolean, camas_censables integer, camas_fuente text, pacientes integer, en_cama_propia integer, fuera_cama_guardada integer, fuera_de_catalogo integer, prestadas integer, a_cargo_de_otro integer, esperando_cama integer, fuera_cama_liberada integer, a_cargo_de_otro_conserva_cama integer, carga_real integer, camas_propias_ocupadas integer, carga_real_pct integer, camas_propias_pct integer, aproximado text[], esperando_recuperacion integer, esperando_otro_lugar integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  with p as (
    select coalesce(p_instante, 'infinity'::timestamptz) as t,
           coalesce(p_instante, 'infinity'::timestamptz) = 'infinity'::timestamptz as vivo
  ), e as (
    select x.id, x.servicio_id, x.cama, x.cama_ajena, p.t, p.vivo,
           s.id is not null as fuera,
           coalesce(s.cama_liberada_en < p.t, false) as liberada,
           -- Lugar de la espera vigente en el instante (ahora: la abierta); null si no esperaba.
           (select w.lugar from public.esperas_de_cama w
             where w.estancia_id = x.id and w.servicio_id = x.servicio_id
               and case when p.vivo then w.hasta is null
                        else w.desde < p.t and (w.hasta is null or w.hasta >= p.t) end
             order by w.secuencia desc limit 1) as espera_lugar,
           exists (select from public.pendientes q
                    where q.estancia_id = x.id and q.servicio_id = x.servicio_id
                      and q.tipo = 'a_cargo_otro_servicio'
                      and q.creado_en < p.t and (q.cerrado_en is null or q.cerrado_en >= p.t))
           or exists (select from public.manejos_conjuntos mc
                       where mc.estancia_id = x.id and mc.servicio_id = x.servicio_id
                         and mc.iniciado_en < p.t and (mc.concluido_en is null or mc.concluido_en >= p.t)
                         and mc.conclusion is distinct from 'deshecho') as de_otro
      from public.estancias x
      cross join p
      left join lateral (select y.id, y.cama_liberada_en from public.salidas_de_unidad y
                          where y.estancia_id = x.id and y.servicio_id = x.servicio_id
                            and y.cierre is distinct from 'deshecho'
                            and y.salio_en < p.t and (y.cerrada_en is null or y.cerrada_en >= p.t)
                          order by y.salio_en desc limit 1) s on true
     where x.servicio_id = p_servicio
       and x.invalidada_en is null and x.egreso_tipo is distinct from 'registro_invalido'
       and x.ingreso_en < p.t and (x.egreso_en is null or x.egreso_en >= p.t)
  ), camas as materialized (
    -- Lo mismo que app.cama_censable, leído una vez: sin camas activas no hay catálogo que comparar.
    select coalesce(array_agg(app.clave_de_cama(k.servicio_id, k.identificador)), '{}') as ids
      from public.camas k where k.servicio_id = p_servicio and k.activa
  ), c as materialized (
    select e.*,
           case
             when e.fuera and ((e.cama is null and not e.cama_ajena) or (not e.vivo and e.liberada))
               then 'fuera_cama_liberada'
             -- Esperando cama: ahora, sin cama y en la unidad; antes, con su espera abierta. Por lugar.
             when (e.vivo and e.cama is null and not e.cama_ajena)
                  or (not e.vivo and e.espera_lugar is not null) then
               case coalesce(e.espera_lugar, 'urgencias')
                 when 'recuperacion' then 'esperando_recuperacion'
                 when 'otro' then 'esperando_otro_lugar'
                 else 'esperando_cama' end
             when e.cama_ajena then case when e.de_otro then 'a_cargo_de_otro' else 'prestadas' end
             when e.cama is null then 'en_cama_propia'
             when cardinality(camas.ids) > 0 and not (app.clave_de_cama(e.servicio_id, e.cama) = any (camas.ids)) then 'fuera_de_catalogo'
             when e.fuera then 'fuera_cama_guardada'
             else 'en_cama_propia' end as cat
      from e cross join camas
  ), n as (
    select count(*)::integer as pacientes,
           count(*) filter (where cat = 'en_cama_propia')::integer as propia,
           count(*) filter (where cat = 'fuera_cama_guardada')::integer as guardada,
           count(*) filter (where cat = 'fuera_de_catalogo')::integer as catalogo,
           count(*) filter (where cat = 'prestadas')::integer as prestadas,
           count(*) filter (where cat = 'a_cargo_de_otro')::integer as de_otro,
           count(*) filter (where cat = 'esperando_cama')::integer as esperando,
           count(*) filter (where cat = 'esperando_recuperacion')::integer as recuperacion,
           count(*) filter (where cat = 'esperando_otro_lugar')::integer as otro_lugar,
           count(*) filter (where cat = 'fuera_cama_liberada')::integer as liberada,
           count(*) filter (where de_otro and cat in ('en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo'))::integer
             as de_otro_propia
      from c
  ), k as (
    select n.*,
           n.pacientes - n.liberada
             - case when app.ocupacion_cuenta_a_cargo_de_otro() then 0 else n.de_otro + n.de_otro_propia end as carga,
           n.propia + n.guardada as propias
      from n
  )
  select p.t, p.vivo, cc.camas, cc.fuente,
         k.pacientes, k.propia, k.guardada, k.catalogo, k.prestadas, k.de_otro, k.esperando, k.liberada,
         k.de_otro_propia, k.carga, k.propias,
         case when cc.camas > 0 then round(100.0 * k.carga / cc.camas)::integer end,
         case when cc.camas > 0 then round(100.0 * k.propias / cc.camas)::integer end,
         case when p.vivo then '{}'::text[]
              else array['camas_censables', 'en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo',
                         'prestadas', 'a_cargo_de_otro', 'a_cargo_de_otro_conserva_cama',
                         'camas_propias_ocupadas'] end,
         k.recuperacion, k.otro_lugar
    from k cross join p
    left join lateral app.camas_censables_servicio(p_servicio) cc on true
$function$;

CREATE OR REPLACE FUNCTION app.censo_filas(p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(estancia_id uuid, fila jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_ids uuid[] := p_estancias;
  v_es_jefe boolean := app.es_jefe();
  -- 1000: quien mira completa pendientes (jefe, médico de base o residente).
  v_completa boolean := app.puedo_completar();
  -- La persona de la sesión: lo mismo que «personal_actual» (que authenticated no ejecuta).
  v_personal uuid := coalesce(app.personal_declarado(), (app.jefe()).id);
  v_uid uuid := auth.uid();
  v_desde timestamptz := app.guardia_desde();
  v_zona text := app.zona_horaria_sesion();
  v_hoy_guardia date := app.fecha_local(app.guardia_desde(), v_zona);
begin
  if v_ids is null then
    select coalesce(array_agg(x.id), '{}') into v_ids
      from public.estancias x where x.servicio_id = v_servicio and x.egreso_en is null;
  end if;
  return query
  with
  -- Lo del servicio, una vez por lectura (por servicio de las estancias leídas).
  sv as materialized (
    select s.servicio_id, app.config_censo(s.servicio_id) as cfg, app.umbral_espera_cama(s.servicio_id) as umbral,
           array(select app.clave_de_cama(k.servicio_id, k.identificador) from public.camas k
                  where k.servicio_id = s.servicio_id and k.activa) as camas
      from (select distinct x.servicio_id from public.estancias x where x.id = any (v_ids)) s
  ),
  -- Las reglas de cada renglón (laboratorios, valoraciones, vigencia, semáforo, protocolo).
  k as materialized (
    select r.estancia_id as id, r.labs, r.vpo, r.vpa, r.vig, r.sem, r.prot, r.hay_programar
      from app.censo_reglas(v_ids) r
  )
  -- El renglón: el cuerpo de app.censo_fila (0142 y siguientes) con lo ya calculado.
  select e.id, (
  select jsonb_build_object(
           -- copia de app.espera_cama_abierta_json(e)
           'espera_cama', (select app.espera_cama_json(a) || jsonb_build_object('umbral_horas', sv.umbral)
                             from public.esperas_de_cama a
                            where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.hasta is null),
           -- La llegada a Urgencias se lee con sus funciones (no se copia aquí): f1-cimientos-indicadores
           -- (0242) cambia su regla (la espera de origen «ingreso»), y así esta lectura la sigue
           -- en cualquier orden de integración.
           'llegada_urgencias', app.llegada_urgencias(e),
           'llegada_aproximada', coalesce(app.llegada_urgencias_aproximada(e), false),
           -- copia de app.fuera_de_unidad_json(e)
           'fuera', (select app.salida_unidad_json(s) from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.cierre is null),
           -- copia de app.salidas_de_unidad_json(e)
           'salidas_unidad', (select coalesce(jsonb_agg(app.salida_unidad_json(s) order by s.salio_en desc, s.secuencia desc), '[]'::jsonb)
                                from (select * from public.salidas_de_unidad x
                                       where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                         and x.cierre in ('regreso', 'egreso', 'otro_servicio')
                                       order by x.salio_en desc, x.secuencia desc limit 20) s)) || jsonb_build_object(
           'protocolo', app.protocolo_juicio(e, k.sem), 'operado', app.estancia_operada(e)) || jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', (
      select jsonb_build_object(
        'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
        'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
        'edad', case when pa.fecha_nacimiento is not null
                     then extract(year from age(app.fecha_local(now(), v_zona), pa.fecha_nacimiento))::integer
                     else e.edad_al_ingreso + (extract(year from app.fecha_local(now(), v_zona))
                                               - extract(year from app.fecha_local(e.ingreso_en, v_zona)))::integer end,
        'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
        'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional)
        from public.pacientes pa where pa.id = e.paciente_id),
    'cama', e.cama,
    'cama_ajena', e.cama_ajena,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia(e),
    -- copia de app.dias_estancia_esperados(e.servicio_id, e.diagnostico_cie10)
    'dias_esperados', coalesce(
      (select ee.dias from public.estancia_esperada ee
        where ee.servicio_id = e.servicio_id and app.cie10_empieza_con(e.diagnostico_cie10, ee.cie10_prefijo)
        order by length(replace(ee.cie10_prefijo, '.', '')) desc limit 1),
      (select (c.umbrales ->> 'estancia_esperada_default_dias')::integer
         from public.configuracion_servicio c where c.servicio_id = e.servicio_id),
      (app.umbrales_de_fabrica() ->> 'estancia_esperada_default_dias')::integer),
    'diagnostico', jsonb_build_object(
      'cie10', e.diagnostico_cie10,
      'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10),
      'texto', e.diagnostico_texto, 'lado', e.lado),
    'comorbilidades', to_jsonb(e.comorbilidades),
    'comorbilidad_otra', e.comorbilidad_otra,
    'estudios_imagen', to_jsonb(e.estudios_imagen),
    'anticoagulante', e.anticoagulante,
    'anticoagulante_detalle', e.anticoagulante_detalle,
    'grave', e.grave, 'grave_motivo', e.grave_motivo, 'grave_desde', e.grave_desde,
    -- Obsoleto (ronda 2): siempre vacío; se conserva la llave para no romper a quien la lea.
    'impedimentos', '[]'::jsonb,
    'requiere_protocolo', e.requiere_protocolo,
    'manejo_inicial', e.manejo_inicial,
    'tratamiento_requerido', e.tratamiento_requerido,
    'estado', e.estado, 'estado_desde', e.estado_desde, 'estado_motivo', e.estado_motivo,
    'estado_manual', e.estado_manual, 'prealta_hasta', e.prealta_hasta,
    'medico_tratante', case when e.medico_tratante_id is not null then
      jsonb_build_object('id', e.medico_tratante_id,
                         'nombre', (select m.nombre_completo from public.personal m where m.id = e.medico_tratante_id),
                         'temporal', e.tratante_temporal) end,
    'ingreso', jsonb_build_object(
      'por', case when e.ingresado_por is not null then
        jsonb_build_object('id', e.ingresado_por,
                           'nombre', (select m.nombre_completo from public.personal m where m.id = e.ingresado_por)) end,
      'anulable_hasta', e.creado_en
                        + make_interval(mins => coalesce((sv.cfg ->> 'anular_ingreso_min')::integer, 15)),
      'puede_anular', app.puede_anular_ingreso_de(e, v_es_jefe, v_personal, v_uid)),
    -- copia de app.cama_censable(e.servicio_id, e.cama)
    'cama_censable', case when cardinality(sv.camas) = 0 then null
                          when e.cama is null then null
                          else app.clave_de_cama(e.servicio_id, e.cama) = any (sv.camas) end,
    'avisos_programacion', app.avisos_de(sv.cfg, k.labs, k.vpo, k.vpa),
    'suplencia', case when e.suplente_cirujano_id is not null then
      jsonb_build_object(
        'cirujano_id', e.suplente_cirujano_id,
        'cirujano', (select m.nombre_completo from public.personal m where m.id = e.suplente_cirujano_id),
        'titular_id', e.suplente_de_id,
        'titular', (select m.nombre_completo from public.personal m where m.id = e.suplente_de_id)) end,
    'reingreso', case when e.reingreso_de_id is not null then
      jsonb_build_object('de_id', e.reingreso_de_id, 'dias', e.reingreso_dias) end,
    'envio_tercer_nivel', case when e.envio_tercer_nivel then
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio,
                         'destino', e.envio_tercer_nivel_destino) end,
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, sv.cfg -> 'ambulancia_cie10'),
    'horas_alta_demorada', (
      select case when x.s is not null or x.d is not null
                  then round(((coalesce(x.s, 0) + coalesce(x.d, 0)) / 3600)::numeric, 1) end
        from (select (select extract(epoch from sum(coalesce(h.hasta, now()) - h.desde))
                        from public.estancia_estados h
                       where h.estancia_id = e.id and h.estado = 'alta_demorada') as s,
                     extract(epoch from now() - app.alta_demorada_desde(
                       e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(sv.cfg), now())) as d) x),
    'labs', k.labs) || jsonb_build_object('labs_ultimos', app.labs_ultimos(e.id),
    'labs_alterados', case when e.estado = 'programado' then app.labs_alterados_con(e) end,
    'vigencia_labs', k.vig,
    'hb_posquirurgica', (
      select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'cirugia_id', l.cirugia_id)
        from public.laboratorios l
       where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null and l.contexto = 'posquirurgico'
       order by l.tomado_en desc, l.secuencia desc limit 1),
    'valoraciones', jsonb_build_object('vpo', k.vpo, 'vpa', k.vpa),
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo),
                                          'descripcion', x.descripcion, 'origen', x.origen, 'datos', x.datos,
                                          'creado_en', x.creado_en, 'anterior_id', x.anterior_id,
                                          'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
                                          'proceso_desde', x.proceso_desde,
                                          'puede_anular', app.puede_anular_pendiente_de(x, v_es_jefe, v_personal),
                                          'nace_solo', app.pendiente_nace_solo(x),
                                          'puede_no_aplica', app.puede_no_aplica_de(x, e, v_es_jefe, v_personal, v_completa),
                                          'anulable_hasta', app.pendiente_anulable_hasta_de(x, v_es_jefe, v_personal),
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', (select n from app.pendiente_nuevo_de(x, v_personal) n))
                       order by x.creado_en, x.id)
        from public.pendientes x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'), '[]'::jsonb),
    'manejo_conjunto', (
      select jsonb_build_object('id', m.id, 'servicio', m.servicio_conjunto, 'motivo', m.motivo,
                                'origen', m.origen, 'desde', m.iniciado_en,
                                'por', (select q.nombre_completo from public.personal q
                                         where q.id = m.iniciado_por and q.servicio_id = m.servicio_id))
        from public.manejos_conjuntos m
       where m.estancia_id = e.id and m.servicio_id = e.servicio_id and m.concluido_en is null),
    'actualizacion', (
      select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                'fecha_bitacora', a.fecha_bitacora,
                                'hoy', a.fecha_bitacora = v_hoy_guardia)
        from public.pendiente_actualizaciones a where a.anulada_en is null and a.estancia_id = e.id
       order by a.secuencia desc limit 1),
    'semaforo', k.sem,
    'programar', case when k.hay_programar then (select pj from app.programar_json_de(e, k.prot) pj) end,
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', (select h from app.cirugia_hb_control_de(c, sv.cfg -> 'hb_control_cie10') h),
               'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                                         'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                           c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
               'fecha_programada', (select cp.fecha_cirugia from public.cirugia_preparacion cp where cp.cirugia_id = c.id),
               'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                            from public.salidas_operado so where so.cirugia_id = c.id
                           order by so.secuencia desc limit 1))
        from public.cirugias c
       where c.estancia_id = e.id and c.estado <> 'cancelada'
       order by (c.estado = 'realizada') desc,
                coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.solicitada_en) desc
       limit 1),
    -- copia de app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10)
    'meta_tiempo', (
      select jsonb_build_object('nombre', mt.nombre, 'horas_amarillo', mt.horas_amarillo, 'horas_rojo', mt.horas_rojo)
        from public.metas_tiempo mt
        cross join lateral unnest(mt.cie10_prefijos) as p (prefijo)
       where mt.servicio_id = e.servicio_id and mt.activo and app.cie10_empieza_con(e.diagnostico_cie10, p.prefijo)
       order by length(replace(p.prefijo, '.', '')) desc, mt.nombre
       limit 1),
    -- Ronda 3: laboratorios personalizados (resumen; copia de app.censo_labs_personalizados) y
    -- adjuntos (conteo; copia de app.censo_adjuntos_conteo)
    'labs_personalizados', (
      with v as (
        select l.* from public.laboratorios_personalizados l
         where l.estancia_id = e.id and l.anulado_en is null
      ), ult as (
        select distinct on (lower(v.nombre)) v.* from v order by lower(v.nombre), v.tomado_en desc, v.secuencia desc
      )
      select jsonb_build_object(
        'total', (select count(*) from v),
        'de_la_guardia', (select count(*) from v where greatest(v.tomado_en, v.creado_en) >= v_desde),
        'ultimos', coalesce((select jsonb_agg(x.j order by x.tomado_en desc)
                               from (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'valor', u.valor,
                                                               'unidad', u.unidad, 'tomado_en', u.tomado_en) as j,
                                            u.tomado_en
                                       from ult u order by u.tomado_en desc, u.secuencia desc limit 3) x), '[]'::jsonb))),
    'adjuntos', (
      select jsonb_build_object('estudios', count(*) filter (where j.tipo = 'estudio'),
                                'documentos', count(*) filter (where j.tipo = 'documento'))
        from public.adjuntos j join public.archivos a on a.id = j.archivo_id
       where j.estancia_id = e.id and a.subido_en is not null and a.anulado_en is null)
  ))
    from public.estancias e
    join k on k.id = e.id
    join sv on sv.servicio_id = e.servicio_id
   where e.id = any (v_ids);
end $function$;

CREATE OR REPLACE FUNCTION app.salida_tomar_cama(e estancias, p_cama text, p_que text)
 RETURNS estancias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  r public.estancias;
  ocupante text;
begin
  begin
    update public.estancias set cama = p_cama where id = e.id and servicio_id = e.servicio_id returning * into r;
  exception when unique_violation then
    select p.nombre_completo into ocupante
      from public.estancias x join public.pacientes p on p.id = x.paciente_id and p.unidad_id = x.unidad_id
     where x.servicio_id = e.servicio_id and x.egreso_en is null
       and (not x.cama_ajena or app.cama_por_aclarar(x.id, x.servicio_id, x.cama))
       and app.clave_de_cama(x.servicio_id, x.cama) = app.clave_de_cama(x.servicio_id, p_cama) and x.id <> e.id
     limit 1;
    raise exception '% La cama % ya la ocupa %.', p_que, trim(p_cama), coalesce(ocupante, 'otro paciente')
      using errcode = '23505', hint = 'cama_ocupada';
  end;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION app.fn_editar_cama(p_cama uuid, p_identificador text, p_orden integer DEFAULT NULL::integer)
 RETURNS camas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_id text := nullif(trim(p_identificador), '');
  c public.camas;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe administra las camas' using errcode = '42501';
  end if;
  select * into c from public.camas where id = p_cama and servicio_id = v_servicio for update;
  if c.id is null then
    raise exception 'Cama no encontrada' using errcode = 'P0002';
  end if;
  if v_id is null or length(v_id) > 20 then
    raise exception 'Escribe el número de la cama (hasta 20 caracteres)' using errcode = '22023';
  end if;
  if upper(v_id) <> upper(c.identificador) and exists (
       select from public.estancias e where e.servicio_id = v_servicio and e.egreso_en is null
          and (not e.cama_ajena or app.cama_por_aclarar(e.id, e.servicio_id, e.cama))
          and app.clave_de_cama(v_servicio, e.cama) = app.clave_de_cama(v_servicio, c.identificador)) then
    raise exception 'La cama está ocupada; cambia primero de cama al paciente' using errcode = 'P0001';
  end if;
  if (v_id, p_orden) is distinct from (c.identificador, c.orden) then
    update public.camas set identificador = v_id, orden = p_orden where id = c.id returning * into c;
  end if;
  return c;
end $function$;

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
       and app.clave_de_cama(v_servicio, x.cama) = app.clave_de_cama(v_servicio, v_cama) and x.id <> p_estancia
     limit 1;
  end if;
  -- 1368 · Como app.censo_tomar_estancia, pero con el candado débil: mientras espera la cama no detiene a quien, ya con ella,
  -- solo apunta a uno de estos internamientos (el reingreso apunta al anterior).
  perform from public.estancias x where x.id in (p_estancia, v_otra) and x.servicio_id = v_servicio
   order by x.id for no key update;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  elsif e.egreso_en is not null then
    raise exception 'El paciente ya egresó del censo' using errcode = 'P0001';
  elsif p_version <> e.version then
    raise exception 'El paciente cambió mientras lo editabas; vuelve a cargar el censo'
      using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  -- 1368 · A quien está en otro servicio no se le pone cama de aquí, y al que ya regresó no se le anota una de allá.
  -- Sin saber qué veía la pantalla (versión anterior), basta que la cama sea de este servicio.
  if coalesce(p_de_otro_servicio <> e.cama_ajena,
              e.cama_ajena and v_cama is not null
                and app.clave_de_cama(v_servicio, v_cama) is distinct from app.clave_de_cama(v_servicio, e.cama)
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
    if o.egreso_en is null and app.clave_de_cama(v_servicio, o.cama) = app.clave_de_cama(v_servicio, v_cama) then
      -- El turno del rol va antes que las dos camas.
      if e.tratante_temporal then
        perform from public.rol_tratante x where x.servicio_id = v_servicio for update;
      end if;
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
  -- 1368 · Su cama de aquí no pasa a contarse como del otro servicio: si se queda en ella, la conserva.
  if not p_conserva and not e.cama_ajena
     and app.clave_de_cama(e.servicio_id, v_cama) = app.clave_de_cama(e.servicio_id, e.cama) then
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

-- «Deshacer» «Pasa a otro servicio» o «Regresa a Ortopedia».
CREATE OR REPLACE FUNCTION app.fn_deshacer_cambio_servicio(p_cambio uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  c public.cambios_de_servicio;
  e public.estancias;
  p public.pendientes;
  v_queda boolean;
  v_pista text;
begin
  select x.estancia_id into v_estancia from public.cambios_de_servicio x
   where x.id = p_cambio and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Cambio de servicio no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into c from public.cambios_de_servicio where id = p_cambio and servicio_id = v_servicio for update;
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
              where x.estancia_id = c.estancia_id and x.servicio_id = v_servicio and x.secuencia > c.secuencia and x.deshecho_en is null) then
    raise exception 'Hubo otro cambio de servicio después; deshaz primero el más reciente' using errcode = 'P0001';
  end if;

  if c.sentido = 'pasa' then
    if c.manejo_creado and c.manejo_id is not null then
      update public.manejos_conjuntos
         set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'deshecho'
       where id = c.manejo_id and servicio_id = v_servicio and concluido_en is null;
      -- Si al crearla terminó otra (cambio de servicio del manejo conjunto), esa vuelve.
      update public.manejos_conjuntos m
         set concluido_en = null, concluido_por = null, conclusion = null
       where m.servicio_id = v_servicio and m.id = (select x.id from public.manejos_conjuntos x
                      where x.estancia_id = c.estancia_id and x.servicio_id = v_servicio and x.conclusion = 'cambio'
                        and x.concluido_en >= c.creado_en - interval '1 minute'
                      order by x.concluido_en desc limit 1);
    elsif c.pendiente_creado and c.pendiente_id is not null then
      -- Un cambio de antes de 0556 (pendiente «a cargo»).
      update public.pendientes
         set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el cambio de servicio'
       where id = c.pendiente_id and servicio_id = v_servicio and estado = 'abierto';
    end if;
  else
    if c.manejo_id is not null then
      -- Regresa: vuelve el manejo conjunto que terminó.
      update public.manejos_conjuntos
         set concluido_en = null, concluido_por = null, conclusion = null
       where id = c.manejo_id and servicio_id = v_servicio and conclusion = 'regresa'
         and not exists (select from public.manejos_conjuntos v
                          where v.estancia_id = c.estancia_id and v.servicio_id = v_servicio and v.concluido_en is null);
    end if;
    if c.pendiente_id is not null then
      -- Un pendiente «a cargo» de antes de 0556 vuelve como manejo conjunto, no como pendiente.
      select * into p from public.pendientes where id = c.pendiente_id and servicio_id = v_servicio;
      if not exists (select from public.manejos_conjuntos v
                      where v.estancia_id = c.estancia_id and v.servicio_id = v_servicio and v.concluido_en is null) then
        perform app.manejo_conjunto_iniciar(e, coalesce(p.datos ->> 'servicio', 'Otro servicio'), p.descripcion, 'pasa');
      end if;
    end if;
    if c.actualizacion_id is not null then
      update public.pendiente_actualizaciones
         set anulada_en = now(), anulada_por = app.personal_actual()
       where id = c.actualizacion_id and servicio_id = v_servicio and anulada_en is null;
    end if;
  end if;
  -- Cama: la de antes. Si después lo cambiaron a otra de aquí, esa se queda.
  v_queda := e.cama_ajena = c.cama_ajena_anterior
             and (e.cama_ajena, app.clave_de_cama(v_servicio, e.cama))
                 is distinct from (c.cama_ajena_nueva, app.clave_de_cama(v_servicio, c.cama_nueva));
  if not v_queda then
    -- 1368 · La que tenía por aclarar vuelve a estarlo: también la ocupa.
    update public.camas_por_aclarar q set aclarada_en = null
     where q.estancia_id = e.id and q.servicio_id = v_servicio and q.aclarada_en = c.creado_en and c.cama_ajena_anterior
       and app.clave_de_cama(v_servicio, q.cama) = app.clave_de_cama(v_servicio, c.cama_anterior);
    begin
      update public.estancias set cama_ajena = c.cama_ajena_anterior, cama = c.cama_anterior
       where id = e.id and servicio_id = v_servicio;
    exception when unique_violation then
      get stacked diagnostics v_pista = pg_exception_hint;
      if v_pista is distinct from 'cama_ocupada' then
        raise;
      end if;
      -- 1368 · Ya es de otro paciente: a ese no se le mueve; el que regresa queda en espera de cama.
      update public.estancias set cama_ajena = false, cama = null where id = e.id and servicio_id = v_servicio;
      update public.camas_por_aclarar set aclarada_en = now()
       where estancia_id = e.id and servicio_id = v_servicio and aclarada_en is null;
    end;
  end if;
  update public.estancias
     set estado = c.estado_anterior, estado_manual = c.estado_manual_anterior, estado_motivo = c.estado_motivo_anterior
   where id = e.id and servicio_id = v_servicio;
  perform app.recalcular_estado(e.id);
  update public.cambios_de_servicio set deshecho_en = now(), deshecho_por = app.personal_actual()
   where id = c.id and servicio_id = v_servicio;
  select * into e from public.estancias where id = e.id and servicio_id = v_servicio;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                            'cama_ajena', e.cama_ajena, 'repetido', false, 'version', e.version,
                            'cama_ocupada', case when not v_queda and e.cama is null then c.cama_anterior end);
end $function$;

-- ── 2 · El egreso dice lo que de verdad quedó ─────────────────────────────────────────────────
-- La clave del egreso se queda aunque se deshaga: con ella se sabe que ese envío ya se guardó una vez.
alter table public.estancias add column egreso_clave uuid;
create unique index estancias_egreso_clave on public.estancias (servicio_id, egreso_clave) where egreso_clave is not null;
comment on column public.estancias.egreso_clave is 'Clave contra repetidos del último egreso, también si ya se deshizo (1368).';
alter table public.estancia_egresos_deshechos
  add column egreso_clave uuid,
  add column egreso_capturado_en timestamptz,
  add column egreso_registrado_por uuid,
  add column egreso_medio public.medio_egreso,
  add column egreso_destino text,
  add foreign key (egreso_registrado_por, servicio_id) references public.personal (id, servicio_id);
create index estancia_egresos_deshechos_clave on public.estancia_egresos_deshechos (servicio_id, egreso_clave) where egreso_clave is not null;
comment on table public.estancia_egresos_deshechos is
  'Cada egreso que se deshizo: cuál era, quién lo registró, quién lo regresó y cuándo. No se edita.';

-- El egreso que se repite ya se había guardado y el paciente volvió al censo: no se le vuelve a sacar.
create function app.avisar_egreso_regresado(p_estancia uuid, p_por uuid, p_en timestamptz) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  e public.estancias;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = a.servicio_id;
  raise exception 'Ese egreso ya se había guardado y el paciente volvió al censo%.% No se egresó otra vez: si de verdad se va, ábrelo de nuevo desde su ficha.',
      case when e.cama is null then ', en espera de cama' else ', en la ' || e.cama end,
      coalesce(' ' || app.texto_quien_y_cuando(jsonb_build_object('por', app.guardado_quien(p_por), 'en', p_en), 'regresó', 'regresaste') || '.', '')
    using errcode = 'P0001', hint = 'egreso_regresado',
          detail = jsonb_build_object('regresado', jsonb_build_object('por', app.guardado_quien(p_por), 'en', p_en))::text;
end $$;
revoke all on function app.avisar_egreso_regresado(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

drop function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz);
CREATE OR REPLACE FUNCTION app.fn_egresar_censo(p_estancia uuid, p_tipo tipo_egreso, p_medio medio_egreso DEFAULT NULL::medio_egreso, p_ambulancia text DEFAULT NULL::text, p_pendientes text DEFAULT NULL::text, p_decisiones jsonb DEFAULT '[]'::jsonb, p_destino text DEFAULT NULL::text, p_egreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_sin_cirugia text DEFAULT NULL::text, p_clave uuid DEFAULT NULL::uuid)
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
  v_sin_cirugia text := app.texto_sin_cirugia(p_sin_cirugia);
  v_antes public.estancia_egresos_deshechos;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  if p_tipo = 'registro_invalido' then
    raise exception 'Un registro inválido se retira o se anula, no se egresa' using errcode = '22023';
  end if;
  -- 1368 · Con el renglón apartado: dos a la vez se contestan uno tras otro.
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  -- 1368 · Solo es «repetido» el mismo egreso de la misma persona, y contesta la hora que quedó. Lo demás no se guardó:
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
  -- 1368 · Lo mismo que ya se guardó y alguien deshizo. Con clave, la misma; sin clave (versión anterior), el último egreso
  -- deshecho por otra persona, si era de quien lo repite, con los mismos datos y hace menos de 10 minutos.
  if p_clave is not null and exists (select from public.estancias x
                                      where x.servicio_id = v_servicio and x.egreso_clave = p_clave and x.id <> e.id) then
    raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
  end if;
  select * into v_antes from public.estancia_egresos_deshechos y
   where y.servicio_id = v_servicio and y.estancia_id = e.id and (p_clave is null or y.egreso_clave = p_clave)
   order by y.deshecho_en desc limit 1;
  if (case when p_clave is not null then v_antes.id is not null or e.egreso_clave = p_clave
          else v_antes.egreso_registrado_por = app.personal_actual() and v_antes.personal_declarado_id is distinct from app.personal_actual()
               and v_antes.egreso_tipo = p_tipo and v_antes.egreso_medio is not distinct from p_medio
               and v_antes.egreso_destino is not distinct from v_destino and v_ambulancia = 'disponible'
               and v_antes.deshecho_en > now() - interval '10 minutes' end) then
    perform app.avisar_egreso_regresado(e.id, v_antes.personal_declarado_id, v_antes.deshecho_en);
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
  if p_sin_cirugia is not null and v_sin_cirugia is null then
    raise exception 'Elige por qué se va sin operarse: manejo conservador, alta voluntaria o traslado' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);

  -- Necesita ambulancia y no está: alta demorada "Sin ambulancia", sin egresar.
  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    -- 1368 · Se queda en el censo: el protocolo se cierra como en «Alta demorada», en este mismo guardado.
    if v_sin_cirugia is not null then
      perform app.fn_se_va_sin_operarse(e.id, p_sin_cirugia);
      select * into e from public.estancias x where x.id = e.id and x.servicio_id = v_servicio;
    end if;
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

  -- 0670 · El egreso cierra todo, también la VPA sin resultado (app.vpa_pide_resultado).
  perform set_config('argus.cierre_al_egreso', e.id::text || '@' || statement_timestamp()::text, true);
  -- 1368 · Se va sin operarse: el protocolo se cierra aquí, con su motivo y con la marca del egreso, y vuelve con él al
  -- deshacer. Su estado y «requiere protocolo» quedan como estaban al salir.
  if v_sin_cirugia is not null and app.protocolo_pendiente(e) then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = 'Se va sin operarse: ' || v_sin_cirugia, cerrado_al_egreso = true,
           datos = coalesce(datos, '{}'::jsonb) || jsonb_build_object('sin_cirugia', p_sin_cirugia)
     where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto' and tipo = any (app.tipos_protocolo());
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
         egreso_medio = p_medio, egreso_destino = v_destino, egreso_clave = p_clave
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'egreso_capturado_en', e.egreso_capturado_en,
                            'registrado_despues', e.egreso_registrado_despues,
                            'pendientes_cerrados', n, 'destino', e.egreso_destino);
end $function$;

revoke all on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz, text, uuid)
  from public, anon, service_role;
grant execute on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz, text, uuid)
  to authenticated;

drop function app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz);
CREATE OR REPLACE FUNCTION app.fn_egresar_cambio_servicio(p_estancia uuid, p_servicio text, p_cama text DEFAULT NULL::text, p_pendientes text DEFAULT NULL::text, p_decisiones jsonb DEFAULT '[]'::jsonb, p_egreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clave uuid DEFAULT NULL::uuid)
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
                            p_egreso_en, p_clave => p_clave);
  if coalesce((r ->> 'repetido')::boolean, false) then
    -- 1368 · Con otra cama de destino no es el mismo egreso.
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

revoke all on function app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz, uuid) from public, anon, service_role;
grant execute on function app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz, uuid) to authenticated;

-- ── 3 · «Deshacer» deshace ese egreso ─────────────────────────────────────────────────────────
-- Lo que se reabre al deshacer es el mismo pendiente: sigue siendo de quien lo pidió.
CREATE OR REPLACE FUNCTION app.pendiente_nacimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  a public.pendientes;
  r public.pendientes;
begin
  -- Lo que llegue en estas columnas no cuenta.
  new.nacio_de := null;
  new.nacio_en := new.creado_en;
  new.proceso_desde := new.creado_en;
  if new.anterior_id is not null then
    select * into a from public.pendientes x where x.id = new.anterior_id and x.servicio_id = new.servicio_id;
    if a.tipo = new.tipo then
      -- 1. Reapertura: el mismo pendiente sigue sin hacerse.
      new.nacio_en := a.nacio_en;
      new.nacio_de := coalesce(a.nacio_de, a.id);
      new.proceso_desde := a.proceso_desde;
      -- Deshacer no es pedirlo de nuevo: sigue siendo de quien lo pidió, cuando lo pidió. Quién deshizo queda en la fila.
      if new.datos ->> 'reabre' in ('egreso_deshecho', 'ingreso_restituido', 'sin_cirugia_deshecho') then
        new.datos := new.datos || jsonb_build_object('deshecho', jsonb_build_object('por', new.creado_por, 'en', now()));
        new.creado_por := a.creado_por;
        new.creado_en := a.creado_en;
        new.del_jefe := a.del_jefe;
        new.guardia_dia := a.guardia_dia;
        new.guardia_id := a.guardia_id;
      end if;
    elsif a.id is not null then
      -- 2. Eslabón: nacimiento propio; el proceso viene de antes.
      new.proceso_desde := least(a.proceso_desde, new.creado_en);
    end if;
  elsif new.origen = 'manual' and not (new.datos ? 'serie') then
    -- 3. Se vuelve a pedir: manda el último cierre del mismo pendiente (sin reabrir).
    select * into r from public.pendientes x
     where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo and x.estado <> 'abierto'
       and (not (new.tipo = any (app.tipos_por_texto()) or new.datos ? 'escrito')
            or app.texto_pendiente_normalizado(x.descripcion) = app.texto_pendiente_normalizado(new.descripcion))
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = x.servicio_id and s.tipo = x.tipo)
     order by x.cerrado_en desc, x.id
     limit 1;
    if r.id is not null
       and ((r.estado = 'cancelado' and r.cierre_decision is distinct from 'anulado')
            or r.cerrado_en >= new.creado_en - interval '10 minutes') then
      new.nacio_en := r.nacio_en;
      new.nacio_de := coalesce(r.nacio_de, r.id);
      new.proceso_desde := r.proceso_desde;
    end if;
  end if;
  return new;
end $function$;

-- Un pendiente que cerró un egreso y se reabre al deshacerlo es el mismo, en un renglón nuevo que sigue al cerrado:
--  · conserva su origen y la clave de su regla (de eso depende si es «nuevo», quién lo quita y quién lo cumple);
--  · lo que apuntaba al cerrado y sigue vigente, o ya era historia, apunta al nuevo, con su id y sus horas;
--  · lo que terminó el egreso se queda como terminó y se repite, vigente, como estaba.
-- datos.del_egreso es el id del que sigue: así se distingue de cualquier otra reapertura.
alter table public.pendientes drop constraint pendientes_check3;
alter table public.pendientes add constraint pendientes_check3 check (
  case when anterior_id is not null and coalesce(datos ->> 'del_egreso' = anterior_id::text, false) then true
       else (origen = 'cadena') = (anterior_id is not null) end);
drop index public.pendientes_regla;
create unique index pendientes_regla on public.pendientes (estancia_id, regla_clave)
  where regla_clave is not null and not cerrado_al_egreso;

-- ¿Lo único que cambia es que apunta al pendiente reabierto en vez del que cerró el egreso?
create function app.solo_sigue_al_reabierto(antes jsonb, despues jsonb) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(bool_and(k.key in ('pendiente_id', 'madre_id', 'padre_id', 'hijo_id', 'nodo_id', 'pendiente_origen_id')
                           and exists (select from public.pendientes n
                                        where n.id::text = despues ->> k.key and n.anterior_id::text = k.value #>> '{}'
                                          and n.datos ->> 'del_egreso' = n.anterior_id::text
                                          and n.servicio_id = (antes ->> 'servicio_id')::uuid
                                          and n.estancia_id = (antes ->> 'estancia_id')::uuid)), false)
    from jsonb_each(antes) k
   where k.key not in ('version', 'actualizado_en') and k.value is distinct from despues -> k.key
$$;
revoke all on function app.solo_sigue_al_reabierto(jsonb, jsonb) from public, anon;
grant execute on function app.solo_sigue_al_reabierto(jsonb, jsonb) to authenticated, service_role;

-- Lo que no se edita sigue sin editarse, salvo eso.
do $$
declare
  t record;
  v text;
  c constant text := ' WHEN (not app.solo_sigue_al_reabierto(to_jsonb(old), to_jsonb(new))) EXECUTE ';
begin
  for t in select g.oid, g.tgname, x.tabla from unnest(array['pendiente_asignaciones', 'pendiente_tomas', 'pendiente_solicitudes',
                'pendiente_aplazamientos', 'pendiente_envios', 'pendiente_actualizaciones', 'valoracion_vueltas', 'valoracion_pedidos',
                'valoracion_decisiones', 'valoracion_pelotas', 'programar_detenciones', 'programar_eventos', 'adjuntos',
                'formatos_emitidos', 'altas_diferidas', 'manejos_conjuntos', 'cambios_de_servicio']) x (tabla)
             join pg_trigger g on g.tgrelid = ('public.' || x.tabla)::regclass
                              and g.tgname in ('fija', 'fijo', 'inmutable', 'solo_terminar', 'adjunto_antes') loop
    v := pg_get_triggerdef(t.oid);
    execute format('drop trigger %I on public.%I', t.tgname, t.tabla);
    if v like '%BEFORE DELETE OR UPDATE%' then
      execute replace(replace(v, 'BEFORE DELETE OR UPDATE', 'BEFORE DELETE'), 'TRIGGER ' || t.tgname, 'TRIGGER ' || t.tgname || '_al_borrar');
      v := replace(v, 'BEFORE DELETE OR UPDATE', 'BEFORE UPDATE');
    end if;
    execute replace(v, ' EXECUTE ', c);
  end loop;
  -- Al reabrirlo no corre lo que valida o copia para las otras reaperturas: aquí pasa todo, y ya se había validado.
  for t in select g.oid, g.tgname from pg_trigger g
            where g.tgrelid = 'public.pendientes'::regclass
              and g.tgname in ('datos_pedido', 'prioridad_sigue', 'solicitud_sigue', 'detencion_material_reabierta', 'hilo_pelota',
                               'posquirurgica_solo_operado') loop
    v := pg_get_triggerdef(t.oid);
    execute format('drop trigger %I on public.pendientes', t.tgname);
    if t.tgname = 'hilo_pelota' then
      execute replace(replace(v, 'AFTER INSERT OR UPDATE', 'AFTER UPDATE'), 'TRIGGER hilo_pelota', 'TRIGGER hilo_pelota_al_cambiar');
      v := replace(v, 'AFTER INSERT OR UPDATE OF estado', 'AFTER INSERT');
    end if;
    execute case when v like '% WHEN (%' then replace(v, ' WHEN (', ' WHEN (new.datos ->> ''del_egreso'' is distinct from new.anterior_id::text and ')
                 else replace(v, ' EXECUTE ', ' WHEN (new.anterior_id is null or new.datos ->> ''del_egreso'' is distinct from new.anterior_id::text) EXECUTE ') end;
  end loop;
end $$;

-- El renglón que sigue al que cerró el egreso; vacío si ya hay otro igual abierto. Los egresos de antes de 1313 no dejaron marca:
-- la clave de su regla se queda en el cerrado.
create function app.pendiente_reabrir_del_egreso(x public.pendientes) returns uuid
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, anterior_id, datos, creado_por,
                                 visto_en, visto_por)
  values (x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion,
          case when x.origen = 'regla' and not x.cerrado_al_egreso then 'cadena' else x.origen end,
          case when x.cerrado_al_egreso then x.regla_clave end, x.id,
          (x.datos - 'sin_cirugia') || jsonb_build_object('reabre', 'egreso_deshecho', 'del_egreso', x.id)
            || case when coalesce(x.datos ->> 'reabre', 'egreso_deshecho') = 'egreso_deshecho' then '{}'
                    else jsonb_build_object('reabria', x.datos -> 'reabre') end,
          app.personal_actual(), x.visto_en, x.visto_por)
  on conflict do nothing
  returning id
$$;

-- ¿Se volvió a pedir? Haber vuelto de un egreso no cuenta: quien lo escribió lo puede quitar igual que antes.
create function app.pendiente_pedido_de_nuevo(p public.pendientes) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with recursive l (id, anterior_id, nacio_de, vuelve) as (
    select p.id, p.anterior_id, p.nacio_de, coalesce(p.datos ->> 'del_egreso' = p.anterior_id::text, false)
    union all
    select a.id, a.anterior_id, a.nacio_de, coalesce(a.datos ->> 'del_egreso' = a.anterior_id::text, false)
      from l join public.pendientes a on a.id = l.anterior_id and a.servicio_id = p.servicio_id
     where l.vuelve)
  select coalesce(bool_or(l.nacio_de is not null) filter (where not l.vuelve), false) from l
$$;
revoke all on function app.pendiente_pedido_de_nuevo(public.pendientes) from public, anon, service_role;
grant execute on function app.pendiente_pedido_de_nuevo(public.pendientes) to authenticated;
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values ('app.puede_anular_pendiente_de(public.pendientes, boolean, uuid)'::regprocedure, 'x.nacio_de is null', 'not app.pendiente_pedido_de_nuevo(x)'),
                                 ('app.fn_anular_pendiente(uuid, text, text)', 'p.nacio_de is not null', 'app.pendiente_pedido_de_nuevo(p)')) z (fn, antes, ahora) loop
    v := pg_get_functiondef(f.fn);
    if position(f.antes in v) = 0 then
      raise exception 'La función % ya no es la que se esperaba', f.fn;
    end if;
    execute replace(v, f.antes, f.ahora);
  end loop;
end $$;

-- Lo que cerró ese egreso vuelve abierto. Se cerró al capturar el egreso, no a la hora declarada.
create function app.pendientes_vuelven_al_deshacer(e public.estancias, p_captura timestamptz) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.pendientes;
  v_nuevo uuid;
  v_detencion uuid;
  v_ids jsonb := '{}';
  n integer := 0;
begin
  for x in select p.* from public.pendientes p
            where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado <> 'abierto'
              and app.lo_cerro_el_egreso(p, p_captura)
              and not exists (select from public.pendientes s where s.anterior_id = p.id and s.servicio_id = e.servicio_id and s.tipo = p.tipo)
              and not exists (select from public.pendiente_serie_vueltas v where v.servicio_id = e.servicio_id and v.pendiente_id = p.id)
            order by p.nacio_en, p.id loop
    v_nuevo := app.pendiente_reabrir_del_egreso(x);
    continue when v_nuevo is null;
    n := n + 1;
    v_ids := v_ids || jsonb_build_object(x.id::text, v_nuevo);
    -- Lo que detenía «Programar» y terminó porque el egreso cerró su pendiente.
    v_detencion := null;
    insert into public.programar_detenciones (unidad_id, servicio_id, estancia_id, programar_id, motivo, texto, pendiente_id,
                                              pendiente_creado, creado_en, creado_por)
    select d.unidad_id, d.servicio_id, d.estancia_id, d.programar_id, d.motivo, d.texto, v_nuevo, d.pendiente_creado, d.creado_en, d.creado_por
      from public.programar_detenciones d
     where d.servicio_id = e.servicio_id and d.pendiente_id = x.id and d.terminada_en = x.cerrado_en
       and not exists (select from public.programar_detenciones o
                        where o.servicio_id = e.servicio_id and o.programar_id = d.programar_id and o.motivo = d.motivo
                          and o.terminada_en is null and o.texto is not distinct from d.texto)
     order by d.creado_en desc limit 1
    returning id into v_detencion;
    if v_detencion is not null then
      update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_detencion)
       where id = v_nuevo and servicio_id = e.servicio_id;
    end if;
  end loop;
  perform app.pendientes_siguen_al_reabierto(e, v_ids, p_captura);
  return n;
end $$;

-- Todo lo que cuelga del renglón cerrado pasa al reabierto (p_ids: {cerrado: nuevo}).
create function app.pendientes_siguen_al_reabierto(e public.estancias, p_ids jsonb, p_captura timestamptz) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.pendiente_asignaciones t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.pendiente_prioridades t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.pendiente_aplazamientos t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.pendiente_envios t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.pendiente_actualizaciones t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.programar_eventos t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.adjuntos t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.formatos_emitidos t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.altas_diferidas t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.cambios_de_servicio t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  update public.pendientes_vistos t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and p_ids ? t.pendiente_id::text;
  update public.programar_detenciones t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text and t.terminada_en is distinct from p_captura;
  update public.manejos_conjuntos t set pendiente_origen_id = (p_ids ->> t.pendiente_origen_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_origen_id::text;
  update public.solicitudes_material t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text and t.anulada_en is null;

  -- Quien lo tenía cuando se cerró, si no tomó otra cosa mientras tanto.
  update public.pendiente_tomas t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text and t.soltada_en is distinct from p_captura;
  insert into public.pendiente_tomas (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, tanda_clave, ultimo_avance_en,
                                      creado_en)
  select t.unidad_id, t.servicio_id, (p_ids ->> t.pendiente_id::text)::uuid, t.estancia_id, t.persona_id, t.origen, t.tomada_en, t.tanda_clave,
         t.ultimo_avance_en, t.creado_en
    from public.pendiente_tomas t
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and t.soltada_en = p_captura and p_ids ? t.pendiente_id::text
     and (t.origen <> 'modo' or not exists (select from public.pendiente_tomas o
                                             where o.servicio_id = e.servicio_id and o.persona_id = t.persona_id and o.soltada_en is null
                                               and o.origen = 'modo' and o.tanda_clave is distinct from t.tanda_clave))
  on conflict do nothing;
  -- Quien dijo «No se pudo» de un prioritario, sin que el jefe contestara: el egreso lo dio por visto.
  insert into public.prioridad_no_se_pudo (unidad_id, servicio_id, prioridad_id, persona_id, motivo, nota, registrado_en, creado_en)
  select y.unidad_id, y.servicio_id, y.prioridad_id, y.persona_id, y.motivo, y.nota, y.registrado_en, y.creado_en
    from public.prioridad_no_se_pudo y
    join public.pendiente_prioridades q on q.id = y.prioridad_id and q.servicio_id = y.servicio_id and q.retirada_en is null
   where y.servicio_id = e.servicio_id and y.atendido_en = p_captura and y.decision = 'quitar'
     and exists (select from jsonb_each_text(p_ids) i where i.value = q.pendiente_id::text)
  on conflict do nothing;

  -- El hilo de la valoración: qué contestaron, qué pidieron y qué se decidió. Lo que el egreso preguntó al cerrar («no se pudo,
  -- ¿qué sigue?») se retira.
  update public.valoracion_decisiones t set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo el egreso'
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and t.sobre = 'no_se_pudo' and t.creado_en = p_captura
     and t.anulada_en is null and p_ids ? t.hijo_id::text;
  update public.valoracion_decisiones t set madre_id = coalesce((p_ids ->> t.madre_id::text)::uuid, t.madre_id),
                                            hijo_id = coalesce((p_ids ->> t.hijo_id::text)::uuid, t.hijo_id)
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and (p_ids ? t.madre_id::text or p_ids ? t.hijo_id::text)
     and t.creado_en <> p_captura;
  update public.valoracion_vueltas t set madre_id = coalesce((p_ids ->> t.madre_id::text)::uuid, t.madre_id),
                                         nodo_id = coalesce((p_ids ->> t.nodo_id::text)::uuid, t.nodo_id)
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and (p_ids ? t.madre_id::text or p_ids ? t.nodo_id::text);
  update public.valoracion_pedidos t set madre_id = coalesce((p_ids ->> t.madre_id::text)::uuid, t.madre_id),
                                         padre_id = coalesce((p_ids ->> t.padre_id::text)::uuid, t.padre_id),
                                         hijo_id = coalesce((p_ids ->> t.hijo_id::text)::uuid, t.hijo_id)
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id
     and (p_ids ? t.madre_id::text or p_ids ? t.padre_id::text or p_ids ? t.hijo_id::text);
  -- Quién tenía la pelota: la que cerró el egreso vuelve, desde entonces; las de antes son historia del mismo.
  insert into public.valoracion_pelotas (unidad_id, servicio_id, estancia_id, tipo, madre_id, pelota, quien, desde, creado_en)
  select distinct on (t.madre_id) t.unidad_id, t.servicio_id, t.estancia_id, t.tipo, (p_ids ->> t.madre_id::text)::uuid, t.pelota, t.quien,
         t.desde, t.creado_en
    from public.valoracion_pelotas t
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.madre_id::text and t.hasta >= p_captura
     and t.creado_en < p_captura
   order by t.madre_id, t.desde desc, t.creado_en desc
  on conflict do nothing;
  update public.valoracion_pelotas t set madre_id = (p_ids ->> t.madre_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.madre_id::text and t.hasta < p_captura;
  -- Al final: con cada solicitud se vuelve a ver quién tiene la pelota, y para eso ya debe estar todo.
  update public.pendiente_solicitudes t set pendiente_id = (p_ids ->> t.pendiente_id::text)::uuid
   where t.servicio_id = e.servicio_id and t.estancia_id = e.id and p_ids ? t.pendiente_id::text;
  perform app.hilo_anotar_pelota(i.value::uuid) from jsonb_each_text(p_ids) i;
end $$;
revoke all on function app.pendientes_vuelven_al_deshacer(public.estancias, timestamptz), app.pendientes_siguen_al_reabierto(public.estancias, jsonb, timestamptz),
  app.pendiente_reabrir_del_egreso(public.pendientes)
  from public, anon, authenticated, service_role;

-- Cerrar un pendiente cuenta como avance de la tanda de quien lo llevaba. El egreso cierra todos los del paciente: eso no es avance
-- en los demás de ese mismo paciente, que se sueltan ahí mismo y vuelven tal cual si se deshace.
create or replace function app.modo_toma_al_cerrar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tandas uuid[];
  v_egreso constant boolean := current_setting('argus.cierre_al_egreso', true)
    is not distinct from new.estancia_id::text || '@' || statement_timestamp()::text;
begin
  if old.estado <> 'abierto' or new.estado = 'abierto' then
    return null;
  end if;
  with selladas as (
    update public.pendiente_tomas t
       set soltada_en = now(),
           soltada_motivo = case when new.estado = 'resuelto' and t.persona_id = new.cerrado_por
                                 then 'hecho' else 'otro_lo_hizo' end
     where t.servicio_id = new.servicio_id and t.pendiente_id = new.id and t.soltada_en is null
       and t.origen = 'modo'
    returning t.tanda_clave)
  select array_agg(distinct tanda_clave) into v_tandas from selladas;
  if v_tandas is not null and v_egreso then
    update public.pendiente_tomas o set ultimo_avance_en = now()
     where o.servicio_id = new.servicio_id and o.tanda_clave = any (v_tandas) and o.soltada_en is null
       and o.ultimo_avance_en < now() and o.estancia_id <> new.estancia_id;
  elsif v_tandas is not null then
    perform app.modo_avanzar_tandas(new.servicio_id, v_tandas);
  end if;
  return null;
end $$;

-- La vuelta de una serie, igual: con quién la pidió, a quién se asignó y quién la tenía.
CREATE OR REPLACE FUNCTION app.series_vuelven_al_deshacer(e estancias, p_captura timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_yo uuid := app.personal_actual();
  s public.pendiente_series;
  ult public.pendiente_serie_vueltas;
  p public.pendientes;
  v_nuevo uuid;
  v_estado text;
  n integer := 0;
begin
  for s in select * from public.pendiente_series x
            where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'terminada'
              and x.terminada_motivo = 'egreso' and x.terminada_en >= p_captura - interval '1 minute'
            order by x.creada_en, x.id
              for update loop
    -- Como estaba antes de terminar (la constancia de «terminar» guarda el estado de antes).
    select coalesce(c.antes ->> 'estado', 'activa') into v_estado
      from public.pendiente_serie_cambios c
     where c.servicio_id = e.servicio_id and c.serie_id = s.id and c.accion = 'terminar'
     order by c.en desc, c.id desc limit 1;
    v_estado := case when v_estado = 'pausada' then 'pausada' else 'activa' end;
    -- Ya hay otra serie viva igual (se pidió de nuevo mientras tanto): esta no vuelve.
    if exists (select from public.pendiente_series o
                where o.servicio_id = e.servicio_id and o.estancia_id = e.id and o.estado <> 'terminada'
                  and o.tipo = s.tipo
                  and coalesce(lower(trim(o.descripcion)), '') = coalesce(lower(trim(s.descripcion)), '')) then
      continue;
    end if;
    update public.pendiente_series
       set estado = v_estado, terminada_en = null, terminada_por = null, terminada_motivo = null,
           -- Corre desde ahora: el tiempo fuera no cuenta como omisión (en pausa no corre).
           vigente_desde = case when v_estado = 'activa' then now() else vigente_desde end
     where id = s.id and servicio_id = e.servicio_id;
    insert into public.pendiente_serie_cambios
      (unidad_id, servicio_id, estancia_id, serie_id, accion, antes, despues, por)
    values (s.unidad_id, s.servicio_id, s.estancia_id, s.id, 'reanudar',
            jsonb_build_object('estado', 'terminada', 'frecuencia', s.frecuencia),
            jsonb_build_object('estado', v_estado, 'frecuencia', s.frecuencia, 'motivo', 'egreso_deshecho'), v_yo);
    -- Su última vuelta, cerrada por ese egreso y con el periodo en curso: vuelve a estar vigente con
    -- su pendiente reabierto en cadena (la de un periodo ya pasado se queda como está).
    select * into ult from public.pendiente_serie_vueltas x
     where x.servicio_id = e.servicio_id and x.serie_id = s.id
     order by x.periodo_desde desc limit 1;
    if v_estado = 'activa' and ult.id is not null and ult.resultado is not null and ult.pendiente_id is not null
       and ult.periodo_hasta > now() then
      select * into p from public.pendientes x
       where x.id = ult.pendiente_id and x.servicio_id = e.servicio_id and x.estado <> 'abierto'
         and app.lo_cerro_el_egreso(x, p_captura);
      if p.id is not null then
        v_nuevo := app.pendiente_reabrir_del_egreso(p);
        if v_nuevo is not null then
          perform app.pendientes_siguen_al_reabierto(e, jsonb_build_object(p.id::text, v_nuevo), p_captura);
          update public.pendiente_serie_vueltas
             set pendiente_id = v_nuevo, resultado = null, motivo = null, cerrada_en = null
           where id = ult.id and servicio_id = e.servicio_id and resultado is not null;
        end if;
      end if;
    end if;
    if v_estado = 'activa' then
      perform app.serie_poner_al_dia(s.id, e.servicio_id, now());
    end if;
    n := n + 1;
  end loop;
  return n;
end $function$;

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
  v_sin_cirugia boolean;
  n integer;
begin
  -- Primero la estancia y luego el paciente, como en todo lo demás.
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for no key update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  perform from public.pacientes p where p.id = v_e.paciente_id and p.unidad_id = v_e.unidad_id for no key update;
  if v_e.egreso_en is null then
    -- 1368 · Repetir el propio «Deshacer», porque no llegó la respuesta: sí regresó.
    if exists (select from public.estancia_egresos_deshechos d
                where d.estancia_id = v_e.id and d.servicio_id = v_servicio and d.egreso_capturado_en = p_egreso
                  and d.personal_declarado_id = app.personal_actual()) then
      return v_e;
    end if;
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
    raise exception 'Ya pasó el corte de las 07:00: solo el jefe puede regresarlo al censo.'
      using errcode = '42501', hint = 'pasado_el_corte';
  end if;
  -- 1368 · Solo se deshace ese egreso: el que nombra la pantalla.
  if p_egreso <> v_captura then
    raise exception 'Ahora hay otro egreso, que no se tocó: %', app.texto_del_egreso(v_e.id) using errcode = 'P0001', hint = 'otro_egreso';
  end if;
  if v_despues and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer un egreso después del corte requiere motivo' using errcode = '22023';
  end if;
  -- 1368 · El que registró otra persona: a propósito, diciendo cuál.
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
     sesion_id, personal_declarado_id, egreso_clave, egreso_capturado_en, egreso_registrado_por, egreso_medio, egreso_destino)
  values (v_e.unidad_id, v_e.servicio_id, v_e.id, v_e.egreso_en, v_e.egreso_tipo, v_despues,
          nullif(trim(p_motivo), ''), auth.uid(), app.personal_actual(), v_e.egreso_clave, v_captura, v_e.egreso_registrado_por,
          v_e.egreso_medio, v_e.egreso_destino);

  -- El egreso con clave cierra el protocolo él mismo y lo deja marcado: lo que se cerró antes, aunque sea un momento antes, no es
  -- suyo. La versión anterior no manda clave y lo cerraba en otro guardado, un momento antes.
  v_sin_cirugia := v_e.egreso_clave is null and exists (
    select from public.pendientes x
     where x.estancia_id = v_e.id and x.servicio_id = v_servicio and x.estado = 'cancelado' and not x.cerrado_al_egreso
       and x.datos ? 'sin_cirugia' and x.cerrado_por = v_e.egreso_registrado_por
       and x.cerrado_en between v_captura - interval '1 minute' and v_captura
       and not exists (select from public.pendientes y where y.anterior_id = x.id and y.servicio_id = v_servicio and y.tipo = x.tipo));

  update public.estancias set egreso_en = null, egreso_tipo = null
   where id = p_estancia and servicio_id = v_servicio returning * into v_e;

  -- 0602 · Las series que terminaron solas con este egreso vuelven como estaban (Ángel, 6 dic).
  perform app.series_vuelven_al_deshacer(v_e, v_captura);

  -- Lo que cerró ese egreso vuelve abierto, como estaba.
  n := app.pendientes_vuelven_al_deshacer(v_e, v_captura);
  if v_sin_cirugia then
    perform app.fn_deshacer_sin_operarse(v_e.id);
  end if;
  if n > 0 or v_sin_cirugia then
    perform app.recalcular_estado(v_e.id);
    select * into v_e from public.estancias where id = v_e.id and servicio_id = v_servicio;
  end if;
  return v_e;
end $function$;
revoke all on function app.fn_deshacer_egreso(uuid, text, timestamptz, boolean) from public, anon, service_role;
grant execute on function app.fn_deshacer_egreso(uuid, text, timestamptz, boolean) to authenticated;
comment on function app.fn_deshacer_egreso(uuid, text, timestamptz, boolean) is
  'guardado: deshace solo el egreso que se nombra; el de otra persona, solo confirmado; si ya es otro o ya se deshizo, no cambia nada y dice quién y cuándo';

-- Va desde el último corte. Su lista y el número «Egresos» del pie del censo; no cambia la entrega de guardia, el Resumen de
-- piso, el tablero ni el impreso. Al jefe le trae aparte ('antes_del_corte', que no se cuenta) lo registrado en la guardia
-- anterior: pasado el corte solo él puede regresarlo.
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
  -- 1368 · El día de guardia: de las 07:00 a las 07:00 del día siguiente, en la hora del hospital.
  v_dia := app.dia_de_guardia_de(v_servicio, now());
  v_desde := (v_dia + time '07:00') at time zone v_zona;
  v_hasta := (v_dia + 1 + time '07:00') at time zone v_zona;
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
      from jsonb_array_elements(app.egresos_entre(v_servicio, v_desde, v_hasta)) with ordinality x (e, n)))
    || case when v_jefe and v_captura then jsonb_build_object('antes_del_corte', (
         select coalesce(jsonb_agg(x.e || jsonb_build_object('deshacer', 'motivo') order by x.n), '[]'::jsonb)
           from jsonb_array_elements(app.egresos_entre(v_servicio, (v_dia - 1 + time '07:00') at time zone v_zona, v_desde))
                with ordinality x (e, n)
          where coalesce(x.e ->> 'egreso_capturado_en', x.e ->> 'egreso_en')::timestamptz < v_desde)) else '{}'::jsonb end;
end $function$;

-- Los mismos candados y en el mismo orden al devolver al censo un registro retirado.
CREATE OR REPLACE FUNCTION app.fn_restituir_estancia(p_estancia uuid, p_motivo text DEFAULT NULL::text)
 RETURNS estancias
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  n integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe devuelve al censo un registro retirado' using errcode = '42501';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio for no key update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  perform from public.pacientes p where p.id = e.paciente_id and p.unidad_id = e.unidad_id for no key update;
  if e.invalidada_en is null then
    if e.egreso_en is null then
      return e;
    end if;
    raise exception 'Ese internamiento no fue retirado por error (para un egreso, deshacer egreso)' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias x where x.paciente_id = e.paciente_id and x.unidad_id = e.unidad_id and x.egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;
  update public.estancias
     set egreso_en = null, egreso_tipo = null, invalidada_en = null, invalidada_tipo = null,
         invalidada_motivo = null, invalidada_por = null
   where id = e.id and servicio_id = v_servicio returning * into e;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                 creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'ingreso_restituido'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'cancelado' and x.cierre_nota in ('Ingreso anulado', 'Registro retirado por error')
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = v_servicio and s.tipo = x.tipo)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(e.id);
    select * into e from public.estancias where id = e.id and servicio_id = v_servicio;
  end if;
  return e;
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
  -- 1368 · Solo se libera la cama que se nombró. Sin nombre (versión anterior), la que tenía al salir o puso esta persona.
  v_cambio := app.guardado_ultimo_cambio('public.estancias', e.id, array['cama']);
  if coalesce(app.clave_de_cama(v_servicio, p_cama) <> app.clave_de_cama(v_servicio, e.cama),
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
  -- 1368 · Solo se libera la cama que se nombró.
  if p_cama is not null and not coalesce(p_guarda_cama, true)
     and app.clave_de_cama(v_servicio, p_cama) is distinct from app.clave_de_cama(v_servicio, e.cama) then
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
