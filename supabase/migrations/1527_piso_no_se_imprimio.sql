-- 1527 · Piso: «No se imprimió» y «Dejar pendiente» (pedido 97). Mandar a imprimir da por pedida la solicitud, y el navegador
-- no dice si la persona canceló. Se regresa ESA impresión, por su id: nunca la más reciente del pendiente. La regresa quien
-- la imprimió o el jefe, sin los 10 minutos de «Deshacer», mientras nada haya cambiado después; si algo cambió, se dice qué
-- y quién y no se toca nada. Queda en el historial con su nombre. La misma hoja, con su folio, se vuelve a marcar con
-- app.fn_marcar_solicitud_impresa: no nace otra.

-- El historial de un pendiente lee también las que se regresaron; los índices de antes solo traen las vigentes.
create index pendiente_solicitudes_pendiente on public.pendiente_solicitudes (pendiente_id, creado_en);
create index pendiente_solicitudes_hoja on public.pendiente_solicitudes (formato_emitido_id, creado_en)
  where formato_emitido_id is not null;

-- Lo primero que alguien le puso al pendiente después de pedirlo. Lo de quien regresa no estorba, salvo sus resultados y lo que
-- dijo que llegó: si ya hay resultados o cuenta de donadores, la solicitud sí salió. {por, que}, o vacío.
create function app.quien_cambio_tras_pedir(p public.pendientes, p_desde timestamptz) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('por', app.persona_breve(z.por, p.servicio_id), 'que', z.que)
    from (
      select l.capturado_por as por, l.creado_en as en, 'ya capturó resultados de esa solicitud' as que, true as siempre
        from jsonb_each(case when jsonb_typeof(p.datos -> 'capturados') = 'object' then p.datos -> 'capturados' else '{}' end) k
        join public.laboratorios l on l.id = (k.value ->> 'laboratorio_id')::uuid and l.servicio_id = p.servicio_id
       where l.anulado_en is null
      union all
      select x.creado_por, x.creado_en, 'ya anotó cuántos donadores llegaron', true from public.pendiente_donadores x
       where x.servicio_id = p.servicio_id and x.pendiente_id = any (app.pendiente_con_lo_deshecho(p)) and x.anulado_en is null
      union all
      select j.creado_por, a.subido_en, 'ya le puso una foto', false
        from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
       where j.servicio_id = p.servicio_id and j.pendiente_id = p.id and a.anulado_en is null and a.subido_en is not null
      union all
      select x.persona_id, x.creado_en, 'ya anotó por qué no se pudo', false from public.pendiente_aplazamientos x
       where x.servicio_id = p.servicio_id and x.pendiente_id = p.id and x.clase = 'no_se_pudo'
      union all
      select x.persona_id, x.registrado_en, 'ya anotó por qué no se pudo', false
        from public.prioridad_no_se_pudo x
        join public.pendiente_prioridades q on q.id = x.prioridad_id and q.servicio_id = x.servicio_id
       where x.servicio_id = p.servicio_id and q.pendiente_id = p.id
      union all
      select x.creado_por, x.creado_en, 'ya anotó que por eso no se programe', false from public.programar_detenciones x
       where x.servicio_id = p.servicio_id and x.pendiente_id = p.id and x.terminada_en is null
      union all
      select x.asignada_por, x.asignada_en, 'ya lo asignó', false from public.pendiente_asignaciones x
       where x.servicio_id = p.servicio_id and x.pendiente_id = p.id and x.retirada_en is null) z
   where z.en > p_desde and (z.siempre or z.por is distinct from app.personal_actual())
   order by z.en limit 1
$$;

