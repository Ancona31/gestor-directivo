-- 1246 · Programación oficial (2 de 3): leer, liberar, sacar versión, anestesiólogo e imprimir.
-- Todo SOLO para moderadores (app.exigir_moderador en la primera línea; la unidad sale de ahí).
--
--   app.mesa_oficial(p_dia) → la semana de ese día (y lo que alcance su jornada acumulada)
--   app.fn_mesa_liberar_oficial(p_dias) → libera los que aún no; un toque, nunca solo
--   app.fn_mesa_version_oficial(p_dia, p_version) → la versión siguiente, si algo cambió
--   app.fn_mesa_poner_anestesiologo(p_fecha, p_sala, p_turno, p_programacion, p_nombre)
--   app.fn_mesa_papel_oficial(p_dias, p_version, p_accion) → lo que llevan las hojas, y lo anota
--
-- Sustituyen a app.mesa_oficial(semana) y app.fn_mesa_imprimir_oficial(semana) (1155, 1156, 1175):
-- la impresión semanal contada por renglones del registro. public.mesa_impresiones queda como
-- historia; ya nadie le escribe.
drop function app.mesa_oficial(date);
drop function app.fn_mesa_imprimir_oficial(date);
comment on table public.mesa_impresiones is
  'Histórica: impresiones semanales de la programación oficial hasta 1245. Desde entonces, public.mesa_liberaciones. Inmutable.';

-- ── Liberar publica el día de cada servicio ─────────────────────────────────────────────────────
-- «Publicado» significa lo mismo que siempre (0930): la hoja del día del servicio que quedó firme.
-- Antes lo hacía cada jefe con «Publicar día»; ahora, al liberar, para todos. De eso siguen saliendo
-- «Cambió después de publicar» y las reimpresiones de hojas quirúrgicas. Versión nueva solo si su
-- hoja cambió. Quien publica queda anotado solo si es de ese servicio (su llave es de ahí).
--
-- El día queda publicado para TODOS los servicios de la unidad. El que no tiene cirugías ese día no
-- recibe una publicación vacía (no llena sus lecturas); si después programa la primera, nace entonces
-- (app.oficial_publicar_primera): su cirugía sale «se agregó después de publicar», no «tentativa».
create or replace function app.oficial_publicar_servicios(p_unidad uuid, p_fecha date, p_quien uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  u public.publicaciones_dia;
  v_contenido jsonb;
  n integer := 0;
begin
  for s in select sv.id,
                  (select h.id from public.servicios_hospital h
                    where h.unidad_id = p_unidad and h.servicio_argus_id = sv.id and h.quitado_en is null limit 1) as sh
             from public.servicios sv
            where sv.unidad_id = p_unidad
            order by sv.id loop
    -- El candado, de todos: una primera cirugía a medio programar no se queda entre los dos caminos.
    perform pg_advisory_xact_lock(app.candado_publicar(s.id, p_fecha));
    select jsonb_build_object('fecha', p_fecha, 'cirugias',
             coalesce(jsonb_agg(app.hoja_del_dia_entrada(p, s.sh) order by sa.orden, sa.nombre collate "C", p.inicio, p.id), '[]'))
      into v_contenido
      from public.programaciones_quirofano p
      join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p.unidad_id
     where p.servicio_id = s.id and p.unidad_id = p_unidad and p.fecha = p_fecha
       and p.liberada_en is null and p.cirugia_id is not null;
    select * into u from public.publicaciones_dia d
     where d.servicio_id = s.id and d.unidad_id = p_unidad and d.fecha = p_fecha order by d.version desc limit 1;
    if (u.id is null and v_contenido -> 'cirugias' <> '[]'::jsonb) or u.huella <> md5(v_contenido::text) then
      insert into public.publicaciones_dia (unidad_id, servicio_id, fecha, version, contenido, huella, publicada_por)
      values (p_unidad, s.id, p_fecha, coalesce(u.version, 0) + 1, v_contenido, md5(v_contenido::text),
              (select x.id from public.personal x where x.id = p_quien and x.servicio_id = s.id));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function app.oficial_publicar_servicios(uuid, date, uuid) from public, anon, authenticated, service_role;

-- ── Lo que no crea versión: anestesiólogo y procedencia ─────────────────────────────────────────
-- La procedencia de una fila (de su `clave`), como está ahora. Interna.
create or replace function app.oficial_procedencia(p_unidad uuid, p_fila jsonb) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p_fila ->> 'clave' like 'p:%' then
           (select x.procedencia from public.colegiada_pendientes x
             where x.unidad_id = p_unidad and x.id = substr(p_fila ->> 'clave', 3)::uuid)
         else
           (select app.mesa_procedencia(p) from public.programaciones_quirofano p
             where p.unidad_id = p_unidad and p.id = (p_fila ->> 'programacionId')::uuid) end
$$;
revoke all on function app.oficial_procedencia(uuid, jsonb) from public, anon, authenticated, service_role;

-- Las filas con su anestesiólogo y su procedencia (cama o externo): los de ahora; si la versión ya se
-- sustituyó (p_siguiente: la que le siguió), los que tenía en ese momento. Interna.
create or replace function app.oficial_al_dia(p_unidad uuid, p_fecha date, p_filas jsonb, p_siguiente uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x || jsonb_build_object(
           'anestesiologo', app.mesa_anestesiologo_de(p_unidad, p_fecha, (x ->> 'salaId')::uuid,
                                                      (x ->> 'turno')::public.turno_quirurgico,
                                                      (x ->> 'programacionId')::uuid, s.creado_en),
           'procedencia', case when s.id is null then app.oficial_procedencia(p_unidad, x)
                               else s.contenido -> 'procedencias' ->> (x ->> 'clave') end) order by n), '[]'::jsonb)
    from jsonb_array_elements(p_filas) with ordinality t (x, n)
    left join public.mesa_liberaciones s on s.id = p_siguiente and s.unidad_id = p_unidad
