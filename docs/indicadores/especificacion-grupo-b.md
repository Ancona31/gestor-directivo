# Especificación del Grupo B de indicadores (quirúrgicos e infecciones)

Mismo formato que `especificacion-grupo-a.md`. **Pendiente de que exista la base:** todo este grupo depende de tablas que hoy son propuesta (`docs/propuestas/modelo-quirofano-y-agenda.md`). Las consultas están escritas contra esos nombres propuestos y **no se han ejecutado**; se revisan y prueban cuando existan las migraciones. Las correcciones al modelo que aquí se dan por hechas están en `auditoria-modelo-quirurgico.md`.

| Clave interna | Indicador | Segundo nivel | Tercer nivel | Sale con |
|---|---|---|---|---|
| `uso_salas_habiles` | Uso del tiempo de quirófano en días hábiles | CAISN 09 | CUMAE 15 | Tandas 0 y 2 |
| `uso_salas_fin_semana` | Uso de quirófano en fin de semana | — | CUMAE 13 | Tandas 0 y 2 |
| `cirugias_por_sala` | Cirugías por sala al mes | — (se muestra sin meta) | CUMAE 12 | Tandas 0 y 2 |
| `oportunidad_quirurgica` | Cirugía electiva a 20 días hábiles o menos | CAISN 11 | CUMAE 11 | Tandas 1, 2 y 4 |
| `suspension` | Suspensión de cirugías electivas programadas | — (se muestra sin meta) | CUMAE 14 | Tanda 3 |
| `isq_limpia` | Infección de sitio quirúrgico en cirugía limpia | IN_AAS 02 | IN_AAS 02 | Tanda 2 + registro de infecciones |
| `iaas_dias_estancia` | Infecciones por 1,000 días estancia | IN_AAS 01 | IN_AAS 01 | Registro de infecciones + foto diaria (Grupo A) |

## 1. Reglas comunes

Valen las once reglas de `especificacion-grupo-a.md` §1 (servicio de la sesión, zona de la unidad, día de 0 a 24 h, periodo con corte configurable, acumulado por sumas, «sin datos» con denominador cero, nada de caché). Además:

1. **Fecha de una cirugía** = el día local de su entrada a sala. Una cirugía que cruza la medianoche se reparte por día solo para el uso de salas; para todo lo demás pertenece al día en que entró.
2. **Día hábil** = lunes a viernes que no es festivo, según `app.es_dia_habil` y, para el uso de salas, según lo congelado en `salas_dia.es_habil`.
3. **Cirugía electiva** = `origen` distinto de `urgencia`.
4. **Resultados de meses cerrados se guardan** (valor, numerador, denominador y versión de la regla), para que corregir festivos, salas o causas después no cambie el pasado.
5. **Son versión del servicio**: salas y cirugías del servicio, no del hospital. Cada tarjeta lo dice.

## 2. Metas y semáforo

Datos por servicio, sembrados según `unidades.tipo_hospital`, editables.

| Indicador | hgs / hgz / hgr | umae_traumatologia | umae_especialidades | umae_pediatria | umae_cardiologia | umae_otra |
|---|---|---|---|---|---|---|
| Uso en días hábiles %: verde ≥ | 75.0 (amarillo 55.1–74.9; rojo ≤ 55.0) | 75 | 75 | 75 | 75 | 75 |
| Uso en fin de semana %: verde ≥ | sin meta | 75 | 75 | 75 | 75 | 75 |
| Cirugías por sala al mes: verde ≥ | sin meta | 55 | 50 | 50 | 26 | sin meta |
| Oportunidad %: verde ≥ | 80.0 (amarillo 72.0–79.9; rojo < 72.0) | 92 | 92 | 92 | 92 | 92 |
| Suspensión %: verde < | sin meta | 5 | 5 | 5 | 5 | 5 |
| Infección de sitio quirúrgico por 100: verde | 1.5–3.5 (amarillo 3.6–4.5; rojo < 1.5 o > 4.5) | 1.5–3.5 | 1.5–3.5 | 1.5–3.5 | 1.5–3.5 | 1.5–3.5 |
| Infecciones por 1,000 días estancia: verde | hgz, hgr: 7.0–12.0 (amarillo 4.0–6.9; rojo < 4.0 o > 12.0). hgs: 4.0–7.0 (amarillo 1.0–3.9; rojo < 1.0 o > 7.0) | 3.85–8.26 | 7.74–10.68 | 9.24–12.17 | 7.86–8.74 | sin meta |

