-- 1339 · Quién puede guardar con las piezas comunes (1308 y 1309): cada tipo de cuenta, con la protección apagada y
-- encendida, en dos hospitales. Hospital A: servicio anfitrión de la colegiada (sa) y otro servicio (so). Hospital B:
-- su anfitrión (sb), con las mismas personas.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1339-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('auth-' || n)), true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail;
  return jsonb_build_object('codigo', s, 'pista', h, 'detalle', case when d like '{%' then d::jsonb end);
end $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 'g1339-a'), (pg_temp.k('so'), pg_temp.k('ua'), 'Otro de A', 'g1339-o'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 'g1339-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where id in (pg_temp.k('sa'), pg_temp.k('so'), pg_temp.k('sb'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'))
  on conflict (unidad_id) do update set servicio_id = excluded.servicio_id;

-- Cada tipo, una vez por hospital. «servicio» es el de su ficha; «espera», el que debe dar el guardado.
create temp table quien (n text primary key, tipo tipo_personal, cuenta boolean, ambito ambito_acceso,
                         unidad text, servicio text, espera text);
insert into quien
  select t.n || '-' || h.h, t.tipo, t.cuenta, t.ambito, 'u' || h.h,
         case when t.otro and h.h = 'a' then 'so' else 's' || h.h end,
         case when t.otro and h.h = 'a' and t.n <> 'moderador' then 'so' else 's' || h.h end
    from (values ('jefe', 'jefe'::tipo_personal, true, null::ambito_acceso, false),
                 ('jefa-de-otro', 'jefe', true, null, true),
                 ('suplente', 'medico_base', true, null, false),
                 ('moderador', 'medico_base', true, null, true),
                 ('base', 'medico_base', false, 'personal', false),
                 ('residente', 'residente', false, 'personal', false),
                 ('colegiada', 'colegiada_medico', false, 'colegiada', false),
                 ('asistente', 'colegiada_asistente', false, 'colegiada', false),
                 ('proveedor', 'proveedor', false, 'proveedor', false)) t(n, tipo, cuenta, ambito, otro)
   cross join (values ('a'), ('b')) h(h)
   where not (t.n = 'jefa-de-otro' and h.h = 'b');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), not cuenta from quien;
insert into auth.users (id, is_anonymous)
  select pg_temp.k(x), true from unnest(array['sin-nombre', 'kiosko', 'pantalla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.k('p-' || n), pg_temp.k(unidad), pg_temp.k(servicio), tipo, 'Persona ' || n,
         case when cuenta then pg_temp.k(n) end from quien;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select pg_temp.k('p-' || n), pg_temp.k(unidad), pg_temp.k(servicio), '9131' || lpad(row_number() over (order by n)::text, 4, '0')
    from quien where tipo = 'medico_base';
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k(unidad), pg_temp.k(servicio), 'R2' from quien where tipo = 'residente';
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  select pg_temp.k(unidad), pg_temp.k(servicio), pg_temp.k('p-' || n), current_date - 2, current_date + 2
    from quien where n like 'suplente%';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select pg_temp.k('p-' || n), pg_temp.k(unidad), pg_temp.k(servicio), tipo, 'Origen' from quien where ambito = 'colegiada';
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select pg_temp.k('p-' || n), pg_temp.k(unidad), pg_temp.k(servicio), 'Empresa ficticia' from quien where ambito = 'proveedor';
-- Modera quien se nombra; la jefa del otro servicio también modera y conserva el suyo.
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  select pg_temp.k(unidad), pg_temp.k('s' || right(unidad, 1)), pg_temp.k('p-' || n), pg_temp.k(servicio)
    from quien where n like 'moderador%' or n like 'jefa-de-otro%';
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado)
  select pg_temp.k(n), pg_temp.k(servicio), pg_temp.k(unidad), ambito, pg_temp.k('p-' || n), true, false, 'pin', true
    from quien where not cuenta;
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  select pg_temp.k('e-' || n), pg_temp.k('sa'), pg_temp.k('ua'), a, sha256(convert_to('1339-' || n, 'UTF8')), now()
    from (values ('sin-nombre', 'personal'::ambito_acceso), ('kiosko', 'kiosko'), ('pantalla', 'pantalla')) x(n, a);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  select pg_temp.k(n), pg_temp.k('sa'), pg_temp.k('ua'), a, pg_temp.k('e-' || n), 'enlace'
    from (values ('sin-nombre', 'personal'::ambito_acceso), ('kiosko', 'kiosko'), ('pantalla', 'pantalla')) x(n, a);

-- Un paciente por servicio: su nombre lo cambia primero el residente (en el otro servicio, su jefa).
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, provisional)
  select pg_temp.k('pac-' || right(x, 1)), s.unidad_id, s.id, 'Paciente', true
    from unnest(array['sa', 'so', 'sb']) x join public.servicios s on s.id = pg_temp.k(x);

-- 1. Cada tipo recibe su hospital, su servicio y su persona.
do $$
declare q record; a record;
begin
  for q in select * from quien loop
    perform pg_temp.soy(q.n);
    a := app.guardado_ambito();
    assert (a.unidad_id, a.servicio_id, a.personal_id) = (pg_temp.k(q.unidad), pg_temp.k(q.espera), pg_temp.k('p-' || q.n)),
      format('%s: %s', q.n, a);
  end loop;
end $$;