$$;
revoke all on function app.oficial_al_dia(uuid, date, jsonb, uuid) from public, anon, authenticated, service_role;

-- La publicación vacía del día ya liberado de un servicio que no tenía cirugías, con la hora en que se
-- liberó. Interna: la llama el disparador de las programaciones.
create or replace function app.oficial_publicar_primera(p_unidad uuid, p_servicio uuid, p_fecha date) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.publicaciones_dia (unidad_id, servicio_id, fecha, version, contenido, huella, publicada_en)
  select p_unidad, p_servicio, p_fecha, 1, v.c, md5(v.c::text), l.liberada_en
    from (select x.liberada_en from public.mesa_liberaciones x
           where x.unidad_id = p_unidad and x.fecha = p_fecha order by x.version desc limit 1) l
    cross join (select jsonb_build_object('fecha', p_fecha, 'cirugias', '[]'::jsonb) as c) v
   where not exists (select from public.publicaciones_dia d where d.servicio_id = p_servicio and d.fecha = p_fecha)
  on conflict (servicio_id, fecha, version) do nothing
$$;
revoke all on function app.oficial_publicar_primera(uuid, uuid, date) from public, anon, authenticated, service_role;

-- El disparador de 0963, con ese paso: al llegar una cirugía a un día ya liberado.
create or replace function app.programacion_tras_publicar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fechas date[] := case when tg_op = 'UPDATE' then array[old.fecha, new.fecha] else array[new.fecha] end;
  f date;
begin
  if new.cirugia_id is null then
    return new;
  end if;
  for f in select distinct x from unnest(v_fechas) x order by 1 loop
    perform pg_advisory_xact_lock_shared(app.candado_publicar(new.servicio_id, f));
  end loop;
  if tg_op = 'UPDATE'
     and (new.sala_id, new.fecha, new.inicio, new.fin, new.estado, new.liberada_en)
         is not distinct from (old.sala_id, old.fecha, old.inicio, old.fin, old.estado, old.liberada_en) then
    return new;
  end if;
  -- 0963: suspender o cancelar libera la programación, pero no es un cambio de la programación.
  if tg_op = 'UPDATE' and old.liberada_en is null and new.liberada_en is not null
     and new.liberada_motivo in ('suspendida', 'cancelada')
     and (new.sala_id, new.fecha, new.inicio, new.fin) is not distinct from (old.sala_id, old.fecha, old.inicio, old.fin) then
    return new;
  end if;
  if new.liberada_en is null then
    perform app.oficial_publicar_primera(new.unidad_id, new.servicio_id, new.fecha);
  end if;
  if exists (select from public.publicaciones_dia d
              where d.servicio_id = new.servicio_id and d.fecha = any (v_fechas)) then
    new.cambio_tras_publicar_en := now();
  end if;
  return new;