Notas:
- Segundo nivel, tres colores; tercer nivel, dos (cumple / no cumple).
- En las dos de infecciones, **un valor demasiado bajo también es rojo** en el manual (lo lee como subregistro). Las bandas son de hospital entero; en un servicio de ortopedia la tasa global será naturalmente más baja. Recomendación: en IN_AAS 01 mostrar el valor con la banda como referencia y **sin** rojo por abajo; en IN_AAS 02 sí aplicar la banda completa (es un indicador propio de cirugía limpia).
- Suspensión y cirugías por sala no existen en CAISN: en segundo nivel se muestran sin semáforo, o con la meta de tercer nivel si el jefe la adopta.

## 3. Uso del tiempo de quirófano (días hábiles y fin de semana)

**Denominador, en palabras.** De `salas_dia`, las salas-turno del servicio con tramo matutino o vespertino en los días del periodo que son hábiles (o, para fin de semana, sábados y domingos aunque sean festivos), a **6 horas** cada una, sin importar el horario que el jefe haya configurado. El nocturno no cuenta.

**Numerador, en palabras.** Por cada cirugía con entrada y salida de sala, hecha en una sala del servicio, y por cada día que toque: su tiempo dentro de la ventana de 08:00 a 20:00 de ese día.

| Nivel | Con qué horas | Tiempo de cada cirugía en un día |
|---|---|---|
| Segundo (CAISN 09) | Entrada y salida de sala | Lo que quede dentro de 08:00–20:00 del tramo [entrada, salida + 20 min]. La limpieza va **dentro** del recorte. |
| Segundo, si solo hubiera inicio y fin | Inicio y fin de cirugía | Lo que quede dentro de la ventana del tramo [inicio − 30 min, fin + 20 min]. |
| Tercero (CUMAE 15 y 13), literal | Inicio y fin de cirugía | Lo que quede dentro de la ventana del tramo [inicio, fin], **más 50 minutos** que no se recortan. |
| Tercero, adaptación | Solo entrada y salida de sala | Lo que quede dentro de la ventana del tramo [entrada, salida], **más 20 minutos**. Rotular «con horas de sala». |

Reglas:
- Cuentan cirugías de cualquier origen, urgentes incluidas, **si se hicieron en una sala del servicio** (`sala_id` de una sala con turno ese día). Las demás se cuentan aparte.
- Sin hora de salida → no entra; se cuenta en «sin cierre».
- Horas precargadas no confirmadas (`entrada_origen = 'precargada'`) → entran, y se muestra cuántas son.
- Puede pasar de 100 %. No se topa.
- Sin salas-turno en el periodo → «no aplica», no cero.

