-- 1412 · Material: repetir «agregar» no dice «listo» si ya lo quitaron con fecha.
--
-- Quitar una clave de un contrato que ya empezó, o pasarla a otro proveedor, no la da de baja: le pone la fecha en que deja de estar
-- (`pasa_en`). `app.contrato_sigue_con` solo miraba `activo`, así que repetir «agregar contrato» o «agregar grupos» (se perdió la
-- respuesta) contestaba «listo» con la clave ya quitada. La sustituye `app.exigir_contrato_con`, que además dice quién la quitó y cuándo.
-- «Agregar grupos» por primera vez regresa la clave quitada, al grupo en que se pidió, y si algo no queda puesto lo dice. Con fecha futura sigue vigente: no choca. Encendido o apagado, igual.

create function app.exigir_contrato_con(p_servicio uuid, p_contrato uuid, p_grupos jsonb)
returns void
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  hoy date := app.hoy_del_servicio(p_servicio);
  grupos jsonb := coalesce(nullif(p_grupos, 'null'), '[]');
  v_faltan integer;
  -- El cambio más reciente de lo que falta: {por, en}.
  v_cambio jsonb;
begin
  with pedidos as (
    select app.nombre_material_comparable(app.renglon_de_texto(g ->> 'nombre')) as nombre, g -> 'claves' as claves
      from jsonb_array_elements(grupos) g
  ), puestas as (
    -- La clave, en cualquier grupo del contrato que siga vigente: pudieron moverla.
    select k.id, k.clave, k.activo and coalesce(k.pasa_en > hoy, true) as vigente,
           g.id as grupo, g.activo and coalesce(g.pasa_en > hoy, true) as grupo_vigente
      from public.contrato_claves k
      join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = k.servicio_id
     where k.contrato_id = p_contrato and k.servicio_id = p_servicio
  ), faltan as (
    select 'public.contratos_material' as tabla, c.id, '{activo,desactivado_en}'::text[] as columnas
      from (select p_contrato as id) x
      left join public.contratos_material c on c.id = x.id and c.servicio_id = p_servicio
     where (c.activo and c.desactivado_en is null) is not true
    union
    select 'public.contrato_grupos', g.id, '{activo,pasa_en}'
      from pedidos p
      left join public.contrato_grupos g
        on g.contrato_id = p_contrato and g.servicio_id = p_servicio and g.nombre_comparable = p.nombre
     where (g.activo and coalesce(g.pasa_en > hoy, true)) is not true
    union
    select case when p.vigente then 'public.contrato_grupos' else 'public.contrato_claves' end,
           case when p.vigente then p.grupo else p.id end, '{activo,pasa_en}'
      from pedidos d
     cross join jsonb_array_elements_text(coalesce(nullif(d.claves, 'null'), '[]')) k
      left join puestas p on p.clave = app.clave_material_canonica(k)
     where (p.vigente and p.grupo_vigente) is not true
  )
  select count(*), (array_agg(u.cambio order by (u.cambio ->> 'en')::timestamptz desc nulls last))[1]
    into v_faltan, v_cambio
    from faltan f
   cross join lateral (select app.guardado_ultimo_cambio(f.tabla, f.id, f.columnas) as cambio) u;
  if v_faltan > 0 then
    raise exception 'Alguien cambió este contrato'
      using errcode = 'PT409', hint = 'conflicto_version',
            detail = case when v_cambio ->> 'en' is null then '' else v_cambio::text end;
  end if;
end $$;
comment on function app.exigir_contrato_con(uuid, uuid, jsonb) is
  'Al repetir un «agregar»: rechaza (PT409, con quién y cuándo) si el contrato ya no trae hoy esos grupos y claves. pasa_en futura sigue vigente.';
