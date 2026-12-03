-- 0420 · «Recién ingresado» caduca (Ángel, 3 dic): solo se ve así durante las primeras
-- `recien_ingresado_horas` (de fábrica 12) desde el ingreso. Pasadas, el mismo paciente —un
-- `recien_ingresado` guardado: protocolo prequirúrgico incompleto— se ve «Completar protocolo».
--
-- Decisión: estado DERIVADO AL LEER, no un valor nuevo de `estado_estancia`. La base no guarda
-- nada nuevo: no hay tarea de reloj que lo pase, no se llena el historial de estados con filas
-- espurias, y las más de veinte funciones que razonan con `estado in ('recien_ingresado',
-- 'listo_para_programar')` (semáforo, Programar, vencimiento de laboratorios, requiere protocolo…)
-- siguen igual. La regla vive en la lectura (src/lib/dominio/censo/reglas.ts → `estadoVisible`),
-- igual que ya vive ahí «prealta vencida → listo para alta». Las horas son transcurridas: no
-- dependen de la zona horaria.
--
-- Aquí solo queda el umbral por servicio: `banderas.censo.recien_ingresado_horas` (entero de 1 a
-- 48; fuera de rango o de otro tipo, el de fábrica), que app.config_censo ya entrega al censo.
-- Sin pantalla para cambiarlo todavía (no hay escritura directa de banderas, 0254).

-- Valor de fábrica, sobre la definición vigente (como 0167, 0193 y 0206).
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('recien_ingresado_horas' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(', 'jsonb_build_object(''recien_ingresado_horas'', 12, ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar recien_ingresado_horas';
  end if;
  execute nueva;
end $$;

-- Rango, sobre la definición vigente (no se reescribe: otros escritores agregan sus claves).
do $$
declare
  def text := pg_get_functiondef('app.rango_bandera_censo(text)'::regprocedure);
  nueva text;
begin
  if position('recien_ingresado_horas' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$    when 'vigencia_labs_dias' then$v$,
                   $v$    when 'recien_ingresado_horas' then numrange(1, 48, '[]')
    when 'vigencia_labs_dias' then$v$);
  if nueva = def then
    raise exception 'app.rango_bandera_censo cambió: revisa dónde agregar recien_ingresado_horas';
  end if;
  execute nueva;
end $$;
