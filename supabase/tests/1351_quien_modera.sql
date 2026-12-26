-- 1351 · Qué se dice de quien modera la colegiada en el aviso de choque y en la bitácora, según quién mira. Dos
-- hospitales (A y B) con dos servicios cada uno: el anfitrión de la colegiada (sa, sb) y otro (oa, ob). Quien modera es
-- del otro servicio.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1351-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('auth-' || n)), true) $$;
-- El cambio lo hace «n»; queda en la bitácora con su sesión.
create function pg_temp.cambia(n text, pac text, nombre text) returns void language plpgsql as $$
begin
  perform pg_temp.soy(n);
  update public.pacientes set nombre_completo = nombre where id = pg_temp.k(pac);
end $$;
-- Lo que el choque le contesta a «n» sobre ese paciente.
create function pg_temp.choque(n text, pac text) returns jsonb language plpgsql as $$
declare d text;
begin
  perform pg_temp.soy(n);
  perform app.revisar_guardado('quirofano', 'public.pacientes', pg_temp.k(pac), '{"nombre_completo": "Visto"}',
                               '{"nombre_completo": "Otro"}', '{"nombre_completo": "Mío"}');
  return null;
exception when sqlstate 'PT409' then
  get stacked diagnostics d = pg_exception_detail;
  return d::jsonb #> '{datos,0}';
end $$;
create function pg_temp.bitacora(n text, pac text) returns text[] language plpgsql as $$
begin
  perform pg_temp.soy(n);
  return (select array_agg(coalesce(h.personal_nombre, '-') order by h.id)
            from app.historial_de('pacientes', pg_temp.k(pac)) h where h.operacion = 'U');
end $$;

-- De cada cambio, lo que las dos lecturas de la bitácora dicen de quién lo hizo: nombre y, aparte, qué más viene.
create function pg_temp.detalle(n text, pac text) returns jsonb language plpgsql as $$
declare v_una jsonb; v_otra jsonb;
begin
  perform pg_temp.soy(n);
  select jsonb_agg(jsonb_build_object('nombre', h.personal_nombre, 'persona', h.personal_declarado_id, 'cuenta', h.sesion_id,
                                      'ip', h.ip, 'navegador', h.navegador, 'ambito', h.ambito) order by h.id)
    into v_una from app.historial_de('pacientes', pg_temp.k(pac)) h where h.operacion = 'U';
  select jsonb_agg(jsonb_build_object('nombre', h.personal_nombre, 'persona', h.personal_declarado_id, 'cuenta', h.sesion_id,
                                      'ip', h.ip, 'navegador', h.navegador, 'ambito', h.ambito) order by h.id)
    into v_otra from app.cambios_del_servicio(limite => 1000) h
   where h.operacion = 'U' and h.tabla = 'public.pacientes' and h.registro_id = pg_temp.k(pac);
  assert v_una is not distinct from v_otra, format('las dos lecturas dicen lo mismo: %s / %s', v_una, v_otra);
  return v_una;
end $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.k(x || h), pg_temp.k('u' || h), 'Servicio ' || x || h, 'g1351-' || x || h
    from unnest(array['s', 'o']) x, unnest(array['a', 'b']) h;
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'g1351-%';
insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'))
  on conflict (unidad_id) do update set servicio_id = excluded.servicio_id;

create temp table quien (n text primary key, tipo tipo_personal, cuenta boolean, ambito ambito_acceso, h text, servicio text);
insert into quien
  select t.n || h, t.tipo, t.cuenta, t.ambito, h, t.s || h
    from (values ('jefe-s', 'jefe'::tipo_personal, true, null::ambito_acceso, 's'),
                 ('jefe-o', 'jefe', true, null, 'o'),
                 ('modera-', 'medico_base', true, null, 'o'),
                 ('res-s', 'residente', false, 'personal', 's'),
                 ('res-o', 'residente', false, 'personal', 'o'),
                 ('coleg-', 'colegiada_medico', false, 'colegiada', 's'),
                 ('prov-s', 'proveedor', false, 'proveedor', 's'),
                 ('prov-o', 'proveedor', false, 'proveedor', 'o')) t(n, tipo, cuenta, ambito, s)
   cross join unnest(array['a', 'b']) h;