```sql
-- Referencia, segundo nivel (CAISN 09). Tablas propuestas; sin ejecutar.
with p as (
  select s.id as servicio_id, u.zona_horaria as zona, :desde::date as d0, :hasta::date as d1
    from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = :servicio::uuid
), dias as (                      -- días con sala diurna, y sus horas disponibles
  select sd.fecha,
         6 * count(*) as horas_disponibles,
         array_agg(distinct sd.sala_id) as salas
    from public.salas_dia sd join p on p.servicio_id = sd.servicio_id
   where sd.fecha >= p.d0 and sd.fecha < p.d1
     and sd.es_habil                               -- fin de semana: sd.es_fin_de_semana
     and sd.tramo in ('matutino', 'vespertino')
   group by sd.fecha
), tramos as (                    -- cada cirugía contra la ventana 08–20 de cada día que toca
  select d.fecha,
         greatest(c.entrada_quirofano,
                  (d.fecha + time '08:00') at time zone p.zona) as desde,
         least(c.salida_quirofano + interval '20 minutes',
               (d.fecha + time '20:00') at time zone p.zona) as hasta
    from dias d
    cross join p
    join public.cirugias c
      on c.servicio_id = p.servicio_id
     and c.sala_id = any (d.salas)
     and c.salida_quirofano is not null
     and c.entrada_quirofano < (d.fecha + time '20:00') at time zone p.zona
     and c.salida_quirofano + interval '20 minutes' > (d.fecha + time '08:00') at time zone p.zona
)
select (select sum(horas_disponibles) from dias) as horas_disponibles,
       round(coalesce(sum(extract(epoch from (hasta - desde))) filter (where hasta > desde), 0) / 3600.0, 1)
         as horas_ocupadas,
       round(100.0 * coalesce(sum(extract(epoch from (hasta - desde))) filter (where hasta > desde), 0) / 3600.0
             / nullif((select sum(horas_disponibles) from dias), 0), 1) as uso_pct
  from tramos;
-- Tercer nivel: en «hasta» se quita el «+ 20 minutes», y a cada cirugía con tiempo > 0 se le
-- suman 50 min (con inicio y fin de cirugía) o 20 min (con horas de sala), fuera del recorte.
```

**Casos límite.** Empieza 07:30 y sale 09:00 → cuenta de 08:00 a 09:20. Sale 19:55 → hasta 20:00 en segundo nivel; en tercero, tiempo hasta 19:55 más el añadido. Empieza 06:00 y sale 21:00 → 12 horas. Nocturna de 02:00 a 04:00 → cero. Entra 19:00 del viernes y sale 01:00 del sábado → una hora al viernes; nada al sábado en días hábiles. Festivo entre semana abierto por el jefe → no es hábil: no entra ni arriba ni abajo. Día sin quirófano → sin denominador ese día. Sala quitada por excepción con cirugía hecha en ella → la cirugía se cuenta aparte.

## 4. Cirugías por sala

**En palabras.** Cirugías realizadas en salas del servicio con fecha en el periodo ÷ **salas equivalentes** del periodo.
Salas equivalentes = promedio, sobre los días hábiles del periodo, del número de salas distintas con al menos un turno diurno ese día.

```sql
-- Referencia. Tablas propuestas; sin ejecutar.
with p as (
  select s.id as servicio_id, u.zona_horaria as zona, :desde::date as d0, :hasta::date as d1
    from public.servicios s join public.unidades u on u.id = s.unidad_id where s.id = :servicio::uuid
), por_dia as (
  select sd.fecha, count(distinct sd.sala_id) as salas
    from public.salas_dia sd join p on p.servicio_id = sd.servicio_id
   where sd.fecha >= p.d0 and sd.fecha < p.d1 and sd.es_habil and sd.tramo in ('matutino', 'vespertino')
   group by sd.fecha
), realizadas as (
  select count(*) as n
    from public.cirugias c join p on p.servicio_id = c.servicio_id
   where c.estado = 'realizada' and c.sala_id is not null
     and (c.entrada_quirofano at time zone p.zona)::date >= p.d0
     and (c.entrada_quirofano at time zone p.zona)::date < p.d1
)
select (select n from realizadas) as cirugias,
       round((select avg(salas) from por_dia), 2) as salas_equivalentes,
       round((select n from realizadas) / nullif((select avg(salas) from por_dia), 0), 1) as cirugias_por_sala;
```

**Casos límite.** Mes con una sala prestada un solo día → sube poco el denominador. Cirugía realizada sin sala registrada → no cuenta y se avisa. Periodo distinto de un mes → la meta de 55 es mensual; para otros periodos se muestra el promedio mensual.

## 5. Oportunidad quirúrgica a 20 días hábiles

