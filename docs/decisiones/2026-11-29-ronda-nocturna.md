# Decisiones de Ángel — 29 nov 2026, tras ver las pantallas reales

## Valoraciones (VPO y VPA)

- Además del resultado, se pide siempre un comentario, sin bloquear: en "apto" la recomendación si la hay (corregir Hb, antihipertensivo previo, manejo de líquidos…); en "no apto" el porqué (p. ej. TSH elevada, control tiroideo antes de cirugía). Se puede continuar sin escribirlo, pero la pantalla lo pide.
- El "no apto" debe mostrar su motivo donde se decide qué hacer con el paciente.
- Propuesta del orquestador: llamar "Apto con recomendación" a lo que hoy es "Condicionada".

## Pendientes por paciente

- Desde la ficha se puede agregar un pendiente con texto libre (p. ej. "Solicitar interconsulta a Hematología"), además de los rápidos.
- El jefe puede asignar pendientes a los pacientes como tareas para el equipo; al equipo le aparece como pendiente nuevo del paciente, marcado como del jefe.

## Ocupación

- Un paciente en espera de cama cuenta como cama ocupada. Puede haber más pacientes que camas: se calcula el porcentaje de sobreocupación (puede pasar de 100 %).

## Entrada del jefe

- El jefe entra al panel de jefatura. A futuro ese panel será un tablero global del servicio (piso, censo, administrativo, pendientes de jefatura). Por planear.

## Camas del piso

- En la configuración del servicio el jefe da de alta la lista de camas censables, tecleando el número de cada una (p. ej. 253: piso 2, cubículo 5, cama 3; no es regla universal, no se valida la lógica del número).

## Médico tratante en ingresos de urgencias

- Hay servicios donde el médico de base que ingresa se queda al paciente, y otros donde se asigna por rol al subir a piso (al asignarle cama). Mientras siga en urgencias sin cama, el tratante es temporal: quien hizo el ingreso. Debe ser configurable por servicio.

## Errores de captura

- Anular un ingreso durante unos minutos (sin diálogos previos que agreguen fricción).
- El jefe puede retirar a un paciente del censo "por error", sin egresarlo, y ese paciente no cuenta en ninguna estadística. No se borra de la base: queda marcado y auditado.

## Lector de cartilla

- El proveedor con modelo sigue apagado. Ángel pide ver si hay alguna opción gratuita o de código abierto con IA para esa lectura.

## Precisión posterior de Ángel

- **Tratante en urgencias, por omisión:** el médico de base que ingresa se queda con el paciente (modo A). Debe poder cambiarse en el panel de jefatura: el modo de asignación, el orden del rol y la reasignación manual de cualquier paciente, para resolver conflictos.
- **PaddleOCR:** de acuerdo con evaluarlo como siguiente escalón gratuito del lector de cartilla.
- **Reasignar el tratante a mano:** solo el jefe.
- **Primera descarga del lector de cartilla:** el usuario ve una pantalla "Configurando el lector" con animación de carga y un porcentaje que avanza (no tiene que ser el porcentaje exacto de la descarga), para que no piense que algo falló.
