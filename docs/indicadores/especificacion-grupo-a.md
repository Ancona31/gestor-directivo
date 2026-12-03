# Especificación del Grupo A de indicadores

Lista para construir. Cubre los indicadores que salen del censo y de «urgencias sin cama»:

| Clave interna | Indicador | Segundo nivel | Tercer nivel |
|---|---|---|---|
| `dias_estancia` | Promedio de días estancia | CAISN 07 | CUMAE 06 |
| `mortalidad` | Mortalidad hospitalaria | CAISN 08 | CUMAE 08 |
| `ocupacion` | Ocupación hospitalaria (carga real y camas propias) | CAISN 06 | CUMAE 07 |
| `sustitucion` | Intervalo de sustitución de camas | — (se muestra sin meta) | CUMAE 10 |
| `espera_urgencias` | Espera de cama en urgencias, adultos y pediátricos | CAISN 01 y 02 | CUMAE 02 |

Fuentes: fichas de esta carpeta, `docs/decisiones/2026-12-01-indicadores.md` y la auditoría `auditoria-piso-urgencias.md`. Las consultas se probaron sobre la base de demostración local (ficticia) con las migraciones hasta `0220`; son **de referencia**: quien construya las vuelve funciones con las reglas del repositorio.

## 1. Reglas comunes

1. **Servicio:** siempre el de la sesión (`app.servicio_id()`), nunca un parámetro del cliente. En las consultas de abajo `:servicio` representa ese valor.
2. **Zona horaria:** la de la unidad (`unidades.zona_horaria`). No usar `app.fecha_merida` ni `app.dias_estancia`.
3. **Día:** de 0:00 a 24:00 en esa zona.
4. **Periodo:** `[desde, hasta)` en fechas locales. El mes sale del **corte configurable**: día de inicio del mes estadístico (1 = mes de calendario, valor de fábrica; por ejemplo 26 = del 26 al 25). Dato nuevo de Configuración; vive en `configuracion_servicio` con historia (un cambio de corte no recalcula meses ya cerrados).
5. **Estancias válidas:** `invalidada_en is null` y `egreso_tipo` distinto de `registro_invalido`. Un egreso deshecho vuelve a quedar sin `egreso_en` y deja de contar solo.
6. **A qué mes pertenece cada cosa:** un egreso, al mes de `egreso_en` (la hora declarada, no la de captura). Una salida de urgencias, al mes en que terminó la espera.
7. **Acumulado** (año a la fecha o varios meses): suma de numeradores ÷ suma de denominadores. Nunca promedio de porcentajes.
8. **Siempre junto al valor:** numerador y denominador, y las advertencias de calidad del dato (egresos registrados después, llegadas aproximadas o sin hora).
9. **Sin datos:** denominador en cero → «sin datos», no 0 %.
10. **Mes en curso:** se calcula a la fecha y se rotula «en curso»; un mes se considera cerrado 72 h después de terminar (límite para corregir horas de egreso y de llegada).
11. **Nada de caché de datos** (`use cache`, etc.): se calcula al leer o se guarda en tablas propias.

## 2. Metas y semáforo

Las metas son **datos** (por servicio, con vigencia), sembradas del manual según `unidades.tipo_hospital` y editables por el jefe. Sin tipo elegido: sin meta (se muestra el valor en gris).

