-- «Envíos a tercer nivel» pasa a llamarse «Traslados a otra unidad» (decisión de Ángel, 1 dic:
-- la app sirve a segundo y tercer nivel; docs/decisiones/2026-12-01-indicadores.md).
--
-- Solo cambian textos: las tablas, columnas, enums y funciones internas (envio_tercer_nivel,
-- fn_envio_tercer_nivel…) se quedan con su nombre. Aquí, el motivo de un toque de «En evolución»
-- (espejo de MOTIVOS_EN_EVOLUCION en src/lib/dominio/censo/etiquetas.ts). Las estancias que ya
-- tenían el motivo anterior no se reescriben: la app lo muestra con el texto nuevo
-- (motivoVigente, etiquetas.ts).

create or replace function app.motivos_en_evolucion() returns text[]
language sql immutable parallel safe as $$
  select array['Manejo médico', 'Vigilancia posquirúrgica', 'Complicación posquirúrgica', 'Se agravó',
               'A cargo de otro servicio', 'Espera de estudio', 'Espera de traslado a otra unidad']
$$;
