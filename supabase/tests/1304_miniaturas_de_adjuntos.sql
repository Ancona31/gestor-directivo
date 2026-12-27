-- Pruebas de 1304: miniaturas de los adjuntos. Dos unidades (y un segundo servicio en la A): quien no puede ver el
-- adjunto no recibe su miniatura; verla se registra como «miniatura» y no como «ver»; anulado, deja de entregarse;
-- solo el servidor las guarda y no cuentan para el tope de archivos.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create function pg_temp.guardar(n text, v uuid) returns void
language sql as $$ insert into k values (n, v) $$;
create function pg_temp.lecturas(n text, accion text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from auditoria.lecturas l
   where l.objeto_tipo = 'archivo' and l.objeto_id = pg_temp.k(n) and l.accion::text = $2
$$;
create function pg_temp.subir(archivo uuid) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;
-- Cuántas miniaturas con imagen recibe la sesión de todas las que hay.
create function pg_temp.recibe() returns bigint language sql as $$
  select count(contenido) from app.fn_ver_miniaturas(array(select id from k where nombre like 'foto%'))
$$;

-- ── Datos: A con dos servicios (b1, b3) y B (b2) ───────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000001304a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001304a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001304b1', '00000000-0000-0000-0000-0000001304a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001304b2', '00000000-0000-0000-0000-0000001304a2', 'Ortopedia B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001304b3', '00000000-0000-0000-0000-0000001304a1', 'Cirugía A', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{"censo": {"adjuntos_max_por_estancia": 3}}' from public.servicios
 where id::text like '00000000-0000-0000-0000-0000001304b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000001304d' || n)::uuid, true from generate_series(1, 6) n;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000001304f1', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000001304c9', '00000000-0000-0000-0000-0000001304a1',
   '00000000-0000-0000-0000-0000001304b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000001304f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select ('00000000-0000-0000-0000-0000001304c' || n)::uuid, s.unidad_id, s.id, 'residente', 'Res Prueba ' || n
  from generate_series(1, 3) n
  join public.servicios s on s.id = ('00000000-0000-0000-0000-0000001304b' || n)::uuid;
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select id, unidad_id, servicio_id, null, 'R2' from public.personal
 where id::text like '00000000-0000-0000-0000-0000001304c%' and tipo = 'residente';
-- d1..d3: residentes de b1, b2 y b3 · d4: quirófano de b1 · d5: colegiada de A · d6: proveedor de A.
do $$
declare n int; v_ambito text;
begin
  for n in 1..3 loop
    perform app.canjear_enlace(app.crear_enlace_piso(('00000000-0000-0000-0000-0000001304b' || n)::uuid),
                               ('00000000-0000-0000-0000-0000001304d' || n)::uuid, null, null);
    perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000001304c' || n)::uuid,
                                   ('00000000-0000-0000-0000-0000001304d' || n)::uuid);
  end loop;
  perform pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000001304b1', 'quirofano'),
                             '00000000-0000-0000-0000-0000001304d4', null, null);
  -- La colegiada y el proveedor: la misma sesión de dispositivo con su ámbito, sin pasar por su registro.
  set local session_replication_role = replica;
  foreach v_ambito in array array['colegiada', 'proveedor'] loop
    n := case v_ambito when 'colegiada' then 5 else 6 end;
    insert into public.sesiones_dispositivo (id, unidad_id, servicio_id, ambito, personal_declarado_id, nombre_fijo, origen)
    select ('00000000-0000-0000-0000-0000001304d' || n)::uuid, s.unidad_id, s.servicio_id,
           v_ambito::public.ambito_acceso, '00000000-0000-0000-0000-0000001304c1', true, 'pin'
      from public.sesiones_dispositivo s where s.id = '00000000-0000-0000-0000-0000001304d4';
  end loop;
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated, service_role, anon;