| Indicador | hgs | hgz | hgr | umae_traumatologia | umae_especialidades | umae_pediatria | umae_cardiologia | umae_otra |
|---|---|---|---|---|---|---|---|---|
| Días estancia: verde ≤ | 4.0 | 5.8 | 6.4 | 7 | 7.8 | 8.5 | 9.4 | sin meta |
| Días estancia: rojo > | 4.9 | 6.8 | 7.4 | — | — | — | — | — |
| Mortalidad %: verde ≤ | 4.8 | 4.8 | 4.8 | 2 | 5 | 4 | 5 | sin meta |
| Mortalidad %: rojo ≥ | 5.6 | 5.6 | 5.6 | — | — | — | — | — |
| Ocupación %: verde | 80–90 | 80–90 | 80–90 | 85–95 | 85–95 | 85–95 | 85–95 | 85–95 |
| Ocupación %: amarillo | 70–79.9 | 70–79.9 | 70–79.9 | — | — | — | — | — |
| Sustitución (días): verde < | sin meta | sin meta | sin meta | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 |
| Espera en urgencias: umbral | 12 h | 12 h | 12 h | 8 h | 8 h | 8 h | 8 h | 8 h |
| Espera %: verde ≤ | 35.0 | 35.0 | 35.0 | 28 | 28 | 28 | 28 | 28 |
| Espera %: rojo ≥ | 46.0 | 46.0 | 46.0 | — | — | — | — | — |

Notas de la tabla:
- **Segundo nivel, tres colores:** verde, amarillo (lo que queda entre verde y rojo), rojo. En ocupación el rojo es por abajo de 70 **o por arriba de 90**.
- **Tercer nivel, dos colores:** cumple (verde) / no cumple (rojo).
- Las metas de días estancia de segundo nivel son las de la **División de Cirugía**; las de mortalidad y ocupación son **del hospital entero**. La pantalla debe decirlo («meta de referencia del hospital») y dejar ajustar. Días estancia de especialidades varía por hospital (7.6–8.2); se siembra 7.8 y de pediatría 8.5 (el manual da 7.9–8.5).
- El semáforo de ocupación se aplica al número de **camas propias**; la carga real se muestra sin semáforo oficial (ver §5).

## 3. Promedio de días estancia y mortalidad

**En palabras.** De las estancias válidas que egresaron en el periodo:
- días estancia = suma de (fecha de egreso − fecha de ingreso, mínimo 1) ÷ número de egresos;
- mortalidad = egresos por defunción ÷ egresos × 100.

Cuentan como egreso: alta, defunción, traslado y alta voluntaria. No es egreso pasar a otro servicio ni salir de la unidad a un estudio.

```sql
with p as (
  select s.id as servicio_id, u.zona_horaria as zona,
         (:desde::date)::timestamp at time zone u.zona_horaria as t0,
         (:hasta::date)::timestamp at time zone u.zona_horaria as t1
    from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = :servicio::uuid
), egresos as (
  select e.id, e.egreso_tipo,
         greatest(1, (e.egreso_en at time zone p.zona)::date - (e.ingreso_en at time zone p.zona)::date) as dias,
         e.egreso_registrado_despues
    from public.estancias e join p on p.servicio_id = e.servicio_id
   where e.egreso_en >= p.t0 and e.egreso_en < p.t1
     and e.invalidada_en is null and e.egreso_tipo <> 'registro_invalido'
)
select count(*) as egresos,
       sum(dias) as dias_de_los_egresados,
       round(sum(dias)::numeric / nullif(count(*), 0), 1) as promedio_dias_estancia,
       count(*) filter (where egreso_tipo = 'defuncion') as defunciones,
       round(100.0 * count(*) filter (where egreso_tipo = 'defuncion') / nullif(count(*), 0), 1) as mortalidad_pct,
       count(*) filter (where egreso_registrado_despues) as registrados_despues
  from egresos;
```

**Desgloses** (mismo cálculo, agrupado): por médico tratante, por diagnóstico (prefijo CIE-10 de tres caracteres), por vía de ingreso, por tipo de egreso. Solo en la vista operativa.

**Casos límite.**
- Ingreso y egreso el mismo día → 1 día.
- Egreso a las 00:10 de un ingreso de las 23:50 → 1 día (cambian de fecha).
- Egreso declarado en el mes anterior pero capturado en este → pertenece al mes anterior (por eso el cierre a 72 h).
- Reingreso → es otra estancia y otro egreso.
- Egreso deshecho → no cuenta.
- Cero egresos → «sin datos».
- Mortalidad con menos de 20 egresos → mostrar «n de m» más grande que el porcentaje.

