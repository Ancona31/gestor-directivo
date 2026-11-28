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

rollback;
