-- 1405 · Acceso: lo que faltaba antes de encender la protección de guardados.
--
--  A. app.fn_configurar_servicio: camas censables, horario de atención de la jefatura y umbrales, con la regla «esto es
--     lo que vi». Cada dato se compara solo: lo que otra persona haya cambiado en lo demás no estorba.
--  B. app.fn_turno_jefe lleva clave: repetir el mismo envío contesta el mismo turno.
--  C. Las llaves a una persona o a un código incluyen el servicio; donde quien firma puede ser de otro servicio del
--     hospital, la unidad.
--  D. app.fn_guardias_iniciar, al repetir: cada guardia con otro nombre, con quien se lo cambió.
--  E. app.fn_guardar_dias, al repetir: si ya no está ninguno de los días que quedaron, choca, aunque no los mandara ella.
--
-- Varias unidades: la unidad y el servicio salen de la sesión.

-- ── A. Configuración del servicio ───────────────────────────────────────────────────────────────
-- p_nuevo, solo lo que se toca:
--   camas                     entero de 1 a 999, o null (sin configurar)
--   dias, abre, cierra, cupo  el horario de atención; los cuatro en null lo apagan, y para encenderlo van los cuatro
--   <umbral>                  un umbral numérico que ya exista en la configuración
-- p_visto: lo mismo, como se veía al abrir. Contesta {igual, antes}: `antes` es lo que este guardado reemplazó, para
-- «Deshacer».
-- Con el módulo apagado tampoco se pisa lo que otra persona puso en ese dato: se rechaza sin el detalle (PT409 con la
-- pista conflicto_version), como cuando se comparaba la versión de la fila. Igual si, con lo que cambió otra persona, el
-- horario ya no se sostiene (cierra antes de abrir, o lo apagaron).
create function app.fn_configurar_servicio(p_nuevo jsonb, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_horario constant text[] := '{dias,abre,cierra,cupo}';
  v_previo jsonb;
  c public.configuracion_servicio;
  v_ahora jsonb;
  v_columnas jsonb;
  v_antes jsonb;
  v_mio jsonb;
  v_turnos jsonb;
  v_umbrales jsonb;
  v_igual boolean;
begin
  if jsonb_typeof(p_nuevo) is distinct from 'object' or p_nuevo = '{}'
     or (p_visto is not null and jsonb_typeof(p_visto) <> 'object') then
    raise exception 'Falta lo que se quiere guardar' using errcode = '22023';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'configuracion', jsonb_build_object('nuevo', p_nuevo, 'visto', p_visto));
  select * into c from public.configuracion_servicio x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_object_agg(u.key, u.value), '{}') into v_ahora
    from jsonb_each(c.umbrales) u where jsonb_typeof(u.value) = 'number';
  v_ahora := v_ahora || jsonb_build_object('camas', c.camas_censables,
    'dias', c.turnos_atencion -> 'dias', 'abre', c.turnos_atencion -> 'abre',
    'cierra', c.turnos_atencion -> 'cierra', 'cupo', c.turnos_atencion -> 'cupo');
  if exists (select from jsonb_object_keys(p_nuevo) k where not v_ahora ? k) then
    raise exception 'Ese dato no se cambia aquí' using errcode = '22023';
  end if;
  select jsonb_object_agg(k, v_ahora -> k),
         jsonb_object_agg(k, jsonb_build_array(case when k = 'camas' then 'camas_censables'
           when k = any (v_horario) then 'turnos_atencion.' || k else 'umbrales.' || k end)),
         jsonb_object_agg(k, p_nuevo -> k) filter (where k = any (v_horario)),
         jsonb_object_agg(k, p_nuevo -> k) filter (where k <> 'camas' and k <> all (v_horario))
    into v_antes, v_columnas, v_mio, v_umbrales
    from jsonb_object_keys(p_nuevo) k;

  if v_previo is not null then
    perform app.revisar_repetido('public.configuracion_servicio', j.servicio_id, v_ahora, p_nuevo, v_columnas);
    return v_previo;
  end if;

  -- Lo que manda, por sí solo.
  if (p_nuevo ? 'camas' and p_nuevo -> 'camas' <> 'null'
      and (jsonb_typeof(p_nuevo -> 'camas') <> 'number' or p_nuevo ->> 'camas' !~ '^[1-9][0-9]{0,2}$'))
     or exists (select from jsonb_each(v_umbrales) u where jsonb_typeof(u.value) <> 'number')
     or (v_mio <> '{"dias": null, "abre": null, "cierra": null, "cupo": null}'
         and not app.turnos_atencion_validos('{"dias": [1], "abre": "00:00", "cierra": "24:00", "cupo": 1}' || v_mio)) then
    raise exception 'Valor no válido' using errcode = '22023';
  end if;

  perform app.revisar_guardado('acceso', 'public.configuracion_servicio', j.servicio_id, p_visto, v_ahora, p_nuevo,
                               v_columnas);
  v_igual := v_antes = p_nuevo;
  if not v_igual then
    v_turnos := c.turnos_atencion;
    if v_mio is not null then
      v_turnos := jsonb_strip_nulls(c.turnos_atencion || v_mio);
    end if;
    if not app.turnos_atencion_validos(v_turnos)
       or (not app.guardados_protegidos('acceso')
           and exists (select from jsonb_object_keys(p_nuevo) k
                        where p_visto -> k <> v_ahora -> k and p_nuevo -> k <> v_ahora -> k)) then
      raise exception 'Alguien lo cambió mientras lo veías' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    update public.configuracion_servicio x
       set camas_censables = case when p_nuevo ? 'camas' then (p_nuevo ->> 'camas')::integer else x.camas_censables end,
           turnos_atencion = v_turnos,
           umbrales = x.umbrales || coalesce(v_umbrales, '{}')
     where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('igual', v_igual, 'antes', v_antes));
