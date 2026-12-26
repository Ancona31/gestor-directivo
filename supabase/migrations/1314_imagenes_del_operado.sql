-- 1314 · Piso: las dos imágenes del operado («Lesión, antes» y «Control, después») se contestan y se
-- pueden cambiar. Origen: Ángel, 25-dic-2026 («Confirmar y repartir»; rama mando, DECISIONES.md).
--
--  · app.fn_responder_estudio_de_imagen(…): «Sí aplica» o «No aplica» en la lesión o en el control, las
--    veces que haga falta. Un pendiente cerrado no se reabre (0040): cada cambio es una fila nueva que
--    sigue a la anterior (anterior_id), como «Deshacer» (0401). Quien contesta sobre una fila que ya
--    cambió otra persona no la pisa: hint «ya_cambio».
--  · Las fotos no se borran ni se mueven: siguen ligadas a la fila con la que se tomaron. Las lecturas
--    (app.fotos_de_pendientes, app.pendiente_historial_json) dan a la fila vigente las de toda su cadena.
--    Con «No aplica» no salen; al volver a «Sí aplica» con fotos ya guardadas, queda hecho con ellas.
--  · app.fn_preparar_estudio_de_imagen (1129) da la fila vigente: si la de la cirugía ya tiene otra
--    después, las fotos del cierre van a esa.
--  · app.fn_cerrar_estudio_de_imagen (1129): cuenta también las fotos de la cadena y las guardadas sin
--    vista (las de «Agregar estudio»): una foto de control sin vista ya no deja abierto su pendiente.
--  · app.protocolo_pendiente (0421): la radiografía de la lesión de un operado no es protocolo; ya no
--    pide «¿por qué se va sin operarse?» a quien llegó operado.
--  · app.fn_deshacer_respuesta_de_imagen(…): «Deshacer» regresa justo a lo que había (revisión de Rendimiento, 26-dic).
--  · app.pendiente_historial_json: «momento» en los estudios de imagen, para distinguir el resultado de
--    la cirugía de un control pedido después.

-- La fila del estudio y las que la antecedieron (mismo tipo, mismo servicio). Con los permisos de quien
-- lee: la RLS limita al servicio.
create or replace function app.cadena_de_estudio(p public.pendientes) returns uuid[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with recursive c (id, anterior_id, n) as (
    select p.id, p.anterior_id, 1
    union all
    select x.id, x.anterior_id, c.n + 1
      from c join public.pendientes x on x.id = c.anterior_id and x.tipo = p.tipo and x.servicio_id = p.servicio_id
     where c.n < 50
  )
  select array_agg(c.id) from c
$$;
comment on function app.cadena_de_estudio(public.pendientes) is
  'Estudio de imagen: la fila y las que la antecedieron; sus fotos son las de toda la cadena (1314).';
revoke all on function app.cadena_de_estudio(public.pendientes) from public, anon;
grant execute on function app.cadena_de_estudio(public.pendientes) to authenticated;

-- La fila que manda hoy: la última que siguió a esta.
create or replace function app.estudio_vigente(p public.pendientes) returns public.pendientes
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v public.pendientes := p;
  s public.pendientes;
begin
  for i in 1..50 loop
    select * into s from public.pendientes x
     where x.anterior_id = v.id and x.tipo = v.tipo and x.servicio_id = v.servicio_id
     order by x.creado_en desc, x.id limit 1;
    exit when s.id is null;
    v := s;
  end loop;
  return v;
end $$;
revoke all on function app.estudio_vigente(public.pendientes) from public, anon, authenticated;

-- «Con foto: Rx AP y lateral · TAC, 2 cortes»; null si no hay ninguna foto viva.
create or replace function app.nota_de_estudio(p public.pendientes) returns text
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  f record;
  v_partes text[] := '{}';
begin
  select count(*) as todas,
         count(*) filter (where j.vista = 'ap') as ap,
         count(*) filter (where j.vista = 'lateral') as lateral,
         count(*) filter (where j.vista = 'corte' and j.modalidad = 'tac') as tac,
         count(*) filter (where j.vista = 'corte' and j.modalidad = 'rm') as rm
    into f
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id
   where j.servicio_id = p.servicio_id and j.pendiente_id = any (app.cadena_de_estudio(p))
     and a.subido_en is not null and a.anulado_en is null;
  if f.todas = 0 then
    return null;
  end if;
  if f.ap > 0 and f.lateral > 0 then
    v_partes := v_partes || 'Rx AP y lateral'::text;
  elsif f.ap > 0 then
    v_partes := v_partes || 'Rx AP'::text;
  elsif f.lateral > 0 then
    v_partes := v_partes || 'Rx lateral'::text;
  end if;
  if f.tac > 0 then
    v_partes := v_partes || ('TAC, ' || f.tac || case when f.tac = 1 then ' corte' else ' cortes' end);
  end if;
  if f.rm > 0 then
    v_partes := v_partes || ('Resonancia, ' || f.rm || case when f.rm = 1 then ' corte' else ' cortes' end);
  end if;
  if v_partes = '{}' then
    v_partes := array[f.todas || case when f.todas = 1 then ' foto' else ' fotos' end];
  end if;
  return left('Con foto: ' || array_to_string(v_partes, ' · '), 300);
end $$;
revoke all on function app.nota_de_estudio(public.pendientes) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION app.fn_cerrar_estudio_de_imagen(p_pendiente uuid, p_decision text, p_motivo text DEFAULT NULL::text, p_texto text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  v_texto text := left(nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), ''), 81);
  v_nota text;
