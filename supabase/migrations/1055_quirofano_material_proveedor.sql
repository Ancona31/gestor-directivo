-- 1055 · Quirófano Q5A: lo que la página del proveedor (Q5B) leerá y escribirá.
-- Origen: origen/proveedor-de-material.md (10-dic) y quirofano-servicio.md §6 bis «Página del
-- proveedor»; material-de-osteosintesis.md §1 y §7 (el proveedor ve solo sus piezas de los pedidos
-- que le tocan y las observaciones; nunca precios); plan técnico §2.3 (etapa 5).
-- Solo base de datos: la pantalla es de Q5B.
--
-- Quién: la sesión de ámbito 'proveedor' (Acceso, 0819). Su servicio y su unidad salen de la sesión;
-- su empresa, de public.proveedores_miembros.referencia_externa (= empresas_proveedoras.id del mismo
-- servicio, 1025). Sin empresa ligada: 42501 con hint 'sin_empresa'. Cualquier otra sesión: 42501.
-- Solo ve las claves que le tocan a SU empresa (las que resolvió la base, 1054) y lo necesario de la
-- cirugía; nunca precios, ni las piezas de otro proveedor, ni a qué otro proveedor le tocan.
--
--  · app.proveedor_de_la_sesion() → (servicio, unidad, persona, empresa)            [interna]
--  · app.material_del_proveedor(p_solicitud, p_servicio, p_empresa) → jsonb           [interna]
--      Opciones de esa solicitud con alguna clave suya, en orden: [{opcion_id, orden, nombre, estado
--      (de SU parte), claves:[{clave, nombre, descripcion, cantidad, complemento, juego, estado,
--      nota}]}].
--  · app.solicitudes_del_proveedor(p_desde date default null, p_hasta date default null) → jsonb
--      Cirugías CON FECHA (programación viva) entre hoy y hoy + 30 días (lo pedido fuera de esa
--      ventana se recorta: «lo programado a más de un mes no aparece»), en orden de fecha y hora:
--      [{solicitud_id, cirugia_id, fecha, turno, inicio, paciente, nss, agregado, diagnostico,
--        procedimiento, cirujano, observaciones, respondible (fecha > hoy: «hasta el día anterior»),
--        opciones}].
--  · app.proximos_por_programar() → jsonb
--      Solo lectura: lo pedido que aún no tiene fecha, con el texto exacto de la especificación
--      («Paciente hospitalizado, esperando cirugía. Todavía no está programado. Solo informativo.» o
--      «Paciente de consulta externa. Todavía no está programado. Solo informativo.»): [{solicitud_id,
--      tipo 'hospitalizado'|'externa', texto, paciente, nss, agregado, diagnostico, procedimiento,
--      observaciones, opciones (sin estado ni nota)}].
--  · app.fn_responder_material(p_opcion uuid, p_claves text[], p_nota text default null) → jsonb
--      Confirma clave por clave SU parte de una opción: las de p_claves quedan «confirmada», sus
--      demás claves de esa opción «sin_existencia» («Tengo todo» = todas). Solo con fecha, a ≤ 30
--      días y hasta el día anterior (P0001 hint 'fuera_de_plazo'); una clave que no es suya, 22023;
--      opción ajena o de otro servicio, P0002. Puede cambiar su respuesta hasta el día anterior.
--      Queda quién y cuándo (vía 'proveedor'); la solicitud se recalcula (1054) y el tablero lo ve
--      al instante. → {opcion_id, solicitud_id, estado, confirmadas, sin_existencia}.
--  · app.concentrado_material_proveedor(p_desde date default null, p_hasta date default null)
--      → table (clave, nombre, descripcion, cantidad integer, sin_cantidad integer, cirugias integer)
--      Sus claves pedidas con fecha en la ventana, sumadas (cantidad = suma de «¿Cuántas vas a
--      ocupar?»; sin_cantidad = renglones sin número, juegos incluidos; cirugias = cuántas la piden).
--
-- Varias unidades: servicio, unidad y empresa salen de la sesión en la primera línea; cada búsqueda
-- filtra por ellos. «Hoy» con app.hoy_del_servicio.

