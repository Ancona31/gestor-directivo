# Fase 3: registro de cambios, grupos por hospital y reconexión

Base · 26-dic-2026, sobre `develop` (58f6b8ac). Es un plan: no se ha construido nada.

**Termina cuando** ningún cambio se pierde ni llega a otro hospital, y un guardado ya no obliga a todas las pantallas a releer casi todo.

**C** = comprobado en una base local (migración 1386). **L** = leído en el código. **D** = lo dice la documentación oficial. `P/` = `src/app/(personal)/` · `D/` = `src/lib/datos/` · `V/` = `src/lib/en-vivo/`.

## 1. Cómo funciona hoy
1. **La base avisa.** Un disparador manda «algo cambió» con ids, sin datos del paciente: `app.en_vivo_enviar` al servicio (0690) y `app.quirofano_enviar` al hospital (0851). Avisan 83 de las 158 tablas (C).
2. **La pantalla oye** uno o dos canales (`V/conexion.ts:223,233`), junta los avisos 400 ms (`V/rafaga.ts:13`) y espera a que nadie esté escribiendo (`V/al-dia.ts:134`).
3. **Relee la página entera:** `router.refresh()` (`P/_piso/useEnVivo.ts:165-168`) o `releerPantalla` (`P/quirofano/_mi-servicio/enVivo.ts:60`).
4. **La huella cubre los huecos:** un resumen de todo lo del servicio, leído antes que los datos (`P/_piso/datos.ts:40`). Se compara al conectar, al volver a la pestaña y, sin canal, cada 6 s. `app.en_vivo_version()` hace unas 50 consultas y `app.quirofano_version()` más de 30 (C). Dice **si** algo cambió, no **qué**.

**Por qué no aguanta 50 personas.** El aviso dice qué paciente cambió, pero eso solo ahorra partes de la ficha: la página se relee completa. Son unas 40 consultas por pantalla, con el censo entero ([rendimiento.md](../estado/modulos/rendimiento.md)). Además preguntan por su cuenta: Asignados y Series con cada aviso (`P/_piso/Asignados.tsx:208`, `Series.tsx:414`), Prioritarios cada 25 s (`Prioritarios.tsx:626`), Modo pendientes cada 8 s (`P/pendientes/ModoPendientes.tsx:68`) y Quirófano, para saber si ese paciente le toca (`V/filtro-quirofano.ts`).

### Dónde se puede perder un aviso
| Caso | Hoy |
|---|---|
| Canal caído | Cubierto con la huella, salvo en la configuración de Quirófano: al reconectar no relee (`P/quirofano/configuracion/_configuracion/en-vivo.ts:65`) |
| **El canal parece vivo y un aviso no llega** | **Se pierde** hasta el siguiente aviso o hasta volver a la pestaña: con canal no se compara nunca (`V/al-dia.ts:302`) |
| **La comparación falla justo al conectar** | **Se pierde** igual: no se repite (`V/al-dia.ts:247`, `325`) |
| La base no pudo mandar el aviso | Queda una advertencia en su registro y el guardado sigue. Pasa si no existe la partición del día, que solo crea alguien al conectarse (D, [1]) |
| Pestaña dormida | Cubierto al volver, menos en la configuración de Quirófano si el aviso llegó mientras dormía el canal |
| Cambio entre la lectura y la suscripción | Cubierto: la huella se lee antes que los datos |
| **Tablas que se enseñan y no avisan** | Suspensiones, préstamos de sala, material usado, renglones y opciones del pedido, personal, guardias y rol, ausencias, accesos, contratos y catálogos de material (C) |
| **Paciente que ve la colegiada** | Sus datos, laboratorios y pendientes solo avisan al servicio. Quien entra a la colegiada con PIN oye solo al hospital |
| Orden de confirmación | Hoy no afecta: la huella mira cómo está todo. **Un registro numerado sí tendría este problema** (abajo) |

**El problema del orden.** Ana empieza a guardar y toma el número 10; Beto toma el 11 y termina antes. Quien pregunta «¿qué hay después del 9?» recibe el 11 y se queda ahí: el 10 aparece después y nadie lo pide. El orden invertido se reprodujo con dos conexiones (C).

