-- 1498 · Corregir el procedimiento de una cirugía ya programada (pedido 2026-12-29-128;
-- docs/especificacion/quirofano-mi-servicio.md y quirofano-colegiada-mesa.md). Ángel, 29-dic: lo corrigen quien la programó, el jefe
-- y su suplente, hasta que se cierra la cirugía; queda escrito qué decía, quién lo cambió y cuándo. Igual en la colegiada.
--
--  · public.procedimiento_correcciones: un renglón por cambio, con lo que decía y lo que quedó. No se edita ni se borra.
--  · app.fn_corregir_procedimiento(programación, …): desde «Mi servicio». app.fn_mesa_corregir_procedimiento: desde la mesa, también
--    para los servicios que solo usan la colegiada. Las dos pasan por app.corregir_procedimiento.
--  · app.mesa_cirugia_json (la usan las dos pantallas) trae «laProgramaste» y «correccion» (la última).
--  · app.quirofano_version cuenta las correcciones: la mesa se entera de las de otros servicios.
--
-- Varias unidades: las dos funciones toman la unidad y el servicio de la sesión y buscan con ellos.

create table public.procedimiento_correcciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  cirugia_id uuid,
  cirugia_otro_id uuid,
  antes_cie9 text not null references public.cat_cie9 (codigo),
  antes_texto text check (length(antes_texto) <= 500),
  quedo_cie9 text not null references public.cat_cie9 (codigo),
  quedo_texto text check (length(quedo_texto) <= 500),
  corregido_por uuid not null,
  corregido_en timestamptz not null default now(),
  constraint procedimiento_correcciones_de_una check (num_nonnulls(cirugia_id, cirugia_otro_id) = 1),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (corregido_por, unidad_id) references public.personal (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (cirugia_otro_id, servicio_id) references public.cirugias_otros_servicios (id, servicio_id)
);
comment on table public.procedimiento_correcciones is
  'Cada vez que se corrigió el procedimiento de una cirugía ya programada: qué decía, qué quedó, quién y cuándo.';
create index procedimiento_correcciones_cirugia on public.procedimiento_correcciones (cirugia_id, servicio_id, corregido_en desc)
  where cirugia_id is not null;
create index procedimiento_correcciones_otra on public.procedimiento_correcciones (cirugia_otro_id, servicio_id, corregido_en desc)
  where cirugia_otro_id is not null;
create index procedimiento_correcciones_unidad on public.procedimiento_correcciones (unidad_id, servicio_id);
create index procedimiento_correcciones_quien on public.procedimiento_correcciones (corregido_por, unidad_id);

alter table public.procedimiento_correcciones enable row level security;
alter table public.procedimiento_correcciones force row level security;
revoke all on public.procedimiento_correcciones from public, anon, authenticated;
grant select on public.procedimiento_correcciones to authenticated;
create policy procedimiento_correcciones_leer on public.procedimiento_correcciones for select to authenticated
  using (cirugia_id is not null and servicio_id = (select app.servicio_id())
         and (select app.ambito()) = any (array['jefe', 'personal']));
create trigger auditar after insert or delete or update on public.procedimiento_correcciones
  for each row execute function auditoria.registrar('{actualizado_en,auth_user_id,chat_id,codigo_hash,correo_destino,telegram_usuario,token_hash,variables,version}', '{id}');
create trigger inmutable before update or delete on public.procedimiento_correcciones
  for each row execute function app.impedir_cambios();
create trigger quirofano after insert on public.procedimiento_correcciones
  for each row execute function app.quirofano_avisar();

