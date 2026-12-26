# Fase 1: proteger los guardados que pierden información

Pedido 2026-12-24-10 · Base · 24-dic-2026, sobre `develop` (98b1aea). **Al 25-dic están construidas las piezas de Base, apagadas (§3); falta que cada módulo las use.**
Maqueta aprobada por Ángel el 25-dic-2026: https://claude.ai/artifact/FEGn9bWNc26wvHwww2dw4i

## 1. Qué se encontró
- **La pérdida es real y está en todos los módulos.** De la lista señalada, solo tres están protegidos: el pedido de material y la marca a mano, que rechazan de más, y la excepción de sala. Los códigos de cirugía conservan al primero, pero le dicen al segundo que sí guardó.
- **Hay tres causas:**
  1. La pantalla manda la lista o el formulario entero y la base lo pone encima (alergias, cola, vigencias, columnas).
  2. La versión existe y no sirve: no se manda, es de otra fila (cirujano, sangre y notas) o la pantalla la renueva sola mientras se escribe (sistemas, juegos, empresa, precio).
  3. «Deshacer» regresa lo viejo sin mirar si alguien ya lo cambió.
- **Exigir la versión en todo no es la solución.** La versión es de la fila entera: hoy, cambiar la cama hace fallar «grave» y el diagnóstico. También pasa en configuración, médicos, residentes, salas y contratos.
- **La señal de choque actual es peligrosa.** 52 funciones usan el código `40001`. PostgREST anterior a la 16 lo toma como falla pasajera y repite el guardado sin fin ([Supabase](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions)). Coincide con el «Guardando…» sin fin que anotó Material. Falta saber qué versión tiene el ambiente de pruebas.

**Cómo se comprobó.** **R** = reproducido en base local con dos personas distintas, con el permiso real de la app y los datos que manda la pantalla. **L** = leído en el código. No se probó desde el navegador. Casi todos son guardados seguidos con una pantalla vieja; a la vez de verdad se probaron alergias, cama, horario de salas, crear guardias y respuesta del proveedor.

### Alergias, reproducida con dos sesiones a la vez
| Paso | Queda |
|---|---|
| Ana guarda «Penicilina» y, a la vez, Beto guarda «Látex» | Solo «Látex» |
| Ana guarda «Penicilina»; Beto, con la hoja abierta desde antes, toca «Sin alergias conocidas» | «Sin alergias conocidas» |

A los dos se les dice «Anotado». La hoja abre vacía y no enseña lo que ya hay (`_piso/HojaPregunta.tsx`). La bitácora sí conserva los dos cambios, con persona y hora. El ingreso ya suma alergias (`fn_ingresar_paciente`); la falla es de `fn_contestar_antecedente`.

## 2. Cada guardado
`P/` = `src/app/(personal)/` · `D/` = `src/lib/datos/` · ✱ = no estaba en la lista · «DH» = su «Deshacer» también pisa.

