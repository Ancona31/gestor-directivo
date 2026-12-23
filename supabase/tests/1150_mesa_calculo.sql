-- Pruebas de 1150–1151 (mesa de la colegiada, P0): el cálculo. Los casos numéricos de
-- mesa-decisiones.md §4.8 (los mismos de src/lib/dominio/quirofano/mesa/casos.ts) con fábrica,
-- N = 2 y umbral 180; la validación de horarios; el disparador de «Mi servicio» (hora fija y
-- espacio); «el primero gana» por el índice único; y la forma de las tablas nuevas.
-- Dos unidades: A (a1, Ortopedia A b1, anfitrión) y B (a2, Ortopedia B b2): lo de una no aparece
-- en la cadena de la otra.
-- Ninguna prueba depende de la hora del día: las fechas salen del lunes de la unidad (+28 días).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001150' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create temp table dias (unidad text primary key, lunes date);
create or replace function pg_temp.d(unidad text, n integer) returns date
language sql stable as $$ select x.lunes + 28 + n from dias x where x.unidad = d.unidad $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Pone una cirugía de otro servicio en un espacio con la cadena (como la mesa) y devuelve su id.
create or replace function pg_temp.poner(unidad text, sala uuid, fecha date, turno public.turno_quirurgico,
                                         espacio integer, dur integer, completo boolean default false) returns uuid
language plpgsql as $$
declare
  v_u uuid := pg_temp.u(unidad);
  v_anf uuid := app.anfitrion_de(pg_temp.u(unidad));
  h jsonb;
  f jsonb;
  o uuid;
  p uuid;
begin
  h := app.mesa_horas(v_u, sala, fecha, turno, jsonb_build_object('espacio', espacio, 'completo', completo, 'duracion_min', dur));
  select x into f from jsonb_array_elements(h -> 'filas') x where (x ->> 'nueva')::boolean;
  insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  values (v_u, v_anf, pg_temp.sh(unidad, 'URO'), 'Paciente Ficticio') returning id into o;
  perform app.mesa_diferir();
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio,
                                               fin, cirugia_otro_id, estado, espacio, turno_completo, origen)
  values (v_u, v_anf, pg_temp.sh(unidad, 'URO'), sala, fecha, turno,
          app.instante_en_unidad(v_u, fecha, (f ->> 'inicio_min')::integer),
          app.instante_en_unidad(v_u, fecha, (f ->> 'fin_min')::integer), o, 'propuesta',
          case when completo then 1 else espacio end, completo, 'apartado')
  returning id into p;
  perform app.mesa_recalcular(v_u, sala, fecha, turno);
  perform app.mesa_terminar();
  return p;
end $$;
-- «HH:MM–HH:MM» (minuto 59) de una programación.
create or replace function pg_temp.horas(p uuid) returns text
language sql stable as $$
  select app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.inicio)) || '–'
         || app.mesa_hhmm(app.mesa_minuto_de(x.unidad_id, x.fecha, x.fin) - 1)
    from public.programaciones_quirofano x where x.id = p
$$;
create or replace function pg_temp.h(unidad text, sala uuid, fecha date, turno public.turno_quirurgico,
                                     nueva jsonb default null) returns jsonb
language sql stable as $$ select app.mesa_horas(pg_temp.u(unidad), sala, fecha, turno, nueva) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1150', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1150', 'America/Tijuana');
insert into dias select x, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x))) from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 2',
            'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B'), null));
end $$;
reset role;