begin
  if p_decision is null or p_decision not in ('fotos', 'sin_estudio', 'no_aplica', 'en_espera') then
    raise exception 'Decisión inválida' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.tipo not in ('rx_lesion', 'rx_control') then
    raise exception 'Solo la radiografía de la lesión o el estudio de imagen' using errcode = '22023';
  end if;
  if p_decision = 'en_espera' and p.tipo <> 'rx_control' then
    raise exception 'En espera solo el resultado posquirúrgico' using errcode = '22023';
  end if;
  if p_decision = 'sin_estudio' then
    if p_motivo is null or p_motivo not in ('urgencia', 'tomando', 'otro') then
      raise exception 'Elige por qué no hay estudio' using errcode = '22023';
    end if;
    if p_motivo = 'otro' and (v_texto is null or length(v_texto) < 3) then
      raise exception 'Escribe el motivo' using errcode = '22023', hint = 'motivo';
    end if;
    if v_texto is not null and (length(v_texto) > 80 or v_texto ~ '[[:cntrl:]]') then
      raise exception 'El motivo cabe en 80 letras' using errcode = '22023', hint = 'motivo';
    end if;
  end if;
  -- Con fotos manda la fila vigente: mientras se subían, otra persona pudo contestar o cambiar la respuesta.
  if p_decision = 'fotos' then
    p := app.estudio_vigente(p);
  end if;
  -- Ya cerrado (otra persona, o el doble toque): se contesta cómo quedó; las fotos ya se ligaron. «cancelado» es
  -- que alguien marcó «No aplica»: la pantalla lo dice y ofrece dejar la foto.
  if p.estado <> 'abierto' then
    return jsonb_build_object('pendiente_id', p.id, 'estado', p.estado, 'repetido', true);
  end if;

  if p_decision = 'fotos' then
    v_nota := app.nota_de_estudio(p);
    if v_nota is null then
      raise exception 'Falta la foto del estudio' using errcode = 'P0001', hint = 'sin_fotos';
    end if;
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = 'hecho', cierre_nota = v_nota
     where id = p.id returning * into p;
  elsif p_decision = 'no_aplica' then
    if app.pendiente_es_cierre_de_cirugia(p) then
      raise exception 'Este pendiente no se marca «No aplica»' using errcode = 'P0001';
    end if;
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = 'no_aplica', cierre_nota = 'No requiere estudio de imagen'
     where id = p.id returning * into p;
  elsif p_decision = 'sin_estudio' then
    update public.pendientes
       set datos = datos || jsonb_build_object('sin_estudio', jsonb_build_object(
             'motivo', p_motivo, 'texto', case when p_motivo = 'otro' then v_texto end,
             'por', app.personal_actual(), 'en', now()))
     where id = p.id returning * into p;
  else
    update public.pendientes
       set datos = datos || jsonb_build_object('en_espera', jsonb_build_object(
             'por', app.personal_actual(), 'en', now()))
     where id = p.id returning * into p;
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente_id', p.id, 'estado', p.estado, 'repetido', false,
                            'nota', p.cierre_nota);