insert into auth.users (id, is_anonymous) select pg_temp.k(n), not cuenta from quien;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), tipo, 'Persona ' || n,
         case when cuenta then pg_temp.k(n) end from quien;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), '9135100' || row_number() over (order by n)
    from quien where tipo = 'medico_base';
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), 'R2' from quien where tipo = 'residente';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), tipo, 'Origen' from quien where ambito = 'colegiada';
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), 'Empresa ficticia' from quien where ambito = 'proveedor';
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado)
  select pg_temp.k(n), pg_temp.k(servicio), pg_temp.k('u' || h), ambito, pg_temp.k('p-' || n), true, false, 'pin', true
    from quien where not cuenta;
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, provisional)
  select pg_temp.k(x || s.clave), s.unidad_id, s.id, 'Paciente', true
    from public.servicios s, unnest(array['nuevo-', 'viejo-', 'ajeno-']) x where s.clave like 'g1351-%';
select app.proteger_guardados(s.id, 'quirofano', true) from public.servicios s where s.clave like 'g1351-%';

select set_config('request.headers', '{"x-forwarded-for": "203.0.113.7", "user-agent": "Navegador ficticio"}', true);

-- Lo de antes de 1339: la bitácora no reconocía a quien modera y solo guardó su cuenta. Se logra cambiando antes del
-- nombramiento, que luego se anota con la fecha en que ya moderaba.
select pg_temp.cambia('modera-' || h, 'viejo-g1351-s' || h, 'Cambio viejo') from unnest(array['a', 'b']) h;
do $$
begin
  assert (select count(*) = 2 and bool_and(b.personal_declarado_id is null and b.ambito = 'sistema')
            from auditoria.cambios b where b.operacion = 'U'
             and b.registro_id in (pg_temp.k('viejo-g1351-sa'), pg_temp.k('viejo-g1351-sb'))), 'quedan como los de antes';
end $$;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, desde)
  select pg_temp.k('u' || h), pg_temp.k('s' || h), pg_temp.k('p-' || n), pg_temp.k(servicio), now() - interval '1 day'
    from quien where n like 'modera-%';
select pg_temp.cambia('modera-' || h, 'nuevo-g1351-' || x || h, 'Cambio de quien modera')
  from unnest(array['s', 'o']) x, unnest(array['a', 'b']) h;

-- 1. El choque, según quién mira, con lo nuevo y con lo viejo.
do $$
declare h text; x text; f jsonb; v_solo jsonb; v_todo jsonb; v_hoy text;
begin
  foreach h in array array['a', 'b'] loop
    -- El nombre que hoy ven los de otro servicio: el de quien cerró la programación.
    v_hoy := app.colegiada_ciclo_json(jsonb_populate_record(null::public.colegiada_ciclos, jsonb_build_object(
               'unidad_id', pg_temp.k('u' || h), 'cerrada_por', pg_temp.k('p-modera-' || h), 'cerrada_en', now(),
               'carga_desde', now(), 'junta_en', now(), 'limite_en', now(), 'rango', '[2027-01-04,2027-01-11)')),
               false, now(), false, 'jefe', null) ->> 'cerrada_por';
    v_solo := jsonb_build_object('nombre', v_hoy, 'tu', false);
    v_todo := v_solo || '{"tipo": "medico_base", "grado": null}';
    assert v_hoy = 'Persona modera-' || h, v_hoy;
    foreach x in array array['nuevo-g1351-s', 'viejo-g1351-s'] loop
      f := pg_temp.choque('jefe-s' || h, x || h);
      assert f -> 'por' = v_solo and f ->> 'en' is not null, format('el jefe del anfitrión, %s: %s', x, f);
      f := pg_temp.choque('res-s' || h, x || h);
      assert f -> 'por' = v_solo, format('el residente del anfitrión, %s: %s', x, f);
      f := pg_temp.choque('coleg-' || h, x || h);
      assert f -> 'por' = v_solo, format('la colegiada, %s: %s', x, f);
      f := pg_temp.choque('prov-s' || h, x || h);
      assert f ->> 'por' is null and f ->> 'en' is not null, format('el proveedor de otro servicio, %s: %s', x, f);
      f := pg_temp.choque('modera-' || h, x || h);
      assert f -> 'por' = v_todo || '{"tu": true}', format('quien modera, %s: %s', x, f);
    end loop;
    -- Los de su servicio, como siempre.
    f := pg_temp.choque('jefe-o' || h, 'nuevo-g1351-o' || h);
    assert f -> 'por' = v_todo, format('su jefe: %s', f);
    f := pg_temp.choque('res-o' || h, 'nuevo-g1351-o' || h);
    assert f -> 'por' = v_todo, format('su residente: %s', f);
    f := pg_temp.choque('prov-o' || h, 'nuevo-g1351-o' || h);
    assert f -> 'por' = v_solo, format('el proveedor de su servicio: %s', f);
  end loop;