-- ── 0. Forma de las tablas y columnas nuevas ───────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['mesa_horarios', 'mesa_bloqueos', 'mesa_cirugia_datos', 'mesa_peticiones', 'mesa_registro',
                           'mesa_impresiones'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    foreach f in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
      assert not has_table_privilege('authenticated', 'public.' || t, f), t || ' ' || f;
      assert not has_table_privilege('anon', 'public.' || t, f), t || ' ' || f;
    end loop;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
    assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = ('public.' || t)::regclass), t;
    assert exists (select from pg_policy where polrelid = ('public.' || t)::regclass
                    and pg_get_expr(polqual, polrelid) like '%unidad_quirofano()%'), t;
  end loop;
  -- Ninguna RPC de la mesa recibe unidad ni servicio.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and (p.proname like 'fn\_mesa\_%' or p.proname in ('mesa_semana', 'mesa_mes', 'mesa_cola',
                             'mesa_bandeja', 'mesa_compromisos', 'mesa_presentes', 'mesa_oficial', 'mesa_acta_datos',
                             'mesa_configuracion', 'mesa_cirugias'))
                        and exists (select from unnest(p.proargnames) a
                                     where a in ('p_unidad', 'p_servicio', 'p_anfitrion')));
  -- Las internas no se ejecutan desde la app.
  foreach f in array array['app.mesa_horas(uuid, uuid, date, public.turno_quirurgico, jsonb)',
                           'app.mesa_recalcular(uuid, uuid, date, public.turno_quirurgico, uuid, uuid)',
                           'app.mesa_protocolo(uuid, text, uuid)', 'app.mesa_sesion()', 'app.mesa_diferir()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Iconos de fábrica y servicios de apoyo.
  assert (select icono from public.servicios_hospital where id = pg_temp.sh('a1', 'TyO')) = 'fractura';
  assert (select icono from public.servicios_hospital where id = pg_temp.sh('a1', 'BS')) = 'bolsa';
  assert (select responde_compromisos from public.servicios_hospital where id = pg_temp.sh('a1', 'BS'));
  assert not (select responde_compromisos from public.servicios_hospital where id = pg_temp.sh('a1', 'URO'));
  -- Reglas de fábrica.
  assert (select espacios_por_turno = 2 and extra_si_sobran_min = 180 from public.quirofano_unidad
           where unidad_id = pg_temp.u('a1'));
  -- La abreviatura admite «TyO» y es única sin distinguir mayúsculas.
  update public.servicios_hospital set abreviatura = 'TyO' where id = pg_temp.sh('a1', 'TyO');
  assert pg_temp.error_de(format('update public.servicios_hospital set abreviatura = %L where id = %L', 'TYO',
                                 pg_temp.sh('a1', 'CG'))) like '23505:%';
  assert pg_temp.error_de(format('update public.servicios_hospital set abreviatura = %L where id = %L', 'tyo',
                                 pg_temp.sh('a1', 'CG'))) like '23514:%';
end $$;

-- ── 1. Jornada, horario y validación ───────────────────────────────────────────────────────────
do $$
declare
  h record;
begin
  assert app.mesa_jornada(pg_temp.d('a1', 5)) = 'acumulada' and app.mesa_jornada(pg_temp.d('a1', 6)) = 'acumulada';
  assert app.mesa_jornada(pg_temp.d('a1', 0)) = 'entre_semana' and app.mesa_jornada(pg_temp.d('a1', 4)) = 'entre_semana';
  select * into h from app.mesa_horario(pg_temp.u('a1'), pg_temp.k('s1'), pg_temp.d('a1', 0), 'matutino');
  assert (h.p, h.f, h.s, h.l, h.papel0, h.papel1) = (480, 810, 600, 330, 450, 840), h::text;
  select * into h from app.mesa_horario(pg_temp.u('a1'), pg_temp.k('s1'), pg_temp.d('a1', 0), 'vespertino');
  assert (h.p, h.f, h.s, h.l) = (900, 1230, 1020, 330), h::text;
  select * into h from app.mesa_horario(pg_temp.u('a1'), pg_temp.k('s1'), pg_temp.d('a1', 0), 'nocturno');
  assert (h.p, h.f, h.s, h.l, h.papel0, h.papel1) = (1260, 1860, 1380, 600, 1230, 1860), h::text;
  -- Caso 17: sábado, mismos valores (el rótulo «Mañana» lo pone la pantalla).
  select * into h from app.mesa_horario(pg_temp.u('a1'), pg_temp.k('s1'), pg_temp.d('a1', 5), 'matutino');
  assert (h.p, h.f, h.s) = (480, 810, 600), h::text;
  -- Validación (§4.1).
  assert app.mesa_horario_invalido('07:30', '14:00', '08:00', '13:30', '10:00') is null;
  assert app.mesa_horario_invalido('07:30', '07:30', '08:00', '13:30', '10:00') like 'El horario en papel%';
  assert app.mesa_horario_invalido('07:30', '14:00', '15:00', '13:30', '10:00') like 'La primera cirugía%';
  assert app.mesa_horario_invalido('07:30', '14:00', '08:00', '13:30', '07:50') like 'El «2.º no antes de»%';
  assert app.mesa_horario_invalido('07:30', '14:00', '08:00', '08:20', '08:10') like 'El turno debe aprovecharse%';
  assert app.mesa_horario_invalido('20:30', '07:00', '21:00', '07:00', '23:00') is null;
end $$;

-- ── 2. Casos numéricos (§4.8) ──────────────────────────────────────────────────────────────────
do $$
declare
  s1 uuid := pg_temp.k('s1');
  s2 uuid := pg_temp.k('s2');
  a uuid;
  b uuid;
  h jsonb;
  v_err text;
begin
  -- 1. Matutino vacío; 180 en espacio 1 → 08:00–10:59 (guardado 08:00→11:00).
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 0), 'matutino', 1, 180);
  assert pg_temp.horas(a) = '08:00–10:59', pg_temp.horas(a);
  assert (select fin = app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 0), 660) from public.programaciones_quirofano where id = a);
  -- 2. 120 en espacio 2 → 10:00–11:59.
  b := pg_temp.poner('a1', s2, pg_temp.d('a1', 0), 'matutino', 2, 120);
  assert pg_temp.horas(b) = '10:00–11:59', pg_temp.horas(b);
  -- 3. Caso 2 y luego 120 en el 1 → e1 08:00–09:59; e2 sigue 10:00–11:59.
  a := pg_temp.poner('a1', s2, pg_temp.d('a1', 0), 'matutino', 1, 120);
  assert pg_temp.horas(a) = '08:00–09:59' and pg_temp.horas(b) = '10:00–11:59', pg_temp.horas(a) || ' ' || pg_temp.horas(b);
  -- 4. Caso 2 y luego 180 en el 1 → e1 08:00–10:59; e2 se recorre a 11:00–12:59 (queda «recorrida»).
  b := pg_temp.poner('a1', s1, pg_temp.d('a1', 1), 'matutino', 2, 120);
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 1), 'matutino', 1, 180);
  assert pg_temp.horas(a) = '08:00–10:59' and pg_temp.horas(b) = '11:00–12:59', pg_temp.horas(a) || ' ' || pg_temp.horas(b);
  assert exists (select from public.programacion_cambios c where c.programacion_id = b and c.tipo = 'recorrida');
  -- 5. Caso 2 y luego 240 en el 1 (jefe): no cabe, terminaría 13:59 (fin 14:00 > 13:30).
  perform pg_temp.poner('a1', s2, pg_temp.d('a1', 1), 'matutino', 2, 120);
  v_err := pg_temp.error_de(format('select app.mesa_revisar_destino(%L, %L, %L, %L, 1, false, 240, null, false, false)',
                                   pg_temp.u('a1'), s2, pg_temp.d('a1', 1), 'matutino'));
  assert v_err = 'P0001: No cabe: terminaría a las 13:59 y el turno se aprovecha hasta las 13:30', v_err;
  -- 6. Por el moderador: pide confirmar «Terminaría a las 13:59»; confirmado, queda forzada.
  v_err := pg_temp.error_de(format('select app.mesa_revisar_destino(%L, %L, %L, %L, 1, false, 240, null, true, false)',
                                   pg_temp.u('a1'), s2, pg_temp.d('a1', 1), 'matutino'));
  assert v_err = 'P0001: Terminaría a las 13:59', v_err;
  assert (app.mesa_revisar_destino(pg_temp.u('a1'), s2, pg_temp.d('a1', 1), 'matutino', 1, false, 240, null, true, true)
          ->> 'forzada')::boolean;
  -- 7. e1 60 + e2 60 (sobra 210 > 180) → extra (espacio 3) a las 10:00.
  perform pg_temp.poner('a1', s1, pg_temp.d('a1', 2), 'matutino', 1, 60);
  perform pg_temp.poner('a1', s1, pg_temp.d('a1', 2), 'matutino', 2, 60);
  h := pg_temp.h('a1', s1, pg_temp.d('a1', 2), 'matutino');
  assert (h ->> 'extra_libre')::int = 3 and (h ->> 'extra_inicio')::int = 600 and (h ->> 'quedan')::int = 210, h::text;
  -- 8. e1 75 + e2 75 (sobra 180) → sin extra (estricto).
  perform pg_temp.poner('a1', s2, pg_temp.d('a1', 2), 'matutino', 1, 75);
  perform pg_temp.poner('a1', s2, pg_temp.d('a1', 2), 'matutino', 2, 75);
  h := pg_temp.h('a1', s2, pg_temp.d('a1', 2), 'matutino');
  assert h -> 'extra_libre' = 'null'::jsonb and (h ->> 'quedan')::int = 180, h::text;
  -- 9. Caso 7 + extra 30 (sobra 180) → no aparece otro.
  assert pg_temp.h('a1', s1, pg_temp.d('a1', 2), 'matutino',
                   '{"espacio": 3, "duracion_min": 30}') -> 'extra_libre' = 'null'::jsonb;
  -- 10. Caso 7 + extra 60 (sobra 150) → no aparece otro.
  assert pg_temp.h('a1', s1, pg_temp.d('a1', 2), 'matutino',
                   '{"espacio": 3, "duracion_min": 60}') -> 'extra_libre' = 'null'::jsonb;
  -- 11. 60 + 60 + extra 20 (sobra 190) → espacio 4 a las 10:20.
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 2), 'matutino', 3, 20);
  assert pg_temp.horas(a) = '10:00–10:19', pg_temp.horas(a);
  h := pg_temp.h('a1', s1, pg_temp.d('a1', 2), 'matutino');
  assert (h ->> 'extra_libre')::int = 4 and (h ->> 'extra_inicio')::int = 620, h::text;
  -- Un espacio extra que no toca no se acepta.
  assert pg_temp.error_de(format('select app.mesa_revisar_destino(%L, %L, %L, %L, 5, false, 30, null, false, false)',
                                 pg_temp.u('a1'), s1, pg_temp.d('a1', 2), 'matutino')) like 'P0001: Ese espacio ya no está disponible';
  -- 12. Turno completo 300 en matutino vacío → 08:00–12:59; sin «+» ni extra.
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 3), 'matutino', 1, 300, true);
  assert pg_temp.horas(a) = '08:00–12:59', pg_temp.horas(a);
  h := pg_temp.h('a1', s1, pg_temp.d('a1', 3), 'matutino');
  assert (h ->> 'completo')::boolean and h -> 'extra_libre' = 'null'::jsonb, h::text;
  assert pg_temp.error_de(format('select app.mesa_revisar_destino(%L, %L, %L, %L, 2, false, 30, null, false, false)',
                                 pg_temp.u('a1'), s1, pg_temp.d('a1', 3), 'matutino')) = 'P0001: Ese espacio se acaba de ocupar';
  -- 13. Turno completo con algo en e1 → «Solo con el turno vacío».
  assert pg_temp.error_de(format('select app.mesa_revisar_destino(%L, %L, %L, %L, 1, true, 200, null, false, false)',
                                 pg_temp.u('a1'), s1, pg_temp.d('a1', 2), 'matutino')) = 'P0001: Turno completo solo con el turno vacío';
  -- 14. Nocturno vacío; 120 en e2 → 23:00–00:59 (día siguiente); la fecha es el día quirúrgico.
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 0), 'nocturno', 2, 120);
  assert pg_temp.horas(a) = '23:00–00:59', pg_temp.horas(a);
  assert (select fecha = pg_temp.d('a1', 0) and (fin at time zone 'America/Mexico_City')::date = pg_temp.d('a1', 1)
            from public.programaciones_quirofano where id = a);
  -- 15. Nocturno: e1 600 (jefe) → 21:00–06:59 cabe (fin 07:00 = F).
  assert (app.mesa_revisar_destino(pg_temp.u('a1'), s2, pg_temp.d('a1', 0), 'nocturno', 1, false, 600, null, false, false)
          ->> 'inicio_min')::int = 1260;
  -- 16. Vespertino: e1 300 + e2 60 → e1 15:00–19:59, e2 20:00–20:59 → no cabe para el jefe.
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 0), 'vespertino', 1, 300);
  assert pg_temp.horas(a) = '15:00–19:59', pg_temp.horas(a);
  assert pg_temp.error_de(format('select app.mesa_revisar_destino(%L, %L, %L, %L, 2, false, 60, null, false, false)',
                                 pg_temp.u('a1'), s1, pg_temp.d('a1', 0), 'vespertino'))
         = 'P0001: No cabe: terminaría a las 20:59 y el turno se aprovecha hasta las 20:30';
  -- 17. Sábado matutino: mismos valores.
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 5), 'matutino', 1, 60);
  assert pg_temp.horas(a) = '08:00–08:59', pg_temp.horas(a);
  -- 18. Sala con horario propio M (primera 07:00, fin 13:00, 2.º 09:00); 90 en e2 → 09:00–10:29.
  insert into public.mesa_horarios (unidad_id, servicio_id, sala_id, jornada, turno, papel_inicio, papel_fin, primera,
                                    fin_aprovechable, segundo_no_antes)
  values (pg_temp.u('a1'), pg_temp.u('b1'), s2, 'entre_semana', 'matutino', '06:30', '14:00', '07:00', '13:00', '09:00');
  a := pg_temp.poner('a1', s2, pg_temp.d('a1', 3), 'matutino', 2, 90);
  assert pg_temp.horas(a) = '09:00–10:29', pg_temp.horas(a);
  -- La otra sala sigue con el del hospital.
  assert (select h.s from app.mesa_horario(pg_temp.u('a1'), s1, pg_temp.d('a1', 3), 'matutino') h) = 600;
