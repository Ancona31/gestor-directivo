# y1 · La prueba 580 fallaba según la hora del día

La rama local es `y1-prueba-580-hora` y sale de `origin/foundation` (291562c, hasta 0599). No hubo
push ni PR. Solo datos ficticios.

## Síntoma

En el CI del PR 57 (`base-de-datos` y `e2e`, 17:42 UTC = 11:42 de Mérida):

```
580_recien_ingresado_y_guardia.sql:264: ERROR:  la de ayer, no la que sigue
```

Se reproduce en `origin/foundation` sin cambios con `scripts/bd-reloj.sh` a las 11:45 y 16:40 de
Mérida; pasa a las 07:05.

## Causa raíz (producto, latente)

`app.relevo_de_entrega(servicio, instante)` (0185, sin redefinir después) recibía el servicio pero
calculaba el día con `app.dia_de_guardia(instante)`, que usa la zona del servicio **de la sesión**
(`app.zona_horaria_sesion()`, la de fábrica —Mérida— si no hay sesión), no la del servicio que
recibe. La prueba siembra `relevos` sin sesión, así que el relevo de la vecina B (zona
`zona_a_las(3)`) salía con el día de Mérida, mientras que `estado_entrega().debe` (0592, con
`app.dia_de_guardia_de`) usa la zona de B. Cuando la fecha local de B va un día adelante de la de
Mérida + 5 h (UTC ≥ 16 h o UTC < 1 h, es decir, de 10:00 a 18:59 en Mérida) el relevo «de siempre»
sale un día antes y `corte - 1` ya no es la guardia que se debe.

Demostración: con la prueba nueva y SIN 0600 (copia aislada del repositorio, 11:45 de Mérida) falla
`'las 19:01 de Tokio'`: `relevo_de_entrega` de una unidad en Asia/Tokyo a las 10:01Z (19:01 en
Tokio, 04:01 en Mérida) devuelve el 5 en vez del 6; con 0600, pasa.

¿Afectaba a un hospital? **No a uno en Mérida**: la zona de fábrica es Mérida y todas las llamadas de
la app pasan el servicio de la sesión, así que daba lo mismo. Solo a una unidad en otra zona y solo
cuando se llama sin su sesión (tareas, siembras con la clave de servicio, el disparador
`entrega_con_guardias` de una fila insertada sin sesión y sin `relevo`) o con la sesión de otro
servicio.

## Arreglo

- `supabase/migrations/0600_relevo_con_la_zona_del_servicio.sql`:
  - `app.relevo_de_entrega` usa `app.dia_de_guardia_de(servicio, instante + 12 h)` (misma firma,
    mismo `revoke`; con la sesión del mismo servicio el resultado es idéntico).
  - Lo mismo, con reemplazo vigilado sobre la definición vigente, en `app.entrega_del_relevo` y
    `app.entregas_no_hechas` (0592), que fechaban con la zona de la sesión las entregas sin
    `relevo` (las anteriores a 0219).
- `supabase/tests/580_recien_ingresado_y_guardia.sql`, sección 1: casos con fechas fijas y zona
  adelantada a UTC (Asia/Tokyo): 09:59Z → corte del 5; 10:01Z → del 6; y con la sesión de otro
  servicio (A) manda la zona del servicio, no la de la sesión. La siembra de `relevos` no cambia: ya
  no depende de la hora.
- Sin funciones nuevas ni grants nuevos: la lista blanca de 999 no cambia.

## Otras pruebas con `zona_a_las`

`592_entrega_tardia.sql` y `221_egresos_de_hoy.sql` usan el mismo truco de zona fija; siembran con
`app.dia_de_guardia_de` (zona del servicio) o comparan contra la zona de la unidad, así que no tenían
esta fragilidad. Pasan en las 8 horas.

## Verificación

`scripts/bd-reloj.sh` (suite SQL completa, 119 archivos, en paralelo):

| Hora de Mérida | Resultado |
| -------------- | --------- |
| 00:10          | ✓         |
| 03:30          | ✓         |
| 07:05          | ✓         |
| 10:30          | ✓         |
| 11:45          | ✓         |
| 16:40          | ✓         |
| 18:30          | ✓         |
| 23:50          | ✓         |

Antes del arreglo: 11:45 ✗ y 16:40 ✗ (la misma línea 264), 07:05 ✓.

`BD_RELOJ_ACCION=vaciar scripts/bd-reloj.sh "07:05"` ✓; `npm run lint`, `npm run tipos` y
`npm run formato:verificar` ✓.

## Pendiente (fuera de alcance, mismo patrón)

Funciones que reciben el servicio y aún fechan con la zona de la sesión (`app.dia_de_guardia(now())`)
o con `'America/Merida'` fijo: `app.continuar_rotacion` (0186), `app.orden_vigente` (0174),
`app.residente_activo` (0380), `app.insertar_archivo` (0078, ruta por mes) y `app.tomar_turno`
(0031). Hoy todas se llaman con la sesión del mismo servicio; no se tocaron.

`npm run pruebas` ✓ (1418). No verificado aquí: `npm run build` y el e2e (no se tocó código de la app).