create function app.fn_no_se_imprimio(p_solicitud uuid, p_clave uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  s public.pendiente_solicitudes;
  v public.pendiente_solicitudes;
  p public.pendientes;
  r jsonb;
  c jsonb;
begin
  perform app.exigir_quien_completa();
  if p_clave is null then
    raise exception 'Falta la clave' using errcode = '22023';
  end if;
  select * into s from public.pendiente_solicitudes x where x.id = p_solicitud and x.servicio_id = v_servicio;
  if s.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  -- El orden de candados de siempre: estancia, pendiente, solicitud.
  perform app.censo_tomar_estancia(s.estancia_id);
  r := app.guardado_repetido(p_clave, 'no_se_imprimio', jsonb_build_object('solicitud', p_solicitud));
  if r is not null then
    return r || jsonb_build_object('repetida', true);
  end if;
  -- Si el pendiente se cerró y ese cierre se deshizo, la solicitud siguió en la fila nueva: es la misma impresión.
  with recursive c as (
    select x.id, 1 as n from public.pendiente_solicitudes x where x.id = p_solicitud and x.servicio_id = v_servicio
    union all
    select h.id, c.n + 1 from c join public.pendiente_solicitudes h on h.heredada_de = c.id and h.servicio_id = v_servicio
     where c.n < 50)
  select x.* into s from c join public.pendiente_solicitudes x on x.id = c.id and x.servicio_id = v_servicio
   order by c.n desc limit 1;
  select * into p from public.pendientes x where x.id = s.pendiente_id and x.servicio_id = v_servicio for update;
  select * into s from public.pendiente_solicitudes x where x.id = s.id and x.servicio_id = v_servicio for update;

  if s.registrada_por is distinct from v_yo and not app.es_jefe() then
    raise exception 'Solo quien la imprimió o el jefe la regresa a «Falta pedir»' using errcode = '42501';
  end if;
  if p.estado <> 'abierto' then
    perform app.rechazar_ya_hecho(case when p.cierre_decision = 'anulado' then 'anulado' when p.estado = 'cancelado' then 'no_aplica'
                                       else 'cerrado' end, p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if s.contestada_en is not null then
    perform app.rechazar_por_cambio(app.persona_breve(s.contestada_por, v_servicio),
                                    'ya capturó la respuesta de esa solicitud: se queda como está');
  end if;
  if s.deshecha_en is not null then
    select * into v from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null and x.contestada_en is null;
    if v.id is not null and v.registrada_por is distinct from v_yo then
      perform app.rechazar_por_cambio(app.persona_breve(v.registrada_por, v_servicio), 'ya lo volvió a pedir: se queda como está');
    elsif v.id is not null then
      raise exception 'Esa impresión ya se regresó y después la volviste a pedir: se queda como está' using errcode = 'P0001';
    elsif s.deshecha_por is distinct from v_yo then
      perform app.rechazar_por_cambio(app.persona_breve(s.deshecha_por, v_servicio), 'ya la regresó a «Falta pedir»');
    end if;
  else
    -- «Ya la entregué sin imprimir» conserva los 10 minutos: ahí no hay hoja que haya fallado.
    if s.modo = 'sin_imprimir' and not app.es_jefe() and least(s.creado_en, s.desde) < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
    end if;
    c := app.quien_cambio_tras_pedir(p, s.desde);
    if c is not null then
      perform app.rechazar_por_cambio(c -> 'por', (c ->> 'que') || ': se queda como está');
    end if;
    update public.pendiente_solicitudes set deshecha_en = now(), deshecha_por = v_yo
     where id = s.id and servicio_id = v_servicio;
    perform app.tomas_vuelven(app.pendiente_con_lo_deshecho(p), p.id, v_servicio, s.desde);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object(
    'solicitud_id', s.id, 'pendiente_id', p.id, 'modo', s.modo, 'formato_emitido_id', s.formato_emitido_id, 'folio', s.folio))
    || jsonb_build_object('repetida', false);
end $$;
comment on function app.fn_no_se_imprimio(uuid, uuid) is
  'guardado: regresa solo la solicitud que nombra, con el renglón apartado; si algo cambió después, dice qué y quién';

-- «Usar los datos de hoy»: la hoja regresada deja de valer cuando su pendiente sale con otra. Es el folio de esa otra; nulo si
-- la hoja sigue valiendo. La que no se regresó sí se usó: aunque después salga otra, se queda como está.
create function app.hoja_reemplazada_por(p_servicio uuid, p_hoja uuid) returns bigint
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select o.folio::bigint
    from (select s.estancia_id, s.creado_en, s.deshecha_en, app.pendiente_de_ahora(s.pendiente_id, p_servicio) as pendiente
            from public.pendiente_solicitudes s
           where s.servicio_id = p_servicio and s.formato_emitido_id = p_hoja
           order by s.creado_en desc, s.id limit 1) u
    join public.pendiente_solicitudes o
      on o.servicio_id = p_servicio and o.estancia_id = u.estancia_id and o.modo = 'impresa'
     and o.formato_emitido_id <> p_hoja and o.creado_en > u.creado_en
     -- El mismo pendiente, aunque entre una y otra se haya cerrado y deshecho: ahí nace otra fila.
     and app.pendiente_de_ahora(o.pendiente_id, p_servicio) = u.pendiente
   where u.deshecha_en is not null
   order by o.creado_en desc, o.id limit 1
$$;

-- Lo capturado de una hoja (0391) puede traer `a_mano`: qué partes eran distintas de lo que el pendiente proponía al
-- imprimirla. Lo pone el servidor; con eso se avisa que «Usar los datos de hoy» no las conserva.
create or replace function app.contenido_formato_valido(p_formato text, p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_formato = any (app.formatos_imprimibles())
     and jsonb_typeof(p) = 'object'
     and length(p::text) <= 16000
     and not exists (select from jsonb_object_keys(p) k
                      where k <> 'a_mano' and k <> all (app.llaves_contenido_formato(p_formato)))
     and (not p ? 'a_mano'
          or jsonb_typeof(p -> 'a_mano') = 'array'
             and not exists (select from jsonb_path_query(p, 'strict $.a_mano[*]') v
                              where jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[a-z_]{1,30}$'))
     -- Ningún texto con caracteres de control salvo el salto de línea, ni más largo de 2400.
     and not exists (select from jsonb_path_query(p, 'strict $.**') v
                      where jsonb_typeof(v) = 'string'
                        and (length(v #>> '{}') > 2400 or (v #>> '{}') ~ '[\x01-\x09\x0b-\x1f\x7f]'))
     -- Estudios: al menos una de las dos mitades.
     and (p_formato <> 'estudios'
          or coalesce(jsonb_typeof(p -> 'laboratorio') = 'object', false)
          or coalesce(jsonb_typeof(p -> 'rayos') = 'object', false)), false)
$$;

create function app.exigir_hoja_que_vale(p_servicio uuid, p_hoja uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_folio bigint := app.hoja_reemplazada_por(p_servicio, p_hoja);
begin
  if v_folio is not null then
    raise exception 'Esa hoja ya no vale: salió otra con el folio %', lpad(v_folio::text, 6, '0')
      using errcode = 'P0001', hint = 'hoja_reemplazada';
  end if;
end $$;

-- En qué van unas hojas con folio, antes de volver a mandarlas: su pendiente de ahora, cuándo salieron la última vez y si otra
-- ya las reemplazó. Solo las del servicio de la sesión; de las demás no dice nada.
create function app.fn_estado_de_hojas(p_hojas uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.exigir_captura();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', f.id, 'pendiente_id', app.pendiente_de_ahora(f.pendiente_id, v_servicio),
             'desde', (select s.desde from public.pendiente_solicitudes s
                        where s.servicio_id = v_servicio and s.formato_emitido_id = f.id
                        order by s.creado_en desc, s.id limit 1),
             'reemplazada_por', app.hoja_reemplazada_por(v_servicio, f.id)))
      from public.formatos_emitidos f
     where f.servicio_id = v_servicio and f.id = any (p_hojas)), '[]'::jsonb);
end $$;

-- La hoja que salió cumple su pendiente. Si ese pendiente se cerró y se deshizo, cumple el que siguió abierto: así la misma
-- hoja se puede volver a mandar después de «No se imprimió».
create or replace function app.fn_marcar_solicitud_impresa(p_formato_emitido uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  f public.formatos_emitidos;
  p public.pendientes;
  s public.pendiente_solicitudes;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('pendiente_id', s.pendiente_id, 'solicitud', to_jsonb(s), 'repetida', true);
    end if;
  end if;
  select * into f from public.formatos_emitidos x
   where x.id = p_formato_emitido and x.servicio_id = v_servicio;
  if f.id is null then
    raise exception 'Hoja no encontrada en este servicio' using errcode = 'P0002';
  end if;
  if f.pendiente_id is null or f.reimpresion_de is not null then
    raise exception 'Esa hoja no es la solicitud de un pendiente' using errcode = '22023';
  end if;
  perform app.censo_tomar_estancia(f.estancia_id);
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(f.pendiente_id, v_servicio) and x.servicio_id = v_servicio for update;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.estado <> 'abierto' then
    perform app.pendiente_ya_cerrado_por_mi(p);
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if not app.pendiente_de_solicitud(p.tipo) or f.formato <> app.formato_de_primer_tiempo(p) then
    raise exception 'Esa hoja no cumple la solicitud de su pendiente' using errcode = '22023';
  end if;
  perform app.exigir_hoja_que_vale(v_servicio, f.id);
  if app.solicitud_ya_registrada_por_mi(p) then
    s := app.registrar_solicitud(p, 'impresa', f.id, f.folio, null);
    return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', true);
  end if;
  s := app.registrar_solicitud(p, 'impresa', f.id, f.folio, p_clave);
  return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', false);
end $$;

-- Una solicitud para la pantalla. `regresa`: quien mira puede decir «No se imprimió» (la regla es la de app.fn_no_se_imprimio).
create function app.solicitud_json(p_solicitud uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', s.id, 'modo', s.modo, 'folio', s.folio,
    'formato', (select f.formato from public.formatos_emitidos f where f.id = s.formato_emitido_id and f.servicio_id = s.servicio_id),
    'formato_emitido_id', s.formato_emitido_id, 'desde', s.desde,
    'regresa', s.modo = 'impresa' and app.puedo_completar() and (s.registrada_por = app.personal_actual() or app.es_jefe()),
    'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'grado', re.grado)
              from public.personal m
              left join public.residentes re on re.personal_id = m.id and re.servicio_id = s.servicio_id
             where m.id = s.registrada_por and m.servicio_id = s.servicio_id))
    from public.pendiente_solicitudes s where s.id = p_solicitud and s.servicio_id = app.servicio_id()
$$;

-- Con la solicitud vigente de cada pendiente abierto va, en modo «regresada», la última impresa que volvió a «Falta pedir»
-- (aunque después se haya dicho «Ya la entregué sin imprimir» y se deshiciera): su hoja ya tiene
-- folio y es la que se vuelve a mandar. También si se regresó y luego el pendiente se cerró y se deshizo. La pantalla de antes descarta ese modo.
create or replace function app.solicitudes_de_pendientes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(z.fila order by z.desde, z.id)
      from (
        select s.id, s.desde, app.solicitud_json(s.id) || jsonb_build_object(
                 'pendiente_id', s.pendiente_id, 'estancia_id', s.estancia_id, 'registrada_en', s.creado_en) as fila
          from public.pendiente_solicitudes s
          join public.pendientes x on x.id = s.pendiente_id and x.servicio_id = v_servicio and x.estado = 'abierto'
         where s.servicio_id = v_servicio and s.deshecha_en is null and s.contestada_en is null
        union all
        select u.id, u.deshecha_en, jsonb_build_object(
                 'pendiente_id', u.pendiente_de_hoy, 'estancia_id', u.estancia_id, 'modo', 'regresada', 'folio', u.folio,
                 'formato', f.formato, 'formato_emitido_id', u.formato_emitido_id, 'desde', u.deshecha_en,
                 'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'grado', re.grado))
          from (select distinct on (x.id) x.id as pendiente_de_hoy, s.*
                  from public.pendientes x
                 cross join lateral (select case when x.anterior_id is null then array[x.id]
                                                 else app.pendiente_con_lo_deshecho(x) end as ids) k
                  join public.pendiente_solicitudes s on s.pendiente_id = any (k.ids) and s.servicio_id = v_servicio
                 where x.servicio_id = v_servicio and x.estado = 'abierto' and s.modo = 'impresa' and s.deshecha_en is not null
                   -- Ni con otra solicitud vigente, ni si después se contestó una: la siguiente vuelta es otra hoja.
                   and not exists (select 1 from public.pendiente_solicitudes o
                                    where o.pendiente_id = any (k.ids) and o.servicio_id = v_servicio and o.deshecha_en is null
                                      and case when o.contestada_en is null then o.pendiente_id = x.id
                                               else o.creado_en >= s.creado_en end)
                 order by x.id, s.creado_en desc, s.id) u
          join public.formatos_emitidos f on f.id = u.formato_emitido_id and f.servicio_id = v_servicio
          left join public.personal m on m.id = u.deshecha_por and m.servicio_id = v_servicio
          left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
         where app.hoja_reemplazada_por(v_servicio, u.formato_emitido_id) is null) z), '[]'::jsonb);
end $$;

create or replace function app.con_su_avance(p_lista jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ids uuid[];
  v_estancias uuid[];
  v_nodos jsonb := '[]'::jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if jsonb_array_length(p_lista) = 0 then
    return p_lista;
  end if;
  select array_agg((x ->> 'pendiente_id')::uuid) into v_ids from jsonb_array_elements(p_lista) x;
  -- Solo los pacientes de la lista con una valoración abierta: sin ella no hay hilo.
  select array_agg(distinct m.estancia_id) into v_estancias
    from public.pendientes m
   where m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa')
     and m.estancia_id in (select y.estancia_id from public.pendientes y
                            where y.id = any (v_ids) and y.servicio_id = v_servicio);
  if v_estancias is not null then
    v_nodos := app.hilos_nodos(v_estancias);
  end if;
  return (
    select jsonb_agg(x.fila || jsonb_build_object(
             'solicitud', (
               select app.solicitud_json(s.id) from public.pendiente_solicitudes s
                where s.servicio_id = v_servicio and s.pendiente_id = (x.fila ->> 'pendiente_id')::uuid
                  and s.deshecha_en is null and s.contestada_en is null),
             -- Uno; dos si lo pidieron la VPO y la VPA.
             'hilos', coalesce((select jsonb_agg(n.nodo order by n.orden)
                                  from jsonb_array_elements(v_nodos) with ordinality n(nodo, orden)
                                 where n.nodo ->> 'pendiente_id' = x.fila ->> 'pendiente_id'), '[]'::jsonb))
             order by x.orden)
      from jsonb_array_elements(p_lista) with ordinality x(fila, orden));
end $$;

-- 1421, con las impresiones que se regresaron: quién y cuándo. No cuentan como otra solicitud.
create or replace function app.pendiente_historial_json(p public.pendientes) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota),
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'nacio_en', p.nacio_en, 'nacio_de', p.nacio_de, 'proceso_desde', p.proceso_desde,
    'creado_por', case when p.creado_por is not null then jsonb_build_object(
      'id', p.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.creado_por and m.servicio_id = p.servicio_id)) end,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por and m.servicio_id = p.servicio_id)) end,
    'resultado', app.resultado_de_pendiente(p),
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc, j.id), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
               where j.servicio_id = p.servicio_id and j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                then app.cadena_de_estudio(p) else app.pendiente_con_lo_deshecho(p) end)
                 and a.subido_en is not null))
    || case when p.tipo in ('rx_lesion', 'rx_control')
            then jsonb_build_object('momento', app.momento_de_estudio(p)) else '{}'::jsonb end
    -- 1386: la última vez que se deshizo, quién y cuándo.
    || case when p.datos ? 'deshecho'
            then jsonb_build_object('deshecho', jsonb_build_object(
              'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                       where m.id = (p.datos #>> '{deshecho,por}')::uuid and m.servicio_id = p.servicio_id),
              'en', p.datos #> '{deshecho,en}')) else '{}'::jsonb end
    || case when app.pendiente_de_solicitud(p.tipo) then jsonb_strip_nulls(jsonb_build_object('regresadas', (
         select jsonb_agg(jsonb_build_object('folio', s.folio, 'en', s.deshecha_en,
                  'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                           where m.id = s.deshecha_por and m.servicio_id = p.servicio_id)) order by s.deshecha_en, s.id)
           from public.pendiente_solicitudes s
          where s.servicio_id = p.servicio_id and s.pendiente_id = any (app.pendiente_con_lo_deshecho(p))
            and s.modo = 'impresa' and s.deshecha_en is not null))) else '{}'::jsonb end
$$;

revoke all on function app.quien_cambio_tras_pedir(public.pendientes, timestamptz),
  app.fn_no_se_imprimio(uuid, uuid), app.solicitud_json(uuid), app.hoja_reemplazada_por(uuid, uuid),
  app.exigir_hoja_que_vale(uuid, uuid), app.fn_estado_de_hojas(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function app.fn_no_se_imprimio(uuid, uuid), app.fn_estado_de_hojas(uuid[]) to authenticated;

-- La hoja que ya no vale no se reimprime, y «Formatos» dice cuál la reemplazó.
do $$
declare
  c record;
  def text;
begin
  for c in select * from (values
    ('app.fn_reimprimir_formato(uuid, uuid)'::regprocedure, '  insert into public.formatos_emitidos',
     '  perform app.exigir_hoja_que_vale(v_servicio, coalesce(v_orig.reimpresion_de, v_orig.id));' || E'\n'
     || '  insert into public.formatos_emitidos'),
    ('app.fn_formatos_de_estancia(uuid)'::regprocedure, $v$'emitido_por', p.nombre_completo,$v$,
     $v$'emitido_por', p.nombre_completo, 'reemplazada_por', app.hoja_reemplazada_por(v_servicio, f.id),$v$)) x(f, viejo, nuevo)
  loop
    def := pg_get_functiondef(c.f);
    if (length(def) - length(replace(def, c.viejo, ''))) / length(c.viejo) <> 1 then
      raise exception '% cambió: revisa 1527', c.f;
    end if;
    execute replace(def, c.viejo, c.nuevo);
  end loop;
end $$;

-- El vale de material (1414) también se corrige desde las listas de Piso: con qué se cumplió su pendiente trae la impresión
-- que quien mira puede quitar. La regla es la de Material; aquí se busca por su id, dentro del servicio de la sesión.
create function app.vale_impreso_mio(p_pedido uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.material_impresion_mia(x) from public.solicitud_material_pedidos x
   where x.id = p_pedido and x.servicio_id = app.servicio_id() and x.unidad_id = app.unidad_id()
$$;
revoke all on function app.vale_impreso_mio(uuid) from public, anon, authenticated, service_role;
grant execute on function app.vale_impreso_mio(uuid) to authenticated;

do $$
declare
  f constant regprocedure := 'app.resultado_de_pendiente(public.pendientes)'::regprocedure;
  viejo constant text := $v$jsonb_build_object('folio', x.folio, 'impreso_en', x.impreso_en)$v$;
  def text := pg_get_functiondef(f);
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.resultado_de_pendiente cambió: revisa 1527';
  end if;
  execute replace(def, viejo, $v$jsonb_build_object('folio', x.folio, 'impreso_en', x.impreso_en, 'impresion', app.vale_impreso_mio(x.id))$v$);
end $$;