end $$;
revoke all on function app.programacion_tras_publicar() from public, anon, authenticated, service_role;

-- Guarda la copia de un día (la 1, o la siguiente con lo que cambió marcado). Sin cambios no hace
-- nada. Mientras tanto nadie mueve nada de ese día (los candados de sala y fecha de la mesa). Interna.
create or replace function app.oficial_guardar(m public.personal, p_fecha date, p_ahora timestamptz)
returns public.mesa_liberaciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := m.unidad_id;
  a public.mesa_liberaciones;
  v_filas jsonb;
  v_cambios jsonb := '[]';
begin
  perform app.quirofano_candados(array(select s.id || '/' || p_fecha from public.salas s where s.unidad_id = v_unidad));
  select * into a from public.mesa_liberaciones x
   where x.unidad_id = v_unidad and x.fecha = p_fecha order by x.version desc limit 1;
  v_filas := app.oficial_filas(v_unidad, p_fecha);
  if a.id is not null then
    v_cambios := app.oficial_cambios(a.contenido -> 'filas', v_filas, p_fecha);
    if jsonb_array_length(v_cambios) = 0 then
      return a;
    end if;
  end if;
  -- Cada fila con su marca; las que ya no van, tachadas en su lugar de antes.
  select coalesce(jsonb_agg(z.f order by z.orden, z.sala collate "C", z.turno nulls last, z.minuto collate "C",
                                     z.quitada, z.clave collate "C"), '[]')
    into v_filas
    from (select y.f, sa.orden, y.f ->> 'sala' as sala, (y.f ->> 'turno')::public.turno_quirurgico as turno,
                 -- La madrugada del nocturno va después de la noche.
                 case when y.f ->> 'turno' = 'nocturno' and y.f ->> 'inicio' < '12:00' then '3' else '1' end || (y.f ->> 'inicio') as minuto,
                 coalesce(y.f -> 'marca' ->> 'tipo', '') = 'quitada' as quitada, y.f ->> 'clave' as clave
            from (select x - 'faltan' || case when k.c is not null
                                              then jsonb_build_object('marca', k.c - 'fila' - 'clave' - 'programacionId' - 'paciente')
                                              else '{}'::jsonb end as f
                    from jsonb_array_elements(v_filas) x
                    left join lateral (select c from jsonb_array_elements(v_cambios) c where c ->> 'clave' = x ->> 'clave') k on true
                  union all
                  select (c -> 'fila') - 'faltan' || jsonb_build_object('marca', jsonb_build_object('tipo', 'quitada'))
                    from jsonb_array_elements(v_cambios) c where c ->> 'tipo' = 'quitada') y
            left join public.salas sa on sa.id = (y.f ->> 'salaId')::uuid and sa.unidad_id = v_unidad) z;
  insert into public.mesa_liberaciones (unidad_id, servicio_id, fecha, version, contenido, liberada_por, liberada_en)
  values (v_unidad, app.anfitrion_de(v_unidad), p_fecha, coalesce(a.version, 0) + 1,
          jsonb_build_object(
            'hospital', (select u.nombre from public.unidades u where u.id = v_unidad),
            'festivo', (select f.nombre from app.festivos_de_unidad(v_unidad, p_fecha, p_fecha) f limit 1),
            'acumulada', extract(isodow from p_fecha) >= 6,
            'por', m.nombre_completo, 'cambios', jsonb_array_length(v_cambios), 'filas', v_filas,
            'procedencias', (select jsonb_object_agg(x ->> 'clave', app.oficial_procedencia(v_unidad, x))
                               from jsonb_array_elements(a.contenido -> 'filas') x)),
          m.id, p_ahora)
  returning * into a;
  perform app.oficial_publicar_servicios(v_unidad, p_fecha, m.id);
  return a;
end $$;
revoke all on function app.oficial_guardar(public.personal, date, timestamptz) from public, anon, authenticated, service_role;