## 4. Foto diaria del censo (pieza nueva, automática)

La ocupación de un mes necesita saber cómo estaba el servicio cada día. Hoy no se guarda (auditoría, hallazgo 3). Se agrega una tabla de una fila por servicio y día:

| Columna | Qué guarda |
|---|---|
| `unidad_id`, `servicio_id`, `fecha` | Único por servicio y fecha |
| `a_cargo` | Estancias válidas activas a las 24:00, sin contar fuera de la unidad sin cama |
| `en_cama_propia` | Con cama del catálogo del servicio (o escrita, si el servicio no tiene catálogo) |
| `prestadas` | En cama de otro servicio o escrita fuera del catálogo, **siguiendo a cargo de ortopedia** |
| `a_cargo_de_otro` | Pasó a otro servicio y no ha regresado (pendiente de la respuesta del jefe; se guarda aparte para poder decidir después) |
| `en_urgencias` | Con espera de cama abierta EN URGENCIAS (0410: en `fotos_ocupacion` es `esperando_cama`; recuperación y otro lugar van en `esperando_recuperacion` y `esperando_otro_lugar`, también en la carga real) |
| `fuera_sin_cama` | Fuera de la unidad con la cama liberada (no cuenta en `a_cargo`) |
| `egresos_mismo_dia` | Ingresaron y egresaron ese día (suman un día-paciente cada uno) |
| `camas_censables` | Las de `app.camas_censables_servicio` ese día |
| `origen` | `foto` o `reconstruida` |

Reglas:
- La llena una tarea programada **servicio por servicio**, cuando en la zona de cada unidad ya pasó la medianoche; si ya existe la fila, no hace nada. Solo inserción, sin borrado, con RLS por servicio.
- Si la tarea no corrió un día, se rellena después como `reconstruida`.
- **Días anteriores a que exista la tabla:** se reconstruyen `a_cargo`, `en_urgencias` y `fuera_sin_cama` con la consulta de §5; `en_cama_propia`, `prestadas` y `camas_censables` quedan vacías o con el valor actual, marcadas `reconstruida`.
- La definición de cada columna debe ser **la misma** que usa el tablero en vivo: una sola función en la base, que lean la foto y el tablero (hoy hay dos definiciones; auditoría, hallazgo 8).

## 5. Ocupación hospitalaria e intervalo de sustitución

**En palabras.** Para los días del periodo:
- días-cama = suma de `camas_censables` de cada día;
- **carga real** = suma de (`a_cargo` + `egresos_mismo_dia`) ÷ días-cama × 100. Es la que puede pasar de 100 %;
- **camas propias ocupadas** = suma de (`en_cama_propia` + egresos del mismo día que tuvieron cama propia) ÷ días-cama × 100. Es la comparable con la meta del manual;
- desglose de la carga real: en piso, prestadas, en urgencias (y, aparte, fuera sin cama, que no cuenta);
- **intervalo de sustitución** = (días-cama − días-paciente en cama propia) ÷ egresos del periodo. Si el resultado es cero o negativo, o no hay egresos: «sin cama libre» / «sin datos», nunca un número negativo.

Con la foto diaria es una suma sobre esa tabla. Mientras no exista (y para rellenar el pasado), la carga real se reconstruye así:

