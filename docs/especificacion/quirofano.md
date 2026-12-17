# Especificación de Quirófano (índice y plan de construcción)

**Estado: aprobado por Ángel para construir (11-dic-2026):** «construir de jalón todos los pasos del
módulo de quirófano, lo que tenemos decidido», empezando por lo que no pise a Acceso. Este documento
manda sobre `quirurgico.md` (v2 del 1-dic, superada) y sobre las propuestas de `docs/propuestas/`
anteriores al 8-dic.

## Documentos que mandan

| Tema | Especificación | Origen (palabras de Ángel) | Maqueta aprobada |
|---|---|---|---|
| Tablero del servicio, colas, programar, mover, solicitud de consulta externa, material en la programación | `quirofano-servicio.md` | `origen/programacion-del-servicio.md` | `docs/maquetas/quirofano-servicio.html` |
| Publicar, hoja del día, hojas quirúrgicas con QR, cierre, causas, urgencias, festivos | `quirofano-dia.md` | `origen/dia-de-quirofano.md` | `docs/maquetas/quirofano-dia-y-hojas.html` |
| Modo colegiado, salas y turnos, personas, servicios, acta, enlace público | `quirofano-colegiada.md` | `origen/colegiada.md` | `docs/maquetas/quirofano-colegiada.html` |
| Solicitud de material y página del proveedor | `quirofano-servicio.md` («Material de osteosíntesis») | `origen/proveedor-de-material.md` | `quirofano-material.html` (boceto), `quirofano-proveedor.html` |
| Reglas de protocolo y «Programado» | — | `origen/fallas-de-fondo-6-dic.md` | — |
| Lo dicho en planeación (27-nov) | — | `origen/quirurgico.md` | — |

Catálogo de material, sistemas, partidas, proveedores y precios: lo planea la sesión «Argus ·
Material de osteosíntesis» (rama `material`). Avisos por Telegram y correo: sesión «Argus ·
Telegram». Entrada, grupos y PIN: Acceso (en `develop` desde el 10-dic).

## Etapas

1. **Salas, turnos y festivos** — salas del hospital (agregar, renombrar, quitar), turnos y
   preparación de sala, qué turnos opera cada sala, sala fija o de varios servicios, semana tipo y
   excepciones, catálogo de servicios del hospital, festivos.
2. **Tablero del servicio y programar** — colas (Piso, Consulta externa, Suspendidas) con orden y
   filtros, tablero Día / Semana / Mes, programar (duración al programar), mover al instante, nada se
   encima (en la base), solicitud de consulta externa (protocolo con fechas y vigencias,
   incapacidad), catálogos CIE-10 y CIE-9 completos, «Programado» con día, turno y hora en Piso.
3. **Día de quirófano** — publicar, hoja del día, hojas quirúrgicas con QR, cierre (QR o a mano),
   suspender y cancelar con causas oficiales, urgencias con su paquete, sin cierre registrado.
4. **Colegiada** — tablero global, ciclo semanal automático, panel del moderador, compromisos, acta,
   solicitudes de cambio, personas, enlace público.
5. **Material y proveedor** — solicitud con hasta tres opciones, estados, página del proveedor;
   catálogo según cierre la sesión de Material.

Después: agenda del servicio con ausencias y guardias, estadística por cirujano, informes.

## Reglas de obra

- Rama de integración `quirofano`; migraciones **0850 en adelante**. No se sube a `develop` hasta que
  las correcciones de Acceso (0822+) estén en `develop`: staging rechaza un número menor después de
  uno mayor.
- Etapas 1 a 3 no dependen de lo que Acceso corrige; 4 y 5 usan sus grupos (colegiada, proveedor) y
  se prueban en staging cuando Acceso termine.
- Pantallas y funciones de Piso no se tocan sin coordinarlo con Ángel: buscador del censo con CIE
  completo (etapa 2), paso al censo del paciente de externa que se interna (etapa 3, falta
  diseñar), vale de material por el panel nuevo (etapa 5).