end $function$;

CREATE OR REPLACE FUNCTION app.fn_preparar_estudio_de_imagen(p_tipo tipo_pendiente, p_estancia uuid DEFAULT NULL::uuid, p_cirugia uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid := p_estancia;
  c public.cirugias;
  e public.estancias;
  p public.pendientes;
  v_clave text;
  v_datos jsonb;
  n integer := 0;
begin
  if p_tipo is null or p_tipo not in ('rx_lesion', 'rx_control') then
    raise exception 'Solo la radiografía de la lesión o el estudio de imagen de control' using errcode = '22023';
  end if;
  if p_cirugia is not null then
    if p_tipo <> 'rx_control' then
      raise exception 'La cirugía solo va con el resultado posquirúrgico' using errcode = '22023';
    end if;
    select * into c from public.cirugias x where x.id = p_cirugia and x.servicio_id = v_servicio;
    if c.id is null then
      raise exception 'Esa cirugía no está' using errcode = 'P0002';
    end if;
    if c.estado <> 'realizada' then
      raise exception 'La cirugía aún no está realizada' using errcode = 'P0001';
    end if;
    if c.estancia_id is null then
      raise exception 'La cirugía no tiene internamiento' using errcode = 'P0001', hint = 'sin_internamiento';
    end if;
    if v_estancia is not null and v_estancia <> c.estancia_id then
      raise exception 'La cirugía es de otro internamiento' using errcode = '22023';
    end if;
    v_estancia := c.estancia_id;
  end if;
  if v_estancia is null then
    raise exception 'Falta el paciente' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(v_estancia);

  if p_tipo = 'rx_lesion' then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = 'rx_lesion' and x.estado = 'abierto'
     order by x.creado_en desc limit 1;
    v_clave := 'rx_lesion';
    v_datos := '{}';
  elsif c.id is not null then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.regla_clave = 'rxc_' || replace(c.id::text, '-', '');
    if p.id is null then
      -- El de la cirugía no nació (había otro abierto sin texto): ese es el que se cierra.
      select * into p from public.pendientes x
       where x.estancia_id = e.id and x.tipo = 'rx_control' and x.estado = 'abierto' and x.descripcion is null
       order by x.creado_en desc limit 1;
    end if;
    v_clave := 'rxc_' || replace(c.id::text, '-', '');
    v_datos := jsonb_build_object('cirugia_id', c.id);
  else
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = 'rx_control' and x.estado = 'abierto'
       and app.momento_de_estudio(x) = 'resultado'
     order by x.creado_en desc limit 1;
    v_clave := 'rx_resultado';
    v_datos := jsonb_build_object('resultado', true);
  end if;

  if p.id is null and c.id is null then
    -- Quien sube la foto no veía ninguno, pero mientras tanto otra persona marcó «No aplica»: su foto va ahí y la
    -- pantalla se lo dice. Con el anterior ya resuelto se prepara uno nuevo, como siempre (1129).
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = p_tipo and x.estado <> 'abierto'
       and (p_tipo = 'rx_lesion' or app.momento_de_estudio(x) = 'resultado')
       and (app.estudio_vigente(x)).cierre_decision = 'no_aplica'
     order by x.creado_en desc limit 1;
  end if;
  -- Se cambió la respuesta después («No aplica», «Sí aplica»): manda la última.
  if p.id is not null then
    p := app.estudio_vigente(p);
  end if;

  if p.id is null then
    -- Nace de regla (no la escribió nadie): «No aplica» con motivo, como lo demás que nace solo.
    while exists (select from public.pendientes x
                   where x.estancia_id = e.id
                     and x.regla_clave = v_clave || case when n = 0 then '' else '_' || n end) loop
      n := n + 1;
    end loop;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
    values (e.unidad_id, e.servicio_id, e.id, p_tipo, 'regla',
            v_clave || case when n = 0 then '' else '_' || n end, v_datos)
    on conflict do nothing
    returning * into p;
    if p.id is null then
      -- Ya había uno abierto del mismo tipo (sin texto): ese.
      select * into p from public.pendientes x
       where x.estancia_id = e.id and x.tipo = p_tipo and x.estado = 'abierto'
       order by x.creado_en desc limit 1;
    end if;
    perform app.recalcular_estado(e.id);
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'estado', p.estado, 'estancia_id', e.id,
                            'cirugia_id', c.id, 'momento', app.momento_de_estudio(p));
