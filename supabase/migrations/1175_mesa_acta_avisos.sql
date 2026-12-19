-- 1175 · Mesa de la colegiada (P4): acta nueva, impresión solo de moderadores y avisos en la app.
--
-- 1. El acta de la mesa (mesa-decisiones.md §14). `app.mesa_acta_contenido(unidad, ciclo, numero)`
--    arma el contenido (forma ActaMesa de src/lib/dominio/quirofano/mesa/tipos.ts, camelCase):
--    encabezado, asistentes con cargo y cómo se registraron, revisión de compromisos pasados,
--    cirugías por servicio, la semana como quedó (bloques), cesiones, desacuerdos, compromisos
--    nuevos (por servicio responsable, con su cirugía y fecha), lo que quedó fuera (con la lista) y
--    firmas. Sin suspendidas ni operadas.
--    · Al cerrar, `app.colegiada_generar_acta` lo CONGELA en colegiada_actas.contenido -> 'mesa'
--      (junto con lo de siempre: tablero y junta, que leen el anexo y las pruebas viejas).
--    · `app.mesa_acta_datos(ciclo)` (moderador): antes del cierre, la vista previa en vivo; después,
--      lo congelado, con el id del acta para imprimirla.
-- 2. Imprimir o descargar el acta: solo moderadores (`app.acta_colegiada` con 'exportar' o
--    'reimprimir'; 'ver' queda como estaba). Se cierra el permiso de cualquiera que vea la colegiada.
-- 3. Avisos dentro de la app (public.notificaciones, el mecanismo de siempre; Telegram pausado):
--    `app.mesa_avisos()` → los avisos sin leer de la mesa de la persona de la sesión (al moderador:
--    lo que piden después del cierre y aún espera; a quien pidió: la respuesta);
--    `app.fn_mesa_avisos_vistos(p_avisos uuid[])` los marca leídos (solo los suyos).
--
-- Varias unidades: la sesión en la primera línea de cada función con grant; todo dentro de su unidad.

