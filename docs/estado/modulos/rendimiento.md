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
RELEVO 27-dic-2026 (09:50 UTC)
- **En curso, por orden:** (1) 333 en 4039e542, lo prueba un ayudante en `dev259` (evidencia `r333b`): dictamen a Base y al Project Manager. (2) PR de la prueba 137. (3) Corrida de noche de las 07:30 UTC: un solo reporte al Project Manager al terminar (qué falló, de quién es, si algo es de la app). (4) 339 cuando Piso mande el sha nuevo. (5) Retomar Material (`r-material/PAUSA.md`). (6) Propuesta para que dos PR en verde no se rompan juntos: ya van tres casos (295 con 296, tipos del 332, 324 con 325). (7) `gentio.mjs` antes del PR 4 de la fase 3 de Base. (8) El 66 de Base, aún no llega.
- **333, en curso (09:50 UTC):** la grave de María y Karla (también en `develop`) la corrigió Base en 2df3c761, rama `base/menor-programar-una-vez-respaldo`: 24 de 24. Código guardándose y Karla ya colocada, bien en 6344776d. Falta: una sola «Programar», abrir sin elegir, recargar, girar, «adelante», red caída, festivo en teléfono, puntos 4 a 6 y e2e. Base espera el visto bueno para subirlo al PR.
- **Completa 52079673707 (b5e9f33f):** base 357 de 357 con 4 carriles, también en las horas; Supabase, e2e 2 y 4 en verde. e2e 1 roja: `atras-al-dia:72`, de la app, media, por el 338 (Piso; arreglo en el 364). La parte 3 sigue corriendo. Al terminar, un solo reporte al Project Manager. La programada no ha salido; revisar a las 12:00 UTC.
- **364 (Piso, be34fe95), desbloquea `develop`:** leído. Va en vivo después del 333, antes del 359; guiones en `r364`.
- **362 (Piso, solo pruebas, 9bfad2ab):** leído, bien; falta correr la nueva 4 vueltas con `PW_CHROMIUM` del CI.
- **359 (Quirófano, `qx-toque-ficha`, c53fddfb):** leído, se ve bien. Probar en vivo después del 333: el toque al centro abre la ficha a 430, 360 y 390, la burbuja no tapa nada, y el renglón de lista con el nombre justo a la mitad y texto a la derecha.
- **Parte 3 de las e2e, roja en toda corrida completa:** `pase-no-cambia-de-paciente` (Piso) y `material-relectura` (Material) se cuelgan en `response().finished()`, que no termina si la lectura se cancela; la salida está en `quirofano-buscador-rapido.spec.ts:50`. `mi-servicio-celular:109` a 430 (Quirófano): la ficha no abre, puede ser de la app. Ya avisadas las tres sesiones; incluirlas en el reporte de la 52079673707.
- **357 (la prueba 137), unido.** Corrida completa lanzada a mano por encargo del Project Manager: 52079673707, sobre b5e9f33f. Mandar un solo reporte al terminar; con ella en verde se enciende Acceso. La programada nunca ha salido: su primera noche era la del 27-dic.
- **Rojas conocidas de la noche:** la 137, y `terminar-a-la-vista:47` a 1024 × 480 (Acceso: el renglón «Administrativo» queda recortado, no tapado; por confirmar). Inestables vistas: `al-instante:380`, `guardado-sin-dudas:144`. Los tipos del 332 los corrigió el 348.
- **Trampas:** la base local es una sola, así que las pruebas en vivo van una tras otra; recompilar `.next` al cambiar de sha. `pr240` puede estar en a85e4c34. Aviso diario de la corrida: 03:30 de Mérida.
- **Rojo de `develop` en 1a8fa038, entregado al Project Manager:** `1288_material_usado.sql:341` busca «1500» en un texto con uuid al azar (1 de cada 1,600 corridas). Prueba inestable de Material, ya avisada; no tiene que ver con las cuatro copias. La 822 de Acceso tiene la misma debilidad (1 de cada 5,000), también avisada.
- **Orden de Ángel, por el Project Manager (27-dic, 00:57 UTC):** el límite de uso ya no pausa ni atrasa nada; todo lo empezado o pedido se termina. Orden: 317, 303, 314, leer la corrida de las 01:30 de Mérida y después terminar y probar la rama `ci-lentas-a-la-vez`, con su PR (la revisa Base). Luego, lo que estaba en pausa: la propuesta para `develop`, la medición de Material y adaptar `gentio.mjs`. Avisar solo si algo me detiene.
- **Regla de Ángel (26-dic):** la web en teléfono se queda solo funcional; el pulido va en las apps nativas. Al revisar, lo visual o de velocidad en teléfono se anota y no detiene un PR; sí lo detiene lo que impida usarla, pierda información o actúe sobre otro paciente. El 115 se revisa completo, también en teléfono.
- **299 (4821ffd2), entregada: pasa**, con dos medias y cuatro menores de teléfono, ya con Acceso. Sin revisar: iPhone real, girar.
- **328 (f383df32), entregada: pasa.** Su trabajo de la base tardó 33 min porque GitHub se atoró 22 en descargar el código; las pruebas, 10.
- **303 (f74b3cea), segunda vuelta entregada: pasa.** Queda una media con Acceso: si imprimir falla enseguida, el aviso se va en menos de medio segundo (`acciones-de-archivo.tsx:222`). El 314 está en prueba, evidencia en `r314`.
- **317 (f02378a0), entregada: pasa**, en computadora y teléfono. Menores: la ficha abierta no dice que egresó, y la lista lo cuenta como visto. Para el otro PR de Piso (censo del jefe y modo pendientes): en Pendientes de teléfono, deslizar se salta a uno si egresan al anterior (`useCarril.ts:209`, 6 de 6).
- **322, unido:** las pruebas de la base se reparten en cuatro copias (`BD_CARRILES=4`); de 18 a 12 min. En la corrida de las 01:30, comprobar que salgan completas («N de N, carriles: 4») en `base-de-datos` y en las horas. La 825 sola tarda de 7 a 10 min; para bajar más hay que partirla.
- **316 (f4dc4444), entregada: pasa.** La prueba 1386 bajó de 900 a 99 s en GitHub; las pruebas de la base, 18 min en total. Ya está unido. La rama `ci-lentas-a-la-vez` está en GitHub, sin PR y sin probar; se ve después del límite de uso y hay que ponerla al día con `develop`.
- **314 (b65d39d5), entregada: pasa**, con cuatro menores ya con Base. El 66 de Base aún no llega.
- **340, unido.** Lo de «la mesa se recarga con atrás rápido» no está confirmado: repetir separando toques de historial.
- **Corrida completa de `develop` 52068415537 (1f2b2376):** base 354 de 354 con cuatro carriles, también en las horas. Supabase falló por los tipos que dejó el 332; ya corregido en el 348. Faltan e2e 1, 3 y 4.
- **333:** la versión eeb47d66 no pasó. Base subió 4039e542 con la grave de `develop` corregida («Programar» a María, luego a Karla: tomaba a María). Falta probarla: guiones `h333` y `g333` en `r333/specs`; insistir en red lenta, «atrás» y «adelante», confirmación que llega tarde y girar el iPad.
- **336 (7b038e84), entregada: pasa**, con una menor ya con Base (la 1488 no corre 3 de las 10 tareas programadas). El 333 y el 340 los prueba un ayudante, unidos con `develop` c32ef055; evidencia en `r333`.
- **339 (a85e4c34), vuelta completa entregada: no pasa.** Tres graves en `ModoPendientes.tsx`: (1) tras cancelar «No ahora», si otro cierra ese paso, el toque cae en otro paciente; (2) computadora con propuesta, Intro tras cancelar o fallar la red toma la de otro; (3) la mete el PR: «Hecho» sin red y otro Intro completa la 302 en vez de la 301. Media: `VigilarTarjeta.tsx:104`. `pase-en-vivo:630` no es del PR: `useCarril.ts:178-186`. Piso corrige en una subida y avisa con el sha: repetir esas cinco. Guiones y evidencia en `r339`.
- **339, segunda vuelta (fc6ca85e), entregada: no pasa.** Quedan dos graves con Piso: «Lo que sigue» en computadora (`ModoPendientes.tsx:1482`, sin guarda) y la misma persona con dos aparatos (`recienTomado` en `elegido.ts`). Con el sha nuevo, repetir solo esas dos (guiones `s2*` y `e1*` en `r339b`) y lo que cambie.
- **339 (Piso, segunda entrega del 115, a85e4c34), URGENTE y en curso:** leído. Lo prueba un ayudante en vivo en `dev259`, evidencia en `r339`; también corre 10 veces `pase-en-vivo:630`, que a Piso le falla sin causa hallada; los guiones del 317 están en `r317`. Dudas de la lectura, por probar en `ModoPendientes.tsx`:
  - `mio` queda puesto aunque se abra la hoja y se cancele: si luego otra persona cierra ese paso, Intro podría caer en el siguiente paciente.
  - `propio` queda en verdadero si el toque no cambió nada: el siguiente cambio ajeno no se detecta y el botón de otro acepta el toque.
  - `ImprimirTodas`: qué queda en pantalla al cerrar mientras prepara y volver a abrir.
  Resultado al Project Manager y a Piso, lo grave primero.
