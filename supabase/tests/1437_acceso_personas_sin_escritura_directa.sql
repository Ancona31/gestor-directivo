-- 1437 · Las personas y sus datos no se escriben directo: ni el titular, ni el suplente, ni la vecina. Leer no cambió y
-- las ausencias siguen como estaban.
begin;
\ir lib/acceso_dos_hospitales.sql
do $$
declare t text;
begin
  foreach t in array array['personal', 'medicos_base', 'residentes', 'asignaciones_semanales'] loop
    assert not has_any_column_privilege('authenticated', 'public.' || t, 'INSERT')
       and not has_any_column_privilege('authenticated', 'public.' || t, 'UPDATE')
       and not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert has_any_column_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not exists (select from pg_policy where polrelid = ('public.' || t)::regclass and polcmd <> 'r'), t;
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
  end loop;
end $$;
set local role authenticated;
do $$
declare quien text; q text;
begin
  foreach quien in array array['ana', 'beto', 'vera'] loop
    perform pg_temp.soy(quien);
    foreach q in array array[
      $q$update public.personal set nombre_completo = 'Directo Ficticio'$q$, $q$update public.personal set activo = false$q$,
      $q$update public.personal set telegram_usuario = '@directo'$q$, $q$update public.medicos_base set matricula = '99143701'$q$,
      $q$update public.medicos_base set turno = 'matutino'$q$, $q$update public.medicos_base set orden_rol = null$q$,
      $q$update public.residentes set grado = 'R5'$q$, $q$update public.residentes set rotante = true, fin_rotacion = current_date$q$,
      $q$update public.residentes set matricula = '99143702'$q$, $q$update public.asignaciones_semanales set anulado_en = now()$q$,
      $q$insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
         select unidad_id, servicio_id, id, 1, 'quirofano' from public.personal limit 1$q$] loop
      assert pg_temp.falla(q) ->> 'codigo' = '42501', quien || ': ' || q;
    end loop;
  end loop;
  -- Se lee lo mismo que antes, y solo lo propio.
  perform pg_temp.soy('beto');
  assert (select count(*) from public.personal) = 5 and (select count(*) from public.medicos_base) = 2
     and (select count(*) from public.residentes) = 2;
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('caro'), 'vacaciones', current_date, current_date + 1);
  update public.ausentismos set anulado_en = now();
  perform pg_temp.soy('vera');
  assert (select count(*) from public.personal) = 3 and not exists (select from public.ausentismos), 'la vecina, lo suyo';
end $$;
rollback;