### Piso
| Guardado | Dónde | Cómo se repite | |
|---|---|---|---|
| Alergias | `P/_piso/HojaPregunta.tsx:23` → `fn_contestar_antecedente` | Arriba | R |
| Crónicas y anticoagulante | Igual | Ana: diabetes y apixabán. Beto: hipertensión y «no toma». Queda lo de Beto | R |
| Cama. DH | `EmbudosSalida.tsx:798` → `fn_cambiar_cama` | Ven 301. Ana 302, Beto 303: queda 303. Ana deshace: 301 | R |
| Estado. DH | `EmbudosSalida.tsx:500` → `fn_cambiar_estado` | Ana «Empeoró»; Beto «Alta demorada»: queda en alta demorada | R |
| Gravedad desde la salida | `EmbudosSalida.tsx:317` → `fn_marcar_grave` | «Choque séptico» pasa a «Sangrado» | R |
| Diferir el alta ✱. DH | `DarDeAlta.tsx:451` → `fn_deshacer_diferir_alta` | Ana difiere; Beto lo marca grave; Ana deshace: **deja de estar grave** | R |
| Qué vigilar | `VigilarTarjeta.tsx:78` → `fn_guardar_vigilar` | Ana: Sangrado y «Hb a las 12». Beto toca Dolor: solo Dolor | R |
| Fecha de alta. DH | `DarDeAlta.tsx:123` → `fn_cambiar_fecha_alta` | +3 y luego +5. Ana deshace: +1 | R |
| Espera de cama | `EsperaCama.tsx:133` → `fn_espera_cama` | Ana: Recuperación. Beto solo anota «Pasillo 3»: vuelve a Urgencias | R |
| Egreso con «ya se resolvieron» ✱ | `EmbudosSalida.tsx:387` → `fn_egresar_censo` | Beto agrega un pendiente; Ana egresa: **se cierra sin que ella lo viera** | R |
| ¿Requiere cirugía? ✱ | `EmbudosSalida.tsx:1108` → `fn_responder_cirugia` | Ana sí, con material; Beto no: sin protocolo, con material | R |
| Traslado ✱ y cambio de servicio ✱. DH | `EmbudosSalida.tsx:866` | Al deshacer se borra lo que puso otra persona | R |
| Salida del operado ✱ | `D/censo/salidas.ts` `guardarSalidaCaso` | Repetirla la duplica; hasta 5 pasos sueltos | R |
| Cirugía mayor | `D/censo/ingreso-completo.ts:317` → `fn_marcar_cirugia_mayor` | Pisa lo que puso el cierre | R |
| Tratante (jefe) ✱. DH; asignar pendiente ✱; frecuencia de una serie ✱ | `Ficha.tsx:2319`; `CicloPendiente.tsx:686`; `Series.tsx:633` | Queda el último, sin aviso | L |
| Nota al marcar prioritario ✱ | `prioridad_marcar` | La segunda nota se tira y contesta que sí | L |
| Unidades de destino. DH; columnas. DH; impreso. DH | `CensoServicio.tsx:138`; `PanelColumnas.tsx:31,138`; `EstiloImpreso.tsx:29` | A agrega H2, B agrega H3: se pierde H2 | R; orden de columnas, L |
| Demás ajustes del piso ✱. DH | `P/jefatura/servicio/*` → `fn_configurar_*` | Queda el último | Cuota, R; resto, L |

Rechazan de más ✱: grave desde la ficha (R) y corregir diagnóstico (R). Al rechazarse, el diagnóstico escrito se borra (L, `CorregirDiagnostico.tsx:72`).

### Quirófano
| Guardado | Dónde | Cómo se repite | |
|---|---|---|---|
| Cirujano, sangre y notas ✱ | `DatosFichaMs.tsx:279` → `fn_ms_datos` | Ana pone cirujano y nota; Beto, sangre: **sin cirujano ni nota** | R |
| Mover ✱. DH; desprogramar ✱ y ordenar ✱. DH | `MiServicio.tsx:607` → `fn_ms_mover` y otras | Beto la pasa al día siguiente; Ana deshace: vuelve al inicio | R; las otras dos, L |
| Códigos de cirugía | `D/quirofano/programar.ts:236` → `fn_completar_codigo` | Gana el primero, pero al segundo se le dice que sí se guardó | R |
| Anestesiólogo; procedencia | `ProgramacionOficial.tsx:160,378` | Queda el último | R |
| Orden de la cola | `MiServicio.tsx:838` → `fn_ordenar_cola` | Ana sube la 3; Beto, que veía 1-2-3, sube la 2: se pierde lo de Ana | R |
| Excepción de sala | `CerrarPorFecha.tsx:48` | **Protegida**; si ya estaba cerrada, el motivo se tira sin aviso | R |
| Servicios del hospital. DH | `ServiciosHospital.tsx:220` → `fn_elegir_servicios_hospital` | El recién agregado se quita | R |
| Vigencias de consulta externa | `Vigencias.tsx:33` → `fn_configurar_vigencias_externa` | Ana sube preoperatoria; Beto, laboratorios: se pierde lo de Ana | R |
| Horarios ✱, reglas ✱, nombre de la sala ✱ (DH) | `SalasYHorario.tsx:158,246`; `SalaMesa.tsx:128,591` | Ana cambia el matutino; Beto, el vespertino: vuelve el matutino | R |
| Deshacer de días ✱ y de servicios de la sala ✱ | `SalaMesa.tsx:179,226` | Reabre lo que cerró otro | R |
| Compromiso cumplido o no ✱; donadores ✱ | `PasoJuntaPasada.tsx:81`; `RequisitosCirugia.tsx:91` | Queda el último | R |
| Nombre en la colegiada ✱ | `PanelPersonas.tsx:136` → `fn_guardar_persona_colegiada` | La versión es de otra tabla | R |
| Foto del acta ✱; cambiar el enlace público ✱ | `EnlaceYActas.tsx:71,310` | Queda el último | L |

