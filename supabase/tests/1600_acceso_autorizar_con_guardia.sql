-- 1600 · Autorizar a un residente con su grado, su guardia y su periodo: vale desde las 07:00 siguientes o desde su primer
-- día; sin guardia también; lo que otra persona resolvió distinto se dice; la vecina no ve, no toca ni presta guardias.
begin;
\ir lib/acceso_dos_hospitales.sql
insert into privado.solicitudes_acceso (id, unidad_id, servicio_id, invitacion_id, nombre, nombre_buscable, categoria, grado, rotante, equipo)
select pg_temp.k(h || n), i.unidad_id, i.servicio_id, i.id, 'Solicita Ficticio ' || n, 'solicita ficticio ' || n, 'residente',
       case when n <> 4 then 'R1' end, n in (3, 4, 5), sha256(convert_to(h || n, 'UTF8'))
  from privado.invitaciones_registro i
  join (values ('a', 'sa'), ('b', 'sb')) x(h, s) on i.servicio_id = pg_temp.k(x.s), generate_series(1, 7) n
 where i.revocado_en is null;
create function pg_temp.dia(h text) returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.dia_de_guardia_de(pg_temp.k('s' || h), now()) $$;
create function pg_temp.hoy(h text) returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.hoy_del_servicio(pg_temp.k('s' || h)) $$;
-- {estado, grado, rotante, inicio, fin, guardia, desde} de una solicitud y su residente, sin pasar por quien mira.
create function pg_temp.quedo(x text) returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('estado', s.estado, 'grado', r.grado, 'rotante', r.rotante, 'inicio', r.inicio_rotacion,
    'fin', r.fin_rotacion, 'guardia', g.nombre, 'desde', a.desde, 'servicio', p.servicio_id = s.servicio_id)
    from privado.solicitudes_acceso s
    left join public.residentes r on r.personal_id = s.personal_id
    left join public.personal p on p.id = s.personal_id
    left join public.guardia_asignaciones a on a.residente_id = s.personal_id and a.anulado_en is null
    left join public.guardias g on g.id = a.guardia_id
   where s.id = pg_temp.k(x) $$;
create function pg_temp.pista(q text) returns text language sql as $$ select pg_temp.falla(q) ->> 'pista' $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare
  v_desde date := pg_temp.dia('a') + 1;
  h date := pg_temp.hoy('a');
  q text := 'select app.fn_autorizar_residente(pg_temp.k(%L), %L, %s)';
begin
  perform pg_temp.soy('ana');
  -- Del servicio: con el grado corregido y su guardia, desde las 07:00 siguientes.
  assert app.fn_autorizar_residente(pg_temp.k('a1'), 'R6', pg_temp.k('g-aB')) = 1;
  assert pg_temp.quedo('a1') = jsonb_build_object('estado', 'autorizada', 'grado', 'R6', 'rotante', false, 'inicio', null,
    'fin', null, 'guardia', 'B', 'desde', v_desde, 'servicio', true), pg_temp.quedo('a1')::text;
  -- «Asignar después».
  assert app.fn_autorizar_residente(pg_temp.k('a2'), 'R1') = 1;
  assert pg_temp.quedo('a2') @> '{"estado": "autorizada", "grado": "R1", "guardia": null}';
  -- Rotante: sin periodo, al revés, ya pasado o a medias, no; nada se escribe.
  assert pg_temp.pista(format(q, 'a3', 'R1', 'null')) = 'periodo';
  assert pg_temp.pista(format(q, 'a3', 'R1', format('null, %L', h))) = 'periodo';
  assert pg_temp.pista(format(q, 'a3', 'R1', format('null, %L, %L', h + 5, h + 4))) = 'periodo';
  assert pg_temp.pista(format(q, 'a3', 'R1', format('null, %L, %L', h - 9, h - 1))) = 'periodo';
  assert pg_temp.pista(format(q, 'a6', 'R1', format('null, %L, %L', h, h + 9))) = 'periodo', 'el del servicio no lleva periodo';
  -- El que se registró sin grado (página de antes): hay que elegirlo.
  assert pg_temp.pista(format('select app.fn_autorizar_residente(pg_temp.k(%L), null, null, %L, %L)', 'a4', h, h + 9)) = 'falta_grado';
  assert pg_temp.pista(format(q, 'a4', 'R9', format('null, %L, %L', h, h + 9))) = 'falta_grado';
  -- Una guardia de otro hospital no existe aquí.
  assert pg_temp.pista(format(q, 'a6', 'R1', format('%L', pg_temp.k('g-bA')))) = 'guardia';
  assert pg_temp.quedo('a3') ->> 'estado' = 'pendiente' and pg_temp.quedo('a4') ->> 'estado' = 'pendiente'
     and pg_temp.quedo('a6') ->> 'estado' = 'pendiente';
  -- Empieza después: entra a su guardia ese día. Ya empezó: desde las 07:00 siguientes.
  assert app.fn_autorizar_residente(pg_temp.k('a3'), 'R1', pg_temp.k('g-aA'), h + 10, h + 40) = 1;
  assert pg_temp.quedo('a3') @> jsonb_build_object('rotante', true, 'inicio', h + 10, 'fin', h + 40, 'guardia', 'A', 'desde', h + 10);
  assert app.fn_autorizar_residente(pg_temp.k('a4'), 'R3', pg_temp.k('g-aC'), h - 5, h) = 1;
  assert pg_temp.quedo('a4') @> jsonb_build_object('grado', 'R3', 'inicio', h - 5, 'fin', h, 'guardia', 'C', 'desde', v_desde);
  -- Apagada la protección: lo ya resuelto se salta.
  assert app.fn_autorizar_residente(pg_temp.k('a2'), 'R2') = 0 and pg_temp.quedo('a2') ->> 'grado' = 'R1';
