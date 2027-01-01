-- 1540 · «Terminar» y «Bloquear ahora» solo cierran lo de quien los tocó, con la regla de la 1532 (app.revisar_persona).
-- Si en el equipo ya está otra persona, no se hace ni se anota nada, y no es un error: quien lo tocó ya no está ahí.
-- Si en la computadora del piso no se sabe de quién es la pantalla, se cierra, porque dejarla abierta es peor, y se anota sin nombre.
create or replace function app.fn_bloquear_ahora() returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  v_quien uuid;
begin
  -- Con candado: si otra persona está entrando en este momento, se espera y se ve a quien quedó.
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null for no key update;
  if s.id is null then
    return;
  end if;
  v_quien := s.personal_declarado_id;
  if v_quien is not null then
    begin
      perform app.revisar_persona(v_quien, false);
    exception when insufficient_privilege then
      return;
    end;
    begin
      perform app.revisar_persona(v_quien, s.compartida);
    exception when insufficient_privilege then
      v_quien := null;
    end;
  end if;
  insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (s.id, now())
  on conflict (sesion_id) do update set bloqueada_en = now();
  if s.compartida then
    update public.sesiones_dispositivo set personal_declarado_id = null where id = s.id;
  end if;
  perform app.registrar_evento_acceso(s.servicio_id, case when s.compartida then 'terminar_piso' else 'bloqueo_manual' end, v_quien, s.id);
end $$;
comment on function app.fn_bloquear_ahora() is
  'guardado: bloquea solo el equipo que lo pide, y solo si sigue ahí quien lo pidió; repetirlo deja lo mismo';
