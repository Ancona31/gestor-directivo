-- 1481 · La matrícula del médico de base es obligatoria al registrarse; al autorizar entra con la persona. Si ya es de
-- alguien, no se le dice a quien se registra y sí a la jefatura. Hospital a: Ana (titular), Beto (suplente), Caro (de base) y
-- otro servicio (Sara, med-o). Hospital b: Vera (titular).
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_otro_servicio.sql
create function pg_temp.pide(x text, nombre text, matricula text, s text default 'sa', categoria text default 'medico_base',
                             grado text default null) returns text language sql security definer as $$
  select app.fn_registrar_solicitud((select i.codigo from privado.invitaciones_registro i where i.servicio_id = pg_temp.k(s) and i.revocado_en is null),
    pg_temp.k('sol-' || x), nombre, categoria, grado, false, encode(sha256(convert_to(x, 'UTF8')), 'hex'),
    sha256(convert_to('equipo-' || x, 'UTF8')), null, matricula) $$;
create function pg_temp.bandeja(x text) returns jsonb language sql as $$
  select to_jsonb(r) from app.solicitudes_de_mi_servicio() r where r.id = pg_temp.k('sol-' || x) $$;
create function pg_temp.autoriza(variadic x text[]) returns integer language sql as $$
  select app.fn_autorizar_solicitudes(array(select pg_temp.k('sol-' || y) from unnest(x) y)) $$;
create function pg_temp.no(q text) returns text language sql as $$ select pg_temp.falla(q) ->> 'codigo' || ' ' || coalesce(pg_temp.falla(q) ->> 'pista', '') $$;
create function pg_temp.pon(p text, m text) returns void language sql security definer as $$
  update public.medicos_base set matricula = m where personal_id = pg_temp.k(p) $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.pon('caro', '14810001'), pg_temp.pon('med-o', '14810002'), pg_temp.pon('med-b', '14810003');

-- 1. Sin ella no se termina; a los demás no se les pide.
do $$
begin
  assert pg_temp.no($q$select pg_temp.pide('x', 'Nora Nueva', null)$q$) = '22023 matricula';
  assert pg_temp.no($q$select pg_temp.pide('x', 'Nora Nueva', ' - ')$q$) = '22023 matricula';
  assert pg_temp.no($q$select pg_temp.pide('x', 'Nora Nueva', '1234')$q$) = '22023 matricula';
  assert pg_temp.no($q$select pg_temp.pide('x', 'Nora Nueva', '12a456')$q$) = '22023 matricula';
  assert pg_temp.no($q$select pg_temp.pide('x', 'Rita Residente', '14819999', 'sa', 'residente', 'R1')$q$) = '22023 matricula';
  assert pg_temp.pide('resi', 'Rita Residente', null, 'sa', 'residente', 'R1') = 'recibida';
  assert pg_temp.pide('nora', 'Nora Nueva', ' 1481-1001 ') = 'recibida';
  -- La de alguien del servicio, la de otro servicio, la de otro hospital y la misma dos veces: la misma respuesta.
  assert pg_temp.pide('caro', 'Zulema Distinta', '14810001') = 'recibida';
  assert pg_temp.pide('otro', 'Yago Diverso', '14810002') = 'recibida';
  assert pg_temp.pide('vecino', 'Wilfrido Ajeno', '14810003') = 'recibida';
  assert pg_temp.pide('dos1', 'Úrsula Primera', '14811002') = 'recibida';
  assert pg_temp.pide('dos2', 'Tadeo Segundo', '14811002') = 'recibida';
  assert pg_temp.pide('b', 'Boris del Hospital Vecino', '14811001', 'sb') = 'recibida', 'otro hospital, la misma matrícula';
end $$;

-- 2. Lo que ve la jefatura.
set local role authenticated;
do $$
declare q text;
begin
  foreach q in array array['ana', 'beto'] loop
    perform pg_temp.soy(q);
    assert pg_temp.bandeja('nora') @> '{"matricula": "14811001", "matricula_de": null, "parecido_nombre": null}', pg_temp.bandeja('nora')::text;
    assert pg_temp.bandeja('caro') @> '{"matricula_de": "persona", "parecido_nombre": "Caro Ficticia", "parecido_tipo": "medico_base", "parecido_es_solicitud": false}';
    assert pg_temp.bandeja('otro') @> '{"matricula_de": "otro_servicio", "parecido_nombre": null}' and pg_temp.bandeja('otro')::text !~ 'Médico de Otro', 'sin decir quién';
    assert pg_temp.bandeja('vecino') @> '{"matricula_de": null}', 'la de otro hospital no estorba';
    assert pg_temp.bandeja('dos1') @> '{"matricula_de": "solicitud", "parecido_nombre": "Tadeo Segundo", "parecido_es_solicitud": true}';
    assert pg_temp.bandeja('dos2') @> '{"matricula_de": "solicitud", "parecido_nombre": "Úrsula Primera"}';
    assert pg_temp.bandeja('resi') @> '{"matricula": null, "matricula_de": null}';
    assert pg_temp.bandeja('b') is null, 'la del otro hospital no se ve';
  end loop;
  perform pg_temp.soy('vera');
  assert (select count(*) from app.solicitudes_de_mi_servicio()) = 1 and pg_temp.bandeja('b') @> '{"matricula_de": null}';
  perform pg_temp.soy('sara');
  assert not exists (select from app.solicitudes_de_mi_servicio());
