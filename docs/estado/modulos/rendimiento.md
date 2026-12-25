# Rendimiento · actualizado 24-dic-2026

Rendimiento mide y dice qué está lento; lo corrige la sesión dueña. Metas (`docs/mando/PLAN.md`, rama `mando`): respuesta al toque en 0.1 s; lo ya visto en 0.3 s; lo nuevo en 1 s; 95 % de los cambios en el otro equipo en 2 s o menos; sin peticiones fallidas.

Todo se midió en una copia local, con datos ficticios y equipos simulados en Chromium. **Los conteos son firmes; los segundos son orden de magnitud.** Nada en teléfonos reales, en Safari ni en la nube.

## Qué funciona hoy
- Auditoría del 23-dic: siete auditores y un verificador sobre `751a3a3f`; segunda ronda sobre `0776fe83`. Prueba con 10 a 100 personas el 24-dic sobre `12dd06df`.
- Ya eran rápidas el 23-dic: palomear un pendiente (0.04 s), abrir la ficha de una cirugía (0.1 s) y elegir material (0.1 s).
- Correcciones unidas entre el 23 y el 24-dic: bloqueo por inactividad (188), lista de pendientes caída (191), guardado sin respuesta (189, 192, 193), base (201), aviso propio que releía dos veces (200), pantallas armadas dos veces (203), ficha en una lectura y miniaturas (204), fotos sin bloquear (202), Quirófano (197, 207, 212), Material (198), volver a lo ya visto (213).

## Punto de comparación, 23-dic-2026 (`0776fe83`, antes de corregir)
15 ms por viaje a la base, salvo «lejos» (80 ms). **La columna «esperado» es estimada o de prueba aislada; nadie ha medido el después con todo junto.**

| Acción | 23-dic | Esperado |
|---|---|---|
| Entrar a Censo (jefe / residente) | 0.84 / 1.18 s | 0.6 a 0.9 s |
| Entrar a Hoy | 1.37 / 1.25 s | 0.6 a 0.9 s |
| Entrar a Pase | 1.52 / 1.72 s | 0.6 a 0.9 s |
| Volver a un módulo ya visto | 0.8 a 1.7 s | 0.1 s |
| Ficha completa (30 viajes) | 0.84 s; lejos, 2.4 s | 0.33 s |
| Pasar rápido por 5 pacientes | 2.6 a 4.2 s; lejos, 15.5 s | 0.35 s |
| Agregar un pendiente: se cierra la hoja | 2.1 s | 0.1 s, «Guardando» |
| Contestar en «Completar ingreso» | 0.8 a 0.9 s | 0.2 s |
| Guardar: viajes de quien guarda | 102 a 107 | cerca de la mitad |
| Entrar a Hoy tras el PIN | 2.9 s, 89 viajes | sin estimar |
| Mover una cirugía (78 viajes) | 1.4 s; lejos, 2.1 s | 0.1 s, «Guardando» |
| Entrar a Mi servicio, computadora | 0.62 s; lejos, 1.35 s | 0.53 s; lejos, 0.95 s (medido en copia) |
| Cambiar de semana, computadora | 0.7 s | 0.1 s si se adelantó |
| Buscar un diagnóstico, lejos | 2.6 a 3.1 s | 0.5 s |
| Ver las 4 fotos del Pase | 1.35 a 3.7 s | 0.1 a 0.25 s |
| Abrir una radiografía | 0.5 a 1.7 s | miniatura 0.1 s; completa 0.2 a 0.7 s |
| Ver la foto recién tomada | 1.2 a 4.6 s | 0.15 a 0.3 s |

## Varias personas a la vez, 24-dic-2026 (`12dd06df`, ya con las correcciones)
Supabase local con 2 núcleos y 1 GB para la base, parecido a Micro. Cada persona abre una pantalla por minuto y guarda cada 5 minutos. Mediana, una corrida de 45 s por fila (dos con 50).

