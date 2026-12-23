-- 1261 · Quirófano: al cerrar una cirugía de consulta externa «con ingreso», el paciente entra solo a
-- la bitácora de Piso (docs/especificacion/quirofano-dia.md §3 bis; Ángel, 23-dic).
--
-- Todo pasa en la transacción del cierre (si el teléfono pierde la red no queda una cirugía cerrada
-- sin ingreso) y con las funciones vigentes de Piso, sin tocarlas: app.fn_ingresar_paciente,
-- app.fn_espera_cama, app.fn_preparar_estudio_de_imagen y app.fn_salida_operado. Aquí solo se decide
-- si va, con qué datos, y se liga.
--
--  · interna: entra por «consulta externa», desde que salió de quirófano, sin protocolo, en espera de
--    cama en Recuperación, en evolución por vigilancia posquirúrgica (o prealta). Crónicas, alergias,
--    anticoagulante, imagen de la lesión y el lado (si falta) quedan por completar en Piso. Las
--    alergias que el paciente ya tiene en su ficha no se preguntan: contestar las reemplazaría.
--  · casa: no genera ingreso.
--  · defuncion: entra y egresa por defunción en el mismo acto, sin esperar cama ni dejar pendientes.
--  · Un problema del ingreso nunca impide cerrar: la cirugía queda cerrada y dice «Falta ingresarlo»
--    (cirugias.ingreso_resultado), con reintento (app.fn_destino_tras_cirugia).
--
-- Candados: el ingreso de Piso toma primero al paciente y después la cirugía. El cierre de consulta
-- externa sigue ese mismo orden (app.quirofano_tomar_externa) para que no se crucen.
--
-- Varias unidades: el servicio y la unidad salen de la sesión; todo id se busca dentro de ellos.

-- ── Piezas internas (sin permiso para nadie) ──────────────────────────────────────────────────
-- LA REGLA DEL TRATANTE (Ángel, 22-dic), sola aquí: quien solicitó la cirugía, si puede ser tratante;
-- si no, quien operó, si puede serlo; si ninguno, nulo: entra igual, con el tratante por elegir. Nunca
-- quien llenó el cierre. Quién puede ser tratante lo dice Piso (app.medico_tratante_valido).
create function app.tratante_tras_cirugia(c public.cirugias) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when app.medico_tratante_valido(c.solicitante_id, c.servicio_id) then c.solicitante_id
    when app.medico_tratante_valido(c.cirujano_id, c.servicio_id) then c.cirujano_id end
$$;

-- El internamiento vivo del paciente en ESTE servicio, si es el de esta cirugía: entró antes de
-- operarse, o a más tardar un día después (un residente lo ingresó a mano al subir a piso).
create function app.estancia_para_ligar(c public.cirugias, p_salida timestamptz) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.id from public.estancias e
   where c.origen = 'externa' and e.paciente_id = c.paciente_id and e.servicio_id = c.servicio_id
     and e.unidad_id = c.unidad_id and e.egreso_en is null and e.invalidada_en is null
     and e.ingreso_en <= p_salida + interval '24 hours'
$$;