-- ── 1. Contenido del acta ──────────────────────────────────────────────────────
create or replace function app.mesa_acta_contenido(p_unidad uuid, p_ciclo uuid, p_numero text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.colegiada_ciclos;
  v_zona text := app.zona_horaria_unidad(p_unidad);
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = p_unidad;
  if c.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'encabezado', jsonb_build_object(
      'hospital', (select u.nombre from public.unidades u where u.id = p_unidad),
      'numero', p_numero, 'semana', c.semana, 'desde', lower(c.rango), 'hasta', upper(c.rango) - 1,
      'juntaEn', c.junta_en, 'cerradaEn', c.cerrada_en, 'zona', v_zona,
      'moderador', (select y.nombre_completo from public.personal y where y.id = c.cerrada_por)),
    'servicios', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'abreviatura', h.abreviatura,
                                                               'nombre', h.nombre, 'opera', h.opera)
                                            order by h.orden, h.nombre)
                             from public.servicios_hospital h
                            where h.unidad_id = p_unidad and h.quitado_en is null), '[]'::jsonb),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', sa.id, 'nombre', sa.nombre) order by sa.orden, sa.nombre)
                         from public.salas sa where sa.unidad_id = p_unidad and sa.quitada_en is null), '[]'::jsonb),
    'asistentes', coalesce((select jsonb_agg(jsonb_build_object(
                     'nombre', coalesce(d.nombre, y.nombre_completo), 'cargo', d.cargo, 'servicio', d.servicio_nombre,
                     'origen', a.origen) order by coalesce(d.moderador, false) desc, coalesce(d.nombre, y.nombre_completo))
                     from public.colegiada_asistencias a
                     join public.personal y on y.id = a.personal_id
                     left join app.colegiada_directorio(p_unidad) d on d.personal_id = a.personal_id
                    where a.unidad_id = p_unidad and a.ciclo_id = c.id and a.presente), '[]'::jsonb),
    -- Los de juntas anteriores: lo revisado en ésta y lo que sigue sin revisar.
    'compromisosPasados', coalesce((select jsonb_agg(app.mesa_compromiso_json(k)
                                                     order by k.responsable_servicio_hospital_id, k.para_fecha, k.anotado_en)
                                      from public.colegiada_compromisos k
                                      join public.colegiada_ciclos kc on kc.id = k.ciclo_id and kc.unidad_id = k.unidad_id
                                     where k.unidad_id = p_unidad and k.anulado_en is null and kc.id <> c.id
                                       and kc.semana < c.semana
                                       and (k.revisado_en_ciclo_id = c.id
                                            or (k.estado = 'pendiente' and kc.cerrada_en is not null))), '[]'::jsonb),
    'cirugias', coalesce((select jsonb_agg(jsonb_build_object(
                   'servicioHospitalId', z.sh, 'servicio', z.abreviatura, 'nombre', z.nombre, 'conteo', z.n,
                   'lista', z.lista) order by z.orden, z.abreviatura)
                   from (select p.servicio_hospital_id as sh, h.abreviatura, h.nombre, h.orden, count(*) as n,
                                jsonb_agg(jsonb_build_object(
                                  'fecha', p.fecha, 'sala', sa.nombre, 'turno', p.turno,
                                  'horario', app.mesa_hhmm(app.mesa_minuto_de(p_unidad, p.fecha, p.inicio)) || '–'
                                             || app.mesa_hhmm(app.mesa_minuto_de(p_unidad, p.fecha, p.fin) - 1),
                                  'duracionMin', (extract(epoch from p.fin - p.inicio) / 60)::integer,
                                  'paciente', j -> 'paciente' ->> 'nombre',
                                  'iniciales', j -> 'paciente' ->> 'iniciales',
                                  'codigo', j ->> 'codigo', 'complemento', j ->> 'complemento')
                                  order by p.fecha, sa.orden, sa.nombre, p.inicio) as lista
                           from public.programaciones_quirofano p
                           join public.servicios_hospital h on h.id = p.servicio_hospital_id and h.unidad_id = p_unidad
                           join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p_unidad
                           cross join lateral app.mesa_cirugia_json(p, true) j
                          where p.unidad_id = p_unidad and p.liberada_en is null and p.espacio is not null
                            and p.autorizacion is distinct from 'por_autorizar'
                            and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)
                          group by p.servicio_hospital_id, h.abreviatura, h.nombre, h.orden) z), '[]'::jsonb),
    'semana', coalesce((select jsonb_agg(jsonb_build_object(
                 'fecha', p.fecha, 'salaId', p.sala_id, 'sala', sa.nombre, 'turno', p.turno, 'espacio', p.espacio,
                 'turnoCompleto', p.turno_completo, 'servicio', h.abreviatura)
                 order by p.fecha, sa.orden, p.turno, p.espacio)
                 from public.programaciones_quirofano p
                 join public.servicios_hospital h on h.id = p.servicio_hospital_id and h.unidad_id = p_unidad
                 join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p_unidad
                where p.unidad_id = p_unidad and p.liberada_en is null and p.espacio is not null
                  and p.autorizacion is distinct from 'por_autorizar'
                  and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)), '[]'::jsonb),
    'cesiones', coalesce((select jsonb_agg(r.texto order by r.orden) from public.mesa_registro r
                           where r.unidad_id = p_unidad and r.ciclo_id = c.id and r.tipo = 'cedio'), '[]'::jsonb),
    'desacuerdos', coalesce((select jsonb_agg(r.texto order by r.orden) from public.mesa_registro r
                              where r.unidad_id = p_unidad and r.ciclo_id = c.id and r.tipo = 'desacuerdo'
                                and r.texto like 'Desacuerdo:%'), '[]'::jsonb),
    'compromisosNuevos', coalesce((select jsonb_agg(app.mesa_compromiso_json(k)
                                                    order by k.responsable_servicio_hospital_id, k.para_fecha, k.anotado_en)
                                     from public.colegiada_compromisos k
                                    where k.unidad_id = p_unidad and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    -- Lo que quedó en la cola, por servicio: pendientes de la colegiada y lo que un jefe de Argus subió.
    'fuera', coalesce((select jsonb_agg(jsonb_build_object('servicioHospitalId', z.id, 'servicio', z.abreviatura,
                                                           'nombre', z.nombre, 'conteo', jsonb_array_length(z.lista),
                                                           'lista', z.lista) order by z.orden, z.nombre)
                         from (select h.id, h.abreviatura, h.nombre, h.orden,
                                      coalesce((select jsonb_agg(jsonb_build_object(
                                                         'iniciales', i -> 'paciente' ->> 'iniciales',
                                                         'codigo', i ->> 'codigo', 'complemento', i ->> 'complemento',
                                                         'subidaEn', i ->> 'subidaEn') order by i ->> 'subidaEn')
                                                  from (select app.mesa_item_json(p_unidad, 'pendiente', x.id, true) i
                                                          from public.colegiada_pendientes x
                                                         where x.unidad_id = p_unidad and x.servicio_hospital_id = h.id
                                                           and x.estado = 'pendiente' and x.solicitud_id is null
                                                        union all
                                                        select app.mesa_item_json(p_unidad, 'estancia', e.id, true)
                                                          from public.mesa_cirugia_datos d
                                                          join public.estancias e on e.id = d.ref_id and e.unidad_id = p_unidad
                                                         where d.unidad_id = p_unidad and d.ref_tipo = 'estancia'
                                                           and d.subida_en is not null and e.servicio_id = h.servicio_argus_id
                                                           and e.egreso_en is null and e.invalidada_en is null
                                                           and not exists (select from public.cirugias c2
                                                                            where c2.estancia_id = e.id and c2.servicio_id = e.servicio_id
                                                                              and c2.estado = 'programada')
                                                        union all
                                                        select app.mesa_item_json(p_unidad, 'cirugia', ci.id, true)
                                                          from public.mesa_cirugia_datos d
                                                          join public.cirugias ci on ci.id = d.ref_id and ci.unidad_id = p_unidad
                                                         where d.unidad_id = p_unidad and d.ref_tipo = 'cirugia'
                                                           and d.subida_en is not null and ci.servicio_id = h.servicio_argus_id
                                                           and ci.estado = 'en_cola') q), '[]'::jsonb) as lista
                                 from public.servicios_hospital h
                                where h.unidad_id = p_unidad and h.quitado_en is null and h.opera) z
                        where jsonb_array_length(z.lista) > 0), '[]'::jsonb),
    'firmas', coalesce((select jsonb_agg(d.nombre order by d.nombre) from app.colegiada_directorio(p_unidad) d
                         where d.moderador), '[]'::jsonb));
end $$;
revoke all on function app.mesa_acta_contenido(uuid, uuid, text) from public, anon, authenticated, service_role;

-- Al cerrar: lo de siempre (tablero y junta) y, además, el acta de la mesa congelada.
create or replace function app.colegiada_generar_acta(c public.colegiada_ciclos) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
  v_datos jsonb;
  v_numero text;
begin
  select a.id into v_id from public.colegiada_actas a
   where a.unidad_id = c.unidad_id and a.ciclo_id = c.id and a.tipo = 'acta';
  if v_id is not null or c.cerrada_en is null then
    return v_id;
  end if;
  v_datos := app.colegiada_acta_datos(c.id);
  v_numero := app.colegiada_numero_acta(c.unidad_id, c.junta_en);
  insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en,
                                      generada_por, generada_en)
  values (c.unidad_id, c.servicio_id, c.id, 'acta', v_numero,
          app.colegiada_encabezado_acta(c)
            || jsonb_build_object('tablero', v_datos -> 'tablero', 'junta', v_datos - 'tablero',
                                  'formato', 'mesa', 'mesa', app.mesa_acta_contenido(c.unidad_id, c.id, v_numero)),
          c.cerrada_en, c.cerrada_por, c.cerrada_en)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.colegiada_generar_acta(public.colegiada_ciclos) from public, anon, authenticated, service_role;

