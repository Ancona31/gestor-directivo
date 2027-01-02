-- 1581 · Quien entra, sale, se deshace o regresa se anota con su internamiento y nada más, en cada hospital: así el piso lee solo su renglón.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
delete from public.ausentismos;
delete from public.rol_tratante;
update public.medicos_base set orden_rol = case when personal_id::text ~ '4$' then 1 else 2 end;
set local session_replication_role = origin;

-- De un servicio, lo que se anotó desde la última vez de lo que oye el piso, y de quién; '*' es todo el servicio.
create function pg_temp.anotado(h text) returns text language plpgsql security definer as $$
declare v text;
begin
  assert not exists (select from privado.registro_cambios where servicio_id <> pg_temp.id_de(h)), h || ': se anotó en otro servicio';
  select string_agg(distinct r.clase || case when r.sujeto = r.servicio_id then ' *' else ' ' || r.sujeto end, E'\n') into v
    from privado.registro_cambios r where r.alcance = 'servicio' and r.clase <> 'aviso';
  delete from privado.registro_cambios;
  return v;
end $$;
create function pg_temp.turno(h text) returns uuid language sql security definer as $$ select estancia_id from public.rol_tratante where servicio_id = pg_temp.id_de(h) $$;
create function pg_temp.retirada(p uuid) returns timestamptz language sql security definer as $$ select invalidada_en from public.estancias where id = p $$;
create function pg_temp.ingresa(nss text, cama text) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Inventado', p_via_ingreso => 'urgencias', p_nss => nss,
    p_agregado => '1M1980OR', p_diagnostico_cie10 => 'S82.6', p_diagnostico_texto => 'Fractura de tobillo, Weber B', p_lado => 'izquierdo', p_cama => cama,
    p_sin_alergias_conocidas => true) ->> 'estancia_id')::uuid $$;
grant execute on all functions in schema pg_temp to authenticated;
delete from privado.registro_cambios;

set local role authenticated;
do $$
declare h text; e uuid; f uuid; otra text; v text;
begin
  foreach h in array array['a', 'b', 'e'] loop
    otra := case h when 'a' then 'b' else 'a' end;
    perform pg_temp.entrar(h, 'residente');

    e := pg_temp.ingresa(case h when 'a' then '0000000001' when 'b' then '0000000002' else '0000000003' end, '901');
    v := pg_temp.anotado(h);
    assert v ~ 'tratante' and v ~ 'paciente' and not v ~ '\*' and v !~ 'guardia', format('%s, ingreso: %s', h, v);
    assert regexp_replace(v, '\m[a-z]+ ' || e, '', 'g') !~ '[a-z]', format('%s, ingreso, solo de él: %s', h, v);
    assert pg_temp.turno(h) = e, h || ': el turno dice por quién se movió';

    perform app.fn_cambiar_cama(e, '902');
    v := pg_temp.anotado(h);
    assert v = 'paciente ' || e, format('%s, cama: %s', h, v);

    perform app.fn_egresar_censo(e, 'alta', 'propios_medios', p_pendientes => 'no_aplican');
    v := pg_temp.anotado(h);
    assert v ~ ('paciente ' || e) and regexp_replace(v, '\m[a-z]+ ' || e, '', 'g') !~ '[a-z*]', format('%s, egreso: %s', h, v);
    perform app.fn_deshacer_egreso(e, 'Prueba');
    v := pg_temp.anotado(h);
    assert v ~ ('paciente ' || e) and regexp_replace(v, '\m[a-z]+ ' || e, '', 'g') !~ '[a-z*]', format('%s, deshacer egreso: %s', h, v);
    perform app.fn_egresar_censo(e, 'alta', 'propios_medios', p_pendientes => 'no_aplican');
    perform pg_temp.anotado(h);

    -- Reingresa: el suyo y el de antes, que también es de la misma persona.
    f := pg_temp.ingresa(case h when 'a' then '0000000001' when 'b' then '0000000002' else '0000000003' end, '903');
    v := pg_temp.anotado(h);
    assert f <> e and v ~ ('tratante ' || f) and regexp_replace(v, '\m[a-z]+ (' || e || '|' || f || ')', '', 'g') !~ '[a-z*]', format('%s, reingreso: %s', h, v);

    -- Se anula y el jefe lo regresa: el turno también es de él.
    perform app.fn_anular_ingreso(f, 'Prueba');
    v := pg_temp.anotado(h);
    assert v ~ ('tratante ' || f) and regexp_replace(v, '\m[a-z]+ ' || f, '', 'g') !~ '[a-z*]', format('%s, anular: %s', h, v);
    perform pg_temp.entrar(h, 'jefe');
    perform app.fn_deshacer_registro_error(f, pg_temp.retirada(f));
    v := pg_temp.anotado(h);
    assert v ~ ('tratante ' || f) and regexp_replace(v, '\m[a-z]+ ' || f, '', 'g') !~ '[a-z*]', format('%s, regresar el anulado: %s', h, v);

    -- El vecino no lo lee (que tampoco se le anote nada lo ve `anotado`, cada vez).
    perform pg_temp.entrar(otra, 'residente');
    assert app.orden_del_censo()::text !~ (e || '|' || f) and app.piezas_del_censo(array[e, f])::text !~ (e || '|' || f), h || ': ni lo lee';
  end loop;