create or replace function app.proveedor_de_la_sesion(out servicio uuid, out unidad uuid, out persona uuid,
                                                      out empresa uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.id is null or s.ambito is distinct from 'proveedor' or s.personal_declarado_id is null then
    raise exception 'Solo desde la sesión de un proveedor' using errcode = '42501';
  end if;
  select m.referencia_externa into empresa
    from public.proveedores_miembros m
    join public.personal p on p.id = m.personal_id and p.servicio_id = m.servicio_id
   where m.personal_id = s.personal_declarado_id and m.servicio_id = s.servicio_id and m.unidad_id = s.unidad_id
     and p.activo and p.tipo = 'proveedor';
  if empresa is null or not exists (select from public.empresas_proveedoras e
                                     where e.id = empresa and e.servicio_id = s.servicio_id and e.unidad_id = s.unidad_id) then
    raise exception 'Tu acceso todavía no está ligado a tu empresa: avisa a la jefatura del servicio'
      using errcode = '42501', hint = 'sin_empresa';
  end if;
  servicio := s.servicio_id;
  unidad := s.unidad_id;
  persona := s.personal_declarado_id;
end $$;
revoke all on function app.proveedor_de_la_sesion() from public, anon, authenticated, service_role;

create or replace function app.material_del_proveedor(p_solicitud uuid, p_servicio uuid, p_empresa uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x.opcion order by x.orden), '[]'::jsonb)
    from (
      select o.orden,
             jsonb_build_object(
               'opcion_id', o.id, 'orden', o.orden, 'nombre', o.nombre,
               'estado', case when bool_and(k.estado = 'confirmada') then 'confirmada'
                              when bool_or(k.estado = 'sin_existencia') then 'sin_existencia'
                              else 'pendiente' end,
               'claves', jsonb_agg(jsonb_build_object(
                           'clave', k.clave,
                           'nombre', case when r.tipo = 'pieza' then r.nombre
                                          else coalesce(cm.nombre_corto, n.nombre_corto, n.descripcion) end,
                           'descripcion', n.descripcion,
                           'cantidad', r.cantidad, 'complemento', r.complemento,
                           'juego', case when r.tipo = 'juego' then r.nombre end,
                           'estado', k.estado, 'nota', k.nota)
                         order by r.orden, k.clave)) as opcion
        from public.solicitud_material_opciones o
        join public.solicitud_material_claves k on k.opcion_id = o.id and k.servicio_id = o.servicio_id
        join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
        join public.claves_material_nacional n on n.clave = k.clave
        left join public.claves_material cm on cm.clave = k.clave and cm.servicio_id = p_servicio
       where o.solicitud_id = p_solicitud and o.servicio_id = p_servicio and o.anulada_en is null
         and k.empresa_id = p_empresa
       group by o.id, o.orden, o.nombre) x
$$;
revoke all on function app.material_del_proveedor(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Lo de la cirugía que el proveedor necesita (nombre, afiliación, diagnóstico, día y quién opera).
create or replace function app.cirugia_para_proveedor(c public.cirugias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'cirugia_id', c.id,
    'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
    'diagnostico', coalesce(nullif(btrim(c.diagnostico_texto), ''),
                            (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10), ''),
    'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
    'cirujano', (select x.nombre_completo from public.personal x
                  where x.id = coalesce(c.cirujano_id, c.solicitante_id) and x.servicio_id = c.servicio_id))
    from public.pacientes pa
   where pa.id = c.paciente_id and pa.unidad_id = c.unidad_id
$$;
revoke all on function app.cirugia_para_proveedor(public.cirugias) from public, anon, authenticated, service_role;

create or replace function app.solicitudes_del_proveedor(p_desde date default null, p_hasta date default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  v_hoy date;
  v_desde date;
  v_hasta date;
begin
  select * into v from app.proveedor_de_la_sesion();
  v_hoy := app.hoy_del_servicio(v.servicio);
  v_desde := greatest(coalesce(p_desde, v_hoy), v_hoy);
  v_hasta := least(coalesce(p_hasta, v_hoy + 30), v_hoy + 30);
  if v_hasta < v_desde then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(app.cirugia_para_proveedor(c) || jsonb_build_object(
             'solicitud_id', m.id, 'fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio,
             'observaciones', m.observaciones, 'respondible', p.fecha > v_hoy,
             'opciones', app.material_del_proveedor(m.id, v.servicio, v.empresa))
           order by p.fecha, p.inicio, m.id)
      from public.solicitudes_material m
      join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
      join public.programaciones_quirofano p on p.cirugia_id = c.id and p.servicio_id = c.servicio_id
                                            and p.liberada_en is null
     where m.servicio_id = v.servicio and m.unidad_id = v.unidad and m.anulada_en is null
       and c.estado = 'programada' and p.fecha between v_desde and v_hasta
       and exists (select from public.solicitud_material_claves k
                     join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
                    where k.solicitud_id = m.id and k.servicio_id = m.servicio_id and o.anulada_en is null
                      and k.empresa_id = v.empresa)), '[]'::jsonb);
