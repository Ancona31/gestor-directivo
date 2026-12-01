# CUMAE 10 — Intervalo de sustitución de camas

**Nombre oficial:** Intervalo de sustitución de camas hospitalarias en Unidades Médicas de Alta Especialidad.
**Coordinación:** CUMAE · **Nivel:** tercero (no existe en CAISN) · **Manual:** pág. 396–397; tabla CUMAE 2 (pág. 374).

## Objetivo
Estimar, de forma indirecta, cuánto tiempo queda vacía una cama entre el egreso de un paciente y el ingreso del siguiente (estrategia de «gestión de camas»).

## Fórmula
(Días-cama del mes − Días-paciente del mes) ÷ Egresos del mes

- Días-cama = camas censables del inventario (variable 50100) × días calendario del mes.
- Resultado en días: 1 = 24 horas; 0.5 = 12 horas; 0.04 ≈ 1 hora.

## Fuente oficial
IFU y DataMart de Estadísticas Médicas / SIMO Parte II.

## Periodicidad
Mensual.

## Meta
**< 0.5** (menos de 12 horas) para todos los hospitales. Sin rango medio. Pondera 5–6 puntos en Traumatología.

## Dimensión / tipo
Eficiencia · Gestión.

## Dudas y ambigüedades
1. La ficha dice que un resultado «por abajo» del valor de referencia requiere acciones; debe ser un error de redacción: lo malo es estar **por arriba** de 0.5.
2. Con sobreocupación (más días-paciente que días-cama) el resultado es **negativo**. El manual no dice qué hacer; en un servicio a 180 % el indicador pierde sentido y conviene mostrarlo como «sin cama libre».
3. Sale gratis en cuanto existen ocupación y egresos: no pide captura nueva.
