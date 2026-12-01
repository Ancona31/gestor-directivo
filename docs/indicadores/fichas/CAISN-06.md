# CAISN 06 — Ocupación hospitalaria

**Nombre oficial:** Porcentaje de Ocupación Hospitalaria en Unidades de Servicios Médicos de Segundo Nivel.
**Coordinación:** CAISN · **Nivel:** segundo · **Manual:** pág. 249–250 · **Gemelo:** [CUMAE 07](CUMAE-07.md).

## Objetivo
Medir el uso de las camas censables para mejorar la eficiencia de hospitalización.

## Fórmula
(Días-paciente ÷ Días-cama) × 100

- **Días-paciente:** periodos de 24 horas con una cama ocupada, por el mismo o por distintos pacientes.
- **Días-cama:** camas censables del inventario oficial (variable 50100) × días calendario del periodo. Inventario de diciembre para enero–junio y de junio para julio–diciembre.
- Acumulado = suma de numeradores ÷ suma de denominadores.

## Fuente oficial
Numerador: DataMart de Estadísticas Médicas. Denominador: camas censables del IFU.

## Periodicidad
Mensual y mensual acumulado.

## Meta y semáforo
| Esperado | Medio | Bajo |
|---|---|---|
| 80.0–90.0 % | 70.0–79.9 % | < 70.0 % **o** > 90.0 % |

Tanto la subocupación como la **sobreocupación** son desempeño bajo. Entre 90.1 y 100 % ya es rojo. Pondera 2 puntos.

## Desagregación
Por unidad y delegación. Excluye unidades ambulatorias. **No se publica por servicio**, aunque el inventario sí separa las camas de Traumatología y Ortopedia (variable 53200).

## Dimensión / tipo
Eficacia · Gestión.

## Dudas y ambigüedades
1. Con ortopedia a 180–200 % el semáforo oficial siempre saldrá rojo; el valor útil para el jefe es la cifra y su tendencia.
2. El manual no dice cómo contar al paciente de ortopedia en **cama prestada** de otro servicio ni al que **espera cama** en urgencias. En la cifra oficial, el día-paciente pertenece a la cama, no al médico; el que está en urgencias no ocupa cama censable y no cuenta.
3. El denominador oficial es el inventario semestral, no las camas que ese día realmente funcionaban.
