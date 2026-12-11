-- 0962 · Pendiente «Laboratorio» con lista de estudios (t1; Ángel, 11 dic:
-- docs/especificacion/origen/labs-por-pendiente-y-listo.md, puntos 1 a 5).
--
-- Lo que encontró Ángel: el pendiente «Laboratorio» («nueva hemoglobina») guardaba el resultado solo
-- como texto del cierre (0650/0671): la Hb 8 nunca entró a public.laboratorios, sin alerta ni punto en
-- la gráfica. 0671 decía que el resultado del laboratorio especial «no entra a la pestaña de
-- laboratorios»; Ángel lo cambió el 11 dic para los estudios que tienen renglón numérico.
--
--  · Al agregarlo se marcan los estudios (Hb, TP, plaquetas, glucosa, creatinina, TSH, INR, TTPa,
--    PCR, procalcitonina) y, si hace falta, el estudio raro escrito a mano. Un solo pendiente:
--    `datos.estudios` (las claves marcadas, en orden) y `datos.raro` (el texto); el título lo arma la
--    app («Labs: Hb, glucosa · ferritina»). Los de antes (solo texto) no cambian.
--  · Se captura por la ruta de siempre (app.fn_capturar_bateria, con el pendiente): los valores entran
--    a public.laboratorios con todos sus efectos (alertas, semáforo, estado, gráfica, en vivo). Se
--    puede capturar por partes: lo capturado queda en `datos.capturados` ({clave: {valor,
--    laboratorio_id, en}}) y el pendiente dice lo que le falta.
--  · Cuenta lo capturado DESDE el pendiente y también cualquier toma tomada después de que se pidió
--    (el residente que lo captura desde la ficha no tiene que volver a hacerlo).
--  · Se cierra solo cuando están todos los marcados (nota de cierre: los valores, «Hb 8 · glucosa
--    150 mg/dL»). Con estudio raro, los números no lo cierran: después se escribe el resultado del raro
--    o se toma foto (la hoja de 0650), y la base no lo deja cerrar como hecho mientras falte un número.
--    El egreso que cierra todo («Al egreso: …») no se bloquea.
--  · Los automáticos («Actualizar labs», «Hb posquirúrgica», «Tomar TSH», los del protocolo) no
--    cambian.
--
-- Varias unidades: sin tablas nuevas. El disparador toma el servicio de la fila del laboratorio (ya
-- pasó por la función que la capturó, con el servicio de la sesión) y busca los pendientes con él;
-- app.fn_capturar_bateria sigue buscando el pendiente en la estancia y el servicio de la sesión.

-- ── Las claves y su nombre ─────────────────────────────────────────────────────
-- Espejo: ESTUDIOS_DEL_PENDIENTE en src/lib/dominio/censo/estudios-pendiente.ts.
create or replace function app.estudios_de_pendiente() returns text[]
language sql immutable parallel safe set search_path = pg_catalog as $$
  select array['hb', 'tp', 'plaquetas', 'glucosa', 'creatinina', 'tsh', 'inr', 'ttpa', 'pcr', 'procalcitonina']
$$;

create or replace function app.estudio_etiqueta(p_clave text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case p_clave
    when 'hb' then 'Hb' when 'tp' then 'TP' when 'plaquetas' then 'plaquetas' when 'glucosa' then 'glucosa'
    when 'creatinina' then 'creatinina' when 'tsh' then 'TSH' when 'inr' then 'INR' when 'ttpa' then 'TTPa'
    when 'pcr' then 'PCR' when 'procalcitonina' then 'procalcitonina' else p_clave end
$$;

-- El valor de una clave en un renglón de laboratorios (null si no lo trae).
create or replace function app.estudio_valor(l public.laboratorios, p_clave text) returns numeric
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p_clave
    when 'hb' then l.hb when 'tp' then l.tp_seg when 'plaquetas' then l.plaquetas::numeric
    when 'glucosa' then l.glucosa when 'tsh' then l.tsh when 'inr' then l.inr when 'ttpa' then l.ttpa_seg
    when 'creatinina' then l.creatinina when 'pcr' then l.pcr when 'procalcitonina' then l.procalcitonina end
$$;

-- Lo que le falta a un laboratorio con estudios: las claves marcadas sin capturar, en el orden de los botones.
create or replace function app.estudios_faltantes(p_datos jsonb) returns text[]
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(k order by array_position(app.estudios_de_pendiente(), k), o), '{}')
    from jsonb_array_elements_text(coalesce(p_datos -> 'estudios', '[]'::jsonb)) with ordinality x (k, o)
   where not coalesce(p_datos -> 'capturados', '{}'::jsonb) ? k
