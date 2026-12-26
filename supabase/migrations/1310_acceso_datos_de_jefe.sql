-- 1310 · Los datos de un jefe los cambia un titular (decisión de Ángel, 25-dic-2026: «Solo el
-- titular»). El suplente sigue llevando a los médicos de base y residentes igual que hoy.
--
-- «Titular»: el mecanismo de siempre (0810, 0822, 1100; política suplencias_editar_titular): la fila
-- de app.jefe() —el jefe o el suplente vigente, con su segundo factor— con tipo = 'jefe'.
--
-- Qué cambia: la política personal_editar_jefe (0810) sobre public.personal, según de quién es la fila:
--  · de un jefe (activo o dado de baja): solo un titular del mismo servicio;
--  · de un médico de base o residente: el titular o su suplente vigente.
-- Lo mismo antes y después del cambio (using y with check).
-- Qué NO cambia: leer (personal_leer_jefe, personal_leer_dispositivo); las columnas que se escriben
-- directo (nombre_completo, telegram_usuario y activo, 0250; tipo, cuenta y servicio, nunca); el
-- servicio no se queda sin jefe (app.conservar_jefe, 0005); ni las funciones que escriben en
-- personal: ninguna de las que llama una sesión acepta la fila de un jefe ni crea uno.
-- Sin tablas ni columnas nuevas. Prueba: supabase/tests/1310_acceso_datos_de_jefe.sql.

drop policy personal_editar_jefe on public.personal;
create policy personal_editar_jefe on public.personal for update to authenticated
  using (servicio_id = (select app.servicio_id())
         and ((tipo = any (array['medico_base', 'residente']::public.tipo_personal[])
               and (select app.es_jefe()))
              or (tipo = 'jefe' and (select (app.jefe()).tipo) = 'jefe')))
  with check (servicio_id = (select app.servicio_id())
              and ((tipo = any (array['medico_base', 'residente']::public.tipo_personal[])
                    and (select app.es_jefe()))
                   or (tipo = 'jefe' and (select (app.jefe()).tipo) = 'jefe')));