Rechazan de más ✱: días de la sala, cargo contra correo, icono contra siglas y hora de la junta (R); pendiente de la colegiada (L).

### Material
| Guardado | Dónde | Cómo se repite | |
|---|---|---|---|
| Respuesta sí o no; «No requiere» ✱ | `D/censo/operaciones.ts:1653`; `D/material/pedido.ts:202` | Ana sí, Beto no: queda «no», con el pendiente de Ana abierto | R |
| Pedido simple y por opciones; marca a mano | `D/material/pedido.ts:159,254` | **Protegidos**, pero rechazan de más: la versión sube con cada respuesta del proveedor | R |
| Respuesta del proveedor ✱ | `D/material/proveedor.ts:99` → `fn_responder_material` | Una dice «no tengo»; su compañera, «tengo todo»: **queda confirmado** | R |
| Sistemas ✱ y juegos ✱ | `Sistemas.tsx:126`; `EditorJuego.tsx:71` | El segundo «Guardar» borra la pieza de otro | R en base; pantalla, L |
| Empresa ✱ y precio ✱ | `FichaEmpresa.tsx:133`; `GrupoDelContrato.tsx:459` | El precio vuelve a 100 con solo pasar por el campo | R en base; pantalla, L |
| Equivalencia ✱. DH; ligar persona ✱ | `D/material/claves.ts:116`; `D/material/contratos.ts:80` | Queda el último | R |
| Extensión del contrato ✱ | `D/material/contratos.ts:472` | Repetirla suma el dinero dos veces | R |

Rechazan de más ✱: material usado, nombre corto, datos del contrato y mover claves (R).

### Acceso, personas y configuración general
| Guardado | Dónde | Cómo se repite | |
|---|---|---|---|
| Orden del rol. DH | `Rol.tsx:68` → `fn_ordenar_rol` | A agrega a Cuatro; B sube a Dos: **Cuatro sale del rol** | R |
| Días del médico. DH | `D/jefatura/plantilla.ts:255` | A agrega viernes; B, martes: se pierde viernes. Son 3 pasos sueltos | R |
| Datos de colegiada | `Moderacion.tsx:528` → `fn_cambiar_datos_colegiada` | Vuelve el nombre mal escrito | R |
| Datos de proveedor | `fn_cambiar_datos_proveedor` | Solo se pierde en el mismo campo | R |
| Identidad. DH; formatos. DH | `Identidad.tsx:69`; `CatalogosFormatos.tsx:58` | A pone un renglón; B, otro: se borra el de A | R |
| Guardia de un residente ✱, rotante y fin ✱, orden de guardias ✱ | `FichaPersona.tsx:256,269`; `Guardias.tsx:193` | Queda el último; una guardia nueva puede quedar fuera de la rotación | R |
| Tipo de hospital ✱ | `TipoHospital.tsx:45` | Borra el umbral de espera de cama y deshacer no lo regresa | R |
| Suplencias ✱, altas sin matrícula ✱, turno fuera de cupo ✱ | `D/jefatura/acceso.ts:92`; `fn_alta_*`; `fn_turno_jefe` | Repetir por mala señal duplica | R; turno, L |

Rechazan de más ✱: nombre, matrícula, grado, camas censables y horario de la jefatura (R); baja y reactivar (L, con dos pasos sueltos). **Ya protegidos:** ausencias, solicitudes de acceso, códigos y equipos (L).

## 3. La regla común: «esto es lo que vi»
La pantalla manda lo **nuevo** y lo **visto al abrir**, solo de los datos que toca. La base, con el renglón apartado, compara dato por dato:

| Lo que hay ahora | Qué hace |
|---|---|
| Es lo que la persona vio | Guarda |
| Es lo mismo que quiere poner | Contesta «guardado», sin escribir otra vez |
| Es otra cosa | No guarda nada de esa operación y dice qué hay, quién y cuándo |

