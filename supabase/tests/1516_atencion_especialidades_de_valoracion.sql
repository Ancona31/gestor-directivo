-- 1516 (pedido 142) · La familia lee de qué especialidad es la valoración, la que sea, y nunca lo escrito. Neumología viene en el
-- catálogo. Dos hospitales; todo ficticio.
begin;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1516-' || n)::uuid $$;
create function pg_temp.sembrar(h text) returns void language plpgsql as $$
declare u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h);
begin
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1516 ' || h, 'America/Mexico_City');
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'p1516-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values (s, u, 40);
  perform app.sembrar_catalogos_servicio(s);
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefe' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefe' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefe' || h)), (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('p-base' || h), u, s, '81516001');
end $$;
select pg_temp.sembrar('a'), pg_temp.sembrar('b');
-- Solo el «b» la escribe distinto: se dice como está en su catálogo.
update public.cat_servicios_interconsulta set nombre = 'INFECTOLOGIA' where servicio_id = pg_temp.k('sb') and nombre = 'Infectología';

create temp table visto (h text, estancia uuid, pendiente uuid);
create function pg_temp.probar(h text) returns void language plpgsql as $$
declare
  e public.estancias; v_id uuid; pedidas uuid[] := '{}'; n text; dice jsonb;
  s uuid := pg_temp.k('s' || h);
begin
  assert (select count(*) from public.cat_servicios_interconsulta c where c.servicio_id = s) = 11
     and exists (select from public.cat_servicios_interconsulta c where c.servicio_id = s and c.nombre = 'Neumología' and c.activo), 'viene en el catálogo';
  perform set_config('request.jwt.claim.sub', pg_temp.k('jefe' || h)::text, true),
          set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true);
  v_id := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'María Gaviota Luna', p_via_ingreso => 'urgencias', p_nss => '1516000001', p_agregado => '1F1990OR',
    p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '1 day',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true, p_lado => 'derecho', p_cama => '412',
    p_medico_tratante_id => pg_temp.k('p-base' || h)) ->> 'estancia_id')::uuid;
  select x.* into e from public.estancias x where x.id = v_id;
  -- Del catálogo, de las que ofrece la app al contestar una valoración (sin ámbito) y escritas a mano.
  foreach n in array array['Neumología', 'infectologia', 'Hematología', 'Endocrinología', 'Psiquiatría, Dr. Reservado por ansiedad', 'Dr. Reservado, por el hígado'] loop
    pedidas := pedidas || (app.fn_crear_pendiente(e.id, 'interconsulta', 'Interconsulta a ' || n,
      case when n in ('Hematología', 'Endocrinología') then '{}' else jsonb_build_object('servicio', n, 'ambito', 'dentro') end, gen_random_uuid())).id;
  end loop;
  dice := app.atencion_valoraciones(e, (select jsonb_agg(jsonb_build_object('clave', 'falta_valoracion', 'pendiente_id', x)) from unnest(pedidas) x));
  assert (select array_agg(y order by y) from jsonb_array_elements_text(dice) y where y is not null)
       = (select array_agg(y order by y) from unnest(array['Neumología', case h when 'b' then 'INFECTOLOGIA' else 'Infectología' end, 'Hematología', 'Endocrinología', 'Psiquiatría']) y)
     and jsonb_array_length(dice) = 6 and dice ->> 5 is null, dice::text;
  assert dice::text !~* 'reservado|ansiedad|hígado', 'nunca lo escrito';
  insert into visto values (h, e.id, pedidas[1]);
end $$;
select pg_temp.probar('a'), pg_temp.probar('b');
-- Lo de un hospital no se lee con la estancia del otro.
do $$ begin
  assert app.atencion_valoraciones((select e from public.estancias e join visto v on v.estancia = e.id where v.h = 'a'),
    (select jsonb_build_array(jsonb_build_object('clave', 'falta_valoracion', 'pendiente_id', v.pendiente)) from visto v where v.h = 'b')) = '[null]', 'la vecina no se nombra';
end $$;

