-- 1513 · El acta de la colegiada sale siempre en el mismo orden (pedido 2026-12-30-145). Sus listas se ordenan como antes y, si dos
-- renglones empatan (dos cirugías subidas en el mismo instante, dos salas con el mismo lugar), decide su id. No cambia lo que dice.
do $$
declare
  f record;
  d text;
  n text;
begin
  for f in select * from (values
    ('app.mesa_acta_contenido_1175', 'order by h.orden, h.nombre)', 'order by h.orden, h.nombre, h.id)'),
    ('app.mesa_acta_contenido_1175', 'order by sa.orden, sa.nombre)', 'order by sa.orden, sa.nombre, sa.id)'),
    ('app.mesa_acta_contenido_1175', 'desc, coalesce(d.nombre, y.nombre_completo))', 'desc, coalesce(d.nombre, y.nombre_completo), a.personal_id)'),
    ('app.mesa_acta_contenido_1175', 'k.para_fecha, k.anotado_en)', 'k.para_fecha, k.anotado_en, k.id)'),
    ('app.mesa_acta_contenido_1175', 'order by z.orden, z.abreviatura)', 'order by z.orden, z.abreviatura, z.sh)'),
    ('app.mesa_acta_contenido_1175', 'order by p.fecha, sa.orden, sa.nombre, p.inicio)', 'order by p.fecha, sa.orden, sa.nombre, p.inicio, p.id)'),
    ('app.mesa_acta_contenido_1175', 'order by p.fecha, sa.orden, p.turno, p.espacio)', 'order by p.fecha, sa.orden, p.turno, p.espacio, p.id)'),
    ('app.mesa_acta_contenido_1175', 'order by r.orden)', 'order by r.orden, r.id)'),
    ('app.mesa_acta_contenido_1175', $a$order by i ->> 'subidaEn')$a$, $b$order by i ->> 'subidaEn', i #>> '{ref,id}')$b$),
    ('app.mesa_acta_contenido_1175', 'order by z.orden, z.nombre)', 'order by z.orden, z.nombre, z.id)'),
    ('app.mesa_acta_contenido_1175', 'order by d.nombre)', 'order by d.nombre, d.personal_id)'),
    ('app.mesa_acta_contenido', 'order by z.orden, z.abreviatura)', 'order by z.orden, z.abreviatura, z.servicio_hospital_id)'),
    ('app.mesa_acta_contenido', 'order by v.fecha, v.sala_orden, v.sala, v.inicio)', 'order by v.fecha, v.sala_orden, v.sala, v.inicio, v.id)'),
    ('app.mesa_acta_contenido', 'order by v.fecha, v.sala_orden, v.turno, v.espacio)', 'order by v.fecha, v.sala_orden, v.turno, v.espacio, v.id)')
  ) x (funcion, antes, despues) loop
    select pg_get_functiondef(f.funcion::regproc) into d;
    n := replace(d, f.antes, f.despues);
    if n = d then raise exception '1513: % cambió: %', f.funcion, f.antes; end if;
    execute n;
  end loop;
end $$;