end $$;
revoke all on function app.solicitudes_del_proveedor(date, date) from public, anon, authenticated, service_role;
grant execute on function app.solicitudes_del_proveedor(date, date) to authenticated;

create or replace function app.proximos_por_programar() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
begin
  select * into v from app.proveedor_de_la_sesion();
  return coalesce((
    select jsonb_agg(x.fila order by x.en, x.id)
      from (
        select m.id, m.solicitada_en as en,
               coalesce(app.cirugia_para_proveedor(c),
                        jsonb_build_object('cirugia_id', null, 'paciente', pa.nombre_completo, 'nss', pa.nss,
                                           'agregado', pa.agregado,
                                           'diagnostico', coalesce(e.diagnostico_texto, ''),
                                           'procedimiento', '', 'cirujano', null))
               || jsonb_build_object(
                    'solicitud_id', m.id,
                    'tipo', case when e.id is not null then 'hospitalizado' else 'externa' end,
                    'texto', case when e.id is not null
                                  then 'Paciente hospitalizado, esperando cirugía. Todavía no está programado. Solo informativo.'
                                  else 'Paciente de consulta externa. Todavía no está programado. Solo informativo.' end,
                    'observaciones', m.observaciones,
                    'opciones', (select coalesce(jsonb_agg(op - 'estado' || jsonb_build_object(
                                          'claves', (select jsonb_agg(cl - 'estado' - 'nota') from jsonb_array_elements(op -> 'claves') cl))), '[]')
                                   from jsonb_array_elements(app.material_del_proveedor(m.id, v.servicio, v.empresa)) op))
                 as fila
          from public.solicitudes_material m
          left join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
          left join public.estancias e on e.id = coalesce(m.estancia_id, c.estancia_id) and e.servicio_id = m.servicio_id
                                      and e.egreso_en is null and e.invalidada_en is null
          left join public.pacientes pa on pa.id = coalesce(c.paciente_id, e.paciente_id) and pa.unidad_id = m.unidad_id
         where m.servicio_id = v.servicio and m.unidad_id = v.unidad and m.anulada_en is null
           and (c.id is null or c.estado in ('en_cola', 'suspendida'))
           and (c.id is not null or e.id is not null)
           and not exists (select from public.programaciones_quirofano p
                            where p.cirugia_id = m.cirugia_id and p.servicio_id = m.servicio_id and p.liberada_en is null)
           and exists (select from public.solicitud_material_claves k
                         join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
                        where k.solicitud_id = m.id and k.servicio_id = m.servicio_id and o.anulada_en is null
                          and k.empresa_id = v.empresa)) x), '[]'::jsonb);
end $$;
revoke all on function app.proximos_por_programar() from public, anon, authenticated, service_role;
grant execute on function app.proximos_por_programar() to authenticated;

