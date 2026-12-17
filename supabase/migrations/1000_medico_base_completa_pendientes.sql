-- 1000 · El médico de base también completa pendientes (p17).
--
-- Decisión del jefe del servicio (16 dic): «Jefe, médico de base y residente deben poder completar
-- pendientes desde el pase. Todo lo pueden hacer.» Hasta aquí la base lo impedía en un solo lugar:
-- app.exigir_quien_completa() (0401, decisión 5 del 3 dic) rechazaba al médico de base. La usan
-- fn_decidir_pendiente (0591: hecho, no aplica, preguntas; 0974: preparación), fn_resolver_pendiente,
-- fn_pendiente_solicitar y fn_marcar_solicitud_impresa (0540), fn_emitir_formato ligado a un
-- pendiente, las valoraciones (0463, 0468) y fn_agregar_resultado_pendiente (0671, 0979). Cambia
-- solo la regla, en ese mismo lugar:
--   · completan el jefe (o su suplente vigente), los médicos de base y los residentes del servicio
--     de la sesión; nadie más (antes la regla solo nombraba al médico de base);
--   · todo lo demás sigue igual y no depende del rol: lo que se cierra haciendo su trámite (0970),
--     el cierre de la cirugía sin «No aplica» (0971), la VPA que exige el protocolo, el candado de
--     doble trabajo (0591), quién anula, quién asigna (jefe o médico de base) y quién marca
--     prioritarios (el jefe).
-- La pantalla lo lee de la misma regla: censo_filas (0640) calculaba aparte «quien mira completa»
-- para ofrecer «No aplica»; ahora pregunta a app.puedo_completar().
-- La función es de la sesión: el servicio sale de ella en su primera línea y la persona se busca
-- dentro de él; no recibe ids.

create or replace function app.puedo_completar() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    return false;
  end if;
  if app.es_jefe() then
    return true;
  end if;
  return exists (select from public.personal x
                  where x.id = app.personal_actual() and x.servicio_id = v_servicio
                    and x.tipo in ('jefe', 'medico_base', 'residente'));
end $$;
comment on function app.puedo_completar() is
  'Quien mira completa pendientes (1000): el jefe o su suplente, los médicos de base y los residentes del servicio de la sesión.';

create or replace function app.exigir_quien_completa() returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.puedo_completar() then
    raise exception 'Solo el jefe, los médicos de base y los residentes del servicio completan pendientes'
      using errcode = '42501', hint = 'no_completa';
  end if;
end $$;
comment on function app.exigir_quien_completa() is
  'Regla única de quién completa (0401; 1000: también el médico de base). Interna: la llaman las funciones que cierran o avanzan un pendiente.';

-- La pantalla: «No aplica» se ofrece a quien completa (la regla de arriba, no una copia).
do $$
declare
  d text := pg_get_functiondef('app.censo_filas(uuid[])'::regprocedure);
  viejo text := $v$  -- 0640: quien mira completa pendientes (el médico de base no).
  v_completa boolean := app.es_jefe() or not exists (
    select from public.personal x where x.id = coalesce(app.personal_declarado(), (app.jefe()).id)
       and x.servicio_id = app.servicio_id() and x.tipo = 'medico_base');$v$;
  nuevo text := $v$  -- 1000: quien mira completa pendientes (jefe, médico de base o residente).
  v_completa boolean := app.puedo_completar();$v$;
begin
  if position(viejo in d) = 0 then
    raise exception '1000: censo_filas cambió; no se encontró el cálculo de quien completa';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

revoke all on function app.puedo_completar() from public, anon, authenticated, service_role;
grant execute on function app.puedo_completar() to authenticated;
revoke all on function app.exigir_quien_completa() from public, anon, authenticated, service_role;