end $$;
reset role;

do $$
declare v text;
begin
  -- Movido a mano, sin decir por quién: a todo el servicio.
  delete from privado.registro_cambios;
  update public.rol_tratante set ultimo_orden = null, estancia_id = null where servicio_id = pg_temp.id_de('a');
  assert pg_temp.anotado('a') = 'tratante *', 'a mano';
  -- El internamiento es de su servicio.
  begin
    update public.rol_tratante set estancia_id = pg_temp.id_de('b') where servicio_id = pg_temp.id_de('a');
    set constraints public.rol_tratante_estancia_id_servicio_id_fkey immediate;
    raise 'aceptó el internamiento de otro hospital';
  exception when foreign_key_violation then null;
  end;
end $$;

-- La guardia no sale en ningún renglón del piso: `soloDePacientes` (src/lib/en-vivo/por-cambios.ts) lee entonces sin ellos. Se siguen las funciones
-- que arman un renglón hasta el fondo, hasta quién es el que mira (eso lo vigila su sesión). La excepción son los prioritarios del jefe, que llegan
-- siempre completos y la pantalla pone en todos.
create temp table fn as
select p.oid, n.nspname || '.' || p.proname as nombre, lower(regexp_replace(regexp_replace(pg_get_functiondef(p.oid), '--[^\n]*', '', 'g'), '/\*.*?\*/', '', 'g')) as texto
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('app', 'privado', 'public') and p.prokind = 'f';
create temp table llama as
select distinct a.oid as de, b.oid as a from fn a cross join lateral (select distinct m[1] as q from regexp_matches(a.texto, '((?:app|privado|public)\.[a-z_0-9]+)\s*\(', 'g') m) x join fn b on b.nombre = x.q and b.oid <> a.oid;
create temp table lee as
with recursive r as (
  select f.nombre as raiz, f.oid from fn f where f.nombre in ('app.censo_del_dia', 'app.piezas_del_censo', 'app.cirugia_programada_de', 'app.novedades_del_pase', 'app.prioritarios')
  union select r.raiz, l.a from r join fn f on f.oid = r.oid join llama l on l.de = r.oid
   where f.nombre not in ('app.estado_de_sesion', 'app.contexto_acceso', 'app.exigir_captura')
     and not (r.raiz = 'app.piezas_del_censo' and l.a in (select oid from fn where nombre = 'app.prioritarios')))
select distinct r.raiz, c.relname::text as tabla from r join fn f on f.oid = r.oid cross join lateral regexp_matches(f.texto, '(?:public|privado)\.([a-z_0-9]+)', 'g') m
  join pg_class c on c.relname = m[1] and c.relkind = 'r' and c.relnamespace = 'public'::regnamespace;
do $$
declare v text; de_guardia text[] := array(select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'anotar_cambiadas' and encode(t.tgargs, 'escape') ~ 'guardia');
begin
  assert cardinality(de_guardia) = 12 and not 'rol_tratante' = any (de_guardia), 'las de guardia: ' || de_guardia::text;
  select string_agg(raiz || ' lee ' || tabla, ', ') into v from lee where tabla = any (de_guardia) and raiz <> 'app.prioritarios';
  assert v is null, 'Un renglón del piso depende de la guardia. Ya no basta leer sin renglones: ' || v;
  assert (select count(*) > 3 from lee where tabla = any (de_guardia) and raiz = 'app.prioritarios') and (select count(*) > 20 from lee where raiz = 'app.censo_del_dia'), 'no siguió las funciones';
end $$;
rollback;