$$;

-- «Hb 8 · glucosa 150 mg/dL»: lo capturado, para la nota de cierre.
create or replace function app.estudios_resumen(p_datos jsonb) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select string_agg(app.estudio_etiqueta(k) || ' ' || app.num_corto((p_datos #>> array['capturados', k, 'valor'])::numeric)
                    || case k when 'glucosa' then ' mg/dL' when 'hb' then ' g/dL' else '' end, ' · '
                    order by array_position(app.estudios_de_pendiente(), k), o)
    from jsonb_array_elements_text(coalesce(p_datos -> 'estudios', '[]'::jsonb)) with ordinality x (k, o)
   where coalesce(p_datos -> 'capturados', '{}'::jsonb) ? k
$$;

-- ── El pedido: valida estudios y raro al nacer ─────────────────────────────────
-- La de 0605 y, además, `estudios` (claves conocidas, sin repetir, al menos una) y `raro` (texto),
-- solo en un laboratorio escrito. `capturados` lo escribe la base, nunca el pedido.
create or replace function app.pendiente_datos_pedido() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio text;
  v_ambito text;
  v_n numeric;
  v_raro text;
begin
  if jsonb_typeof(new.datos) <> 'object' then
    return new;
  end if;
  -- Interconsulta con su servicio y su ámbito (rápida o escrita).
  -- («servicio» sin ámbito es lo que ya escribía el hilo de valoración, 0468: no cambia.)
  if new.datos ? 'ambito' then
    if new.tipo <> 'interconsulta' then
      raise exception 'Solo la interconsulta lleva servicio y ámbito' using errcode = '22023';
    end if;
    v_ambito := new.datos ->> 'ambito';
    v_servicio := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'servicio', '')), '\s+', ' ', 'g'), ''), 120);
    if v_ambito is null or v_ambito not in ('dentro', 'fuera') then
      raise exception 'Elige si es dentro o fuera de la unidad' using errcode = '22023';
    end if;
    if v_servicio is null then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.descripcion is null then
      raise exception 'La interconsulta lleva su texto' using errcode = '22023';
    end if;
    new.datos := new.datos || jsonb_build_object(
      'servicio', v_servicio, 'ambito', v_ambito,
      'formato', case v_ambito when 'fuera' then 'referencia' else 'servicios' end);
  end if;
  -- Escrito a mano con su tipo: el texto es su nombre (0565; n1: los 10 tipos de la lista; q1: varios
  -- abiertos del mismo tipo, cada uno el suyo).
  if new.datos ? 'escrito' then
    if new.datos -> 'escrito' is distinct from 'true'::jsonb then
      raise exception 'Marca de pendiente escrito inválida' using errcode = '22023';
    end if;
    if new.tipo not in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad',
                        'hb_posquirurgica', 'transfundir', 'curacion', 'material_osteosintesis', 'donadores') then
      raise exception 'Ese tipo de pendiente no existe' using errcode = '22023';
    end if;
    if new.descripcion is null or trim(new.descripcion) = '' then
      raise exception 'Escribe el pendiente' using errcode = '22023';
    end if;
    if new.tipo = 'interconsulta' and not new.datos ? 'ambito' then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.tipo = 'donadores' and not new.datos ? 'paquetes' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
  end if;
  -- 0962: el laboratorio con sus estudios marcados (Ángel, 11 dic).
  if new.datos ? 'capturados' then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  if new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo <> 'lab_especial' or not new.datos ? 'escrito' then
      raise exception 'Solo el laboratorio escrito lleva estudios' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'estudios') is distinct from 'array'
       or jsonb_array_length(new.datos -> 'estudios') = 0 then
      raise exception 'Marca al menos un estudio' using errcode = '22023';
    end if;
    if exists (select from jsonb_array_elements(new.datos -> 'estudios') k
                where jsonb_typeof(k) <> 'string' or not (k #>> '{}') = any (app.estudios_de_pendiente()))
       or (select count(*) <> count(distinct k) from jsonb_array_elements_text(new.datos -> 'estudios') k) then
      raise exception 'Estudio desconocido o repetido' using errcode = '22023';
    end if;
    if new.datos ? 'raro' then
      v_raro := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'raro', '')), '\s+', ' ', 'g'), ''), 120);
      if jsonb_typeof(new.datos -> 'raro') <> 'string' or v_raro is null then
        raise exception 'Escribe el estudio' using errcode = '22023';
      end if;
      new.datos := new.datos || jsonb_build_object('raro', v_raro);
    end if;
  end if;
  -- Donadores: cuántos paquetes y, si se dijo, el tipo de sangre (0566).
  if new.datos ? 'paquetes' or new.datos ? 'tipo_sangre' then
    if new.tipo <> 'donadores' then
      raise exception 'Solo los donadores llevan paquetes' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'paquetes') is distinct from 'number' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
    v_n := (new.datos ->> 'paquetes')::numeric;
    if v_n <> trunc(v_n) or v_n < 1 or v_n > 10 then
      raise exception 'Elige cuántos paquetes (1 a 10)' using errcode = '22023';
    end if;
    if new.datos ? 'tipo_sangre'
       and not coalesce((new.datos ->> 'tipo_sangre') = any (array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']), false) then
      raise exception 'Tipo de sangre no válido' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_datos_pedido() from public, anon, authenticated, service_role;
comment on function app.pendiente_datos_pedido() is
  'Valida y completa los datos del pedido de un pendiente al nacer (0565; 0604: el texto escrito vale para los 10 tipos de «Agregar pendiente»; 0605: varios abiertos del mismo tipo; 0962: el laboratorio con sus estudios marcados y el raro).';

-- ── Lo capturado cuenta y lo cierra ────────────────────────────────────────────
-- Después de insertar un renglón de laboratorios: cada laboratorio abierto con estudios de la
-- estancia anota lo suyo si la toma se capturó desde él o se tomó después de que se pidió; con todo
-- lo marcado (y sin estudio raro) se cierra.
create or replace function app.lab_especial_progreso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  k text;
  v numeric;
  cap jsonb;
  de_pendiente text := nullif(current_setting('argus.lab_de_pendiente', true), '');
begin
  if new.anulado_en is not null then
    return null;
  end if;
  for p in select * from public.pendientes x
            where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id
              and x.tipo = 'lab_especial' and x.estado = 'abierto' and x.datos ? 'estudios'
              and (x.id::text = de_pendiente or new.tomado_en >= x.creado_en)
            order by x.creado_en, x.id
            for update loop
    cap := coalesce(p.datos -> 'capturados', '{}'::jsonb);
    foreach k in array app.estudios_faltantes(p.datos) loop
      v := app.estudio_valor(new, k);
      continue when v is null;
      cap := cap || jsonb_build_object(k, jsonb_build_object('valor', v, 'laboratorio_id', new.id, 'en', new.tomado_en));
    end loop;
    continue when cap = coalesce(p.datos -> 'capturados', '{}'::jsonb);
    if cardinality(app.estudios_faltantes(p.datos || jsonb_build_object('capturados', cap))) = 0
       and not p.datos ? 'raro' then
      update public.pendientes
         set datos = datos || jsonb_build_object('capturados', cap),
             estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
             cierre_nota = left(app.estudios_resumen(p.datos || jsonb_build_object('capturados', cap)), 300)
       where id = p.id;
    else
      update public.pendientes set datos = datos || jsonb_build_object('capturados', cap) where id = p.id;
    end if;
  end loop;
  return null;
end $$;
revoke all on function app.lab_especial_progreso() from public, anon, authenticated, service_role;
create trigger lab_especial_progreso after insert on public.laboratorios
  for each row execute function app.lab_especial_progreso();

-- El cierre como hecho: la de 0650 y, con estudios, que estén todos (salvo el egreso que cierra
-- todo). Con estudio raro, su resultado (texto o foto) se pide igual que antes y la nota lleva
-- también los números.
create or replace function app.lab_especial_pide_resultado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  faltan text[];
begin
  if new.datos ? 'estudios' and coalesce(new.cierre_decision, 'hecho') = 'hecho'
     and coalesce(new.cierre_nota, '') not like 'Al egreso:%' then
    faltan := app.estudios_faltantes(new.datos);
    if cardinality(faltan) > 0 then
      raise exception 'Falta capturar: %', (select string_agg(app.estudio_etiqueta(k), ', ') from unnest(faltan) k)
        using errcode = 'P0001', hint = 'faltan_estudios';
    end if;
    if not new.datos ? 'raro' then
      return new;
    end if;
  end if;
  if coalesce(new.cierre_decision, 'hecho') = 'hecho'
     and nullif(trim(coalesce(new.cierre_nota, '')), '') is null
     and not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = new.id and j.servicio_id = new.servicio_id
                        and j.estancia_id = new.estancia_id
                        and a.subido_en is not null and a.anulado_en is null) then
    raise exception 'Escribe el resultado o toma foto del reporte para cerrarlo'
      using errcode = 'P0001', hint = 'falta_resultado';
  end if;
  -- El raro cierra: la nota lleva primero los números ya capturados.
  if new.datos ? 'estudios' and new.datos ? 'capturados' and coalesce(new.cierre_decision, 'hecho') = 'hecho'
     and coalesce(new.cierre_nota, '') not like 'Al egreso:%' then
    new.cierre_nota := left(app.estudios_resumen(new.datos)
                            || coalesce(' · ' || nullif(trim(new.cierre_nota), ''), ''), 300);
  end if;
  return new;
end $$;

-- ── La captura acepta el laboratorio con estudios ──────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)'::regprocedure);
  viejo1 text := $v$    if not (v_p.tipo = any (app.tipos_que_cierra_la_bateria())) then$v$;
  nuevo1 text := $v$    if not (v_p.tipo = any (app.tipos_que_cierra_la_bateria())
            or (v_p.tipo = 'lab_especial' and v_p.datos ? 'estudios')) then$v$;
  viejo2 text := $v$  select * into b from public.baterias_laboratorio where clave_idempotencia = p_clave_idempotencia;$v$;
  nuevo2 text := $v$  -- 0962: lo que se capture aquí cuenta para el laboratorio con estudios que se recaba.
  perform set_config('argus.lab_de_pendiente', coalesce(v_p.id::text, ''), true);
  select * into b from public.baterias_laboratorio where clave_idempotencia = p_clave_idempotencia;$v$;
