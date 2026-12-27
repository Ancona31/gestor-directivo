# Base · actualizado 26-dic-2026

Comprobado leyendo `develop` (98b1aea) y con dos personas a la vez en una base local con las 405 migraciones. No se abrió la app ni se corrieron sus pruebas. Lo marcado **[doc]** solo lo dicen documentos.

## Qué funciona hoy
- **Separación:** casi todas las tablas llevan unidad y servicio, y el servicio sale de la sesión. En la auditoría del 30-nov un hospital no pudo ver ni tocar lo de otro **[doc]**.
- **Bitácora** (`auditoria.cambios`): guarda qué cambió, quién y cuándo, encadenada por servicio. Cubre todas las tablas revisadas para la fase 1.
- **En vivo** (`src/lib/en-vivo`): cada cambio avisa a las pantallas del servicio, y estas releen.
- **Guardado sin respuesta** (`src/lib/navegacion/acciones.ts`): si se perdió la respuesta, lo dice y deja reintentar.
- **La pestaña es de su persona** (`src/lib/navegacion/pestana.ts`): al salir o cambiar de persona se borra lo guardado y se carga completo; al bloquearse, no. Lo que se guarde en el navegador va por `casilla()` y se anota en `llaves.ts` (de la persona o del equipo); salir es `dejarPestana()`.
- **Choque de versión:** 52 funciones lo avisan con `PT409` (1307). Nunca con `40001`: PostgREST anterior a la 16 lo repite sin fin. Lo cuida la prueba 1307.
- **Revisiones automáticas del CI:** aislamiento, capas, frontera, secretos, migraciones y guardados.

## Cómo usa la regla cada módulo
1. **Pantalla:** `const { visto, clave, trasChoque } = useVisto(abierta ? id : null, { cama })`. Manda solo lo que se toca: `{ nuevo, visto, clave: clave(nuevo) }`. Muestra: `/muestra/guardados`.
2. **`src/lib/datos`:** si la base falla, `choqueDeError(error)` (`dominio/guardado.ts`) dice qué hay, quién y cuándo; pásalo a la pantalla. Si es null, es un error común.
3. **Tarjeta:** `<ChoqueDeGuardado>`. «Poner lo mío» vuelve a guardar con `trasChoque(choque)`. «Guardar los dos» (`alJuntar`, `juntarTextos`), solo en textos.
4. **Función de la base,** con parámetros nuevos opcionales al final (`p_visto jsonb`, `p_clave uuid`) y el renglón ya apartado con `for update`:
   - `r := app.guardado_repetido(p_clave, 'cama', datos)`; si no es nulo, contesta `r`. Al final, `app.guardado_listo(p_clave, resultado)`, solo con ids.
   - Un dato: `app.revisar_guardado('piso', 'public.estancias', id, p_visto, ahora, nuevo)`; si contesta «igual», no escribas.
   - Una lista: `app.lista_protegida(…)`. Si quitar exige confirmar (alergias): `app.lista_por_confirmar(…)`.
   - El paciente egresó: `app.avisar_egreso(id)`.
   - Las cuatro son internas y toman unidad, servicio y persona de la sesión. **Antes** de llamarlas, comprueba que el renglón es de quien guarda.
5. **Deshacer** es lo mismo: lo visto es lo que la persona dejó. Regresa a lo que ese guardado reemplazó, en su lugar, y no se ofrece si ya estaba igual.
6. En el mismo PR, quita la función de `scripts/guardados-permitidos.json` y el caso de `lib/guardados_pendientes.txt`. Si no puede chocar: `comment on function … is 'guardado: solo agrega un renglón'`.
7. **Encender o apagar:** `select app.proteger_guardados(<servicio>, 'piso', true)`, solo quien opera la base. Quirófano, en todos los servicios del hospital a la vez.