-- Lo común. Quien llama ya comprobó la sesión y que la cirugía es suya o que la programó.
create function app.corregir_procedimiento(p_programacion uuid, p_unidad uuid, p_quien uuid, p_cie9 text, p_texto text,
                                           p_visto jsonb, p_clave uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
  c public.cirugias;
  o public.cirugias_otros_servicios;
  v_op jsonb;
  v_ahora jsonb;
  v_repetido jsonb;
begin
  if p_visto is null or jsonb_typeof(p_visto) <> 'object' or not p_visto ? 'operacion' or p_visto - 'operacion' <> '{}' then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_op := app.operacion_capturada(p_cie9, p_texto);
  v_repetido := app.guardado_repetido(p_clave, 'corregir_procedimiento', jsonb_build_array(p_programacion, v_op));
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = p_unidad;
  if p.cirugia_id is not null then
    select * into c from public.cirugias x
     where x.id = p.cirugia_id and x.servicio_id = p.servicio_id and x.unidad_id = p_unidad for update;
    v_ahora := app.codigo_visto(c.procedimiento_planeado_cie9, c.procedimiento_planeado_texto);
  else
    select * into o from public.cirugias_otros_servicios x
     where x.id = p.cirugia_otro_id and x.servicio_id = p.servicio_id and x.unidad_id = p_unidad for update;
    v_ahora := app.codigo_visto(o.procedimiento_cie9, o.procedimiento_texto);
  end if;
  -- Con la cirugía apartada: si la quitaron mientras tanto, ya no se corrige aquí.
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = p_unidad;
  if v_repetido is null and (p.liberada_en is not null or c.estado not in ('en_cola', 'programada') or o.cancelada_en is not null) then
    raise exception 'Esa cirugía ya se cerró o ya no está programada' using errcode = 'P0001', hint = 'estado';
  end if;
  if v_repetido is null and v_ahora is null then
    raise exception 'Esa cirugía todavía no tiene código: pónselo primero' using errcode = 'P0001', hint = 'sin_codigo';
  end if;
  if app.quirofano_revisar(v_repetido, case when c.id is not null then 'public.cirugias' else 'public.cirugias_otros_servicios' end,
       coalesce(c.id, o.id), p_visto, jsonb_build_object('operacion', v_ahora), jsonb_build_object('operacion', v_op),
       case when c.id is not null then '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}'::jsonb
            else '{"operacion": ["procedimiento_cie9", "procedimiento_texto"]}' end, true) = 'igual' or v_ahora = v_op then
    return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'cambio', false)));
  end if;
  if c.id is not null then
    update public.cirugias x
       set procedimiento_planeado_cie9 = v_op ->> 'codigo', procedimiento_planeado_texto = v_op ->> 'texto'
     where x.id = c.id and x.servicio_id = c.servicio_id and x.unidad_id = p_unidad;
  else
    update public.cirugias_otros_servicios x
       set procedimiento_cie9 = v_op ->> 'codigo', procedimiento_texto = v_op ->> 'texto'
     where x.id = o.id and x.servicio_id = o.servicio_id and x.unidad_id = p_unidad;
  end if;
  insert into public.procedimiento_correcciones (unidad_id, servicio_id, cirugia_id, cirugia_otro_id, antes_cie9, antes_texto,
                                                 quedo_cie9, quedo_texto, corregido_por)
  values (p.unidad_id, p.servicio_id, p.cirugia_id, p.cirugia_otro_id, v_ahora ->> 'codigo', v_ahora ->> 'texto',
          v_op ->> 'codigo', v_op ->> 'texto', p_quien);
  return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'cambio', true));
end $$;

