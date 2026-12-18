-- Simula, en una base LOCAL recién migrada, lo que Ángel dejó en staging antes de la demo:
-- instalación por /instalar (app.primer_arranque: una unidad, un servicio y su cuenta de jefe con
-- segundo factor), unas camas, un médico de base, dos guardias con un residente y un paciente
-- capturado a mano. Sirve para probar supabase/demo/sembrar.sql «estilo staging»
-- (scripts/bd-demo.sh). NO es una migración y nunca se corre contra staging ni producción:
-- scripts/bd-demo.sh solo acepta bases de esta máquina.
--
-- Todo ficticio. Idempotente: si la base ya está instalada no hace nada.

do $$
declare
  v_usuario uuid := '5e3d0000-0000-4000-8000-0000000de001';
  v_sesion uuid := '5e3d0000-0000-4000-8000-0000000de0f1';
  v_jefe uuid;
  v_guardias uuid[];
  v_medico uuid;
begin
  if exists (select from public.unidades) then
    raise notice 'Ya instalada: no se simula otra vez';
    return;
  end if;
  insert into auth.users (id, email, is_anonymous) values (v_usuario, 'jefe.staging@ejemplo.invalid', false);
  v_jefe := app.primer_arranque('Hospital General de Zona de Prueba', 'Traumatología y Ortopedia',
                                'traumatologia-y-ortopedia', 'Dr. Jefe de Prueba Staging', v_usuario);

  -- Lo que hizo el jefe desde la app (con su segundo factor verificado en esta sesión).
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values (v_sesion, v_usuario);
  perform set_config('request.jwt.claim.sub', v_usuario::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_usuario, 'session_id', v_sesion)::text, true);
  perform set_config('app.navegador', 'Simulación local de staging', true);

  perform app.fn_alta_camas(array['301', '302', '303', '101', '102']);
  v_medico := app.fn_alta_medico_base('Dr. Médico de Prueba Staging', '11223344', 'matutino', true);
  v_guardias := app.fn_guardias_iniciar(array['A', 'B']);
  perform app.fn_alta_residente('Residente de Prueba Staging', 'R2', v_guardias[1]);

  -- Un paciente que capturó Ángel a mano en la cama 302: la demo no lo toca ni usa su cama.
  perform app.fn_ingresar_paciente(
    p_clave_idempotencia => '5e3d0000-0000-4000-8000-0000000de101', p_nombre_completo => 'Paciente Capturado A Mano',
    p_via_ingreso => 'urgencias', p_nss => '9911223344', p_agregado => '1M1980OR', p_cama => '302',
    p_ingreso_en => now() - interval '1 day', p_diagnostico_cie10 => 'S82.6', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de tobillo derecho',
    p_sin_alergias_conocidas => true);

  delete from privado.segundo_factor_sesiones where sesion_auth = v_sesion;
end $$;