-- La vista previa del acta (moderador): en vivo antes del cierre; congelada después.
create or replace function app.mesa_acta_datos(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  a public.colegiada_actas;
begin
  -- Lectura (stable): sin «for update» (PostgREST la corre en una transacción de solo lectura).
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  select * into a from public.colegiada_actas x
   where x.unidad_id = v_unidad and x.ciclo_id = c.id and x.tipo = 'acta';
  if a.id is not null and a.contenido ? 'mesa' then
    return (a.contenido -> 'mesa') || jsonb_build_object('actaId', a.id, 'congelada', true);
  end if;
  return app.mesa_acta_contenido(v_unidad, c.id, a.numero)
         || jsonb_build_object('actaId', a.id, 'congelada', false);
end $$;
revoke all on function app.mesa_acta_datos(uuid) from public, anon, authenticated, service_role;
grant execute on function app.mesa_acta_datos(uuid) to authenticated;

-- ── 2. Imprimir el acta: solo moderadores ──────────────────────────────────────
create or replace function app.acta_colegiada(p_acta uuid, p_accion text default 'ver') returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.colegiada_unidad_que_ve();
  a public.colegiada_actas;
begin
  if coalesce(p_accion, '') not in ('ver', 'exportar', 'reimprimir') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  -- P4: imprimir o descargar el acta, solo los moderadores de esta unidad.
  if p_accion <> 'ver' and (app.moderador()).unidad_id is distinct from v_unidad then
    raise exception 'Solo los moderadores imprimen el acta' using errcode = '42501';
  end if;
  select * into a from public.colegiada_actas x where x.id = p_acta and x.unidad_id = v_unidad;
  if a.id is null then
    raise exception 'Esa acta no existe' using errcode = 'P0002';
  end if;
  perform app.colegiada_anotar_lectura(v_unidad, 'colegiada_acta', a.id, p_accion);
  return jsonb_build_object('id', a.id, 'tipo', a.tipo, 'numero', a.numero, 'generada_en', a.generada_en,
                            'contenido', a.contenido);
end $$;
revoke all on function app.acta_colegiada(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.acta_colegiada(uuid, text) to authenticated;

-- ── 3. Avisos de la mesa dentro de la app ──────────────────────────────────────
-- ¿El aviso es de la persona de la sesión? El suyo, o (jefe del anfitrión, moderador de oficio sin
-- fila en moderadores_colegiada) el aviso «al jefe» de lo que piden después del cierre. Interna.
create or replace function app.mesa_aviso_mio(s jsonb, n public.notificaciones) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select n.unidad_id::text = s ->> 'unidad'
     and (n.destinatario_id::text = s ->> 'personal_id'
          or (n.destinatario_id is null and n.tipo = 'mesa_por_autorizar'
              and n.servicio_id::text = s ->> 'anfitrion' and coalesce((s ->> 'moderador')::boolean, false)
              and exists (select from public.personal y
                           where y.id::text = s ->> 'personal_id' and y.tipo = 'jefe' and y.servicio_id = n.servicio_id)))
$$;
revoke all on function app.mesa_aviso_mio(jsonb, public.notificaciones) from public, anon, authenticated, service_role;

-- → [{id, tipo, titulo, cuerpo, creadoEn, solicitudId, porAutorizar}] (los 20 más recientes, sin leer).
create or replace function app.mesa_avisos() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_yo uuid := (s ->> 'personal_id')::uuid;
begin
  if v_yo is null then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
                     'id', z.id, 'tipo', z.tipo, 'titulo', z.titulo, 'cuerpo', z.cuerpo, 'creadoEn', z.creado_en,
                     'solicitudId', z.recurso_id, 'porAutorizar', z.tipo = 'mesa_por_autorizar') order by z.creado_en desc)
                     from (select n.* from public.notificaciones n
                            where n.unidad_id = v_unidad and app.mesa_aviso_mio(s, n)
                              and n.tipo in ('mesa_por_autorizar', 'colegiada_solicitud')
                              and n.recurso_tipo = 'colegiada_solicitud'
                              and n.leida_en is null and n.resuelta_en is null
                              and exists (select from public.colegiada_solicitudes_cambio x
                                           where x.id = n.recurso_id and x.unidad_id = v_unidad and x.mesa
                                             and (n.tipo <> 'mesa_por_autorizar' or x.estado = 'pendiente'))
                            order by n.creado_en desc
                            limit 20) z), '[]'::jsonb);
