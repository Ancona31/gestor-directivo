-- 1357 · Material: proveedores y contratos usan la regla de los guardados (docs/propuestas/fase-1-guardados.md §3).
--
-- Qué se perdía o se rechazaba de más:
--  · app.fn_anotar_extension_contrato: repetirla por mala señal sumaba el dinero dos veces.
--  · app.fn_poner_precio_contrato: el precio de otro volvía atrás.
--  · app.fn_guardar_empresa_proveedora: el teléfono de uno se borraba al guardar el contacto de otro.
--  · app.fn_guardar_contrato_material y app.fn_mover_clave_contrato: la versión es de la fila entera; mover una clave
--    hacía fallar la partida.
--  · Ligar una persona con una empresa: quedaba el último, sin aviso. app.fn_ligar_proveedor_material (nueva) revisa y
--    luego llama a app.fn_cambiar_datos_proveedor, de Acceso, que no cambia.
--
-- Parámetros nuevos, opcionales y al final: p_visto (lo que se vio al abrir) y p_clave (contra repetidos).
--  · Con el módulo encendido y lo visto, manda el dato y no la versión de la fila.
--  · Sin lo visto (pantalla vieja) o con el módulo apagado, se guarda como antes, con la versión.
--  · La clave vale siempre: repetir contesta lo mismo sin guardar otra vez, y solo si sigue lo que esa persona dejó. Si alguien lo
--    cambió entretanto no dice «guardado»: encendido y con lo visto choca, dato por dato; apagado o sin lo visto se rechaza
--    como una versión vieja (conflicto_version), porque la versión ya no es la que dejó. Donde no hay versión, se compara el dato.
--  · La extensión nunca suma dos veces. Repetirla contesta lo mismo mientras siga anotada, aunque cambien otras cosas del
--    contrato; si otra persona ya la quitó, se rechaza y no se vuelve a anotar sola.
--
-- Al final, lo mismo para los tres guardados de la 1341, que apagados también contestaban «guardado» al repetir.
--
-- Varias unidades: el servicio sale de la sesión (app.exigir_jefatura_de_material) y cada renglón se busca y se aparta
-- dentro de él antes de llamar a la regla.

-- ── Piezas internas ─────────────────────────────────────────────────────────────────────────────
-- De lo que manda la pantalla, solo lo que la persona cambió respecto a lo que vio.
create function app.datos_tocados(p_visto jsonb, p_datos jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(d.key, d.value), '{}')
    from jsonb_each(p_datos) d where d.value is distinct from p_visto -> d.key
$$;

-- El contrato, apartado. Con la regla encendida no se exige la versión de la fila: se compara dato por dato.
create function app.contrato_apartado(j public.personal, p_id uuid, p_version integer, p_por_dato boolean)
returns public.contratos_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_version integer := p_version;
begin
  if p_por_dato then
    select x.version into v_version from public.contratos_material x
     where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
       for update;
  end if;
  return app.contrato_para_cambiar(j, p_id, v_version);
end $$;

-- Ya se había guardado y se manda otra vez: solo comprueba que siga lo que dejó. No escribe nada.
create function app.material_revisar_repetido(
  p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_columnas jsonb default '{}') returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.revisar_guardado('material', p_tabla, p_registro, p_visto || p_nuevo, p_ahora, p_nuevo, p_columnas);
end $$;

revoke all on function app.datos_tocados(jsonb, jsonb), app.material_revisar_repetido(text, uuid, jsonb, jsonb, jsonb, jsonb),
  app.contrato_apartado(public.personal, uuid, integer, boolean) from public, anon, authenticated, service_role;

-- Cambian los parámetros: la firma vieja se quita para que no queden dos.
drop function app.fn_anotar_extension_contrato(uuid, date, numeric, text);
drop function app.fn_poner_precio_contrato(uuid, numeric, integer);
drop function app.fn_guardar_empresa_proveedora(uuid, text, text, text, text, integer);
drop function app.fn_guardar_contrato_material(uuid, text, integer, date, date, text, numeric, numeric, integer);
drop function app.fn_mover_clave_contrato(uuid, uuid, integer);

