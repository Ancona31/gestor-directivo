# Rendimiento · actualizado 26-dic-2026

Rendimiento mide y dice qué está lento; lo corrige la sesión dueña. Metas (`docs/mando/PLAN.md`, rama `mando`): respuesta al toque en 0.1 s; lo ya visto en 0.3 s; lo nuevo en 1 s; 95 % de los cambios en el otro equipo en 2 s o menos; sin peticiones fallidas. Todo se midió en una copia local, con datos ficticios y equipos simulados en Chromium. **Los conteos son firmes; los segundos son orden de magnitud.** Nada en teléfonos reales, en Safari ni en la nube.

## Qué funciona hoy
- Auditoría del 23-dic: siete auditores y un verificador sobre `751a3a3f`; segunda ronda sobre `0776fe83`. Prueba con 10 a 100 personas el 24-dic sobre `12dd06df`. Ya eran rápidas el 23-dic: palomear un pendiente (0.04 s), abrir la ficha de una cirugía (0.1 s) y elegir material (0.1 s).
- Correcciones unidas entre el 23 y el 24-dic: bloqueo por inactividad (188), lista de pendientes caída (191), guardado sin respuesta (189, 192, 193), base (201), aviso propio que releía dos veces (200), pantallas armadas dos veces (203), ficha en una lectura y miniaturas (204), fotos sin bloquear (202), Quirófano (197, 207, 212), Material (198), volver a lo ya visto (213).

## Punto de partida: 23-dic y después, medido el 24-dic-2026
**Antes:** `0776fe83`. **Después:** `98b1aeaa`, con las correcciones; la app es la misma en `4d66d0a`. Una persona, base local sin límite de núcleos, 15 ms por viaje a la base («lejos», 80 ms). Computadora simulada sin freno, salvo el PIN (iPhone) y las fotos. Mediana de 5 tomas sin contar la primera; al entrar por primera vez, 5 sesiones nuevas; «Pasar por 5», 3 tomas; «Completar», 12 respuestas. Los renglones con ¹ se repitieron el mismo día con los guiones ya corregidos. **Los guiones se reescribieron: contra el 23-dic solo cuentan las diferencias grandes.**

| Acción | 23-dic | Después | Meta |
|---|---|---|---|
| Entrar a Censo (jefe / residente) | 0.84 / 1.18 s | 0.77 / 0.63 s; lejos, 1.24 / 1.12 | Sí; lejos, no |
| Entrar a Hoy | 1.37 / 1.25 s | 0.65 / 0.61 s; lejos, 1.19 / 1.10 | Sí; lejos, no |
| Entrar a Pase | 1.52 / 1.72 s | 0.70 / 0.64 s; lejos, 1.14 / 1.08 | Sí; lejos, no |
| Volver a Censo, Hoy, Pase o Pendientes | 0.8 a 1.7 s | 0.05 a 0.17 s, también lejos | Sí |
| Volver a Mi servicio / colegiada | en el renglón de arriba | 0.41 / 0.41 s; lejos, 0.96 / 0.90 | **No** (0.3 s) |
| Ficha completa | 0.84 s, 30 viajes; lejos, 2.4 s | 0.17 s, 2 a 21 viajes (parte llega adelantada); lejos, 0.42 s | Sí |
| Pasar rápido por 5 pacientes | 2.6 a 4.2 s; lejos, 15.5 s | 0.14 s; lejos, 0.66 s | Sí |
| Agregar un pendiente | la hoja se cierra en 2.1 s | «Guardando» en 0.03 s, la pantalla se puede usar en 0.11 y la hoja ya no se ve en 0.5 ¹ | Sí |
| Contestar en «Completar ingreso» | 0.8 a 0.9 s | la siguiente entra en 0.15 s; lejos, 0.39 s ¹ | Sí |
| Guardar: viajes de quien guarda | 102 a 107 | 45 (45 a 88) ¹ | sin meta |
| Entrar a Hoy tras el PIN | 2.9 s, 89 viajes | 0.65 s, 59 viajes | Sí |
| Mover una cirugía | 1.4 s, 78 viajes; lejos, 2.1 s | se ve en 0.03 s y queda en 0.10 s, 23 viajes; lejos, 0.04 y 0.24 s | Sí |
| Entrar a Mi servicio | 0.62 s; lejos, 1.35 s | 0.51 s; lejos, 1.09 s | Sí; lejos, no |
| Cambiar de semana | 0.7 s | 0.09 s; lejos, 0.2 a 0.3 s | Sí |
| Buscar un diagnóstico, lejos | 2.6 a 3.1 s | 0.07 a 0.15 s tras la última tecla ² | Sí |
| Ver las 4 fotos del Pase | 1.35 a 3.7 s | 0.03 a 0.18 s, según el equipo ² | Sí |
| Abrir una radiografía, completa | 0.5 a 1.7 s | computadora 0.27, iPhone 0.56, Android medio 0.69 s; **Android básico, 2.9 s** | Sí; Android básico, **no** |
| Ver la foto recién tomada | 1.2 a 4.6 s | 0.03 a 0.09 s, según el equipo ¹ | Sí |