- **Datos distintos** no se comparan entre sí: cama y diagnóstico se guardan los dos.
- **Listas** (servicios, columnas, destinos, días): la base saca qué se agregó y qué se quitó, y lo aplica a la lista de ahora. No chocan. **El orden** es un solo dato: si otro lo movió, choca.
- **Alergias:** agregar suma. Quitar una o poner «sin alergias» siempre pide confirmar, y la confirmación lleva la lista que se vio; si cambió, se pregunta otra vez. La hoja abre con lo ya anotado. Crónicas, igual (Ángel, 25-dic).
- **Elegir «Poner lo mío»** vuelve a guardar con lo que se acaba de enseñar como «visto». Si alguien cambió otra vez, se vuelve a decir.
- **Deshacer** usa la misma regla: lo visto es lo que la persona dejó. Regresa a lo que ese guardado reemplazó (no a lo que había al abrir), en su mismo lugar si es una lista con orden, y no se ofrece si ya estaba igual. Su prueba: deshacer sin nadie más deja todo como estaba, y deshacer después de «Poner lo mío» regresa lo de la otra persona.
- **Mala señal:** cada guardado lleva una clave que nace en la pantalla. Si ya se recibió, la base regresa la misma respuesta. Las funciones que ya tienen clave conservan la suya.
- **Egreso:** la base contesta quién lo egresó y a qué hora; lo escrito queda visible, solo lectura, con «Copiar».
- **Varios pasos:** una sola función de la base por operación. Van a unirse: salida del operado, ¿requiere cirugía?, estado sin operarse, traslado, «Liberar y usar», completar ingreso, protocolo con material, días del médico, baja y reactivar, TSH y deshacer servicios de la sala.
- **Quién y cuándo** sale de la bitácora: ya registra todas las tablas de la sección 2 que se revisaron. Un solo ayudante da el nombre, para que en la fase 6 el dueño salga como «Admin».

### Piezas que hace Base
| Pieza | Qué es |
|---|---|
| `app.revisar_guardado(...)` | Compara, busca quién y cuándo, y avisa con el código `PT409`, que PostgREST no repite |
| `privado.guardados_recibidos` | Claves recibidas, con unidad y servicio. Guarda ids, no datos del paciente. Una tarea la limpia a los 7 días, servicio por servicio |
| `public.proteccion_guardados` | El interruptor: unidad, servicio, módulo y encendido |
| `src/lib/dominio/guardado.ts` y `useVisto` | Congela lo visto al abrir. Las funciones nuevas solo aceptan un «visto» hecho ahí, así nadie manda por error lo que se refrescó solo |
| `src/componentes/ui/ChoqueDeGuardado.tsx` | La tarjeta de la maqueta, una para todos |
| `scripts/verificar-guardados.mjs` y su prueba SQL | Bloquea en el CI toda función o escritura directa nueva que no pase por la regla ni declare por qué no la necesita. Lo de hoy queda en una lista que solo puede bajar, como `verificar-capas` |

### Cuánto cuesta
- **Viajes nuevos a la base: ninguno.** Lo visto y la clave van en el mismo viaje. «Completar ingreso» se ahorra la lectura previa y las operaciones de varios pasos bajan a un viaje.
- **Dentro del viaje:** una lectura del interruptor, una comparación y un renglón de clave. Solo si hay choque, una búsqueda en la bitácora: 0.06 ms con 1,686 renglones; falta medirla con una bitácora grande.
- Abrir no cambia. Rendimiento mide guardar y abrir antes y después de cada entrega; si algo queda más lento, no se cierra.

## 4. Qué toca cada sesión
Un archivo o función tiene una sola dueña; las demás solo la llaman. Lo nuevo entra como parámetro opcional al final, para que quien aún no cambia siga igual.