end $$;
revoke all on function app.fn_configurar_servicio(jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_configurar_servicio(jsonb, jsonb, uuid) to authenticated;

-- ── B. Turno fuera de cupo ──────────────────────────────────────────────────────────────────────
-- Sin clave, como antes. Repetido, el mismo turno, aunque ya lo hayan llamado o cerrado.
drop function app.fn_turno_jefe(text, public.motivo_turno, text, text);
create function app.fn_turno_jefe(
  p_nombre text, p_motivo public.motivo_turno, p_nss text default null, p_curp text default null, p_clave uuid default null)
returns public.turnos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb;
  t public.turnos;
begin
  v_previo := app.guardado_repetido(p_clave, 'turno_jefe', jsonb_build_object(
    'nombre', p_nombre, 'motivo', p_motivo, 'nss', p_nss, 'curp', p_curp));
  if v_previo is not null then
    select * into t from public.turnos x
     where x.id = (v_previo ->> 'id')::uuid and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
    return t;
  end if;
  t := app.tomar_turno(j.servicio_id, p_nss, p_curp, p_nombre, p_motivo, 'jefe', true);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', t.id));
  return t;
end $$;
comment on function app.fn_turno_jefe(text, public.motivo_turno, text, text, uuid) is
  'guardado: solo agrega un turno; p_clave evita darlo dos veces';
revoke all on function app.fn_turno_jefe(text, public.motivo_turno, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_turno_jefe(text, public.motivo_turno, text, text, uuid) to authenticated;

-- ── C. Llaves con su servicio o su unidad ───────────────────────────────────────────────────────
-- Con el servicio, donde todo es del mismo: el último del rol de tratantes, el código que se envió, y quien dio de alta
-- al proveedor o cambió el enlace de invitación, que es la jefatura de ese servicio.
-- Con la unidad, donde firma o aparece alguien de otro servicio del hospital: quien modera la colegiada da códigos,
-- teléfonos y altas, y resuelve solicitudes; la persona de la colegiada nace en el servicio anfitrión aunque la solicitud
-- sea de otro; y los avisos de acceso de un servicio pueden nombrar a alguien de otro.
alter table public.personal add constraint personal_id_unidad_unico unique (id, unidad_id);
alter table privado.codigos_acceso add constraint codigos_acceso_id_servicio_unico unique (id, servicio_id);

do $$
declare
  l record;
begin
  for l in select * from (values
      ('public.rol_tratante', 'ultimo_personal_id', 'public.personal', 'servicio_id', ''),
      ('public.proveedores_miembros', 'creado_por', 'public.personal', 'servicio_id', ''),
      ('privado.invitaciones_registro', 'creado_por', 'public.personal', 'servicio_id', ''),
      -- Como las otras llaves de esa tabla, sigue a la persona si cambia de servicio.
      ('public.envios_codigo', 'codigo_id', 'privado.codigos_acceso', 'servicio_id', ' on update cascade'),
      ('public.envios_codigo', 'pedido_por', 'public.personal', 'unidad_id', ''),
      ('public.eventos_acceso', 'personal_id', 'public.personal', 'unidad_id', ''),
      ('privado.codigos_acceso', 'creado_por', 'public.personal', 'unidad_id', ''),
      ('privado.telefonos_personal', 'actualizado_por', 'public.personal', 'unidad_id', ''),
      ('public.colegiada_miembros', 'creado_por', 'public.personal', 'unidad_id', ''),
      ('public.moderadores_colegiada', 'nombrado_por', 'public.personal', 'unidad_id', ''),
      ('public.moderadores_colegiada', 'anulado_por', 'public.personal', 'unidad_id', ''),
      ('privado.solicitudes_acceso', 'personal_id', 'public.personal', 'unidad_id', ''),
      ('privado.solicitudes_acceso', 'resuelta_por', 'public.personal', 'unidad_id', '')
    ) v(tabla, columna, padre, con, extra)
  loop
    execute format('alter table %s add constraint %I foreign key (%I, %I) references %s (id, %I)%s not valid',
      l.tabla, split_part(l.tabla, '.', 2) || '_' || l.columna || '_' || l.con || '_fkey', l.columna, l.con, l.padre, l.con,
      l.extra);
    execute format('alter table %s validate constraint %I', l.tabla,
      split_part(l.tabla, '.', 2) || '_' || l.columna || '_' || l.con || '_fkey');
    execute format('alter table %s drop constraint %I', l.tabla, split_part(l.tabla, '.', 2) || '_' || l.columna || '_fkey');
  end loop;
end $$;

-- ── D. Guardias, primera vez: al repetir, un cambio por cada guardia con otro nombre ───────────────
-- Conserva parámetros, permisos y comentario.
create or replace function app.fn_guardias_iniciar(nombres text[], p_visto jsonb default null, p_clave uuid default null)
returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_ahora text[];
  v_nuevas text[];
  v_orden uuid[] := '{}';
  v_id uuid;
  v_nombre text;
  v_nombres jsonb;
  v_mismas boolean;
  v_hoy date := app.dia_de_guardia(now());
begin
  if cardinality(nombres) is null or cardinality(nombres) not between 1 and 12 then
    raise exception 'De 1 a 12 guardias' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardias_iniciar',
                                      jsonb_build_object('nombres', nombres, 'visto', p_visto));
  perform app.apartar_guardias();
  v_rot := app.rotacion_vigente(v_servicio);
  v_ahora := array(select g.nombre from unnest(v_rot.orden) with ordinality o(id, i)
                     join public.guardias g on g.id = o.id and g.servicio_id = v_servicio order by o.i);
  v_nuevas := array(select btrim(x) from unnest(nombres) with ordinality n(x, i) order by i);
  if v_repetido is not null then
    -- Las que ya existían conservan sus mayúsculas.
    if lower(v_ahora::text) <> lower(v_nuevas::text) then
      -- Las que ella puso y ahora se llaman de otra manera, cada una con quien le cambió el nombre.
      select jsonb_agg(jsonb_build_object('dato', 'nombre', 'ahora', g.nombre)
               || app.guardado_ultimo_cambio('public.guardias', g.id, '{nombre}') order by o.i),
             (array_agg(g.id order by o.i))[1]
        into v_nombres, v_id
        from jsonb_array_elements_text(v_repetido -> 'ids') with ordinality o(id, i)
        join public.guardias g on g.id = o.id::uuid and g.servicio_id = v_servicio
       where lower(g.nombre) <> lower(v_nuevas[o.i]);
      v_mismas := to_jsonb(v_rot.orden) = v_repetido -> 'ids';
      if v_mismas and jsonb_array_length(v_nombres) = 1 then
        -- Son las mismas y en su orden: «quién» es quien le cambió el nombre.
        perform app.revisar_repetido('public.guardias', v_id, jsonb_build_object('guardias', v_ahora),
          jsonb_build_object('guardias', v_nuevas), '{"guardias": ["nombre"]}');
      elsif v_nombres is not null then
        -- Varios cambios, y pudieron ser de varias personas: primero cómo quedaron, con quien movió la rotación si alguien
        -- la movió, y luego cada nombre con quien lo puso.
        raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
          using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', jsonb_build_array(
            jsonb_build_object('dato', 'guardias', 'ahora', v_ahora)
              || case when v_mismas then '{"por": null, "en": null}'
                      else app.guardado_ultimo_cambio('public.guardia_rotaciones', v_rot.id, '{orden}') end)
            || v_nombres)::text;
      end if;
      perform app.revisar_repetido('public.guardia_rotaciones', v_rot.id, jsonb_build_object('guardias', v_ahora),
        jsonb_build_object('guardias', v_nuevas), '{"guardias": ["orden"]}');
    end if;
    return array(select jsonb_array_elements_text(v_repetido -> 'ids'))::uuid[];
  end if;
  if app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id, p_visto,
       jsonb_build_object('guardias', v_ahora), jsonb_build_object('guardias', v_nuevas),
       '{"guardias": ["orden"]}') = 'igual' then
    v_orden := v_rot.orden;
  else
    foreach v_nombre in array nombres loop
      select g.id into v_id from public.guardias g
       where g.servicio_id = v_servicio and lower(g.nombre) = lower(btrim(v_nombre));
      if v_id is null then
        insert into public.guardias (unidad_id, servicio_id, nombre)
        values (app.unidad_id(), v_servicio, btrim(v_nombre)) returning id into v_id;
      elsif not (select g.activa from public.guardias g where g.id = v_id and g.servicio_id = v_servicio) then
        update public.guardias g set activa = true where g.id = v_id and g.servicio_id = v_servicio;
      end if;
      v_orden := v_orden || v_id;
      v_id := null;
    end loop;
    if p_visto is not null and app.guardados_protegidos('acceso') then
      update public.guardias g set activa = false
       where g.servicio_id = v_servicio and g.activa and not g.id = any (v_orden);
    end if;
    perform app.guardar_rotacion(v_servicio, v_hoy, v_orden, v_hoy);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('ids', v_orden));
  return v_orden;
