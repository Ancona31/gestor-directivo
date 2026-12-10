# Página del proveedor de material de osteosíntesis

Ángel lo dijo el 10 de diciembre de 2026 (y antes, el 27-nov: `quirurgico.md` §13). Nada está
construido. Etiquetas: **[Ángel]** · **[Aceptada]** · **[Claude]** · **[Descartado]** · **[No se habló]**.

- [Ángel] «Tenemos que hacer una página para el proveedor de osteosíntesis, donde él se pueda meter
  y vea una vista de la cirugía que se va a programar, pero solamente con los datos que él ocupa:
  nombre, afiliación, diagnóstico, día que se va a operar y el material que se solicitó. Y él tiene
  que confirmar si tiene existencias o no para el día de la cirugía.»
- [Ángel] «Cuando el proveedor lo confirmara, pasara de solicitado a confirmado el estado del
  material. Evidentemente eso puede fallar. ¿Qué tal si el proveedor dice que sí hay y a la mera
  hora no lo lleva? Se va a suspender por falta, pero que nosotros tengamos ese cambio de estado ya
  nos va a avisar de que el proveedor ya confirmó la disponibilidad.»
- [Ángel] Entrada: dudó entre enlace por solicitud por correo («ya no quiero agregar fricciones a los
  proveedores, porque probablemente no la van a usar») y decidió: «vamos a dejarlo con nombre y con
  PIN, con un grupo nuevo que sea proveedores, ni modo. Es lo más seguro y lo más rápido.»
  [Descartado] el enlace por solicitud.
- [Ángel] Confirmar: «va a ir clave por clave y puede ir marcando con checkbox y después ya
  confirmar, para cerrar».
- [Ángel] Vistas: «el proveedor debe tener igual la vista por día y por semana. También debe tener un
  concentrado de todo el material que se está pidiendo».
- [Ángel] Dos opciones de material: «colocamos en las recomendaciones del material 2 opciones… en
  dado caso que no haya una, otra. No hay DHS, entonces un PFN. Se solicita una placa anatómica o una
  placa LCP para diáfisis de húmero y no hubo, entonces placa DCP. Siempre pido 2.»
- [Ángel] Sin existencia: «es raro… pero en dado caso que diga que no va a tener ningún sistema, que
  ponga ahí que no hay, que la cirugía siga programada pero que hay falta de material».
- [Ángel] Desde cuándo lo ve: «desde que se pide el material, aunque se me hace muy pronto… que haya
  una parte en la página del proveedor que diga que son pacientes que están a la espera, que se
  pueden presentar cambios en la solicitud del material, solamente informativa… el sistema no va a
  dejar que le marque checkbox… es para que sepa cuáles son las próximas cirugías a programar.
  Cuando se programe una cirugía, ahí sí debe de pasar a cirugías ya con fecha probable.»
- [Aceptada] Queda registrado quién confirmó y cuándo; el tablero del jefe lo muestra al instante.
- [Aceptada] Si la cirugía cambia de fecha después de confirmada, el material regresa a «Solicitado»
  y al proveedor le sale para reconfirmar.
- [Claude] El proveedor confirma por opción: si tiene completa la opción 1, queda «Confirmado»; si
  no, puede confirmar la opción 2 («Confirmado · opción 2: PFN»); si ninguna, «Sin existencia» con
  lo que falta, y aviso al jefe.
- [No se habló] Varios proveedores: cómo se decide a cuál va cada solicitud (por contrato, por tipo
  de material o a mano).

## Varios proveedores y panel de solicitud (10 de diciembre)

- [Ángel] A quién va cada solicitud: «esto lo debe hacer jefatura… como el jefe ya sabe qué proveedor
  es cada quien, él debe de mandar la solicitud directamente al proveedor que trae el contrato. En
  algunos hospitales los sistemas de osteosíntesis los trae solamente un proveedor… en otros, no
  todos traen los mismos sistemas: si hay 7 sistemas, un proveedor trae 5 y otro 2.»
- [Ángel] «Al agregar la plantilla de los materiales, probablemente sea necesario seleccionar el
  proveedor para que ya todo eso quede guardado y estipulado y que haya menos rango de falla.»
- [Ángel] Panel de solicitud: «vamos a tener que construir… un panel o un modal donde vayamos
  eligiendo. Ya hay construido uno, pero vamos a tener que agregar más opciones: primera opción,
  segunda opción, qué proveedor, plantillas, usar plantilla o crear nueva plantilla.»
- [Ángel] Quién lo construye (sin decidir): «va a ser una coordinación entre piso y quirófano, porque
  no todo es de piso y tampoco todo es de quirófano. Probablemente vamos a encargar la construcción
  de todo eso a piso y ya después integrarlo aquí con quirófano. Lo estoy pensando todavía.»
- [Ángel] Quién construye (decidido, 10-dic): «quirófano va a construir todo eso de las solicitudes
  de osteosíntesis».
- [Ángel] Proveedor por plantilla: «podemos linkear literal la plantilla a un proveedor: la plantilla
  de DHS, proveedor número 1… el proveedor va a estar linkeado por plantilla, no por hoja de
  solicitud de osteosíntesis. Y como cada hoja de solicitud puede tener varias opciones, cada opción
  va a quedar ligada a un proveedor… En ocasiones se llega a pedir hasta una tercera opción… opción 1
  plantilla de DHS y ya trae precargado todo lo que trae el DHS junto con su proveedor; opción 2,
  plantilla de DCS… y como tercera opción, un clavo PFN… La plantilla viene junto con el material
  que se ocupa para hacer la cirugía y el proveedor que lo trae.»
- [Aceptada] (10-dic) Todos los proveedores confirman desde el principio su opción.
- [Ángel] Sin fecha, solo informativo y muy específico: «cuando se hace la solicitud de material y el
  paciente no está programado, solamente van a poder ver solo lectura… tienes que ser muy específico
  ahí, que diga: este paciente está ingresado en piso esperando cirugía, todavía no está programado,
  es únicamente para fines informativos. O cuando se manden de la consulta externa, también con
  fines informativos, nada más.»
- [Ángel] Qué ve al entrar: «al proveedor únicamente cuando se meta a su página le debe de salir lo
  que ya está programado, lo que ya tiene fecha. Si él desea meterse a ver qué es lo que pueden
  programarle, adelante… puede estar escondido ahí de manera discreta, próximos pacientes para
  programar.»
- [Ángel] Un mes: «hasta con un mes de antelación. No tiene sentido que le lleguen las notificaciones
  de cirugías de 3, 4 meses; lo máximo un mes de antelación, hablando por la consulta externa.»
- [Ángel] Fricción: «tenemos que quitar lo mínimo de fricción al proveedor, porque si hay mucha
  fricción en su cuenta, no lo va a usar. Literal, solamente tiene que clicar, él no tiene que
  escribir nada, solamente tiene que confirmarlo. Puede haber alguna sección de notas… pero tiene
  que ser lo mínimo de fricción.»