Medidos sin renglón en el 23-dic: palomear, 0.04 s; que otra persona vea lo guardado, 1.0 s (lejos, 2.0, justo en la meta; la toma más lenta, 3.0); Pendientes por primera vez, 0.40 / 0.67 s (lejos, 0.60 / 1.11); colegiada por primera vez, 0.56 s (lejos, 1.01).
¹ La primera medición usó una sonda aparte. Con los guiones corregidos cambió poco: «Completar», de 0.13 a 0.15 s; viajes, de 47 a 45; foto, de 0.06–0.14 a 0.03–0.09 s. «Agregar» quedó igual. ² El diagnóstico se mide hasta la respuesta de la base, sin contar que se pinte; el Pase, desde los cuadros vacíos. No consta que el 23-dic se midiera igual.

**Por qué no cumplen.** *Volver a Quirófano* espera otra vez unos 20 viajes a la base antes de mostrarse, 10 de ellos en fila; los módulos de Piso enseñan lo que ya tenían (fases 7 y 8). *La primera vez, con la base lejos,* son de 8 a 10 viajes en fila de 80 ms: depende de dónde quede la base. *La radiografía en Android básico* baja por una red simulada de 1.6 Mbps; la segunda vez abre en 0.4 s.

## Guardados de la fase 1, punto de partida, 24-dic-2026 (`98b1aeaa`)
`guardados.mjs`, mediana de 5 tomas, computadora. Todos responden al toque en menos de 0.01 s (botón ocupado u opción marcada) y ninguno falló. Viajes: los de quien guarda en los 5 s que siguen, y salvo en el proveedor la mayoría ocurre después de verse guardado; entre paréntesis, el máximo. El estado ya no se cambia a mano: se midieron los dos caminos que quedan. Los demás guardados de `docs/propuestas/fase-1-guardados.md` no se han medido.

| Guardado | Se ve que quedó | Lejos | Viajes |
|---|---|---|---|
| Alergias («sin alergias» o una marcada) | 0.20 s | 0.34 s | 41 (85) |
| Cama | 0.14 s | 0.33 s | 90 (92) |
| Estado: «Alta demorada» / «Empeoró» | 0.28 / 0.27 s | 0.47 / 0.47 s | 92 (136) |
| Egreso por sus medios (repetido el 25-dic, 3 corridas) | 0.27 s | 0.47 s | 75 (115) |
| Cirujano, sangre y notas (se guardan juntos) | 0.28 s | 0.66 s | 34 (92) |
| Respuesta del proveedor | 0.15 s | 0.55 s | 10 (14) |