- Plan técnico: `docs/propuestas/quirofano-plan-tecnico.md`.

## Decisiones sueltas

- Hb de control: se pide sola solo si el sangrado pasa de 100 ml. Urgencia de madrugada: cuenta en la
  guardia que empezó el día anterior a las 07:00. Laboratorios de urgencia con renglones en blanco;
  banco de sangre con tabla de cruce; sin sangre, paquete de dos hojas (Ángel, 11-dic).
- Hoja quirúrgica sin recuadro de «Anotaciones en quirófano» (Ángel, 11-dic).
- **Decisiones del 11-dic sobre las dudas del plan técnico** (mandan sobre sus recomendaciones):
  - El ajuste del buscador de diagnósticos para el catálogo completo lo hace Quirófano junto con la
    carga; el catálogo no entra a staging sin ese ajuste; se avisa a Piso.
  - El turno nocturno termina de fábrica a las **07:00** del día siguiente, con el cambio de guardia
    («a pesar de tu recomendación»).
  - Salas, turnos y festivos del hospital los configuran **el jefe y su suplente**. Los festivos del
    Seguro vienen de fábrica; se quitan o agregan.
  - La sangre de los pacientes de piso se captura **al programar**, con el tipo precargado del
    expediente.
- Pendientes de preguntar (plan técnico §8.1): una sola hoja quirúrgica (3), «sin cierre registrado»
  sin botón de entrada (3), cancelar a un hospitalizado (7).

## Decisiones del 11-dic (segunda tanda de entrevista)

- **Entrada a Quirófano para médicos de base y residentes** [Ángel]: «mejor que tengan su propio botón en la barra lateral así como el jefe, pero solo verán lo que tienen autorizado: sus peticiones… la colegiada no la ven ellos; de quirófano solo verán lo que cada uno programó y el tablero de cirugías del servicio». «Solicitar cirugía» y «Mis solicitudes» van dentro de la pestaña de Quirófano, no en «Más».
- **Turnos viejos en Jefatura › Servicio** [Ángel, autorizado]: Quirófano los quita y deja un enlace a la configuración nueva.
- **Retirar una solicitud de externa** [Aceptada]: el médico de base puede, mientras no tenga fecha; ya programada, solo jefe o suplente.
- **Jornadas electorales** [Aceptada]: solo 2027 de fábrica; las siguientes las agrega el jefe.
- **Una sola hoja quirúrgica** [Aceptada]: la de Quirófano con QR; la de Piso se retira (encargo a Piso).
- **Cirugía sin cierre** [Ángel]: «El cierre debe agregarse como pendiente prioritario a la guardia donde se realizaron estas cirugías, incluidas las de urgencias; debe haber aviso al jefe de que no están cerradas».
- **Cirugía que no se hace a un internado** [Ángel]: «Debe regresar a la cola, pero no siempre listo para programar; solo debe regresar a listo para programar si los motivos de suspensión no fueron inherentes al paciente… Si la suspensión fue por falta de material, falta de tiempo, falla en la infraestructura del quirófano, etc., entonces sí regresa como listo para programar; tienes que coordinarte con Piso para esto». Pendiente de confirmar: la clasificación causa por causa.
- **Causas y regreso a la cola** [Aceptada, 11-dic]: suspensión por Material, Recursos del hospital, Fuerza mayor y «Mal programado» → regresa listo; «Por indicación médica», «Protocolo administrativo incompleto» y todo el grupo Paciente (incluidas «No se presentó» y «Sin vigencia de derechos») → regresa detenido. **La cancelación es definitiva y no regresa a ninguna cola**; el internado sigue en el censo sin cirugía pendiente.

## Pendiente por construir, anotado el 12-dic (material en pacientes de piso)

