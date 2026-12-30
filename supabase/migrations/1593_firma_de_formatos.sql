-- 1593 · Piso: a nombre de quién sale cada formato (pedido 127 c). Necesita app.matricula_de (1480).
--   1. Una sola regla, app.firma_de_formato: el médico tratante; si hoy no está, su suplente; si no hay, el jefe.
--      Sin tratante, el médico que manda la consulta externa o el cirujano de la urgencia, con la misma regla.
--      La usan también el vale de Material y el paquete de urgencia de Quirófano: se llama, no se copia.
--   2. La hoja guarda ese nombre al emitirse y la reimpresión lo conserva.
-- Quien imprime no firma por imprimir: sigue en el pie de la hoja.

-- Quien lleva la jefatura hoy: su suplente vigente o el jefe. Estaba dentro de app.fn_datos_formato.
create function app.jefatura_de_hoy(p_servicio uuid, out persona uuid, out suplente boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date := app.hoy_del_servicio(p_servicio);
begin
  select s.personal_id into persona from public.suplencias_jefatura s
   where s.servicio_id = p_servicio and s.anulado_en is null and v_hoy between s.desde and s.hasta
   order by s.creado_en desc limit 1;
  suplente := persona is not null;
  if persona is null then
    select p.id into persona from public.personal p
     where p.servicio_id = p_servicio and p.tipo = 'jefe' and p.activo
     order by p.creado_en limit 1;
  end if;
end $$;

-- ¿Puede firmar ese día? Médico activo del servicio, sin ausencia y, si es suplente de fuera, dentro de sus fechas.
create function app.firma_ese_dia(p_servicio uuid, p_persona uuid, p_dia date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.personal p
                  where p.id = p_persona and p.servicio_id = p_servicio and p.activo and p.tipo in ('jefe', 'medico_base'))
     and not app.personal_ausente(p_persona, p_dia)
     and app.opera_ese_dia(p_servicio, p_persona, p_dia)
$$;

-- p_servicio lo da la función que la llama, ya sacado de la sesión. Con la estancia, con la cirugía o con las dos.
create function app.firma_de_formato(p_servicio uuid, p_estancia uuid, p_cirugia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date := app.hoy_del_servicio(p_servicio);
  v_estancia uuid := p_estancia;
  v_c public.cirugias;
  v_titular uuid;
  v_persona uuid;
  v_por text := 'titular';
  v_suplente boolean := false;
  v_datos jsonb;
begin
  if p_cirugia is not null then
    select * into v_c from public.cirugias c where c.id = p_cirugia and c.servicio_id = p_servicio;
    if v_c.id is null or v_c.estancia_id <> p_estancia then
      raise exception 'Cirugía no encontrada en este servicio' using errcode = 'P0002';
    end if;
    v_estancia := coalesce(p_estancia, v_c.estancia_id);
  end if;
  if v_estancia is null and p_cirugia is null then
    raise exception 'Falta el paciente' using errcode = '22023';
  end if;
  if v_estancia is not null then
    select e.medico_tratante_id into v_titular from public.estancias e
     where e.id = v_estancia and e.servicio_id = p_servicio;
    if not found then
      raise exception 'Paciente no encontrado en este servicio' using errcode = 'P0002';
    end if;
  end if;
  if v_titular is null then
    if v_c.id is null then
      -- La cirugía de ese internamiento: primero la que sigue viva y, si ya no hay, la última.
      select * into v_c from public.cirugias c
       where c.estancia_id = v_estancia and c.servicio_id = p_servicio and c.estado <> 'cancelada'
       order by (c.estado in ('en_cola', 'programada', 'suspendida')) desc, c.solicitada_en desc limit 1;
    end if;
    v_titular := case v_c.origen when 'externa' then v_c.solicitante_id when 'urgencia' then v_c.cirujano_id end;
  end if;

  if app.firma_ese_dia(p_servicio, v_titular, v_hoy) then
    v_persona := v_titular;
  else
    -- Una sola ausencia vigente a la vez (0016). También cuenta la de quien ya está de baja.
    select a.suplente_id into v_persona from public.ausentismos a
     where a.servicio_id = p_servicio and a.personal_id = v_titular and a.anulado_en is null
       and v_hoy between a.desde and a.hasta
       and app.firma_ese_dia(p_servicio, a.suplente_id, v_hoy);
    v_por := 'suplente';
  end if;
  if v_persona is null then
    select j.persona, j.suplente into v_persona, v_suplente from app.jefatura_de_hoy(p_servicio) j;
    v_por := 'jefe';
  end if;
  v_datos := app.persona_de_formato(v_persona, p_servicio);
  -- Nulo: el servicio no tiene quien firme; el renglón sale en blanco.
  return v_datos || jsonb_build_object('persona', v_persona, 'suplente', v_suplente, 'por', v_por,
                                       'falta_matricula', v_datos ->> 'matricula' is null);
end $$;
comment on function app.firma_de_formato(uuid, uuid, uuid) is
  'A nombre de quién sale un formato hoy: tratante (o quien manda la externa, o el cirujano de la urgencia), su suplente o el jefe. `suplente` es solo del de la jefatura. Interna: el servicio lo da quien la llama, desde la sesión.';

-- La matrícula, de cualquiera, la da app.matricula_de (1480).
create or replace function app.persona_de_formato(p_persona uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'nombre', p.nombre_completo,
           'matricula', app.matricula_de(p.id, p_servicio),
           'tipo', p.tipo,
           'grado', r.grado)
    from public.personal p
    left join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
   where p.id = p_persona and p.servicio_id = p_servicio
$$;

-- ── La primera impresión ───────────────────────────────────────────────────────
alter table public.formatos_emitidos add column firma jsonb check (jsonb_typeof(firma) = 'object');
comment on column public.formatos_emitidos.firma is
  'A nombre de quién salió (app.firma_de_formato). La reimpresión lleva la misma persona. Nulo: se emitió antes de guardarlo, o no había quien firmara.';

-- La firma con que se reimprime una hoja: la de la primera vez. Si entonces faltaba su matrícula y ya la tiene, sale la suya.
-- Una hoja de antes, sin firma guardada: la de su primera reimpresión que sí la tenga; si no hay, la de hoy.
create function app.firma_de_hoja(p_servicio uuid, p_hoja uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_original uuid;
  v_estancia uuid;
  v_firma jsonb;
  v_matricula text;
begin
  select coalesce(f.reimpresion_de, f.id), f.estancia_id into v_original, v_estancia
    from public.formatos_emitidos f where f.id = p_hoja and f.servicio_id = p_servicio;
  if v_original is null then
    raise exception 'Hoja no encontrada en este servicio' using errcode = 'P0002';
  end if;
  select f.firma into v_firma from public.formatos_emitidos f
   where f.servicio_id = p_servicio and v_original in (f.id, f.reimpresion_de) and f.firma is not null
   order by f.reimpresion_de is not null, f.emitido_en, f.id limit 1;
  if v_firma is null then
    return app.firma_de_formato(p_servicio, v_estancia, null);
  end if;
  if v_firma ->> 'matricula' is null then
    v_matricula := app.matricula_de((v_firma ->> 'persona')::uuid, p_servicio);
    if v_matricula is not null then
      v_firma := v_firma || jsonb_build_object('matricula', v_matricula, 'falta_matricula', false);
    end if;
  end if;
  return v_firma;
end $$;

-- Para la vista previa de una reimpresión: la misma que va a quedar.
create function app.fn_firma_de_hoja(p_formato_emitido uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return app.firma_de_hoja(v_servicio, p_formato_emitido);
end $$;

revoke all on function app.jefatura_de_hoy(uuid), app.firma_ese_dia(uuid, uuid, date),
  app.firma_de_formato(uuid, uuid, uuid), app.firma_de_hoja(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function app.fn_firma_de_hoja(uuid) from public, anon, service_role;
grant execute on function app.fn_firma_de_hoja(uuid) to authenticated;

-- ── Lo que ya existía, sobre su versión vigente ────────────────────────────────
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)',
     '     clave_idempotencia, emitido_por)',
     '     clave_idempotencia, emitido_por, firma)'),
    ('app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)',
     '          p_clave, v_persona)',
     '          p_clave, v_persona, app.firma_de_formato(v_servicio, p_estancia, null))'),
    ('app.fn_reimprimir_formato(uuid, uuid)',
     '     clave_idempotencia, emitido_por)',
     '     clave_idempotencia, emitido_por, firma)'),
    -- Dos reimpresiones a la vez de una hoja sin firma guardan la misma: una espera a la otra.
    ('app.fn_reimprimir_formato(uuid, uuid)',
     '  insert into public.formatos_emitidos
',
     '  perform pg_advisory_xact_lock(hashtextextended(''formatos_firma:'' || coalesce(v_orig.reimpresion_de, v_orig.id)::text, 0));
  insert into public.formatos_emitidos
'),
    ('app.fn_reimprimir_formato(uuid, uuid)',
     'p_clave, v_persona)',
     'p_clave, v_persona,
          app.firma_de_hoja(v_servicio, v_orig.id))'),
    ('app.fn_datos_formato(uuid)',
     '  select s.personal_id into v_jefe from public.suplencias_jefatura s
   where s.servicio_id = v_servicio and s.anulado_en is null and v_hoy between s.desde and s.hasta
   order by s.creado_en desc limit 1;
  v_suplente := v_jefe is not null;
  if v_jefe is null then
    select p.id into v_jefe from public.personal p
     where p.servicio_id = v_servicio and p.tipo = ''jefe'' and p.activo
     order by p.creado_en limit 1;
  end if;
',
     '  select j.persona, j.suplente into v_jefe, v_suplente from app.jefatura_de_hoy(v_servicio) j;
'),
    ('app.fn_datos_formato(uuid)',
     '    ''quien'', case when app.personal_actual() is null then null',
     '    ''firma'', app.firma_de_formato(v_servicio, v_e.id, null),
    ''quien'', case when app.personal_actual() is null then null')) z (funcion, antes, despues)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '% ya no es la que se esperaba: %', c.funcion, c.antes;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;
