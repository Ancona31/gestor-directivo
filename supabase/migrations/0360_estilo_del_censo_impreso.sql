-- 0360 · Estilo del censo impreso: el de la jefatura (por servicio) y el último de cada persona
-- (entrevista del 2 dic, puntos 34–37; docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md).
--
-- «Imprimir» abre un modal con la vista previa del PDF real. Ahí se elige estilo (banda, barra,
-- tinta), color o escala de grises y tamaño (compacto, normal, grande). El jefe fija en
-- Configuración con cuáles abre el modal para todos (punto 36); cada quien puede cambiarlos y la app
-- recuerda su última elección, por persona y servicio. «Como la jefatura» olvida la propia.
--
-- Solo PRESENTACIÓN del papel: nada de aquí lee ni toca datos clínicos.
--
--  · banderas.censo.impreso de public.configuracion_servicio: lo de la jefatura, versionado como el
--    resto de la configuración del censo (disparador versionar de 0002 y auditoría). Lo escribe solo
--    app.fn_configurar_impreso_censo (0254: nadie escribe banderas directo); de fábrica no se
--    guarda nada (barra, color, compacto).
--  · public.vistas_de_censo.impreso (columna nueva, junto a «Mi vista», 0290): la última elección
--    de cada persona en su servicio; null = «como la jefatura». La escribe solo
--    app.fn_guardar_impreso_censo, con la persona y el servicio de la sesión.
--  · app.fn_impreso_censo(): lo vigente para quien llama ({servicio, mio, editable, jefe}).
--
-- Listas cerradas: cualquier otro valor se rechaza al escribir y, al leer, vale lo de fábrica. El
-- servicio y la persona salen SIEMPRE de la sesión (primera línea); ningún id llega del cliente.

-- Forma: las tres llaves, cada una de su lista (o nada).
create or replace function app.impreso_censo_valido(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'object' then false
    else coalesce(
      not exists (select from jsonb_object_keys(p) k where k not in ('estilo', 'color', 'tamano'))
      and p ->> 'estilo' in ('banda', 'barra', 'tinta')
      and p ->> 'color' in ('color', 'grises')
      and p ->> 'tamano' in ('compacto', 'normal', 'grande'), false)
  end
$$;
revoke all on function app.impreso_censo_valido(jsonb) from public, anon;
grant execute on function app.impreso_censo_valido(jsonb) to authenticated, service_role;

create or replace function app.impreso_censo_fabrica() returns jsonb
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select '{"estilo": "barra", "color": "color", "tamano": "compacto"}'::jsonb
$$;
revoke all on function app.impreso_censo_fabrica() from public, anon;
grant execute on function app.impreso_censo_fabrica() to authenticated, service_role;

alter table public.vistas_de_censo
  add column impreso jsonb check (app.impreso_censo_valido(impreso));
comment on column public.vistas_de_censo.impreso is
  'Último estilo, color y tamaño del censo impreso de la persona (0360); null = como la jefatura.';

-- ── Leer lo vigente ─────────────────────────────────────────────────────────────
create or replace function app.fn_impreso_censo() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_guardado jsonb;
  v_persona public.personal;
  v_mio jsonb;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select c.banderas #> '{censo,impreso}' into v_guardado
    from public.configuracion_servicio c
   where c.servicio_id = v_servicio;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is not null then
    select x.impreso into v_mio from public.vistas_de_censo x
     where x.servicio_id = v_servicio and x.personal_id = v_persona.id;
  end if;
  return jsonb_build_object(
    -- Lo viejo o mal formado vale lo de fábrica.
    'servicio', case when v_guardado is not null and app.impreso_censo_valido(v_guardado)
                     then v_guardado else app.impreso_censo_fabrica() end,
    'mio', case when app.impreso_censo_valido(v_mio) then v_mio end,
    'editable', v_persona.id is not null,
    'jefe', app.es_jefe());
end $$;

-- ── El jefe fija el del servicio ────────────────────────────────────────────────
-- null o el de fábrica = restablecer (no se guarda nada).
create or replace function app.fn_configurar_impreso_censo(p_impreso jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe fija el estilo del censo impreso' using errcode = '42501';
  end if;
  if p_impreso is not null and jsonb_typeof(p_impreso) = 'null' then
    p_impreso := null;
  end if;
  if not app.impreso_censo_valido(p_impreso) then
    raise exception 'Estilo, color o tamaño desconocido' using errcode = '22023';
  end if;
  if p_impreso is null or p_impreso = app.impreso_censo_fabrica() then
    update public.configuracion_servicio c
       set banderas = c.banderas #- '{censo,impreso}'
     where c.servicio_id = v_servicio
       and c.banderas #> '{censo,impreso}' is not null;
    return app.impreso_censo_fabrica();
  end if;
  update public.configuracion_servicio c
     set banderas = jsonb_set(case when jsonb_typeof(c.banderas -> 'censo') = 'object' then c.banderas
                                   else c.banderas || '{"censo": {}}'::jsonb end,
                              '{censo,impreso}', p_impreso)
   where c.servicio_id = v_servicio
     and c.banderas #> '{censo,impreso}' is distinct from p_impreso;
  return p_impreso;
end $$;

-- ── Cada quien recuerda el suyo ─────────────────────────────────────────────────
-- null = «Como la jefatura» (olvida la propia).
create or replace function app.fn_guardar_impreso_censo(p_impreso jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_persona public.personal;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if p_impreso is not null and jsonb_typeof(p_impreso) = 'null' then
    p_impreso := null;
  end if;
  if not app.impreso_censo_valido(p_impreso) then
    raise exception 'Estilo, color o tamaño desconocido' using errcode = '22023';
  end if;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is null then
    raise exception 'Elige tu nombre para recordar tu estilo' using errcode = '42501', hint = 'sin_nombre';
  end if;
  insert into public.vistas_de_censo as x (unidad_id, servicio_id, personal_id, impreso)
  values (v_persona.unidad_id, v_servicio, v_persona.id, p_impreso)
  on conflict (servicio_id, personal_id) do update
     set impreso = excluded.impreso
   where x.impreso is distinct from excluded.impreso;
  return p_impreso;
end $$;

revoke all on function app.fn_impreso_censo() from public, anon, service_role;
revoke all on function app.fn_configurar_impreso_censo(jsonb) from public, anon, service_role;
revoke all on function app.fn_guardar_impreso_censo(jsonb) from public, anon, service_role;
grant execute on function app.fn_impreso_censo() to authenticated;
grant execute on function app.fn_configurar_impreso_censo(jsonb) to authenticated;
grant execute on function app.fn_guardar_impreso_censo(jsonb) to authenticated;