## Varias personas a la vez, 24-dic-2026 (`12dd06df`, ya con las correcciones)
Supabase local con 2 núcleos y 1 GB para la base, parecido a Micro. Cada persona abre una pantalla por minuto y guarda cada 5 minutos. Mediana, una corrida de 45 s por fila (dos con 50). Sin que nadie guarde, abrir tarda 1.0 s con 50 personas y 5.9 s con 100 (0.2 % con error).

| Personas | Abrir | Ver lo que otro guardó | Peticiones con error |
|---|---|---|---|
| 10 | 2.3 s | 5.1 s | 0 |
| 20 | 5.2 s | 12.4 s | 0 |
| 30 | 14.7 s | 19.4 s | 1 % |
| 50 | 17.3 y 24.5 s | 21.5 y 33.2 s | 10 y 15 % |
| 100 | 27.2 s | ninguna terminó | 33 % |

## Qué falta o falla
- **No aguanta 50 personas.** Cada guardado hace que todas las pantallas del servicio relean casi todo (unas 40 consultas), incluido el censo completo. Es la fase 3 (Base) y la 4 (Piso).
- Volver a Quirófano, y una radiografía en Android básico, no cumplen la meta (arriba). Guardar un estudio ocupa la pantalla 0.4 s en computadora, 1.5 en iPhone, 1.6 en Android medio y 5.6 en Android básico, si la persona no cierra la hoja. El aviso de prioritarios que tapaba «Deshacer» al egresar lo corrige el PR 240 (Piso).
- No se midió cuánto tarda la miniatura suelta de una radiografía. Falta probar con proveedores, colegiada y dos equipos por persona, con dos o más hospitales, en la nube y en teléfonos reales.

## Archivos y tablas que son suyos
Ninguna tabla. `scripts/rendimiento/`: los guiones para repetir todo esto; cómo correrlos, en su `LEEME.md`. Aparte existen `e2e/medicion-*.spec.ts` y `e2e/rendimiento-pantallas.spec.ts`.

## Reglas que no se ven en el código y por qué
- La prueba de carga es con 50 y 100 personas, y la final con 300 en tres hospitales (Ángel, 24-dic).
- Grave, alergias, altas, cierres, apartar lugar y folios esperan la confirmación de la base: mostrar algo no guardado sería un riesgo clínico.
- La miniatura nunca sustituye a la radiografía, y ver una se registra aparte (Ángel, 23-dic).

## Trampas conocidas
- Cómo montar, qué equipos se simulan y cómo se hace la carga: en el `LEEME.md` y en `comun.mjs`. Medir hasta que la persona ve el resultado, no hasta que acaba una animación.
- Dos guiones a la vez se quitan la sesión y mezclan sus viajes: siempre de uno en uno. La carga no incluye el servidor de Next, y todos eran médicos y residentes de un mismo servicio. Repartir las relecturas en 10 s no sirvió con 50 personas: 19.7 s para abrir y 33.6 para ponerse al día.
- No usar «13.7 a 2.1 s con 30 personas», de la primera ronda: el verificador la descartó.

## Qué usa de otros módulos y qué usan de él
Usa la app completa y los datos de demostración. Todos los módulos usan sus metas y mediciones para cerrar una fase.

