-- 1392 · La hora de un hospital se corrige solo mientras no tenga ningún paciente ni cirugía, en ninguno de sus servicios.
-- «a» se vacía y se prueba con cada cosa que cuenta, sola; la vecina «b» tiene de todo desde el principio y no estorba.
-- Con dos conexiones a la vez: 1392_zona_fija_a_la_vez.sh.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.cambiar(h text, p_zona text) returns text language plpgsql as $$
declare
  v_restriccion text;
  v_pista text;
begin
  update public.unidades set zona_horaria = p_zona where id = pg_temp.id_de(h);
  return case when (select zona_horaria from public.unidades where id = pg_temp.id_de(h)) = p_zona then 'cambiada' end;
exception when others then
  get stacked diagnostics v_restriccion = constraint_name, v_pista = pg_exception_hint;
  return concat_ws(' ', sqlstate, v_restriccion, nullif(v_pista, ''));
end $$;
grant execute on function pg_temp.cambiar(text, text), pg_temp.id_de(text, int) to service_role;
-- En Supabase la clave de servicio nace con permiso en toda tabla; en la base local, no.
grant select, update on public.unidades to service_role;

-- Lo que cuenta. La estancia y la cirugía del servicio no existen sin su paciente: basta con él.
create temp table cuentan (tabla text primary key) on commit drop;
insert into cuentan values ('pacientes'), ('cirugias_otros_servicios'), ('colegiada_pendientes'), ('colegiada_suspendidas_mano');

-- ── Con pacientes: no cambia para nadie; lo demás se guarda ────────────────────────────────────
do $$
begin
  assert pg_temp.cambiar('a', 'America/Tijuana') = '23514 unidades_zona_fija zona_fija', pg_temp.cambiar('a', 'America/Tijuana');
  assert pg_temp.cambiar('a', 'UTC') = '23514 unidades_zona_de_mexico', 'una zona que no existe lo dice, aunque ya no se pueda';
  update public.unidades set nombre = 'Hospital corregido', zona_horaria = zona_horaria where id = pg_temp.id_de('a');
  update public.unidades set nombre = nombre || ' 2', zona_horaria = 'America/Mexico_City' where id = pg_temp.id_de('a');
  assert (select nombre = 'Hospital corregido 2' and zona_horaria = 'America/Mexico_City' from public.unidades where id = pg_temp.id_de('a')),
    'los demás datos y la misma zona se guardan';
  begin
    update public.unidades set zona_horaria = 'America/Hermosillo' where id = pg_temp.id_de('a');
    raise exception 'debió rechazarla';
  exception when check_violation then
    assert sqlerrm = 'La hora del hospital ya no se puede cambiar: ya tiene pacientes o cirugías registrados', sqlerrm;
  end;
end $$;
set local role service_role;
do $$
begin
  assert pg_temp.cambiar('a', 'America/Tijuana') = '23514 unidades_zona_fija zona_fija', 'con la clave de servicio tampoco';
end $$;
reset role;

-- ── Cada cosa que cuenta, sola ─────────────────────────────────────────────────────────────────
do $$
declare
  t record;
  o record;
  n int;
begin
  for t in select tabla from cuentan order by tabla loop
    begin
      set local session_replication_role = replica;
      -- Solo queda lo de esa tabla en «e», el otro servicio del mismo hospital.
      for o in select tabla from cuentan loop
        execute format('delete from public.%I where unidad_id = $1 and ($2 or servicio_id <> $3)', o.tabla)
          using pg_temp.id_de('a'), o.tabla <> t.tabla, pg_temp.id_de('e');
      end loop;
      set local session_replication_role = origin;
      execute format('select count(*) from public.%I where unidad_id = $1', t.tabla) into n using pg_temp.id_de('a');
      assert n > 0, 'nada que probar en ' || t.tabla;
      assert pg_temp.cambiar('a', 'America/Tijuana') = '23514 unidades_zona_fija zona_fija', t.tabla;
      raise exception 'deshacer';
    exception when raise_exception then
      if sqlerrm <> 'deshacer' then raise; end if;
    end;
  end loop;