**En palabras.**
- **Denominador:** solicitudes de cirugía electiva cuya fecha de solicitud cae en el periodo. Salen las canceladas porque la cirugía dejó de proceder y los registros por error (auditoría, hallazgo 10; pendiente de decisión).
- **Numerador:** de esas, las realizadas con 20 días hábiles o menos entre la solicitud y la cirugía.
- **Días hábiles transcurridos:** el día de la solicitud es el día 0; se cuentan los días hábiles posteriores hasta el día de la cirugía, inclusive. Operado el mismo día = 0. Reprogramar o suspender no reinicia nada.
- **Segundo nivel (CAISN 11):** cuenta cirugías, concertadas o no.
- **Tercer nivel (CUMAE 11):** solo `concertada = false`, y cuenta **pacientes** distintos (si un paciente tiene dos solicitudes en el mes, cumple solo si todas cumplen).
- El mes es **provisional** hasta que todas sus solicitudes estén operadas, canceladas o con más de 20 días hábiles de espera.

```sql
-- Referencia, segundo nivel. Tablas propuestas; sin ejecutar.
with p as (
  select s.id as servicio_id, u.zona_horaria as zona,
         (:desde::date)::timestamp at time zone u.zona_horaria as t0,
         (:hasta::date)::timestamp at time zone u.zona_horaria as t1
    from public.servicios s join public.unidades u on u.id = s.unidad_id where s.id = :servicio::uuid
), solicitudes as (
  select c.id, c.paciente_id, c.estado, c.concertada,
         (c.solicitada_en at time zone p.zona)::date as solicitada,
         case when c.estado = 'realizada' then (c.entrada_quirofano at time zone p.zona)::date end as realizada
    from public.cirugias c join p on p.servicio_id = c.servicio_id
   where c.origen <> 'urgencia'
     and c.solicitada_en >= p.t0 and c.solicitada_en < p.t1
     and not (c.estado = 'cancelada'
              and c.cancelada_motivo in ('defuncion', 'operado_en_otro_lado', 'ya_no_la_requiere',
                                         'manejo_conservador', 'traslado'))
), medidas as (
  select s.*, app.dias_habiles_entre((select servicio_id from p), s.solicitada, s.realizada) as dias
    from solicitudes s
)
select count(*) as solicitudes,
       count(*) filter (where dias <= 20) as oportunas,
       round(100.0 * count(*) filter (where dias <= 20) / nullif(count(*), 0), 1) as pct,
       count(*) filter (where realizada is null and estado <> 'cancelada') as aun_sin_operar
  from medidas;
```

**Casos límite.** Solicitud del día 30 aún sin operar → cuenta en el denominador, no en el numerador, y el mes sigue provisional. Exactamente 20 días hábiles → cumple. Solicitada en sábado → el conteo empieza el lunes. Suspendida dos veces y operada el día hábil 25 → no cumple. Cancelada por defunción → fuera. Solicitud de piso (nace al contestar «sí requiere cirugía») → cuenta igual que la de consulta externa. Cancelar y volver a solicitar → se muestra como solicitud repetida.

## 6. Suspensión de cirugías electivas

**En palabras.**
- **Denominador:** cada fecha dada a una cirugía electiva (cada renglón de `cirugia_programaciones`) cuya fecha cae en el periodo y que **llegó a su día**: terminó realizada, suspendida o cancelada en su día.
- **Numerador:** las suspendidas, más las canceladas en su día, **menos** las de defunción.
- No entran las movidas ni las desprogramadas con anticipación: se muestran aparte como reprogramaciones, separando los cambios tardíos (después de publicar).
- Una cirugía suspendida dos veces cuenta dos veces arriba y dos abajo.
- Las que pasaron su día sin desenlace se muestran como «sin registrar» y el mes no cierra mientras existan.