## 2. Diseño recomendado
**Una libreta en la base que se escribe en el mismo guardado, y una pregunta: «¿qué cambió desde la última vez que leí?».** El aviso solo sirve para preguntar pronto. Si se pierde, la libreta lo tiene.

### Qué guarda la libreta
`privado.registro_cambios`, con RLS activo y forzado y sin política: la app solo entra por funciones.

| Columna | Qué es |
|---|---|
| `unidad_id`, `servicio_id` | Obligatorios, con llave compuesta a `servicios`. Salen del renglón que cambió |
| `alcance`, `empresa_id` | `servicio`, `hospital`, `empresa` o `persona`; la empresa, solo en ese caso. Lo de una persona (su acceso, sus avisos) solo lo oye ella, y es el sujeto |
| `clase` | `paciente`, `pendiente`, `pase`, `estudio`, `cirugia`, `operado`, `sala`, `junta`, `guardia`, `material`, `catalogo_material`, `persona`, `acceso`, `ajuste`, `atencion`, `aviso`, `asignado`, `serie`, `tarea`, `tratante` |
| `sujeto`, `dia` | El id que cambió (internamiento, programación, sala, pedido o persona) y su día quirúrgico, si tiene |
| `tx`, `creado_en` | Número de transacción (`xid8`) y hora. Quién lo hizo va solo en el aviso |

- **Nunca guarda** nombre, cama, diagnóstico, material, texto, qué campo cambió ni su valor. El aviso lleva lo mismo o menos.
- Un renglón por transacción, clase y sujeto, aunque cambien diez tablas. Lo garantiza una llave única que incluye `tx`, así que dos guardados distintos no se esperan entre sí. En 0590 se probó un contador por servicio y hubo bloqueos: aquí no hay contador.
- **Si el sujeto es el servicio,** cambió algo de esa clase sin decir de quién: se relee toda la clase. La pregunta y el aviso lo dicen sin `sujeto`. Así van las listas cortas (guardias, ajustes, junta).
- **Lo que arrastra:** un paciente anota su cirugía para el hospital; una cirugía, a su paciente y el pedido que ve cada empresa. Un pendiente o un estudio no cruzan: ninguna lectura de todo el hospital los usa.
- **Si no se puede anotar, el guardado falla.** Es lo que permite prometer que nada se pierde. Por eso el disparador solo inserta, sin leer ni bloquear nada más, salvo la búsqueda de cirugía de la tabla de grupos. El **aviso** sí puede fallar sin afectar.

### El cursor
- El cursor es la **foto** de la base al leer (`pg_current_snapshot()`): qué transacciones ya habían terminado y cuáles seguían abiertas.
- «Lo que cambió desde X» son los renglones que se ven ahora y no se veían en X: `not pg_visible_in_snapshot(tx, X)`, buscando desde la transacción abierta más vieja de X. Con dos conexiones, la foto tomada en medio dio a Beto por visto y a Ana no; al confirmar Ana, ya se ve (C). Se probó la regla, sin libreta. PostgreSQL documenta esas funciones y que el número es el de la transacción principal ([2]).
- **Se toma antes de leer los datos**, como hoy la huella: de más puede haber una lectura; de menos, nunca.
- El aviso trae su `tx`. La pantalla mira si su cursor ya lo incluye: si sí (lo propio, casi siempre), no hace nada; si no, y le importa, relee y lo pintado trae el cursor nuevo. Reemplaza la lógica de «aviso propio» y sus esperas.
- Al restaurar un respaldo los números pueden regresar: la libreta lleva una **época**. Si no coincide, o el cursor es del futuro, lectura completa. Restaurar debe cambiar la época; queda como paso de la fase 17.

### Grupos
Los decide la base con la sesión, en `app.temas_de_la_sesion()`. El navegador nunca elige.

