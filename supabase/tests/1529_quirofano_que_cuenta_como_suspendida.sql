-- 1529 · Qué cuenta como suspendida, y lo que el egreso cancela. Dos hospitales con zonas distintas: Ana (jefa)
-- y Beto (suplente) en A; Carla (jefa) en B, la vecina. Todo ficticio.
--  1. Permisos y forma. 2. Antes, en y después de su día. 3. El día es el del servicio. 4. Lo que no cuenta. 5. Los conteos.
--  6. El egreso. 7. La vecina.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/programar_por_hora.sql
\ir lib/egreso_con_cirugia.sql

create function pg_temp.entra(h text) returns void language sql as $$ select pg_temp.soy(case h when 'a' then 'ana' else 'carla' end) $$;
create function pg_temp.vecina(h text) returns void language sql as $$ select pg_temp.soy(case h when 'a' then 'carla' else 'ana' end) $$;
create function pg_temp.hoy(h text) returns date language sql security definer as $$
  select app.hoy_de_la_unidad(pg_temp.k('u' || h)) $$;
-- Internado (o de consulta externa) con cirugía a k días de hoy.
create function pg_temp.con_fecha(n text, h text, k integer, p_origen text default 'piso') returns uuid language plpgsql as $$
begin
  perform pg_temp.programado(n, 'propia-' || h, (select count(*)::integer from t where t.n like 'p-%') / 2, 'matutino', 1, h);
  if p_origen <> 'piso' then
    update public.cirugias set origen = p_origen::public.origen_cirugia where id = pg_temp.t('c-' || n);
  end if;
  if k is not null then
    set local session_replication_role = replica;
    update public.programaciones_quirofano p set fecha = pg_temp.hoy(h) + k,
           inicio = p.inicio + make_interval(days => pg_temp.hoy(h) + k - p.fecha), fin = p.fin + make_interval(days => pg_temp.hoy(h) + k - p.fecha)
     where id = pg_temp.t('p-' || n);
    set local session_replication_role = origin;
  end if;
  return pg_temp.t('e-' || n);
end $$;
create function pg_temp.susp(n text) returns public.cirugia_suspensiones language sql as $$
  select s from public.cirugia_suspensiones s where s.cirugia_id = pg_temp.t('c-' || n) order by s.registrada_en desc, s.id desc limit 1 $$;
create function pg_temp.lista(n text) returns jsonb language sql as $$
  select x from jsonb_array_elements(app.cola_suspendidas()) x where x ->> 'cirugia_id' = pg_temp.t('c-' || n)::text $$;
create function pg_temp.pide(n text, h text) returns void language sql as $$
  update public.cirugias set requiere_material = true where id = pg_temp.t('c-' || n);
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
  select c.unidad_id, c.servicio_id, 'piso', c.id, c.estancia_id, 'Placa ' || n, 'solicitado', pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end)
    from public.cirugias c where c.id = pg_temp.t('c-' || n) $$;
create function pg_temp.pedidos(n text) returns text language sql as $$
  select count(*) filter (where m.anulada_en is null) || ' vivo, ' || count(*) filter (where m.anulada_en is not null) || ' cancelado'
    from public.solicitudes_material m where m.cirugia_id = pg_temp.t('c-' || n) $$;
create function pg_temp.reprograma(n text, h text, k integer) returns text language sql as $$
  select format('select app.fn_ms_reprogramar(%L, %L, %L, ''vespertino'', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true)',
                pg_temp.t('c-' || n), pg_temp.t('propia-' || h), pg_temp.dia('u' || h) + k) $$;
grant execute on all functions in schema pg_temp to public;
update public.unidades set zona_horaria = 'America/Tijuana' where id = pg_temp.k('ub');

-- ── 1. Forma ─────────────────────────────────────────────────────────────────────────────────────
do $$
declare f text; quien text;
begin
  foreach f in array array['app.suspension_cuenta(public.cirugia_suspensiones)', 'app.suspension_poner_cuenta()'] loop
    foreach quien in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(quien, f, 'execute'), quien || ' ' || f;
    end loop;
  end loop;
end $$;