[Ángel]: «llega una fractura y al ingreso debe decir: ¿este paciente requiere cirugía? Sí. ¿Requiere material de osteosíntesis? Sí o no. Y así es como se autoriza el material… el material de los pacientes de piso se debe escoger desde que se va a programar. Debe haber esa opción, o escogerlo desde el ingreso para irlo seleccionando de una vez.»

Estado hoy: Quirófano solo sabe que un paciente de piso requiere material si alguien pidió «Material de osteosíntesis» al iniciar su protocolo quirúrgico en Piso (pendiente `material_osteosintesis`, opcional) o si ya tiene vale; si nadie lo marcó, al programar sale «no requiere material». No existe la pregunta obligatoria sí/no, ni se puede elegir el material (sistemas y piezas) al programar.

Por construir:
1. Pregunta obligatoria «¿Requiere material de osteosíntesis? Sí / No» cuando el paciente de piso queda para cirugía (ingreso / inicio de protocolo). Es pantalla de Piso: encargo a Piso o autorización expresa.
2. Elegir el material al programar desde el tablero (y poder corregir el sí/no ahí mismo): panel de pedido de la etapa 5 (Q5A, detenida).
3. Opción de elegirlo desde el ingreso con el mismo panel.

## Pendiente por construir, anotado el 12-dic (ingreso posquirúrgico de urgencia)

[Ángel]: «ingresé un paciente… que entró y se operó de urgencia… le puse ingreso postquirúrgico, puse cirugía de urgencia sin programar… y no se registró en las cirugías de hoy… no me está detectando el sistema que hubo una cirugía. Evidentemente es un ingreso, pero también debe contar como cirugía. Y al momento de entregar la guardia, eso debe aparecer como que fue un ingreso y debe contar como cirugía. Y debe registrarse como posoperados.»

Estado hoy: el ingreso de Piso «posquirúrgico · cirugía de urgencia sin programar» crea la estancia pero no una cirugía; no sale en las cirugías del día ni en las urgencias de la guardia de Quirófano, y la entrega de guardia lo cuenta solo como ingreso.

Por construir:
1. Ese ingreso crea (o liga) una cirugía de urgencia ya realizada: cuenta en las cirugías del día y en las urgencias de la guardia en que se operó, y pide su cierre (datos de la cirugía) como cualquier urgencia.
2. En la entrega de guardia aparece como ingreso Y como cirugía, y el paciente queda registrado como posoperado.
3. Va junto con el encargo E3 (ingreso «De la consulta externa» con motivo y ligado de cirugía): misma pantalla de ingreso de Piso; la base de Quirófano (`cirugia_urgencias`, `fn_ligar_cirugia`, disparador de 0951) ya existe en parte. Requiere coordinación con Piso o autorización expresa.

## Pendiente por revisar y corregir, anotado el 14-dic (cerrar la cirugía)

[Ángel]: «tenía programada una cirugía, la cual no se cerró, entonces la quise cerrar de manera manual… desde el tablero de programación… Y apareció una leyenda que dice que los datos cambiaron y que se tenía que reimprimir una hoja, que es un cambio después de publicar, pero no sé por qué… si lo que yo hice fue completar la cirugía de manera manual.» «El pendiente… "completar cirugía"… directamente de la tarjeta de piso del paciente se generó como un pendiente simple… únicamente da la opción de completarlo como hecho, pero no te abre directamente el formulario para completar la cirugía.» «Todavía me falta verificar… completar con el QR.»

Por revisar y corregir (sin construir aún):
1. Cerrar una cirugía (a mano o por QR) NO debe marcar «cambió después de publicar» ni pedir «reimprimir su hoja»: esa marca es solo para cambios de programación (sala, hora, día, paciente). Revisar qué escritura del cierre dispara la marca de Q3A y excluirla; lo mismo para suspender y cancelar.
2. El pendiente prioritario «Cerrar la cirugía» en la tarjeta de Piso hoy es un pendiente simple que solo se palomea: debe abrir el formulario de cierre de Quirófano y cumplirse solo al registrar el cierre, nunca con una palomita. Es pantalla de Piso (ya estaba en los encargos a Piso): coordinar o pedir autorización.
3. Probar de punta a punta el cierre por QR en el sitio de pruebas (Ángel aún no lo verifica).