| Quién | Oye y puede preguntar por |
|---|---|
| Jefe, suplente, médico, residente | Su **servicio**, y el **hospital** en lo que cruza servicios |
| Hospital, ¿qué cruza? | Salas, horarios, festivos, programación, urgencias, junta, préstamos y programación oficial. También «cambió esta cirugía» cuando cambia un paciente con cirugía viva: va el id de la cirugía, no el del internamiento |
| Colegiada y moderador | Solo el **hospital** |
| Quien entra con PIN | Lo de su papel. Con la sesión bloqueada no pregunta nada; al desbloquear, compara |
| Proveedor | Solo su **empresa** en ese servicio. Si a un pedido le cambian la empresa, avisa a la de antes y a la nueva, a cada una por separado |
| Enlace público | Sin canal ni libreta: sigue preguntando cada 20 s con su enlace (`src/app/(publico)/dia/[token]/Vigente.tsx:10`) |
| Dueño (fase 6) | El hospital en que está; al cambiar suelta el anterior |

Además, cada quien oye lo de su **persona**: su acceso y sus avisos. Una conexión por pestaña con dos o tres canales; hoy Quirófano abre dos conexiones. Un aviso por transacción y grupo, con hasta 50 cambios; si son más, dice «relee». Sale al confirmar, desde la libreta y no desde las tablas clínicas, donde un disparador diferido ya estorbó (0590).

### Al perder el acceso
- La libreta y los datos revisan la sesión en **cada** pregunta. Sin permiso contestan «sin acceso», la pantalla suelta el cursor y los canales, y pasa a la revisión de sesión que ya existe (`src/lib/navegacion/sesion-cerrada.ts`).
- Quitar un acceso, dar de baja, cambiar su ficha o recuperar su cuenta anota la clase `acceso` solo para esa persona (y para su servicio, por la lista de equipos): su pantalla pregunta al momento, se cierra ahí mismo, borra de ese equipo lo escrito y lo de los pacientes, y dice en una línea «Tu acceso terminó». Las pantallas las hace Acceso en la fase 5.
- El aviso nunca lleva datos ni autoriza nada: solo dice «pregunta». El permiso se revisa siempre en la pregunta ([3]).

### Reconexión
Se pregunta «¿qué cambió desde X?» al conectar, al volver a la pestaña o a la red, al desbloquear y **cada 60 s aunque el canal parezca vivo** (cada 6 s sin canal, como hoy). La de 60 s y la de reconexión llevan un retraso al azar: si vuelve la red del hospital, las pantallas no preguntan ni releen todas a la vez. Los prioritarios dejan de preguntar cada 25 s: salen de la libreta. Si la pregunta falla, se repite; el cursor solo avanza cuando los datos nuevos ya se pintaron.

Contesta con lectura completa si X es más viejo que lo guardado, de otra época o de otra persona o servicio, o si hay más de 200 cambios.

Va por `GET /api/lecturas/cambiosDesde` y no por una acción: Next manda las acciones de una en una y detendrían a las demás. No cuenta como actividad, así que no impide el bloqueo.

### Retención, interruptor y convivencia
- **Se guarda un día.** Limpia una tarea por hora, servicio por servicio, como `limpiar_guardados_recibidos`. Anota el número más alto que borró: un cursor anterior recibe lectura completa.
- **Interruptor por módulo y servicio** (`privado.lectura_por_cambios`), igual que `proteccion_guardados`: apagado, la pantalla oye y relee como hoy. Quirófano, en todos los servicios del hospital a la vez.
- **Freno de emergencia:** `app.pausar_registro(servicio)` deja de anotar y regresa ese servicio completo a la lectura de hoy; al reanudar, todos empiezan con lectura completa. Pausar y reanudar cambian la **época**: así se enteran las pantallas ya abiertas, en su siguiente pregunta. Sirve si anotar llegara a estorbar un guardado.
- **Lo viejo sigue** hasta la fase 10: los disparadores, los dos canales y las huellas no se tocan. Cada pantalla oye lo viejo o lo nuevo, nunca ambos.

### Costo por guardado
| Dónde | Hoy | Con esto |
|---|---|---|
| Al guardar | Un aviso por paciente | Más un renglón chico por clase y un aviso; mientras convivan, también el viejo. **Por medir**; cero viajes nuevos |
| A quien no le importa | Huella y unas 40 consultas | Nada: lo sabe por el aviso |
| A quien sí | Huella y unas 40 consultas | La lectura de lo suyo: el aviso ya dice qué cambió, así que no pregunta antes |
| Entregas de Realtime | Una por aviso y por pantalla conectada | Una por guardado, grupo y pantalla |