end $function$;

CREATE OR REPLACE FUNCTION app.pendiente_historial_json(p pendientes)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', p.cierre_nota,
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'nacio_en', p.nacio_en, 'nacio_de', p.nacio_de, 'proceso_desde', p.proceso_desde,
    'creado_por', case when p.creado_por is not null then jsonb_build_object(
      'id', p.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.creado_por)) end,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por)) end,
    'resultado', app.resultado_de_pendiente(p),
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id
               where j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                then app.cadena_de_estudio(p) else array[p.id] end)
                 and a.subido_en is not null))
    || case when p.tipo in ('rx_lesion', 'rx_control')
            then jsonb_build_object('momento', app.momento_de_estudio(p)) else '{}'::jsonb end
$function$;

CREATE OR REPLACE FUNCTION app.fotos_de_pendientes(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'pendiente_id', p.id, 'tipo', p.tipo, 'estado', p.estado, 'creado_en', p.creado_en,
      'cerrado_en', p.cerrado_en,
      'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                  from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                 where j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                  then app.cadena_de_estudio(p) else array[p.id] end)
                   and a.subido_en is not null))
    order by p.creado_en, p.id), '[]'::jsonb)
    from public.pendientes p
   where p.estancia_id = p_estancia and p.estado <> 'cancelado'
     and p.tipo in ('vpo', 'vpa', 'ecg', 'rx_lesion', 'rx_torax', 'rx_control')
     -- Un estudio de imagen al que ya siguió otra fila se lee en la vigente.
     and not (p.tipo in ('rx_lesion', 'rx_control')
              and exists (select from public.pendientes s
                           where s.anterior_id = p.id and s.tipo = p.tipo and s.servicio_id = p.servicio_id))
$function$;

CREATE OR REPLACE FUNCTION app.protocolo_pendiente(e estancias)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select not exists (select from public.cirugias c
                      where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                        and c.estado = 'realizada')
     and exists (select from public.pendientes p
                  where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                    and p.estado = 'abierto' and p.tipo = any (app.tipos_protocolo())
                    and not (p.tipo = 'rx_lesion' and app.estancia_operada(e)))
$function$;

-- Cuántas fotos vivas tiene ya un pendiente (con las de antes de un «Deshacer»): «¿Quedó hecho?» no
-- vuelve a pedir la que ya se guardó. Cuenta lo mismo que la base exige en una serie (0599).
create or replace function app.fotos_guardadas(p_pendiente uuid) returns integer
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  return (select count(*)::integer
            from public.adjuntos j join public.archivos a on a.id = j.archivo_id
           where j.servicio_id = v_servicio
             and j.pendiente_id = any (app.serie_cadena_de_pendiente(p_pendiente, v_servicio))
             and a.subido_en is not null and a.anulado_en is null);
end $$;
comment on function app.fotos_guardadas(uuid) is 'Fotos vivas de un pendiente del servicio de la sesión (1314).';
revoke all on function app.fotos_guardadas(uuid) from public, anon;
grant execute on function app.fotos_guardadas(uuid) to authenticated;