-- ── 2. Antes, en y después de su día: por QR o a mano, suspendida o cancelada; y «Deshacer» ──────
do $$
declare h text; v record; n text; s public.cirugia_suspensiones; i integer := 0;
begin
  foreach h in array array['a', 'b'] loop
    for v in select * from (values (-1, true), (0, true), (1, false), (9, false)) d (dia, cuenta),
                           (values ('suspendida', 'no_se_presento', 'mano'), ('suspendida', 'falta_insumos', 'qr'), ('cancelada', 'negativa_paciente', 'mano')) x (tipo, causa, via) loop
      i := i + 1;
      n := 'dia' || i;
      perform pg_temp.con_fecha(n, h, v.dia);
      perform app.fn_suspender(pg_temp.t('c-' || n), v.tipo, v.causa, p_via => v.via);
      s := pg_temp.susp(n);
      assert s.cuenta_en_estadistica = v.cuenta and s.tipo = v.tipo, h || v::text || s::text;
      -- El estado y «Suspendidas» no dependen de si cuenta.
      assert (select estado::text from public.cirugias where id = pg_temp.t('c-' || n)) = v.tipo and (pg_temp.lista(n) is not null) = (v.tipo = 'suspendida'), v::text;
      -- Nadie la cambia después.
      assert pg_temp.falla(format('update public.cirugia_suspensiones set cuenta_en_estadistica = %L where id = %L', not v.cuenta, s.id)) is not null, v::text;
    end loop;
  end loop;
end $$;

-- ── 3. El día es el del servicio, no el del servidor ─────────────────────────────────────────────
do $$
declare h text; s public.cirugia_suspensiones; z text; p date;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.con_fecha('zona' || h, h, 0);
    perform app.fn_suspender(pg_temp.t('c-zona' || h), 'suspendida', 'falta_insumos');
    s := pg_temp.susp('zona' || h);
    z := app.zona_horaria_servicio(pg_temp.k('s' || h));
    p := pg_temp.hoy(h);
    s.registrada_en := p::timestamp at time zone z;
    assert app.suspension_cuenta(s), h || ' a las 00:00';
    s.registrada_en := s.registrada_en - interval '1 second';
    assert not app.suspension_cuenta(s), h || ' un segundo antes';
  end loop;
  assert app.zona_horaria_servicio(pg_temp.k('sa')) <> app.zona_horaria_servicio(pg_temp.k('sb'));
end $$;

