-- 1576 · Quirófano: una cirugía ya realizada no tiene requisitos por cumplir.
--
--  · app.mesa_protocolo, preguntada por una cirugía realizada, contesta «completo» y sin faltantes: ni el estado del
--    paciente en Piso ni las vigencias de su solicitud cuentan ya para ella. Si se anula el cierre, se revisa como antes.
--    Preguntada por el paciente (tipo «estancia») no cambia: ahí se habla de su siguiente cirugía.
--  · La mesa dice cuál ya se operó («operada»), para que su ficha no enseñe requisitos ni ofrezca moverla.
do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    ('app.mesa_protocolo(uuid, text, uuid)',
     $a$if c.id is not null and c.estancia_id is not null then$a$,
     $d$if c.id is not null and c.estancia_id is not null and c.estado <> 'realizada' then  -- 1576$d$),
    ('app.mesa_protocolo(uuid, text, uuid)',
     $a$    v_estado := case when c.estado = 'en_cola' then 'pendiente' else c.estado::text end;$a$,
     $d$    v_estado := case when c.estado = 'en_cola' then 'pendiente' else c.estado::text end;
    if c.estado = 'realizada' then  -- 1576: ya no hay nada que cumplir.
      return jsonb_build_object('existe', true, 'completo', true, 'falta', '[]'::jsonb,
                                'vpo', null, 'vpa', null, 'labs', null, 'editable', false,
                                'donadores', coalesce(d.donadores, 0), 'material', 'no_requiere',
                                'servicio_hospital_id', v_sh, 'servicio_id', v_serv, 'duracion_min', v_dur,
                                'estado', v_estado, 'datos_version', d.version);
    end if;$d$),
    ('app.mesa_cirugia_json_1155(public.programaciones_quirofano, boolean)',
     $a$'horaFija', p.hora_fija,$a$,
     $d$'operada', coalesce(c.estado = 'realizada', false), 'horaFija', p.hora_fija,$d$)
  ) v (f, antes, despues) loop
    def := pg_get_functiondef(x.f::regprocedure);
    if (length(def) - length(replace(def, x.antes, ''))) / length(x.antes) <> 1 then
      raise exception '1576: % cambió: %', x.f, x.antes;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;