end $$;

-- Una tabla nueva que guarde pacientes o cirugías sin colgar de estas también debe contar.
do $$
declare v text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into v
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname not in (select tabla from cuentan)
     and c.relname not in ('turnos', 'atencion_personas')  -- las visitas a la jefatura y quien le escribe: no son pacientes del hospital
     and exists (select from pg_attribute a where a.attrelid = c.oid and not a.attisdropped and a.attname ~ '^(nss|paciente_(nombre|texto))$')
     and not exists (select from pg_constraint k where k.conrelid = c.oid and k.contype = 'f' and k.confrelid = 'public.pacientes'::regclass);
  assert v is null, 'Guardan pacientes o cirugías: agrégalas a app.unidad_zona_fija y a `cuentan` (o di aquí por qué no): ' || v;
  -- Las que cuentan apartan su unidad al guardar: de eso depende que nadie entre mientras cambia la zona.
  select string_agg(t.tabla, ', ') into v from cuentan t
   where not exists (select from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and k.conkey = array[a.attnum]
                      where k.conrelid = ('public.' || t.tabla)::regclass and k.contype = 'f' and k.confrelid = 'public.unidades'::regclass
                        and a.attname = 'unidad_id' and a.attnotnull and not k.condeferrable and k.convalidated);
  assert v is null, 'Sin llave directa a unidades: ' || v;
end $$;

-- ── Sin nada de eso: se corrige, aunque tenga servicios, personas y camas, y la vecina siga llena ──
set local session_replication_role = replica;
do $$
declare t record;
begin
  for t in select tabla from cuentan loop
    execute format('delete from public.%I where unidad_id = $1', t.tabla) using pg_temp.id_de('a');
  end loop;
end $$;
set local session_replication_role = origin;
-- 1407: vacío, pero con una semana de la colegiada abierta, tampoco; cerrada, sí.
do $$
begin
  assert exists (select from public.colegiada_ciclos where unidad_id = pg_temp.id_de('a') and cerrada_en is null), 'falta una semana abierta en «a»';
  assert pg_temp.cambiar('a', 'America/Tijuana') = '23514 unidades_zona_fija zona_fija', 'con una semana abierta';
  update public.colegiada_ciclos set cerrada_en = now(), cerrada_por = pg_temp.id_de('a') where unidad_id = pg_temp.id_de('a') and cerrada_en is null;
end $$;
do $$
begin
  assert pg_temp.cambiar('a', 'America/Tijuana') = 'cambiada' and pg_temp.cambiar('a', 'America/Cancun') = 'cambiada', 'las veces que haga falta';
  assert pg_temp.cambiar('b', 'America/Cancun') = '23514 unidades_zona_fija zona_fija', 'la vecina, no';
  begin
    update public.unidades set zona_horaria = 'America/Hermosillo' where id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
    raise exception 'debió rechazar las dos';
  exception when check_violation then null;
  end;
  assert (select zona_horaria from public.unidades where id = pg_temp.id_de('a')) = 'America/Cancun', 'cambian todas o ninguna';
end $$;
set local role service_role;
do $$
begin
  assert pg_temp.cambiar('a', 'America/Merida') = 'cambiada', 'con la clave de servicio también se corrige';
end $$;

-- ── Quien guarda con la hora la lee ya apartada (1407): si la están corrigiendo, espera y toma la nueva ──
do $$
declare v text;
begin
  select string_agg(x.nombre, ', ') into v
    from (values ('fn_ingresar_paciente', 'app.zona_horaria_servicio('), ('colegiada_abrir_interna', 'app.colegiada_horario(')) x (nombre, lee)
   where not exists (select from pg_proc p where p.proname = x.nombre and p.pronamespace = 'app'::regnamespace
                        and strpos(p.prosrc, 'for key share') between 1 and strpos(p.prosrc, x.lee));
  assert v is null, 'Leen la hora sin apartar antes la unidad: ' || v;
end $$;
rollback;
