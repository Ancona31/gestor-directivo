-- 1512 · Piso: la reimpresión del 4-30-8 conserva a «Médico directivo que autoriza» (pedido 127 c).
-- El mismo mecanismo de la 1503 para el otro renglón: se guarda al emitir y se reimprime el de la primera vez.
-- Solo la referencia trae ese renglón; en los demás formatos queda nulo.

alter table public.formatos_emitidos add column autoriza jsonb check (jsonb_typeof(autoriza) = 'object');
comment on column public.formatos_emitidos.autoriza is
  'El directivo que autoriza en la referencia (app.autoriza_de_formato). La reimpresión lleva la misma persona. Nulo: otro formato, se emitió antes de guardarlo, o no había jefatura.';

-- La jefatura de hoy, como sale en el papel. p_servicio lo da la función que la llama, ya sacado de la sesión.
create function app.autoriza_de_formato(p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.datos || jsonb_build_object('persona', j.persona, 'suplente', j.suplente, 'falta_matricula', d.datos ->> 'matricula' is null)
    from app.jefatura_de_hoy(p_servicio) j, app.persona_de_formato(j.persona, p_servicio) d (datos)
$$;

-- Estaba dentro de app.firma_de_hoja; ahora sirve a los dos renglones. Lo guardado la primera vez; si entonces faltaba su
-- matrícula y ya la tiene, sale la suya. Sin nada en la hoja, lo de su primera reimpresión que sí lo tenga. Nulo: no hay.
create function app.guardado_en_hoja(p_servicio uuid, p_hoja uuid, p_autoriza boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_original uuid;
  v_dato jsonb;
  v_matricula text;
begin
  select coalesce(f.reimpresion_de, f.id) into v_original
    from public.formatos_emitidos f where f.id = p_hoja and f.servicio_id = p_servicio;
  if v_original is null then
    raise exception 'Hoja no encontrada en este servicio' using errcode = 'P0002';
  end if;
  select x.dato into v_dato
    from public.formatos_emitidos f, lateral (select case when p_autoriza then f.autoriza else f.firma end) x (dato)
   where f.servicio_id = p_servicio and v_original in (f.id, f.reimpresion_de) and x.dato is not null
   order by f.reimpresion_de is not null, f.emitido_en, f.id limit 1;
  if v_dato ->> 'matricula' is null then
    v_matricula := app.matricula_de((v_dato ->> 'persona')::uuid, p_servicio);
    if v_matricula is not null then
      v_dato := v_dato || jsonb_build_object('matricula', v_matricula, 'falta_matricula', false);
    end if;
  end if;
  return v_dato;
end $$;

create or replace function app.firma_de_hoja(p_servicio uuid, p_hoja uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.guardado_en_hoja(p_servicio, p_hoja, false),
                  (select app.firma_de_formato(p_servicio, f.estancia_id, null) from public.formatos_emitidos f
                    where f.id = p_hoja and f.servicio_id = p_servicio))
$$;

create function app.autoriza_de_hoja(p_servicio uuid, p_hoja uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.guardado_en_hoja(p_servicio, p_hoja, true),
                  (select app.autoriza_de_formato(p_servicio) from public.formatos_emitidos f
                    where f.id = p_hoja and f.servicio_id = p_servicio and f.formato = 'referencia'))
$$;

-- Para la vista previa de una reimpresión: el mismo que va a quedar.
create function app.fn_autoriza_de_hoja(p_formato_emitido uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return app.autoriza_de_hoja(v_servicio, p_formato_emitido);
end $$;

revoke all on function app.autoriza_de_formato(uuid), app.guardado_en_hoja(uuid, uuid, boolean), app.autoriza_de_hoja(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function app.fn_autoriza_de_hoja(uuid) from public, anon, service_role;
grant execute on function app.fn_autoriza_de_hoja(uuid) to authenticated;

-- ── Lo que ya existía, sobre su versión vigente ────────────────────────────────
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)',
     'emitido_por, firma)',
     'emitido_por, firma, autoriza)'),
    ('app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)',
     'app.firma_de_formato(v_servicio, p_estancia, null))',
     'app.firma_de_formato(v_servicio, p_estancia, null),
          case when p_formato = ''referencia'' then app.autoriza_de_formato(v_servicio) end)'),
    ('app.fn_reimprimir_formato(uuid, uuid)',
     'emitido_por, firma)',
     'emitido_por, firma, autoriza)'),
    ('app.fn_reimprimir_formato(uuid, uuid)',
     'app.firma_de_hoja(v_servicio, v_orig.id))',
     'app.firma_de_hoja(v_servicio, v_orig.id), app.autoriza_de_hoja(v_servicio, v_orig.id))')) z (funcion, antes, despues)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '% ya no es la que se esperaba: %', c.funcion, c.antes;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;