end $$;

-- 3. Autorizar: entra con su matrícula; la repetida no entra y nada queda a medias.
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.no($q$select pg_temp.autoriza('caro')$q$) = '23505 ';
  assert pg_temp.no($q$select pg_temp.autoriza('otro')$q$) = '23505 ';
  assert pg_temp.no($q$select pg_temp.autoriza('nora', 'caro')$q$) = '23505 ', 'juntas, ninguna';
  assert pg_temp.fila('public.personal', format('id in (%L, %L)', pg_temp.k('sol-nora'), pg_temp.k('sol-caro'))) = '[]';
  assert pg_temp.autoriza('b') = 0, 'la del otro hospital, no';
  assert pg_temp.autoriza('nora', 'vecino') = 2 and pg_temp.autoriza('dos1') = 1;
  assert pg_temp.fila('public.medicos_base', format('personal_id = %L', pg_temp.k('sol-nora'))) -> 0 ->> 'matricula' = '14811001';
  assert pg_temp.bandeja('dos2') @> '{"matricula_de": "persona", "parecido_nombre": "Úrsula Primera"}', 'la otra ya es de quien entró';
  assert pg_temp.no($q$select pg_temp.autoriza('dos2')$q$) = '23505 ';
  perform pg_temp.soy('vera');
  assert pg_temp.autoriza('b') = 1, 'en su hospital sí';
end $$;
reset role;

-- 4. De baja, y suplente de fuera: se dice cuál es.
update public.personal set activo = false where id = pg_temp.k('caro');
update public.medicos_base set de_fuera = true, orden_rol = null where personal_id = pg_temp.k('sol-dos1');
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.bandeja('caro') @> '{"matricula_de": "baja", "parecido_nombre": "Caro Ficticia"}';
  assert pg_temp.no($q$select pg_temp.autoriza('caro')$q$) = '23505 ';
  assert pg_temp.no($q$select pg_temp.autoriza('dos2')$q$) = '23505 matricula_de_suplente';
end $$;
reset role;

-- 5. Ningún médico de base nuevo sin matrícula; quien ya estaba sin ella se queda igual y su ficha se sigue cambiando.
do $$
begin
  alter table public.medicos_base disable trigger con_matricula;
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values (pg_temp.k('viejo'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Viejo Sin');
  insert into public.medicos_base (personal_id, unidad_id, servicio_id) values (pg_temp.k('viejo'), pg_temp.k('ua'), pg_temp.k('sa'));
  alter table public.medicos_base enable trigger con_matricula;
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values (pg_temp.k('nuevo'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Nuevo Sin');
  assert pg_temp.no(format('insert into public.medicos_base (personal_id, unidad_id, servicio_id) values (%L, %L, %L)',
    pg_temp.k('nuevo'), pg_temp.k('ua'), pg_temp.k('sa'))) = '23502 falta_matricula';
  -- Una solicitud de antes, sin matrícula.
  update privado.solicitudes_acceso set matricula = null, estado = 'pendiente', resuelta_en = null where id = pg_temp.k('sol-otro');
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert app.fn_editar_persona(pg_temp.k('viejo'), 'turno', 'matutino') @> '{"igual": false}';
  assert app.fn_editar_persona(pg_temp.k('viejo'), 'nombre_completo', 'Viejo Sin Matrícula') @> '{"igual": false}';
  assert pg_temp.no($q$select pg_temp.autoriza('otro')$q$) = '23502 falta_matricula';
end $$;
reset role;

-- 6. A los 30 días se borra con su nombre, solo en su servicio.
update privado.solicitudes_acceso set resuelta_en = now() - interval '31 days' where estado = 'autorizada' and matricula is not null;
do $$
begin
  perform app.mantener_registro_servicio(pg_temp.k('sa'));
  assert not exists (select from privado.solicitudes_acceso where servicio_id = pg_temp.k('sa') and nombre is null and matricula is not null);
  assert (select matricula is null and nombre is null from privado.solicitudes_acceso where id = pg_temp.k('sol-nora'));
  assert (select matricula = '14811001' from privado.solicitudes_acceso where id = pg_temp.k('sol-b')), 'la del otro hospital sigue';
end $$;
rollback;
