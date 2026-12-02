-- 0300 · Fecha de toma de laboratorio sin el límite de un mes (ronda de correcciones de Piso del
-- 2 de diciembre, punto 20; docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md).
--
-- Ángel: los pacientes de consulta externa llegan con laboratorios de tres meses o más, y el embudo
-- de ingreso los rechazaba («La fecha de toma no corresponde a este internamiento»: más de 30 días
-- antes del ingreso). Queda solo «no en el futuro» (5 minutos de margen, igual que antes) y un tope
-- amplio de 730 días (dos años) antes del ingreso, para atrapar un año mal tecleado.
--
-- La VIGENCIA de los laboratorios para el protocolo (app.vigencia_labs, 0155; la configura la
-- jefatura) no cambia: un laboratorio viejo se captura y queda en el historial, y el semáforo lo
-- sigue contando como vencido si pasó la vigencia del servicio.
--
-- Mismo cuerpo y misma firma que 0154 (app.censo_validar_toma) y 0078 (app.lab_personalizado_validar);
-- solo cambia el tope y su mensaje. La app usa el mismo número (DIAS_MAXIMOS_TOMA en
-- src/lib/dominio/censo/laboratorios.ts). Sin tablas nuevas ni privilegios nuevos: create or
-- replace conserva los grants y revokes de cada función. Ninguna de las dos lee tablas ni recibe
-- servicio o unidad: son validaciones puras que llaman funciones que ya tomaron el servicio de la
-- sesión.

create or replace function app.censo_validar_toma(p_tomado_en timestamptz, p_ingreso timestamptz) returns void
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_tomado_en is null then
    raise exception 'Elige la fecha de toma del laboratorio' using errcode = '22023', hint = 'fecha_toma';
  end if;
  if p_tomado_en > now() + interval '5 minutes' then
    raise exception 'La fecha del laboratorio no puede ser futura' using errcode = '22023';
  end if;
  if p_tomado_en < p_ingreso - interval '730 days' then
    raise exception 'La fecha de toma es de hace más de dos años: revísala' using errcode = '22023';
  end if;
end $$;

create or replace function app.lab_personalizado_validar(
  p_nombre text, p_valor text, p_unidad text, p_tomado_en timestamptz, p_ingreso timestamptz
) returns void
language plpgsql immutable as $$
begin
  if p_nombre is null or length(p_nombre) > 60 then
    raise exception 'El nombre del laboratorio va de 1 a 60 caracteres' using errcode = '22023';
  end if;
  if lower(p_nombre) in ('hb', 'hemoglobina', 'tp', 'tiempo de protrombina', 'plaquetas', 'glucosa', 'tsh') then
    raise exception '% es un laboratorio fijo: captúralo en sus laboratorios', p_nombre
      using errcode = '22023', hint = 'laboratorio_fijo';
  end if;
  if p_valor is null or length(p_valor) > 40 then
    raise exception 'El valor va de 1 a 40 caracteres' using errcode = '22023';
  end if;
  if length(p_unidad) > 20 then
    raise exception 'La unidad va hasta 20 caracteres' using errcode = '22023';
  end if;
  if p_tomado_en is null or p_tomado_en < p_ingreso - interval '730 days' then
    raise exception 'La fecha de toma es de hace más de dos años: revísala' using errcode = '22023';
  end if;
end $$;
