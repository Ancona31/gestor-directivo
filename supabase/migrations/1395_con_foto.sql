-- 1395 · «Con foto»: cualquier pendiente que se pide puede exigir su foto (número provisional).
-- Origen: Ángel, 25-dic-2026 («Confirmar y repartir»; rama mando, DECISIONES.md).
--
--  · datos.exige_foto = true en lo escrito a mano, de cualquier tipo de la lista menos el material de
--    osteosíntesis: ese se cumple eligiéndolo en su panel, no hay nada que fotografiar.
--  · La regla vive en la base (app.exige_su_foto, antes serie_exige_foto de 0599): sin una foto viva del
--    pendiente, o de antes de un «Deshacer», no queda hecho. En los que tienen etapas se exige en la última:
--    imprimir la solicitud no la pide. «No aplica» y anular no la piden.
--  · Capturar laboratorios nunca se detiene por esto: el número se guarda y el pendiente sigue abierto
--    (datos.resultado_en) hasta tener su foto; entonces se cierra con «Hecho».
--  · Al egresar tampoco se detiene nadie: lo que pedía foto y no la tiene no queda como hecho, sino como «Al
--    egreso: sin la foto que pedía».
--  · Lo que cierra solo (la captura y el egreso) se reconoce por una marca de la operación, no por el texto de
--    la nota: una persona puede escribir «Resultados capturados» o «Al egreso: …» y no cambia nada. La del
--    egreso ya existía (0670); la de la captura es nueva. También en app.lab_especial_pide_resultado.
--  · «Se repite» con «Foto en cada vuelta»: todos los tipos que se repiten (antes, solo tres).

-- ¿A este pendiente le falta la foto que pide?
create or replace function app.le_falta_su_foto(p public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (coalesce(p.datos -> 'exige_foto' = 'true'::jsonb, false)
          or exists (select from public.pendiente_serie_vueltas v
                       join public.pendiente_series s on s.id = v.serie_id and s.servicio_id = v.servicio_id
                      where v.servicio_id = p.servicio_id and v.pendiente_id = p.id and s.exige_foto))
     and not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = any (app.serie_cadena_de_pendiente(p.id, p.servicio_id))
                        and j.servicio_id = p.servicio_id
                        and a.subido_en is not null and a.anulado_en is null)
$$;
revoke all on function app.le_falta_su_foto(public.pendientes) from public, anon, authenticated;

create or replace function app.exige_su_foto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- Las marcas las pone la función que cierra, para ese paciente y solo mientras dura: no son la nota.
  v_marca constant text := new.estancia_id::text || '@' || statement_timestamp()::text;
begin
  -- «Se resuelve en consulta externa» no es haberlo hecho: no pide la foto.
  if coalesce(new.cierre_decision, 'hecho') = 'hecho' and app.le_falta_su_foto(new) then
    -- Lo cerró la captura de laboratorios: el número se queda, el pendiente espera su foto.
    if current_setting('argus.cierre_al_capturar', true) is not distinct from v_marca
       or new.datos -> 'capturados' is distinct from old.datos -> 'capturados' then
      new.estado := old.estado;
      new.cerrado_en := null;
      new.cerrado_por := null;
      new.cierre_decision := null;
      new.cierre_nota := null;
      new.datos := new.datos || jsonb_build_object('resultado_en', now());
      return new;
    end if;
    if current_setting('argus.cierre_al_egreso', true) is not distinct from v_marca then
      new.estado := 'cancelado';
      new.cierre_decision := 'no_aplica';
      new.cierre_nota := 'Al egreso: sin la foto que pedía';
      return new;
    end if;
    raise exception 'Este pendiente pide foto: tómala antes de marcarlo hecho'
      using errcode = 'P0001', hint = 'falta_foto';
  end if;
  return new;
end $$;
revoke all on function app.exige_su_foto() from public, anon, authenticated;
drop trigger serie_exige_foto on public.pendientes;
-- Antes que los demás (orden alfabético): los que piden resultado o ligan lo capturado ven cómo quedó.
create trigger aa_exige_su_foto before update of estado on public.pendientes for each row
  when (old.estado = 'abierto' and new.estado = 'resuelto') execute function app.exige_su_foto();
drop function app.serie_exige_foto();

CREATE OR REPLACE FUNCTION app.tipos_con_foto_de_vuelta()
 RETURNS tipo_pendiente[]
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select app.tipos_que_se_repiten()
$function$;

CREATE OR REPLACE FUNCTION app.pendiente_datos_pedido()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
  -- 1395: «Con foto», en lo escrito a mano. «resultado_en» lo pone la base al capturar.
  if new.datos ? 'exige_foto' then
    if new.datos -> 'exige_foto' is distinct from 'true'::jsonb or not new.datos ? 'escrito' then
      raise exception 'Marca de foto inválida' using errcode = '22023';
    end if;
    if new.tipo = 'material_osteosintesis' then
      raise exception 'El material se cumple al elegirlo: no lleva foto' using errcode = '22023';
    end if;
  end if;
  if new.datos ? 'resultado_en' and new.anterior_id is null then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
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
end $function$;

CREATE OR REPLACE FUNCTION app.lab_pendiente_falta(e estancias, p pendientes)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v jsonb;
  f text[] := '{}';
  k text;