-- Dos fotos y un PDF de A; una foto de cada vecino. Una más de A sin miniatura (de antes).
set local role authenticated;
do $$
declare v record; r jsonb; e uuid;
begin
  for v in select * from (values (1, '1304000001'), (2, '1304000002'), (3, '1304000003')) x (n, nss) loop
    perform pg_temp.como(('00000000-0000-0000-0000-0000001304d' || v.n)::uuid);
    e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
            p_nombre_completo => 'Paciente Prueba', p_via_ingreso => 'urgencias', p_nss => v.nss,
            p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid;
    perform pg_temp.guardar('estancia' || v.n, e);
    r := app.fn_reservar_adjunto(p_estancia => e, p_tipo => 'estudio', p_mime => 'image/jpeg', p_bytes => 1000,
                                 p_modalidad => 'rx');
    perform pg_temp.guardar('foto' || v.n, (r ->> 'archivo_id')::uuid);
  end loop;
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d1');
  r := app.fn_reservar_adjunto(p_estancia => pg_temp.k('estancia1'), p_tipo => 'estudio', p_mime => 'image/jpeg',
                               p_bytes => 1000, p_modalidad => 'rx');
  perform pg_temp.guardar('foto_vieja', (r ->> 'archivo_id')::uuid);
  r := app.fn_reservar_adjunto(p_estancia => pg_temp.k('estancia1'), p_tipo => 'documento',
                               p_mime => 'application/pdf', p_bytes => 1000, p_titulo => 'Prueba', p_paginas => 1);
  perform pg_temp.guardar('foto_pdf', (r ->> 'archivo_id')::uuid);
end $$;
reset role;

-- ── 1. Solo el servidor las guarda ─────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('service_role', 'app.fn_guardar_miniatura(uuid, bytea)', 'execute')
     and not has_function_privilege('authenticated', 'app.fn_guardar_miniatura(uuid, bytea)', 'execute')
     and not has_function_privilege('anon', 'app.fn_ver_miniaturas(uuid[])', 'execute');
  assert not has_table_privilege('authenticated', 'public.miniaturas_de_adjuntos', 'select, insert, update, delete')
     and not has_table_privilege('service_role', 'public.miniaturas_de_adjuntos', 'select, insert, update, delete'),
    'la tabla no se toca directo';
end $$;
set local role service_role;
select app.fn_guardar_miniatura(id, convert_to('mini-' || nombre, 'UTF8')) from k
 where nombre in ('foto1', 'foto2', 'foto3', 'foto_pdf');
reset role;
do $$
begin
  assert (select count(*) from public.miniaturas_de_adjuntos m join public.adjuntos j using (archivo_id)
           where m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id and m.archivo_id in (select id from k)) = 3,
    'cada una con la unidad y el servicio de su adjunto; el PDF no lleva';
  assert (select array_agg(servicio_id) from public.miniaturas_de_adjuntos where archivo_id = pg_temp.k('foto1'))
         = array['00000000-0000-0000-0000-0000001304b1'::uuid];
  assert pg_temp.error_de(format('insert into public.miniaturas_de_adjuntos (archivo_id, unidad_id, servicio_id)
           values (%L, %L, %L)', pg_temp.k('foto_vieja'), '00000000-0000-0000-0000-0000001304a2',
           '00000000-0000-0000-0000-0000001304b2')) like '23503:%', 'nunca de otro servicio que su adjunto';
  assert pg_temp.error_de(format('select app.fn_guardar_miniatura(%L, %L::bytea)', pg_temp.k('foto_vieja'),
           '\x' || repeat('00', 14337))) like '23514:%', 'de 14 KB a lo mucho';
  assert not exists (select from auditoria.cambios where tabla = 'public.miniaturas_de_adjuntos'
                      and despues ? 'contenido'), 'la imagen no va a la bitácora';
end $$;

-- ── 2. Pendiente de confirmar: todavía no se entrega ───────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001304d1');
do $$ begin assert pg_temp.recibe() = 0, 'sin confirmar no se entrega'; end $$;
reset role;
select pg_temp.subir(id) from k where nombre like 'foto%';
select app.fn_confirmar_archivo(id, sha256('x'::bytea)) from k where nombre like 'foto%';