-- Qué se reconoce. Lo que no empieza con una especialidad no se adivina.
do $$ declare r record; begin
  for r in select * from (values
    ('INFECTOLOGIA', 'Infectología'), ('Solicitar valoración por Oncología', 'Oncología'), ('interconsulta al servicio de urología', 'Urología'),
    ('Medicina interna, por la presión', 'Medicina interna'), ('cirugia vascular', 'Angiología y cirugía vascular'), ('la UCI', 'Terapia intensiva'),
    ('Neurocirugía', 'Neurocirugía'), ('Cirugía plástica y reconstructiva', 'Cirugía plástica'), ('Medicina fisica y rehabilitacion', 'Medicina física y rehabilitación'),
    ('Valorar por cardiología', 'Cardiología'), ('Interconsulta urgente a infectología', 'Infectología'), ('IC Nefrología', 'Nefrología'), ('I.C. a Gineco', 'Ginecología y obstetricia'),
    ('Endocrino', 'Endocrinología'), ('Cirugía cardiaca', 'Cirugía cardiovascular'),
    -- El motivo o un antecedente no son la especialidad.
    ('Interconsulta por alergia a la penicilina', null), ('Interconsulta por cirugía cardiaca previa', null),
    ('Cirugía', null), ('Dra. Neumología', null), ('Cardiologíaz', null), ('Absceso, Infectología', null), ('', null), (null, null)) v (escrito, dice) loop
    assert app.especialidad_de(pg_temp.k('sa'), r.escrito) is not distinct from r.dice, format('%s: %s', r.escrito, app.especialidad_de(pg_temp.k('sa'), r.escrito));
  end loop;
  assert app.especialidad_de(pg_temp.k('sb'), 'Infecto') = 'INFECTOLOGIA' and app.especialidad_de(pg_temp.k('sa'), 'Infecto') = 'Infectología', 'cada hospital, su catálogo';
  assert not exists (select from app.especialidades_conocidas() k cross join lateral unnest(k.nombre || k.otras) f group by app.normalizar_busqueda(f) having count(*) > 1), 'sin repetidas';
  assert not exists (select from public.cat_servicios_interconsulta c where c.servicio_id = pg_temp.k('sa')
                      and not exists (select from app.especialidades_conocidas() k where k.nombre = c.nombre)), 'las de fábrica están todas';
  assert not has_function_privilege('authenticated', 'app.especialidad_de(uuid, text)', 'execute'), 'es pieza interna';
end $$;

-- Los servicios que ya existían al publicar, en los dos hospitales: con lista, vacío, con todas apagadas y con Neumología apagada.
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.k(c || h), pg_temp.k('u' || h), c, 'p1516-' || c || h from unnest(array['a', 'b']) h, unnest(array['lista', 'vacio', 'apagadas', 'neumo']) c;
insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre, activo)
  select pg_temp.k('u' || h), pg_temp.k(c || h), n, x from unnest(array['a', 'b']) h,
    (values ('lista', 'Cardiología', true), ('apagadas', 'Cardiología', false), ('neumo', 'Cardiología', true), ('neumo', 'NEUMOLOGIA', false)) v (c, n, x);
drop function app.especialidad_de(uuid, text);
drop function app.especialidades_conocidas();
\ir ../migrations/1516_atencion_especialidades_de_valoracion.sql
do $$ declare h text; begin
  foreach h in array array['a', 'b'] loop
    assert (select string_agg(x.c || ': ' || coalesce(x.l, '-'), ' | ' order by x.o) from (select c, o,
        (select string_agg(i.nombre || case when i.activo then '' else ' (apagada)' end, ', ' order by i.nombre)
           from public.cat_servicios_interconsulta i where i.servicio_id = pg_temp.k(c || h) and i.unidad_id = pg_temp.k('u' || h)) l
        from unnest(array['lista', 'vacio', 'apagadas', 'neumo']) with ordinality y (c, o)) x)
      = 'lista: Cardiología, Neumología | vacio: - | apagadas: Cardiología (apagada) | neumo: Cardiología, NEUMOLOGIA (apagada)', h;
  end loop;
end $$;
rollback;