**Cuánto puede costar de más cada guardado, y cuándo se detiene.** En una tabla de juguete local, con la máquina ocupada, anotar un renglón sumó unos 0.03 ms de mediana (de 0.054 a 0.077–0.086 ms) y hasta 0.3 ms en 95 de cada 100. No incluye el aviso ni buscar la cirugía, y no es la nube: solo dice que cabe. Por eso se mide de verdad en el PR 1, antes de anotar en todas las tablas:
- **Qué se mide:** alergias, cama, egreso, mover cirugía y pedido de material, con el disparador de ensayo **completo**: búsqueda de cirugía, llave única y aviso al confirmar. Una persona, y luego 20 guardando a la vez en el mismo servicio.
- **Cómo:** alternando con y sin disparador en la misma corrida, al menos 200 guardados por caso, y con la libreta ya llena de un día de renglones.
- **Límite, por guardado completo en la base:** 5 ms más de mediana, o 10 ms más en 95 de cada 100. Y ninguna espera entre dos guardados distintos.
- **Guardados que tocan muchas filas** (egreso con muchos pendientes, importar el Excel de material, liberar la programación): no más de 10 % del total. Por eso el disparador es por instrucción y no por fila.
- **Si se pasa, se detiene ahí:** el PR 2 no empieza, se corrige el diseño y se vuelve a medir. Al cerrar el 2 y el 3 se repite con el mismo límite.

El límite de Realtime es de 100 mensajes por segundo en el plan gratuito y 2,500 en Pro; al pasarse, desconecta (D, [4]). Con 50 pantallas, dos avisos en el mismo segundo ya llegan a 100. El ambiente de pruebas tiene plan de pago, tamaño Micro.

### Alternativas descartadas
- **Número consecutivo:** pierde cambios (arriba).
- **Consecutivo con candado, o que espera a las transacciones abiertas:** forma en fila los guardados y ya causó bloqueos (0590), o una lenta detiene a todos.
- **Usar `auditoria.cambios`:** 18 tablas no pasan por ella (C), guarda valores del paciente, crece sin límite y al cambiar una fila no dice de qué internamiento es.
- **Repetición de Realtime (`replay`):** hasta 100 mensajes y 72 horas (D, [1]), pero no trae lo que la base no pudo mandar. Tampoco garantiza la entrega.
- **`postgres_changes` o `broadcast_changes`:** mandan la fila completa, con datos del paciente.

## 3. Piezas de Base
El número de cada migración lo da el PM al unir. Los PR 5 y 6 esperan a que se unan `base/bd-todo-falla` y `base/sin-red-no-pierde`: tocan `useEnVivo.ts` y ahí nace `releer`.