-- ── 1. Extensión ────────────────────────────────────────────────────────────────────────────────
create function app.fn_anotar_extension_contrato(
  p_contrato uuid, p_desde date, p_monto numeric, p_nota text, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  c public.contratos_material;
  v_nota text := app.renglon_de_texto(p_nota);
  v_id uuid;
  r jsonb;
begin
  select * into c from public.contratos_material x
   where x.id = p_contrato and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if c.id is null then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'extension_contrato', jsonb_build_object(
    'contrato', c.id, 'desde', p_desde, 'monto', p_monto, 'nota', v_nota));
  if r is not null then
    -- No hay nada visto que comparar: si otra persona ya la quitó, repetir no la anotó.
    if not exists (
         select from public.contrato_extensiones x
          where x.id = (r ->> 'id')::uuid and x.servicio_id = j.servicio_id and x.activo) then
      if app.guardados_protegidos('material') then
        perform app.guardado_choque('dato_cambio', 'public.contrato_extensiones', (r ->> 'id')::uuid, '{extension}',
                                    '{"extension": null}', '{"extension": ["activo"]}');
      end if;
      raise exception 'Alguien quitó esta extensión' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return (r ->> 'id')::uuid;
  end if;
  if p_desde is null or p_desde < c.vigente_desde then
    raise exception 'La extensión empieza dentro o después del contrato' using errcode = '22023';
  end if;
  if p_monto is not null and (p_monto <= 0 or p_monto >= 1e12) then
    raise exception 'El dinero autorizado no es válido' using errcode = '22023';
  end if;
  if length(v_nota) > 200 then
    raise exception 'La nota lleva hasta 200 letras' using errcode = '22023';
  end if;
  insert into public.contrato_extensiones (unidad_id, servicio_id, contrato_id, desde, monto, nota,
                                           creado_por, actualizado_por)
  values (j.unidad_id, j.servicio_id, c.id, p_desde, round(p_monto, 2), v_nota, j.id, j.id)
  returning id into v_id;
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;
comment on function app.fn_anotar_extension_contrato(uuid, date, numeric, text, uuid) is
  'guardado: solo agrega un renglón; repetirlo con la misma clave no lo duplica';

-- ── 2. Precio ───────────────────────────────────────────────────────────────────────────────────
create function app.fn_poner_precio_contrato(
  p_fila uuid, p_precio numeric, p_version integer, p_visto jsonb default null, p_clave uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  k public.contrato_claves;
  v_por_dato boolean := p_visto is not null and app.guardados_protegidos('material');
  v_precio numeric := round(p_precio, 2);
  v_version integer;
  r jsonb;
begin
  if p_precio is not null and (p_precio < 0 or p_precio >= 1e12) then
    raise exception 'El precio no es válido' using errcode = '22023';
  end if;
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo
     for update;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'precio_contrato',
                             jsonb_build_object('fila', k.id, 'precio', v_precio, 'visto', p_visto));
  -- Repetido, la versión que vale es la que dejó.
  if not v_por_dato and k.version is distinct from coalesce((r ->> 'version')::integer, p_version) then
    raise exception 'Alguien cambió este precio' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if r is not null then
    if v_por_dato then
      perform app.material_revisar_repetido(
        'public.contrato_claves', k.id, p_visto, jsonb_build_object('precio', k.precio_unitario),
        jsonb_build_object('precio', v_precio), '{"precio": ["precio_unitario"]}');
    end if;
    return (r ->> 'version')::integer;
  end if;
  v_version := k.version;
  if app.revisar_guardado('material', 'public.contrato_claves', k.id, p_visto,
                          jsonb_build_object('precio', k.precio_unitario), jsonb_build_object('precio', v_precio),
                          '{"precio": ["precio_unitario"]}') = 'guardar'
     and k.precio_unitario is distinct from v_precio then
    update public.contrato_claves x set precio_unitario = v_precio, actualizado_por = j.id
     where x.id = k.id
    returning x.version into v_version;
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;

