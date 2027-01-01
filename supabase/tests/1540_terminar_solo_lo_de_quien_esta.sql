-- 1540 · «Terminar» y «Bloquear ahora» solo cierran lo de quien los tocó. Con dos hospitales, dos servicios en cada uno, y todos los equipos.
begin;
\ir lib/dos_hospitales.sql

-- Toca «Terminar» en el equipo `quien`, desde la pantalla de la persona `n` (o lo que diga `dato`).
create function pg_temp.termina(h text, quien text, n int, dato text default null) returns void language plpgsql as $$
begin
  perform pg_temp.entrar(h, quien);
  perform set_config('request.headers', case when n is null and dato is null then '{"host": "x"}'
    else jsonb_build_object('host', 'x', 'x-persona-de-la-pestana', coalesce(dato, app.resumen_de_persona(pg_temp.id_de(h, n))))::text end, true);
  set local role authenticated;
  perform app.fn_bloquear_ahora();
  reset role;
end $$;
-- Cómo quedó: bloqueado o abierto, quién está y qué se anotó.
create function pg_temp.quedo(h text, n int) returns text language sql as $$
  select concat_ws(' ', case when a.bloqueada_en is null then 'abierto' else 'bloqueado' end, coalesce(right(s.personal_declarado_id::text, 1), 'nadie'),
                   (select string_agg(e.tipo || ':' || coalesce(right(e.personal_id::text, 1), 'nadie'), ',' order by e.id) from public.eventos_acceso e
                     where e.sesion_id = s.id and e.servicio_id = s.servicio_id and e.tipo in ('terminar_piso', 'bloqueo_manual')))
    from public.sesiones_dispositivo s join privado.actividad_sesiones a on a.sesion_id = s.id
   where s.id = pg_temp.id_de(h, n) $$;
-- Vuelve a estar quien estaba, sin nada anotado.
create function pg_temp.otra_vez(h text, n int, persona int) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.eventos_acceso where sesion_id = pg_temp.id_de(h, n);
  update public.sesiones_dispositivo set personal_declarado_id = pg_temp.id_de(h, persona) where id = pg_temp.id_de(h, n);
  update privado.actividad_sesiones set bloqueada_en = null, desbloqueada_en = now() where sesion_id = pg_temp.id_de(h, n);
  set local session_replication_role = origin;
end $$;

do $$
declare
  h text;
  v text;
  p record;
  v_otros text;
  v_vecinas constant text := $q$ select string_agg(pg_temp.quedo(x, p.n), '|' order by x, p.n)
    from unnest(array['a', 'b', 'e', 'f']) x, personas p where p.ambito is not null and x <> $1 $q$;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    for p in select * from personas where ambito is not null loop perform pg_temp.otra_vez(h, p.n, case p.n when 8 then 5 else p.n end); end loop;
  end loop;
  foreach h in array array['a', 'b', 'e', 'f'] loop
    execute v_vecinas into v_otros using h;

    -- La computadora del piso, con el residente (5).
    perform pg_temp.termina(h, 'computadora', 4);
    assert pg_temp.quedo(h, 8) = 'abierto 5', h || ': el de otra persona no hace nada: ' || pg_temp.quedo(h, 8);
    perform pg_temp.termina(h, 'computadora', null, app.resumen_de_persona(pg_temp.id_de(translate(h, 'abef', 'baba'), 5)));
    assert pg_temp.quedo(h, 8) = 'abierto 5', h || ': el de la vecina no hace nada: ' || pg_temp.quedo(h, 8);
    perform pg_temp.termina(h, 'computadora', 5);
    assert pg_temp.quedo(h, 8) = 'bloqueado nadie terminar_piso:5', h || ': el suyo: ' || pg_temp.quedo(h, 8);
    -- Repetirlo deja lo mismo: nadie, y ningún nombre nuevo.
    perform pg_temp.termina(h, 'computadora', 5);
    assert pg_temp.quedo(h, 8) = 'bloqueado nadie terminar_piso:5,terminar_piso:nadie', h || ': repetido: ' || pg_temp.quedo(h, 8);
    -- Sin saber de quién es la pantalla: se cierra, sin nombre.
    perform pg_temp.otra_vez(h, 8, 5);
    perform pg_temp.termina(h, 'computadora', null, 'sin-decir');
    assert pg_temp.quedo(h, 8) = 'bloqueado nadie terminar_piso:nadie', h || ': sin decir: ' || pg_temp.quedo(h, 8);
    -- Una app de antes, que no manda el dato: igual que siempre.
    perform pg_temp.otra_vez(h, 8, 5);
    perform pg_temp.termina(h, 'computadora', null);
    assert pg_temp.quedo(h, 8) = 'bloqueado nadie terminar_piso:5', h || ': sin el dato: ' || pg_temp.quedo(h, 8);

    -- El equipo de una persona: se bloquea y sigue siendo suyo.
    for p in select * from personas where ambito is not null and n <> 8 loop
      perform pg_temp.termina(h, p.quien, case p.n when 5 then 4 else 5 end);
      assert pg_temp.quedo(h, p.n) = 'abierto ' || p.n, format('%s %s: el de otra persona: %s', h, p.quien, pg_temp.quedo(h, p.n));
      foreach v in array array[app.resumen_de_persona(pg_temp.id_de(h, p.n)), 'sin-decir', 'sin-nombre', null] loop
        perform pg_temp.otra_vez(h, p.n, p.n);
        perform pg_temp.termina(h, p.quien, null, v);
        assert pg_temp.quedo(h, p.n) = format('bloqueado %s bloqueo_manual:%s', p.n, p.n), format('%s %s, con %s: %s', h, p.quien, v, pg_temp.quedo(h, p.n));
      end loop;
    end loop;

    execute v_vecinas into v using h;
    assert v = v_otros, h || ': a los otros servicios no les pasa nada';
  end loop;
end $$;
rollback;