end $$;

-- ── 3. «Mi servicio» (caso 19) y el primero gana (caso 22) ─────────────────────────────────────
do $$
declare
  s1 uuid := pg_temp.k('s1');
  o uuid;
  a uuid;
  b uuid;
  x public.programaciones_quirofano;
begin
  -- Un camino viejo (sin la marca de la mesa) pone 09:00–11:00: queda con hora fija en el espacio 1.
  insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'URO'), 'Paciente Ficticio') returning id into o;
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio,
                                               fin, cirugia_otro_id, estado, espacio)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'URO'), s1, pg_temp.d('a1', 4), 'matutino',
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 4), 540),
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 4), 660), o, 'programada', 7)
  returning * into x;
  assert x.hora_fija and x.espacio = 1 and x.origen = 'mi_servicio', x::text;
  -- 19. Apartar 120 en e2 → 11:00–12:59; la de hora fija no se recorre.
  a := pg_temp.poner('a1', s1, pg_temp.d('a1', 4), 'matutino', 2, 120);
  assert pg_temp.horas(a) = '11:00–12:59', pg_temp.horas(a);
  assert pg_temp.horas(x.id) = '09:00–10:59';
  -- Otro camino viejo en el mismo turno toma el menor espacio libre (3: extra).
  insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'URO'), 'Paciente Ficticio') returning id into o;
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio,
                                               fin, cirugia_otro_id, estado)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'URO'), s1, pg_temp.d('a1', 4), 'matutino',
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 4), 780),
          app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 4), 800), o, 'programada')
  returning * into x;
  assert x.espacio = 3 and x.hora_fija, x::text;
  -- Moverla de hora dentro del mismo turno conserva su espacio; a otro turno toma uno libre.
  update public.programaciones_quirofano set inicio = inicio + interval '5 minutes', fin = fin + interval '5 minutes'
   where id = x.id returning * into x;
  assert x.espacio = 3;
  update public.programaciones_quirofano
     set turno = 'vespertino', inicio = app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 4), 1100),
         fin = app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 4), 1120)
   where id = x.id returning * into x;
  assert x.espacio = 1 and x.turno = 'vespertino', x::text;
  -- Fuera de turno: sin espacio.
  update public.programaciones_quirofano set turno = null where id = x.id returning * into x;
  assert x.espacio is null;
  -- 22. El primero gana: el mismo espacio vivo dos veces no entra.
  b := pg_temp.poner('a1', s1, pg_temp.d('a1', 6), 'matutino', 1, 60);
  insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'URO'), 'Paciente Ficticio') returning id into o;
  perform set_config('app.mesa_escribe', '1', true);
  assert pg_temp.error_de(format(
    'insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_otro_id, estado, espacio) values (%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, 1)',
    pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'URO'), s1, pg_temp.d('a1', 6), 'matutino',
    app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 6), 900), app.instante_en_unidad(pg_temp.u('a1'), pg_temp.d('a1', 6), 960),
    o, 'propuesta')) like '23505:%programaciones_espacio_vivo%';
  perform set_config('app.mesa_escribe', '', true);
