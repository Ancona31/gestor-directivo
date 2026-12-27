-- 1460 · Todo acceso lleva una persona elegida, y lo exige la base. Con dos hospitales (a y b): la tabla, el canje y cada
-- lectura; los accesos de una persona y de la computadora del piso siguen, cada uno solo con lo de su hospital. Las demás
-- entradas no usan estos enlaces y tienen su prueba: registro con enlace o QR (1003), programación (1394), colegiada
-- (1415 y 990), proveedores (818), tele de turnos (1432), nombre y PIN (080, 801 y 802).
begin;
\ir lib/dos_hospitales.sql
\ir lib/computadora_del_piso.sql

create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  return 'bien';
end $$;
-- Cada equipo de la prueba: su número (del 21 en adelante) en el hospital h.
create function pg_temp.soy(h text, n int) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id_de(h, n)::text, true), set_config('request.jwt.claims', '', true) $$;
create function pg_temp.lee() returns bigint language sql as $$
  select (select count(*) from public.personal) + (select count(*) from public.personal_lista) + (select count(*) from public.servicios)
       + (select count(*) from public.unidades) + (select count(*) from public.estancias) + (select count(*) from public.pacientes)
       + (select count(*) from public.configuracion_servicio) + (select count(*) from public.sesiones_dispositivo) $$;
create temp table tokens (hospital text, tipo text, valor text, primary key (hospital, tipo));
grant select on tokens to public;
grant execute on all functions in schema pg_temp to public;
insert into auth.users (id, is_anonymous) select pg_temp.id_de(h, n), true from unnest(array['a', 'b']) h, generate_series(21, 29) n;

-- ── La tabla: sin persona no hay enlace vigente, en ningún ámbito ni hospital ──
do $$
declare
  h text;
  x public.ambito_acceso;
begin
  foreach h in array array['a', 'b'] loop
    foreach x in array enum_range(null::public.ambito_acceso) loop
      assert pg_temp.error_de(format($q$insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash)
        values (%L, %L, %L, sha256('1460 nuevo'))$q$, pg_temp.id_de(h), pg_temp.id_de(h), x)) = '23514', h || ': crear, ' || x;
      -- Uno de la historia no se vuelve a encender.
      perform pg_temp.enlace_sin_persona(pg_temp.id_de(h), x);
      assert pg_temp.error_de(format($q$update privado.enlaces_acceso set revocado_en = null
        where servicio_id = %L and ambito = %L and personal_id is null and not para_piso$q$, pg_temp.id_de(h), x)) = '23514',
        h || ': encender, ' || x;
    end loop;
  end loop;
  assert not exists (select from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = 'crear_enlace'),
    'solo quedan crear_enlace_persona y crear_enlace_piso';
end $$;

-- ── Lo que sí se puede: el enlace de una persona y el de la computadora del piso ──
insert into tokens select h, 'persona', app.crear_enlace_persona(pg_temp.id_de(h, 5)) from unnest(array['a', 'b']) h;
insert into tokens select h, 'piso', app.crear_enlace_piso(pg_temp.id_de(h)) from unnest(array['a', 'b']) h;
do $$
declare
  h text;
  s public.sesiones_dispositivo;
  t record;
begin
  foreach h in array array['a', 'b'] loop
    select max(k.valor) filter (where k.tipo = 'persona') as persona, max(k.valor) filter (where k.tipo = 'piso') as piso into t
      from tokens k where k.hospital = h;
    s := app.canjear_enlace(t.persona, pg_temp.id_de(h, 21), 'Teléfono', null);
    assert s.personal_declarado_id = pg_temp.id_de(h, 5) and s.nombre_fijo and not s.compartida and s.servicio_id = pg_temp.id_de(h), h;
    s := app.canjear_enlace(t.piso, pg_temp.id_de(h, 22), 'Computadora', null);
    assert s.personal_declarado_id is null and s.compartida and app.estado_de_sesion(s) = 'bloqueada', h || ': pide a la persona';
  end loop;
end $$;
set local role authenticated;
do $$
declare
  h text;
  vecino text;
begin
  foreach h in array array['a', 'b'] loop
    vecino := case h when 'a' then 'b' else 'a' end;
    -- En su teléfono, con su nombre.
    perform pg_temp.soy(h, 21);
    assert app.servicio_id() = pg_temp.id_de(h) and app.personal_declarado() = pg_temp.id_de(h, 5), h;
    assert exists (select from public.personal) and exists (select from public.estancias), h || ': lee lo suyo';
    assert not exists (select from public.personal where servicio_id <> pg_temp.id_de(h))
       and not exists (select from public.estancias where servicio_id <> pg_temp.id_de(h)), h || ': nada de otro';
    -- En la computadora del piso: nada hasta que alguien entra; y solo alguien de ese servicio.
    perform pg_temp.soy(h, 22);
    assert app.servicio_id() is null and (select count(*) from public.personal) + (select count(*) from public.estancias) = 0, h;
    assert pg_temp.error_de(format('select pg_temp.entrar_al_piso(%L)', pg_temp.id_de(vecino, 5))) = '42501', h || ': persona vecina';
    perform pg_temp.entrar_al_piso(pg_temp.id_de(h, 5));
    assert app.servicio_id() = pg_temp.id_de(h) and app.personal_declarado() = pg_temp.id_de(h, 5) and exists (select from public.estancias), h;
    assert not exists (select from public.estancias where servicio_id <> pg_temp.id_de(h)), h || ': nada de otro';
  end loop;