- **Medición de Material, en pausa por el 339:** cómo retomarla en `r-material/PAUSA.md`. No hay cifras del 25-dic para estas acciones: falta medir esa versión (`74d610401`, ya compilada). En 4afa679b, computadora: abrir de 0.1 a 0.44 s y guardar de 0.09 a 0.77 s, bien contra 1 s; volver a Proveedores, 0.35 contra 0.3. Por confirmar (2 veces, con mucho volumen): aplicar el Excel de un contrato 5.9 s, deshacerlo 2.8 y revisar los pedidos que cambian 2.6, casi todo en la base. Faltan pedido, Excel, teléfono y red lenta.
- **Orden de lo que sigue:** 339, 333 con 340, 336, Material, la propuesta para `develop` y `gentio.mjs`; y la corrida de las 01:30 en cuanto salga (07:30 UTC).
- **Propuesta para `develop`, idea ya pensada:** GitHub no tiene fila de unión en cuentas personales. En vez de exigir ramas al día (repetiría de 7 a 15 min por PR), al unir un PR probar los demás que estén en verde contra el `develop` nuevo, solo con tipos, guardas y `vitest related`. Falta medir cuánto tarda y comprobar que atrape el cruce 295 y 296. El PR 336 ya quita un choque común: la 1487 cuenta por grupo y no por total.
- **321 (34f8fa12), entregada: pasa**, con un menor ya avisado a Base (la colegiada abre semanas sola e impide corregir la hora de un hospital vacío).
- **115 (Piso), lo escrito o tocado cae en otro paciente.** Repetido 6 de 6 en `/hoy/pase`, computadora: egresan al paciente a media frase, el campo se quita y las letras actúan como atajos sobre otros (`alTeclear`, `PaseDeVisita.tsx`; guiones en `r267`, `nf.spec.ts`). Por lectura, ya mandado a Piso y por probar en su PR: (1) pase, hoja «Agregar pendiente» con `p={actual}`; (2) pase, «¿Para cuándo?»; (3) censo del jefe, `Censo.tsx:1376` usa `pacientes[0]`; (4) modo pendientes, `elegido` es un lugar y no un id; (5) Enter sostenido, sin `e.repeat`; (6) pase, botones fijos por lugar; (7) pase, el texto del renglón se pierde al salir el paciente. Por probar si alcanza: «No se pudo» con nota, Pendientes en iPad, listas de Hoy y «Qué vigilar». Aparte, al deslizar se salta a un paciente si el anterior cambia de lugar: va en otro PR de Piso.
- **Propuesta pedida:** cómo evitar que dos PR en verde por separado rompan `develop` sin volver a correr todo. Idea: juntar el PR con el `develop` del momento y correr tipos y `vitest related`; probarla con el cruce 295 y 296 (falla `soltar-la-clave.test.tsx`). El CI tarda unos 7 min en `verificar`, 5 en las pruebas. GitHub no ofrece fila de unión en repositorios de una cuenta personal.
- **Medición de Material, al final:** guardar y abrir en contratos, catálogo y pedido (1387) contra el 25-dic. Avisar solo si algo pasa de su meta.
- **Entregadas hoy:** 296, 293, 260 y 267, pasan y están unidos. 308 (plan de la fase 3), aceptado en 124d736b. Cuando Base lo empiece, adapto `gentio.mjs` antes de su PR 4: Realtime de verdad, dos hospitales, más clases de guardado, 5 min o más, misma semilla, reconexión de todos y una muestra con navegadores.
- **Menores del 267, ya con Base:** recarga si la red se corta justo al dar «atrás»; `/pendientes` sin red tarda unos 17 s en decir «Actualizando»; una migración con `begin;` y sin `commit;` sale en verde y no se aplica. Tras 45 s en Hoy, tocar otro módulo en teléfono lento sigue en 3.3 s.
- **La nube de pruebas** tiene plan de pago y tamaño Micro (Ángel, 26-dic). Los avisos de 50 personas caben; Micro puede ser lo que limite, y hay que decirlo en el resultado. No subir el tamaño ni nada que cueste.
- **Para la corrida de esta noche** (01:30 de Mérida; aviso a las 03:30; ya con 293, 260 y 267): si no corre, avisar al Project Manager. Ya no hay `aparte.txt`: ver el 322. A Material le fallan en su equipo 12 pruebas de navegador (`embudos-cortos:359`, `ingreso-correcciones:72`, `labs-bateria:366` y `:556`, `vigencia-listos:392`, `quirofano-cierre:341`, `quirofano-red-perdida:46`, `quirofano-solicitud-externa:172`, `:456` y `:572`); en GitHub pasaron el 26-dic (50510e3e). Si alguna sale roja, es nueva y va a su dueño.
- **Lo de abajo sobre el 62, el 267 y el 293 es historia.**
- **Pedido 70, PR 284:** unido (56fb7a56). En cada PR y al unirlo a `develop` corren solo `cambios`, `guardas`, `verificar` y, si toca SQL, `base-de-datos`. La completa, cada noche a la 01:30 de Mérida sobre `develop` o a mano. El Project Manager pidió correrla a mano (51981436983, 26-dic), repartir cada falla real a su dueño con cómo repetirla y mandarle un solo mensaje: verde, o qué falla y quién la tiene.
- **Pedido 70, corrida grande:** en verde (51981436983, 35 min) y ya avisado. Una inestable, `columnas-tipo-hospital:295`, en el issue 294: si se repite otra noche, a su dueño. Falta ver la primera corrida de noche.
- **Pedido 90, contestado:** el rojo de e91228e3 es de la prueba `1376_cama_y_egreso_seguros.sh` (folio repetido al azar); la corrige Piso. Las migraciones 1381 y 1382 llegaron a staging a las 19:30 UTC.
- **Pedido 85, contestado (fotos y PDF); espera a Ángel.** Para quien construya: el pellizco no sirve porque `[data-cuerpo-tarjeta]` (`TarjetaPaciente.tsx`) tiene `touch-pan-y`; `VisorFotos` ampliado corta la foto porque su `Panel` centra con flex y `overflow-auto`; bajar el dedo cierra también la hoja de atrás, al parecer porque el gesto sube por React. El gesto que se puede reutilizar es `EncuadreCirculo` (`_acceso/PasoFoto.tsx`). PDF: extender `VisorPDF` y dibujar solo la hoja visible y la siguiente; el worker de pdf.js se revalida cada vez (`max-age=0`).
- **Aviso diario a las 03:30 de Mérida**, ya programado: leer la corrida de la noche, cada falla real a su dueño, y al Project Manager solo si hubo rojo o si no corrió.
- **Pedido 62, PR 267:** la revisión salió «no pasa» (50b02b2c), ya entregada completa. Con «atrás» queda dato viejo en pantallas sin en vivo: `/censo/<id>/egreso` → `/hoy` → otra persona cambia la cama → esperar 3.5 s → «atrás», 3 de 3 contra 0 de 3 en `develop`. Base lo corrige y manda el commit; **volver a medir eso**, los 45 s en Hoy, el orden de guardados en `/hoy/pase` y que `al-instante:286` siga arreglada (0 de 45).
- **1344 lenta, causa hallada:** si autovacuum pasa a media prueba ve las tablas vacías y Postgres escoge un plan pésimo (1,111 s contra 12 a 15). Material corrige `app.material_solicitado_de` en su PR de pedido (1383). El **PR 293** (borrador, `ci-base-sin-limpieza`) apagaba autovacuum en la corrida rápida: salió en verde pero en 19 min contra 10, así que no se une así; se está comprobando por qué y si conviene limpiar entre pruebas.
- **Entregadas y unidas:** 259 (pedido 67) y 288 (pedido 81), las dos pasan.
- **Trampa:** no correr la suite completa de Vitest aquí mientras un ayudante mide; ensucia los tiempos.
- **`main`:** sin candado en GitHub y sin historia común con `develop`; lo primero se lo lleva el Project Manager a Ángel.
- **Entregadas también:** 272, 275 (pedido 56), ya unidos.
- **Entregadas:** 268 pasa (pedido 51); 270 pasa y sustituyó al 271, ya cerrado.
- **Medido, parte 3:** 10 vueltas con 3 trabajadores, mediana 881 s; 2 vueltas con 2, 1185 y 1201 s. Ninguna falla nueva. Aparte: a 430 px, «dic–3» se parte en dos renglones en la mesa de Quirófano, con 2 y con 3.
- **Entregadas del pedido 46:** 267 pasa; 260 y 259, solo por mensaje. También 244, ya unido.
- **Orden de migraciones que di el 26-dic:** 265, 262, 266, 257, 259 y 260; staging rechaza un número menor que el último aplicado. Volver a mirarlo antes de citarlo.
- **La app se publica antes que su base (medido, 24 al 26-dic):** en 3 de 5 corridas, por 44 s, 10 y 18 min, porque las migraciones a staging esperan en la misma cola que las pruebas. Para `develop` no se construye nada: el Project Manager avisa a Ángel cuando la base ya entró.
- **Para producción (fase 17):** la app nunca debe publicarse antes que su base, con la opción que no gaste espera: unir primero la base y, ya aplicada, la app. Hacer que Vercel espere quedó descartado: puede costar y frenar otras publicaciones. Tampoco sirven limitar las máquinas del CI, otra clase de máquina ni `concurrency`.
- **Medido para la cola (146 corridas, 24 al 26-dic):** el freno es el tope de 20 máquinas a la vez; una corrida completa gastaba unos 165 min de máquina. Con el 264 (unido), las horas de la base tardan unos 6 min cada una.
- **Hallazgos menores sin corregir:** `al-arrancar.mjs` termina con error si recibe exactamente `null`; una migración con `begin;` y sin `commit;` sale en verde y no se aplica; `ficha-secciones-plegables.spec.ts:240` es inestable (Piso).
- **Cómo se resumen las sesiones:** en 0.8 × (`autoCompactWindow` − 20 mil), porque la nube trae `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=80`. La clave se lee al arrancar o reanudar; los ganchos, en vivo.
- **Trampas al revisar:** hay una sola base local: una revisión o medición a la vez, y se reinicia con las migraciones de la rama. Aquí no hay WebKit: para imitarlo, Chromium sin la animación por CSS y con el procesador frenado. Con una hoja abierta la app aplaza el refresco en vivo, y lo propio no se relee: probar con dos personas y la hoja cerrada. Un enlace nuevo de la misma persona deja sin efecto su sesión. Al detener a un ayudante mueren también los procesos que él inició, incluido Docker. La aplicación niega cancelar corridas en GitHub: no insistir.
- **Preguntas abiertas:** ninguna.
- **Pedido en curso, PR 293 (borrador):** en el equipo de la sesión, `r1344/ab/ab.sh <nombre> on|off [limpia cada N] [analiza]` corre toda la suite SQL en un Postgres propio (puerto 5599, UTF-8). Con limpieza: 516 s, 320 de 320. Sin limpieza: más de 750 s. Corriendo desde las 19:40: `limpia` (vacuum cada 10 pruebas), `analiza` (estadísticas tras migrar) y `on2`; resultados en `r1344/ab/*.log`, se comparan con `r1344/razon.py`.
- **Cómo se decide el 293:** si `limpia` tarda lo mismo o menos que con limpieza, va en `correr_pruebas` de `scripts/bd-local.sh`, solo para la corrida rápida; se comprueba en GitHub que tarde unos 10 min o menos, se saca de borrador y se avisa a Base, que espera ese aviso para revisarlo. Si no, se cierra el 293: la causa de la 1344 la quita Material en su PR de pedido. Al Project Manager, solo el resultado.
- **Reglas de trato vigentes:** dudas con el Project Manager; no mandar avances; cada falla real se manda a su dueño; lo reservado, solo por mensaje; no cancelar ni repetir corridas; no medir mientras corre otra cosa pesada.
- **Primer paso:** leer las tres vueltas del 293; después, el 267 cuando Base mande su commit.