| # | PR | Migración | Archivos | Prueba |
|---|---|---|---|---|
| 1 | Libreta, pregunta y medición | Sí | `privado.registro_cambios`, su época y límite, `app.cambios_desde(cursor)`, limpieza, freno. Sin disparadores todavía | Dos conexiones que confirman al revés, y también con punto de regreso; cursor viejo, inventado y de otra época. **Medir el costo** con un disparador de ensayo que solo existe en la prueba: si pasa el límite de la sección 2, no sigue |
| 2 | Anotar cada cambio | Sí | Disparadores `anotar_*` en cada tabla, por instrucción y con una función por forma de llegar al sujeto, con su clase. Incluye borrar y cambiar de servicio o de día (anota lo de antes y lo de ahora) | Toda tabla de `public` anota o declara por qué no; una nueva sin declarar pone el CI en rojo. Guardar, antes y después |
| 3 | Grupos y avisos | Sí | `app.temas_de_la_sesion()`, política de `realtime.messages`, aviso al confirmar, `lectura_por_cambios` | Cada papel contra los temas de los cuatro servicios, en SQL y con Realtime de verdad |
| 4 | Cursor en la app | No | `D/cambios.ts`, `V/{cursor,desde,conexion}.ts` y dos lecturas en `src/lib/servidor/lecturas-aparte.ts` | Unitarias: aviso repetido, perdido, en desorden y pregunta que falla |
| 5 | El marco pregunta una vez | No | `P/_piso/{MarcoPiso,datos,useEnVivo,EnVivo}` y, con permiso de Piso, `Asignados`, `Series`, `Prioritarios`, `ModoPendientes`. Cada pantalla declara qué clases le importan | Con interruptor apagado, las pruebas en vivo de hoy pasan sin cambios; encendido, un cambio ajeno no pide nada |
| 6 | Quirófano oye lo mismo | Sí, `app.huella_de_quirofano()` | `P/quirofano/_mi-servicio/enVivo.ts`, `useDatosMs.ts`, `_configuracion/en-vivo.ts`, con permiso de Quirófano | `quirofano-en-vivo-*` y configuración con corte de red |
| 7 | Ensayo: Censo por paciente | Sí | Lectura del censo para una lista de internamientos y pieza común para cambiar solo esos renglones (`porPaciente` en `useEnVivo.ts`; lo del censo, en `D/censo/renglones.ts`). `D/censo/lectura.ts`, con permiso de Piso | Después de 500 cambios al azar, lo armado por partes es igual a la lectura completa |
| 8 | Medición y guía | Sí: a la empresa no se le dice quién lo hizo | `scripts/rendimiento/carga`, con Rendimiento; «Registro de cambios: cómo lo usa cada módulo» en `base.md` | Sección 5 |

**Por qué el ensayo va en esta fase.** Los PR 1 a 6 quitan lecturas a quien no le importa el cambio. Pero un pendiente sí les importa a Censo, Hoy, Pase y Pendientes, y sin el 7 las cuatro volverían a leer el censo entero. El 7 prueba la pieza con una pantalla; la fase 4 la lleva a las demás.

## 4. Reparto por módulo
«Página» = se relee la página completa. Las clases salen de las tablas que usa cada lectura, seguidas dentro de las funciones de la base.