begin
  if (length(d) - length(replace(d, viejo1, ''))) / length(viejo1) <> 1
     or (length(d) - length(replace(d, viejo2, ''))) / length(viejo2) <> 1 then
    raise exception '0962: app.fn_capturar_bateria cambió; revisa el laboratorio con estudios';
  end if;
  execute replace(replace(d, viejo1, nuevo1), viejo2, nuevo2);
end $$;

-- Lo que le falta (la respuesta de la captura y los laboratorios abiertos): la de 0593 y el
-- laboratorio con estudios (sus números y, al final, el raro).
create or replace function app.lab_pendiente_falta(e public.estancias, p public.pendientes) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb;
  f text[] := '{}';
  k text;
begin
  if p.tipo = 'lab_especial' and p.datos ? 'estudios' then
    f := array(select app.estudio_etiqueta(x) from unnest(app.estudios_faltantes(p.datos)) x);
    if p.datos ? 'raro' then
      f := f || (p.datos ->> 'raro');
    end if;
    return f;
  elsif p.tipo = 'hb_posquirurgica' then
    return array['Hb'];
  elsif p.tipo = 'tomar_tsh' then
    return array['TSH'];
  elsif p.tipo = 'labs_prequirurgicos' then
    v := app.censo_labs_vigentes(e.id);
    foreach k in array array['hb', 'tp', 'plaquetas'] loop
      if jsonb_typeof(v -> k) is distinct from 'object' then
        f := f || case k when 'hb' then 'Hb' when 'tp' then 'TP' else 'plaquetas' end;
      end if;
    end loop;
    if cardinality(f) = 0 and jsonb_array_length(coalesce(app.vigencia_labs(e) -> 'vencidos', '[]')) > 0 then
      f := f || app.texto_labs_vencidos(app.vigencia_labs(e));
    end if;
    return f;
  end if;
  return array['un valor de Hb, TP, plaquetas, glucosa o TSH'];
end $$;

create or replace function app.labs_abiertos(e public.estancias, p_sin uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion,
                                               'falta', to_jsonb(app.lab_pendiente_falta(e, p)))
                            order by p.nacio_en, p.id), '[]'::jsonb)
    from public.pendientes p
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado = 'abierto'
     and (p.tipo = any (app.tipos_que_cierra_la_bateria())
          or (p.tipo = 'lab_especial' and p.datos ? 'estudios'))
     and p.id is distinct from p_sin
$$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.estudios_de_pendiente()', 'app.estudio_etiqueta(text)',
                           'app.estudio_valor(public.laboratorios, text)', 'app.estudios_faltantes(jsonb)',
                           'app.estudios_resumen(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
-- create or replace conserva los privilegios de lab_pendiente_falta, labs_abiertos y
-- lab_especial_pide_resultado (0593, 0650).
