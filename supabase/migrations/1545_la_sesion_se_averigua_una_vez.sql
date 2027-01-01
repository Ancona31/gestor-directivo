-- 1545 · Al leer, quién es la sesión se averigua una sola vez. Cada regla de cada tabla lo pregunta, y una lectura del censo lo
-- preguntaba unas dos mil veces, siempre con la misma respuesta.
--
-- Solo se recuerda dentro de una transacción de solo lectura que no ha escrito nada (así abre la API toda lectura): en esa
-- lectura nada escribe y `now()` es la misma. Otra conexión sí puede confirmar un cambio entre dos consultas de la misma lectura: se
-- contesta con lo que valía al empezar. Se recuerda junto con de quién es la petición (claims y cabeceras): si cambian, se vuelve a
-- averiguar. Se olvida al terminar la transacción. Un guardado no recuerda nada: pregunta cada vez (1532).
--
-- Por lo demás, iguales que en la 1532.
create or replace function app.sesion() returns public.sesiones_dispositivo
language plpgsql stable security definer set search_path to 'pg_catalog', 'public', 'pg_temp' as $$
declare
  r public.sesiones_dispositivo;
  v_leyendo constant boolean := current_setting('transaction_read_only') = 'on' and pg_current_xact_id_if_assigned() is null;
  v_de text;
begin
  if v_leyendo then
    v_de := concat('de ', auth.uid(), ' ', current_setting('request.jwt.claims', true), ' ', current_setting('request.headers', true));
    if current_setting('argus.sesion_de', true) = v_de then
      return nullif(current_setting('argus.sesion', true), '')::public.sesiones_dispositivo;
    end if;
  end if;
  select s.* into r
    from public.sesiones_dispositivo s
    join public.servicios sv on sv.id = s.servicio_id and sv.activo
   where s.id = auth.uid() and s.revocada_en is null
     and app.estado_de_sesion(s) = 'vigente';
  if found then
    perform app.revisar_persona(r.personal_declarado_id, r.compartida);
  else
    r := null;
  end if;
  if v_leyendo then
    perform set_config('argus.sesion', case when r.id is null then '' else r::text end, true),
            set_config('argus.sesion_de', v_de, true);
  end if;
  return r;
end $$;

create or replace function app.jefe() returns public.personal
language plpgsql stable security definer set search_path to 'pg_catalog', 'public', 'pg_temp' as $$
declare
  r public.personal;
  v_leyendo constant boolean := current_setting('transaction_read_only') = 'on' and pg_current_xact_id_if_assigned() is null;
  v_de text;
begin
  if v_leyendo then
    v_de := concat('de ', auth.uid(), ' ', current_setting('request.jwt.claims', true), ' ', current_setting('request.headers', true));
    if current_setting('argus.jefe_de', true) = v_de then
      return nullif(current_setting('argus.jefe', true), '')::public.personal;
    end if;
  end if;
  select p.* into r
    from public.personal p
   where p.auth_user_id = auth.uid() and p.activo
     and (p.tipo = 'jefe'
          or exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_local(now(), (select u.zona_horaria from public.unidades u
                                                     where u.id = p.unidad_id))
                            between s.desde and s.hasta))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'
                        and v.confirmado_en > now() - interval '7 days'));
  if found then
    perform app.revisar_persona(r.id, false);
  else
    r := null;
  end if;
  if v_leyendo then
    perform set_config('argus.jefe', case when r.id is null then '' else r::text end, true),
            set_config('argus.jefe_de', v_de, true);
  end if;
  return r;
end $$;
