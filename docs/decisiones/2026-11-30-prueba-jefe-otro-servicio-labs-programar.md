# Otro servicio, laboratorios con fecha y "Programar" automático (Ángel, 30 nov)

Decisiones tras la prueba de Ángel con su cuenta de jefe.

## 1. Cama de pacientes en otro servicio

En el censo, donde va la cama, se muestra el número de cama real capturado (no la palabra "Otro"), con el color distinto que ya indica que es de otro servicio. Sin cama conocida: "Sin cama" en ese color y pendiente de anotarla.

## 2. Laboratorios: fecha de toma obligatoria y captura por batería

- La fecha de toma es **obligatoria siempre** (ingreso y ficha) y **solo la pone el usuario**: el sistema no sugiere ni asume "hoy". Sirve para conocer la vigencia.
- **La batería es la forma normal de capturar:** la fecha va primero y una sola vez ("Hoy", "Ayer", "Antier", "Otra fecha", de un toque; hora opcional); abajo vienen listados los laboratorios habituales del servicio y solo se llenan valores con teclado numérico; los vacíos no se guardan; "Agregar otro" para uno fuera de la lista (nombre, valor, unidad); un solo "Guardar".
- Foto opcional de la hoja de laboratorio ligada a la batería (mismo recorte y PDF).
- Dos tomas de fechas distintas son dos baterías. Un laboratorio suelto es una batería de un renglón.

## 3. "Programar cirugía" como pendiente automático

- Nace solo cuando el paciente cumple las condiciones: protocolo prequirúrgico completo (laboratorios vigentes, electrocardiograma, radiografía de la lesión, tele de tórax, VPO y VPA con resultado apto) y sin cirugía programada. Se cierra solo al programarse. Lleva antigüedad y entra en la alerta de 72 h.
- **Programación condicionada:** al abrir el pendiente se pregunta "¿El protocolo está completo y el paciente es apto?". **Sí:** sigue a programar. **No:** se elige qué hizo falta (opciones comunes de un toque y "Otro" con texto). El pendiente **no muere**: pasa a estado "condicionado" a eso que se pidió de más, conserva su fecha de nacimiento y vuelve a "listo" cuando se resuelve.

## 4. Paciente de otro servicio: ¿va a requerir cirugía?

En el embudo de ingreso por manejo conjunto se pregunta "¿Va a requerir cirugía?". Sí: entra al protocolo prequirúrgico como cualquier paciente quirúrgico. No: queda en seguimiento con actualización diaria. No se sabe: queda como pendiente a resolver.

## 5. Cambio de servicio en las dos direcciones

- **Regresa a ortopedia:** pregunta la cama (una del catálogo o "se queda en la misma").
- **Pasa a otro servicio / manejo conjunto** (acción nueva desde la ficha de un paciente de ortopedia): servicio (medicina interna, cardiología, otro), motivo y cama ("conserva la suya" o escribir la nueva). **Si se va a una cama del otro servicio, su cama de ortopedia se libera de inmediato** y cambia la ocupación. Se activa la actualización diaria, donde el residente anota qué pasa cada día y qué ha dicho el otro servicio, hasta que regrese.

Criterio del orquestador para la programación condicionada, por confirmar con Ángel al verlo: lo que hizo falta se elige en multiselección (más laboratorios, valoración por otro servicio, control metabólico o de presión, suspender anticoagulante, material no disponible, sin tiempo quirúrgico, condición de piel o infección, otro) con "quién lo pidió" opcional; cada faltante nace como pendiente propio con su antigüedad; al resolverse todos, "Programar" vuelve solo a listo; queda el historial de cuántas veces y por qué se condicionó.

## Respuestas de Ángel tras verlo construido (30 nov)

- **Vigencia de los laboratorios prequirúrgicos: 30 días** desde la fecha de toma.
- **"Listos para programar" va en el tablero del jefe**, para saber a quién ya se puede programar. Más adelante, al tocar "Programar" ahí se abrirá el módulo de Quirófano (solicitud de quirófano, material); eso se construye con ese bloque.
- **"Hoy" sin hora** guarda la hora en que se capturó (queda como está).
- **Laboratorios viejos con fecha asumida:** no se marcan; son datos de prueba y al salir a producción la base arranca limpia.

## Programación condicionada, foto de la hoja y "Fuera de la unidad" (Ángel, 30 nov)

- **Programar condicionado:** la alerta de 72 h apunta a lo que está detenido (cada faltante por su antigüedad); los condicionados tienen además su tarjeta fija en el tablero, "Programación condicionada", con conteo, qué falta, quién lo pidió y desde cuándo.
- **Foto de la hoja de laboratorio:** disponible también en el ingreso, pero nunca sustituye la captura: solo se adjunta a una batería con valores; una foto sola no guarda batería, no cierra el pendiente de laboratorios ni completa el protocolo.
- **"Fuera de la unidad" como estado temporal** (un paciente internado sale a un estudio o interconsulta en otra unidad y regresa): acción "Sale de la unidad" desde la ficha, con destino, motivo y hora. Mientras está fuera **su cama queda apartada y cuenta como ocupada**; el censo lo muestra en su cama con la marca "Fuera · motivo en destino · desde hh:mm"; "Regresó" de un toque; si vuelve a otra cama se usa el cambio de cama de siempre; lleva antigüedad. No se mezcla con "Pasa a otro servicio" (ahí la cama se libera).
