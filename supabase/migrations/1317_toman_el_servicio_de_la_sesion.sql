-- 1317 · Base: cuatro lecturas de Piso toman el servicio de la sesión.
-- Regla de CLAUDE.md («Listo para varias unidades»): el servicio sale de la sesión, nunca de lo que manda quien llama.
--
--  · app.protocolo_excepcion_vigente y app.labs_excepcion_vigente leen con los permisos de quien pregunta: manda la RLS.
--  · app.material_solicitado_de y app.material_contestado_de son internas: solo las llaman otras funciones.
--  · app.nombre_del_servicio y app.suyo_o_del_jefe: el nombre de alguien del servicio de la sesión, aunque ya esté de
--    baja, y si algo lo puso quien pregunta o pregunta el jefe.
--
-- Se parte de la definición vigente. Quien las usa recibe lo mismo que antes.

create function app.nombre_del_servicio(p_personal uuid) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  return (select p.nombre_completo from public.personal p where p.id = p_personal and p.servicio_id = v_servicio);
end $$;
revoke all on function app.nombre_del_servicio(uuid) from public, anon, authenticated, service_role;

create function app.suyo_o_del_jefe(p_personal uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p_personal = app.personal_actual() or app.es_jefe()
$$;
revoke all on function app.suyo_o_del_jefe(uuid) from public, anon, authenticated, service_role;
grant execute on function app.nombre_del_servicio(uuid), app.suyo_o_del_jefe(uuid) to authenticated, service_role;

do $$
declare
  f regprocedure;
  def text;
  par text[];
begin
  foreach f in array array['app.protocolo_excepcion_vigente(public.estancias)',
                           'app.labs_excepcion_vigente(public.estancias)']::regprocedure[] loop
    def := pg_get_functiondef(f);
    foreach par slice 1 in array array[
      [' SECURITY DEFINER', ''],
      ['''por'', (select p.nombre_completo from public.personal p where p.id = x.puesta_por and p.servicio_id = e.servicio_id)',
       '''por'', coalesce((select p.nombre_completo from public.personal p where p.id = x.puesta_por and p.servicio_id = e.servicio_id),
                      app.nombre_del_servicio(x.puesta_por))'],
      ['x.puesta_por = app.personal_actual() or app.es_jefe()', 'app.suyo_o_del_jefe(x.puesta_por)']]
    loop
      if position(par[1] in def) = 0 then
        raise exception '% cambió: revisa «%»', f, par[1];
      end if;
      def := replace(def, par[1], par[2]);
    end loop;
    execute def;
  end loop;
end $$;

revoke execute on function app.material_solicitado_de(public.estancias) from public, anon, authenticated, service_role;
revoke execute on function app.material_contestado_de(public.estancias) from public, anon, authenticated, service_role;