-- ¿Piso aceptaría este complemento? De 3 a 300 letras y distinto del nombre oficial (la regla de
-- app.exigir_complemento, sin lanzar). Las solicitudes viejas pueden no cumplirla.
create function app.complemento_sirve_para_ingresar(p_texto text, p_cie10 text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select length(v) between 3 and 300
     and app.complemento_limpio(v, array(select x from public.cat_diagnosticos d, unnest(array[d.descripcion, d.descripcion_oficial]) x
                                          where d.cie10 = p_cie10)) is not null
    from (select regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g') as v) t
$$;

-- Lo que impide crear el ingreso, revisado antes de intentarlo; nulo = se puede.
create function app.impedimento_de_ingreso(c public.cirugias, p_ingreso timestamptz, p_complemento text default null) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when exists (select from public.estancias e where e.paciente_id = c.paciente_id and e.egreso_en is null
                    and e.servicio_id <> c.servicio_id) then 'otro_servicio'
    when exists (select from public.estancias e where e.paciente_id = c.paciente_id and e.egreso_en is null)
      then 'ya_internado'
    when exists (select from public.estancias e
                  where e.paciente_id = c.paciente_id and e.servicio_id = c.servicio_id
                    and e.invalidada_en is null and e.egreso_en > p_ingreso) then 'egreso_posterior'
    when c.diagnostico_cie10 is null then 'falta_dato'
    -- Nunca se recorta ni se inventa: se pide a mano.
    when not app.complemento_sirve_para_ingresar(coalesce(p_complemento, c.diagnostico_texto), c.diagnostico_cie10)
      then 'falta_complemento' end
$$;

-- Toma los candados de una cirugía de consulta externa sin internamiento, en el orden de Piso: su
-- internamiento vivo si lo hay; si no, el paciente.
create function app.quirofano_tomar_externa(p_cirugia uuid, p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_paciente uuid;
begin
  select x.paciente_id into v_paciente from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = p_servicio and x.origen = 'externa' and x.estancia_id is null;
  if v_paciente is null then
    return;
  end if;
  perform from public.estancias e
    where e.paciente_id = v_paciente and e.servicio_id = p_servicio and e.egreso_en is null for update;
  if not found then
    perform from public.pacientes p where p.id = v_paciente for update;
  end if;
end $$;

-- Crea el ingreso de una cirugía ya cerrada y lo deja como lo espera Piso. Devuelve la cirugía con su
-- ingreso_resultado. No lanza por un problema del ingreso: lo deja dicho.
-- `p_tratante` solo vale si la regla queda vacía. `p_complemento` es el que se escribe a mano cuando el
-- de la solicitud no sirve: va al ingreso; el de la cirugía se queda como lo escribió el médico.
create function app.ingreso_tras_cirugia(c public.cirugias, p_tratante uuid default null, p_complemento text default null)
returns public.cirugias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  pa public.pacientes;
  e public.estancias;
  r jsonb;
  v_muere boolean := c.destino_tras_cirugia = 'defuncion';
  v_ingreso timestamptz := least(c.salida_quirofano, c.defuncion_en, now());
  v_resultado text;
  v_tratante uuid := coalesce(app.tratante_tras_cirugia(c), p_tratante);
  v_admite boolean;
  v_edad integer;
  v_vez integer;
  v_clave uuid;
  v_falla text := 'error';
begin
  v_resultado := app.impedimento_de_ingreso(c, v_ingreso, p_complemento);
  if v_resultado is null then
    select * into pa from public.pacientes x where x.id = c.paciente_id and x.unidad_id = c.unidad_id;
    v_admite := exists (select from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10 and d.admite_lado);
    -- La edad que escribió el médico en la solicitud, si no hay fecha de nacimiento.
    v_edad := app.quirofano_edad(c.paciente_id, app.fecha_local(v_ingreso, app.zona_horaria_unidad(c.unidad_id)),
                                 (select s.edad from public.solicitudes_externa s
                                   where s.cirugia_id = c.id and s.servicio_id = c.servicio_id
                                   order by s.declarado_en desc limit 1));
    -- La clave es de la cirugía Y de la vez: tras anular un cierre, el siguiente es otro ingreso.
    select count(*) into v_vez from public.estancias x
     where x.ingreso_de_cirugia_id = c.id and x.servicio_id = c.servicio_id;
    v_clave := md5('ingreso_tras_cirugia:' || c.id || ':' || v_vez)::uuid;
    begin
      -- Sin tratante: la marca le dice a Piso que lo deje vacío EN ESTE ingreso (lleva su clave) en vez
      -- de poner a quien captura. Vive solo en esta transacción y se borra al volver; ningún cliente
      -- puede ponerla (set_config no está expuesto). Piso la leerá en app.fn_ingresar_paciente.
      perform set_config('app.ingreso_sin_tratante', case when v_tratante is null then v_clave::text else '' end, true);
      r := app.fn_ingresar_paciente(
        p_clave_idempotencia => v_clave,
        p_nombre_completo => pa.nombre_completo,
        p_via_ingreso => 'consulta_externa',
        p_nss => pa.nss,
        p_agregado => pa.agregado,
        p_diagnostico_cie10 => c.diagnostico_cie10,
        p_diagnostico_texto => coalesce(p_complemento, c.diagnostico_texto),
        p_edad_al_ingreso => v_edad,
        p_ingreso_en => v_ingreso,
        p_medico_tratante_id => v_tratante,
        -- Sin lado, Piso no deja ingresar: entra con «no aplica» y enseguida queda en blanco (abajo),
        -- que con este diagnóstico quiere decir «falta». Nunca se adivina.
        p_lado => case when v_admite then coalesce(c.lado, 'no_aplica') end,
        p_requiere_protocolo => false,
        p_tratamiento_requerido => 'Posoperado',
        -- Las alergias viven en la ficha del paciente y contestarlas las REEMPLAZA (0310): si ya hay, o
        -- ya consta que no tiene, no se preguntan. Crónicas y anticoagulante son de cada internamiento:
        -- este nace en blanco y contestarlas no pisa nada.
        p_sin_contestar => case when v_muere then '{}'::text[]
                                else array_remove(array['cronicas', case when cardinality(pa.alergias) = 0 and not pa.sin_alergias_conocidas
                                                                         then 'alergias' end, 'anticoagulante'], null) end);
      perform set_config('app.ingreso_sin_tratante', '', true);
      if v_tratante is null and r ->> 'resultado' = 'creada' and r ->> 'medico_tratante_id' is not null then
        -- Mientras Piso no lea la marca, pone a quien cierra si es médico de base: ese ingreso no vale.
        v_falla := 'falta_tratante';
        raise exception 'Falta elegir al médico tratante' using errcode = 'P0001';
      end if;
      if r ->> 'resultado' = 'repetida' then
        -- Esa clave ya se usó: no es «ya internado». No se adivina de quién es: se dice y se reintenta.
        raise exception 'La clave de este ingreso ya se había usado' using errcode = 'P0001';
      elsif r ->> 'resultado' <> 'creada' then
        -- Se internó entretanto: se queda con su ingreso y su tratante, sin tocarle nada.
        v_resultado := 'ya_internado';
      elsif (r ->> 'paciente_id')::uuid <> c.paciente_id then
        raise exception 'El ingreso encontró a otro paciente con esa afiliación' using errcode = 'P0001';
      else
        update public.estancias x
           set ingreso_de_cirugia_id = c.id,
               lado = case when v_admite then c.lado else x.lado end
         where x.id = (r ->> 'estancia_id')::uuid and x.servicio_id = c.servicio_id
        returning * into e;
        if v_muere then
          -- Entra y egresa a la misma hora: su espera de cama queda en cero y nada nace pendiente.
          update public.estancias x set egreso_en = v_ingreso, egreso_tipo = 'defuncion'
           where x.id = e.id returning * into e;
          update public.cirugias set estancia_id = e.id where id = c.id;
        else
          update public.cirugias set estancia_id = e.id where id = c.id;  -- nace la Rx de control (0139)
          perform app.fn_espera_cama(e.id, null, null, false, 'recuperacion');
          perform app.fn_preparar_estudio_de_imagen('rx_lesion', e.id, null);
          if c.sangrado_ml > 100 then
            insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
            values (e.unidad_id, e.servicio_id, e.id, 'hb_posquirurgica', 'regla', 'hbc_' || replace(c.id::text, '-', ''),
                    jsonb_build_object('cirugia_id', c.id, 'sangrado_ml', c.sangrado_ml))
            on conflict do nothing;
          end if;
          perform app.fn_salida_operado(e.id, coalesce(c.ingreso_sale, 'en_evolucion'),
            case when coalesce(c.ingreso_sale, 'en_evolucion') = 'en_evolucion' then 'Vigilancia posquirúrgica' end, c.id);
        end if;
        select * into e from public.estancias x where x.id = e.id;
        v_resultado := 'creado';
      end if;
    exception
      when deadlock_detected or serialization_failure or query_canceled then
        raise;  -- se reintenta el envío completo, con su misma clave
      when others then
        perform set_config('app.ingreso_sin_tratante', '', true);
        if v_falla = 'error' then
          raise warning 'Ingreso tras la cirugía %: % (%)', c.id, sqlerrm, sqlstate;
        end if;
        e := null;
        v_resultado := v_falla;
    end;
  end if;
  update public.cirugias
     set ingreso_resultado = v_resultado, ingreso_version = e.version
   where id = c.id and servicio_id = c.servicio_id
  returning * into c;
  return c;
end $$;

-- «Nadie lo ha tocado»: sin cama ni ningún dato, pendiente, estudio o nota posterior al ingreso.
-- Devuelve lo que ya se hizo ('cama', 'datos') o nulo. Haber visto un pendiente no cuenta.
create function app.ingreso_tocado(e public.estancias, c public.cirugias) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when e.cama is not null or e.cama_ajena
         or exists (select from public.esperas_de_cama x where x.estancia_id = e.id
                       and x.cierre is not null and x.cierre <> 'egreso') then 'cama'
    -- Cualquier cambio de la estancia (diagnóstico, tratante, estado, egreso) mueve su versión.
    when e.version is distinct from c.ingreso_version
      or exists (select from public.pendientes x where x.estancia_id = e.id
                    and (x.estado <> 'abierto' or x.origen <> 'regla' or x.datos ?| array['sin_estudio', 'en_espera']))
      or (select count(*) from public.salidas_operado x where x.estancia_id = e.id) > 1
      or exists (select from public.pendiente_actualizaciones x where x.estancia_id = e.id)
      or exists (select from public.pendiente_asignaciones x where x.estancia_id = e.id)
      or exists (select from public.pendiente_prioridades x where x.estancia_id = e.id)
      or exists (select from public.pendiente_solicitudes x where x.estancia_id = e.id)
      or exists (select from public.pendiente_tomas x where x.estancia_id = e.id)
      or exists (select from public.laboratorios x where x.estancia_id = e.id)
      or exists (select from public.laboratorios_personalizados x where x.estancia_id = e.id)
      or exists (select from public.adjuntos x where x.estancia_id = e.id)
      or exists (select from public.salidas_de_unidad x where x.estancia_id = e.id)
      or exists (select from public.manejos_conjuntos x where x.estancia_id = e.id)
      or exists (select from public.entrega_vigilar x where x.estancia_id = e.id)
      or exists (select from public.formatos_emitidos x where x.estancia_id = e.id)
      or exists (select from public.cirugias x where x.estancia_id = e.id and x.id <> c.id) then 'datos' end
$$;

-- Retira el ingreso que nació de un cierre y nadie ha tocado (como app.fn_anular_ingreso, sin su
-- plazo de 15 minutos: aquí la condición es que esté intacto). Suelta la cirugía.
create function app.retirar_ingreso_de_cirugia(e public.estancias, c public.cirugias, p_motivo text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tocado text := app.ingreso_tocado(e, c);
begin
  if v_tocado is not null then
    raise exception '%', case v_tocado
        when 'cama' then 'Piso ya le puso cama a este ingreso'
        else 'Piso ya trabajó en este ingreso' end
        || ': primero el jefe lo retira por error en Piso'
      using errcode = 'P0001', hint = 'ingreso_tocado';
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Ingreso anulado'
   where estancia_id = e.id and servicio_id = e.servicio_id and estado = 'abierto';
  update public.cirugias set estancia_id = null where id = c.id and servicio_id = c.servicio_id;
  update public.estancias
     set egreso_en = coalesce(egreso_en, greatest(now(), ingreso_en)), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'anulado', invalidada_motivo = left(btrim(p_motivo), 300),
         invalidada_por = app.personal_actual()
   where id = e.id and servicio_id = e.servicio_id;
end $$;

revoke all on function app.tratante_tras_cirugia(public.cirugias) from public, anon, authenticated, service_role;
revoke all on function app.estancia_para_ligar(public.cirugias, timestamptz) from public, anon, authenticated, service_role;
revoke all on function app.impedimento_de_ingreso(public.cirugias, timestamptz, text) from public, anon, authenticated, service_role;
revoke all on function app.complemento_sirve_para_ingresar(text, text) from public, anon, authenticated, service_role;
revoke all on function app.quirofano_tomar_externa(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.ingreso_tras_cirugia(public.cirugias, uuid, text) from public, anon, authenticated, service_role;
revoke all on function app.ingreso_tocado(public.estancias, public.cirugias) from public, anon, authenticated, service_role;
revoke all on function app.retirar_ingreso_de_cirugia(public.estancias, public.cirugias, text) from public, anon, authenticated, service_role;

-- ── Cambiar a dónde fue, ya cerrada (y reintentar el ingreso) ─────────────────────────────────
-- «Se quedó internado» y «Falta ingresarlo» → interna; «No se quedó, se fue a casa» → casa, solo si
-- nadie tocó el ingreso y lo pide quien lo hizo (quien cerró) o el jefe, como en Piso.
create function app.fn_destino_tras_cirugia(p_cirugia uuid, p_destino text, p_tratante uuid default null,
                                            p_complemento text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  e public.estancias;
  v_complemento text := nullif(regexp_replace(btrim(coalesce(p_complemento, '')), '\s+', ' ', 'g'), '');
begin
  if p_destino is null or p_destino not in ('interna', 'casa', 'defuncion') then
    raise exception 'Di a dónde va el paciente' using errcode = '22023', hint = 'destino';
  end if;
  if p_tratante is not null and not app.medico_tratante_valido(p_tratante, v_servicio) then
    raise exception 'El médico tratante debe ser médico de base activo del servicio' using errcode = '22023', hint = 'tratante';
  end if;
  -- Candados en el orden de Piso: internamiento o paciente, y al final la cirugía.
  select x.* into e from public.estancias x join public.cirugias y on y.estancia_id = x.id
   where y.id = p_cirugia and y.servicio_id = v_servicio and x.servicio_id = v_servicio for update of x;
  perform app.quirofano_tomar_externa(p_cirugia, v_servicio);
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'realizada' or c.origen <> 'externa' or c.ingreso_resultado is not distinct from 'ligado'
     or (c.destino_tras_cirugia is null and c.estancia_id is not null) then
    raise exception 'Esta cirugía no decide un ingreso' using errcode = 'P0001', hint = 'estado';
  end if;
  if c.estancia_id is distinct from e.id then
    raise exception 'La cirugía cambió mientras tanto; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  -- El ingreso que Piso ya retiró por error no cuenta.
  if e.invalidada_en is not null then
    update public.cirugias set estancia_id = null, ingreso_resultado = 'retirado', ingreso_version = null
     where id = c.id returning * into c;
    e := null;
  end if;
  if e.id is not null and p_destino = c.destino_tras_cirugia then
    return jsonb_build_object('cirugia_id', c.id, 'destino', c.destino_tras_cirugia, 'ingreso', c.ingreso_resultado,
                              'estancia_id', c.estancia_id, 'repetido', true);
  end if;
  if (p_destino = 'defuncion') <> (c.destino_tras_cirugia is not distinct from 'defuncion') then
    raise exception 'La defunción se registra al cerrar; si fue un error, el jefe anula el cierre'
      using errcode = 'P0001', hint = 'defuncion';
  end if;

  if p_destino = 'casa' then
    if e.id is not null then
      if not coalesce(app.puede_anular_ingreso(e), false) then
        raise exception 'Solo quien cerró la cirugía o el jefe puede retirar su ingreso'
          using errcode = 'P0001', hint = 'ingreso_ajeno';
      end if;
      perform app.retirar_ingreso_de_cirugia(e, c, 'Se fue a casa después de su cirugía');
    end if;
    update public.cirugias
       set destino_tras_cirugia = 'casa', ingreso_sale = null, ingreso_version = null,
           ingreso_resultado = case when e.id is not null then 'retirado' end
     where id = c.id returning * into c;
  else
    update public.cirugias
       set destino_tras_cirugia = p_destino,
           ingreso_sale = case when p_destino = 'interna' then coalesce(ingreso_sale, 'en_evolucion') end
     where id = c.id returning * into c;
    if v_complemento is not null then
      perform app.exigir_complemento(v_complemento, 'cie10', c.diagnostico_cie10, 'complemento');
    end if;
    c := app.ingreso_tras_cirugia(c, p_tratante, v_complemento);
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'destino', c.destino_tras_cirugia, 'ingreso', c.ingreso_resultado,
                            'estancia_id', c.estancia_id, 'repetido', false);
end $$;
revoke all on function app.fn_destino_tras_cirugia(uuid, text, uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_destino_tras_cirugia(uuid, text, uuid, text) to authenticated;
