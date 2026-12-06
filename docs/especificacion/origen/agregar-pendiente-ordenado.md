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
