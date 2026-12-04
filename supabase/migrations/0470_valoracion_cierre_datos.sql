-- 0470 · Cierre del flujo de valoraciones: lo que ya existía.
--
-- Las vueltas «No es candidato a cirugía» registradas antes de 0467 no tienen su pregunta: nace
-- ahora, de la jefatura (sin decidir), en cada servicio. Y la pelota de cada madre abierta se anota
-- otra vez con las reglas nuevas.

insert into public.valoracion_decisiones
  (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, tras_orden, a_jefatura)
select v.unidad_id, v.servicio_id, v.estancia_id, v.tipo, v.madre_id, 'no_candidato', v.id, v.orden, true
  from public.valoracion_vueltas v
 where v.siguiente = 'no_candidato' and v.anulada_en is null and v.nodo_id = v.madre_id
   and not exists (select from public.valoracion_decisiones d where d.vuelta_id = v.id and d.anulada_en is null)
on conflict do nothing;

do $$
declare r uuid;
begin
  for r in select m.id from public.pendientes m
            where m.estado = 'abierto' and m.tipo in ('vpo', 'vpa')
            order by m.servicio_id, m.id loop
    perform app.hilo_anotar_pelota(r);
  end loop;
end $$;