-- ── 3. Empresa, y qué persona entra por ella ────────────────────────────────────────────────────
create function app.fn_guardar_empresa_proveedora(
  p_id uuid, p_nombre text, p_contacto text, p_telefono text, p_correo text, p_version integer,
  p_visto jsonb default null, p_clave uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  e public.empresas_proveedoras;
  v_por_dato boolean := p_visto is not null and app.guardados_protegidos('material');
  v_datos jsonb := jsonb_build_object(
    'nombre', app.renglon_de_texto(p_nombre), 'contacto', app.renglon_de_texto(p_contacto),
    'telefono', app.renglon_de_texto(p_telefono), 'correo', app.renglon_de_texto(p_correo));
  v_ahora jsonb;
  v_nuevo jsonb;
  v_version integer;
  r jsonb;
begin
  if p_id is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into e from public.empresas_proveedoras x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for update;
  if e.id is null then
    raise exception 'Ese proveedor no es de tu servicio' using errcode = '42501';
  end if;
  v_ahora := jsonb_build_object('nombre', e.nombre, 'contacto', e.contacto, 'telefono', e.telefono,
                                'correo', e.correo);
  v_nuevo := case when v_por_dato then app.datos_tocados(p_visto, v_datos) else v_datos end;
  r := app.guardado_repetido(p_clave, 'empresa_proveedora',
                             jsonb_build_object('id', e.id, 'datos', v_datos, 'visto', p_visto));
  if r is not null then
    if v_por_dato then
      perform app.material_revisar_repetido('public.empresas_proveedoras', e.id, p_visto, v_ahora, v_nuevo);
    elsif e.version is distinct from (r ->> 'version')::integer then
      raise exception 'Alguien cambió este proveedor' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return (r ->> 'version')::integer;
  end if;
  if app.revisar_guardado('material', 'public.empresas_proveedoras', e.id, p_visto, v_ahora, v_nuevo) = 'guardar' then
    -- Lo que no tocó se queda como está ahora.
    v_datos := v_ahora || v_nuevo;
    perform app.guardar_empresa_material(
      j, e.id, v_datos ->> 'nombre', v_datos ->> 'contacto', v_datos ->> 'telefono', v_datos ->> 'correo',
      case when v_por_dato then e.version else p_version end);
  end if;
  select x.version into v_version from public.empresas_proveedoras x
   where x.id = e.id and x.servicio_id = j.servicio_id;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;

-- p_empresa nula: deja de estar ligada. Lo visto: {"empresa": id o null}.
create function app.fn_ligar_proveedor_material(
  p_persona uuid, p_empresa uuid, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  -- Aparta a la persona en el mismo orden que Acceso.
  p public.personal := app.proveedor_del_servicio(p_persona, j.servicio_id, j.unidad_id);
  v_ahora uuid;
begin
  if p.id is null then
    raise exception 'Proveedor no disponible en este servicio' using errcode = '42501';
  end if;
  select m.referencia_externa into v_ahora from public.proveedores_miembros m
   where m.personal_id = p.id and m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id
     for update;
  if p_empresa is not null and not exists (
       select from public.empresas_proveedoras x
        where x.id = p_empresa and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id) then
    raise exception 'Ese proveedor no es de tu servicio' using errcode = '42501';
  end if;
  if app.guardado_repetido(p_clave, 'ligar_proveedor',
                           jsonb_build_object('persona', p.id, 'empresa', p_empresa, 'visto', p_visto)) is not null then
    if p_visto is not null and app.guardados_protegidos('material') then
      perform app.material_revisar_repetido(
        'public.proveedores_miembros', p.id, p_visto, jsonb_build_object('empresa', v_ahora),
        jsonb_build_object('empresa', p_empresa), '{"empresa": ["referencia_externa"]}');
    elsif v_ahora is distinct from p_empresa then  -- no tiene versión: se compara el dato
      raise exception 'Alguien cambió la empresa de esta persona' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return;
  end if;
  if app.revisar_guardado('material', 'public.proveedores_miembros', p.id, p_visto,
                          jsonb_build_object('empresa', v_ahora), jsonb_build_object('empresa', p_empresa),
                          '{"empresa": ["referencia_externa"]}') = 'guardar' then
    perform app.fn_cambiar_datos_proveedor(p.id, null, null, coalesce(p_empresa::text, ''));
  end if;
  perform app.guardado_listo(p_clave, '{}');
end $$;

-- ── 4. Datos del contrato y mover una clave ─────────────────────────────────────────────────────
create function app.fn_guardar_contrato_material(
  p_id uuid, p_numero text, p_anio integer, p_desde date, p_hasta date, p_partida text, p_monto_minimo numeric,
  p_monto_maximo numeric, p_version integer, p_visto jsonb default null, p_clave uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_por_dato boolean := p_visto is not null and app.guardados_protegidos('material');
  c public.contratos_material;
  v_datos jsonb := jsonb_build_object(
    'numero', app.renglon_de_texto(p_numero), 'anio', p_anio, 'vigente_desde', p_desde, 'vigente_hasta', p_hasta,
    'partida', app.renglon_de_texto(p_partida), 'monto_minimo', round(p_monto_minimo, 2),
    'monto_maximo', round(p_monto_maximo, 2));
  v_ahora jsonb;
  v_nuevo jsonb;
  -- Lo que queda: lo que tocó, y lo demás como está ahora.
  f record;
  v record;
  ch record;
  v_version integer;
  r jsonb;
begin
  if not exists (select from public.contratos_material x
                  where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo) then
    raise exception 'Ese contrato no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'contrato_material',
                             jsonb_build_object('id', p_id, 'datos', v_datos, 'visto', p_visto));
  -- Repetido, la versión que vale es la que dejó.
  c := app.contrato_apartado(j, p_id, coalesce((r ->> 'version')::integer, p_version), v_por_dato);
  v_ahora := jsonb_build_object(
    'numero', c.numero, 'anio', c.anio, 'vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta,
    'partida', c.partida, 'monto_minimo', c.monto_minimo, 'monto_maximo', c.monto_maximo);
  v_nuevo := case when v_por_dato then app.datos_tocados(p_visto, v_datos) else v_datos end;
  if r is not null then
    if v_por_dato then
      perform app.material_revisar_repetido('public.contratos_material', c.id, p_visto, v_ahora, v_nuevo);
    end if;
    return (r ->> 'version')::integer;
  end if;
  if app.revisar_guardado('material', 'public.contratos_material', c.id, p_visto, v_ahora, v_nuevo) = 'igual' then
    perform app.guardado_listo(p_clave, jsonb_build_object('version', c.version));
    return c.version;
  end if;
  select * into f from jsonb_to_record(v_ahora || v_nuevo) as x(
    numero text, anio integer, vigente_desde date, vigente_hasta date, partida text, monto_minimo numeric,
    monto_maximo numeric);
  select * into v from app.validar_contrato_material(j.servicio_id, c.id, f.numero, f.anio, f.vigente_desde,
                                                     f.vigente_hasta, f.partida, f.monto_minimo, f.monto_maximo);
  -- Con la vigencia nueva, ¿algo de este contrato chocaría con otro?
  select ch0.* into ch
    from app.choques_contrato_material(
           j.servicio_id, j.unidad_id, c.id, f.vigente_desde, f.vigente_hasta,
           coalesce((select array_agg(g.nombre_comparable) from public.contrato_grupos g
                      where g.servicio_id = j.servicio_id and g.contrato_id = c.id and g.activo
                        and (g.pasa_en is null or g.pasa_en > f.vigente_desde)), '{}'),
           coalesce((select array_agg(k.clave) from public.contrato_claves k
                      join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = j.servicio_id
                      where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo
                        and least(coalesce(g.pasa_en, 'infinity'), coalesce(k.pasa_en, 'infinity')) > f.vigente_desde),
                    '{}')) ch0
   where ch0.otro_desde < least(f.vigente_hasta + 1, coalesce((
           select least(coalesce(g.pasa_en, 'infinity'), coalesce(k.pasa_en, 'infinity'))
             from public.contrato_claves k
             join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = j.servicio_id
            where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.clave = ch0.clave), 'infinity'))
   order by ch0.tipo desc, ch0.nombre
   limit 1;
  if found then
    raise exception 'Con esas fechas, % la traería también % (contrato %). Cambia las fechas',
      case ch.tipo when 'grupo' then format('el grupo «%s»', ch.nombre)
                   else format('la clave %s (%s)', ch.clave, ch.nombre) end,
      ch.empresa, ch.numero
      using errcode = '22023', hint = 'exclusividad';
  end if;
  begin
    update public.contratos_material x
       set numero = v.numero, anio = f.anio, vigente_desde = f.vigente_desde, vigente_hasta = f.vigente_hasta,
           partida = v.partida, monto_minimo = f.monto_minimo, monto_maximo = f.monto_maximo,
           actualizado_por = j.id
     where x.id = c.id
    returning x.version into v_version;
    perform app.recalcular_vigencias_contrato(c.id);
  exception
    when unique_violation then
      raise exception 'Ya hay un contrato con ese número' using errcode = '22023';
    when exclusion_violation then
      raise exception 'Con esas fechas, una clave o un grupo quedaría con dos proveedores a la vez. Cambia las fechas'
        using errcode = '22023', hint = 'exclusividad';
  end;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;

-- p_version: la del contrato. Lo visto: {"grupo": id del grupo donde estaba la clave}.
create function app.fn_mover_clave_contrato(
  p_fila uuid, p_grupo uuid, p_version integer, p_visto jsonb default null, p_clave uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_por_dato boolean := p_visto is not null and app.guardados_protegidos('material');
  k public.contrato_claves;
  c public.contratos_material;
  v_version integer;
  r jsonb;
begin
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'mover_clave_contrato',
                             jsonb_build_object('fila', k.id, 'grupo', p_grupo, 'visto', p_visto));
  -- Repetido, la versión que vale es la que dejó.
  c := app.contrato_apartado(j, k.contrato_id, coalesce((r ->> 'version')::integer, p_version), v_por_dato);
  -- Con el contrato ya apartado: mientras esperaba, otro pudo moverla o quitarla.
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.activo
     for update;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  if r is not null then
    if v_por_dato then
      perform app.material_revisar_repetido(
        'public.contrato_claves', k.id, p_visto, jsonb_build_object('grupo', k.grupo_id),
        jsonb_build_object('grupo', p_grupo), '{"grupo": ["grupo_id"]}');
    end if;
    return (r ->> 'version')::integer;
  end if;
  if not exists (select from public.contrato_grupos g
                  where g.id = p_grupo and g.servicio_id = j.servicio_id and g.contrato_id = c.id
                    and g.activo) then
    raise exception 'Ese grupo no es de este contrato' using errcode = '22023';
  end if;
  v_version := c.version;
  if app.revisar_guardado('material', 'public.contrato_claves', k.id, p_visto,
                          jsonb_build_object('grupo', k.grupo_id), jsonb_build_object('grupo', p_grupo),
                          '{"grupo": ["grupo_id"]}') = 'guardar'
     and p_grupo <> k.grupo_id then
    begin
      update public.contrato_claves x
         set grupo_id = p_grupo, actualizado_por = j.id,
             orden = (select coalesce(max(y.orden) + 1, 0) from public.contrato_claves y
                       where y.servicio_id = j.servicio_id and y.grupo_id = p_grupo)
       where x.id = k.id;
      perform app.recalcular_vigencias_contrato(c.id);
    exception when exclusion_violation then
      raise exception 'En ese grupo, la clave quedaría con dos proveedores a la vez'
        using errcode = '22023', hint = 'exclusividad';
    end;
    update public.contratos_material x set actualizado_por = j.id where x.id = c.id
    returning x.version into v_version;
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;

-- ── 5. Los de la 1341, al repetir apagado o sin lo visto ────────────────────────────────────────
-- Respuesta del proveedor, «¿requiere material?» y «No requiere» no tienen una versión que cuidar: se compara lo que dejó. Se
-- parte de la función vigente y solo cambia lo que contesta una clave ya recibida; permisos y comentarios se conservan.
do $$
declare
  def text;
  x record;
begin
  for x in
    select * from (values
      -- La respuesta del proveedor: sus claves y su nota.
      ('app.fn_responder_material(uuid, date, uuid[], uuid[], text, jsonb, uuid)'::regprocedure,
       $v$    if p_visto is not null and app.guardados_protegidos('material') then
      if array(select x from unnest(v_tengo || v_no) x order by x) <> v_mias then
        raise exception 'El pedido cambió: revísalo y vuelve a confirmar' using errcode = 'PT409', hint = 'conflicto_version';
      end if;
      perform app.material_respuesta_protegida(v.servicio, v_mias, v_tengo, v_nota, p_visto, true);
    end if;
$v$,
       $v$    if array(select x from unnest(v_tengo || v_no) x order by x) <> v_mias then
      raise exception 'El pedido cambió: revísalo y vuelve a confirmar' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    if p_visto is not null and app.guardados_protegidos('material') then
      perform app.material_respuesta_protegida(v.servicio, v_mias, v_tengo, v_nota, p_visto, true);
    elsif exists (select from public.solicitud_material_claves k
                   where k.id = any (v_mias) and k.servicio_id = v.servicio
                     and (k.estado <> case when k.id = any (v_tengo) then 'confirmada' else 'sin_existencia' end
                          or k.nota is distinct from v_nota)) then
      -- 1357: apagado, si ya no es lo que dejó tampoco se dice que se guardó.
      raise exception 'El pedido cambió: revísalo y vuelve a confirmar' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
$v$),
      -- Sí o No, y para el «No» también un pendiente de material que alguien abrió después.
      ('app.fn_contestar_material(uuid, boolean, text, jsonb, uuid)'::regprocedure,
       $v$    elsif v_protegido then
      perform app.material_repetir_no(v_servicio, e.id);
    end if;
    return v_ya;
$v$,
       $v$    elsif v_protegido then
      perform app.material_repetir_no(v_servicio, e.id);
    elsif e.requiere_material is distinct from p_requiere
       or not p_requiere and exists (
            select from public.pendientes x
              join privado.guardados_recibidos g on g.servicio_id = v_servicio and g.clave = p_clave
             where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis'
               and x.estado = 'abierto' and x.creado_en > g.creado_en) then
      -- 1357: apagado, si ya no es lo que dejó tampoco se dice que se guardó.
      raise exception 'Alguien cambió esta respuesta' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return v_ya;
$v$),
      -- «No requiere» desde la ficha: el estado en que quedó.
      ('app.fn_material_no_requiere(uuid, jsonb, uuid)'::regprocedure,
       $v$                  '{"requiere_material": true}', '{"requiere_material": false}');
      end if;
    end if;
    return v_ya;
$v$,
       $v$                  '{"requiere_material": true}', '{"requiere_material": false}');
      end if;
    elsif v_estado is distinct from v_ya ->> 'estado' or (d.e).requiere_material then
      -- 1357: apagado, si ya no es lo que dejó tampoco se dice que se guardó.
      raise exception 'Alguien cambió esta respuesta' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    return v_ya;
$v$)) v(f, antes, despues)
  loop
    def := pg_get_functiondef(x.f);
    if (length(def) - length(replace(def, x.antes, ''))) / length(x.antes) <> 1 then
      raise exception '% cambió: revisa 1357', x.f;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;

-- ── Permisos: los de antes ──────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'app.fn_anotar_extension_contrato(uuid, date, numeric, text, uuid)',
    'app.fn_poner_precio_contrato(uuid, numeric, integer, jsonb, uuid)',
    'app.fn_guardar_empresa_proveedora(uuid, text, text, text, text, integer, jsonb, uuid)',
    'app.fn_ligar_proveedor_material(uuid, uuid, jsonb, uuid)',
    'app.fn_guardar_contrato_material(uuid, text, integer, date, date, text, numeric, numeric, integer, jsonb, uuid)',
    'app.fn_mover_clave_contrato(uuid, uuid, integer, jsonb, uuid)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