| Pantalla o lectura | Qué le importa | Qué relee hoy | Qué debería releer | Dueña | Fase |
|---|---|---|---|---|---|
| Censo (`P/censo`) | paciente, pendiente, estudio, guardia, ajuste; persona en nombres | Página: censo (10 lecturas y Quirófano), egresos, vista, estilo, asignados | Los renglones de esos pacientes; egresos solo si alguien egresó o regresó | Base (ensayo), Piso | 3, 4 |
| Resumen de piso (`P/hoy`) | Lo del censo, y pase; persona por la guardia (ausencias) | Página: 8 lecturas, entre ellas censo, pase y antiguos | El paciente y los conteos; guardia aparte | Piso | 4 |
| Pase de visita (`P/hoy/pase`) | paciente, pendiente, pase, estudio, material, guardia, ajuste | Página: censo, pase, novedades y asignados | La tarjeta de ese paciente | Piso | 4 |
| Pendientes de hoy, modo pendientes y más antiguos (`P/pendientes`, `P/hoy/pendientes`) | pendiente, paciente, estudio, guardia, ajuste | Página, más la pregunta de cada 8 s | Los pendientes de ese paciente; el latido solo dice quién está | Piso | 4 |
| Ficha, sus 6 partes (`D/censo/ficha.ts`) | De ese paciente: paciente, pendiente, estudio, pase; sin depender de la pantalla donde se abre | Todas las partes abiertas si cambió él; todas si el aviso no dice quién | Solo la parte de esa clase | Piso | 4 |
| Asignados y series (marco) | pendiente, paciente; asignados, también estudio | Su lista con cada aviso | Su lista, solo con esas clases | Base, con Piso | 3 |
| Prioritarios (marco) | pendiente, guardia, paciente, estudio, y el reloj | Una huella cada 25 s | Igual: la alerta de cada hora y la entrega que vence cambian con el reloj | Base, con Piso | 3 |
| Entrega y entregas (`P/hoy/entrega`, `entregas`) | guardia, pendiente, paciente | No oyen | La entrega; lo que se escribe no se mueve | Piso | 4 |
| Tablero del jefe (`P/jefatura`) | Casi todo, y persona, guardia, acceso | Página: unas 20 lecturas | El bloque de esa clase | Quirófano (provisional) | 7 |
| Mi servicio (`P/quirofano`), computadora y teléfono | cirugia, sala, junta, material, guardia, ajuste y atencion; paciente, pendiente y estudio de quien sale en ella; persona, por quiénes operan | Página; en teléfono, semana, cola y avisos | El día y la sala, o la cola, o los avisos | Quirófano | 7 |
| Solicitudes y mis solicitudes | cirugia, estudio | No oyen | Esa solicitud | Quirófano | 7 |
| Cierre, urgencia y solicitar | cirugia, material | No oyen | Nada mientras se escribe; el choque lo dice la fase 1 | Quirófano | 7 |
| Mesa y tablero de la colegiada | cirugia, operado, sala, junta, material, guardia, persona, ajuste y aviso; paciente, pendiente y estudio de quien sale en ella (las personas de la colegiada van en junta) | Página: semana, bandeja, cola, avisos, compromisos | El día y la sala, o la parte de la junta | Quirófano | 8 |
| Programación oficial | cirugia, operado, sala, junta; paciente de quien sale en ella | Página | Ese día | Quirófano | 8 |
| Encabezado de la junta (`EncabezadoCiclo.tsx`) | junta, cirugia, sala | Su estado con cada aviso del hospital | Su estado, solo con `junta` | Quirófano | 8 |
| Enlace público del día | Programación liberada | Una huella cada 20 s | Igual | Quirófano | 8 |
| Configuración de Quirófano | sala, junta, cirugia, operado, ajuste | Página o su lectura con cada aviso del hospital | Su apartado | Quirófano | 8 |
| Pedido y material usado (`P/_material`, `PanelMaterial.tsx`) | material, y cirugia si cambia el día | Con la página; material usado no avisa | Ese pedido | Material | 9 |
| Proveedor (`P/proveedor`) | material de su empresa, y cirugia de sus pedidos | Página, solo al volver a la app (`VistaProveedor.tsx:44`) | Ese pedido, sin impedir el bloqueo | Material | 9 |
| Configuración de material | catalogo_material | No oye | La empresa, el sistema o la clave | Material | 9 |
| Personas, accesos, guardias, rol, identidad y turnos | persona, acceso, guardia, ajuste | No oyen | Esa persona o esa lista | Acceso | 5 |
| Toda pantalla abierta, al quitar el acceso | acceso, de quien mira | Lo que diga la revisión de sesión | Se cierra al momento, borra lo de ese equipo y dice que su acceso terminó | Acceso | 5 |
| Ajustes del piso (camas, laboratorios, alertas, impresos) | ajuste | No oyen | Su apartado | Piso | 4 |

Retirar los disparadores, canales y huellas de antes es de Base, en la fase 10.

Las clases de cada pantalla del piso están en `src/lib/en-vivo/por-cambios.ts`. Lo de una cirugía o de un pedido de material también se anota como `paciente`, con su internamiento; si la cirugía no tiene, sin decir de quién. El material usado solo se anota como `material`: del piso lo miran el pase y el tablero del jefe.

`cirugia`, `operado`, `sala` y `junta` se anotan para todo el hospital: ninguna pantalla del piso las mira, para no releerse por lo que mueve otro servicio. El nombre de una persona va a su servicio como `persona` y, porque Quirófano lo enseña, al hospital como `junta`; ahí van también las personas de la colegiada.

**`operado`** dice que cambió el paciente de una cirugía (su cama, su nombre, su estado) y no la cirugía. Lo oyen las pantallas que enseñan pacientes de otros servicios. Mi servicio no se relee con él: de los suyos ya se entera por `paciente`. Su franja «Liberar la de mañana», que sí enseña a los de todo el hospital, lo oye y se lee sola.

**Una pantalla de Quirófano lee por la libreta si están encendidos «quirofano» y «piso»** en el servicio de quien mira (`app.huella_de_quirofano`). Entonces la relee solo ella, también por lo de sus pacientes, y el marco del piso no la repite; él sigue poniendo al día la ficha. Con uno solo encendido, Quirófano sigue como antes. La prueba 1557 sigue las funciones de cada lectura y falla si una pantalla lee una tabla cuyos cambios no oiría.

