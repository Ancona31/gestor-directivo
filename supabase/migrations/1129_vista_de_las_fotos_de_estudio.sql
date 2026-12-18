-- Fotos del estudio de imagen con su vista: la radiografía AP y la lateral, y los cortes de TAC o
-- resonancia (pedido del jefe, 18-dic: «Fotos del estudio de la lesión» al ingresar y «Resultado
-- posquirúrgico · AP y lateral» al cerrar la cirugía).
--
-- · public.adjuntos.vista: 'ap' | 'lateral' | 'corte' (null en las fotos de antes y en las que no
--   la dicen). Solo en estudios ligados a la radiografía de la lesión o al estudio de imagen de
--   control (rx_lesion, rx_control): AP y lateral son radiografía; el corte, TAC o resonancia.
-- · public.adjuntos.cirugia_id: la cirugía de la que la foto es el resultado posquirúrgico. Se toma
--   del pendiente «Estudio de imagen» que nació al operar (0139, datos.cirugia_id), nunca del
--   cliente; con llave compuesta al servicio.
-- · app.adjunto_json dice además `vista`, `cirugia_id` y `momento`: 'lesion' (rx_lesion),
--   'resultado' (rx_control de una cirugía o del resultado que se trae al ingreso posquirúrgico) o
--   'control' (cualquier otro rx_control). Se deriva al leer, así vale también para las fotos de
--   antes.
-- · app.fn_reservar_adjunto gana p_vista (se reescribe completa desde su definición vigente, la de
--   0135 con el parche de 0599; la fecha de «hoy» ya es la de la unidad).
-- · app.fn_preparar_estudio_de_imagen: el pendiente al que se ligan las fotos (el abierto, o uno
--   nuevo que nace de regla). Para la lesión, sin importar el protocolo.
-- · app.fn_cerrar_estudio_de_imagen: cómo queda ese pendiente: 'fotos' (se cierra con al menos una
--   foto con vista; una sola proyección basta), 'sin_estudio' (queda abierto con su motivo),
--   'no_aplica' (se cancela: la lesión no lo requiere) o 'en_espera' (resultado posquirúrgico que
--   aún no sale: queda abierto).
-- No se toca app.fn_cerrar_cirugia: el cierre de Quirófano guarda primero y después, con la misma
-- sesión, se suben las fotos y se decide el pendiente.

-- ── Columnas ──────────────────────────────────────────────────────────────────────
alter table public.adjuntos
  add column vista text,
  add column cirugia_id uuid;

alter table public.adjuntos
  add constraint adjuntos_vista_valida check (vista in ('ap', 'lateral', 'corte')),
  add constraint adjuntos_vista_de_estudio check (vista is null or (tipo = 'estudio' and pendiente_id is not null)),
  add constraint adjuntos_cirugia_de_estudio check (cirugia_id is null or (tipo = 'estudio' and pendiente_id is not null)),
  add constraint adjuntos_cirugia_del_servicio foreign key (cirugia_id, servicio_id)
    references public.cirugias (id, servicio_id);

create index adjuntos_por_cirugia on public.adjuntos (servicio_id, cirugia_id) where cirugia_id is not null;

comment on column public.adjuntos.vista is
  'Vista de la foto de un estudio de imagen: ap, lateral (radiografía) o corte (TAC o RM). Null en las de antes.';
comment on column public.adjuntos.cirugia_id is
  'Cirugía de la que la foto es el resultado posquirúrgico (del pendiente rx_control que nació al operar).';

-- La identidad del adjunto incluye su vista y su cirugía.
create or replace function app.adjunto_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.estancia_id, new.paciente_id, new.archivo_id, new.tipo,
      new.creado_por, new.creado_en, new.pendiente_id, new.bateria_id, new.vista, new.cirugia_id)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.estancia_id, old.paciente_id, old.archivo_id, old.tipo,
      old.creado_por, old.creado_en, old.pendiente_id, old.bateria_id, old.vista, old.cirugia_id) then
    raise exception 'La identidad de un adjunto no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── Lectura ───────────────────────────────────────────────────────────────────────
create or replace function app.momento_de_estudio(x public.pendientes) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case x.tipo
           when 'rx_lesion' then 'lesion'
           when 'rx_control' then
             case when x.datos ? 'cirugia_id' or coalesce(x.datos ->> 'resultado', '') = 'true'
                  then 'resultado' else 'control' end
         end
$$;
revoke all on function app.momento_de_estudio(public.pendientes) from public, anon, authenticated, service_role;
grant execute on function app.momento_de_estudio(public.pendientes) to authenticated;