```sql
-- Referencia. Tablas propuestas; sin ejecutar.
with p as (
  select s.id as servicio_id, :desde::date as d0, :hasta::date as d1
    from public.servicios s where s.id = :servicio::uuid
), prog as (
  select pr.id, pr.fecha, pr.desenlace, c.cancelada_motivo,
         exists (select from public.suspensiones su
                  join public.cat_causas_suspension ca on ca.id = su.causa_id and ca.servicio_id = su.servicio_id
                 where su.programacion_id = pr.id and su.servicio_id = pr.servicio_id
                   and ca.clave = 'defuncion') as por_defuncion
    from public.cirugia_programaciones pr
    join p on p.servicio_id = pr.servicio_id
    join public.cirugias c on c.id = pr.cirugia_id and c.servicio_id = pr.servicio_id
   where pr.fecha >= p.d0 and pr.fecha < p.d1 and c.origen <> 'urgencia'
), llegaron as (
  select *,
         (desenlace = 'suspendida' and not por_defuncion)
         or (desenlace = 'cancelada' and cancelada_motivo is distinct from 'defuncion') as cuenta_suspendida
    from prog
   where desenlace in ('realizada', 'suspendida', 'cancelada')
     and not (desenlace = 'suspendida' and por_defuncion)
     and not (desenlace = 'cancelada' and cancelada_motivo = 'defuncion')
)
select count(*) as programadas,
       count(*) filter (where cuenta_suspendida) as suspendidas,
       round(100.0 * count(*) filter (where cuenta_suspendida) / nullif(count(*), 0), 1) as pct,
       (select count(*) from prog where desenlace in ('movida', 'desprogramada')) as reprogramadas,
       (select count(*) from prog where desenlace = 'pendiente' and fecha < current_date) as sin_registrar
  from llegaron;
-- La consulta supone la regla del hallazgo 3: con fecha de hoy o anterior no existe «movida».
-- «cancelada» aquí es la cancelada en su día; la cancelada con anticipación debe quedar
-- como desprogramada + cancelación de la cirugía, o filtrarse por desenlace_en.
```

**Desgloses (vista operativa).** Por grupo y causa, por día de la semana (mapa de calor), por cirujano programado, y cuántas tenían al paciente ya preparado.

**Casos límite.** Defunción la víspera → cancelada con anticipación, fuera. Defunción el mismo día → fuera de numerador y de denominador. Urgencia que desplaza a una programada → la programada cuenta como suspendida (fuerza mayor); la urgencia no entra. Nocturna de ayer que se cae a las 02:00 → es de la fecha de ayer. Suspensión registrada dos días después → pertenece a la fecha programada, no a la de registro. Causa renombrada por el jefe → no mueve la estadística (el grupo se copió).

## 7. Infección de sitio quirúrgico en cirugía limpia

**En palabras.**
- **Denominador:** cirugías realizadas con fecha en el periodo y herida limpia (con o sin implante), de cualquier origen.
- **Numerador:** de esas mismas, las que tienen al menos una infección de sitio quirúrgico registrada, no anulada, no adquirida en otra unidad, detectada dentro de su plazo: 30 días desde la cirugía, 90 si lleva implante.
- La infección se atribuye **al mes de la cirugía**. El mes queda «en seguimiento» hasta que venza el plazo de su última cirugía.
- Cirugías sin tipo de herida → fuera del denominador, contadas como «sin clasificar».

```sql
-- Referencia. Tablas propuestas (con el catálogo de herida corregido); sin ejecutar.
with p as (
  select s.id as servicio_id, u.zona_horaria as zona, :desde::date as d0, :hasta::date as d1
    from public.servicios s join public.unidades u on u.id = s.unidad_id where s.id = :servicio::uuid
), limpias as (
  select c.id, c.con_implante, (c.entrada_quirofano at time zone p.zona)::date as fecha
    from public.cirugias c join p on p.servicio_id = c.servicio_id
   where c.estado = 'realizada' and c.tipo_herida = 'limpia'
     and (c.entrada_quirofano at time zone p.zona)::date >= p.d0
     and (c.entrada_quirofano at time zone p.zona)::date < p.d1
)
select count(*) as cirugias_limpias,
       count(*) filter (where exists (
         select from public.infecciones i
          where i.cirugia_id = l.id and i.tipo = 'sitio_quirurgico'
            and i.anulada_en is null and not i.adquirida_en_otra_unidad
            and i.detectada_el between l.fecha
                                   and l.fecha + case when l.con_implante then 90 else 30 end)) as infectadas,
       max(l.fecha + case when l.con_implante then 90 else 30 end) as seguimiento_hasta
  from limpias l;
```