-- «Sí aplica» / «No aplica». `p_pendiente` es la fila que la persona tiene a la vista (null: el paciente aún
-- no tiene ese estudio) y `p_estado`, cómo la ve. Contesta con la fila vigente.
create or replace function app.fn_responder_estudio_de_imagen(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_aplica boolean,
  p_pendiente uuid default null, p_estado public.estado_pendiente default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  p public.pendientes;
  v public.pendientes;
  v_id uuid;
  v_nota text;
  v_antes text;
begin
  if p_tipo is null or p_tipo not in ('rx_lesion', 'rx_control') or p_aplica is null then
    raise exception 'Solo la radiografía de la lesión o la de control' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if p_pendiente is null then
    -- Quien mira no veía ninguno; si ya nació uno, es otro el que contestó.
    if exists (select from public.pendientes x
                where x.servicio_id = v_servicio and x.estancia_id = e.id and x.tipo = p_tipo
                  and (p_tipo = 'rx_lesion' or app.momento_de_estudio(x) = 'resultado')
                  and (app.estudio_vigente(x)).cierre_decision is distinct from 'anulado') then
      raise exception 'Alguien más cambió esta respuesta. Revisa cómo quedó' using errcode = 'P0001', hint = 'ya_cambio';
    end if;
    v_id := (app.fn_preparar_estudio_de_imagen(p_tipo, e.id) ->> 'pendiente_id')::uuid;
    select * into p from public.pendientes x where x.id = v_id for update;
  else
    select * into p from public.pendientes x
     where x.id = p_pendiente and x.servicio_id = v_servicio and x.estancia_id = e.id and x.tipo = p_tipo
       for update;
    if p.id is null then
      raise exception 'Pendiente no encontrado' using errcode = 'P0002';
    end if;
  end if;
  if p.cierre_decision = 'anulado' then
    raise exception 'Ese pendiente se anuló' using errcode = 'P0001';
  end if;

  v := app.estudio_vigente(p);
  -- Ya quedó como se pide (doble toque, o lo contestó igual otra persona).
  if (v.cierre_decision is not distinct from 'no_aplica') = not p_aplica then
    return jsonb_build_object('pendiente_id', v.id, 'estado', v.estado, 'repetido', true);
  end if;
  if v.id <> p.id or (p_pendiente is not null and p_estado is distinct from v.estado) then
    raise exception 'Alguien más cambió esta respuesta. Revisa cómo quedó' using errcode = 'P0001', hint = 'ya_cambio';
  end if;

  -- Lo que había, para «Deshacer»: nada, el pendiente abierto o la respuesta anterior.
  v_antes := case when p_pendiente is null then 'nada' when v.estado = 'abierto' then 'abierto' else v.id::text end;
  if v.estado <> 'abierto' then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                   datos, creado_por)
    values (v.unidad_id, v.servicio_id, v.estancia_id, v.tipo, v.descripcion, 'cadena', v.id,
            (v.datos - 'sin_estudio' - 'en_espera' - 'respuesta' - 'deshizo')
              || jsonb_build_object('deshace', v.id, 'respuesta', jsonb_build_object('antes', v_antes)), app.personal_actual())
    on conflict do nothing
    returning * into p;
    if p.id is null then
      -- Alguien pidió otro igual mientras tanto: ese ya está abierto y a la vista.
      raise exception 'Ya hay otro estudio igual pendiente. Contéstalo ahí' using errcode = 'P0001', hint = 'ya_cambio';
    end if;
    v := p;
  end if;
  v_nota := case when p_aplica then app.nota_de_estudio(v) else 'No requiere estudio de imagen' end;
  if not p_aplica then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = 'no_aplica', cierre_nota = v_nota,
           datos = datos || jsonb_build_object('respuesta', jsonb_build_object('antes', v_antes))
     where id = v.id returning * into v;
  elsif v_nota is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = 'hecho', cierre_nota = v_nota
     where id = v.id returning * into v;
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente_id', v.id, 'estado', v.estado, 'repetido', false);
end $$;
comment on function app.fn_responder_estudio_de_imagen(uuid, public.tipo_pendiente, boolean, uuid, public.estado_pendiente) is
  'guardado: recibe la fila y el estado que se vieron; si otra persona ya contestó, no guarda y lo dice (ya_cambio). Sí aplica / No aplica de la imagen de la lesión o de control, sin borrar fotos (1314).';