## Relevo
RELEVO 26-dic-2026 (11:00 UTC)
- **En curso 1, arreglo de `guardas`:** PR 272 (`rendimiento-guardas-base`): `guardas` compara contra el `develop` de su corrida y rechaza mensajes con la marca de saltarse el CI. Lo revisa Base. Solo falló `e2e/choque-dejar-y-conservar.spec.ts:333`, que es de Acceso y ajena al cambio; ya se usó su única repetición. Al quedar en verde, un reporte corto al Project Manager; si vuelve a fallar en lo mismo, decírselo.
- **En curso 2, pedido 2026-12-26-56:** revisión corta del PR 275 (la base del 259, migraciones 1352 a 1356). Textos comparados: solo cambian la 1352 (disparador en vez de check) y la nota que conserva la 1356. Falta probarla en marcha con la app publicada hoy. Resultado al Project Manager. La app del 259 todavía no se revisa.
- **Entregadas:** 268 pasa (pedido 51); 270 pasa y sustituyó al 271, ya cerrado.
- **Siguiente PR, en local y sin subir:** rama `rendimiento-e2e-trabajadores` (sobre `develop` con el 264; hay que traerle `develop` otra vez), con cuatro commits: los `.md` que la app o una prueba leen no cuentan como puro texto; prueba para `al-arrancar.mjs`; `omitidos.ts` ya no se confunde con un `test.skip` dentro de un texto; y e2e con 3 trabajadores en el CI. Todo va en un solo PR; lo revisa Base.
- **Medición de 3 trabajadores contra 2** (parte 3 de 4, condición: 10 corridas o más sin fallas nuevas): primera vuelta, 1185 s con 2 y 930 s con 3; mismas 4 fallas en las dos, por falta de WebKit, y 1 inestable con 3. En la segunda tanda: 1201 s con 2, 899 y 956 s con 3, sin fallas nuevas; se detuvo para revisar el 275. Van 3 de 10 con 3 trabajadores. Falta ver por qué una vuelta con 3 omitió 4 pruebas más. Si el equipo se reinicia, se rehace con `playwright test --shard=3/4 --workers=2|3`, alternando.
- **En ese mismo PR:** que al cerrar un PR sin unir también se cancelen sus corridas; en el 271 el evento de cierre no arrancó nada.
- **Después, en otro PR:** dejar de cancelar las corridas de `develop`, si la espera ya se acortó.
- **Entregadas del pedido 46:** 267 pasa; 260 y 259, solo por mensaje. También 244, ya unido.
- **Orden de migraciones que di el 26-dic:** 265, 262, 266, 257, 259 y 260; staging rechaza un número menor que el último aplicado. Volver a mirarlo antes de citarlo.
- **La app se publica antes que su base (medido, 24 al 26-dic):** en 3 de 5 corridas, por 44 s, 10 y 18 min, porque las migraciones a staging esperan en la misma cola que las pruebas. Para `develop` no se construye nada: el Project Manager avisa a Ángel cuando la base ya entró.
- **Para producción (fase 17):** la app nunca debe publicarse antes que su base, con la opción que no gaste espera: unir primero la base y, ya aplicada, la app. Hacer que Vercel espere quedó descartado: puede costar y frenar otras publicaciones. Tampoco sirven limitar las máquinas del CI, otra clase de máquina ni `concurrency`.
- **Medido para la cola (146 corridas, 24 al 26-dic):** el freno es el tope de 20 máquinas a la vez; una corrida completa gastaba unos 165 min de máquina. Con el 264 (unido), las horas de la base tardan unos 6 min cada una.
- **Hallazgos menores sin corregir:** `al-arrancar.mjs` termina con error si recibe exactamente `null`; una migración con `begin;` y sin `commit;` sale en verde y no se aplica; `ficha-secciones-plegables.spec.ts:240` es inestable (Piso).
- **Cómo se resumen las sesiones:** en 0.8 × (`autoCompactWindow` − 20 mil), porque la nube trae `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=80`. La clave se lee al arrancar o reanudar; los ganchos, en vivo.
- **Trampas al revisar:** hay una sola base local: una revisión o medición a la vez, y se reinicia con las migraciones de la rama. Aquí no hay WebKit: para imitarlo, Chromium sin la animación por CSS y con el procesador frenado. Con una hoja abierta la app aplaza el refresco en vivo, y lo propio no se relee: probar con dos personas y la hoja cerrada. Un enlace nuevo de la misma persona deja sin efecto su sesión. Al detener a un ayudante mueren también los procesos que él inició, incluido Docker. La aplicación niega cancelar corridas en GitHub: no insistir.
- **Preguntas abiertas:** ninguna.
- **Primer paso:** ver el CI del 272 y terminar la revisión del 275.
