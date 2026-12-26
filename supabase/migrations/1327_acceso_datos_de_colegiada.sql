-- 1327 · Acceso: «Cambiar datos» de alguien de la colegiada sigue la regla «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza app.fn_cambiar_datos_colegiada (0810) y conserva sus
-- permisos y todo lo demás: la llama el moderador, lo que viene nulo no cambia y '' quita el servicio de origen.
--  · p_visto: {"nombre", "grupo", "servicio_origen"}, lo que decía al abrir, al menos de lo que se cambia. Cada uno es
--    un dato aparte. Sin p_visto (así la llama app.fn_guardar_persona_colegiada) queda lo último.
--  · p_clave: repetir el mismo envío no guarda otra vez.
--  · Si ya está como se quiere, no escribe ni anota otro cambio.
--
-- El moderador puede no tener sesión de captura (app.guardado_ambito es para jefatura y equipos). Las funciones autor_*
-- aplican la misma regla de 1309 a quien la función que llama YA comprobó: la unidad, el servicio del interruptor y el de
-- las claves son los de esa persona, como en 1321. También las usa el teléfono (1329).
-- Varias unidades: la unidad sale de la sesión; «quién» solo busca en la bitácora de esa unidad.

-- Cómo se nombra a quien hizo un cambio, igual que app.guardado_quien.
create function app.autor_quien(p_autor public.personal, p_personal uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('nombre', p.nombre_completo, 'tipo', p.tipo, 'grado', r.grado, 'tu', p.id = p_autor.id)
    from public.personal p
    left join public.residentes r on r.personal_id = p.id
   where p.id = p_personal and p.unidad_id = p_autor.unidad_id
$$;

-- El último cambio de unas columnas según la bitácora: {por, en}. Sin persona declarada, es la cuenta que lo guardó.
create function app.autor_ultimo_cambio(p_autor public.personal, p_tabla text, p_registro uuid, p_columnas text[])
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select jsonb_build_object('en', c.ocurrido_en, 'por', app.autor_quien(p_autor,
              coalesce(c.personal_declarado_id,
                       (select p.id from public.personal p
                         where p.auth_user_id = c.sesion_id and p.unidad_id = p_autor.unidad_id))))
       from auditoria.cambios c
      where c.tabla = p_tabla and c.registro_id = p_registro and c.unidad_id = p_autor.unidad_id
        and c.campos && p_columnas
      order by c.ocurrido_en desc, c.id desc
      limit 1),
    '{"por": null, "en": null}')
$$;

-- La regla de app.revisar_guardado: contesta «guardar» o «igual», o rechaza con PT409 y la pista dato_cambio.
-- p_donde: por cada dato, {"tabla", "columnas"} donde se guarda, o {"por", "en"} si no está en la bitácora.
-- p_mostrar: lo que se enseña en lugar de lo que hay, si el valor no debe ir entero en el aviso.
create function app.autor_revisar(
  p_autor public.personal, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_donde jsonb,
  p_mostrar jsonb default '{}')
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_falta text;
  v_choque text[];
  v_datos jsonb;
begin
  if p_visto is null then
    return 'guardar';
  end if;
  select string_agg(k, ', ' order by k) into v_falta
    from jsonb_object_keys(p_nuevo) k where not (p_visto ? k and p_ahora ? k);
  if v_falta is not null then
    raise exception 'Falta lo que se vio de: %', v_falta using errcode = '22023', hint = 'falta_visto';
  end if;
  if not coalesce((select g.activo from public.proteccion_guardados g
                    where g.servicio_id = p_autor.servicio_id and g.modulo = 'acceso'), false) then
    return 'guardar';
  end if;
  select array_agg(k order by k) into v_choque
    from jsonb_object_keys(p_nuevo) k where p_ahora -> k <> p_visto -> k and p_ahora -> k <> p_nuevo -> k;
  if v_choque is not null then
    select jsonb_agg(jsonb_build_object('dato', d, 'ahora', coalesce(p_mostrar -> d, p_ahora -> d))
                     || case when p_donde -> d ? 'tabla'
                             then app.autor_ultimo_cambio(p_autor, p_donde -> d ->> 'tabla', p_registro,
                                    array(select jsonb_array_elements_text(p_donde -> d -> 'columnas')))
                             else p_donde -> d end
                     order by d)
      into v_datos from unnest(v_choque) d;
    raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
      using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', v_datos)::text;
  end if;
  if not exists (select from jsonb_object_keys(p_nuevo) k where p_ahora -> k <> p_nuevo -> k) then
    return 'igual';
  end if;
  return 'guardar';
end $$;