revoke all on function app.fn_responder_estudio_de_imagen(uuid, public.tipo_pendiente, boolean, uuid, public.estado_pendiente) from public, anon;
grant execute on function app.fn_responder_estudio_de_imagen(uuid, public.tipo_pendiente, boolean, uuid, public.estado_pendiente) to authenticated;

-- «Deshacer» de la respuesta: regresa justo a lo que había. `p_pendiente` es la fila que dejó la respuesta. Si no
-- había nada, el renglón queda sin contestar y no nace ningún pendiente; si estaba abierto, vuelve abierto con sus
-- datos; si ya estaba contestado («Hecho · sin foto», con foto, «No aplica»), queda igual que entonces.
create or replace function app.fn_deshacer_respuesta_de_imagen(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  v public.pendientes;
  a public.pendientes;
  t public.pendiente_asignaciones;
  v_antes text;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio and x.tipo in ('rx_lesion', 'rx_control');
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  v := app.estudio_vigente(p);
  -- Doble toque: ya se deshizo.
  if v.datos ->> 'deshizo' = p.id::text then
    return jsonb_build_object('pendiente_id', v.id, 'estado', v.estado, 'repetido', true);
  end if;
  v_antes := p.datos #>> '{respuesta,antes}';
  if v.id <> p.id or v_antes is null then
    raise exception 'Alguien más cambió esta respuesta. Revisa cómo quedó' using errcode = 'P0001', hint = 'ya_cambio';
  end if;
  if v_antes not in ('nada', 'abierto') then
    select * into a from public.pendientes x where x.id = v_antes::uuid and x.servicio_id = v_servicio;
  end if;

  if p.estado = 'abierto' then
    -- «Sí aplica» lo había dejado abierto: se cierra como estaba.
    update public.pendientes
       set estado = a.estado, cerrado_en = a.cerrado_en, cerrado_por = a.cerrado_por,
           cierre_decision = a.cierre_decision, cierre_nota = a.cierre_nota,
           datos = (a.datos - 'respuesta') || jsonb_build_object('deshace', a.id, 'deshizo', p.id)
     where id = p.id returning * into v;
  else
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                   datos, creado_por, estado, cerrado_en, cerrado_por, cierre_decision, cierre_nota)
    values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
            (coalesce(a.datos, p.datos) - 'respuesta') || jsonb_build_object('deshace', p.id, 'deshizo', p.id),
            app.personal_actual(),
            case v_antes when 'nada' then 'cancelado' when 'abierto' then 'abierto' else a.estado end,
            case v_antes when 'nada' then now() when 'abierto' then null else a.cerrado_en end,
            case v_antes when 'nada' then app.personal_actual() when 'abierto' then null else a.cerrado_por end,
            case v_antes when 'nada' then 'anulado' when 'abierto' then null else a.cierre_decision end,
            case v_antes when 'nada' then 'Se deshizo la respuesta' when 'abierto' then null else a.cierre_nota end)
    on conflict do nothing
    returning * into v;
    if v.id is null then
      raise exception 'Ya hay otro estudio igual pendiente. Contéstalo ahí' using errcode = 'P0001', hint = 'ya_cambio';
    end if;
    -- Abierto otra vez, sigue asignado a quien lo tenía (el prioritario del jefe ya lo pasa su disparador, 0380).
    if v.estado = 'abierto' then
      for t in
        update public.pendiente_asignaciones x set retirada_en = now(), retirada_por = x.asignada_por
         where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is null
        returning x.*
      loop
        insert into public.pendiente_asignaciones
          (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
        values (t.unidad_id, t.servicio_id, v.id, t.estancia_id, t.asignada_a, t.asignada_por, t.origen, t.asignada_en, t.vista_en);
      end loop;
    end if;
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente_id', v.id, 'estado', v.estado, 'repetido', false);
end $$;
comment on function app.fn_deshacer_respuesta_de_imagen(uuid) is
  'guardado: solo actúa si su respuesta sigue siendo la última; si otra persona contestó después, no guarda y lo dice (ya_cambio). Deshace Sí aplica / No aplica de una imagen del operado: vuelve justo a lo que había (1314).';
revoke all on function app.fn_deshacer_respuesta_de_imagen(uuid) from public, anon;
grant execute on function app.fn_deshacer_respuesta_de_imagen(uuid) to authenticated;

-- Igual que la vigente, salvo lo dicho en «anulados».
CREATE OR REPLACE FUNCTION app.historial_pendientes(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  with est as (
    select e.*, app.vigencia_labs(e) as vig from public.estancias e where e.id = p_estancia
  ), corte as (
    -- Nacimiento del último "Pedir laboratorios" que renació por vencimiento.
    select max(x.creado_en) as en from public.pendientes x
     where x.estancia_id = p_estancia and x.tipo = 'labs_prequirurgicos' and x.datos ? 'vencimiento'
  ), vivos as (
    select p.* from public.pendientes p
     where p.estancia_id = p_estancia
       and not exists (select from public.pendientes s
                        where s.anterior_id = p.id and s.tipo = p.tipo and s.estancia_id = p.estancia_id)
  ), clasificados as (
    select v.*,
           v.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')
           and not (v.tipo in ('labs_prequirurgicos', 'labs_tomados') and v.estado <> 'abierto'
                    and v.creado_en < coalesce((select en from corte), '-infinity')) as de_protocolo
      from vivos v
  ), protocolo as (
    select c.* from clasificados c
     where c.de_protocolo
       and not (c.estado = 'cancelado' and c.cierre_nota is not distinct from 'Sin protocolo prequirúrgico')
       and c.cierre_decision is distinct from 'anulado'
  )
  select jsonb_build_object(
    'protocolo', (select coalesce(jsonb_agg(
                    app.pendiente_historial_json((select p from public.pendientes p where p.id = x.id))
                    || case when x.tipo in ('labs_prequirurgicos', 'labs_tomados') and x.estado = 'resuelto'
                                 and ((select vig ->> 'aplica' from est))::boolean
                                 and jsonb_array_length((select vig -> 'vencidos' from est)) > 0
                            then jsonb_build_object('vencido', true) else '{}'::jsonb end
                    order by array_position(array['labs_prequirurgicos', 'labs_tomados', 'tomar_tsh', 'ecg',
                                                  'rx_lesion', 'rx_torax', 'vpo', 'vpa']::public.tipo_pendiente[], x.tipo),
                             x.creado_en, x.id), '[]'::jsonb)
                    from protocolo x),
    'otros', (select coalesce(jsonb_agg(app.pendiente_historial_json((select p from public.pendientes p where p.id = x.id))
                                        order by x.cerrado_en desc, x.id), '[]'::jsonb)
                from clasificados x
               where x.estado <> 'abierto' and x.cierre_decision is distinct from 'anulado'
                 and not x.de_protocolo),
    -- Solo el jefe: lo anulado, apagado, con motivo y quién (si se anuló y se volvió a pedir, lo nota aquí).
    'ultimo_pase', app.ultimo_pase_de(p_estancia, now()),
    'anulados', case when app.es_jefe() then (
      select coalesce(jsonb_agg(app.pendiente_historial_json((select p from public.pendientes p where p.id = x.id))
                                order by x.cerrado_en desc, x.id), '[]'::jsonb)
        from vivos x where x.cierre_decision = 'anulado'
         -- La respuesta deshecha de una imagen que nadie había pedido no es un pendiente anulado (1314).
         and not (x.tipo in ('rx_lesion', 'rx_control') and x.datos ? 'deshizo')) else '[]'::jsonb end)
$function$;