## Pendiente por construir, anotado el 14-dic (cómo sale el operado va en el cierre)

[Ángel]: «después de haber marcado la cirugía completa de manera manual, en el pendiente del paciente sigue saliendo la opción de marcar salida del operado. Al darle clic, dice cómo sale: alta, prealta o en evolución. Este flujo debe estar dentro del formulario de completar cirugía, no debe salir directamente en el piso. Eso se decide por parte del médico que lo operó… Si se va de alta, si es de prealta o todavía no se sabe cuándo se va… sería doble trabajo: completar la cirugía por medio del QR o de manera manual y luego ir al censo y seleccionar que terminó la cirugía… piso no decide cómo se va a ir el paciente, lo decide el médico de base después de que lo opera.»

Por construir:
1. El formulario de cierre de la cirugía (QR y «Cerrar a mano») pregunta «¿Cómo sale?»: Alta / Prealta / En evolución (todavía no se sabe), para pacientes internados. La respuesta deja al paciente en ese estado en el censo.
2. Al registrar el cierre, el pendiente de Piso «salida del operado» se cumple solo con esa respuesta; ya no se pregunta en Piso (sin doble captura).
3. Toca el flujo de salida del operado de Piso (función/estado que hoy usa ese pendiente): coordinar con Piso o pedir autorización expresa; el formulario de cierre es de Quirófano.
4. Cuenta de toques del cierre: hoy 7; con esta pregunta sube a 8 para internados.
5. [Ángel, 14-dic] Si el operado se queda «En evolución», falta una razón: hoy hay cuatro (complicación, se agravó, a cargo de otro servicio, traslado a otra unidad). Agregar una quinta, **«Por petición del médico de base»**, que obliga a escribir la razón por la que el médico de base lo dejó. Esa lista de razones es de Piso (coordinar o pedir autorización); debe salir igual en el formulario de cierre y donde Piso la use.

## Función nueva por definir, anotada el 14-dic (concentrado de solicitudes de cirugía para el jefe)

[Ángel]: «En la pantalla de la jefatura se debe poder ver todas las solicitudes [de cirugía] filtradas por médico de base. Actualmente el jefe solo puede ver sus solicitudes, lo que él generó… en lugar de ver "Mis solicitudes" nada más, debe poder ver las solicitudes de cirugía de la consulta externa. Esta vista debe ser similar a una tabla donde vengan las características del paciente: número de afiliación, nombre, fecha… el día que se atendió el paciente y que se solicitó la cirugía desde consulta externa, cuánto tiempo ha pasado desde [entonces], si es enfermedad general o riesgo de trabajo, diagnóstico, cirugía propuesta… todo lo que ya hemos platicado en relación a las cirugías… Ahorita no hay ninguna vista donde el jefe pueda ver, a modo tabla, un concentrado de todas las solicitudes del servicio; solamente se ven en el tablero de programación.» «Tienes que realizar una maqueta de esta también para que yo la pueda probar.»

Cuándo: NO ahora. Orden que fijó Ángel: primero la tanda de correcciones de lo ya construido de Quirófano; esta función entra al empezar a construir la colegiada. Antes de construir: maqueta con contenido real ficticio para que Ángel la pruebe (regla de cambios visuales).

Alcance a maquetar (por confirmar en la maqueta): para jefe y suplente, «Solicitudes de cirugía» del servicio en forma de tabla: NSS y agregado, nombre, fecha de la solicitud (día en que se atendió y se pidió la cirugía), tiempo transcurrido / espera, EG o RT (y prolongada), diagnóstico, cirugía propuesta, médico que solicita, estado (en cola, programada con su fecha, suspendida, retirada…), protocolo y vigencias, material, sangre; filtro por médico de base (y los filtros y órdenes ya decididos para la cola externa). El médico de base sigue viendo solo las suyas.

