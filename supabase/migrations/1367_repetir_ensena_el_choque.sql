-- 1367 · Base: repetir un guardado enseña el choque.
--
-- La regla: se pierde la respuesta de un guardado, otra persona cambia el dato y la primera repite con su misma clave.
-- Se le enseña lo que hay ahora; nunca se contesta «listo» si lo suyo ya no está. Vale con la protección encendida o
-- apagada, y aunque la pantalla no mande lo visto. Si lo suyo sigue, se contesta como la primera vez, sin escribir.
--
-- Se llaman cuando la clave ya se había recibido (app.guardado_repetido, app.autor_repetido o la clave guardada en la
-- propia tabla), con el renglón ya apartado y comprobado que es de quien guarda, y ANTES de contestar:
--
--  · app.revisar_repetido: compara dato por dato lo que hay con lo que esa persona dejó. PT409, pista dato_cambio, con
--    qué hay, quién y cuándo: la misma tarjeta que app.revisar_guardado.
--  · app.autor_revisar_repetido: lo mismo donde ya se resolvió quién guarda (app.autor_*).
--  · app.lista_sigue: en una lista, si sigue lo que agregó y quitó. Lo que sumó otra persona no estorba, salvo que haya
--    dejado la lista vacía («ninguna») o que no se sepa qué vio: ahí debe seguir igual.
--  · app.repetido_ya_no: para lo que no es un dato que se compare (se retiró, se canceló, se dio de baja). PT409, pista
--    conflicto_version; con p_por y p_en, el detalle dice quién y cuándo.
--
-- dato_cambio, encendido o apagado, donde «Poner lo mío» puede entrar. Si la función exige la versión, volver a guardar
-- se rechazaría hasta releer: ahí contesta app.repetido_ya_no, sin tarjeta.
--
-- No escriben nada y son internas. La de Material (1357) pasa a llamar a la común.
--
-- Varias unidades: «quién» y «cuándo» solo se buscan en la unidad de la sesión (app.guardado_choque, app.guardado_quien)
-- o en la de quien guarda (app.autor_*).

-- p_ahora: esos datos como están. p_nuevo: lo que la persona dejó, {dato: valor}, solo lo que tocó: lo que de verdad
-- quedó escrito, no lo que mandó (si la función no escribió un dato, no va). p_columnas (opcional): {dato: [columnas]}
-- si el dato no se llama como su columna.
create function app.revisar_repetido(
  p_tabla text, p_registro uuid, p_ahora jsonb, p_nuevo jsonb, p_columnas jsonb default '{}') returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_choque text[] := app.datos_que_ya_no(p_ahora, p_nuevo);
begin
  if v_choque is not null then
    perform app.guardado_choque('dato_cambio', p_tabla, p_registro, v_choque, p_ahora, p_columnas);
  end if;
end $$;

-- Los datos que ya no están como la persona los dejó; null si siguen todos.
create function app.datos_que_ya_no(p_ahora jsonb, p_nuevo jsonb) returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_nuevo is null or p_ahora is null or exists (select from jsonb_object_keys(p_nuevo) k where not p_ahora ? k) then
    raise exception 'Falta lo que hay de algún dato' using errcode = '22023', hint = 'falta_visto';
  end if;
  return (select array_agg(k order by k) from jsonb_object_keys(p_nuevo) k where p_ahora -> k <> p_nuevo -> k);
end $$;

-- El rechazo de app.autor_revisar, aparte para que lo use también quien repite.
create function app.autor_choque(
  p_autor public.personal, p_registro uuid, p_datos text[], p_ahora jsonb, p_donde jsonb, p_mostrar jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_datos jsonb;
begin
  select jsonb_agg(jsonb_build_object('dato', d, 'ahora', coalesce(p_mostrar -> d, p_ahora -> d))
                   || case when p_donde -> d ? 'tabla'
                           then app.autor_ultimo_cambio(p_autor, p_donde -> d ->> 'tabla', p_registro,
                                  array(select jsonb_array_elements_text(p_donde -> d -> 'columnas')))
                           else p_donde -> d end
                   order by d)
    into v_datos from unnest(p_datos) d;
  raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
    using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', v_datos)::text;
end $$;

-- Igual que en la 1327; solo cambia que el rechazo sale de app.autor_choque.
create or replace function app.autor_revisar(
  p_autor public.personal, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_donde jsonb,
  p_mostrar jsonb default '{}')
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_falta text;
  v_choque text[];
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
    perform app.autor_choque(p_autor, p_registro, v_choque, p_ahora, p_donde, p_mostrar);
  end if;
  if not exists (select from jsonb_object_keys(p_nuevo) k where p_ahora -> k <> p_nuevo -> k) then
    return 'igual';
  end if;
  return 'guardar';
end $$;

-- p_donde y p_mostrar, como en app.autor_revisar.
create function app.autor_revisar_repetido(
  p_autor public.personal, p_registro uuid, p_ahora jsonb, p_nuevo jsonb, p_donde jsonb, p_mostrar jsonb default '{}')
returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_choque text[] := app.datos_que_ya_no(p_ahora, p_nuevo);
begin
  if v_choque is not null then
    perform app.autor_choque(p_autor, p_registro, v_choque, p_ahora, p_donde, p_mostrar);
  end if;
end $$;

-- p_visto: la lista que vio al abrir; null si no se sabe. p_ahora: la que hay. p_nueva: la que dejó. En estas dos, una
-- lista nula es una vacía.
create function app.lista_sigue(p_visto text[], p_ahora text[], p_nueva text[]) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when p_visto is null or cardinality(coalesce(p_nueva, '{}')) = 0
      then coalesce(p_ahora, '{}') <@ coalesce(p_nueva, '{}') and coalesce(p_nueva, '{}') <@ coalesce(p_ahora, '{}')
    else not exists (select from unnest(p_nueva) x where x <> all (p_visto) and x <> all (coalesce(p_ahora, '{}')))
     and not exists (select from unnest(p_visto) x where x <> all (p_nueva) and x = any (coalesce(p_ahora, '{}')))
  end
$$;

-- p_ya_no: si lo que la persona dejó ya no está. Si no se puede saber (null), tampoco se contesta «listo». p_por es la
-- persona (personal.id) que lo cambió y p_en, cuándo.
create function app.repetido_ya_no(p_ya_no boolean, p_por uuid default null, p_en timestamptz default null) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_ya_no is false then
    return;
  end if;
  raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
    using errcode = 'PT409', hint = 'conflicto_version',
          detail = case when p_en is null then ''
                        else jsonb_build_object('por', case when p_por is not null then app.guardado_quien(p_por) end,
                                                'en', p_en)::text end;
end $$;

-- La de Material se queda con sus parámetros y compara la común. Encendida y con lo visto, como la llama Material,
-- contesta lo mismo que antes; apagada o sin lo visto, ahora también enseña el choque.
create or replace function app.material_revisar_repetido(
  p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_columnas jsonb default '{}') returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.revisar_repetido(p_tabla, p_registro, p_ahora, p_nuevo, p_columnas);
end $$;

revoke all on function app.revisar_repetido(text, uuid, jsonb, jsonb, jsonb), app.datos_que_ya_no(jsonb, jsonb),
  app.autor_choque(public.personal, uuid, text[], jsonb, jsonb, jsonb),
  app.autor_revisar_repetido(public.personal, uuid, jsonb, jsonb, jsonb, jsonb),
  app.lista_sigue(text[], text[], text[]), app.repetido_ya_no(boolean, uuid, timestamptz)
  from public, anon, authenticated, service_role;
