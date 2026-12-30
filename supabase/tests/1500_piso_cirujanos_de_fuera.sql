-- Pruebas de 1500: `cirujanos_de_fuera` trae al suplente de fuera mientras suple y al día siguiente, y ninguna otra lista lo trae ya.
-- Dos hospitales («a» y «b») a 25 horas de diferencia: su día nunca es el mismo. Se mueven las fechas, no el reloj.
begin;
\ir lib/dos_hospitales.sql

do $$
begin
  set local session_replication_role = replica;
  update public.unidades set zona_horaria = 'Pacific/Kiritimati' where id = pg_temp.id_de('a');
  update public.unidades set zona_horaria = 'Pacific/Pago_Pago' where id = pg_temp.id_de('b');
  set local session_replication_role = origin;
end $$;

create temp table memoria (clave text primary key, id uuid) on commit drop;
grant all on memoria to authenticated;
create function pg_temp.m(c text) returns uuid language sql as $$ select id from memoria where clave = c $$;
create function pg_temp.hoy(h text) returns date language sql security definer as $$ select app.hoy_del_servicio(pg_temp.id_de(h)) $$;
create function pg_temp.fechas(h text, d int, a int) returns void language sql security definer as $$
  update public.ausentismos set desde = pg_temp.hoy(h) + d, hasta = pg_temp.hoy(h) + a where id = pg_temp.m(h || '_aus') $$;
create function pg_temp.vale(p uuid, h text) returns boolean language sql security definer as $$ select app.medico_tratante_valido(p, pg_temp.id_de(h)) $$;
create function pg_temp.trae(lista jsonb, p uuid) returns boolean language sql as $$
  select exists (select from jsonb_array_elements(lista) x where (x ->> 'id')::uuid = p) $$;
-- `esperado`: suple, termino o null (no se ofrece). Lo demás solo lo trae mientras suple.
create function pg_temp.comprobar(h text, esperado text, caso text) returns void language plpgsql as $$
declare d jsonb; c jsonb; p uuid := pg_temp.m(h);
begin
  perform pg_temp.entrar(h, 'residente');
  d := app.datos_para_ingreso();
  assert d -> 'cirujanos_de_fuera' = case when esperado is null then '[]'::jsonb else jsonb_build_array(
    jsonb_build_object('id', p, 'nombre', 'Dr. Prueba Fuera ' || h, 'termino', esperado = 'termino')) end,
    h || ', ' || caso || ': ' || (d -> 'cirujanos_de_fuera');
  assert pg_temp.trae(d -> 'medicos', p) = (esperado is not distinct from 'suple'), h || ', ' || caso || ': en `medicos`';
  assert d -> 'siguiente_rol' ->> 'id' is distinct from p::text, h || ', ' || caso || ': no entra al rol';
  assert pg_temp.vale(p, h) = (esperado is not distinct from 'suple'), h || ', ' || caso || ': de tratante';
  perform pg_temp.entrar(h, 'jefe');
  c := app.carga_por_medico();
  assert pg_temp.trae(c -> 'medicos', p) = (esperado is not distinct from 'suple'), h || ', ' || caso || ': al reasignar';
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

do $$
declare h text; v jsonb;
begin
  assert pg_temp.hoy('a') > pg_temp.hoy('b'), 'los dos hospitales van en días distintos';
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    v := app.fn_guardar_ausencia(null, pg_temp.id_de(h, 4), jsonb_build_object('tipo', 'vacaciones', 'desde', pg_temp.hoy(h) + 40,
      'hasta', pg_temp.hoy(h) + 44, 'suplente', null, 'fuera', jsonb_build_object('nombre', 'Dr. Prueba Fuera ' || h, 'matricula', '99001595')), '{}');
    insert into memoria values (h, (v ->> 'suplente')::uuid), (h || '_aus', (v ->> 'id')::uuid);
  end loop;
end $$;

do $$
declare h text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.fechas(h, 1, 5);   perform pg_temp.comprobar(h, null, 'aún no empieza');
    perform pg_temp.fechas(h, 0, 5);   perform pg_temp.comprobar(h, 'suple', 'primer día');
    perform pg_temp.fechas(h, -5, 0);  perform pg_temp.comprobar(h, 'suple', 'último día');
    perform pg_temp.fechas(h, -5, -1); perform pg_temp.comprobar(h, 'termino', 'al día siguiente');
    perform pg_temp.fechas(h, -5, -2); perform pg_temp.comprobar(h, null, 'dos días después');
  end loop;
end $$;

-- Lo que se ofrece se acepta al guardar: hoy y ayer. Antier no, y no deja al paciente ingresado.
create function pg_temp.lo_opero(h text, nss text) returns text language plpgsql as $$
begin
  perform pg_temp.entrar(h, 'residente');
  perform app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente de Prueba 1500', 'posquirurgico', nss, '1M1985OR', 'S52.3',
    'Fractura en tres partes', p_lado => 'derecho', p_medico_tratante_id => pg_temp.id_de(h, 4), p_cirujano_id => pg_temp.m(h),
    p_ingreso_en => now());
  return 'aceptado';
exception when sqlstate '22023' then
  return sqlerrm;
end $$;
create function pg_temp.internados_con(nss text) returns bigint language sql as $$
  select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id where p.nss = internados_con.nss $$;
do $$
declare h text; r text;
begin
  foreach h in array array['a', 'b'] loop
    for d in 0..2 loop
      perform pg_temp.fechas(h, -5, -d);
      r := pg_temp.lo_opero(h, '150000000' || d);
      if d < 2 then
        assert r = 'aceptado', h || ', terminó hace ' || d || ' días: ' || r;
      else
        assert r = 'Ese médico no suplía ese día: elige a otro', h || ', antier: ' || r;
      end if;
      assert pg_temp.internados_con('150000000' || d) = case when d < 2 then 1 else 0 end, h || ', terminó hace ' || d || ' días: estancias';
    end loop;
  end loop;
end $$;

-- El mismo último día del calendario, en los dos: hoy en el «b»; en el «a», que va adelante, ya no.
do $$
declare d date := pg_temp.hoy('b');
begin
  perform pg_temp.fechas('b', -3, 0);
  perform pg_temp.fechas('a', d - 3 - pg_temp.hoy('a'), d - pg_temp.hoy('a'));
  perform pg_temp.comprobar('b', 'suple', 'ese día es hoy');
  perform pg_temp.comprobar('a', case pg_temp.hoy('a') - d when 1 then 'termino' end, 'ese día ya pasó');
end $$;

-- Una ausencia anulada no cuenta.
reset role;
update public.ausentismos set desde = pg_temp.hoy('a') - 5, hasta = pg_temp.hoy('a') - 1, anulado_en = now() where id = pg_temp.m('a_aus');
set local role authenticated;
select pg_temp.comprobar('a', null, 'anulada');
rollback;