## Decisiones del 16-dic

- **Hoja quirúrgica** [Ángel]: «¿por qué tiene que ser un QR diferente siempre? Quisiera que fuera uno por evento» → un QR por cirugía (0966). «Que cualquiera pueda imprimir la primera impresión también»: jefe, suplente, médicos de base y residentes imprimen y reimprimen.
- **Cierre** [Ángel]: «Piso no tiene nada que ver con el cierre quirúrgico»; alta / prealta / en evolución «se decide directamente en quirófano»; solo si el evento pasó sin cierre aparece el pendiente «Cerrar cirugía» en Piso, que abre el flujo completo de cierre.
- **Buscador de procedimientos** [Ángel]: solo procedimientos quirúrgicos; diccionario de jerga + Claude de respaldo; campo complemento. Biopsias abiertas e infiltraciones **se quedan** en la lista. También en el ingreso de Piso («¿Qué cirugía se le hizo?»), autorizado a Quirófano.
- **Ingreso posquirúrgico de urgencia anulado** [Ángel]: «la cirugía se quita también: no hubo procedimiento quirúrgico, no hubo cirugía».
- **Colegiada** [Ángel]: el moderador que no es jefe sí puede editar los días y horas de la junta.
- **PDF del Cuadro Básico del IMSS** [Ángel]: es público; se queda en el repositorio.
- **Forma de trabajo** [Ángel]: el orquestador coordina, los agentes Opus hacen; sin baterías completas locales; la completa la corre GitHub una vez.
- Etapas 4 y 5: siguen detenidas hasta nueva indicación.
- **Fusionar a pruebas** [Ángel, 16-dic]: sin migración, se fusiona en cuanto compila; con migración, se espera solo la comprobación de base de datos; la batería completa corre después. «Ya que estén todas las correcciones, vamos a pasar la verificación de GitHub antes de empezar la etapa 4 y 5»; antes de producción, todo en verde. No acumular muchos cambios.
- **Material al programar** [Ángel, 16-dic; sustituye la regla del 10-dic «se pide antes de programar»]: «al programar al paciente me dé la opción de agregar material de osteosíntesis, ya sea desde piso o desde el tablero… no me debe bloquear».
- **Concentrado de solicitudes de cirugía** [Ángel, 16-dic]: maqueta `docs/maquetas/quirofano-solicitudes-concentrado.html` autorizada («está correcto como está ahorita»), agregando **filtro por patología**. Para qué servirá (no se construye ahora; va con Indicadores): «qué médico programa más, qué médico programa menos, qué médico opera más, qué médico opera menos, en relación a la consulta externa… qué diagnósticos son los más frecuentes que se operan en el servicio… todo es estadística». Debe tener vista de teléfono.

## Pendiente por construir, anotado el 17-dic (color de la cirugía según su resultado)

- **Color por resultado** [Ángel, 17-dic]: hoy en el tablero la cirugía programada de piso va en azul y la de consulta externa en un azul más claro (cian). Al cerrarse (a mano o por QR) el color del evento cambia: **operada → verde**; **suspendida → rojo**; **cancelada → rojo con el texto tachado** («cancelada quiere decir que no se va a realizar»). Sin construir todavía; falta confirmar con Ángel en qué tableros y vistas aplica.
- **Etapa 4 completa en pruebas** (17-dic): solo queda el envío por Telegram (enlace al cerrar la junta y aviso de junta sin cerrar), que Ángel dejó para el final. Etapa 5 sigue detenida.
- La paciente de prueba de la hemiartroplastía ya no es pendiente [Ángel, 17-dic: la sacó del censo].
