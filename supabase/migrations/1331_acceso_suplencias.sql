-- 1331 · Acceso: nombrar y quitar suplente de jefatura pasa por la base, con la regla común de los guardados.
-- Origen: docs/propuestas/fase-1-guardados.md §3; las piezas son 1308 y 1309. Sustituye la escritura directa de 0082 y
-- 0250. Como hasta ahora, solo el jefe titular nombra y quita; el suplente vigente no.
--
-- app.fn_nombrar_suplente contesta {id, igual}:
--  · p_clave: repetir el mismo envío contesta lo mismo sin guardar otra vez.
--  · Si esa persona ya es suplente todos esos días, contesta la suplencia que hay («igual»: true), sin escribir otra.
--  · p_visto: {"suplencias": [ids]}, las que se veían de esa persona. Si otra se encima en parte y no se había visto,
--    PT409 con las fechas que hay, quién las puso y cuándo. Encimar a sabiendas (alargarla) sigue como antes.
-- app.fn_anular_suplencia: no lleva clave; una suplencia anulada no revive, así que repetirlo deja lo mismo.
-- Varias unidades: la unidad y el servicio salen de la sesión.

create function app.exigir_jefe_titular() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
begin
  if j.tipo <> 'jefe' then
    raise exception 'Solo el jefe titular nombra y quita suplentes' using errcode = '42501';
  end if;
  return j;
end $$;

create function app.fn_nombrar_suplente(
  p_persona uuid, p_desde date, p_hasta date, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefe_titular();
  v_previo jsonb;
  v_vistas uuid[];
  s public.suplencias_jefatura;
begin
  v_previo := app.guardado_repetido(p_clave, 'suplencia', jsonb_build_object(
    'persona', p_persona, 'desde', p_desde, 'hasta', p_hasta, 'visto', p_visto));
  if v_previo is not null then
    return v_previo;
  end if;
  if p_visto is not null then
    if jsonb_typeof(p_visto -> 'suplencias') is distinct from 'array' then
      raise exception 'Falta lo que se vio de: suplencias' using errcode = '22023', hint = 'falta_visto';
    end if;
    v_vistas := array(select jsonb_array_elements_text(p_visto -> 'suplencias'))::uuid[];
  end if;
  -- El renglón de la persona pone en fila a quienes la nombran a la vez.
  perform from public.personal p
   where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id
     and p.tipo = 'medico_base' and p.activo
     for no key update;
  if not found then
    raise exception 'El suplente debe ser un médico de base activo' using errcode = '22023';
  end if;

  select * into s from public.suplencias_jefatura x
   where x.personal_id = p_persona and x.servicio_id = j.servicio_id and x.anulado_en is null
     and x.desde <= p_desde and x.hasta >= p_hasta and p_desde <= p_hasta
   order by x.creado_en, x.id limit 1;
  if found then
    return app.guardado_listo(p_clave, jsonb_build_object('id', s.id, 'igual', true));
  end if;

  select * into s from public.suplencias_jefatura x
   where x.personal_id = p_persona and x.servicio_id = j.servicio_id and x.anulado_en is null
     and x.desde <= p_hasta and x.hasta >= p_desde and not x.id = any (v_vistas)
   order by x.creado_en desc, x.id limit 1;
  if found then
    perform app.revisar_guardado('acceso', 'public.suplencias_jefatura', s.id, '{"suplencia": null}',
      jsonb_build_object('suplencia', jsonb_build_object('desde', s.desde, 'hasta', s.hasta)),
      jsonb_build_object('suplencia', jsonb_build_object('desde', p_desde, 'hasta', p_hasta)),
      '{"suplencia": ["desde", "hasta"]}');
  end if;

  insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (j.unidad_id, j.servicio_id, p_persona, p_desde, p_hasta) returning * into s;
  return app.guardado_listo(p_clave, jsonb_build_object('id', s.id, 'igual', false));
end $$;

create function app.fn_anular_suplencia(p_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefe_titular();
begin
  perform from public.suplencias_jefatura s
   where s.id = p_id and s.servicio_id = j.servicio_id and s.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'Esa suplencia no es del servicio' using errcode = 'P0002';
  end if;
  update public.suplencias_jefatura s set anulado_en = now() where s.id = p_id and s.anulado_en is null;
end $$;
comment on function app.fn_anular_suplencia(uuid) is
  'guardado: anular es definitivo; repetirlo, o que lo hagan dos personas, deja lo mismo';

revoke all on function app.exigir_jefe_titular(), app.fn_nombrar_suplente(uuid, date, date, jsonb, uuid),
  app.fn_anular_suplencia(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_nombrar_suplente(uuid, date, date, jsonb, uuid), app.fn_anular_suplencia(uuid)
  to authenticated;

-- La app ya no escribe directo en esta tabla.
revoke insert (unidad_id, servicio_id, personal_id, desde, hasta), update (anulado_en)
  on public.suplencias_jefatura from authenticated;
drop policy suplencias_alta_titular on public.suplencias_jefatura;
drop policy suplencias_editar_titular on public.suplencias_jefatura;
