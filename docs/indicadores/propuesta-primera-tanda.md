# Propuesta: primera tanda de indicadores para un jefe de ortopedia

Diez indicadores del manual, en el orden en que conviene construirlos, más cuatro propios que ya estaban previstos. En todos, lo que Argus muestra es la **versión del servicio**, calculada solo con lo capturado en Argus; la cifra oficial del hospital la arma el Instituto y puede no coincidir.

Con el «tipo de unidad» de Configuración se elige la columna: segundo nivel usa la meta CAISN; tercer nivel, la CUMAE.

## Grupo A — salen con lo que el censo ya captura

| # | Indicador | Segundo nivel | Tercer nivel (Traumatología) | Por qué primero |
|---|---|---|---|---|
| 1 | **Ocupación hospitalaria** | CAISN 06 · 80–90 % | CUMAE 07 · 85–95 % | Es la pregunta diaria del servicio. Pone número y tendencia a la sobreocupación. |
| 2 | **Promedio de días estancia** | CAISN 07 · ≤ 5.8 (HGZ) o ≤ 6.4 (HGR), meta de toda Cirugía | CUMAE 06 · ≤ 7 | Explica la ocupación. Se puede abrir por diagnóstico y por médico tratante. |
| 3 | **Mortalidad hospitalaria** | CAISN 08 · ≤ 4.8 % (todo el hospital) | CUMAE 08 · ≤ 2 % | No cuesta nada: ya se captura el tipo de egreso. |
| 4 | **Intervalo de sustitución de camas** | no existe en CAISN (se puede mostrar igual) | CUMAE 10 · menos de medio día | Se calcula solo a partir de los dos primeros. |
| 5 | **Espera de cama en urgencias** | CAISN 01 · más de **12 h**, meta ≤ 35 % | CUMAE 02 · más de **8 h**, meta ≤ 28 % | Ya hay contador decidido. Solo falta guardar la hora en que se asigna cama para tener el porcentaje del mes. |

Junto con ellos, el **movimiento** ya acordado el 29-nov (ingresos, egresos por tipo, traslados, altas voluntarias, por día y por mes): son los numeradores y denominadores de todo lo anterior.

## Grupo B — salen cuando exista el bloque de Quirófano

| # | Indicador | Segundo nivel | Tercer nivel | Por qué |
|---|---|---|---|---|
| 6 | **Suspensión de cirugías electivas** | no existe en CAISN (se recomienda igual) | CUMAE 14 · menos de 5 % | Con la causa capturada, es el que más decisiones permite tomar: material, valoración, tiempo de sala. |
| 7 | **Uso del tiempo de quirófano en días hábiles** | CAISN 09 · ≥ 75 % | CUMAE 15 · ≥ 75 % | Muestra inicio tardío y tiempos muertos. Pide registrar entrada y salida de sala. |
| 8 | **Cirugías por sala al mes** | no existe en CAISN | CUMAE 12 · ≥ 55 | Productividad simple; sale con el anterior. |
| 9 | **Oportunidad quirúrgica (20 días hábiles o menos desde la solicitud)** | CAISN 11 · ≥ 80 % | CUMAE 11 · ≥ 92 % | Mide la espera del paciente de consulta externa. Pide registrar la solicitud desde ese día. |

En tercer nivel se añade sin costo el **uso de quirófano en fin de semana** (CUMAE 13 · ≥ 75 %).

## Grupo C — pide una captura nueva y una decisión

| # | Indicador | Meta | Por qué |
|---|---|---|---|
| 10 | **Infección de sitio quirúrgico en cirugía limpia** (IN_AAS 02) | 1.5–3.5 por 100 cirugías | Es el indicador de calidad más propio de ortopedia. El caso oficial lo confirma epidemiología; Argus llevaría la vigilancia interna del servicio. |

## Propios del servicio (no vienen en el manual; ya previstos)

- Pacientes con **estancia mayor a 7 días** y lista de quiénes son.
- **Días-cama perdidos por alta demorada** (ya se guarda desde cuándo está cada paciente en ese estado).
- **Reingreso en menos de 30 días** (el glosario del manual lo define, pero no trae ficha ni meta).
- **Fractura de cadera operada en menos de 48 h** (el reloj ya existe en configuración).

## Lo que se deja fuera, y por qué

- **Ocupación del área de urgencias** (CAISN 03, CUMAE 01): las camillas son de Urgencias, no del servicio.
- **Consulta externa** (CAISN 12–14, CUMAE 03–05): Argus no captura consulta.
- **Tasa global de infecciones** (IN_AAS 01) y las de dispositivos (03–05): las dictamina epidemiología.
- **Incapacidades** (CST 01–03): las construye Prestaciones Económicas con otra población.

## Decisiones que le tocan al jefe

Van en orden de urgencia. Cada una trae una recomendación.

1. **Umbral de la espera en urgencias.** El manual dice 12 horas en segundo nivel y 8 en tercer nivel. Argus ya tiene decidido un aviso a las 8 horas.
   *Recomendación:* separar dos cosas. El **aviso** al jefe queda configurable (8 horas sirve como alerta temprana en cualquier nivel). El **indicador mensual** usa el umbral oficial del tipo de unidad (12 u 8).
2. **¿Desde cuándo corre el reloj?** El oficial arranca cuando el paciente entra a observación de urgencias; Argus hoy lo conoce desde que ortopedia lo ingresa al censo.
   *Recomendación:* empezar con la hora de ingreso al censo, y permitir anotar la hora de llegada a urgencias cuando se sepa (un toque, opcional).
3. **Qué cuenta como ocupación.** ¿Se cuentan los pacientes en camas prestadas y los que esperan en urgencias?
   *Recomendación:* mostrar dos números: «carga real» (todos los pacientes a cargo entre las camas del servicio) y «camas propias ocupadas».
4. **Tipo de hospital y metas.** Las metas cambian según sea HGZ, HGR, HGS o UMAE de Traumatología, y las de segundo nivel son del hospital o de la División de Cirugía entera, no de ortopedia.
   *Recomendación:* elegir el tipo de hospital en Configuración, cargar las metas del manual como punto de partida y dejar que el jefe las ajuste.
5. **Amarillo en tercer nivel.** El manual de alta especialidad solo da un valor de referencia. ¿Semáforo de dos colores o definimos un margen (por ejemplo, 10 % alrededor del valor)?
6. **Mes de calendario o mes estadístico del Instituto.** Si el jefe compara contra la cifra oficial, necesita el mismo corte. ¿Qué fechas usa su hospital?
7. **El «día» estadístico:** de 0 a 24 horas, o de 7 a 7 como la guardia (pendiente desde el 29-nov). El manual usa el día natural.
8. **Cuándo una cirugía cuenta como suspendida.** ¿Mover la fecha con días de anticipación es suspensión? ¿O solo la que se cae el mismo día o ya con el paciente preparado?
9. **Salas y días festivos.** Para medir el uso de quirófano hace falta decir cuántas salas tiene ortopedia cada día y turno, y qué días son festivos.
10. **Cirugía concertada o no concertada.** El indicador de tercer nivel excluye la concertada. ¿Vale la pena pedir ese dato al solicitar la cirugía (un toque), o medimos todas las electivas juntas?
11. **Infección de sitio quirúrgico.** ¿Quiere llevar el registro del servicio en Argus, sabiendo que la cifra oficial es de epidemiología? Si sí: ¿quién la anota y por cuánto tiempo se sigue cada cirugía (30 días; 90 con implante)?
12. **Vigencia del manual.** El que tenemos es 2019–2024. ¿Hay una edición más reciente o un oficio con metas actualizadas?