create or replace function app.fn_responder_material(p_opcion uuid, p_claves text[], p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  o public.solicitud_material_opciones;
  m public.solicitudes_material;
  c public.cirugias;
  v_fecha date;
  v_hoy date;
  v_mias text[];
  v_ok text[];
  v_nota text;
  v_conf integer;
  v_sin integer;
begin
  select * into v from app.proveedor_de_la_sesion();
  select * into o from public.solicitud_material_opciones x
   where x.id = p_opcion and x.servicio_id = v.servicio and x.unidad_id = v.unidad and x.anulada_en is null;
  if o.id is not null then
    select array_agg(k.clave order by k.clave) into v_mias from public.solicitud_material_claves k
     where k.opcion_id = o.id and k.servicio_id = v.servicio and k.empresa_id = v.empresa;
  end if;
  if o.id is null or v_mias is null then
    raise exception 'Opción de material no encontrada' using errcode = 'P0002';
  end if;
  select * into m from public.solicitudes_material x
   where x.id = o.solicitud_id and x.servicio_id = v.servicio and x.anulada_en is null for update;
  select * into c from public.cirugias x where x.id = m.cirugia_id and x.servicio_id = v.servicio;
  v_fecha := app.material_fecha_de(m);
  v_hoy := app.hoy_del_servicio(v.servicio);
  if m.id is null or c.id is null or c.estado <> 'programada' or v_fecha is null then
    raise exception 'Esta cirugía todavía no tiene fecha: es solo informativa' using errcode = 'P0001', hint = 'fuera_de_plazo';
  end if;
  if v_fecha <= v_hoy then
    raise exception 'La respuesta se puede cambiar hasta el día anterior a la cirugía' using errcode = 'P0001', hint = 'fuera_de_plazo';
  end if;
  if v_fecha > v_hoy + 30 then
    raise exception 'Esta cirugía es en más de un mes: todavía no se confirma' using errcode = 'P0001', hint = 'fuera_de_plazo';
  end if;
  select coalesce(array_agg(distinct x.k), '{}') into v_ok
    from (select coalesce(app.clave_material_canonica(t), btrim(t)) as k from unnest(coalesce(p_claves, '{}')) t
           where nullif(btrim(t), '') is not null) x;
  if not v_ok <@ v_mias then
    raise exception 'Solo puedes marcar tus piezas de esta opción' using errcode = '22023';
  end if;
  v_nota := nullif(regexp_replace(btrim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
  if length(v_nota) > 300 then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  update public.solicitud_material_claves k
     set estado = case when k.clave = any (v_ok) then 'confirmada' else 'sin_existencia' end,
         respondida_por = v.persona, respondida_en = now(), respondida_via = 'proveedor', nota = v_nota
   where k.opcion_id = o.id and k.servicio_id = v.servicio and k.empresa_id = v.empresa;
  m := app.material_recalcular(m.id);
  v_conf := (select count(distinct x) from unnest(v_ok) x);
  v_sin := (select count(distinct x) from unnest(v_mias) x) - v_conf;
  return jsonb_build_object('opcion_id', o.id, 'solicitud_id', m.id,
                            'estado', case when v_sin = 0 then 'confirmada' else 'sin_existencia' end,
                            'confirmadas', v_conf, 'sin_existencia', v_sin);
end $$;
revoke all on function app.fn_responder_material(uuid, text[], text) from public, anon, authenticated, service_role;
grant execute on function app.fn_responder_material(uuid, text[], text) to authenticated;

create or replace function app.concentrado_material_proveedor(p_desde date default null, p_hasta date default null)
returns table (clave text, nombre text, descripcion text, cantidad integer, sin_cantidad integer, cirugias integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v record;
  v_hoy date;
  v_desde date;
  v_hasta date;
begin
  select * into v from app.proveedor_de_la_sesion();
  v_hoy := app.hoy_del_servicio(v.servicio);
  v_desde := greatest(coalesce(p_desde, v_hoy), v_hoy);
  v_hasta := least(coalesce(p_hasta, v_hoy + 30), v_hoy + 30);
  return query
    select k.clave, min(coalesce(cm.nombre_corto, n.nombre_corto, n.descripcion)), min(n.descripcion),
           coalesce(sum(r.cantidad), 0)::integer, count(*) filter (where r.cantidad is null)::integer,
           count(distinct m.cirugia_id)::integer
      from public.solicitud_material_claves k
      join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
      join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
      join public.solicitudes_material m on m.id = k.solicitud_id and m.servicio_id = k.servicio_id
      join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
      join public.programaciones_quirofano p on p.cirugia_id = c.id and p.servicio_id = c.servicio_id
                                            and p.liberada_en is null
      join public.claves_material_nacional n on n.clave = k.clave
      left join public.claves_material cm on cm.clave = k.clave and cm.servicio_id = v.servicio
     where k.servicio_id = v.servicio and k.unidad_id = v.unidad and k.empresa_id = v.empresa
       and o.anulada_en is null and m.anulada_en is null and c.estado = 'programada'
       and p.fecha between v_desde and v_hasta
     group by k.clave
     order by k.clave;
end $$;
revoke all on function app.concentrado_material_proveedor(date, date) from public, anon, authenticated, service_role;
grant execute on function app.concentrado_material_proveedor(date, date) to authenticated;