## Qué falta o falla
- **Se pierden guardados** cuando dos personas cambian lo mismo, y varios «Deshacer» borran lo de otra. La regla común ya existe, apagada; falta que cada módulo la use. Plan: `docs/propuestas/fase-1-guardados.md`. Lo que hoy se pierde: `supabase/tests/lib/guardados_pendientes.txt`.
- **Rechazos falsos:** la versión es de la fila entera; cambiar la cama hace fallar «grave» y el diagnóstico.
- **Fase 2:** hora fija de Mérida en pantallas, funciones y tareas; las listas están en los documentos de cada módulo. **Fase 3:** con 50 personas no aguanta, porque cada guardado hace que todas las pantallas relean casi todo (`rendimiento.md`).
- **Solo se da de alta un hospital desde la app** y no existe la cuenta del dueño. Fase 6; manda `DECISIONES.md` (rama `mando`), no `docs/propuestas/multiunidad-auditoria-app.md`.
- **Renombrar una cama le borra su orden** en el catálogo (`P/jefatura/servicio/censo-acciones.ts:75`); reproducido en la base. Es de Piso.

## Archivos y tablas que son suyos
Reparto confirmado por el Project Manager el 24-dic. `P` = `src/app/(personal)`, `D` = `src/lib/datos`.
- **Código de Base:** `src/lib/en-vivo`, `src/lib/navegacion`, `src/lib/archivos`, `D/{errores,cookies,entorno,navegador,servidor,en-vivo,lecturas-fallidas}.ts`, `src/lib/dominio/{fechas,pistas}.ts`, `src/lib/servidor/privilegiado/cliente.ts`, `src/tipos/bd.ts`, `src/app/api/{salud,version,actividad}`, `src/lib/dominio/guardado.ts`, `src/componentes/ui/{ChoqueDeGuardado.tsx,useVisto.ts}`, `scripts/verificar-*` y `scripts/bd-*`.
- **Tablas de Base:** `proteccion_guardados`, `privado.guardados_recibidos`, `unidades`, `servicios`, `configuracion_servicio`, `configuracion_historial`, `archivos`, `notificaciones`, `mensajes_salientes`, `telegram_*`, `metas_tiempo`, `preferencias_apariencia` y los esquemas `auditoria` y `privado` (en `privado`, lo de entrada es de Acceso). Los avisos y Telegram pasan a la sesión Telegram en la fase 15; `metas_tiempo`, a Indicadores.

### Lo que los módulos habían dejado por confirmar
| Qué | Dueña | Por qué |
|---|---|---|
| Lo que cada módulo listó como suyo | Ese módulo | Se confirma tal cual, con los cambios de abajo |
| `P/_piso/MarcoPiso.tsx` y `P/_piso/datos.ts` | Base | Los usan todos los módulos. Moverlos a un lugar común, en otro pedido |
| `pacientes` y `estancias` | Piso | Casi todo lo que las cambia es suyo; los demás llaman a sus funciones |
| `altas_*`, `salidas_operado`, `manejos_conjuntos`, `protocolo_*`, `programar_*`, `entrega_vigilar`, `entregas_pedidas`, `acuses_entrega`, `cambios_de_servicio`, `estancia_*`, `prioridad_*`, `pendientes_vistos`, `pendientera_presencias`, `baterias_laboratorio`, `laboratorios_personalizados`, `labs_alterados_excepciones`, `pacientes_agregados_cambiados`, `depuraciones_censos`, `exportaciones_censos`, `vistas_de_censo`, `fotos_ocupacion`, `formatos_emitidos` | Piso | Nadie las nombró; salen de sus pantallas |
| `cirugias` y `cirugia_material_usado` | Quirófano | Nacen ahí; Material usa la nueva, `material_usado` |
| `solicitudes_material` y `P/_piso/PanelMaterial.tsx` | Material | Es el pedido, aunque se abra desde Piso |
| `P/quirofano/cierre/_cierre/MaterialTrasCerrar.tsx` | Quirófano | Es un paso del cierre |
| `proveedores_miembros`, `colegiada_miembros`, `moderadores_colegiada` | Acceso | Son personas con acceso |
| `guardias` | Piso la tabla; Acceso la pantalla de configuración | La entrega depende de ella |
| `guardia_*`, `rol_tratante`, `asignaciones_semanales`, `ausentismos`, `P/jefatura/{rol,guardias,identidad}`, `D/jefatura/{plantilla,acceso,guardias}.ts` | Acceso | Son datos de las personas |
| `P/jefatura/_componentes/{useCambios,Pregunta}.tsx`, `D/jefatura/configuracion.ts` | Base | Los usa toda la configuración |
| `P/jefatura/servicio` | Piso, salvo `TipoHospital.tsx` y `Servicio.tsx`, de Acceso | Ajustes del censo |
| `cat_diagnosticos`, `cat_procedimientos`, `cat_servicios_interconsulta` | Quirófano los dos primeros; Piso el tercero | Quien los busca y mantiene |
| `turnos`, `turnos_jornadas`, `incapacidades`, `P/jefatura/turnos` | Acceso, hasta que abra Administrativo (fase 12) | Hoy cuelgan de Jefatura |
| Tablero de Jefatura (`P/jefatura/_tablero`) | Quirófano, provisional | Hoy junta datos de todos; no se revisó a fondo |

