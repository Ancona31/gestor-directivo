-- 0555 · Egreso por cambio de servicio (Ángel, 4 dic; docs/especificacion/origen/
-- otro-servicio-conjunto-e-ingreso.md). Solo el valor del enum: se usa en 0556–0559 (Postgres no
-- deja usar un valor de enum nuevo en la misma transacción que lo agrega).
--
-- cambio_servicio — «Un egreso, no a domicilio ni por mejoría, sino un egreso del servicio porque
--                   cambia de servicio»: el paciente pasa a cargo de otro servicio (Medicina
--                   Interna…) y sale del censo de Ortopedia. Cuenta como egreso. No es alta,
--                   defunción, traslado a otra unidad ni alta voluntaria.
alter type public.tipo_egreso add value if not exists 'cambio_servicio';