```sql
with p as (
  select s.id as servicio_id, u.zona_horaria as zona, :desde::date as d0, :hasta::date as d1
    from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = :servicio::uuid
), dias as (
  select g::date as dia,
         ((g::date + 1)::timestamp at time zone p.zona) as corte   -- las 24:00 de ese día
    from p, generate_series(p.d0, p.d1 - 1, interval '1 day') g
), validas as (
  select e.* from public.estancias e join p on p.servicio_id = e.servicio_id
   where e.invalidada_en is null and e.egreso_tipo is distinct from 'registro_invalido'
), censo as (
  select d.dia,
         count(v.id) as a_cargo,
         count(v.id) filter (where exists (
           select from public.esperas_de_cama w
            where w.estancia_id = v.id and w.servicio_id = v.servicio_id and w.lugar = 'urgencias'  -- 0410
              and w.desde < d.corte and (w.hasta is null or w.hasta >= d.corte))) as en_urgencias,
         count(v.id) filter (where exists (
           select from public.salidas_de_unidad s
            where s.estancia_id = v.id and s.servicio_id = v.servicio_id
              and s.cama_liberada_en < d.corte and (s.cerrada_en is null or s.cerrada_en >= d.corte))) as fuera_sin_cama
    from dias d
    left join validas v on v.ingreso_en < d.corte and (v.egreso_en is null or v.egreso_en >= d.corte)
   group by d.dia
), mismo_dia as (   -- ingresó y egresó el mismo día: un día-paciente
  select count(*) as n from validas v, p
   where v.egreso_en is not null
     and (v.egreso_en at time zone p.zona)::date = (v.ingreso_en at time zone p.zona)::date
     and (v.egreso_en at time zone p.zona)::date >= p.d0 and (v.egreso_en at time zone p.zona)::date < p.d1
), camas as (
  select camas from app.camas_censables_servicio(:servicio::uuid)
), egresos as (
  select count(*) as n from validas v, p
   where (v.egreso_en at time zone p.zona)::date >= p.d0 and (v.egreso_en at time zone p.zona)::date < p.d1
)
select (select count(*) from dias) as dias_periodo,
       (select camas from camas) as camas_censables_hoy,
       sum(a_cargo - fuera_sin_cama) + (select n from mismo_dia) as dias_paciente_carga_real,
       sum(en_urgencias) as dias_paciente_en_urgencias,
       (select camas from camas) * (select count(*) from dias) as dias_cama,
       round(100.0 * (sum(a_cargo - fuera_sin_cama) + (select n from mismo_dia))
             / nullif((select camas from camas) * (select count(*) from dias), 0), 1) as carga_real_pct,
       (select n from egresos) as egresos
  from censo;
```

**Casos límite.**
- Ingresó a las 23:59 → cuenta ese día. Egresó a las 00:00 exactas → cuenta el día anterior (a las 24:00 seguía internado: `egreso_en >= corte`) y no el nuevo.
- Paciente fuera con cama **guardada** → cuenta (ocupa su cama). Fuera con cama **liberada** → no cuenta en la carga.
- Paciente esperando cama → cuenta en la carga real, no en camas propias.
- Servicio sin camas censables definidas → porcentajes «sin datos»; se muestran los días-paciente.
- Cambió el número de camas a mitad de mes → cada día usa las suyas (por eso se guarda en la foto).
- Cambio de horario o unidad en otra zona → el corte es la medianoche local.

## 6. Espera de cama en urgencias

**En palabras.** Universo: estancias válidas que **entraron por urgencias o esperaron cama al ingresar**, y que **salieron de urgencias** dentro del periodo.
- Hora de llegada = inicio de la espera del ingreso (la primera espera, iniciada a más tardar con el ingreso).
- Hora de salida de urgencias = fin de esa espera (cama, pase a otro servicio, egreso o salida de la unidad). Si terminó por egreso, la menor entre ese fin y la hora declarada del egreso.
- Numerador = los que tardaron **estrictamente más** que el umbral. Denominador = todos.
- Umbral = el oficial por nivel: 12 h (segundo), 8 h (tercero). **No** el del aviso (`app.umbral_espera_cama`), que el jefe puede ajustar.
- Dos renglones: adultos (17 años o más) y pediátricos (0 a 16), por `edad_al_ingreso`.
- No entran las esperas que empezaron después del ingreso (regreso de otro servicio, regreso de fuera, cambio a «en espera»); esas van solo a la vista operativa.
- **Solo urgencias (0410, k1-espera-cama).** La espera tiene lugar: `urgencias`, `recuperacion` u `otro`. Una espera del ingreso en recuperación (operado que nunca tuvo cama) **no entra** (no llegó a urgencias). Si estando en urgencias pasa a recuperación, su espera del ingreso se cierra con `cierre = 'lugar'` a la hora del cambio: esa es su **salida de urgencias** (el tiempo en recuperación es otro tramo, origen `cambio_de_lugar`, que no entra). Usar `origen = 'ingreso' and lugar = 'urgencias'` (o `app.llegada_urgencias`, que ya filtra así).
- Las esperas aún abiertas no entran al porcentaje del mes; se ven en vivo.