end $$;

-- 2. Lo que cambia el residente: grado para los suyos; solo el nombre para quien modera desde otro servicio y la colegiada.
do $$
declare f jsonb;
begin
  perform pg_temp.cambia('res-sa', 'ajeno-g1351-sa', 'Cambio del residente');
  f := pg_temp.choque('jefe-sa', 'ajeno-g1351-sa');
  assert f -> 'por' = '{"nombre": "Persona res-sa", "tipo": "residente", "grado": "R2", "tu": false}', f::text;
  f := pg_temp.choque('modera-a', 'ajeno-g1351-sa');
  assert f -> 'por' = '{"nombre": "Persona res-sa", "tu": false}', f::text;
  f := pg_temp.choque('coleg-a', 'ajeno-g1351-sa');
  assert f -> 'por' = '{"nombre": "Persona res-sa", "tu": false}', f::text;
end $$;

-- 3. La bitácora del jefe: el nombre de quien modera, de lo nuevo y de lo viejo; de nadie más de otro servicio.
do $$
declare h text; b text[];
begin
  foreach h in array array['a', 'b'] loop
    b := pg_temp.bitacora('jefe-s' || h, 'nuevo-g1351-s' || h);
    assert b = array['Persona modera-' || h], b::text;
    b := pg_temp.bitacora('jefe-s' || h, 'viejo-g1351-s' || h);
    assert b = array['Persona modera-' || h], b::text;
    b := pg_temp.bitacora('jefe-o' || h, 'nuevo-g1351-o' || h);
    assert b = array['Persona modera-' || h], b::text;
    -- El jefe del anfitrión modera sin nombramiento; el del otro servicio no modera.
    perform pg_temp.cambia('jefe-s' || h, 'ajeno-g1351-o' || h, 'Cambio del jefe que modera'),
            pg_temp.cambia('res-s' || h, 'ajeno-g1351-o' || h, 'Cambio de un residente de fuera');
    b := pg_temp.bitacora('jefe-o' || h, 'ajeno-g1351-o' || h);
    assert b = array['Persona jefe-s' || h, '-'], b::text;
  end loop;
  -- Al dejar de moderar, lo que cambió entonces conserva su nombre; lo que cambie después ya no lo lleva.
  update public.moderadores_colegiada set anulado_en = clock_timestamp() where personal_id = pg_temp.k('p-modera-a');
  perform pg_temp.cambia('modera-a', 'nuevo-g1351-sa', 'Ya no modera');
  b := pg_temp.bitacora('jefe-sa', 'nuevo-g1351-sa');
  assert b = array['Persona modera-a', '-'], b::text;
end $$;

-- 4. Lo demás de cada cambio (persona, cuenta, dirección, navegador y ámbito) es solo de los de su servicio.
do $$
declare h text; x text; d jsonb; r jsonb; v_nada constant jsonb :=
  '{"persona": null, "cuenta": null, "ip": null, "navegador": null, "ambito": null}';
