# CAISN 07 — Promedio de días estancia

**Nombre oficial:** Promedio de Días Estancia por División Médica y tipo de Unidad de Servicios Médicos de Segundo Nivel.
**Coordinación:** CAISN · **Nivel:** segundo · **Manual:** pág. 251–255 · **Gemelo:** [CUMAE 06](CUMAE-06.md).

## Objetivo
Medir cuánto tarda, en promedio, la unidad en atender a sus hospitalizados, por división (Cirugía, Medicina, Pediatría, Ginecoobstetricia).

## Fórmula
Días-paciente de la división ÷ Egresos hospitalarios de la división

- **Ortopedia pertenece a la División de Cirugía** (sus camas son la variable 53200, «Traumatología y Ortopedia», dentro de la tabla CAISN 07.1).
- Acumulado = suma de numeradores ÷ suma de denominadores.

## Fuente oficial
DataMart de Estadísticas Médicas (numerador y denominador).

## Periodicidad
Mensual y mensual acumulado.

## Meta y semáforo — División de Cirugía (tabla CAISN 07.2)
| Tipo de hospital | Esperado ≤ | Medio | Bajo > |
|---|---|---|---|
| HGS, HGSMF (subzona) | 4.0 | 4.1–4.9 | 4.9 |
| HGZ, HGZMF (zona) | 5.8 | 5.9–6.8 | 6.8 |
| HGR, HGRMF (regional) | 6.4 | 6.5–7.4 | 7.4 |
| HGR 2 Villa Coapa (predominio de ortopedia y trauma) | 8.5 | 8.6–10.4 | 10.4 |

Cada división suma 1 punto (esperado), 0.5 (medio) o 0 (bajo); el logro de la unidad es el porcentaje de puntos obtenidos (80–100 esperado, 60–79.9 medio, ≤ 59.9 bajo). Pondera 4 puntos.

## Desagregación
Por división y tipo de unidad; por unidad y delegación. **No por servicio.**

## Dimensión / tipo
Eficacia · Gestión.

## Dudas y ambigüedades
1. La meta es de **toda la División de Cirugía** (cirugía general, urología, oftalmología…). Un servicio de ortopedia suele tener estancias más largas; el único dato del manual pensado para un hospital de ortopedia es Villa Coapa: 8.5 días. Sirve de referencia, no de meta oficial del servicio.
2. La fórmula dice «días-paciente ÷ egresos», mientras el glosario define días estancia como los días de **los egresados** ÷ egresos. En un mes cualquiera no dan lo mismo (pacientes que siguen internados). Hay que elegir una; ver `mapa-argus.md`.
3. No aclara si un paciente que ingresa y egresa el mismo día cuenta 0 o 1 día.