-- ── Liberar ─────────────────────────────────────────────────────────────────────────────────────
-- → {dias: [{fecha, version}]} · Los ya liberados se quedan como están (dos toques, un resultado).
create or replace function app.fn_mesa_liberar_oficial(p_dias date[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  t record;
  f date;
  a public.mesa_liberaciones;
  v jsonb := '[]';
begin
  perform app.colegiada_exigir(m.unidad_id);
  if p_dias is null or cardinality(p_dias) not between 1 and 20 or array_position(p_dias, null) is not null then
    raise exception 'Elige los días' using errcode = '22023';
  end if;
  select * into t from app.oficial_momento(m.unidad_id);
  perform pg_advisory_xact_lock(hashtextextended('mesa_oficial:' || m.unidad_id, 0));
  for f in select distinct x from unnest(p_dias) x order by 1 loop
    if f < t.hoy then
      raise exception 'Ese día ya pasó' using errcode = 'P0001', hint = 'pasado';
    end if;
    if f > t.hasta then
      raise exception 'Todavía no es hora de liberar ese día' using errcode = 'P0001', hint = 'temprano';
    end if;
    select * into a from public.mesa_liberaciones x
     where x.unidad_id = m.unidad_id and x.fecha = f order by x.version desc limit 1;
    if a.id is null then
      a := app.oficial_guardar(m, f, t.ahora);
    end if;
    v := v || jsonb_build_array(jsonb_build_object('fecha', f, 'version', a.version));
  end loop;
  return jsonb_build_object('dias', v);
end $$;

-- «Sacar versión 2»: solo del día que cambió. p_version: la última que vio quien toca.
create or replace function app.fn_mesa_version_oficial(p_dia date, p_version integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  t record;
  a public.mesa_liberaciones;
begin
  perform app.colegiada_exigir(m.unidad_id);
  select * into t from app.oficial_momento(m.unidad_id);
  if p_dia is null or p_dia < t.hoy then
    raise exception 'Ese día ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mesa_oficial:' || m.unidad_id, 0));
  select * into a from public.mesa_liberaciones x
   where x.unidad_id = m.unidad_id and x.fecha = p_dia order by x.version desc limit 1;
  if a.id is null then
    raise exception 'Ese día todavía no se libera' using errcode = 'P0001', hint = 'sin_liberar';
  end if;
  if a.version is distinct from p_version then
    raise exception 'Otro moderador ya sacó la versión %', a.version using errcode = '40001', hint = 'conflicto_version';
  end if;
  a := app.oficial_guardar(m, p_dia, t.ahora);
  return jsonb_build_object('fecha', p_dia, 'version', a.version, 'nueva', a.version > p_version);
end $$;

-- ── Anestesiólogo ───────────────────────────────────────────────────────────────────────────────
-- Sin cirugía: para todas las de esa sala y turno (también las que lleguen después; quita los
-- nombres puestos una por una). Con cirugía: solo esa, en el lugar que tiene. Nombre vacío: en
-- blanco. No crea versión.
create or replace function app.fn_mesa_poner_anestesiologo(p_fecha date, p_sala uuid, p_turno public.turno_quirurgico,
                                                           p_programacion uuid, p_nombre text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_fecha date := p_fecha;
  v_sala uuid := p_sala;
  v_turno public.turno_quirurgico := p_turno;
  f jsonb;
begin
  perform app.colegiada_exigir(v_unidad);
  if v_fecha is null or length(v_nombre) > 120 then
    raise exception 'Revisa el nombre del anestesiólogo' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mesa_anestesiologos:' || v_unidad || ':' || v_fecha, 0));
  if p_programacion is not null then
    -- El lugar de la cirugía, el de la hoja (nunca el que diga el cliente).
    select x into f from jsonb_array_elements(app.oficial_filas(v_unidad, v_fecha)) x
     where x ->> 'programacionId' = p_programacion::text;
    if f is null then
      raise exception 'Esa cirugía ya no está ese día' using errcode = 'P0002';
    end if;
    v_sala := (f ->> 'salaId')::uuid;
    v_turno := (f ->> 'turno')::public.turno_quirurgico;
    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and programacion_id = p_programacion and anulado_en is null;
    if v_nombre <> '' or app.mesa_anestesiologo_de(v_unidad, v_fecha, v_sala, v_turno, null) is not null then
      insert into public.mesa_anestesiologos (unidad_id, servicio_id, fecha, sala_id, turno, programacion_id, nombre, puesto_por)
      values (v_unidad, app.anfitrion_de(v_unidad), v_fecha, v_sala, v_turno, p_programacion, v_nombre, m.id);
    end if;
  else
    if not exists (select from public.salas s where s.id = v_sala and s.unidad_id = v_unidad) then
      raise exception 'Esa sala no existe' using errcode = 'P0002';
    end if;
    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and fecha = v_fecha and sala_id = v_sala and turno is not distinct from v_turno
       and anulado_en is null;
    if v_nombre <> '' then
      insert into public.mesa_anestesiologos (unidad_id, servicio_id, fecha, sala_id, turno, nombre, puesto_por)
      values (v_unidad, app.anfitrion_de(v_unidad), v_fecha, v_sala, v_turno, v_nombre, m.id);
    end if;
  end if;
  return jsonb_build_object('nombre', nullif(v_nombre, ''));
end $$;

-- ── Leer ────────────────────────────────────────────────────────────────────────────────────────
create or replace function app.mesa_oficial(p_dia date default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  t record;
  v_dia date;
  v_lunes date;
  v_jornada date[];
  v_desde date;
  v_hasta date;
  v_viernes date;
begin
  select * into t from app.oficial_momento(v_unidad);
  -- Sin día: el primero de lo que toca liberar.
  v_dia := coalesce(p_dia, t.paquete[1]);
  if v_dia not between t.hoy - 400 and t.hoy + 400 then
    raise exception 'Elige otra semana' using errcode = '22023';
  end if;
  v_lunes := app.lunes_de(v_dia);
  -- La jornada acumulada del día: el paquete a la vista si es de varios días; si no, la que sale
  -- el último día hábil de esa semana.
  if v_dia = any (t.paquete) and cardinality(t.paquete) > 1 then
    v_jornada := t.paquete;
  else
    v_viernes := v_lunes + 4;
    if not app.oficial_habil(v_unidad, v_viernes) then
      v_viernes := app.oficial_habil_junto(v_unidad, v_viernes, -1);
    end if;
    v_jornada := app.oficial_paquete(v_unidad, v_viernes);
  end if;
  v_desde := least(v_lunes, v_jornada[1], case when v_dia = any (t.paquete) then t.paquete[1] end);
  v_hasta := greatest(v_lunes + 6, v_jornada[cardinality(v_jornada)],
                      case when v_dia = any (t.paquete) then t.paquete[cardinality(t.paquete)] end);
  return jsonb_build_object(
    'hospital', (select u.nombre from public.unidades u where u.id = v_unidad),
    'zona', app.zona_horaria_unidad(v_unidad), 'ahora', t.ahora, 'hoy', t.hoy, 'dia', v_dia,
    'horaDeLiberar', app.mesa_hhmm(app.oficial_minuto()), 'yaEsHora', t.corte = t.hoy,
    'paquete', to_jsonb(t.paquete), 'jornada', to_jsonb(v_jornada),
    'anestesiologos', coalesce(-- Alfabético sin acentos ni mayúsculas, igual en cualquier base.
                                (select jsonb_agg(z.nombre order by lower(app.sin_acentos(z.nombre)) collate "C", z.nombre collate "C")
                                  from (select a.nombre from public.mesa_anestesiologos a
                                         where a.unidad_id = v_unidad and a.nombre <> '' and a.fecha > t.hoy - 180
                                         group by a.nombre order by max(a.creado_en) desc limit 40) z), '[]'::jsonb),
    'dias', (select jsonb_agg(jsonb_build_object(
               'fecha', d.f,
               'festivo', (select x.nombre from app.festivos_de_unidad(v_unidad, d.f, d.f) x limit 1),
               'liberable', u.id is null and d.f between t.hoy and t.hasta,
               'filas', app.oficial_al_dia(v_unidad, d.f, z.filas, null),
               'versiones', coalesce((select jsonb_agg(jsonb_build_object(
                                        'version', y.version, 'en', y.liberada_en, 'por', y.contenido ->> 'por',
                                        'cambios', (y.contenido ->> 'cambios')::integer) order by y.version desc)
                                        from public.mesa_liberaciones y where y.unidad_id = v_unidad and y.fecha = d.f), '[]'::jsonb),
               -- Un día que ya pasó no se vuelve a sacar: lo que se cerró después no es un cambio.
               'cambios', case when u.id is not null and d.f >= t.hoy
                               then (select coalesce(jsonb_agg(c - 'fila' order by n), '[]'::jsonb)
                                       from jsonb_array_elements(app.oficial_cambios(u.contenido -> 'filas', z.filas, d.f))
                                            with ordinality q (c, n))
                               else '[]'::jsonb end) order by d.f)
               from (select x::date as f from generate_series(v_desde, v_hasta, interval '1 day') x) d
               cross join lateral (select app.oficial_filas(v_unidad, d.f) as filas) z
               left join lateral (select * from public.mesa_liberaciones y
                                   where y.unidad_id = v_unidad and y.fecha = d.f order by y.version desc limit 1) u on true));
end $$;

-- ── El papel ────────────────────────────────────────────────────────────────────────────────────
-- Lo que llevan las hojas, día por día: la copia de la última versión (o la que se pida, de un solo
-- día); lo no liberado, como está ahora y sin versión («Borrador»). Una versión ya sustituida sale
-- con los anestesiólogos y las camas que tenía. Queda anotado quién lo vio o lo imprimió.
create or replace function app.fn_mesa_papel_oficial(p_dias date[], p_version integer default null,
                                                     p_accion text default 'exportar') returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_ahora timestamptz := app.oficial_ahora(m.unidad_id);
  f date;
  a public.mesa_liberaciones;
  v_hospital text := (select u.nombre from public.unidades u where u.id = m.unidad_id);
  v jsonb := '[]';
begin
  if p_dias is null or cardinality(p_dias) not between 1 and 20 or array_position(p_dias, null) is not null
     or (p_version is not null and cardinality(p_dias) <> 1) or coalesce(p_accion, '') not in ('ver', 'exportar') then
    raise exception 'Revisa los días' using errcode = '22023';
  end if;
  for f in select distinct x from unnest(p_dias) x order by 1 loop
    select * into a from public.mesa_liberaciones x
     where x.unidad_id = v_unidad and x.fecha = f and (p_version is null or x.version = p_version)
     order by x.version desc limit 1;
    if a.id is null and p_version is not null then
      raise exception 'Esa versión no existe' using errcode = 'P0002';
    end if;
    if a.id is not null then
      perform app.colegiada_anotar_lectura(v_unidad, 'mesa_liberacion', a.id, p_accion);
      v := v || jsonb_build_array(jsonb_build_object(
        'fecha', f, 'hospital', a.contenido -> 'hospital', 'festivo', a.contenido -> 'festivo',
        'acumulada', a.contenido -> 'acumulada', 'version', a.version, 'en', a.liberada_en,
        'por', a.contenido -> 'por', 'cambios', a.contenido -> 'cambios',
        'filas', app.oficial_al_dia(v_unidad, f, a.contenido -> 'filas',
                   (select x.id from public.mesa_liberaciones x
                     where x.unidad_id = v_unidad and x.fecha = f and x.version = a.version + 1))));
    else
      perform app.colegiada_anotar_lectura(v_unidad, 'mesa_borrador', v_unidad, p_accion);
      v := v || jsonb_build_array(jsonb_build_object(
        'fecha', f, 'hospital', v_hospital,
        'festivo', (select x.nombre from app.festivos_de_unidad(v_unidad, f, f) x limit 1),
        'acumulada', extract(isodow from f) >= 6, 'version', null, 'en', v_ahora, 'por', null, 'cambios', 0,
        'filas', app.oficial_al_dia(v_unidad, f, app.oficial_filas(v_unidad, f), null)));
    end if;
  end loop;
  return jsonb_build_object('zona', app.zona_horaria_unidad(v_unidad), 'dias', v);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.fn_mesa_liberar_oficial(date[])', 'app.fn_mesa_version_oficial(date, integer)',
                           'app.fn_mesa_poner_anestesiologo(date, uuid, public.turno_quirurgico, uuid, text)',
                           'app.mesa_oficial(date)', 'app.fn_mesa_papel_oficial(date[], integer, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
