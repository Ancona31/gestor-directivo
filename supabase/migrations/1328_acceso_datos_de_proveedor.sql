-- 1328 · Acceso: «Cambiar datos» de un proveedor sigue la regla «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza app.fn_cambiar_datos_proveedor (0819) y conserva sus permisos
-- y todo lo demás: la llama el jefe o su suplente, lo que viene nulo no cambia y una referencia '' deja la cuenta sin ligar.
--  · p_visto: {"nombre", "empresa": {"nombre", "referencia"}}, lo que decía al abrir, al menos de lo que se cambia. La
--    empresa y su liga son un solo dato: se eligen juntas. Sin p_visto (así la llama Material) queda lo último.
--  · p_clave: repetir el mismo envío no guarda otra vez.
--  · Si ya está como se quiere, no escribe ni anota otro cambio.
-- Varias unidades: la unidad y el servicio salen de la sesión.

drop function app.fn_cambiar_datos_proveedor(uuid, text, text, text);
create function app.fn_cambiar_datos_proveedor(
  p_persona uuid, p_nombre text, p_empresa_nombre text, p_referencia text,
  p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  p public.personal;
  m public.proveedores_miembros;
  v_nombre text := btrim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_empresa text := btrim(regexp_replace(p_empresa_nombre, '\s+', ' ', 'g'));
  v_ref text := btrim(p_referencia);
  v_que_nombre text;
  v_que_empresa text;
begin
  if app.guardado_repetido(p_clave, 'datos_proveedor', jsonb_build_object('persona', p_persona, 'nombre', v_nombre,
       'empresa', v_empresa, 'referencia', v_ref, 'visto', p_visto)) is not null then
    return;
  end if;
  p := app.proveedor_del_servicio(p_persona, j.servicio_id, j.unidad_id);
  if p.id is null then
    raise exception 'Proveedor no disponible en este servicio' using errcode = '42501';
  end if;
  if (v_nombre is not null and length(v_nombre) not between 3 and 200)
     or (v_empresa is not null and length(v_empresa) not between 1 and 120)
     or (v_ref is not null and v_ref <> ''
         and v_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into m from public.proveedores_miembros x
   where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id for update;
  -- Cada dato vive en su tabla: se revisan en dos pasos y, si uno choca, no se guarda nada.
  v_que_nombre := app.revisar_guardado('acceso', 'public.personal', p.id, p_visto,
    jsonb_build_object('nombre', p.nombre_completo),
    case when v_nombre is not null then jsonb_build_object('nombre', v_nombre) else '{}' end,
    '{"nombre": ["nombre_completo"]}');
  v_que_empresa := app.revisar_guardado('acceso', 'public.proveedores_miembros', p.id, p_visto,
    jsonb_build_object('empresa', jsonb_build_object('nombre', m.empresa_nombre, 'referencia', m.referencia_externa)),
    case when v_empresa is null and v_ref is null then '{}'
         else jsonb_build_object('empresa', jsonb_build_object('nombre', coalesce(v_empresa, m.empresa_nombre),
                'referencia', case when v_ref is null then m.referencia_externa else nullif(v_ref, '')::uuid end)) end,
    '{"empresa": ["empresa_nombre", "referencia_externa"]}');
  if v_que_nombre = 'guardar' or v_que_empresa = 'guardar' then
    update public.personal x set nombre_completo = v_nombre
     where x.id = p.id and v_nombre is not null and x.nombre_completo is distinct from v_nombre;
    update public.proveedores_miembros x
       set empresa_nombre = coalesce(v_empresa, x.empresa_nombre),
           referencia_externa = case when v_ref is null then x.referencia_externa else nullif(v_ref, '')::uuid end,
           actualizado_en = now()
     where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id;
    perform app.registrar_evento_acceso(p.servicio_id, 'proveedor_cambio', p.id, null,
      concat_ws(' · ', case when v_nombre is not null then 'nombre' end,
                case when v_empresa is not null then 'empresa' end,
                case when v_ref is not null then 'referencia' end,
                format('Por %s', j.nombre_completo)),
      auth.uid());
  end if;
  perform app.guardado_listo(p_clave, '{}');
end $$;

revoke all on function app.fn_cambiar_datos_proveedor(uuid, text, text, text, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_datos_proveedor(uuid, text, text, text, jsonb, uuid) to authenticated;