create or replace function app.adjunto_json(j public.adjuntos, a public.archivos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', j.id, 'archivo_id', a.id, 'estancia_id', j.estancia_id, 'tipo', j.tipo, 'modalidad', j.modalidad,
    'descripcion', j.descripcion, 'titulo', j.titulo, 'fecha', j.fecha, 'paginas', j.paginas,
    'mime', a.mime, 'bytes', a.bytes, 'subido_en', a.subido_en, 'creado_en', j.creado_en, 'version', j.version,
    'creado_por', case when j.creado_por is not null then jsonb_build_object(
      'id', j.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = j.creado_por)) end,
    'pendiente_id', j.pendiente_id,
    'pendiente_tipo', x.tipo,
    'bateria_id', j.bateria_id,
    'anulado_en', a.anulado_en, 'anulado_motivo', a.anulado_motivo,
    -- 1129: la vista y de qué momento es la foto del estudio de imagen.
    'vista', j.vista,
    'cirugia_id', coalesce(j.cirugia_id,
                           case when j.tipo = 'estudio' and x.tipo = 'rx_control'
                                then (x.datos ->> 'cirugia_id')::uuid end),
    'momento', case when j.tipo = 'estudio' then app.momento_de_estudio(x) end)
    from (select 1) uno
    left join public.pendientes x on x.id = j.pendiente_id
$$;

-- ── Reservar la foto con su vista ─────────────────────────────────────────────────
drop function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                      text, text, date, integer, uuid);

create function app.fn_reservar_adjunto(
  p_estancia uuid, p_tipo public.tipo_archivo, p_mime text, p_bytes bigint,
  p_modalidad public.modalidad_estudio default null, p_descripcion text default null,
  p_titulo text default null, p_fecha date default null, p_paginas integer default null,
  p_pendiente uuid default null, p_vista text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  cfg jsonb := app.config_censo(e.servicio_id);
  v_max_archivos integer := greatest(1, (cfg ->> 'adjuntos_max_por_estancia')::integer);
  v_max_bytes bigint := greatest(1, (cfg ->> 'adjuntos_mb_por_estancia')::numeric) * 1048576;
  v_desc text := left(app.texto_corto(p_descripcion), 80);
  v_titulo text := left(app.texto_corto(p_titulo), 80);
  v_hoy date := app.hoy_de_la_unidad(e.unidad_id);
  v_fecha date := coalesce(p_fecha, v_hoy);
  v_usados record;
  v_p public.pendientes;
  v_cirugia uuid;
  a public.archivos;
  j public.adjuntos;
begin
  if p_tipo is null or p_tipo not in ('estudio', 'documento') then
    raise exception 'Un adjunto es un estudio o un documento' using errcode = '22023';
  end if;
  if p_tipo = 'estudio' and p_modalidad is null then
    raise exception 'Indica el tipo de estudio (Rx, TAC, RM u otro)' using errcode = '22023';
  end if;
  if p_tipo = 'documento' and v_titulo is null then
    raise exception 'El documento necesita un título corto' using errcode = '22023';
  end if;
  if v_fecha > v_hoy then
    raise exception 'La fecha no puede ser futura' using errcode = '22023';
  end if;
  if p_paginas is not null and (p_tipo <> 'documento' or p_paginas not between 1 and 50) then
    raise exception 'Páginas: de 1 a 50, solo en documentos' using errcode = '22023';
  end if;
  if p_pendiente is not null and not exists (
       select from public.pendientes x
        where x.id = p_pendiente and x.estancia_id = e.id
          and (x.tipo = any (app.pendientes_con_foto(p_tipo))
               or exists (select from public.pendiente_serie_vueltas v
                           where v.servicio_id = e.servicio_id and v.pendiente_id = x.id))) then
    raise exception 'La foto solo se liga a la VPO, VPA, electrocardiograma (documento) o radiografía (estudio) de este paciente'
      using errcode = '22023';
  end if;
  if p_pendiente is not null and p_tipo = 'estudio' then
    select * into v_p from public.pendientes x where x.id = p_pendiente and x.estancia_id = e.id;
  end if;
  -- 1129: la vista, solo en la radiografía de la lesión o en el estudio de imagen de control.
  if p_vista is not null then
    if p_vista not in ('ap', 'lateral', 'corte') then
      raise exception 'La vista es AP, lateral o corte' using errcode = '22023';
    end if;
    if p_tipo <> 'estudio' or v_p.id is null or v_p.tipo not in ('rx_lesion', 'rx_control') then
      raise exception 'La vista solo va en la foto del estudio de la lesión o del resultado' using errcode = '22023';
    end if;
    if (p_vista = 'corte') <> (p_modalidad in ('tac', 'rm')) or (p_vista <> 'corte' and p_modalidad <> 'rx') then
      raise exception 'AP y lateral son de radiografía; el corte, de TAC o resonancia' using errcode = '22023';
    end if;
  end if;
  -- El resultado de una cirugía: la del pendiente que nació al operar (0139), del mismo servicio.
  if v_p.tipo = 'rx_control' and v_p.datos ? 'cirugia_id' then
    select c.id into v_cirugia from public.cirugias c
     where c.id = (v_p.datos ->> 'cirugia_id')::uuid and c.servicio_id = e.servicio_id;
  end if;

  select * into v_usados from app.adjuntos_ocupacion(e.id);
  if v_usados.archivos + 1 > v_max_archivos
     or v_usados.bytes + coalesce(p_bytes, 0) > v_max_bytes then
    raise exception 'Este internamiento llegó al límite de adjuntos (% archivos, % MB)',
      v_max_archivos, v_max_bytes / 1048576 using errcode = '22023', hint = 'cuota_adjuntos';
  end if;

  a := app.insertar_archivo(e.servicio_id, p_tipo, p_mime, p_bytes, 'estancia', e.id, app.personal_actual());
  insert into public.adjuntos
    (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, modalidad, descripcion, titulo, fecha,
     paginas, creado_por, pendiente_id, vista, cirugia_id)
  values (e.unidad_id, e.servicio_id, e.id, e.paciente_id, a.id, p_tipo,
          case when p_tipo = 'estudio' then p_modalidad end, v_desc,
          case when p_tipo = 'documento' then v_titulo end, v_fecha, p_paginas, app.personal_actual(), p_pendiente,
          p_vista, v_cirugia)
  returning * into j;

  return jsonb_build_object(
    'adjunto_id', j.id, 'archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes,
    'pendiente_id', j.pendiente_id, 'vista', j.vista, 'cirugia_id', j.cirugia_id,
    'cuota', jsonb_build_object('archivos', v_usados.archivos + 1, 'bytes', v_usados.bytes + a.bytes,
                                'max_archivos', v_max_archivos, 'max_bytes', v_max_bytes));
end $$;
revoke all on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                               text, text, date, integer, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                                  text, text, date, integer, uuid, text) to authenticated;

