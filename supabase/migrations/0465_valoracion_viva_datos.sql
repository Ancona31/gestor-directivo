-- 0465 · La valoración que no se suelta: los datos que ya existen.
--
-- Hasta 0464, capturar «No apto» cerraba la VPO/VPA y el paciente se perdía. Aquí, cada estancia
-- activa cuya valoración vigente es «No apto» y que no tiene ese pendiente abierto recupera su madre:
-- se reabre en cadena desde la última cerrada (conserva su antigüedad, como «Deshacer») o, si nunca
-- tuvo pendiente (llegó con la valoración), nace una. Queda en «Solicitar revaloración a …».
-- Nada se borra ni se reescribe: solo se insertan pendientes nuevos. Las valoraciones anteriores no
-- dicen quién valoró (valoro queda vacío: no se adivina).
-- Al final, toda madre abierta anota su primer tramo de pelota.
do $$
declare
  r record;
  m uuid;
  n integer := 0;
begin
  for r in
    select e.id as estancia_id, e.unidad_id, e.servicio_id, t.tipo,
           (select p.id from public.pendientes p
             where p.estancia_id = e.id and p.tipo::text = t.tipo and p.estado <> 'abierto'
             order by p.cerrado_en desc nulls last, p.creado_en desc, p.id desc limit 1) as anterior
      from public.estancias e
     cross join (values ('vpo'), ('vpa')) t(tipo)
     where e.egreso_en is null
       and app.censo_valoracion_vigente(e.id, t.tipo::public.tipo_valoracion) ->> 'resultado' = 'no_apto'
       and not exists (select from public.pendientes p
                        where p.estancia_id = e.id and p.tipo::text = t.tipo and p.estado = 'abierto')
  loop
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, datos)
    values (r.unidad_id, r.servicio_id, r.estancia_id, r.tipo::public.tipo_pendiente,
            case when r.anterior is null then 'manual' else 'cadena' end::public.origen_pendiente, r.anterior,
            jsonb_build_object('reabre', 'no_apto_vigente', 'migracion', '0465'))
    on conflict do nothing;
    n := n + 1;
  end loop;
  raise notice '0465: % valoraciones «No apto» recuperan su pendiente', n;
  for m in select p.id from public.pendientes p where p.estado = 'abierto' and p.tipo in ('vpo', 'vpa') loop
    perform app.hilo_anotar_pelota(m);
  end loop;
end $$;