end $$;
reset role;

-- ── El canje y cada lectura lo comprueban por su cuenta, aunque la tabla no lo impidiera ──
savepoint sin_regla;
alter table privado.enlaces_acceso drop constraint enlaces_acceso_con_persona;
do $$
declare
  h text;
  x public.ambito_acceso;
  t text;
  n int;
begin
  foreach h in array array['a', 'b'] loop
    n := 23;
    foreach x in array enum_range(null::public.ambito_acceso) loop
      continue when x::text not in ('personal', 'quirofano', 'kiosko', 'pantalla');
      t := pg_temp.enlace_sin_persona(pg_temp.id_de(h), x);
      update privado.enlaces_acceso set revocado_en = null where token_hash = sha256(convert_to(t, 'UTF8'));
      assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)', t, pg_temp.id_de(h, n))) = '28000', h || ': canje, ' || x;
      assert not exists (select from public.sesiones_dispositivo where id = pg_temp.id_de(h, n)), 'ni deja sesión';
      -- Un equipo que ya estuviera abierto así: cerrado.
      perform pg_temp.abrir_sin_persona(t, pg_temp.id_de(h, n), 'Equipo', null);
      insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en) values (pg_temp.id_de(h, n), now(), now());
      assert (select app.estado_de_sesion(s) from public.sesiones_dispositivo s where s.id = pg_temp.id_de(h, n)) = 'cerrada', h || ', ' || x;
      n := n + 1;
    end loop;
    assert n = 27, 'los cuatro ámbitos';
  end loop;
end $$;
set local role authenticated;
do $$
declare
  h text;
  n int;
begin
  foreach h in array array['a', 'b'] loop
    for n in 23..26 loop
      perform pg_temp.soy(h, n);
      assert app.servicio_id() is null and app.unidad_id() is null and app.ambito() is null and (app.sesion()).id is null, h || n;
      assert pg_temp.lee() = 0, format('%s%s lee %s', h, n, pg_temp.lee());
      -- Ni eligiendo un nombre después, ni con funciones que escriben.
      assert pg_temp.error_de(format('select app.declarar_personal(%L)', pg_temp.id_de(h, 5))) = '42501', h || n;
      assert pg_temp.error_de(format('select pg_temp.entrar_al_piso(%L)', pg_temp.id_de(h, 5))) = '42501', h || n;
      assert pg_temp.error_de($q$select app.fn_tomar_turno('9900000001', 'HEGG560427MVZRRL04', 'Persona Prueba', 'duda', 'tablet')$q$) = '42501', h || n;
    end loop;
    -- Los de una persona y el del piso, como antes.
    perform pg_temp.soy(h, 21);
    assert app.servicio_id() = pg_temp.id_de(h), h;
    perform pg_temp.soy(h, 22);
    assert app.servicio_id() = pg_temp.id_de(h), h;
  end loop;
end $$;
reset role;
-- Contraprueba: el mismo equipo, con su persona, sí abre.
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen, nombre_fijo, personal_declarado_id)
  select pg_temp.id_de('a', 27), servicio_id, unidad_id, ambito, enlace_id, origen, true, pg_temp.id_de('a', 5)
    from public.sesiones_dispositivo where id = pg_temp.id_de('a', 23);
set local role authenticated;
select pg_temp.soy('a', 27);
do $$ begin assert app.servicio_id() = pg_temp.id_de('a') and pg_temp.lee() > 0, 'contraprueba'; end $$;
reset role;
rollback to savepoint sin_regla;

-- ── Regenerar o apagar los de un hospital no toca los del otro ─────────────────
select app.crear_enlace_piso(pg_temp.id_de('a')) is not null, app.crear_enlace_persona(pg_temp.id_de('a', 5)) is not null;
do $$
begin
  assert (select bool_and(revocada_en is not null) from public.sesiones_dispositivo where id in (pg_temp.id_de('a', 21), pg_temp.id_de('a', 22)));
  assert (select bool_and(revocada_en is null) from public.sesiones_dispositivo where id in (pg_temp.id_de('b', 21), pg_temp.id_de('b', 22)));
end $$;

-- ── Ninguna otra entrada depende de estos enlaces ──────────────────────────────
-- Quien los lea o escriba está aquí; una función nueva en la lista se revisa: debe exigir a la persona.
do $$
declare
  v text;
begin
  select string_agg(p.proname, ' ' order by p.proname) into v
    from pg_proc p where p.pronamespace in ('app'::regnamespace, 'privado'::regnamespace, 'public'::regnamespace)
     and p.prosrc ~ 'enlaces_acceso';
  assert v = 'baja_cierra_accesos canjear_enlace crear_enlace_persona crear_enlace_piso enlace_apagado enlaces_del_personal '
    'fn_cerrar_todos_mis_accesos fn_revocar_enlace_persona iniciar_plazo_transicion mantener_accesos_servicio '
    'registrar_limite_anonimos resumen_accesos_del_servicio vigilar_rafaga', v;
end $$;

rollback;