end $$;

-- ── 4. La vecina no entra en la cadena de A (ni A en la de B) ──────────────────────────────────
do $$
declare
  a uuid;
  h jsonb;
begin
  a := pg_temp.poner('a2', pg_temp.k('sb'), pg_temp.d('a2', 0), 'matutino', 1, 120);
  assert pg_temp.horas(a) = '08:00–09:59', pg_temp.horas(a);
  -- La sala de B pedida con la unidad de A: no hay filas (y la de A, con la unidad de B, tampoco).
  h := app.mesa_horas(pg_temp.u('a1'), pg_temp.k('sb'), pg_temp.d('a2', 0), 'matutino', null);
  assert jsonb_array_length(h -> 'filas') = 0, h::text;
  h := app.mesa_horas(pg_temp.u('a2'), pg_temp.k('s1'), pg_temp.d('a1', 0), 'matutino', null);
  assert jsonb_array_length(h -> 'filas') = 0, h::text;
  -- El horario propio de una sala de A no vale para B.
  assert (select h2.p from app.mesa_horario(pg_temp.u('a2'), pg_temp.k('s2'), pg_temp.d('a2', 3), 'matutino') h2) = 480;
  assert (app.mesa_turno_abierto(pg_temp.u('a2'), pg_temp.k('s1'), pg_temp.d('a1', 0), 'matutino') ->> 'abierto')::boolean
         is false;
end $$;

rollback;
