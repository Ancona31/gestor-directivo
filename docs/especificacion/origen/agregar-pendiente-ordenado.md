# Agregar pendiente, ordenado (origen)

Chat del 5 dic 2026. Maqueta elegida: `maquetas/agregar-pendiente-lista-de-ajustes.html` (opción A).

## Lo que dijo Ángel
- El interruptor «Se repite» se ve roto en iPad (el fondo se encoge a un punto verde y la perilla queda suelta); «es la tercera vez que veo esos errores visuales con los botones».
- El modal «Agregar pendiente», con todas las opciones (se repite, residentes, accesos rápidos), «se ve extremadamente desordenado».
- De tres propuestas eligió la **A, lista de ajustes**: «la más limpia y más rápido de acceder».
- Retirar de los rápidos **hoja quirúrgica** y **consentimiento**: son del flujo de cirugías y deben ir en paquete con la programación.
- Retirar de los rápidos **Hb posquirúrgica**: «prácticamente se podría agrupar dentro de laboratorios».

## Lo aceptado (propuesta que Ángel aprobó)
- Diseño A para jefe, médico de base y residente: campo «Pendiente»; al escribir, renglón «¿Qué es?»; un solo grupo de renglones: «Para» (valor a la derecha, se abre la lista con la guardia de ahora marcada «de guardia» y «Otros residentes · N»), «Prioritario» (interruptor, solo jefe), «Se repite» (interruptor) y, encendido, «Cada cuánto», «Hasta cuándo» y «Foto en cada vuelta» (interruptor). Solo se abre el renglón que se toca.
- Rápidos en rejilla de dos columnas, los 8 a la vista y sin «Más»: Laboratorios, Estudio de imagen, Valoración o interconsulta, Transfundir, Curación, Material de osteosíntesis, Envío a otra unidad, Donadores.
- Hb posquirúrgica: sigue naciendo sola (ingreso posquirúrgico, regreso de quirófano); a mano se pide desde dentro de Laboratorios, sin agregar toques al laboratorio normal, y se guarda como tipo `hb_posquirurgica` (de eso dependía el defecto corregido en 0593).
- Hoja quirúrgica y consentimiento siguen saliendo con «Programar cirugía»; los pendientes abiertos de esos tipos siguen funcionando.
- Arreglar el interruptor compartido (`src/componentes/ui/Interruptor.tsx`): el `input` con `appearance-none` y `absolute inset-0` no se estira en Safari de iPad (causa probable, por confirmar en WebKit).

## Descartado
- Opción B (todo a la vista en rejilla) y opción C (barra de opciones y dos pestañas).
- Pastillas sueltas para «Prioritario» y «Pide foto en cada vuelta».

## No se habló
- Las vistas «Valoración o interconsulta» y «Donadores» dentro del modal (segundo paso): conservan su comportamiento.
- Dónde exactamente dentro de Laboratorios se ofrece la Hb posquirúrgica.

## Segunda vuelta (6 dic 2026): un solo camino, sin rápidos

### Lo que dijo Ángel
- «Creo que sería mejor opción quitar los accesos rápidos de los pendientes porque al clicarlos se generan pero no son personalizables, y agregar iconos a la lista desplegable de "Qué es"; es decir, agregar la lista completa de tipos de pendientes en el menú y quitar los accesos rápidos.»
- «Se crea el pendiente de actualizar laboratorios, pero no se dice ni cuál, ni cómo, ni bajo qué condiciones… queda muy ambiguo asignar pendientes rápidos. Debemos centralizar el flujo: que uno escriba el nombre del pendiente, entonces que despliegue la lista y que ahí el jefe elija cuál y que ya le agregue la temporalidad, etcétera. Sí, es más toques, pero es más específico. No nos sirve de nada un pendiente aplicado rápido si los demás no saben qué es.»
- El renglón se llama «Tipo» (no «¿Qué es?»): «al escribir una letra en el campo del pendiente, ahí se despliega la lista, sin tener que picarle al tipo… para que así no se pase ese flujo».
- De primera intención no captó para qué servía «¿Qué es?».

### Lo aceptado
- Se quitan los accesos rápidos del modal. Un solo camino: escribir → elegir «Tipo» → opciones → «Agregar».
- El texto es siempre obligatorio y es lo que todos leen como el pendiente.
- Al escribir la primera letra aparece «Tipo» con su lista YA desplegada, con icono por tipo y la lista completa: Pendiente simple, Laboratorio, Hb posquirúrgica, Estudio de imagen, Valoración o interconsulta, Transfundir, Curación, Material de osteosíntesis, Envío a otra unidad, Donadores.
- «Transfundir» y «Donadores» con iconos distintos.

### No se habló (decisión del orquestador, a confirmar)
- «Pendiente simple» viene elegido de inicio para no bloquear; la lista abierta hace visible que hay que revisarlo.
- Al elegir un tipo la lista se cierra y el renglón muestra el valor.