begin
  -- 1395: sus números ya están; le falta la foto que se pidió.
  if p.datos ? 'resultado_en' and app.le_falta_su_foto(p) then
    return array['la foto que se pidió'];
  end if;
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
end $function$;

-- Las dos siguientes, desde su versión vigente.
CREATE OR REPLACE FUNCTION app.censo_capturar_fijos(e estancias, b baterias_laboratorio, p_hb numeric, p_tp_seg numeric, p_plaquetas integer, p_glucosa numeric, p_tsh numeric, p_clave uuid, p_hb_pendiente uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  l public.laboratorios;
  v_labs jsonb;
  v_cerrar public.tipo_pendiente[] := array['labs_tomados', 'actualizar_labs']::public.tipo_pendiente[];
  v_alertas jsonb := '[]'::jsonb;
  v_nombre text;
  v_id uuid;
begin
  insert into public.laboratorios
    (unidad_id, servicio_id, estancia_id, cirugia_id, clave_idempotencia, tomado_en, contexto,
     hb, tp_seg, plaquetas, glucosa, tsh, capturado_por, bateria_id)
  values (e.unidad_id, e.servicio_id, e.id, b.cirugia_id, p_clave, b.tomado_en, b.contexto,
          p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh, app.personal_actual(), b.id)
  returning * into l;

  perform app.censo_actualizar_hb(e.id);

  v_labs := app.censo_labs_vigentes(e.id);
  if v_labs -> 'hb' <> 'null'::jsonb and v_labs -> 'tp' <> 'null'::jsonb
     and v_labs -> 'plaquetas' <> 'null'::jsonb
     and jsonb_array_length(app.vigencia_labs(e) -> 'vencidos') = 0 then
    v_cerrar := v_cerrar || 'labs_prequirurgicos'::public.tipo_pendiente;
  end if;
  if p_tsh is not null then
    v_cerrar := v_cerrar || 'tomar_tsh'::public.tipo_pendiente;
  end if;
  -- 1395: lo que sigue lo cierra la captura, no una persona.
  perform set_config('argus.cierre_al_capturar', e.id::text || '@' || statement_timestamp()::text, true);
  perform app.censo_cerrar_pendientes(e.id, v_cerrar, 'resuelto', 'Resultados capturados');
  -- 0640 (Ángel, 6 dic): con dos Hb posquirúrgicas abiertas, una captura cierra solo una: la que se
  -- recaba (si se capturó desde ella) o la más antigua.
  if p_hb is not null and b.contexto = 'posquirurgico' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_nota = 'Resultados capturados'
     where id = coalesce(
             (select x.id from public.pendientes x
               where p_hb_pendiente is not null and x.id = p_hb_pendiente and x.estancia_id = e.id
                 and x.servicio_id = e.servicio_id and x.tipo = 'hb_posquirurgica'),
             (select x.id from public.pendientes x
               where p_hb_pendiente is null and x.estancia_id = e.id and x.servicio_id = e.servicio_id
                 and x.tipo = 'hb_posquirurgica' and x.estado = 'abierto'
               order by x.nacio_en, x.creado_en, x.id
               limit 1))
       and estado = 'abierto';
  end if;

  if p_hb is not null and b.contexto = 'posquirurgico' and p_hb < (cfg ->> 'hb_baja')::numeric then
    select p.nombre_completo into v_nombre from public.pacientes p where p.id = e.paciente_id;
    insert into public.notificaciones
      (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
    values (e.unidad_id, e.servicio_id, e.medico_tratante_id, 'hb_posquirurgica_baja', 'atencion',
            left(format('Hb posquirúrgica %s g/dL · %s', p_hb, coalesce('cama ' || e.cama, v_nombre)), 200),
            left(format('%s: hemoglobina posquirúrgica menor de %s g/dL.', v_nombre, cfg ->> 'hb_baja'), 2000),
            'estancia', e.id,
            'censo:hb_posquirurgica:' || e.id::text || ':' || coalesce(b.cirugia_id::text, 'sin_cirugia'))
    on conflict (servicio_id, clave_dedupe) do nothing
    returning id into v_id;
    v_alertas := v_alertas || jsonb_build_object('clave', 'hb_posquirurgica_baja', 'nueva', v_id is not null);
  end if;
  -- 0961: «Valorar transfusión» con cualquier Hb menor del corte; la notificación la manda
  -- app.labs_avisos_graves (al tratante y al jefe, una por laboratorio).
  if p_hb is not null and p_hb < (cfg ->> 'hb_transfusion')::numeric then
    v_alertas := v_alertas || jsonb_build_object('clave', 'valorar_transfusion', 'nueva', true);
  end if;
  return jsonb_build_object('laboratorio_id', l.id, 'alertas', v_alertas);
end $function$;

CREATE OR REPLACE FUNCTION app.lab_especial_pide_resultado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  faltan text[];
  -- 1395: el egreso se reconoce por su marca (0670), no por el texto de la nota.
  v_egreso constant boolean := current_setting('argus.cierre_al_egreso', true)
    is not distinct from new.estancia_id::text || '@' || statement_timestamp()::text;
begin
  if new.datos ? 'estudios' and coalesce(new.cierre_decision, 'hecho') = 'hecho'
     and not v_egreso then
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
     and not v_egreso then
    new.cierre_nota := left(app.estudios_resumen(new.datos)
                            || coalesce(' · ' || nullif(trim(new.cierre_nota), ''), ''), 300);
  end if;
  return new;
end $function$;
