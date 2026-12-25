# Rendimiento · actualizado 24-dic-2026

Rendimiento mide y dice qué está lento; lo corrige la sesión dueña. Metas (`docs/mando/PLAN.md`, rama `mando`): respuesta al toque en 0.1 s; lo ya visto en 0.3 s; lo nuevo en 1 s; 95 % de los cambios en el otro equipo en 2 s o menos; sin peticiones fallidas.

Todo se midió en una copia local, con datos ficticios y equipos simulados en Chromium. **Los conteos son firmes; los segundos son orden de magnitud.** Nada en teléfonos reales, en Safari ni en la nube.

## Qué funciona hoy
- Auditoría del 23-dic: siete auditores y un verificador sobre `751a3a3f`; segunda ronda sobre `0776fe83`. Prueba con 10 a 100 personas el 24-dic sobre `12dd06df`. Ya eran rápidas el 23-dic: palomear un pendiente (0.04 s), abrir la ficha de una cirugía (0.1 s) y elegir material (0.1 s).
- Correcciones unidas entre el 23 y el 24-dic: bloqueo por inactividad (188), lista de pendientes caída (191), guardado sin respuesta (189, 192, 193), base (201), aviso propio que releía dos veces (200), pantallas armadas dos veces (203), ficha en una lectura y miniaturas (204), fotos sin bloquear (202), Quirófano (197, 207, 212), Material (198), volver a lo ya visto (213).

## Punto de partida: 23-dic y después, medido el 24-dic-2026
**Antes:** `0776fe83`. **Después:** `98b1aeaa`, con las correcciones; la app es la misma en `4d66d0a`. Una persona, base local sin límite de núcleos, 15 ms por viaje a la base («lejos», 80 ms). Computadora simulada sin freno, salvo el PIN (iPhone) y las fotos. Mediana de 5 tomas sin contar la primera; al entrar por primera vez, 5 sesiones nuevas; «Pasar por 5», 3 tomas; «Completar», 12 respuestas. **Los guiones se reescribieron: contra el 23-dic solo cuentan las diferencias grandes.**

| Acción | 23-dic | Después | Meta |
|---|---|---|---|
| Entrar a Censo (jefe / residente) | 0.84 / 1.18 s | 0.77 / 0.63 s; lejos, 1.24 / 1.12 | Sí; lejos, no |
| Entrar a Hoy | 1.37 / 1.25 s | 0.65 / 0.61 s; lejos, 1.19 / 1.10 | Sí; lejos, no |
| Entrar a Pase | 1.52 / 1.72 s | 0.70 / 0.64 s; lejos, 1.14 / 1.08 | Sí; lejos, no |
| Volver a Censo, Hoy, Pase o Pendientes | 0.8 a 1.7 s | 0.05 a 0.17 s, también lejos | Sí |
| Volver a Mi servicio / colegiada | en el renglón de arriba | 0.41 / 0.41 s; lejos, 0.96 / 0.90 | **No** (0.3 s) |
| Ficha completa | 0.84 s, 30 viajes; lejos, 2.4 s | 0.17 s, 2 a 21 viajes (parte llega adelantada); lejos, 0.42 s | Sí |
| Pasar rápido por 5 pacientes | 2.6 a 4.2 s; lejos, 15.5 s | 0.14 s; lejos, 0.66 s | Sí |
| Agregar un pendiente | la hoja se cierra en 2.1 s | «Guardando» en 0.03 s; la hoja se desvanece hacia 0.5 s ¹ | Sí |
| Contestar en «Completar ingreso» | 0.8 a 0.9 s | la siguiente entra a los 0.13 s; el guion da 0.83 s ¹ | Sí |
| Guardar: viajes de quien guarda | 102 a 107 | 47 (45 a 72) ¹ | sin meta |
| Entrar a Hoy tras el PIN | 2.9 s, 89 viajes | 0.65 s, 59 viajes | Sí |
| Mover una cirugía | 1.4 s, 78 viajes; lejos, 2.1 s | se ve en 0.03 s y queda en 0.10 s, 23 viajes; lejos, 0.04 y 0.24 s | Sí |
| Entrar a Mi servicio | 0.62 s; lejos, 1.35 s | 0.51 s; lejos, 1.09 s | Sí; lejos, no |
| Cambiar de semana | 0.7 s | 0.09 s; lejos, 0.2 a 0.3 s | Sí |
| Buscar un diagnóstico, lejos | 2.6 a 3.1 s | 0.07 a 0.15 s tras la última tecla ² | Sí |
| Ver las 4 fotos del Pase | 1.35 a 3.7 s | 0.03 a 0.18 s, según el equipo ² | Sí |
| Abrir una radiografía, completa | 0.5 a 1.7 s | computadora 0.27, iPhone 0.56, Android medio 0.69 s; **Android básico, 2.9 s** | Sí; Android básico, **no** |
| Ver la foto recién tomada | 1.2 a 4.6 s | 0.06 a 0.14 s ¹ | Sí |

Medidos sin renglón en el 23-dic: palomear, 0.05 s; que otra persona vea lo guardado, 1.1 s; Pendientes por primera vez, 0.40 / 0.67 s (lejos, 0.60 / 1.11); colegiada por primera vez, 0.56 s (lejos, 1.01).

¹ Con una sonda aparte, que no está en el repositorio, de 3 a 5 tomas. El guion mide otra cosa: en «Agregar» y «Completar», el final de la animación de salida (0.6 s); en la foto, también lo que tarda el navegador de prueba en recibir el archivo (0.5 a 2.6 s). `guardar.mjs` cuenta los viajes de dos personas juntas: 90.
² El diagnóstico se mide hasta la respuesta de la base, sin contar que se pinte; el Pase, desde los cuadros vacíos. No consta que el 23-dic se midiera igual.

**Por qué no cumple lo que no cumple:**
- **Volver a Quirófano:** espera otra vez unos 20 viajes a la base antes de mostrarse, 10 de ellos en fila; los módulos de Piso enseñan lo que ya tenían. Fases 7 y 8.
- **Primera vez, base lejos:** de 8 a 10 viajes en fila, por 80 ms cada uno. Depende de dónde quede la base: cerca, todas cumplen.
- **Radiografía en Android básico:** su red simulada es de 1.6 Mbps. La segunda vez abre en 0.4 s.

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
- Volver a Quirófano, y una radiografía en Android básico, no cumplen la meta (arriba). Guardar un estudio deja la hoja abierta de 1.9 s (computadora) a 7 s (Android básico) si la persona no la cierra.
- No se midió cuánto tarda la miniatura suelta de una radiografía. Falta probar con proveedores, colegiada y dos equipos por persona, con dos o más hospitales, en la nube y en teléfonos reales.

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
- Dos guiones a la vez se quitan la sesión y mezclan sus viajes: siempre de uno en uno. La carga no incluye el servidor de Next, y todos eran médicos y residentes de un mismo servicio.
- Repartir las relecturas en 10 s no sirvió con 50 personas: 19.7 s para abrir y 33.6 para ponerse al día.
- No usar «13.7 a 2.1 s con 30 personas», de la primera ronda: el verificador la descartó.

## Qué usa de otros módulos y qué usan de él
Usa la app completa y los datos de demostración. Todos los módulos usan sus metas y mediciones para cerrar una fase.
