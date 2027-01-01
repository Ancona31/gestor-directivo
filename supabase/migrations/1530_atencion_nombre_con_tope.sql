-- 1530 · El nombre que escribe el paciente (docs/especificacion/atencion-a-pacientes.md).
-- Sigue igual: afiliación y nombre, por palabras, sin importar orden ni acentos, con dos palabras como mínimo.
-- Nuevo: lo que escribió de más tiene tope, dos palabras: el segundo nombre y el segundo apellido.
create or replace function app.mismo_nombre(p_uno text, p_otro text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((n.escrito <@ n.expediente or n.expediente <@ n.escrito and cardinality(n.escrito) - cardinality(n.expediente) <= 2)
                  and (select count(*) >= 2 from unnest(case when cardinality(n.escrito) <= cardinality(n.expediente) then n.escrito else n.expediente end) x
                        where length(x) >= 2), false)
    from (select a as expediente, b as escrito from app.nombre_palabras(p_uno) a, app.nombre_palabras(p_otro) b) n
$$;
comment on function app.mismo_nombre(text, text) is 'El nombre del expediente y el que escribió el paciente, ¿son el mismo? Lo escrito de más, hasta dos palabras (1530).';

-- Hasta diez nombres distintos por afiliación al día. El que ya se escribió con esa afiliación, desde cualquier teléfono, no cuenta otra vez.
do $$
declare
  v text := pg_get_functiondef('app.atencion_entrar(bytea, text, text, text, text, bytea)'::regprocedure);
  c_antes constant text := $a$interval '1 day')
            and app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss, 30, interval '1 day'))$a$;
  c_if constant text := $a$    if not (app.atencion_cabe('atencion_nueva:'$a$;
begin
  if length(v) - length(replace(v, c_antes, '')) <> length(c_antes) or length(v) - length(replace(v, c_if, '')) <> length(c_if) then
    raise exception '1530: app.atencion_entrar ya no es la que se esperaba';
  end if;
  v := replace(v, c_antes, $b$interval '1 day')
            and (exists (select from public.atencion_personas p where p.servicio_id = e.servicio_id and p.nss = v_nss and p.nombre_clave = v_clave)
                 or app.atencion_cabe('atencion_nombres:' || e.servicio_id || ':' || v_nss, 10, interval '1 day'))
            and app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss, 30, interval '1 day'))$b$);
  execute replace(v, c_if, $b$    -- De uno en uno por afiliación: la cuenta es exacta.
    perform pg_advisory_xact_lock(hashtextextended('atencion:entrar:' || e.servicio_id || ':' || v_nss, 0));
$b$ || c_if);
end $$;