**`tarea`** es un pendiente que Quirófano no enseña: una curación, un código, una nota (`app.clase_del_pendiente`, 1569). El piso lo oye igual que `pendiente`; Quirófano no se relee con él. La lista dice lo que con certeza no enseña, así que un tipo nuevo lo despierta. La prueba 1569 lee todo Quirófano antes y después de abrir y cerrar cada uno, y falla si algo cambia o si otra de sus lecturas empieza a mirar pendientes.

**El piso se pone al día por paciente, también cuando alguien entra, sale o regresa.** Si todo lo que cambió es de unos cuantos pacientes, cada pantalla lee solo esos renglones y lo demás suyo (`lecturas-aparte.ts`) y los junta con los que tenía; quién está y en qué orden lo dice la base (`orden`), y los contadores y las camas compartidas salen de la misma función que usa la lectura completa. De quien salió queda anotado cuándo: si regresa, su renglón de antes no vale. Lo que egresa hoy llega en esa misma lectura.

**`tratante`** (1581) dice por qué internamiento se movió el turno del rol de tratantes. Antes se anotaba como `guardia`, de todo el servicio, y cada ingreso hacía releer a todos. La oyen las pantallas que enseñan al tratante: las del piso y la mesa.

**`guardia` y el aviso del jefe se leen sin la lista de pacientes.** Ningún renglón del piso depende de la guardia salvo los prioritarios del jefe (lo comprueba la prueba 1581), que llegan completos en cada lectura y se ponen en todos los renglones. El aviso sale de ahí (`_piso/avisos-del-jefe.ts`); «Enterado» no se anota: lo halla el sondeo de 25 s, que pide esa misma lectura.

**Se relee la página** si cambió un ajuste del servicio o una persona (Censo y Resumen de piso), si cambió material (pase), si algo no dice de qué paciente es, si cambiaron más de ocho a la vez, si la página tiene más de cinco minutos, si empezó otro día de la bitácora o si falta el renglón de alguien que está. Leer unos renglones no mueve el cursor de la página, porque no traen lo demás; entre un renglón suelto y la página gana el que se leyó después.

**Lo asignado a quien mira y las series** acompañan a toda pantalla del piso. Solo se vuelven a leer si cambió un paciente que está en su lista o si algo entra o vuelve a ella, que se anota aparte: `asignado` (solo para esa persona) y `serie` (1556). Al abrir se leen sin pedir otro cursor: van después que la página, así que traen al menos lo mismo.

**Lo que cambia con el reloj** (medianoche, vencimientos, plazos) no escribe nada, así que no está en la libreta: cada pantalla conserva su reloj, como `RelojDelHospital.tsx`. Las tareas programadas que sí escriben, avisan solas.

## 5. Cómo se comprueba
- **SQL, dos hospitales con dos servicios cada uno:** cada tabla se cambia en uno; los otros tres no reciben nada, salvo lo de hospital en su vecino del mismo hospital. Con cada papel, incluido sin sesión. Un proveedor no recibe nada de otra empresa.
- **Sin datos del paciente:** se siembra un texto único en cada campo y se busca en la libreta y en los avisos; no debe aparecer.
- **Dos conexiones a la vez:** confirmar al revés, deshacer, transacción larga, limpieza mientras se pregunta y 100 guardados a la vez sin bloqueos.
- **Navegador, dos personas:** cortar solo el canal, cortar la red, dormir la pestaña, tirar un aviso a propósito con el canal vivo, fallar la pregunta, volver a los dos días, restaurar otra época, perder el acceso, y entrar con PIN y bloquear. Al final lo que se ve es igual a recargar.
- **Interruptor:** cada caso, encendido y apagado.
- **Carga** (`gentio.mjs`, lo cambia Rendimiento antes del PR 4): hoy repite lecturas grabadas de un solo servicio, el aviso es instantáneo y solo guarda pendientes. Falta:
  - Que pregunte por cambios, con dos hospitales, y que cada pantalla declare sus clases.
  - Conexiones reales de Realtime: cuántos avisos llegan, cuántos se pierden y con qué retraso.
  - Guardar también cama, egreso, cirugía y material.
  - Corridas de 5 minutos o más, con la misma semilla antes y después: en 45 s con 50 personas hay unos 7 guardados.
  - Una muestra con navegadores reales, porque la pregunta pasa por Next, y un modo en que todos se reconectan a la vez.