end $$;
revoke all on function app.mesa_avisos() from public, anon, authenticated, service_role;
grant execute on function app.mesa_avisos() to authenticated;

-- Marca leídos los avisos propios de la mesa. → cuántos.
create or replace function app.fn_mesa_avisos_vistos(p_avisos uuid[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_yo uuid := (s ->> 'personal_id')::uuid;
  n integer;
begin
  if v_yo is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if p_avisos is null or cardinality(p_avisos) > 50 then
    raise exception 'Revisa los avisos' using errcode = '22023';
  end if;
  update public.notificaciones set leida_en = now()
   where id = any (p_avisos) and unidad_id = v_unidad and app.mesa_aviso_mio(s, notificaciones) and leida_en is null
     and tipo in ('mesa_por_autorizar', 'colegiada_solicitud');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.fn_mesa_avisos_vistos(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_mesa_avisos_vistos(uuid[]) to authenticated;

-- ── 4. Programación oficial: además, la zona de la unidad (para «Última impresión: jue 7 · 14:10»).
-- Mismo cuerpo de 1155 (moderador); solo se agrega 'zona'.
create or replace function app.mesa_oficial(p_semana date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_ult public.mesa_impresiones;
  v_cambios integer;
  v_filas jsonb;
begin
  if p_semana is null or extract(isodow from p_semana) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  select * into v_ult from public.mesa_impresiones x
   where x.unidad_id = v_unidad and x.semana = p_semana order by x.impresa_en desc, x.registro_hasta desc limit 1;
  select count(*) into v_cambios from public.mesa_registro r
   where r.unidad_id = v_unidad and r.fecha between p_semana and p_semana + 6 and r.orden > coalesce(v_ult.registro_hasta, 0)
     and r.tipo in ('autorizado', 'no_autorizado', 'extemporaneo_moderador', 'movido', 'liberado', 'apartado',
                    'propuesto', 'turno_completo', 'cedio', 'duracion', 'no_listo_cambiada', 'cerrada');
  with vivas as (
    select p.*, s.propuesta, s.tipo as sol_tipo
      from public.programaciones_quirofano p
      left join public.colegiada_solicitudes_cambio s
        on s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente' and s.mesa
     where p.unidad_id = v_unidad and p.liberada_en is null and p.fecha between p_semana and p_semana + 6
       and p.estado = 'programada'
  ), lugar as (
    select v.*,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'sala_id')::uuid else v.sala_id end as o_sala,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'fecha')::date else v.fecha end as o_fecha,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'turno')::public.turno_quirurgico else v.turno end as o_turno,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'inicio')::timestamptz else v.inicio end as o_inicio,
           case when v.sol_tipo = 'mover' then (v.propuesta -> 'de' ->> 'fin')::timestamptz else v.fin end as o_fin
      from vivas v
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'fecha', l.o_fecha, 'salaId', l.o_sala, 'sala', sa.nombre, 'salaOrden', sa.orden, 'turno', l.o_turno,
           'horario', app.mesa_hhmm(app.mesa_minuto_de(v_unidad, l.o_fecha, l.o_inicio)) || '–'
                      || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, l.o_fecha, l.o_fin) - 1),
           'inicio', l.o_inicio, 'servicio', h.abreviatura, 'servicioHospitalId', l.servicio_hospital_id,
           'paciente', j -> 'paciente' ->> 'nombre', 'nss', j -> 'paciente' ->> 'nss',
           'codigo', j ->> 'codigo', 'complemento', j ->> 'complemento', 'cirujano', j ->> 'cirujano',
           'duracionMin', (extract(epoch from l.o_fin - l.o_inicio) / 60)::integer,
           'porAutorizar', l.sol_tipo)
         order by l.o_fecha, sa.orden, sa.nombre, l.o_turno, l.o_inicio), '[]'::jsonb)
    into v_filas
    from lugar l
    join public.salas sa on sa.id = l.o_sala and sa.unidad_id = v_unidad
    join public.servicios_hospital h on h.id = l.servicio_hospital_id and h.unidad_id = v_unidad
    cross join lateral app.mesa_cirugia_json((select x from public.programaciones_quirofano x where x.id = l.id), true) j;
  return jsonb_build_object(
    'semana', p_semana,
    'hospital', (select u.nombre from public.unidades u where u.id = v_unidad),
    'ultimaImpresion', case when v_ult.id is not null then jsonb_build_object(
                         'id', v_ult.id, 'en', v_ult.impresa_en,
                         'por', (select y.nombre_completo from public.personal y where y.id = v_ult.impresa_por)) end,
    'cambiosDesde', v_cambios, 'zona', app.zona_horaria_unidad(v_unidad),
    'filas', v_filas);
end $$;