create function app.fn_corregir_procedimiento(p_programacion uuid, p_procedimiento_cie9 text, p_procedimiento_texto text,
                                              p_visto jsonb, p_clave uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_yo uuid := app.personal_actual();
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.cirugia_id is not null;
  if p.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if not coalesce(app.es_jefe(), false) and v_yo is distinct from p.programada_por and v_yo is distinct from p.colocada_por then
    raise exception 'Lo corrigen quien la programó, el jefe y su suplente' using errcode = '42501';
  end if;
  return app.corregir_procedimiento(p.id, v_unidad, v_yo, p_procedimiento_cie9, p_procedimiento_texto, p_visto, p_clave);
end $$;

create function app.fn_mesa_corregir_procedimiento(p_programacion uuid, p_procedimiento_cie9 text, p_procedimiento_texto text,
                                                   p_visto jsonb, p_clave uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_contexto();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_yo uuid := (s ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
begin
  if coalesce(s ->> 'rol', '') not in ('jefe', 'moderador') then
    raise exception 'Ves la mesa; no cambias cirugías' using errcode = '42501';
  end if;
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = v_unidad;
  if p.id is null or not app.mesa_de_su_servicio(s, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end)
     and v_yo is distinct from p.programada_por and v_yo is distinct from p.colocada_por then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  return app.corregir_procedimiento(p.id, v_unidad, v_yo, p_procedimiento_cie9, p_procedimiento_texto, p_visto, p_clave);
end $$;

-- Lo que ya se hizo con el procedimiento de antes: pedir su material o imprimir su hoja. Que falte elegirlo no es un pedido.
create function app.procedimiento_por_revisar(p public.programaciones_quirofano) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'material', exists (select from public.solicitudes_material m
                         where m.unidad_id = p.unidad_id and m.anulada_en is null
                           and m.estado::text in ('solicitado', 'confirmado', 'sin_existencia')
                           and (m.cirugia_id = p.cirugia_id or m.cirugia_otro_id = p.cirugia_otro_id))
                or (p.cirugia_id is not null
                    -- El que la espera en Piso, todavía sin ligar.
                    and coalesce((select (y.m).estado::text in ('solicitado', 'confirmado', 'sin_existencia')
                                    from public.cirugias c, app.material_destino(c.servicio_id, c.unidad_id, c.id, null) y
                                   where c.id = p.cirugia_id and c.unidad_id = p.unidad_id), false)),
    'hoja', exists (select from public.impresos_quirofano i
                     where i.unidad_id = p.unidad_id and i.tipo = 'hoja_quirurgica' and i.cirugia_id = p.cirugia_id))
$$;

create function app.procedimiento_correccion_de(p public.programaciones_quirofano) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('codigo', x.antes_cie9, 'texto', coalesce(x.antes_texto, ''),
                            'por', (select k.nombre_completo from public.personal k where k.id = x.corregido_por and k.unidad_id = x.unidad_id),
                            'en', x.corregido_en)
    from public.procedimiento_correcciones x
   where x.unidad_id = p.unidad_id and x.servicio_id = p.servicio_id
     and (x.cirugia_id = p.cirugia_id or x.cirugia_otro_id = p.cirugia_otro_id)
   order by x.corregido_en desc, x.id
   limit 1
$$;

do $$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('app.mesa_cirugia_json(public.programaciones_quirofano, boolean)'::regprocedure);
  n := replace(d, '    ''colocadaEn'', p.colocada_en,',
    '    ''laProgramaste'', coalesce(app.personal_actual() in (p.programada_por, p.colocada_por), false),  -- 1498
    ''correccion'', case when p_ver then app.procedimiento_correccion_de(p) end,
    ''revisar'', case when p_ver then app.procedimiento_por_revisar(p) end,
    ''colocadaEn'', p.colocada_en,');
  if n = d then raise exception '1498: app.mesa_cirugia_json cambió'; end if;
  execute n;
  d := pg_get_functiondef('app.quirofano_version(date, date)'::regprocedure);
  n := replace(d, '    -- Programación oficial (1245)',
    '    -- El procedimiento corregido (1498): solo se agregan.
    (select count(*)::text from public.procedimiento_correcciones x where x.unidad_id = v_unidad),
    -- Programación oficial (1245)');
  if n = d then raise exception '1498: app.quirofano_version cambió'; end if;
  execute n;
end $$;

revoke all on function app.corregir_procedimiento(uuid, uuid, uuid, text, text, jsonb, uuid) from public, anon, authenticated;
revoke all on function app.procedimiento_correccion_de(public.programaciones_quirofano) from public, anon, authenticated;
revoke all on function app.procedimiento_por_revisar(public.programaciones_quirofano) from public, anon, authenticated;
revoke all on function app.fn_corregir_procedimiento(uuid, text, text, jsonb, uuid) from public, anon;
revoke all on function app.fn_mesa_corregir_procedimiento(uuid, text, text, jsonb, uuid) from public, anon;
grant execute on function app.fn_corregir_procedimiento(uuid, text, text, jsonb, uuid) to authenticated;
grant execute on function app.fn_mesa_corregir_procedimiento(uuid, text, text, jsonb, uuid) to authenticated;

comment on function app.fn_corregir_procedimiento(uuid, text, text, jsonb, uuid) is
  'guardado: lo compara app.corregir_procedimiento con lo que se vio, con la cirugía apartada';
comment on function app.fn_mesa_corregir_procedimiento(uuid, text, text, jsonb, uuid) is
  'guardado: lo compara app.corregir_procedimiento con lo que se vio, con la cirugía apartada';