-- ── 4. Lo que no cuenta aunque sea su día: egreso, defunción, urgencia, sin lugar; y deshacer ────
do $$
declare h text; m text; e uuid; n text; s public.cirugia_suspensiones;
begin
  foreach h in array array['a', 'b'] loop
    foreach m in array array['alta_voluntaria', 'traslado', 'defuncion', 'no_quiere'] loop
      n := 'egr-' || m || h;
      e := pg_temp.con_fecha(n, h, 0);
      perform set_config('app.mesa_escribe', '1', true);
      update public.programaciones_quirofano set inicio = now() + interval '1 hour', fin = now() + interval '2 hours' where id = pg_temp.t('p-' || n);
      perform set_config('app.mesa_escribe', '', true);
      perform pg_temp.egresa(e, m);
      s := pg_temp.susp(n);
      assert s.egreso_estancia_id = e and not s.cuenta_en_estadistica, n || s::text;
      -- Era de hoy: tampoco sale tachada en los tableros. En su historial se lee cancelada.
      perform pg_temp.entra(h);
      assert app.tablero_servicio(pg_temp.hoy(h), pg_temp.hoy(h))::text not like '%' || pg_temp.t('c-' || n) || '%'
         and app.tablero_colegiado(pg_temp.hoy(h), pg_temp.hoy(h))::text not like '%' || pg_temp.t('c-' || n) || '%', n;
      assert exists (select from app.entradas_de_estancia(e) x where to_jsonb(x) #>> '{dato,clase}' = 'suspension' and to_jsonb(x) #>> '{dato,tipo}' = 'cancelada'), n;
    end loop;
    perform pg_temp.con_fecha('def' || h, h, 0);
    perform app.fn_suspender(pg_temp.t('c-def' || h), 'cancelada', 'defuncion');
    perform pg_temp.con_fecha('urg' || h, h, 0, 'urgencia');
    perform app.fn_suspender(pg_temp.t('c-urg' || h), 'suspendida', 'falta_personal');
    foreach m in array array['def', 'urg'] loop
      assert not (pg_temp.susp(m || h)).cuenta_en_estadistica, m || h;
    end loop;
    -- Sin lugar.
    s := pg_temp.susp('zona' || h);
    s.programacion_id := null;
    assert not coalesce(app.suspension_cuenta(s), true);
    -- Una que cuenta, y se anula: deja de contar sola, y suspenderla otra vez se decide de nuevo.
    perform pg_temp.con_fecha('anu' || h, h, 0);
    perform app.fn_suspender(pg_temp.t('c-anu' || h), 'suspendida', 'falta_insumos');
    assert (pg_temp.susp('anu' || h)).cuenta_en_estadistica;
    -- La que no quitó un egreso sigue saliendo, tachada, en su día.
    perform pg_temp.entra(h);
    assert app.tablero_servicio(pg_temp.hoy(h), pg_temp.hoy(h)) ->> 'no_realizadas' like '%' || pg_temp.t('c-anu' || h) || '%'
       and app.tablero_colegiado(pg_temp.hoy(h), pg_temp.hoy(h)) ->> 'no_realizadas' like '%' || pg_temp.t('c-anu' || h) || '%', h;
  end loop;
end $$;

-- ── 5. Los conteos leen ese dato ─────────────────────────────────────────────────────────────────
do $$
declare h text; j jsonb; v integer; n text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entra(h);
    -- En la guardia del día que tenía, y solo lo que cuenta.
    for i in -1..1 loop
      select count(distinct s.cirugia_id) into v from public.cirugia_suspensiones s join public.programaciones_quirofano p on p.id = s.programacion_id
       where s.servicio_id = pg_temp.k('s' || h) and s.cuenta_en_estadistica and s.anulada_en is null
         and p.inicio >= app.inicio_de_guardia(pg_temp.k('s' || h), pg_temp.hoy(h) + i) and p.inicio < app.inicio_de_guardia(pg_temp.k('s' || h), pg_temp.hoy(h) + i + 1);
      j := app.cirugias_de_la_guardia(pg_temp.hoy(h) + i);
      assert (j ->> 'suspendidas')::integer = v and (v > 0) = (i < 1), h || i || ' ' || v || j::text;
      assert not exists (select from jsonb_array_elements(j -> 'lista') x join t on t.id = (x ->> 'cirugia_id')::uuid
                          where t.n like 'c-egr%' or t.n like 'c-def%' or t.n like 'c-urg%' and x ->> 'estado' = 'suspendida'), j::text;
    end loop;
    -- «Deshacer» la quita del conteo.
    j := app.cirugias_de_la_guardia(pg_temp.hoy(h));
    update public.cirugia_suspensiones set anulada_en = now(), anulada_motivo = 'Prueba' where cirugia_id = pg_temp.t('c-anu' || h);
    assert (app.cirugias_de_la_guardia(pg_temp.hoy(h)) ->> 'suspendidas')::integer = (j ->> 'suspendidas')::integer - 1;
  end loop;
end $$;

-- Sin estadísticas (en el CI, autovacuum va apagado), los egresos de abajo buscan renglón por renglón: tardaban 5 minutos en lugar de 10 segundos.
analyze public.cirugia_suspensiones, public.programaciones_quirofano, public.cirugias, public.estancias, public.pacientes;

-- ── 6. El egreso cancela la que tenía sala y hora: sale de todo, no cuenta, y «Deshacer» la regresa completa ─
do $$
declare h text; m text; n text; e uuid; r jsonb; antes text; c uuid;
begin
  foreach h in array array['a', 'b'] loop
    foreach m in array array['alta_voluntaria', 'no_quiere', 'no_necesita', 'traslado', 'cambio_servicio', 'otra', 'defuncion'] loop
      n := concat_ws('-', 'alta', m, h);
      e := pg_temp.con_fecha(n, h, 5);
      c := pg_temp.t('c-' || n);
      perform pg_temp.pide(n, h);
      antes := pg_temp.esta(n);
      for i in 1..2 loop
        r := pg_temp.egresa(e, m, case when m = 'otra' then 'Se va a su pueblo' end);
        assert r #>> '{quitadas,0,tipo}' = 'cancelada' and r #>> '{quitadas,0,material,cancelado}' = 'true' and r #>> '{quitadas,0,motivo}' <> '', n || r::text;
        assert pg_temp.esta(n) = 'libre|cancelada|0' and pg_temp.pedidos(n) = '0 vivo, 1 cancelado' and pg_temp.lista(n) is null, n || pg_temp.esta(n);
        assert not (pg_temp.susp(n)).cuenta_en_estadistica and (pg_temp.susp(n)).tipo = 'cancelada' and (pg_temp.susp(n)).egreso_estancia_id = e, n;
        assert (select p.liberada_motivo::text from public.programaciones_quirofano p where p.id = pg_temp.t('p-' || n)) = 'cancelada', n;
        assert app.ms_cola()::text not like '%' || c || '%' and app.cirugias_de_la_guardia(pg_temp.hoy(h) + 5)::text not like '%' || c || '%', n;
        assert pg_temp.falla(pg_temp.reprograma(n, h, 1)) is not null, n;
        r := pg_temp.deshace(e);
        assert r #>> '{cirugias,0,resultado}' = 'en_su_lugar' and pg_temp.esta(n) = antes and pg_temp.pedidos(n) = '1 vivo, 0 cancelado', n || r::text || pg_temp.pedidos(n);
      end loop;
      perform pg_temp.egresa(e, m, case when m = 'otra' then 'Se va a su pueblo' end);  -- deja libre el lugar para la siguiente
    end loop;
    -- La que un egreso anterior a la 1529 dejó suspendida: «Deshacer» también la regresa.
    n := 'vieja' || h;
    e := pg_temp.con_fecha(n, h, 5);
    antes := pg_temp.esta(n);
    perform pg_temp.egresa(e, 'no_quiere');
    set local session_replication_role = replica;
    update public.cirugias set estado = 'suspendida', veces_suspendida = 1 where id = pg_temp.t('c-' || n);
    update public.cirugia_suspensiones set tipo = 'suspendida' where cirugia_id = pg_temp.t('c-' || n);
    update public.programaciones_quirofano set liberada_motivo = 'suspendida' where id = pg_temp.t('p-' || n);
    update public.programacion_cambios set tipo = 'suspendida' where programacion_id = pg_temp.t('p-' || n) and tipo = 'cancelada';
    set local session_replication_role = origin;
    assert pg_temp.lista(n) is null;
    r := pg_temp.deshace(e);
    assert r #>> '{cirugias,0,resultado}' = 'en_su_lugar' and pg_temp.esta(n) = antes, n || r::text;
  end loop;
end $$;

-- ── 6 bis. «Programar sin protocolo»: termina con el egreso y regresa al deshacer, con su lugar libre u ocupado ─
create function pg_temp.directas(n text) returns text language sql security definer as $$
  select count(*) filter (where d.terminada_en is null and d.deshecha_en is null) || ' vigente de ' || count(*) from public.programaciones_directas d
   where d.estancia_id = pg_temp.t('e-' || n) $$;
do $$
declare h text; m text; n text; e uuid; r jsonb; otra uuid;
begin
  foreach h in array array['a', 'b'] loop
    foreach m in array array['alta_voluntaria', 'defuncion', 'ocupado', 'en_cola'] loop
      n := concat_ws('-', 'dir', m, h);
      e := pg_temp.con_fecha(n, h, 6);
      perform pg_temp.entra(h);
      insert into public.programaciones_directas (unidad_id, servicio_id, estancia_id, faltaba, puesta_por)
        select x.unidad_id, x.servicio_id, x.id, '["Ficticio"]', pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end) from public.estancias x where x.id = e;
      if m = 'en_cola' then
        perform app.fn_ms_desprogramar(pg_temp.t('p-' || n));
        assert (select estado = 'en_cola' from public.cirugias where id = pg_temp.t('c-' || n));
      end if;
      for i in 1..2 loop
        perform pg_temp.egresa(e, case when m in ('ocupado', 'en_cola') then 'no_quiere' else m end);
        assert pg_temp.directas(n) = '0 vigente de 1', n || pg_temp.directas(n);
        if m = 'ocupado' and i = 2 then
          perform pg_temp.con_fecha(n || '2', h, 6);
        end if;
        r := pg_temp.deshace(e);
        assert r #>> '{cirugias,0,resultado}' = case when m = 'en_cola' or m = 'ocupado' and i = 2 then 'por_programar' else 'en_su_lugar' end, n || r::text;
        assert pg_temp.directas(n) = '1 vigente de 1', n || pg_temp.directas(n);
      end loop;
      -- Repetir «Deshacer» no la toca; y si alguien puso otra mientras tanto, vale esa.
      perform app.egreso_regresar_cirugias(e);
      assert pg_temp.directas(n) = '1 vigente de 1', n;
      if m in ('ocupado', 'en_cola') then
        assert app.cola_piso()::text like '%' || pg_temp.t('c-' || n) || '%' or app.cola_piso()::text like '%' || e || '%', n || ' en la cola de Piso';
      end if;
      perform pg_temp.egresa(e, 'no_quiere');  -- deja libre el lugar
      if m = 'ocupado' then
        perform pg_temp.egresa(pg_temp.t('e-' || n || '2'), 'no_quiere');
      end if;
    end loop;
  end loop;
end $$;

-- ── 7. La vecina no ve ni toca ──────────────────────────────────────────────────────────────────
do $$
declare h text; e uuid;
begin
  foreach h in array array['a', 'b'] loop
    e := pg_temp.con_fecha('vec' || h, h, 9);
    perform app.fn_suspender(pg_temp.t('c-vec' || h), 'suspendida', 'falta_insumos');
    perform pg_temp.vecina(h);
    assert pg_temp.lista('vec' || h) is null;
    assert pg_temp.no_la_ve(format('select app.egreso_quitar_cirugias(%L, null)', e)) and pg_temp.no_la_ve(format('select app.egreso_regresar_cirugias(%L)', e));
  end loop;
end $$;
set local role authenticated;
do $$
declare h text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.vecina(h);
    assert not exists (select from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-vec' || h));
    perform pg_temp.entra(h);
    assert exists (select from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-vec' || h));
  end loop;
end $$;
rollback;