| Sesión | Archivos | Funciones |
|---|---|---|
| **Base** (1307–1309) | Las piezas de arriba, `D/errores.ts`, `dominio/pistas.ts`, `D/jefatura/configuracion.ts`, `P/jefatura/_componentes/{useCambios,Pregunta}.tsx` | `revisar_guardado` y cambiar `40001` por `PT409` en las 52 funciones, sin tocar nada más de ellas. Va primero |
| **Piso** (1312–1316) | `P/_piso` (menos `PanelMaterial.tsx`), `src/componentes/censo`, `P/censo`, `D/censo`, `P/jefatura/servicio` (menos `TipoHospital.tsx` y `Servicio.tsx`) | Las de la tabla de Piso, incluida cirugía mayor, y `fn_configurar_*` del piso |
| **Quirófano** (1317–1320) | `src/componentes/quirofano`, `P/quirofano`, `D/quirofano`, `src/lib/servidor/quirofano` | Las de su tabla. En `fn_guardar_persona_colegiada` llama a la de Acceso |
| **Material** (1321–1323) | `P/{_material,configuracion/material,proveedor}`, `src/componentes/material`, `D/material`, `P/_piso/PanelMaterial.tsx` | Las de su tabla y `fn_contestar_material`, que Piso llama |
| **Acceso** (1310, 1311 y 1324–1326) | `P/configuracion/personas`, `P/jefatura/{accesos,plantilla,residentes,rol,guardias,identidad,turnos}`, `P/jefatura/servicio/{TipoHospital,Servicio}.tsx`, `D/jefatura/{plantilla,acceso,guardias}.ts` | Las de su tabla y `fn_cambiar_datos_proveedor`, que Material llama |

`src/tipos/bd.ts` se genera solo: lo regenera quien se une, ya con `develop` al día.

## 5. Orden
1. **Saber qué PostgREST tiene el ambiente de pruebas** y medir el punto de partida.
2. **Base:** cambio de `40001`, piezas, interruptor apagado y revisión automática.
3. **Piso, alergias sola.** Es el ensayo: se prueba, se mide y se enciende antes de seguir.
4. **Lo que toca una decisión clínica:** cirujano, sangre y notas; deshacer un alta diferida; estado y gravedad; egreso con pendientes no vistos; respuesta del proveedor; material sí o no.
5. **Lo demás de cada módulo.** Se construye a la vez, pero **se une por número de migración**: Piso, Quirófano, Material, Acceso. El ambiente de pruebas rechaza un número menor al último, así que las 4 de los otros módulos no pueden adelantarse a las de Piso: si hace falta, el PM reparte los números al unir.
6. **Cierre:** se quita el camino viejo de cada función y lo visto pasa a ser obligatorio.

## 6. Pruebas
- **Base:** por cada guardado, dos conexiones a la vez: mismo dato, datos distintos, tercera persona, repetir con la misma clave, deshacer después de otro y egreso a la mitad. Siempre con dos hospitales: el vecino no ve ni toca nada, tampoco en «quién».
- **Fallar a la mitad:** en las operaciones unidas se provoca un error y no debe quedar nada guardado.
- **Pantalla:** dos navegadores; lo escrito sigue ahí después del choque; que el en vivo refresque no cambia lo visto; teléfono y computadora.
- **Interruptor:** la misma batería, apagado, da lo de hoy.
- **Revisión automática:** una función de ejemplo sin la regla debe poner el CI en rojo.
- **Termina cuando** los R de este documento, repetidos con sus mismos pasos, ya no pierden nada y un revisor lo confirma.

## 7. Cómo se regresa
- **Al momento:** se apaga el interruptor del módulo en ese servicio, sin publicar otra versión. La base vuelve a guardar como hoy. La clave contra repetidos se queda.
- **Por módulo:** cada uno va en su PR; quitarlo no afecta a los demás.
- **Datos:** no se borra ni se transforma nada. Las tablas nuevas pueden quedarse sin uso.
- **No regresa con el interruptor:** el cambio de `40001` a `PT409`. Si falla, va una migración que lo devuelve.
- Quién lo mueve: por ahora, Base a petición del PM; en la fase 6, la consola del dueño.

## 8. Lo que se decidió
1. **Maqueta**: aprobada el 25-dic, con «Guardar los dos» en los textos.
2. **Crónicas** (Ángel, 25-dic): quitar una pide confirmar y enseña lo que ya hay, igual que alergias. Agregar no pide confirmar.
3. **Pendiente nuevo al egresar** (Ángel, 25-dic): se enseña solo el que la persona no vio y se pregunta si ya se resolvió. Sin pendientes nuevos, el egreso queda igual.
4. **Alcance**: los de poco efecto van al final, pero la fase no se cierra con ninguno abierto (PM, 24-dic).