-- ── El pendiente al que se ligan las fotos ────────────────────────────────────────
-- Lesión: el rx_lesion abierto o uno nuevo (con o sin protocolo). Resultado de una cirugía
-- (p_cirugia): el rx_control que nació al operarla (o uno nuevo con su cirugía); el internamiento
-- sale de la cirugía. Resultado sin cirugía registrada (ingreso posquirúrgico de urgencia): el
-- rx_control abierto marcado como resultado, o uno nuevo.
create function app.fn_preparar_estudio_de_imagen(
  p_tipo public.tipo_pendiente, p_estancia uuid default null, p_cirugia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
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
end $$;
revoke all on function app.fn_preparar_estudio_de_imagen(public.tipo_pendiente, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_preparar_estudio_de_imagen(public.tipo_pendiente, uuid, uuid) to authenticated;

-- ── Cómo queda el estudio de imagen ───────────────────────────────────────────────
create function app.fn_cerrar_estudio_de_imagen(
  p_pendiente uuid, p_decision text, p_motivo text default null, p_texto text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  f record;
  v_texto text := left(nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), ''), 81);
  v_partes text[] := '{}';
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
  -- Ya cerrado (otra persona, o el doble toque): se contesta cómo quedó; las fotos ya se ligaron.
  if p.estado <> 'abierto' then
    return jsonb_build_object('pendiente_id', p.id, 'estado', p.estado, 'repetido', true);
  end if;

  if p_decision = 'fotos' then
    select count(*) filter (where j.vista = 'ap') as ap,
           count(*) filter (where j.vista = 'lateral') as lateral,
           count(*) filter (where j.vista = 'corte' and j.modalidad = 'tac') as tac,
           count(*) filter (where j.vista = 'corte' and j.modalidad = 'rm') as rm
      into f
      from public.adjuntos j join public.archivos a on a.id = j.archivo_id
     where j.servicio_id = v_servicio and j.pendiente_id = p.id and j.vista is not null
       and a.subido_en is not null and a.anulado_en is null;
    if f.ap + f.lateral + f.tac + f.rm = 0 then
      raise exception 'Falta la foto del estudio' using errcode = 'P0001', hint = 'sin_fotos';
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
    v_nota := 'Con foto: ' || array_to_string(v_partes, ' · ');
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = 'hecho', cierre_nota = left(v_nota, 300)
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
end $$;
revoke all on function app.fn_cerrar_estudio_de_imagen(uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_cerrar_estudio_de_imagen(uuid, text, text, text) to authenticated;
