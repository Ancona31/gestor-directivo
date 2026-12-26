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

## RELEVO 26-dic-2026, 18:46 UTC
- **Regla de Ángel:** para unir bastan `cambios`, `guardas`, `verificar` y, con SQL, `base-de-datos` en verde, más la revisión. Las grandes corren de noche: no esperarlas; las de navegador de lo tocado, en local.
- **Unidos:** 250, 284, 288, 290 (1367), 291 (1366) y los de antes. A los cuatro módulos ya se les avisó de `useZona`.
- **Orden del PM:** 282 (va primero) → 267 → 260 con el bloqueo de la hora → 66. No pedir cuentas ni secretos. Una falla ajena se le avisa antes de corregirla. Los números de migración los da el PM al ir a unir (libres del 1384 en adelante).
- **282** (carpeta `pasevivo`, sin subir): no pasó con Acceso ni con Piso. Corregido con una pieza común, `src/componentes/ui/useCarril.ts`, para el pase y para `pendientes/vista/Celular.tsx`: detenido, el actual es el que se ve; «Visto» no marca a otro; la espera termina al moverse con flecha o dedo; si cambia la lista, sigue en su tarjeta. Además la dirección espera 300 ms: cambiarla con `history.replaceState` mientras Next relee hacía que a veces recargara la página entera (3 de 8; con la espera, 0 de 24). Las pruebas finales corren con `rep.sh`. Falta: subir en una sola subida, cambiar el cuerpo del PR, escribir a Acceso (comprueba) y al PM. Sin probar en Safari ni en teléfono real.
- **267** (carpeta `bdtodo`, 67b61d26 más `develop`, sin subir): leí el cambio y está bien. `AlVolver.tsx` relee al volver con «atrás» las pantallas sin en vivo; `releer` hace fila si hay un envío. `e2e/atras-al-dia.spec.ts` falla 11 de 11 sin el arreglo. La de los 45 s no era de caducidad: tocar un módulo nunca visitado tarda su primera lectura; no se cambió. Falta: correr tipos, `verificar` y las de navegador del pase con el 282 encima, subir, y pasar el commit a Rendimiento y al PM.
- **260** (carpeta `f2candados`, ab1e01b4, sin subir): al día con `develop`, sin la 1485. Bloqueo de la hora en la 1490 (provisional), disparador `zona_fija`; 325 de 325. Falta: cuerpo del PR (quitar la 1485, agregar la 1490), pedir números para la 1489 y la 1490, y preguntar si las citas con la jefatura (`turnos`) cuentan para el bloqueo (hoy no). Avisar al PM: la 1487 lleva conteos exactos; después de unirla, todo PR con SQL debe traer `develop` y ajustar.
- **66** (carpeta `sinred`, con un ayudante, puerto 3560): sin red, salto de la hora del aparato y respuesta perdida en un equipo compartido. El PM agregó: con el teléfono lento y otra persona guardando sin parar, el pase a veces se recarga entero; mirar si se pierde lo escrito a medias. La causa está arriba, en el 282.
- **293, de Rendimiento:** en borrador; no revisarlo hasta que avise. Ya le mandé mis medidas.
- **Pieza de guardados repetidos (1367):** Material cambia sus llamadas y quita `material_revisar_repetido` cuando entre lo suyo. Ningún módulo se enciende hasta que el PM lo pida.
- **En mi siguiente PR:** si falta la zona, `useConsultaMedia.ts` usa la de Mérida sin avisar; cerrarlo antes de que el calendario salga en una pantalla real.
- **Después:** PR de `capas-permitidas.json` (lo revisa Rendimiento), `bd:todo` que no pase en verde una migración con `begin;` sin `commit;`, y dejar este archivo en 80 renglones.
- **Trampa:** `npm run bd:todo` tarda más de 10 minutos en este equipo: correrlo en segundo plano y comparar lo que corrió con `ls supabase/tests`.