-- ── 3. Quién la recibe, y su lectura ───────────────────────────────────────────
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d1');
  select * into r from app.fn_ver_miniaturas(array[pg_temp.k('foto1')]);
  assert decode(r.contenido, 'base64') = convert_to('mini-foto1', 'UTF8') and r.mime = 'image/webp' and not r.falta;
  assert pg_temp.lecturas('foto1', 'miniatura') = 1 and pg_temp.lecturas('foto1', 'ver') = 0,
    'verla es «miniatura», no «ver»';
  perform app.fn_abrir_archivo(pg_temp.k('foto1'));
  assert pg_temp.lecturas('foto1', 'miniatura') = 1 and pg_temp.lecturas('foto1', 'ver') = 1,
    'abrir la completa es «ver»';
  -- Pidiendo todas: solo las suyas. La de antes dice que falta y no se registra; el PDF no viene.
  assert (select array_agg(archivo_id order by archivo_id)
            from app.fn_ver_miniaturas(array(select id from k where nombre like 'foto%')))
         = (select array_agg(id order by id) from k where nombre in ('foto1', 'foto_vieja'));
  assert (select falta and contenido is null from app.fn_ver_miniaturas(array[pg_temp.k('foto_vieja')]));
  assert pg_temp.lecturas('foto_vieja', 'miniatura') = 0;
  assert pg_temp.error_de('select * from app.fn_ver_miniaturas(array(select gen_random_uuid()
                             from generate_series(1, 25)))') like '22023:%';
  assert pg_temp.error_de('select * from public.miniaturas_de_adjuntos') like '42501:%';
  -- El jefe de A, también.
  perform pg_temp.como('00000000-0000-0000-0000-0000001304f1');
  assert pg_temp.recibe() = 1, 'el jefe recibe la de su servicio';
  -- Otra unidad y otro servicio de la misma unidad: cada uno solo la suya, y nada queda registrado en la ajena.
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d2');
  assert pg_temp.recibe() = 1 and pg_temp.lecturas('foto2', 'miniatura') = 1, 'la otra unidad, solo la suya';
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d3');
  assert pg_temp.recibe() = 1 and pg_temp.lecturas('foto3', 'miniatura') = 1, 'el otro servicio, solo la suya';
  assert pg_temp.lecturas('foto1', 'miniatura') = 3, 'residente (2) y jefe (1); los vecinos no la tocaron';
  -- Quirófano, colegiada, proveedor y sin sesión: nada.
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d4');
  assert app.ambito() is null and pg_temp.error_de('select pg_temp.recibe()') like '42501:%', 'quirófano';
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d5');
  assert (app.sesion()).ambito = 'colegiada' and pg_temp.error_de('select pg_temp.recibe()') like '42501:%', 'colegiada';
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d6');
  assert (app.sesion()).ambito = 'proveedor' and pg_temp.error_de('select pg_temp.recibe()') like '42501:%', 'proveedor';
  perform pg_temp.como(null);
  assert pg_temp.error_de('select pg_temp.recibe()') like '42501:%', 'sin sesión';
end $$;
reset role;

-- La política, por si se diera permiso de leer la tabla: la misma visibilidad.
grant select on public.miniaturas_de_adjuntos to authenticated;
set local role authenticated;
do $$
begin
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d1');
  assert (select array_agg(archivo_id) from public.miniaturas_de_adjuntos) = array[pg_temp.k('foto1')];
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d2');
  assert (select array_agg(archivo_id) from public.miniaturas_de_adjuntos) = array[pg_temp.k('foto2')];
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d5');
  assert not exists (select from public.miniaturas_de_adjuntos), 'la colegiada no ve ninguna';
end $$;
reset role;
revoke select on public.miniaturas_de_adjuntos from authenticated;

-- ── 4. No cuentan para el tope de archivos; hacerlas no mueve el en vivo ───────
set local role authenticated;
do $$
declare v_huella text;
begin
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d1');
  -- El tope es 3 y ya hay 3 adjuntos (dos fotos y el PDF), con una miniatura: lo que llena es lo de siempre.
  assert pg_temp.error_de(format('select app.fn_reservar_adjunto(p_estancia => %L, p_tipo => ''estudio'',
           p_mime => ''image/jpeg'', p_bytes => 1000, p_modalidad => ''rx'')', pg_temp.k('estancia1'))) like '22023:%';
  v_huella := app.en_vivo_version();
  set local role service_role;
  perform app.fn_guardar_miniatura(pg_temp.k('foto_vieja'), null);
  set local role authenticated;
  assert app.en_vivo_version() = v_huella, 'la miniatura de una foto vieja no refresca pantallas';
  -- Se intentó y no se pudo: ya no «falta», para no volver a intentarlo en cada vista.
  assert (select not falta and contenido is null from app.fn_ver_miniaturas(array[pg_temp.k('foto_vieja')]));
end $$;

-- ── 5. Anulado el adjunto, deja de entregarse (también al jefe) ────────────────
do $$
begin
  perform pg_temp.como('00000000-0000-0000-0000-0000001304f1');
  perform app.fn_anular_archivo(pg_temp.k('foto1'), 'Foto de otro paciente');
  assert pg_temp.recibe() = 0, 'el jefe ya no la recibe';
  perform pg_temp.como('00000000-0000-0000-0000-0000001304d1');
  assert pg_temp.recibe() = 0, 'el residente tampoco';
end $$;
reset role;
rollback;