end $$;

-- ── E. Días: al repetir ──────────────────────────────────────────────────────────────────────────
-- Conserva parámetros, permisos y comentario.
create or replace function app.fn_guardar_dias(
  p_persona uuid, p_actividad public.actividad_semanal, p_dias integer[], p_visto jsonb default null,
  p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_dias integer[] := array(select distinct d from unnest(p_dias) d order by d);
  v_visto text[];
  v_antes integer[];
  v_previo jsonb;
  v_registro uuid;
begin
  if p_dias is null or p_actividad is null or exists (select from unnest(p_dias) d where d is null or d not between 1 and 7) then
    raise exception 'Días no válidos' using errcode = '22023';
  end if;
  if p_visto is not null then
    if jsonb_typeof(p_visto -> 'dias') is distinct from 'array' then
      raise exception 'Falta lo que se vio de: dias' using errcode = '22023', hint = 'falta_visto';
    end if;
    v_visto := array(select jsonb_array_elements_text(p_visto -> 'dias'));
  end if;
  v_previo := app.guardado_repetido(p_clave, 'dias', jsonb_build_object(
    'persona', p_persona, 'actividad', p_actividad, 'dias', v_dias, 'visto', p_visto));
  -- El renglón de la persona pone en fila a quienes cambian sus días a la vez.
  perform from public.personal p
   where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id for no key update;
  if not found then
    raise exception 'Esa persona no es del servicio' using errcode = 'P0002';
  end if;
  v_antes := array(select a.dia_semana from public.asignaciones_semanales a
                    where a.personal_id = p_persona and a.servicio_id = j.servicio_id and a.actividad = p_actividad
                      and a.anulado_en is null
                    order by a.dia_semana);
  if v_previo is not null then
    -- Cada día es un renglón: «quién» es quien movió el último.
    -- De lo que mandó cuenta lo que sí quedó: un día que otra persona ya había quitado no se perdió después. Y si de los
    -- que quedaron ya no está ninguno, se los cambiaron por completo, aunque no los mandara ella.
    if not (array(select d from unnest(v_dias) d where v_previo -> 'quedaron' @> to_jsonb(d)) <@ v_antes
         and (v_dias = '{}' or v_previo -> 'quedaron' = '[]'
              or array(select jsonb_array_elements_text(v_previo -> 'quedaron'))::integer[] && v_antes)
         and app.lista_como_quedo(v_visto, v_antes::text[], v_dias::text[],
         array(select jsonb_array_elements_text(v_previo -> 'quedaron')))) then
      select c.registro_id into v_registro
        from auditoria.cambios c
        join public.asignaciones_semanales a on a.id = c.registro_id and a.servicio_id = c.servicio_id
       where c.tabla = 'public.asignaciones_semanales' and c.unidad_id = j.unidad_id and c.campos && '{anulado_en}'
         and a.personal_id = p_persona and a.servicio_id = j.servicio_id and a.actividad = p_actividad
       order by c.id desc limit 1;
      perform app.repetido_se_retiro(true, 'public.asignaciones_semanales', v_registro, '{anulado_en}');
    end if;
    return v_previo;
  end if;
  v_dias := array(select d::integer from unnest(app.lista_protegida('acceso', v_visto, v_antes::text[], v_dias::text[])) d
                   order by d);
  update public.asignaciones_semanales a set anulado_en = now()
   where a.personal_id = p_persona and a.servicio_id = j.servicio_id and a.actividad = p_actividad and a.anulado_en is null
     and a.dia_semana <> all (v_dias);
  insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
  select j.unidad_id, j.servicio_id, p_persona, d, p_actividad from unnest(v_dias) d where d <> all (v_antes);
  return app.guardado_listo(p_clave, jsonb_build_object('anteriores', v_antes, 'quedaron', v_dias));
end $$;
