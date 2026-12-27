-- 1464: avisos, mensajes, Telegram, historial de configuración y archivos, con dos hospitales. Lo del vecino no se puede ligar.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.la_llave_no_deja(caso text, consulta text) returns void language plpgsql as $$
begin
  begin
    execute consulta;
  exception when foreign_key_violation then
    return;
  end;
  raise exception 'Se pudo ligar algo de otro hospital: %', caso;
end $$;

-- Lo propio sí: el aviso a alguien del servicio, a alguien de otro servicio del mismo hospital y a nadie en particular.
update public.notificaciones set destinatario_id = pg_temp.id_de('a', 5) where id = pg_temp.id_de('a');
update public.notificaciones set destinatario_id = pg_temp.id_de('e', 5) where id = pg_temp.id_de('a');
update public.notificaciones set destinatario_id = null where id = pg_temp.id_de('a');
update public.mensajes_salientes set notificacion_id = pg_temp.id_de('a') where id = pg_temp.id_de('a');
update public.mensajes_salientes set notificacion_id = null where id = pg_temp.id_de('a');
update public.telegram_vinculos set personal_id = pg_temp.id_de('a', 1) where servicio_id = pg_temp.id_de('a');

-- Lo de otro hospital, y el mensaje de otro servicio, no.
select pg_temp.la_llave_no_deja('un aviso a su persona',
  format('update public.notificaciones set destinatario_id = %L where id = %L', pg_temp.id_de('b', 5), pg_temp.id_de('a')));
select pg_temp.la_llave_no_deja('un mensaje de su aviso',
  format('update public.mensajes_salientes set notificacion_id = %L where id = %L', pg_temp.id_de('b'), pg_temp.id_de('a')));
select pg_temp.la_llave_no_deja('un mensaje del aviso de otro servicio',
  format('update public.mensajes_salientes set notificacion_id = %L where id = %L', pg_temp.id_de('e'), pg_temp.id_de('a')));
select pg_temp.la_llave_no_deja('un chat con su persona',
  format('update public.telegram_vinculos set personal_id = %L where servicio_id = %L', pg_temp.id_de('b', 5), pg_temp.id_de('a')));

-- El servicio va con su unidad.
select pg_temp.la_llave_no_deja('el historial con su unidad',
  format('insert into public.configuracion_historial select (jsonb_populate_record(h, jsonb_build_object(''id'', gen_random_uuid(), ''version'', h.version + 1000, ''unidad_id'', %L))).*
            from public.configuracion_historial h where h.servicio_id = %L limit 1', pg_temp.id_de('b'), pg_temp.id_de('a')));
select pg_temp.la_llave_no_deja('lo que llega por Telegram con su unidad',
  format('insert into public.telegram_entrantes (chat_id, comando, resultado, unidad_id, servicio_id) values (1, ''start'', ''prueba'', %L, %L)', pg_temp.id_de('b'), pg_temp.id_de('a')));
select pg_temp.la_llave_no_deja('lo que llega por Telegram con servicio y sin unidad',
  format('insert into public.telegram_entrantes (chat_id, comando, resultado, unidad_id, servicio_id) values (1, ''start'', ''prueba'', null, %L)', pg_temp.id_de('a')));
-- Un chat desconocido sigue entrando sin hospital.
insert into public.telegram_entrantes (chat_id, comando, resultado) values (1, 'start', 'prueba');

-- Otras tablas ya pueden apuntar a un archivo de su mismo servicio, y solo a ese.
do $$
begin
  assert exists (select from pg_constraint where conrelid = 'public.archivos'::regclass and contype = 'u' and pg_get_constraintdef(oid) = 'UNIQUE (id, servicio_id)'),
    'A archivos le falta el único con su servicio';
end $$;
rollback;
