-- 1430 · «Corregir» un estudio agregado sigue la misma regla que capturarlo.
--
-- Un estudio que tiene su renglón (Hb, glucosa, creatinina…) se guarda en su renglón, con cualquiera de sus nombres:
-- ahí es donde cuenta para los avisos. Capturar ya lo pedía (1418); corregir, solo con los nombres básicos.
--
--  · app.lab_otro_motivo(nombre, valor): la regla, en un solo lugar. 'laboratorio_fijo' (tiene su renglón),
--    'laboratorio_dudoso' (se parece a uno que avisa) o null.
--  · app.lab_otro_valido(...): la aplica. La usan app.fn_capturar_bateria, app.fn_agregar_laboratorio y
--    app.fn_corregir_laboratorio_personalizado. Sustituye a app.lab_otro_nuevo_valido.
--  · Lo ya guardado se puede seguir corrigiendo si conserva su nombre: su valor, su unidad y su fecha. Lo que no se
--    puede es que un texto pase a ser el número de un estudio que tiene su renglón.
--  · Corregir tampoco deja dos estudios con el mismo nombre en una toma, como al capturar.
--
-- No cambia nada de lo guardado. Varias unidades: la regla no lee tablas; corregir ya toma el servicio de la sesión en
-- su primera línea, y la búsqueda nueva filtra por él.

create function app.lab_otro_motivo(p_nombre text, p_valor text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when coalesce(x.estudio, app.lab_clave_de_nombre(p_nombre)) is not null
         and coalesce(p_valor, '') ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then 'laboratorio_fijo'
    -- Procalcitonina «< 0.05» no avisa: pasa.
    when concat_ws(' ', p_nombre, p_valor) ~ '[0-9]' and app.estudios_parecidos(p_nombre) <> '{}'
         and coalesce(x.estudio, '') not in ('creatinina', 'inr', 'ttpa', 'pcr', 'procalcitonina') then 'laboratorio_dudoso'
    end
    from (select app.estudio_de_nombre(p_nombre)) x (estudio)
$$;

-- `p_confirmado`: la persona dijo que es otro estudio. `p_nombre_antes` y `p_valor_antes`: lo que se corrige.
create function app.lab_otro_valido(p_nombre text, p_valor text, p_confirmado boolean default false,
                                    p_nombre_antes text default null, p_valor_antes text default null) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  m text := app.lab_otro_motivo(p_nombre, p_valor);
begin
  if m is null or m = 'laboratorio_dudoso' and p_confirmado then
    return;
  end if;
  -- Con su mismo nombre: si ya estaba así, o si el nombre no dice con seguridad cuál es.
  if p_nombre_antes is not null and app.lab_nombre_normal(p_nombre) is not distinct from app.lab_nombre_normal(p_nombre_antes)
     and (app.lab_otro_motivo(p_nombre_antes, p_valor_antes) = m
          or coalesce(app.estudio_de_nombre(p_nombre), app.lab_clave_de_nombre(p_nombre)) is null) then
    return;
  end if;
  if m = 'laboratorio_fijo' then
    raise exception '% ya tiene su renglón: escríbelo ahí', p_nombre using errcode = '22023', hint = m;
  end if;
  raise exception 'Di qué resultado es «%»: si es uno que avisa, va en su renglón', p_nombre using errcode = '22023', hint = m;
end $$;
revoke all on function app.lab_otro_motivo(text, text), app.lab_otro_valido(text, text, boolean, text, text)
  from public, anon, authenticated, service_role;

do $$
declare
  c record;
  def text;
begin
  for c in
    select * from (values
      ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
       $v$perform app.lab_otro_nuevo_valido(v_nombre, v_valor);$v$,
       $n$perform app.lab_otro_valido(v_nombre, v_valor, x ->> 'confirmado' is not distinct from 'true');$n$),
      -- Aquí queda solo lo propio de recabar: lo pedido que no se reconoce.
      ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
       $v$       and (app.estudios_parecidos(v_nombre) <> '{}'
            and coalesce(app.estudio_de_nombre(v_nombre), '') not in ('creatinina', 'inr', 'ttpa', 'pcr', 'procalcitonina')
            or e.requiere_protocolo and x ->> 'de' is not null and not (app.lab_leer(x ->> 'de') ->> 'reconocido')::boolean) then$v$,
       $n$       and e.requiere_protocolo and x ->> 'de' is not null and not (app.lab_leer(x ->> 'de') ->> 'reconocido')::boolean then$n$),
      ('app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid)',
       $v$perform app.lab_otro_nuevo_valido(v_nombre, v_valor);
  if app.estudios_parecidos(v_nombre) <> '{}' and concat_ws(' ', v_nombre, v_valor) ~ '[0-9]'
     and coalesce(app.estudio_de_nombre(v_nombre), '') not in ('creatinina', 'inr', 'ttpa', 'pcr', 'procalcitonina') then
    raise exception 'Di qué resultado es «%»: captúralo en la batería de laboratorios', v_nombre
      using errcode = '22023', hint = 'laboratorio_dudoso';
  end if;$v$,
       $n$perform app.lab_otro_valido(v_nombre, v_valor);$n$),
      ('app.fn_corregir_laboratorio_personalizado(uuid, text, text, text, timestamptz, integer)',
       $v$  perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, coalesce(p_tomado_en, l.tomado_en), e.ingreso_en);
$v$,
       $n$  perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, coalesce(p_tomado_en, l.tomado_en), e.ingreso_en);
  perform app.lab_otro_valido(v_nombre, v_valor, false, l.nombre, l.valor);
  if lower(v_nombre) <> lower(l.nombre)
     and exists (select from public.laboratorios_personalizados x
                  where x.bateria_id = l.bateria_id and x.servicio_id = v_servicio and x.id <> l.id
                    and x.anulado_en is null and lower(x.nombre) = lower(v_nombre)) then
    raise exception '% está dos veces en la misma toma', v_nombre using errcode = '22023';
  end if;
$n$)
    ) x (funcion, viejo, nuevo)
  loop
    def := pg_get_functiondef(c.funcion::regprocedure);
    if (length(def) - length(replace(def, c.viejo, ''))) / length(c.viejo) <> 1 then
      raise exception '% cambió: revisa 1430', c.funcion;
    end if;
    execute replace(def, c.viejo, c.nuevo);
  end loop;
end $$;
drop function app.lab_otro_nuevo_valido(text, text);