end $$;

-- Dos a la vez, con la protección encendida.
do $$
declare
  f jsonb;
  h date := pg_temp.hoy('a');
  v5 jsonb := jsonb_build_object(pg_temp.k('a5'), 'pendiente');
  v6 jsonb := jsonb_build_object(pg_temp.k('a6'), 'pendiente');
begin
  perform pg_temp.proteger(true);
  perform pg_temp.soy('ana');
  assert app.fn_autorizar_residente(pg_temp.k('a5'), 'R2', pg_temp.k('g-aA'), h, h + 30, v5) = 1;
  assert app.fn_autorizar_residente(pg_temp.k('a5'), 'R2', pg_temp.k('g-aA'), h, h + 30, v5) = 1, 'repetir contesta lo mismo';
  perform pg_temp.soy('beto');
  assert app.fn_autorizar_residente(pg_temp.k('a5'), 'R2', pg_temp.k('g-aA'), h, h + 30, v5) = 1, 'lo mismo de los dos';
  f := pg_temp.falla(format('select app.fn_autorizar_residente(%L, %L, %L, %L, %L, %L)', pg_temp.k('a5'), 'R2', pg_temp.k('g-aB'), h, h + 30, v5));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,ahora}' = 'autorizada'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia', f::text;
  assert pg_temp.quedo('a5') ->> 'guardia' = 'A';
  -- Ana no la autorizó; Beto la veía en espera. A propósito, desde las no autorizadas, sí.
  perform pg_temp.soy('ana');
  assert app.fn_rechazar_solicitudes(array[pg_temp.k('a6')], v6) = 1;
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format('select app.fn_autorizar_residente(%L, %L, %L, null, null, %L)', pg_temp.k('a6'), 'R1', pg_temp.k('g-aB'), v6));
  assert f #>> '{detalle,datos,0,ahora}' = 'rechazada', f::text;
  assert app.fn_autorizar_residente(pg_temp.k('a6'), 'R1', pg_temp.k('g-aB'), null, null, jsonb_build_object(pg_temp.k('a6'), 'rechazada')) = 1;
  assert pg_temp.quedo('a6') @> '{"estado": "autorizada", "guardia": "B"}';
  assert pg_temp.pista(format('select app.fn_autorizar_residente(%L, %L, null, null, null, %L)', pg_temp.k('a7'), 'R1', '{}')) = 'falta_visto';
end $$;

-- En una lista de los de base, un residente no pasa sin su guardia. La vecina y quien no tiene jefatura.
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.pista(format('select app.fn_autorizar_solicitudes(array[%L]::uuid[])', pg_temp.k('a7'))) = 'residente_con_guardia';
  perform pg_temp.soy('vera');
  assert app.fn_autorizar_residente(pg_temp.k('a7'), 'R1') = 0 and app.fn_autorizar_residente(pg_temp.k('a5'), 'R1') = 0;
  assert app.fn_autorizar_residente(pg_temp.k('b1'), 'R1', pg_temp.k('g-bA')) = 1;
  assert pg_temp.quedo('b1') @> '{"guardia": "A", "servicio": true}' and pg_temp.quedo('a7') ->> 'estado' = 'pendiente';
  perform pg_temp.soy('caro');
  assert pg_temp.falla(format('select app.fn_autorizar_residente(%L, %L)', pg_temp.k('a7'), 'R1')) ->> 'codigo' = '42501';
end $$;

-- Cambiar después solo el último día: el primero se conserva mientras le corresponda.
do $$
declare h date := pg_temp.hoy('a');
begin
  perform pg_temp.soy('ana');
  perform app.fn_cambiar_rotacion(pg_temp.k('a3'), true, h + 60);
  assert pg_temp.quedo('a3') @> jsonb_build_object('inicio', h + 10, 'fin', h + 60);
  perform app.fn_cambiar_rotacion(pg_temp.k('a3'), true, h + 5);
  assert pg_temp.quedo('a3') @> jsonb_build_object('inicio', null, 'fin', h + 5);
  perform app.fn_cambiar_rotacion(pg_temp.k('a5'), false, null);
  assert pg_temp.quedo('a5') @> '{"rotante": false, "inicio": null, "fin": null, "guardia": "A"}';
end $$;
reset role;

-- El formulario: un rotante manda su grado; el de una página de antes, sin él, sigue llegando.
do $$ begin
  assert (select count(*) from pg_constraint where conrelid = 'privado.solicitudes_acceso'::regclass and conname = 'solicitudes_acceso_grado_check') = 1;
  update privado.solicitudes_acceso set grado = 'R8', rotante = true where id = pg_temp.k('a7');
  assert pg_temp.falla(format('update privado.solicitudes_acceso set grado = null, rotante = false where id = %L', pg_temp.k('a7'))) ->> 'codigo' = '23514';
  assert pg_temp.falla(format('update public.residentes set inicio_rotacion = current_date, fin_rotacion = null where personal_id = %L', pg_temp.k('res-a1'))) ->> 'codigo' = '23514';
end $$;
rollback;