revoke all on function app.exigir_contrato_con(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- Las dos que la usan: la versión de la 1387, solo cambia esa comprobación.
CREATE OR REPLACE FUNCTION app.fn_agregar_contrato_material(p_empresa uuid, p_proveedor jsonb, p_contrato jsonb, p_grupos jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS TABLE(empresa_id uuid, contrato_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_empresa uuid;
  v_contrato uuid;
  v_nombre text;
  v record;
  v_anio integer;
  v_desde date;
  v_hasta date;
  v_min numeric;
  v_max numeric;
  v_ya jsonb;
begin
  v_ya := app.guardado_repetido(p_clave, 'agregar_contrato_material',
            jsonb_build_object('empresa', p_empresa, 'proveedor', p_proveedor, 'contrato', p_contrato, 'grupos', p_grupos));
  if v_ya is not null then
    perform app.exigir_contrato_con(j.servicio_id, (v_ya ->> 'contrato_id')::uuid, p_grupos);
    return query select (v_ya ->> 'empresa_id')::uuid, (v_ya ->> 'contrato_id')::uuid;
    return;
  end if;
  if p_contrato is null or jsonb_typeof(p_contrato) <> 'object' then
    raise exception 'Datos del contrato inválidos' using errcode = '22023';
  end if;
  begin
    v_anio := (p_contrato ->> 'anio')::integer;
    v_desde := (p_contrato ->> 'vigente_desde')::date;
    v_hasta := (p_contrato ->> 'vigente_hasta')::date;
    v_min := (p_contrato ->> 'monto_minimo')::numeric;
    v_max := (p_contrato ->> 'monto_maximo')::numeric;
  exception when others then
    raise exception 'Datos del contrato inválidos' using errcode = '22023';
  end;

  if p_empresa is null then
    if p_proveedor is null or jsonb_typeof(p_proveedor) <> 'object' then
      raise exception 'Datos del proveedor inválidos' using errcode = '22023';
    end if;
    v_empresa := app.guardar_empresa_material(j, null, p_proveedor ->> 'nombre', p_proveedor ->> 'contacto',
                                              p_proveedor ->> 'telefono', p_proveedor ->> 'correo', null);
  else
    select x.id into v_empresa from public.empresas_proveedoras x
     where x.id = p_empresa and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       for update;
    if v_empresa is null then
      raise exception 'Ese proveedor no es de tu servicio' using errcode = '42501';
    end if;
  end if;

  select * into v from app.validar_contrato_material(v_servicio, null, p_contrato ->> 'numero', v_anio,
                                                     v_desde, v_hasta, p_contrato ->> 'partida',
                                                     v_min, v_max);
  begin
    insert into public.contratos_material (unidad_id, servicio_id, empresa_id, numero, anio,
                                           vigente_desde, vigente_hasta, partida, monto_minimo,
                                           monto_maximo, creado_por, actualizado_por)
    values (v_unidad, v_servicio, v_empresa, v.numero, v_anio, v_desde, v_hasta, v.partida, v_min,
            v_max, j.id, j.id)
    returning id into v_contrato;
  exception when unique_violation then
    raise exception 'Ya hay un contrato con ese número' using errcode = '22023';
  end;
  perform app.poner_grupos_contrato_material(j, v_contrato, coalesce(p_grupos, '[]'));
  perform app.guardado_listo(p_clave, jsonb_build_object('empresa_id', v_empresa, 'contrato_id', v_contrato));
  return query select v_empresa, v_contrato;
end $function$;

CREATE OR REPLACE FUNCTION app.fn_agregar_grupos_contrato(p_contrato uuid, p_grupos jsonb, p_version integer, p_clave uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material;
  v_version integer;
  v_ya jsonb;
  v_quitadas text[];
begin
  -- Antes que la versión: la primera vez ya la cambió.
  v_ya := app.guardado_repetido(p_clave, 'agregar_grupos_contrato', jsonb_build_object('contrato', p_contrato, 'grupos', p_grupos));
  if v_ya is not null then
    perform app.exigir_contrato_con(j.servicio_id, p_contrato, p_grupos);
    return (v_ya ->> 'version')::integer;
  end if;
  -- 1382: encendido, agregar no exige la versión de la fila.
  c := app.contrato_apartado(j, p_contrato, p_version, app.guardados_protegidos('material'));
  if p_grupos is null or jsonb_typeof(p_grupos) <> 'array' or jsonb_array_length(p_grupos) = 0 then
    raise exception 'Elige al menos un grupo' using errcode = '22023';
  end if;
  -- Antes de ponerlas: con «pasar a este proveedor», la línea de abajo ya les borra la fecha.
  v_quitadas := array(select k.clave from public.contrato_claves k
                       where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo
                         and k.pasa_en <= app.hoy_del_servicio(j.servicio_id));
  perform app.poner_grupos_contrato_material(j, c.id, p_grupos);
  -- La clave que ya se había quitado con fecha vuelve, y al grupo en que se pidió, como la dada de baja (1269): agregarla es a
  -- sabiendas. Si otro proveedor la trae en estas fechas, la línea de arriba ya lo rechazó o, con «pasar», se la quitó.
  perform set_config('app.material_accion', 'clave vuelta a poner', true);
  update public.contrato_claves k
     set pasa_en = null, actualizado_por = j.id, grupo_id = d.grupo,
         orden = case when k.grupo_id = d.grupo then k.orden else d.ultimo + d.lugar end
    from (select v.clave, v.grupo, row_number() over (partition by v.grupo order by v.lugar) as lugar,
                 (select coalesce(max(x.orden), -1) from public.contrato_claves x
                   where x.grupo_id = v.grupo and x.servicio_id = j.servicio_id) as ultimo
            from (select distinct on (app.clave_material_canonica(y.clave)) app.clave_material_canonica(y.clave) as clave,
                         q.id as grupo, z.n * 1000 + y.n as lugar
                    from jsonb_array_elements(p_grupos) with ordinality z (g, n)
                   cross join jsonb_array_elements_text(coalesce(nullif(z.g -> 'claves', 'null'), '[]')) with ordinality y (clave, n)
                    join public.contrato_grupos q on q.contrato_id = c.id and q.servicio_id = j.servicio_id
                     and q.nombre_comparable = app.nombre_material_comparable(app.renglon_de_texto(z.g ->> 'nombre'))
                   order by app.clave_material_canonica(y.clave), z.n, y.n) v) d
   where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.clave = d.clave and k.activo
     and k.clave = any (v_quitadas);
  if found then
    perform app.recalcular_vigencias_contrato(c.id);
  end if;
  perform set_config('app.material_accion', '', true);
  -- Un grupo que pasó a otro proveedor no vuelve así: se dice, en vez de contestar «listo».
  perform app.exigir_contrato_con(j.servicio_id, c.id, p_grupos);
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $function$;

drop function app.contrato_sigue_con(uuid, uuid, jsonb);

-- El verificador de guardados pide la razón en el comentario; la función no cambia.
comment on function app.fn_marcar_vale_impreso(uuid, uuid) is
  'El vale de material salió (1291): queda cuándo y quién en su pedido, y en la nota del pendiente de Piso. Se puede repetir. guardado: solo anota que se imprimió; no toca el pedido ni quita nada de otra persona.';
