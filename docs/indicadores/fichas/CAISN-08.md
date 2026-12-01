# CAISN 08 — Mortalidad hospitalaria

**Nombre oficial:** Tasa de mortalidad hospitalaria en Unidades de Servicios Médicos de Segundo Nivel.
**Coordinación:** CAISN · **Nivel:** segundo · **Manual:** pág. 256–257 · **Gemelo:** [CUMAE 08](CUMAE-08.md).

## Objetivo
Vigilar la mortalidad de los hospitalizados para mejorar la calidad de la atención.

## Fórmula
(Egresos hospitalarios por defunción ÷ Total de egresos hospitalarios) × 100

## Fuente oficial
DataMart de Estadísticas Médicas.

## Periodicidad
Mensual.

## Meta y semáforo
| Esperado | Medio | Bajo |
|---|---|---|
| ≤ 4.8 | 4.9–5.5 | ≥ 5.6 |

Defunciones por cada 100 egresos. Pondera 2 puntos en la evaluación delegacional.

## Desagregación
Por unidad y delegación. Excluye unidades ambulatorias.

## Dimensión / tipo
Eficacia · Estratégico.

## Dudas y ambigüedades
1. La meta es del **hospital entero** (incluye medicina interna y terapia intensiva). Para ortopedia el valor esperable es mucho menor; la referencia más cercana es la de UMAE de Traumatología: ≤ 2.
2. Con pocos egresos al mes el porcentaje brinca mucho; conviene mostrar también el número absoluto y el acumulado.
