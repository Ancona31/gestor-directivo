# Decisiones de Ángel

La más nueva arriba. Solo escribe el PM. Si una cambia, no se borra: se marca «cambiada» y se enlaza la nueva. Las anteriores al 24-dic-2026 siguen en `docs/decisiones/`.

| Fecha | Decisión | A qué afecta |
|---|---|---|
| 26-dic-2026 | «la burbuja se ve bien solo que no me gusta com ose ve en la colegiada, tiene colisiones con otra parte del texto, como se podria corregir sin cambiar la estructura propia de la colegiada, el resto esta bien»: aprobada la burbuja de alergias en Quirófano (https://claude.ai/artifact/NnFCqKMTDH8JWX1HtSSQVi), menos en la colegiada, que se corrige sin cambiar su acomodo | Quirófano |
| 26-dic-2026 | «Aprobar entrega»: así queda la entrega de guardia con todas las cirugías, el aviso de la entrega atrasada con «Recibido» y «De guardias anteriores» (https://claude.ai/artifact/WwTijiKWHgxii5BsnH82mi) | Piso |
| 26-dic-2026 | «Tiene que ser algo pequeño, una burbujita pequeña donde se pueda dar clic y se pueda desplegar todo»: así van las alergias en Quirófano; la primera maqueta era «demasiado grande» y se hace otra | Quirófano |
| 26-dic-2026 | «Sí»: se quita «hora de Mérida» del pie de los PDF; cada uno sale con la hora de su propio hospital, sin decir de dónde es | Todos los módulos con PDF |
| 26-dic-2026 | «el hospital debe nacer con su propia hora desde un principio y ya no se puede cambiar. A menos que lo hagan mal desde un principio, pero pues por eso se debe poner un aviso importante para seleccionar el adecuado uso horario»: se corrige solo mientras no tenga pacientes ni cirugías | Base y Configuración inicial |
| 26-dic-2026 | «Sí, está bien, ponlo en las pantallas de quirófano también»: las alergias se ven en las cirugías del día y en el detalle, con maqueta antes | Quirófano |
| 26-dic-2026 | «Sí, está bien»: si una guardia entrega tarde, entre las 05:00 y las 07:00, quien debía recibirla ve la atrasada y la suya, y puede tocar «Recibido» en la atrasada sin que le estorbe para entregar la propia | Piso |
| 26-dic-2026 | «debe mostrar todo, a final de cuentas es una cirugía. No es como que esté limitado a un paciente. Te tiene que mostrar todo lo que se hizo pues en la guardia»: la entrega de guardia enseña todas las cirugías, también dos de un mismo paciente. El PM entiende que incluye al operado que no se interna y la cirugía que se cerró después de las 07:00 | Piso |
| 26-dic-2026 | «el jefe sí, al proveedor, pues solamente un aviso discreto, que tal cirugía se canceló. Y ya»: avisos cuando una cirugía se cancela por un egreso | Quirófano y Material |
| 26-dic-2026 | «Sí, está bien como lo dices tú»: al egresar a un programado, «Ya no se quiere operar» es alta normal con ese motivo anotado; la voluntaria es solo para quien se va contra la indicación médica | Piso |
| 26-dic-2026 | «Sí, apruebo la maqueta» del egreso de un paciente programado (https://claude.ai/artifact/CxT3FboNmbbz9UCFVkcN9s). «Está bien que cuente esa como suspendida, pero el espacio del quirófano se tiene que liberar para poder usarlo otra vez» | Piso, Quirófano y Material |
| 26-dic-2026 | «hay que hacer las pruebas rápidas de GitHub, pero hay que programar las pruebas grandes pues para la noche»: cada cambio entra a `develop` con las pruebas rápidas y la revisión de otra sesión; las largas corren solas cada noche. `main` sigue exigiendo todo en verde y su sí | Todas las sesiones |
| 26-dic-2026 | «cuando un paciente esté programado y se vaya a egresar, lance una alerta que diga, este paciente está programado para tal día, ¿cuál es el motivo del egreso?»: con las opciones alta voluntaria, defunción, ya no se quiere operar u otra causa. «Si es un error, basta con darle cancelar»; si no, el mismo flujo lleva al egreso. «Así ya no se va a tener que apartar la sala ni seguir conservando la petición de material» | Piso, Quirófano y Material |
| 26-dic-2026 | «si un paciente programado se egresa por alguna cuestión, que se quite la cirugía, pues, o sea, que se cancele la cirugía»: todo egreso, de cualquier tipo, cancela la cirugía programada, sin preguntar si se opera como externo. Cómo se protege un egreso por accidente: la de arriba | Piso, Quirófano y Material |
| 26-dic-2026 | «ahora yo tengo que estarte recordando cuando hacer cada cosa» y «no tienes porque revisar cada 30 minutos»: ninguna sesión se queda parada, y el PM no programa revisiones; las sesiones avisan al terminar | PM y todas las sesiones |
| 26-dic-2026 | «esto esta pensado para que cada sesion continue el trabajo hasta que terminemos la app para no estar creando sesiones nuevas a cada rato», «cada sesion debe preparar su relevo y hacerse auto limpieza»: una sola sesión por módulo. Al llenarse guarda su relevo, se resume y sigue; no se abre otra. Cambia los relevos por sesión nueva que proponía el PM | Todas las sesiones |
| 26-dic-2026 | «Abrir Piso nueva» (cambiada el mismo día por la de arriba y por «Archivar Piso nueva»: sigue la de siempre): relevo de Piso. La anterior termina los PR 240, 241 y 242 y no toma nada más; archivarla necesita su sí | Piso |
| 26-dic-2026 | «el resto de las sesiones deben de trabajar igual», «debe hacer que todas sus sesiones herden esa regla de no sobrecargar el contexto»: todas las sesiones, las de hoy y las nuevas, trabajan con poco contexto, como el PM (regla en `METODO.md`). Lo escribió en la sesión anterior de Rendimiento | Todas las sesiones |
| 26-dic-2026 | «Aprobar antecedentes»: alergias, enfermedades crónicas y anticoagulante se contestan en su mismo renglón, en la ficha y en Pendientes; «Ninguna» o «No» con un toque, y si sí tiene, ahí se elige cuál. Quitar una sigue pidiendo confirmar (https://claude.ai/artifact/Fmn6ZE4cNkHdENBJ2sA8yR) | Piso |
| 26-dic-2026 | «Opción A con círculo»: para completar pendientes, el círculo completa con un toque para todos, con «Deshacer»; tocar la tarjeta abre ahí mismo Completar, Foto y Asignar, y enseña las fotos ya agregadas (https://claude.ai/artifact/Fmn6ZE4cNkHdENBJ2sA8yR). Cambia el punto 3 del 3-dic: al jefe ya no le sale primero asignar | Piso |
| 26-dic-2026 | «Haz los 4 cambios y no quiero que abras una sesión de Project Manager nueva»: el PM no lee código ni maquetas ni lanza ayudantes; las sesiones le escriben solo si terminaron, se detuvieron o necesitan una decisión; no abre la lista de sesiones; su límite es 300 mil y sigue en la misma sesión. Lo dijo en la sesión anterior de Rendimiento, que hizo el cambio | PM y todas las sesiones |
| 25-dic-2026 | «Con nombre completo»: el enlace público de la programación del día enseña el nombre completo. Sin clave; no lleva NSS, edad, agregado ni diagnóstico; caduca al terminar el día y enseña la última versión liberada | Quirófano |
| 25-dic-2026 | «Franja arriba»: el botón para liberar la programación va en una franja al entrar a Quirófano, solo para moderadores (https://claude.ai/artifact/52y6N2hFPSDWMpsV8sEnv3) | Quirófano |
| 25-dic-2026 | «Confirmar y repartir»: lista de 14 correcciones. En un operado no hay protocolo prequirúrgico y solo se piden dos imágenes, la lesión antes y el control después, con «No aplica»; la foto de control cierra su pendiente; «Cómo va la guardia» cuenta de 7 a 7; foto obligatoria opcional en cualquier pendiente; evidencia desde el censo; «Imprimir todas» avanza cada solicitud; a un operado no se le pide elegir material; «sin contrato» solo en la gestión de material (cambia lo aceptado el 22-dic). Completar con menos toques, antecedentes en un toque, liberar la programación y el enlace público del día pasan antes por maqueta | Piso, Quirófano y Material |
| 25-dic-2026 | «Sí, solo el titular»: el código para vincular el Telegram de un jefe titular lo genera solo un jefe titular | Acceso y Telegram |
| 25-dic-2026 | «Archivar las cinco»: se archivan las sesiones anteriores de Piso, Quirófano, Material, Acceso y Rendimiento | Todas |
| 25-dic-2026 | «Solo el titular»: los datos de un jefe y su baja los maneja solo un jefe titular. El suplente sigue manejando médicos de base y residentes | Acceso |
| 25-dic-2026 | «Preguntar por el nuevo»: si al egresar apareció un pendiente que la persona no vio, se enseña solo ese y se pregunta si ya se resolvió. Sin pendientes nuevos, el egreso queda igual | Piso |
| 25-dic-2026 | «Pedir confirmación»: quitar una enfermedad crónica pide confirmar y enseña lo que ya hay, igual que alergias. Agregar no pide confirmar | Piso |
| 25-dic-2026 | «Aprobar maqueta»: el aviso cuando dos personas cambian lo mismo, con «Guardar los dos» en los textos (https://claude.ai/artifact/FEGn9bWNc26wvHwww2dw4i) | Todos los módulos |
| 24-dic-2026 | «Crear Base»: se abre la sesión Base y empieza la fase 1 | Base |
| 24-dic-2026 | «ya tú vas a quedar como sesión legacy. Y hay que hacer una sesión completa de rendimiento porque así se va a partir todo» (dicho en la sesión anterior de Rendimiento): se abre una sesión nueva de Rendimiento. La anterior termina lo que tiene a medias y no toma trabajo nuevo; archivarla necesita su sí | Rendimiento |
| 24-dic-2026 | «Activar y crear las tres»: el Project Manager manda en todas las sesiones y se abren sesiones nuevas de Quirófano, Material y Acceso. Las anteriores quedan abiertas y sin trabajo nuevo; archivarlas necesita su sí | Todas las sesiones |
| 24-dic-2026 | «Unir sin esperar»: el documento de estado de Piso (PR 219, solo texto) se unió con 4 de 9 pruebas en verde y 5 corriendo. Vale para ese PR; la regla general no cambia | Piso |
| 24-dic-2026 | «Crear Piso nueva»: se abre una sesión nueva de Piso para terminar el ensayo con ella. La anterior queda abierta y sin trabajo nuevo; archivarla necesita su sí | Piso |
| 24-dic-2026 | Ángel solo habla con el Project Manager. No les escribe ni les pega textos a las demás sesiones | Todas las sesiones |
| 24-dic-2026 | Tablero visual «Quién está trabajando»: solo qué sesión trabaja y en qué, en breve. Sin consumo de tokens. Para más contexto se le pregunta al Project Manager. Muestra aceptada: https://claude.ai/artifact/339WdjDdNmgkYk4KtyPVYD | Mando; se conecta después del ensayo. El PM se lo pide a Estética |
| 24-dic-2026 | Aprobado el plan de obra de 18 fases y el Método Mando Único | Todo el proyecto |
| 24-dic-2026 | Todos los módulos quedan completos antes del piloto | Orden del plan |
| 24-dic-2026 | El servicio tiene un calendario completo, donde se ponen festivos y eventos y salen los periodos vacacionales | Administrativo |
| 24-dic-2026 | Administrativo lleva las vacaciones de médicos y residentes, los conflictos con pacientes y los canales de contacto con ellos | Administrativo |
| 24-dic-2026 | Indicadores es un tablero de gráficas con los indicadores del manual metodológico; solo muestra lo que concentra toda la app | Indicadores |
| 24-dic-2026 | El repositorio de GitHub sigue público, con esta carpeta incluida | Todo el proyecto |
| 24-dic-2026 | iPhone y Android los hace una sola sesión, con Expo | Apps nativas |
| 24-dic-2026 | Primero se termina la aplicación; las apps nativas van después | Orden del plan |
| 24-dic-2026 | El piloto son tres hospitales, todos servicios de Ortopedia, con posibles horas distintas. Entra uno y luego los otros dos | Base, Producción |
| 24-dic-2026 | El dueño puede mirar y corregir todo, incluidos datos de pacientes | Base, Acceso |
| 24-dic-2026 | Al jefe no le llega ningún aviso cuando entra el dueño. Las entradas, los motivos y el detalle solo los ve el dueño | Base, Acceso |
| 24-dic-2026 | Si el dueño cambia algo, el historial dice «Admin» | Todos los módulos |
| 24-dic-2026 | Quien trabaja en dos hospitales, médico o proveedor, tiene accesos separados | Acceso, Material |
| 24-dic-2026 | La dirección de internet definitiva se compra antes del piloto y es una sola para todos | Acceso, Producción |
| 24-dic-2026 | Las pantallas se actualizan en silencio, sin avisar lo que hizo otra persona | Todos los módulos |
| 24-dic-2026 | El celular y la computadora de una misma persona no pueden quedar distintos | Todos los módulos |
| 24-dic-2026 | La prueba de varias personas a la vez se hace con 50 y 100 | Rendimiento |
| 23-dic-2026 | El objetivo de rendimiento es que la app se sienta instantánea. Incluye fotos, documentos y archivos | Todos los módulos y todas las fases |
| 17-dic-2026 | El conector MCP no se construye hasta terminar la app | Orden del plan |
