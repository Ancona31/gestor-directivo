# CAISN 09 — Ocupación de las salas quirúrgicas

**Nombre oficial:** Porcentaje de ocupación de las Salas Quirúrgicas en Unidades de Servicios Médicos de Segundo Nivel.
**Coordinación:** CAISN · **Nivel:** segundo · **Manual:** pág. 258–260 · **Gemelo:** [CUMAE 15](CUMAE-15.md) (días hábiles) y [CUMAE 13](CUMAE-13.md) (fin de semana).

## Objetivo
Medir qué tanto del tiempo disponible de quirófano se usa («uso eficiente de quirófanos»).

## Fórmula
(Tiempo de ocupación de las salas entre 8:00 y 20:00 ÷ Tiempo disponible) × 100

- **Tiempo disponible:** número de salas del inventario (variables 80353 + 80402) × 12 horas × **días hábiles** del mes.
- **Tiempo de cada cirugía**, según lo que se registre:
  - Con cuatro tiempos (entrada, inicio, fin, salida): **salida − entrada + 20 minutos** de limpieza.
  - Con dos tiempos (inicio y fin): (inicio − 30 minutos de preparación) hasta fin, **+ 20 minutos** de limpieza.
- Solo cuenta lo que cae entre 8:00 y 20:00: si empezó antes de las 8, se toma desde las 8; si terminó después de las 20, hasta las 20; si abarca todo, 12 horas.
- Se descartan como inconsistencia los tiempos negativos.
- Excluye quirófanos de urgencias, expulsión y tococirugía, y los hospitales de ginecoobstetricia, gineco-pediatría, psiquiátricos y unidades ambulatorias.

## Fuente oficial
Numerador: SIMO, formato 4-30-27/17 «Intervenciones quirúrgicas efectuadas en quirófano». Denominador: IFU.

## Periodicidad
Mensual y mensual acumulado.

## Meta y semáforo
| Esperado | Medio | Bajo |
|---|---|---|
| ≥ 75.0 % | 55.1–74.9 % | ≤ 55.0 % |

Pondera 4 puntos.

## Desagregación
Por unidad. **No por servicio.**

## Dimensión / tipo
Eficiencia · Estratégico.

## Dudas y ambigüedades
1. Es de **todas las salas del hospital**. Para un servicio hay que decidir el denominador: las salas-turno que ortopedia tiene asignadas (ver `mapa-argus.md`).
2. No lista los días festivos.
3. Cuenta en el numerador cualquier cirugía hecha en esas salas en el horario, urgente o electiva.
