-- Pruebas de 1470: al buscar la matrícula del suplente de fuera solo se toca a la gente del propio servicio. Dos hospitales
-- («a» y «b») y otro servicio del «a» («e»).
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.pide(p_nombre text, p_matricula text, p_mas jsonb default '{}', out suplente uuid, out codigo text, out hint text, out detalle text)
language plpgsql as $$
begin
  suplente := app.fn_guardar_ausencia(null, pg_temp.id_de(current_setting('prueba.h'), 4), jsonb_build_object('tipo', 'vacaciones',
    'desde', '2031-01-06', 'hasta', '2031-01-10', 'suplente', null,
    'fuera', jsonb_build_object('nombre', p_nombre, 'matricula', p_matricula) || p_mas), '{}') ->> 'suplente';
exception when others then
  get stacked diagnostics codigo = returned_sqlstate, hint = pg_exception_hint, detalle = pg_exception_detail;
end $$;
-- Apartar un renglón deja su marca en xmax, aunque después se rechace.
create function pg_temp.marca(p uuid) returns text language sql security definer as $$ select x.xmax::text from public.personal x where x.id = p $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

do $$
declare h text; s uuid; v_marca text; r record;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe'), set_config('prueba.h', h, true);
    r := pg_temp.pide('Dr. Prueba Uno', '99001122');
    assert r.suplente is not null, 'cada hospital da de alta al suyo: ' || r;
    if h = 'a' then s := r.suplente; end if;
  end loop;

  v_marca := pg_temp.marca(s);
  perform pg_temp.entrar('e', 'jefe'), set_config('prueba.h', 'e', true);
  r := pg_temp.pide('Dr. Prueba Uno', '99001122', jsonb_build_object('misma', s));
  assert r.codigo = '23505' and r.hint = '' and r.detalle = '', 'es única en el hospital, sin decir de quién: ' || r;
  assert pg_temp.marca(s) = v_marca, 'y al del otro servicio no se le tocó';

  -- En su propio servicio sigue pidiendo confirmar.
  perform pg_temp.entrar('a', 'jefe'), set_config('prueba.h', 'a', true);
  r := pg_temp.pide('Dr. Prueba Dos', '99001122');
  assert r.hint = 'confirmar_suplente' and r.detalle::jsonb ->> 'id' = s::text, 'la del propio servicio: ' || r;
end $$;
rollback;