## Reglas que no se ven en el código y por qué
- **El candado no basta.** `for update` solo pone en fila: el segundo espera y luego borra lo del primero.
- **Tener versión no es estar protegido:** hay que ver de qué fila es, si la pantalla la manda y si es la de cuando se abrió.
- **El detalle del choque lleva el valor de ahora** y queda en el registro de errores de Postgres, como los mensajes de hoy.
- **Las migraciones se unen en orden de número**, aunque se construyan a la vez: el ambiente de pruebas rechaza un número menor al último.
- **Cuenta del dueño** (Ángel, 24-dic): ve y corrige todo, un hospital a la vez; el historial dice «Admin»; al jefe no le llega aviso.

## Trampas conocidas
- Las funciones se reemplazan entre migraciones: la vigente se lee en una base migrada (`pg_get_functiondef`), no en un archivo.
- `configuracion_servicio` es una sola fila que cambian Piso, Quirófano y Acceso: su versión sube con cualquier ajuste.
- Base local en un contenedor nuevo: `service postgresql start` y ponerle a `postgres` la clave que espera `scripts/bd-local.sh`. Con `createdb -T` cada ayudante tiene su copia en segundos.

## Qué usa de otros módulos y qué usan de él
- **Usa:** la sesión y `app.contexto_acceso()` de Acceso. **Lo usan todos:** separación, en vivo, bitácora, errores y, cuando exista, la protección de guardados.

## RELEVO 27-dic-2026, 06:00 UTC
- **Límite de Ángel, levantado** (PM, 27-dic 00:57): los tokens ya no son motivo para pausar; se termina todo lo empezado o pedido. Orden: 314, 321 (espera al 305), refuerzos de pruebas. En local, solo las pruebas de lo tocado. La fase 3 sigue sin empezar. Contestar al PM solo si algo detiene.
- **Web en teléfono** (Ángel): se queda solo funcional; el pulido va en las apps nativas. Se corrige lo que impida usarla o pierda información. El botón de módulo se queda solo con su ícono.
- **Unidos:** 267, 308, 309 (pedido 88), 313 (pedido 66) y los de antes.
- **PR 314** (pedido 89, `base/direccion-sin-recargar`, b65d39d5): ya trae el 309 y el 313; en navegador, 33 de 33 junto con lo del 313. Lo revisa Rendimiento; al quedar en verde, sha al PM. Quirófano y Material ya saben que toca archivos suyos.
- **En navegador con develop hasta el 306:** 309, 66 de 66; 313, 61 de 61; 314, 34 de 34.
- **PR 321, menores** (`base/menores-de-candados`, 34f8fa12, carpeta `menores`): en verde y pasa con Rendimiento. Para el alta de un hospital: confirmar su hora antes de estrenar el quirófano, porque las semanas de la colegiada se abren solas y con una abierta la hora ya no se corrige. Entra después del 310 (1399) y del 305 (1403, Piso). Esperar el aviso del PM con el número final (hoy 1400, provisional) y entonces, una sola vez: traer `develop`, renombrar la migración y sus menciones, volver a sacar las tres funciones de una base al día si otra migración las cambió, y ajustar la 1487.
  - Medido: con los datos de la barra retrasados 6 s, lo guardado en la ficha se ve en 0.2 s; no se cambió nada. Sin medir en Configuración.
