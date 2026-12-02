-- Pruebas de 0350: el orden de fábrica del censo enseña primero qué falta (Nombre · Diagnóstico ·
-- Estado · Pendientes · Médico; la cama va fija al inicio). Solo cambia el valor de fábrica: el
-- orden que un jefe ya guardó se conserva tal cual. Dos unidades: A con su Oficial guardada, B de
-- fábrica; ninguna ve ni toca la de la otra. Sin depender de la hora.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000350a1', 'Hospital orden A'),
  ('00000000-0000-0000-0000-0000000350a2', 'Hospital orden B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000350b1', '00000000-0000-0000-0000-0000000350a1', 'Ortopedia orden A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000350b2', '00000000-0000-0000-0000-0000000350a2', 'Ortopedia orden B', 'ortopedia');
-- A ya tiene una Oficial guardada por su jefe (la de antes, con NSS primero); B no.
insert into public.configuracion_servicio (servicio_id, unidad_id, banderas) values
  ('00000000-0000-0000-0000-0000000350b1', '00000000-0000-0000-0000-0000000350a1',
   '{"censo": {"orden_columnas": ["nss", "agregado", "nombre", "edad", "numero", "ingreso", "dias",
     "diagnostico", "medico", "estado", "hb", "labs", "pendientes", "valoraciones"]}}'),
  ('00000000-0000-0000-0000-0000000350b2', '00000000-0000-0000-0000-0000000350a2', '{}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000350f1', false), ('00000000-0000-0000-0000-0000000350f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000350e1', '00000000-0000-0000-0000-0000000350a1',
   '00000000-0000-0000-0000-0000000350b1', 'jefe', 'Jefe Orden A', '00000000-0000-0000-0000-0000000350f1'),
  ('00000000-0000-0000-0000-0000000350e2', '00000000-0000-0000-0000-0000000350a2',
   '00000000-0000-0000-0000-0000000350b2', 'jefe', 'Jefe Orden B', '00000000-0000-0000-0000-0000000350f2');
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert app.columnas_censo_fabrica() = array['nombre', 'diagnostico', 'estado', 'pendientes', 'medico',
    'nss', 'agregado', 'edad', 'numero', 'ingreso', 'dias', 'hb', 'labs', 'valoraciones'];
  assert has_function_privilege('authenticated', 'app.columnas_censo_fabrica()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.columnas_censo_fabrica()', 'EXECUTE');
end $$;

-- ── Jefe A: su Oficial guardada sigue igual; no ve la de B ─────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000350f1');
set local role authenticated;
do $$
begin
  assert app.config_censo('00000000-0000-0000-0000-0000000350b1') -> 'orden_columnas' -> 0 = '"nss"',
    'la Oficial que el jefe guardó no se sobrescribe';
  assert not exists (select from public.configuracion_servicio
                      where servicio_id = '00000000-0000-0000-0000-0000000350b2'), 'no ve la configuración de B';
  -- «Restablecer»: vuelve a la de fábrica nueva (y deja de guardarse).
  assert app.fn_ordenar_columnas_censo(null) = to_jsonb(app.columnas_censo_fabrica());
end $$;
reset role;

-- ── Jefe B: de fábrica, la nueva; no ve ni toca la de A ────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000350f2');
set local role authenticated;
do $$
begin
  assert app.config_censo('00000000-0000-0000-0000-0000000350b2') -> 'orden_columnas'
         = to_jsonb(app.columnas_censo_fabrica());
  assert app.config_censo('00000000-0000-0000-0000-0000000350b2') -> 'orden_columnas' -> 3 = '"pendientes"';
  assert not exists (select from public.configuracion_servicio
                      where servicio_id = '00000000-0000-0000-0000-0000000350b1'), 'no ve la configuración de A';
  perform app.fn_ordenar_columnas_censo(array['valoraciones']);
end $$;
reset role;

do $$
begin
  assert (select banderas #> '{censo,orden_columnas}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000350b1') is null, 'A restableció la suya';
  assert (select banderas #> '{censo,orden_columnas,0}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000350b2') = '"valoraciones"',
    'lo de B quedó en B';
end $$;

rollback;