```sql
with p as (
  select s.id as servicio_id, u.zona_horaria as zona,
         (:desde::date)::timestamp at time zone u.zona_horaria as t0,
         (:hasta::date)::timestamp at time zone u.zona_horaria as t1,
         case u.nivel_atencion when 3 then 8 else 12 end as umbral_h
    from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = :servicio::uuid
), primera as (      -- la espera del ingreso (misma regla que app.llegada_urgencias)
  select distinct on (w.estancia_id) w.*
    from public.esperas_de_cama w
    join public.estancias e on e.id = w.estancia_id and e.servicio_id = w.servicio_id
    join p on p.servicio_id = w.servicio_id
   where w.origen = 'ingreso' and w.lugar = 'urgencias'   -- 0242 (origen) y 0410 (lugar)
   order by w.estancia_id, w.secuencia
), casos as (
  select e.id, e.edad_al_ingreso,
         w.id is not null as espero,
         coalesce(w.llegada_aproximada, true) as llegada_aproximada,
         -- salida de urgencias: fin de la espera (nunca después del egreso declarado) o, sin espera, el ingreso
         case when w.id is null then e.ingreso_en
              when w.cierre = 'egreso' and e.egreso_en is not null then least(w.hasta, greatest(e.egreso_en, w.desde))
              else w.hasta end as salio_de_urgencias,
         coalesce(w.desde, e.ingreso_en) as llego
    from public.estancias e
    join p on p.servicio_id = e.servicio_id
    left join primera w on w.estancia_id = e.id
   where e.invalidada_en is null and e.egreso_tipo is distinct from 'registro_invalido'
     and (e.via_ingreso = 'urgencias' or w.id is not null)
)
select case when c.edad_al_ingreso >= 17 then 'adultos' else 'pediatricos' end as grupo,
       p.umbral_h,
       count(*) as salieron_de_urgencias,
       count(*) filter (where c.salio_de_urgencias - c.llego > make_interval(hours => p.umbral_h)) as mas_del_umbral,
       round(100.0 * count(*) filter (where c.salio_de_urgencias - c.llego > make_interval(hours => p.umbral_h))
             / nullif(count(*), 0), 1) as pct,
       count(*) filter (where not c.espero) as sin_hora_de_llegada,
       count(*) filter (where c.espero and c.llegada_aproximada) as llegada_aproximada
  from casos c cross join p
 where c.salio_de_urgencias >= p.t0 and c.salio_de_urgencias < p.t1
 group by 1, 2;
```

**Requisito previo (auditoría, hallazgo 1).** Hoy el paciente que entra por urgencias y recibe cama al ingresar no tiene hora de llegada; en la consulta aparece en `sin_hora_de_llegada` y cuenta como «no rebasó». Antes de publicar este indicador hay que capturar la llegada en **todo** ingreso por urgencias y guardarla como una espera cerrada (inicio = llegada, fin = ingreso). Mientras tanto el tablero debe decir «N de M sin hora de llegada» y no poner semáforo si pasan de la mitad.