| Personas | Abrir | Ver lo que otro guardó | Peticiones con error |
|---|---|---|---|
| 10 | 2.3 s | 5.1 s | 0 |
| 20 | 5.2 s | 12.4 s | 0 |
| 30 | 14.7 s | 19.4 s | 1 % |
| 50 | 17.3 y 24.5 s | 21.5 y 33.2 s | 10 y 15 % |
| 100 | 27.2 s | ninguna terminó | 33 % |
| 50 sin guardados | 1.0 s | no aplica | 0 |
| 100 sin guardados | 5.9 s | no aplica | 0.2 % |

## Qué falta o falla
- **No aguanta 50 personas.** Cada guardado hace que todas las pantallas del servicio relean casi todo (unas 40 consultas), incluido el censo completo. Es la fase 3 (Base) y la 4 (Piso).
- Falta medir el después de la tabla del 23-dic: es el punto de partida del plan y va en un pedido aparte.
- Falta probar con proveedores, colegiada y dos equipos por persona, con dos o más hospitales, en la nube y en teléfonos reales.

## Archivos y tablas que son suyos
Ninguna tabla. `scripts/rendimiento/` (PR 225): los guiones para repetir estas mediciones; cómo correrlos, en su `LEEME.md`. Aparte existen `e2e/medicion-*.spec.ts` y `e2e/rendimiento-pantallas.spec.ts`.

## Reglas que no se ven en el código y por qué
- La prueba de carga es con 50 y 100 personas, y la final con 300 en tres hospitales (Ángel, 24-dic).
- Grave, alergias, altas, cierres, apartar lugar y folios esperan la confirmación de la base: mostrar algo no guardado sería un riesgo clínico.
- La miniatura nunca sustituye a la radiografía, y ver una se registra aparte (Ángel, 23-dic).

## Trampas conocidas
- **Una pantalla:** compilar `develop`, `next start`, y entre la app y Supabase local un intermediario que anote cada viaje y agregue 15 u 80 ms. Entrar por enlace dentro de la app, no recargar. Mínimo 5 tomas, descartar la primera y usar la mediana; comprobar antes que la pantalla no esté en error.
- **Equipos simulados:** procesador 4 veces más lento para computadora de hospital y Android medio, 6 para Android básico y 2 para iPhone, con red limitada.
- **Carga:** grabar las consultas reales de Hoy, Censo, Pase, Quirófano, Pendientes y ficha; repetirlas con N sesiones ficticias; cada guardado hace releer a todas. Contenedores en 2 núcleos (`docker update --cpuset-cpus 0-1`), base en 1 GB y el simulador en otros núcleos. 12 s de calentamiento y 45 de medición.
- La carga no incluye el servidor de Next, y todos eran médicos y residentes de un mismo servicio.
- Repartir las relecturas en 10 s no sirvió con 50 personas: 19.7 s para abrir y 33.6 para ponerse al día.
- No usar «13.7 a 2.1 s con 30 personas», de la primera ronda: el verificador la descartó.

## Qué usa de otros módulos y qué usan de él
Usa la app completa y los datos de demostración. Todos los módulos usan sus metas y mediciones para cerrar una fase.

## RELEVO 24-dic-2026
- **Pedido en curso y en qué paso va:** ninguno. Terminados: 2026-12-24-6 (este documento) y 2026-12-24-7 (los guiones).
- **Rama y PR, y qué falta subir:** nada por subir. El PR 225 trae los guiones.
- **Decisiones tomadas que aún no están escritas en otro lado:** Rendimiento sigue en una sesión nueva; la que hizo la auditoría ya no toma trabajo (Ángel, 24-dic).
- **Lo que se intentó y no sirvió:** repartir las relecturas en el tiempo (arriba). Correr dos guiones a la vez: se quitan la sesión y mezclan sus viajes.
- **Sin comprobar:** los guiones se reescribieron para el repositorio y se corrieron con pocas tomas; la carga, solo con 10 personas. Contra la tabla del 23-dic solo cuentan las diferencias grandes.
- **Preguntas abiertas y de quién se espera respuesta:** ninguna.
- **Primer paso de la siguiente sesión:** con el pedido del Project Manager, montar el banco con `LEEME.md`, repetir la tabla del 23-dic sobre `develop` y llenar el después; luego la carga con 50 y 100.
