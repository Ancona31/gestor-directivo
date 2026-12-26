# Fase 2: candados entre hospitales y hora propia

Pedido 2026-12-26-17 · Base · 26-dic-2026, sobre `develop` (d27817a8). Es el plan de ese día. Ya están unidos los PR 0 (#276), 1a (#275) y 1b (#259).

**Termina cuando** hay dos hospitales en distinta hora, ninguno ve lo del otro y cada uno cambia de día a su hora.

**C** = comprobado corriéndolo en base local. **L** = leído en el código. No se probó en la base de la nube, ni con Storage y avisos en vivo reales.

## 1. Qué ya está bien
| Qué | Cómo se comprobó |
|---|---|
| Las 157 tablas tienen RLS activo y forzado; ninguna política abre a todos | C, catálogo |
| Un hospital no lee ni cambia tablas del otro, con 6 tipos de sesión: jefe, suplente, residente, médico de base, colegiada y proveedor | C, con dos hospitales |
| Los avisos en vivo y los archivos salen con la dirección de su hospital | C, con sustitutos locales |
| Rutas, descargas y enlaces públicos: el navegador no elige hospital | L |
| Sin caché compartida ni consultas al «único» hospital | C, `verificar-aislamiento` |
| Permisos, columnas, únicos y políticas tienen revisión automática | C, prueba 999 |
| 196 funciones ya usan la hora de la unidad; el censo, el tablero, el pase, Mi servicio y la mesa ya la traen | L; unas 9, C |

De la auditoría del 30-nov ya están resueltos: el enlace por persona, cerrar sesiones, la cuenta con dos fichas y las muestras en producción.

**Con hospitales solo en hora del centro no hay nada que cambie hoy.** La hora propia importa en las zonas distintas a la del centro y donde hay horario de verano.

## 2. Reglas que faltan

### Separación
1. **Todo servicio sale de la sesión**, también dentro de cada función. Una función que la app puede llamar recibe un id, no una fila de tabla ni el servicio.
2. **Un ataque generado solo:** la prueba toma del catálogo toda función que la app puede llamar y la llama con ids del otro hospital. Una función nueva entra sin que nadie la anote.
3. **Toda llave entre tablas incluye el servicio o la unidad** (hoy faltan 95), y toda clave contra repetidos, el servicio (faltan 8). La lista solo puede bajar.
4. **Toda tarea programada va servicio por servicio:** un dato malo en un hospital no detiene a los demás.
5. **Al salir una persona, la pestaña no conserva nada de su cuenta.**
6. **`verificar-aislamiento` también mira** el programa de Telegram (`worker/`) y las funciones con la clave de servicio.
7. **Pruebas de pantalla con dos hospitales:** cambiar de cuenta en la misma pestaña y abrir fichas, PDF, archivos, mesa y vale con ids del otro.

### Hora
1. **La zona es de la unidad, obligatoria y válida:** una de las zonas de México, sin valor por omisión. Con pacientes o cirugías ya no se cambia (sección 7).
2. **La base usa los ayudantes que ya existen** (`hoy_del_servicio`, `fecha_local`, `dia_de_guardia_de`). Los de zona fija se borran al final, para que nadie vuelva a usarlos.
3. **En la app, la zona es un dato que se pasa, no uno global:** el servidor atiende a varios hospitales a la vez. Al hacerla obligatoria, `npm run tipos` da la lista exacta de lo que falta.
4. **Sin viajes nuevos:** la zona llega en la misma lectura de la sesión que toda petición ya hace.
5. **La hora que alguien teclea se guarda en la zona de su hospital.** Va primero: es lo único que quedaría mal guardado y no solo mal enseñado.
6. **La guardia respeta el horario de verano:** el día del cambio dura una hora más o menos.
7. **Las tareas a hora fija** corren cada hora y atienden a cada hospital cuando le toca. Hoy solo falta `mantener_accesos`.

## 3. Qué toca cada quien
| Dueña | Separación | Hora en la base | Hora en la app |
|---|---|---|---|
| **Base** | Reglas 1 a 4, 6 y la siembra con dos hospitales | `insertar_archivo`, `avisar_alta`, la vista y el check de incapacidades, y la zona válida | `fechas.ts`, la zona en la sesión, el proveedor `useZona()` y el pie común de los PDF |
| **Piso** | 2 tareas, 7 claves, limpieza de su pestaña, pruebas de pantalla | 11 funciones de zona fija y 9 del horario de verano | 37 archivos; hasta 53 solo pasan la zona |
| **Acceso** | Salida completa de la cuenta y sus pruebas | 4 funciones, `personal_lista` y `mantener_accesos` | 15 archivos; hasta 14 la pasan |
| **Quirófano** | Unas 46 llaves (mecánico) y sus pruebas | 1 función | 4 archivos; hasta 12 la pasan |
| **Material** | 2 llaves y sus pruebas | — | 2 archivos; hasta 2 la pasan |
| **Tablero del jefe** (Quirófano, provisional) | — | — | 3 archivos; hasta 13 la pasan |

Las listas de «Hora fija» de cada módulo siguen ciertas, pero incompletas: falta el rol, el servicio, el tablero del jefe, las guardias, `Ficha.tsx:780` y `AltaPersonal.tsx:121`. Este último ya afecta hoy, después de las 18:00: no deja elegir la fecha de hoy (L).

### Cuatro puntos con dueña y PR
| Qué | Dueña | PR de la sección 4 |
|---|---|---|
| Los atajos de día («Hoy», «Ayer», «Antier») salen de la hora del servidor, no de la del celular. Vale en cualquier hospital | Piso | 0, ya pedido; va después de «completar» |
| «Antier» y «Otra hora» se guardan con la hora del hospital | Piso; Quirófano y Acceso en sus pantallas | 3, 6 y 8 |
| Hoy, Censo, la ficha y el PDF del censo enseñan la hora del hospital | Piso | 4 |
| Las 17 funciones de la base que aún usan la zona fija, entre ellas el plazo de «Deshacer egreso» | Piso, Acceso y Quirófano, cada quien las suyas; dos son de Base | 1a, 4, 6 y 8 |

**Ningún hospital con otra hora entra hasta cerrar los últimos tres.**

## 4. Orden y PR: 13
| # | PR | Dueña | ¿A la vez que la fase 1? |
|---|---|---|---|
| 0 | Atajos de día con la hora del servidor | Piso | Después de «completar» |
| 1a | Zona válida y zona en la sesión, en la base. La app anterior funciona con ella | Base | Sí |
| 1b | La zona en la app, ayudantes y `useZona()`. Solo cuando la base ya esté en el ambiente de pruebas | Base | Sí |
| 2 | Revisiones automáticas de separación y siembra con dos hospitales | Base | Sí |
| 3 | Horas tecleadas de Piso (egreso, laboratorio, salida, espera de cama) | Piso | No: son las mismas pantallas |
| 4 | «Hoy», guardia y textos de Piso; sus funciones | Piso | No |
| 5 | Tareas, claves y limpieza de la pestaña de Piso | Piso | Sí, si no toca `Ficha.tsx` |
| 6 | Hora de Acceso | Acceso | Cuando cierre su parte |
| 7 | Salida completa de la cuenta | Acceso, con Base | Sí |
| 8 | Hora de Quirófano y del tablero del jefe | Quirófano | Cuando cierre su parte |
| 9 | Llaves de Quirófano | Quirófano | Sí |
| 10 | Hora, llaves y pruebas de Material | Material | Cuando cierre su parte |
| 11 | Borrar los ayudantes viejos y prueba final con dos hospitales | Base | Va al final |

El 1a va antes que el 1b, y los dos antes que 3, 4, 6, 8 y 10. Estos cinco pueden ir a la vez entre módulos. Las migraciones se unen en orden de número: el PM los reparte al unir.

## 5. Pruebas
- Dos hospitales, centro y Tijuana, con instantes fijos: medianoche de cada uno, corte de guardia y los dos cambios de horario de verano.
- La hora tecleada en cada hospital regresa igual al leerla.
- La batería SQL con otra zona de fábrica: hoy cambian 8 de 257; 5 porque la propia prueba supone Mérida y 3 sin seguir (044, 240 y 330).
- Rendimiento mide abrir y guardar antes y después del PR 1b.

## 6. Lo que es de otra fase
- **3:** permiso y prueba del en vivo entre hospitales, con el servicio real.
- **5:** frenos de intentos por hospital y cierre de sesiones al cambiar de hospital.
- **6:** dar de alta el segundo hospital desde la app, elegir ahí su zona con el aviso de la sección 7, y recuperar a un jefe.
- **15:** que un mismo chat de Telegram sirva a dos hospitales.
- **16:** quitar «Ortopedia» de los textos fijos del censo, si algún día entra otro servicio.

## 7. Lo que decidió Ángel (26-dic-2026)
1. **El hospital nace con su propia hora y ya no se cambia.** «El hospital no cambia de ubicación.»
   - La zona se elige al dar de alta el hospital, sin valor puesto de antemano. Un aviso importante enseña qué hora es ahí en ese momento, y se confirma.
   - Se puede corregir solo mientras no haya ningún paciente ni cirugía. Después la base lo impide, para todos.
   - El bloqueo de la base lo hace Base, con el PR 2. La pantalla va con la de alta de hospitales (fase 6) y en Configuración inicial; el aviso lleva maqueta antes de construirse.
2. **Los PDF ya no dicen «hora de Mérida».** Cada uno sale con la hora de su propio hospital, sin decir de dónde es. Cada dueña lo cambia en su PR de esta fase.

El tablero del jefe sigue en Quirófano, provisional.

## 8. Cómo se regresa
El PR 1a agrega sin quitar, y cada módulo cambia por separado: quitar uno no afecta a los demás. Los ayudantes viejos se borran hasta el final. No hay fechas que reparar mientras los hospitales estén en hora del centro.