**Casos límite.**
- Exactamente 12 h 00 min → no rebasa.
- Llegada aproximada («no sé») → cuenta con la hora del ingreso y suma a `llegada_aproximada`.
- Egresó desde urgencias sin haber tenido cama → sí cuenta (salió de urgencias por egreso).
- Salió de la unidad esperando y volvió sin cama → es la misma espera (se reabre); el tiempo fuera cuenta. Documentado; aceptar.
- Ingreso anulado o por error → no cuenta.
- Espera que cruza el fin de mes → pertenece al mes en que terminó.
- Ingresó por consulta externa pero esperó cama en urgencias → cuenta (tiene espera del ingreso).
- Esperó cama en urgencias y luego en recuperación (0410) → cuenta hasta que salió de urgencias (fin de su espera del ingreso, `cierre = 'lugar'`).
- Ingreso posquirúrgico que espera cama en recuperación (0410) → no cuenta en este indicador; se ve aparte («en recuperación»).

## 7. Cómo se ve

**Vista operativa (jefe).** Una tarjeta por indicador con: valor, color, «n de m», meta y de dónde sale la meta, flecha contra el periodo anterior, minigráfica de 12 meses y advertencias de calidad. Al tocarla: desgloses, lista de los casos que cuentan en el numerador (pacientes con más de N horas, defunciones, estancias más largas) con enlace a su ficha, y el comparador de periodos. La ocupación muestra los dos números y el desglose piso / prestadas / urgencias, más la serie diaria. Además de lo oficial: esperas que no son del ingreso, llegadas aproximadas y egresos registrados después.

**Vista ejecutiva (director).** Solo los indicadores del juego que toca (CAISN o CUMAE) con clave del manual, valor, meta, semáforo y tendencia; sin nombres de pacientes ni de médicos. Rótulo fijo: «Versión del servicio, calculada con datos de Argus; puede diferir de la cifra oficial». Si el jefe anotó la cifra oficial del hospital, se muestra al lado.

**Alertas fuera de rango.** Al cerrar el mes, si un indicador queda en rojo se genera una notificación al jefe (una por indicador y mes; clave de no duplicar con servicio, indicador y periodo). En el mes en curso solo se avisa de ocupación y espera en urgencias, que ya tienen su aviso en vivo.

## 8. Pruebas que debe traer

Todas con datos ficticios y **dos unidades sembradas**: la vecina no ve ni altera nada, y con zonas horarias distintas el día cambia a horas distintas.

1. Días estancia: mismo día = 1; cruce de medianoche; excluye anulados y por error; egreso deshecho no cuenta; egreso con hora declarada en el mes anterior cae en el mes anterior.
2. Mortalidad: 0 egresos → sin datos; cuenta solo `defuncion`; traslado y alta voluntaria sí son egresos.
3. Ocupación: bordes de medianoche (23:59 y 00:00); fuera con cama guardada cuenta y con cama liberada no; esperando cama cuenta en carga y no en propias; cambio del número de camas a mitad de mes; servicio sin camas definidas; la foto diaria es idempotente y servicio por servicio.
4. Coincidencia: la foto de hoy y el tablero en vivo dan los mismos números.
5. Sustitución: negativo → «sin cama libre»; sin egresos → sin datos.
6. Espera: 12 h exactas no rebasa y 12 h 01 min sí; segundo nivel usa 12 y tercero 8 aunque el jefe haya ajustado el aviso; sin tipo de hospital usa el del nivel; separa por edad 16/17; ignora esperas posteriores al ingreso; cierre por egreso usa la hora declarada; llegada aproximada se cuenta y se marca; espera abierta no entra al mes.
7. Acumulado = suma de numeradores ÷ suma de denominadores (un caso donde el promedio de porcentajes daría otra cosa).
8. Semáforo: tres colores en segundo nivel (incluido rojo por sobreocupación > 90), dos en tercero, gris sin meta.
9. Corte de mes: con corte 26, un egreso del día 27 cae en el mes siguiente; cambiar el corte no altera meses cerrados.
10. Permisos: solo el jefe lee indicadores; ninguna función recibe el servicio del cliente.

## 9. Pendiente de decisión antes de construir

Ver las tres preguntas al final de `auditoria-piso-urgencias.md` (paciente a cargo de otro servicio, aviso ajustable, estancia de un mismo día).