-- 2. Apagada: a todos les guarda como antes, con y sin lo visto, y la clave no repite.
do $$
declare q record; f jsonb;
begin
  for q in select * from quien loop
    perform pg_temp.soy(q.n);
    assert not app.guardados_protegidos('quirofano'), q.n;
    assert app.revisar_guardado('quirofano', 'public.pacientes', pg_temp.k('pac-a'), '{"x": 1}', '{"x": 2}', '{"x": 3}')
           = 'guardar', q.n;
    assert app.revisar_guardado('quirofano', 'public.pacientes', pg_temp.k('pac-a'), null, '{"x": 2}', '{"x": 3}')
           = 'guardar', q.n;
    assert app.lista_protegida('quirofano', '{A}', '{A,B}', '{A,C}') = '{A,C}', q.n;
    assert app.guardado_repetido(pg_temp.k('clave-' || q.n), 'prueba', '{"c": 1}') is null, q.n || ': clave nueva';
    perform app.guardado_listo(pg_temp.k('clave-' || q.n), '{"id": 7}');
    assert app.guardado_repetido(pg_temp.k('clave-' || q.n), 'prueba', '{"c": 1}') = '{"id": 7}', q.n || ': repetida';
  end loop;
  assert (select count(*) from privado.guardados_recibidos g join quien w on g.clave = pg_temp.k('clave-' || w.n)
           where (g.unidad_id, g.servicio_id, g.personal_id)
                 = (pg_temp.k(w.unidad), pg_temp.k(w.espera), pg_temp.k('p-' || w.n))) = (select count(*) from quien),
    'cada clave queda en su hospital, su servicio y su persona';
end $$;

-- 3. Encendida en el hospital A: protege a todos los de A, con quién y cuándo, y a nadie de B.
do $$
declare q record; f jsonb; v_pac uuid;
begin
  perform app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true),
          app.proteger_guardados(pg_temp.k('so'), 'quirofano', true);
  for q in select * from quien loop
    v_pac := pg_temp.k('pac-' || right(q.unidad, 1));
    -- Otra persona del mismo hospital acaba de cambiarlo.
    perform pg_temp.soy(case when q.n like 'residente%' then 'base-' else 'residente-' end || right(q.unidad, 1));
    update public.pacientes set nombre_completo = 'Paciente ' || q.n where id = v_pac;
    perform pg_temp.soy(q.n);
    if q.unidad = 'ub' then
      assert not app.guardados_protegidos('quirofano'), q.n || ': B sigue apagado';
      assert app.revisar_guardado('quirofano', 'public.pacientes', v_pac, '{"nombre_completo": "Paciente"}',
               '{"nombre_completo": "Otro"}', '{"nombre_completo": "Mío"}') = 'guardar', q.n;
      continue;
    end if;
    assert app.guardados_protegidos('quirofano') and not app.guardados_protegidos('piso'), q.n || ': solo quirófano';
    f := pg_temp.falla(format($q$select app.revisar_guardado('quirofano', 'public.pacientes', %L,
           '{"nombre_completo": "Paciente"}', %L, '{"nombre_completo": "Mío"}')$q$, v_pac,
           jsonb_build_object('nombre_completo', 'Paciente ' || q.n)));
    assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', format('%s: %s', q.n, f);
    assert f #>> '{detalle,datos,0,por,nombre}'
           = 'Persona ' || case when q.n like 'residente%' then 'base-a' else 'residente-a' end, format('%s: %s', q.n, f);
    assert app.lista_protegida('quirofano', '{A}', '{A,B}', '{A,C}') = '{A,B,C}', q.n || ': la lista suma';
  end loop;
end $$;

-- 4. Lo que cambia quien modera se le dice a los demás con su nombre, y nada de eso llega al otro hospital.
do $$
declare f jsonb;
begin
  perform pg_temp.soy('moderador-a');
  update public.pacientes set nombre_completo = 'Del moderador' where id = pg_temp.k('pac-a');
  perform pg_temp.soy('residente-a');
  f := app.guardado_ultimo_cambio('public.pacientes', pg_temp.k('pac-a'), '{nombre_completo}');
  assert f #>> '{por,nombre}' = 'Persona moderador-a', f::text;
  assert (select b.ambito from auditoria.cambios b where b.registro_id = pg_temp.k('pac-a')
           order by b.id desc limit 1) = 'moderador', 'la bitácora dice quién';
  perform pg_temp.soy('moderador-b');
  assert app.guardado_repetido(pg_temp.k('clave-moderador-a'), 'prueba', '{"c": 1}') is null, 'la clave de A no existe en B';
  assert app.guardado_ultimo_cambio('public.pacientes', pg_temp.k('pac-a'), '{nombre_completo}') ->> 'por' is null;
  assert app.guardado_quien(pg_temp.k('p-moderador-a')) is null, 'el vecino no sabe quién es';
end $$;

-- 5. Sin permiso: moderación retirada, suplencia terminada, kiosko, pantalla, el piso sin nombre y nadie.
do $$
declare x text; f jsonb;
begin
  update public.moderadores_colegiada set anulado_en = now() where personal_id = pg_temp.k('p-moderador-a');
  update public.suplencias_jefatura set anulado_en = now() where personal_id = pg_temp.k('p-suplente-a');
  foreach x in array array['moderador-a', 'suplente-a', 'kiosko', 'pantalla', 'nadie', 'sin-nombre'] loop
    perform pg_temp.soy(x);
    f := pg_temp.falla('select app.guardado_ambito()');
    assert f ->> 'codigo' = '42501' and (f ->> 'pista' = 'sin_nombre') = (x = 'sin-nombre'), format('%s: %s', x, f);
  end loop;
  perform pg_temp.soy('moderador-b');
  assert (app.guardado_ambito()).servicio_id = pg_temp.k('sb'), 'el moderador de B sigue';
end $$;

rollback;
