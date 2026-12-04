-- 0558 · Ingreso «De otro servicio»: pasa a cargo de Ortopedia, en su cama o en una nueva (Ángel,
-- 4 dic; docs/especificacion/origen/otro-servicio-conjunto-e-ingreso.md).
--
-- «Ingreso de otro servicio quiere decir que el paciente ya está hospitalizado con su cama asignada
-- del otro servicio y va a pasar a cargo de ortopedia; puede quedar en su misma cama o asignársele
-- una nueva.»
--
-- Hasta aquí la vía «de otro servicio» nacía siempre en cama ajena (censo_cama, 0151): su cama es
-- la del otro servicio. Sigue así por omisión («Se queda en su cama»: una cama de otro servicio no
-- se valida contra el catálogo de Ortopedia ni cuenta en su ocupación; es «prestada»). Lo nuevo:
--
--  · app.fn_ingresar_paciente gana `p_cama_propia` (por omisión false: todas las llamadas de antes
--    siguen igual). Con la vía «de otro servicio» y p_cama_propia, la cama que llega es de
--    ORTOPEDIA: nace como cama propia y censo_cama la valida como cualquier ingreso (única, hasta 8
--    caracteres). Sin cama no se acepta (el paciente ya tiene la suya: «Se queda en su cama»).
--  · El aviso viaja como ajuste local de la transacción (`app.ingreso_cama_propia`), como la fecha
--    de la prealta en 0530: solo lo pone esta función, justo antes de insertar la estancia, y lo
--    quita en seguida.
--
-- La interconsulta (manejo conjunto) no cambia aquí: entra por la misma vía y, después del
-- ingreso, la app inicia la marca (app.fn_manejo_conjunto con origen «ingreso», 0556).

do $$
declare
  def text := pg_get_functiondef('app.censo_cama()'::regprocedure);
  viejo constant text := $v$    new.cama_ajena := new.cama_ajena or new.via_ingreso = 'otro_servicio';$v$;
  nuevo constant text := $v$    -- «Pasa a cargo de Ortopedia» con cama nueva (0558): la cama es de Ortopedia.
    new.cama_ajena := new.cama_ajena
                      or (new.via_ingreso = 'otro_servicio'
                          and coalesce(current_setting('app.ingreso_cama_propia', true), '') <> 'on');$v$;
begin
  if position(viejo in def) = 0 then
    raise exception 'app.censo_cama cambió: revisa la cama de la vía de otro servicio';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

do $$
declare
  firma constant text := 'app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text, '
    'text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, '
    'text, text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, '
    'uuid, uuid, boolean, text, text, text[], boolean)';
  def text := pg_get_functiondef(firma::regprocedure);
  nueva text := def;
  cambios constant text[][] := array[
    array[$v$p_corregir_nombre boolean DEFAULT false)$v$,
          $v$p_corregir_nombre boolean DEFAULT false, p_cama_propia boolean DEFAULT false)$v$],
    array[$v$  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, via_ingreso,$v$,
          $v$  -- De otro servicio con cama nueva de Ortopedia (0558): la cama es propia (censo_cama).
  if coalesce(p_cama_propia, false) then
    if p_via_ingreso <> 'otro_servicio' then
      raise exception 'La cama propia solo aplica al ingreso de otro servicio' using errcode = '22023';
    end if;
    if nullif(trim(p_cama), '') is null then
      raise exception 'Elige su cama de Ortopedia o deja la suya' using errcode = '22023';
    end if;
  end if;
  perform set_config('app.ingreso_cama_propia', case when coalesce(p_cama_propia, false) then 'on' else '' end, true);
  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, via_ingreso,$v$],
    array[$v$  returning * into v_e;

  if v_cx.id is not null then$v$,
          $v$  returning * into v_e;
  perform set_config('app.ingreso_cama_propia', '', true);

  if v_cx.id is not null then$v$]];
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.fn_ingresar_paciente cambió: revisa «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute 'drop function ' || firma;
  execute nueva;
end $$;

revoke all on function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text,
  text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text,
  text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid,
  uuid, boolean, text, text, text[], boolean, boolean) from public, anon;
grant execute on function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text,
  text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text,
  text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid,
  uuid, boolean, text, text, text[], boolean, boolean) to authenticated;