begin
  foreach h in array array['a', 'b'] loop
    foreach x in array array['nuevo-g1351-s', 'viejo-g1351-s'] loop
      d := pg_temp.detalle('jefe-s' || h, x || h) -> 0;
      assert d = v_nada || jsonb_build_object('nombre', 'Persona modera-' || h), format('quien modera, %s: %s', x, d);
    end loop;
    -- Los de otro servicio en la bitácora de este: el jefe que modera, solo su nombre; el residente, ni eso.
    d := pg_temp.detalle('jefe-o' || h, 'ajeno-g1351-o' || h);
    assert d = jsonb_build_array(v_nada || jsonb_build_object('nombre', 'Persona jefe-s' || h), v_nada || '{"nombre": null}'), d::text;
    -- Su jefe sí ve todo lo de quien modera: es de los suyos.
    d := pg_temp.detalle('jefe-o' || h, 'nuevo-g1351-o' || h) -> 0;
    assert d ->> 'nombre' = 'Persona modera-' || h and d ->> 'persona' = pg_temp.k('p-modera-' || h)::text
       and d ->> 'cuenta' = pg_temp.k('modera-' || h)::text and d ->> 'ambito' is not null, d::text;
  end loop;
  -- Después de moderar, tampoco.
  assert pg_temp.detalle('jefe-sa', 'nuevo-g1351-sa') -> 1 = v_nada || '{"nombre": null}';
  -- El residente de su servicio, completo.
  d := pg_temp.detalle('jefe-sa', 'ajeno-g1351-sa') -> 0;
  assert d ->> 'nombre' = 'Persona res-sa' and d ->> 'persona' = pg_temp.k('p-res-sa')::text
     and d ->> 'cuenta' = pg_temp.k('res-sa')::text and d ->> 'ambito' = 'personal' and d ->> 'navegador' is not null
     and d ->> 'ip' is not null, d::text;
  assert pg_temp.detalle('jefe-sb', 'ajeno-g1351-sa') is null, 'la bitácora del otro hospital';
  -- De quién es cada cambio cuando no hay persona: el aparato del servicio es suyo; el de otro o uno sin dueño, no.
  assert (select a.propio from app.autor_del_cambio(pg_temp.k('ua'), pg_temp.k('sa'), null, pg_temp.k('res-sa'), now()) a);
  assert not (select a.propio from app.autor_del_cambio(pg_temp.k('ua'), pg_temp.k('sa'), null, pg_temp.k('res-oa'), now()) a);
  assert not (select a.propio from app.autor_del_cambio(pg_temp.k('ua'), pg_temp.k('sa'), null, gen_random_uuid(), now()) a);
  assert not (select a.propio or a.nombre is not null
                from app.autor_del_cambio(pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('p-res-sb'), null, now()) a), 'el vecino';
  assert (select a.propio and a.nombre is null from app.autor_del_cambio(pg_temp.k('ua'), pg_temp.k('sa'), null, null, now()) a),
    'una tarea del sistema';
end $$;

-- 5. Los avisos de Acceso, con la misma regla: quién hizo el cambio y quién resolvió una solicitud.
do $$
declare h text; v jsonb; q text; v_solo jsonb; v_todo jsonb;
begin
  foreach h in array array['a', 'b'] loop
    foreach q in array array['autor', 'solicitud'] loop
      for v, v_solo, v_todo in
        select case q when 'autor' then app.autor_quien(y, p.id)
                 else app.solicitud_como_esta(jsonb_populate_record(null::privado.solicitudes_acceso, jsonb_build_object(
                        'unidad_id', p.unidad_id, 'resuelta_por', p.id)), y.id) -> 'por' end,
               jsonb_build_object('nombre', p.nombre_completo, 'tu', false),
               case when y.servicio_id = p.servicio_id
                    then jsonb_build_object('tipo', p.tipo, 'grado', case when p.tipo = 'residente' then 'R2' end) else '{}' end
          from public.personal y, public.personal p
         where y.id in (pg_temp.k('p-jefe-s' || h), pg_temp.k('p-jefe-o' || h))
           and p.id in (pg_temp.k('p-modera-' || h), pg_temp.k('p-res-s' || h), pg_temp.k('p-res-o' || h))
      loop
        assert v = v_solo || v_todo, format('%s: %s', q, v);
      end loop;
    end loop;
  end loop;
  assert app.autor_quien((select y from public.personal y where y.id = pg_temp.k('p-jefe-sa')), pg_temp.k('p-modera-b')) is null,
    'de otro hospital, nada';
  assert app.solicitud_como_esta(jsonb_populate_record(null::privado.solicitudes_acceso, jsonb_build_object(
           'unidad_id', pg_temp.k('ub'), 'resuelta_por', pg_temp.k('p-modera-b'))), pg_temp.k('p-jefe-sa')) ->> 'por' is null;
end $$;

-- 6. Los hospitales no se ven.
do $$
declare x text; f jsonb;
begin
  foreach x in array array['nuevo-g1351-s', 'viejo-g1351-s'] loop
    assert pg_temp.bitacora('jefe-sa', x || 'b') is null, x || ': la bitácora de B';
    f := pg_temp.choque('jefe-sa', x || 'b');
    assert f ->> 'por' is null and f ->> 'en' is null, format('%s: %s', x, f);
    f := pg_temp.choque('modera-b', x || 'a');
    assert f ->> 'por' is null and f ->> 'en' is null, format('%s: %s', x, f);
  end loop;
  perform pg_temp.soy('modera-b');
  assert app.guardado_quien(pg_temp.k('p-modera-a')) is null, 'el vecino no sabe quién es';
end $$;

rollback;