**Casos límite.** Infección superficial y luego profunda de la misma cirugía → una. Detectada el día 31 sin implante → no cuenta en el indicador (sí en el censo de infecciones). Paciente operado en otra unidad → fuera. Infección anulada → fuera. Reintervención → es otra cirugía; la infección se liga a la que el médico elija. Pocas cirugías en el mes → mostrar «n de m» y el acumulado.

## 8. Infecciones por 1,000 días estancia

**En palabras.** Infecciones adquiridas en la atención (todos los tipos) detectadas en el periodo, no anuladas ni adquiridas en otra unidad ÷ **días-paciente a cargo** del periodo (de la foto diaria del Grupo A) × 1,000. Cada episodio cuenta.

Con el mismo registro sale el **censo de infecciones nosocomiales** que pide la autoridad: lista del periodo con paciente, tipo, fecha de detección, cirugía ligada si la hay y médico que la anotó.

**Casos límite.** Infección detectada a un paciente ya egresado → cuenta en el mes de detección. Detectada en las primeras 48 horas del ingreso → se avisa al registrar (probablemente no es de la atención), no se impide.

## 9. Cómo se ve

**Vista operativa.** Tarjetas como en el Grupo A (valor, color, «n de m», meta, tendencia, calidad del dato). Detalle:
- Uso de salas: horas disponibles y ocupadas por día y por sala, hora de entrada de la primera cirugía de cada turno, tiempos muertos, cuántas con hora precargada.
- Suspensión: mapa de calor por día y causa, lista de suspendidas, reprogramaciones y cambios tardíos aparte.
- Oportunidad: lista de solicitudes con sus días hábiles de espera, las que están por vencer y las vencidas.
- Infección: lista de cirugías en seguimiento y de infecciones, con enlace a la ficha.

**Vista ejecutiva.** Los del juego que toca (CAISN o CUMAE) y los dos de infecciones, con clave del manual, valor, meta, semáforo y tendencia; sin nombres. La estadística por cirujano **no** aparece aquí: no es del manual.

## 10. Pruebas que debe traer

Con dos unidades sembradas, zonas distintas y la vecina sin ver nada.

1. Uso de salas: cada caso límite de §3; diferencia de fórmula entre segundo y tercer nivel con la misma cirugía; el denominador no cambia al editar turnos o salas después de congelado el día; más de 100 % permitido; fin de semana festivo cuenta en CUMAE 13.
2. Cirugías por sala: sala prestada un día; cirugía sin sala.
3. Días hábiles: mismo día = 0; cruza un festivo; solicitud en fin de semana; exactamente 20 y 21.
4. Oportunidad: cuenta por fecha de solicitud; reprogramar no reinicia; segundo nivel incluye concertadas y tercero no; tercero cuenta pacientes; mes provisional; cancelaciones que salen y que se quedan.
5. Suspensión: defunción fuera por los dos caminos; urgencias fuera; cancelada en su día cuenta y con anticipación no; movidas aparte; no se puede mover una de hoy; dos suspensiones de la misma cirugía cuentan dos; «sin registrar».
6. Infección de sitio quirúrgico: plazos 30 y 90; atribución al mes de la cirugía; una por cirugía; otra unidad y anuladas fuera; mes en seguimiento.
7. Infecciones por días estancia: cada episodio cuenta; denominador igual al de la foto diaria.
8. Semáforos por nivel y tipo de hospital; rojo por abajo en infección de sitio quirúrgico.
9. Meses cerrados no cambian al editar festivos, salas o causas.
10. Permisos: solo el jefe; ninguna función recibe el servicio del cliente.

## 11. Pendiente antes de construir

- Que existan las tablas de las tandas 0 a 4 del plan y el registro de infecciones.
- Las correcciones de `auditoria-modelo-quirurgico.md` (hallazgos 1 a 14).
- Tres decisiones del jefe (al final de esa auditoría) y la pregunta 29 del borrador quirúrgico (qué horas se registran).
