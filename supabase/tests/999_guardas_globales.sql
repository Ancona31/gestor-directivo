-- Guardas globales del esquema: recorren el catálogo de Postgres y fallan con un mensaje que
-- nombra las tablas o funciones culpables. Corren al final de las pruebas .sql.
-- Si agregas una tabla en public y esto falla, te faltan sus políticas o te sobra un grant.
begin;

-- 1. Toda tabla de public tiene RLS activo y forzado
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not (c.relrowsecurity and c.relforcerowsecurity);
  assert culpables is null, 'Tablas de public sin RLS activo y forzado: ' || culpables;
end $$;

-- 2. Toda tabla de public tiene al menos una política (sin política = nadie entra: un olvido)
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select from pg_policy p where p.polrelid = c.oid);
  assert culpables is null, 'Tablas de public sin políticas: ' || culpables;
end $$;

-- 3. Toda vista de public respeta la RLS de quien consulta (security_invoker)
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm')
     and not coalesce('security_invoker=true' = any (c.reloptions)
                      or 'security_invoker=on' = any (c.reloptions), false);
  assert culpables is null, 'Vistas de public sin security_invoker: ' || culpables;
end $$;

-- 4. Privilegios sobre tablas y vistas (a nivel tabla o columna)
do $$
declare culpables text;
begin
  -- anon: nada en public, privado ni auditoria
  select string_agg(n.nspname || '.' || c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'privado', 'auditoria') and c.relkind in ('r', 'p', 'v', 'm')
     and (has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege('anon', c.oid, 'DELETE, TRUNCATE, TRIGGER'));
  assert culpables is null, 'anon tiene privilegios en: ' || culpables;

  -- authenticated: nunca delete ni truncate en public
  select string_agg(c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_table_privilege('authenticated', c.oid, 'DELETE, TRUNCATE');
  assert culpables is null, 'authenticated puede borrar en: ' || culpables;

  -- authenticated: nada en privado ni auditoria (auditoría llegará por función o política propia)
  select string_agg(n.nspname || '.' || c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('privado', 'auditoria') and c.relkind in ('r', 'p', 'v', 'm')
     and (has_any_column_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege('authenticated', c.oid, 'DELETE, TRUNCATE, TRIGGER'));
  assert culpables is null, 'authenticated tiene privilegios en: ' || culpables;

  -- trabajador_mensajes: ninguna tabla directa; solo sus funciones
  if exists (select from pg_roles where rolname = 'trabajador_mensajes') then
    select string_agg(n.nspname || '.' || c.relname, ', ' order by 1) into culpables
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'privado', 'auditoria') and c.relkind in ('r', 'p', 'v', 'm')
       and (has_any_column_privilege('trabajador_mensajes', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
            or has_table_privilege('trabajador_mensajes', c.oid, 'DELETE, TRUNCATE, TRIGGER'));
    assert culpables is null, 'trabajador_mensajes tiene privilegios en: ' || culpables;
  end if;
end $$;

-- 5. Columnas que nunca lee el rol de la app
do $$
declare culpables text;
begin
  select string_agg(t || '.' || col, ', ') into culpables
    from (values ('personal', 'telegram_usuario'), ('personal', 'auth_user_id'),
                 ('mensajes_salientes', 'correo_destino'), ('mensajes_salientes', 'variables'),
                 ('telegram_vinculos', 'chat_id'), ('telegram_entrantes', 'chat_id')) v (t, col)
   where to_regclass('public.' || t) is not null
     and has_column_privilege('authenticated', ('public.' || t)::regclass, col, 'SELECT');
  assert culpables is null, 'authenticated lee columnas reservadas: ' || culpables;
end $$;

-- 6. Funciones security definer de app y public con search_path fijo
do $$
declare culpables text;
begin
  select string_agg(n.nspname || '.' || p.proname, ', ' order by 1) into culpables
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public') and p.prosecdef
     and not exists (select from unnest(p.proconfig) c where c like 'search_path=%');
  assert culpables is null, 'Funciones security definer sin search_path fijo: ' || culpables;
end $$;

-- 7. Ninguna función security definer de app ejecutable por anon
--    (las de disparador no cuentan: Postgres no deja invocarlas directamente)
do $$
declare culpables text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into culpables
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.prosecdef and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  assert culpables is null, 'anon ejecuta funciones security definer: ' || culpables;
end $$;

-- 8. Toda tabla de public está auditada (disparador auditoria.registrar habilitado) o exenta
--    con motivo. Si agregas una tabla de negocio: call auditoria.activar('public.<tabla>').
do $$
declare culpables text;
begin
  create temp table exentas_auditoria (tabla text primary key, motivo text not null) on commit drop;
  insert into exentas_auditoria values
    ('configuracion_historial', 'ya es el historial inmutable de la configuración'),
    ('cat_diagnosticos', 'catálogo global CIE-10; solo cambia por migración'),
    ('mensajes_salientes', 'outbox técnico que mueve el worker; su contenido es reservado'),
    ('telegram_entrantes', 'ya es un registro de solo inserción de lo que llega al bot'),
    ('estancia_estados', 'historial que escribe solo el disparador desde estancias; la auditoría de estancias ya registra cada cambio de estado con su autoría'),
    ('estancia_egresos_deshechos', 'evidencia inmutable de solo inserción escrita por app.fn_deshacer_egreso; el deshacer también queda en la auditoría de estancias');

  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select from exentas_auditoria e where e.tabla = c.relname)
     and not exists (select from pg_trigger t
                      where t.tgrelid = c.oid and t.tgfoid = 'auditoria.registrar'::regproc
                        and t.tgenabled = 'O');
  assert culpables is null, 'Tablas de public sin auditoría (ni exentas con motivo): ' || culpables;

  select string_agg(e.tabla, ', ') into culpables
    from exentas_auditoria e where to_regclass('public.' || e.tabla) is null;
  assert culpables is null, 'Exentas de auditoría que ya no existen: ' || culpables;
end $$;

-- 9. La bitácora no se escribe ni se lee directo por ningún rol de la app (ni service_role)
do $$
declare culpables text;
begin
  select string_agg(r.rolname || ' en ' || c.relname, ', ') into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated'), ('service_role'), ('trabajador_mensajes')) r (rolname)
   where n.nspname = 'auditoria' and c.relkind = 'r'
     and exists (select from pg_roles where pg_roles.rolname = r.rolname)
     and (has_any_column_privilege(r.rolname, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege(r.rolname, c.oid, 'DELETE, TRUNCATE, TRIGGER'));
  assert culpables is null, 'Privilegios directos sobre auditoria: ' || culpables;
end $$;

rollback;