- **Refuerzos de separación, hechos** (`base/refuerzos-de-separacion`, carpeta `menores`, sale del 321; sin PR todavía): 1486 mira también lo del otro servicio y trae altas; 1487 cuenta por grupo con huella (`lib/separacion_por_grupo.sql`); `1488_tareas_en_un_servicio.sql` corre cada tarea en un solo servicio. Con contraprueba, y las que siembran con la hora actual, a 12 horas y días distintos. Al entrar el 321: unir develop, poner los renglones que dé la 1487, abrir el PR (sin migración; revisa Rendimiento).
- **Trampa:** una prueba que siembra con `now()` puede pasar solo a cierta hora. Se comprueba con un Postgres aparte bajo `libfaketimeMT` (`FAKETIME=+13h`).
- **321 (1407) y 336 (refuerzos de separación), unidos.** La 1488 avisa si una tarea programada no se corre en un solo servicio (`SIN_CORRER=3`).
  - Menor para mi siguiente PR: que la 1488 note también los filtros sobre `servicios` y de la colegiada que hoy no revisa.
- **Revisiones hechas:** 322 y 324, unidos; 351 (0736eb82, Quirófano) y 354 (cc8723a9, Acceso) pasan. 357 (Rendimiento, solo una prueba): pasa, unido.
- **PR 360 de Acceso** (e92ae0e68, pedido 120, fin de la rotación): pasa en base y sesiones; dictamen a Acceso y al PM. Ya no hay nada que hacer salvo que suba otro sha. El PM pidió (09:52) un conteo de solo lectura sobre el punto reservado, sin prisa, después del 333 y solo por mensaje; no cambiar nada. El 333 entra sin esperar turno: subirlo en cuanto Rendimiento termine.
- **314, unido.** Sus menores:
  - **PR 333, pedido 119, urgente** (`base/menor-programar-una-vez`, carpeta `direccion`): «Programar» toma siempre a la última elegida y suelta a la anterior, aunque Mi servicio ya estuviera abierto (Next conserva la pantalla armada). `MiServicioConectado` cuenta cada llegada; las dos vistas se ponen al día con ella. Prueba nueva `e2e/programar-la-ultima.spec.ts`: computadora, iPad acostado y de pie, y teléfono. Lo revisa Rendimiento; Quirófano comprueba que no cambie nada más. Avisar al PM en verde.
    - Pedido del PM (04:50): también si ya estaba abierto, y desde Solicitudes, el censo o un enlace; probar en computadora, iPad y teléfono, con «atrás» y con otra persona a la vez. Quirófano no la toca.
    - Decidido: la pantalla no se vuelve a montar (perdería avisos de guardados y el «Deshacer»); se suelta lo tomado y se cierran las hojas y preguntas de la anterior. Lo que quedó a medio preguntar no se programa. Al girar la tableta no se retoma la cancelada. Con «atrás» no se llega de nuevo (`volviendo`, en `direccion-propia.ts`).
    - **Subido: 4039e542.** Local: 4676 unitarias, 43 de 43 en navegador con la versión final y 170 de Mi servicio y Quirófano; con develop, la prueba nueva falla. CI en verde y avisado al PM. Quirófano: pasa. Falta la revisión de Rendimiento.
    - **Falla media que halló Rendimiento (27-dic 08:03), arreglada sin subir al PR:** con el código de la anterior guardándose, al llegar la respuesta se programaba (iPad de pie y teléfono). Arreglo y pruebas en `base/menor-programar-una-vez-respaldo` (**2df3c761**, con develop unido; ya avisado). Pidió esperar su dictamen completo: entonces, adelantar la rama del PR a lo último de esa rama con lo demás que halle, y avisar al PM en verde.
    - **Grave que halló Rendimiento (ya en develop), corregida en la misma rama:** Next arma la pantalla oculta con la que se dejó cargando; al verse por primera vez con otra, quedaba tomada la primera. Prueba «la primera termina de cargar ya fuera de la pantalla»: 12 de 12 fallan antes y pasan después. Falta que Rendimiento la vuelva a pasar.
    - Ajena al PR, media (Rendimiento): en iPad de pie y teléfono, mientras se guarda, «atrás» y «Solicitudes» no responden hasta que contesta. Sin tocar.
    - **333, 10:45 UTC: subido al PR en d81c8acbb** (2df3c761 más develop, archivos del PR idénticos); Rendimiento: pasa. Unido (11:03). Para después: el aviso «No quedó guardado» no dice de quién es si ya se tomó a otra, y en teléfono tapa los días; «atrás» con la primera cargando y luego «adelante» no toma a nadie; y la media de «atrás» sin responder mientras se guarda.
    - **PR 376, abierto** (3e90eacda, `base/menor-programar-afinar`, carpeta `menores`; orden del PM, 10:38): 1) en iPad de pie y teléfono se puede salir mientras se guarda (`useEnCurso` en vez de una transición de React); 2) el aviso de lo que no quedó dice de quién es y en teléfono, con alguien por colocar, sale abajo en su propio lugar; 3) «atrás» y «adelante» mientras carga dejan tomada a quien estaba (`sinAtender`). Pruebas nuevas 12 de 12; sin el arreglo fallan 10. Lo revisa Rendimiento; falta el CI. Después, en espera: la fase 3 no se empieza.
      - **27-dic 11:50, dictamen de Rendimiento por lectura (3e90eacda, CI en verde), seis puntos ciertos.** Corregidos en `base/menor-programar-afinar-respaldo` (d9236918b): mover y «Deshacer» ya no preguntan si llegó otra de «Programar», y las preguntas dicen de quién son; `sinAtender` caduca al tocar cualquier otro enlace; si el código falla con la hoja cerrada, avisa con nombre (`alFallar` en `CapturaCodigo.tsx`); un doble toque a «Deshacer» deshace uno; `useEnCurso` avisa el error en vez de tirar la pantalla; todos los avisos llevan nombre y en teléfono salen abajo mientras hay alguien por colocar, sin saltar al soltarla.
      - **Subido al PR: 9325f3397** (con `develop` unido; 213 de 213 en navegador; 7 pruebas nuevas en 4 equipos). Falta que Rendimiento corra sus guiones y el CI. El aviso que se va solo sigue arriba: abajo, a 360×640, no cabía el calendario.
      - Aceptado y por decirle: si el código choca con el que puso otra persona y la hoja ya se cerró, no hay aviso (nada se pierde: queda el de la otra). Trampa: en `menores`, no compilar con pruebas corriendo; puertos usados hasta el 4010. Revisar el 376 a las 12:37 UTC (tarea programada).
    - **Revisados el 27-dic:** 372 de Acceso (fbd60af36, solo el renglón de `funciones-concedidas`) y 374 de Quirófano (e2db475bd, `vacuum (parallel 0)`): pasan. La 1386 tiene un `vacuum analyze` en paralelo que podría fallar igual; dicho a Quirófano y al PM.
    - **376, 14:30 UTC:** CI en verde en 9325f3397. Rendimiento va a la mitad y pidió no subir todavía; sus tres primeros puntos están corregidos o contestados en `base/menor-programar-afinar-respaldo` (13eaa2836, probado: 125 de navegador). Al llegar el resto: corregir, unir `develop`, probar y subir todo junto a `base/menor-programar-afinar`.
    - **Pedido del PM, 14:51 UTC, para después del 376 (adelantado mientras Rendimiento revisa; sin PR todavía):** una ventana abierta sobre otra queda debajo al salir y volver con «atrás» (visto en Material: el pedido desde la ficha de una cirugía; tapa «Guardar material»). Corregir en la pieza común sin cambiar cómo se ve; probar también en Piso y Acceso, teléfono y computadora. Sin migración; revisa Material (mandará los pasos); avisar al PM al estar en verde.
      - Causa: al volver, cada ventana corre su efecto en el orden del código (los hijos primero) y la de abajo se abre al final. Corrección, compilada y sin probar en navegador, en `base/ventanas-al-volver` (carpeta `direccion`): `src/componentes/ui/orden-de-dialogos.ts` (`mostrarDialogo`, `olvidarTurno`), usado en `useDialogo`, `Hoja`, `EmbudoGuiado`, `TarjetaModal` y `_piso/TarjetaPaciente.tsx` (de Piso: avisarle en el PR). `CubiertaSesion` no se tocó.
      - 15:15 UTC: `e2e/ventanas-al-volver.spec.ts` lista (Mi servicio, Piso y Acceso, a 1440 y 390); en `develop` fallan Mi servicio y Piso, con el cambio pasan las seis. Material ya mandó los pasos. Falta: el resultado de las hojas vecinas (`scratchpad/e2e-ventanas.log`), poner en la prueba un texto en Observaciones y comprobar que sigue, abrir el PR y mandar el sha a Material y al PM. Un menú (`Popover`) abierto en una ventana no se cubrió.
    - **PEDIDO 2026-12-27-122 (PM, 15:12 UTC; después del 376, junto o antes que las ventanas):** todo acceso lleva una persona elegida; lo exige la base, no solo la pantalla. Siguen igual, con prueba de cada uno: nombre y PIN, enlace de Piso, el de la programación, los dos de la colegiada, QR de cirugía, proveedores y la dirección de la tele de turnos. Sin borrar tablas ni historial; si algo dependía de lo que se quita, detenerse y decirlo. Lo revisa Acceso; el número lo da el PM al estar listo. En GitHub, solo la regla, sin el caso. Mandar a Acceso, por mensaje, lo que debe confirmarse en producción (fase 17); el detalle está en mi mensaje al PM de las 11:46 UTC, punto 3. Hay que cambiar cómo siembran sesiones unas 35 pruebas SQL y `e2e/pestana-de-su-persona.spec.ts`.
      - **16:30 UTC, en construcción:** `base/acceso-con-persona` (carpeta `persona`, sale de `develop` 9f89c2499; subida). Migración provisional `1611_acceso_con_persona.sql`: regla en `privado.enlaces_acceso`, la misma en `canjear_enlace` y `estado_de_sesion`, y se retira `app.crear_enlace(uuid, ambito_acceso)` (quedan la de persona y la de Piso). Ninguna de las entradas que deben seguir usa esa tabla salvo la de Piso y la de persona: no hay que detenerse.
      - Pruebas SQL: unas 150 pasaron a la computadora del piso con `supabase/tests/lib/computadora_del_piso.sql` (`entrar_al_piso`, `entrar_alguien_al_piso`; `enlace_sin_persona` y `abrir_sin_persona`, para comprobar que no leen). Base `bd_persona`; `p122/correr.sh` corre las que se le den. Faltan por ajustar: 002, 009, 011, 012, 013, 030, 031, 040, 050, 080, 186, 252, 680, 801, 850, 880, 999, 1120, 1243, 1265, 1271, 1304, 1339, 1372, 1387, 1434; luego las `concurrencia_*.sh` (acceso, censo, clínico, doble trabajo, turnos), correr todas, una prueba 1611 nueva (dos unidades, cada entrada que sigue y contraprueba), `src/tipos/bd.ts`, `src/lib/acceso/canje.ts` (comentario), `e2e/apoyo/supabase.ts` y las de navegador que llaman `crearEnlace` (pestana-de-su-persona, acceso, capturas-marca-autoria).
      - Decir al PM: `app.fn_tomar_turno` (tableta de turnos, sin pantalla) queda sin quien la llame, porque Atención usa `app.tomar_turno`; `/elige-nombre` y `app.declarar_personal` quedan sin uso, para que Acceso los quite después; y los PR abiertos que siembren con `crear_enlace` deben usar la ayuda nueva.
      - **Ventanas:** la base local quedó al día con la 1438 y se repite la corrida de vecinas (`scratchpad/e2e-ventanas.log`, puerto 4167); la prueba ya comprueba lo escrito en Observaciones (sin confirmar en commit). Lo que falle mientras se corre SQL a la vez puede ser por lentitud: repetirlo solo.
      - Se borraron del equipo 23 carpetas de trabajo viejas, ya subidas; `alinst-sb` y `levantar.sh` siguen.
      - **27-dic, después:** ventanas es el **PR 383** (551df522b, en verde; lo revisa Material; avisado al PM). Las 5 de «Personas y acceso» en `choque-dejar-y-conservar` fallan igual en `develop`: ajenas, avisado al PM.
      - **383, unido.** **122: PR 385** (8076d1978, `base/acceso-con-persona`), con `develop` hasta el 363; enviado a Acceso con lo de la fase 17. SQL, unitarias y 132 de navegador pasan; `acceso-sin-telegram` falla a veces (2 de 16; 0 de 10 sin el cambio; paso solo de pantalla). Falta: CI en verde, avisar al PM y pedir número; al darlo, renombrar la 1611 y su prueba y traer `develop`. Si entran antes el 370, 371 o 378 de Quirófano, sus pruebas SQL usan la siembra vieja: pasarlas a `lib/computadora_del_piso.sql`. Decir al PM que `app.fn_tomar_turno`, `/elige-nombre` y `app.declarar_personal` quedan sin uso.
    - **377 de Acceso** (7940017c3): pasan sus renglones de `funciones-concedidas` y `capas-permitidas`; la 1603 la revisó Piso. 13:15 UTC: su SQL a bec5db8a5 (1436, 1603 y `cierre_de_periodo`) pasa; y la última diferencia, 5daa3c8fe (la 1603 ya es 1437, con `suple_ese_dia`), también pasa. Enviado a Acceso. **Menor mío, para el siguiente PR** (lo halló Piso): en `useCambios.tsx`, si «Deshacer» se rechaza porque ya no se puede, el aviso lo sigue ofreciendo.
    - **Punto reservado:** mandada al PM la consulta de solo lectura (sin acceso al ambiente de pruebas desde aquí); la corre Ángel y el PM pasa los números. No apagar nada hasta su sí, y nada en GitHub.
    - **Falla ajena, de Piso, avisada al PM:** las 2 de «atrás» a la cama en `atras-al-dia` fallan en `develop`; llegó con el 338 y Piso la corrige en el 364: no hacer nada.
    - Historia, 09:45 UTC: en 2df3c761, 167 de 167 en navegador (Mi servicio, Quirófano y `programar-la-ultima`; las dos fallas ajenas ya no salen con develop unido). Rendimiento: las dos graves y lo del código, bien (24 de 24 y 96 de 96); le faltan una sola «Programar», abrir sin elegir, recargar, girar, «adelante», red caída, festivo en teléfono y las de navegador. **No subir al PR hasta su visto bueno**; entonces: traer develop, adelantar `base/menor-programar-una-vez` a la de respaldo, actualizar el cuerpo del PR (código guardándose, pantalla armada oculta, pruebas nuevas) y avisar al PM en verde. Después, borrar la rama de respaldo solo si el PM lo pide.
    - Decidido: al verse por primera vez, `MiServicioConectado` solo hace caso a la barra; si no trae a nadie, no queda nadie tomado. Si la primera ya se vio tomada y se vuelve sin elegir, sigue tomada, como antes.
    - Fallas ajenas, ya en develop (avisar al PM, no corregir): `mi-servicio-cola-y-avisos` a 820 px («Indicadores» encimado con «Deshacer») y `mi-servicio-integracion`, «Teléfono 390».
    - Trampa: `networkidle` no sirve tras «atrás»: `/api/version` queda sin terminar para Playwright. Cada corrida usa el puerto dado y el siguiente.
  - **De Quirófano, no tocar** (PM): en la mesa y en Oficial la barra dice una cosa y se ve otra. **Solo anotado:** «atrás/adelante» cada 30 ms.