| Medida | Hoy (24-dic, [rendimiento.md](../estado/modulos/rendimiento.md)) | Meta para cerrar la fase 3 |
|---|---|---|
| Consultas por guardado, pantalla ajena al cambio | Unas 40 | 0 |
| Consultas por guardado, Censo | Unas 40 | 3 o menos (meta propuesta) |
| Ver lo de otro, 50 personas, **todas en Censo** | Sin medir así | 95 de cada 100 en 2 s |
| Ver lo de otro, 50 personas, mezcla de pantallas | 21.5 y 33.2 s | Se anota; nunca peor que el 24-dic |
| Abrir, 50 personas | 17.3 y 24.5 s | 1 s; si falta por otras pantallas, se anota para la fase 4 |
| Peticiones con error, 50 personas, todas en Censo | Sin medir así (mezcla: 10 y 15 %) | Ninguna |
| Peticiones con error, 100 personas | 33 % | Se anota; se resuelve en las fases 4 y 17 |
| Guardar, una persona y 50 a la vez | Una: la tabla de guardados de ese documento. 50: sin medir | Dentro del límite de la sección 2 |
| No perder nada | Sin medir | Tras 500 cambios, con cortes y avisos tirados a propósito, toda pantalla es igual a recargar en 70 s o menos |

**Ojo:** sin que nadie guarde, abrir con 100 personas ya tarda 5.9 s. Eso no lo arregla esta fase: es de las lecturas de cada pantalla, desde la 4, y del tamaño de la base, en la 17.

## 6. Riesgos
| Riesgo | Qué se hace |
|---|---|
| Un error al anotar tumba guardados | Disparador mínimo, probado en todas las tablas, y el freno |
| Una clase mal puesta: la pantalla no se entera | La prueba compara las tablas que usa cada lectura contra lo que la pantalla declara; ante la duda, se relee |
| Armar el censo por partes da algo distinto | Se compara con la lectura completa en pruebas y, durante el ensayo, una muestra en el ambiente de pruebas |
| Dos refrescos a la vez recargan la página (ya pasó en Quirófano) | Una sola pieza decide cuándo se relee |

### Decidido por Ángel (26-dic)
1. **Al quitarle el acceso a alguien, su pantalla se cierra en ese momento,** aunque pierda lo que no había guardado. En ese equipo no queda nada de lo escrito ni de los pacientes, y una línea le dice que su acceso terminó, para que no crea que la app falló.
2. El enlace público de la programación puede tardar hasta 20 segundos en enseñar un cambio.

**Decide Base:** un día de retención, 60 s de revisión, 200 cambios y 50 por aviso: se ajustan con la medición. Una libreta para todos, no una por módulo; la clase es una lista corta y cambiarla lleva migración.

**Archivos de otros módulos:** los PR 5, 6 y 7 tocan archivos de Piso y Quirófano. A cada dueña se le avisa antes de empezar, y el PR entra cuando ella no tenga abierto otro que los toque.

**No se empieza** hasta que estén cerradas las fases 1 y 2. A Rendimiento se le avisa la fecha, para tener lista la carga antes del PR 4.

**Sin comprobar.** Nada se construyó, y solo se midió la tabla de juguete de la sección 2. Falta ver el costo real de anotar, el comportamiento en la nube, en teléfonos reales y en Safari, y cuánto dura ahí el token de la sesión. La documentación de Realtime que se leyó no promete que todo aviso llegue ni su orden; el diseño no depende de eso.

[1]: https://supabase.com/docs/guides/realtime/broadcast
[2]: https://www.postgresql.org/docs/17/functions-info.html
[3]: https://supabase.com/docs/guides/realtime/authorization
[4]: https://supabase.com/docs/guides/realtime/limits