-- Como app.guardado_repetido: null si es nuevo; lo que se contestó la primera vez, si ya se recibió.
create function app.autor_repetido(p_autor public.personal, p_clave uuid, p_operacion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r privado.guardados_recibidos;
  v_huella bytea := sha256(convert_to(p_clave::text || p_datos::text, 'UTF8'));
begin
  if p_clave is null then
    return null;
  end if;
  insert into privado.guardados_recibidos (unidad_id, servicio_id, clave, personal_id, operacion, huella)
  values (p_autor.unidad_id, p_autor.servicio_id, p_clave, p_autor.id, p_operacion, v_huella)
  on conflict (servicio_id, clave) do nothing;
  if found then
    return null;
  end if;
  select * into r from privado.guardados_recibidos g
   where g.servicio_id = p_autor.servicio_id and g.clave = p_clave;
  if r.personal_id <> p_autor.id or r.operacion <> p_operacion or r.huella <> v_huella then
    raise exception 'Esa clave ya se usó con otros datos' using errcode = '22023', hint = 'clave_usada';
  end if;
  return coalesce(r.resultado, '{}');
end $$;

-- Como app.guardado_listo: lo que se contestará si se repite.
create function app.autor_listo(p_autor public.personal, p_clave uuid, p_resultado jsonb) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update privado.guardados_recibidos g set resultado = p_resultado
   where g.servicio_id = p_autor.servicio_id and g.clave = p_clave
$$;

revoke all on function app.autor_quien(public.personal, uuid),
  app.autor_ultimo_cambio(public.personal, text, uuid, text[]),
  app.autor_revisar(public.personal, uuid, jsonb, jsonb, jsonb, jsonb, jsonb),
  app.autor_repetido(public.personal, uuid, text, jsonb), app.autor_listo(public.personal, uuid, jsonb)
  from public, anon, authenticated, service_role;

drop function app.fn_cambiar_datos_colegiada(uuid, text, text, text);
create function app.fn_cambiar_datos_colegiada(
  p_persona uuid, p_nombre text, p_grupo text, p_servicio_origen_nombre text,
  p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  p public.personal;
  c public.colegiada_miembros;
  v_nombre text := btrim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_origen text := btrim(regexp_replace(p_servicio_origen_nombre, '\s+', ' ', 'g'));
  v_nuevo jsonb;
  v_que text;
begin
  if app.autor_repetido(m, p_clave, 'datos_colegiada', jsonb_build_object('persona', p_persona, 'nombre', v_nombre,
       'grupo', p_grupo, 'servicio_origen', v_origen, 'visto', p_visto)) is not null then
    return;
  end if;
  p := app.persona_de_la_colegiada(p_persona, m.unidad_id);
  if p.id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = '42501';
  end if;
  if (v_nombre is not null and length(v_nombre) not between 3 and 200)
     or (p_grupo is not null and p_grupo not in ('colegiada_medico', 'colegiada_asistente'))
     or length(v_origen) > 120 then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into c from public.colegiada_miembros x
   where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id for update;
  -- Solo lo que se cambia.
  v_nuevo := case when v_nombre is not null then jsonb_build_object('nombre', v_nombre) else '{}' end
          || case when p_grupo is not null then jsonb_build_object('grupo', p_grupo) else '{}' end
          || case when v_origen is not null then jsonb_build_object('servicio_origen', nullif(v_origen, '')) else '{}' end;
  v_que := app.autor_revisar(m, p.id, p_visto,
    jsonb_build_object('nombre', p.nombre_completo, 'grupo', p.tipo, 'servicio_origen', c.servicio_origen_nombre), v_nuevo,
    '{"nombre": {"tabla": "public.personal", "columnas": ["nombre_completo"]},
      "grupo": {"tabla": "public.personal", "columnas": ["tipo"]},
      "servicio_origen": {"tabla": "public.colegiada_miembros", "columnas": ["servicio_origen_nombre"]}}');
  if v_que = 'guardar' then
    update public.personal x
       set nombre_completo = coalesce(v_nombre, x.nombre_completo),
           tipo = coalesce(p_grupo::public.tipo_personal, x.tipo)
     where x.id = p.id
       and (x.nombre_completo is distinct from coalesce(v_nombre, x.nombre_completo)
            or x.tipo is distinct from coalesce(p_grupo::public.tipo_personal, x.tipo));
    update public.colegiada_miembros x
       set servicio_origen_nombre = case when v_origen is null then x.servicio_origen_nombre else nullif(v_origen, '') end,
           actualizado_en = now()
     where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id;
    perform app.registrar_evento_acceso(p.servicio_id, 'colegiada_cambio', p.id, null,
      concat_ws(' · ', case when v_nombre is not null then 'nombre' end, p_grupo,
                case when v_origen is not null then 'servicio de origen' end),
      auth.uid());
  end if;
  perform app.autor_listo(m, p_clave, '{}');
end $$;

comment on function app.fn_cambiar_datos_colegiada(uuid, text, text, text, jsonb, uuid) is
  'guardado: compara con lo que vio la persona (p_visto) en app.autor_revisar, que también sirve al moderador sin jefatura';
revoke all on function app.fn_cambiar_datos_colegiada(uuid, text, text, text, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_datos_colegiada(uuid, text, text, text, jsonb, uuid) to authenticated;