- **Trampa:** las pruebas de navegador corren lo compilado (`next start`): `npm run build` antes de cada una.
- **Navegador local:** la base 56322 está al día con `develop` del 27-dic, 12:40 UTC; tras un reinicio, `levantar.sh` (carpeta de trabajo) la enciende.
- **Menores de teléfono del 309, solo anotados:** con el menú de la píldora abierto, «Atrás» cambia la pantalla y el menú se queda encima; cada `refresh()` suma consultas de la barra.
- **«Marcar grave»** pierde lo escrito al ir y volver con «atrás»: ya venía; el PM lo pasa a Piso.
- **Regla de Ángel:** para unir bastan `cambios`, `guardas`, `verificar` y, con SQL, `base-de-datos` en verde, más la revisión. Las grandes corren de noche: no esperarlas; las de navegador de lo tocado, en local.
- **Fase 3:** plan unido (PR 308): `docs/propuestas/fase-3-registro-de-cambios.md`. No se construye hasta que cierren las fases 1 y 2; avisar la fecha a Rendimiento, que cambia `gentio.mjs` antes del PR 4. Los PR 5, 6 y 7 se avisan antes a Piso y Quirófano. Ángel: al quitar un acceso la pantalla se cierra en ese momento, sin dejar nada en el equipo, y lo dice en una línea. Al construir: el retraso al azar de la reconexión, 5 s como máximo. Decidido: el enlace público puede tardar 20 s. La nube de pruebas es de pago, tamaño Micro.
- **293, de Rendimiento:** unido. Falta ver la primera corrida completa de la noche.
- **Pieza de guardados repetidos (1367):** Material cambia sus llamadas y quita `material_revisar_repetido` cuando entre lo suyo. Ningún módulo se enciende hasta que el PM lo pida.
- **En mi siguiente PR:** si falta la zona, `useConsultaMedia.ts` usa la de Mérida sin avisar; cerrarlo antes de que el calendario salga en una pantalla real.
- **Después:** PR de `capas-permitidas.json` (lo revisa Rendimiento), y dejar este archivo en 80 renglones.
- **Trampa:** `npm run bd:todo` tarda más de 10 minutos en este equipo: correrlo en segundo plano y comparar lo que corrió con `ls supabase/tests`.
- **Trampa:** la base de navegador local (56322, proyecto `alinst-sb`) se comparte entre ayudantes. Se reconstruye con `p267b.sh`, solo sin pruebas en marcha: `db reset`, el rol `pruebas_e2e` y la semilla. Está en la 1394; para subirla sin reconstruir: copiar las migraciones nuevas a `alinst-sb` y `supabase migration up`.
- **Trampa:** el equipo puede reiniciarse solo: levantar `service postgresql start`, `dockerd` y `docker start` de los `*_alinst`, y esperar cerca de un minuto a que la API deje de contestar 503; las bases conservan sus datos.
