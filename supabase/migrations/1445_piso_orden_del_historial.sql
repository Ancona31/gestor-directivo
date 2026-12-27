-- 1445 · El historial del paciente trae siempre el mismo orden.
--
-- Una captura con biometría y creatinina guarda dos renglones con la misma hora de toma, y sin desempate la base los
-- daba en el orden que saliera del plan de la consulta. Ahora desempata la `secuencia` (el orden en que se
-- capturaron), como ya hacían el histórico de laboratorios y el censo; donde no hay `secuencia`, el id.
--
--  · app.entradas_de_estancia: los valores de la toma y quién la capturó.
--  · app.pendiente_historial_json: las fotos del pendiente.
--  · app.resultado_de_pendiente: sus valoraciones y su solicitud.
--
-- Solo cambia el orden entre empatados: mismos renglones, mismos filtros por servicio y mismos permisos.

do $$
declare
  c record;
  def text;
begin
  for c in
    select * from (values
      ('app.entradas_de_estancia(uuid, timestamptz, boolean)',
       'l.capturado_por, l.creado_en, ''fijo'' as de,', 'l.capturado_por, l.creado_en, l.secuencia, ''fijo'' as de,'),
      ('app.entradas_de_estancia(uuid, timestamptz, boolean)',
       'l.capturado_por, l.creado_en, ''otro'',', 'l.capturado_por, l.creado_en, l.secuencia, ''otro'','),
      ('app.entradas_de_estancia(uuid, timestamptz, boolean)',
       'array_agg(t.capturado_por order by t.creado_en)', 'array_agg(t.capturado_por order by t.creado_en, t.de, t.secuencia)'),
      ('app.entradas_de_estancia(uuid, timestamptz, boolean)',
       'jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = ''fijo'')',
       'jsonb_agg(t.fila order by t.tomado_en, t.secuencia) filter (where t.de = ''fijo'')'),
      ('app.entradas_de_estancia(uuid, timestamptz, boolean)',
       'jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = ''otro'')',
       'jsonb_agg(t.fila order by t.tomado_en, t.secuencia) filter (where t.de = ''otro'')'),
      ('app.pendiente_historial_json(public.pendientes)',
       'app.adjunto_json(j, a) order by j.creado_en desc)', 'app.adjunto_json(j, a) order by j.creado_en desc, j.id)'),
      ('app.resultado_de_pendiente(public.pendientes)',
       'order by x.creado_en), ''[]''::jsonb)', 'order by x.creado_en, x.secuencia), ''[]''::jsonb)'),
      ('app.resultado_de_pendiente(public.pendientes)',
       'order by s.desde desc limit 1', 'order by s.desde desc, s.id limit 1')
    ) x (funcion, viejo, nuevo)
  loop
    def := pg_get_functiondef(c.funcion::regprocedure);
    if (length(def) - length(replace(def, c.viejo, ''))) / length(c.viejo) <> 1 then
      raise exception '% cambió: revisa 1445 (%)', c.funcion, c.viejo;
    end if;
    execute replace(def, c.viejo, c.nuevo);
  end loop;
end $$;
