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
begin
  -- «Se resuelve en consulta externa» no es haberlo hecho: no pide la foto.
  if coalesce(new.cierre_decision, 'hecho') = 'hecho' and app.le_falta_su_foto(new) then
    -- Lo cerró la captura de laboratorios: el número se queda, el pendiente espera su foto.
    if new.cierre_nota is not distinct from 'Resultados capturados'
       or new.datos -> 'capturados' is distinct from old.datos -> 'capturados' then
      new.estado := old.estado;
      new.cerrado_en := null;
      new.cerrado_por := null;
      new.cierre_decision := null;
      new.cierre_nota := null;
      new.datos := new.datos || jsonb_build_object('resultado_en', now());
      return new;
    end if;
    if coalesce(new.cierre_nota, '') like 'Al egreso:%' then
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
