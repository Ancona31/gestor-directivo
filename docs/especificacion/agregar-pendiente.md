# Agregar pendiente (lista de ajustes)

Origen: `origen/agregar-pendiente-ordenado.md` (Ángel, 5 dic 2026; maqueta elegida: opción A,
`origen/maquetas/agregar-pendiente-lista-de-ajustes.html`). Construido en la rama
`z1-agregar-pendiente-ordenado`. Las reglas de «Se repite» son las de `pendientes-recurrentes.md`
(0599); aquí solo cambió cómo se ven.

## Dónde

Un solo diálogo, `AgregarPendiente` (`src/app/(personal)/_piso/Ficha.tsx`), en la ficha, en
«＋ Pendiente» del pase de visita y en el censo. La hoja «Agregar pendiente prioritario» / «Marcar
como prioritario» del jefe (`MarcarPrioritario.tsx`) usa el mismo orden y las mismas piezas
(`AjustesDelPendiente.tsx`). La hoja «Asignar» de un pendiente que ya existe (`CicloPendiente.tsx`)
no agrega pendientes; desde m3 usa el mismo renglón «Para» (ver `dialogos-del-piso.md`).

## Orden, de arriba abajo

1. **Pendiente**: el campo de siempre, con autofoco.
2. **¿Qué es?** (solo con texto escrito): renglón con la categoría a la derecha («Pendiente simple»
   al abrir). Al tocarlo se abre en el sitio la lista con la ayuda de cada categoría; elegir cierra.
   Debajo del renglón, la ayuda de la elegida y, para interconsulta, «¿Dentro o fuera?» y «¿A qué
   servicio?».
   - Dentro de **Laboratorio** va **Hb posquirúrgica** (con sangría). Se guarda como el tipo
     `hb_posquirurgica` con su nombre de siempre (no como laboratorio escrito), así la captura de la
     Hb la marca posquirúrgica y cierra el pendiente (0593). Solo se ofrece si el paciente no tiene
     una abierta y, con «Se repite», si la serie la admite (no con «Foto en cada vuelta»).
3. **Un solo grupo de renglones**:
   - **Para** (jefe y médico de base): el elegido a la derecha («Sin asignar» para el jefe, «Nadie
     en especial» para el médico de base, «A quien lo tome» en la hoja del prioritario). Se abre la
     lista: la opción sin residente, la guardia de ahora con su marca «de guardia» y «Otros
     residentes · N». Sin guardia configurada, los primeros seis. Elegir cierra.
   - **Prioritario** (solo jefe): interruptor rojo.
   - **Se repite**: interruptor. Encendido, aparecen «Cada cuánto» (lista; diario por omisión),
     «Hasta cuándo» (lista: «Hasta el alta» cierra; «Unas veces» muestra «¿Cuántas?» con su
     contador de 1 a 60; «Hasta una fecha» muestra «Termina el» con su fecha) y «Foto en cada
     vuelta» (interruptor). Debajo del grupo, la nota de ayuda y lo que falta (`serie.falta`).
   - Solo se abre un renglón a la vez; cada apertura del diálogo empieza con todos cerrados.
4. **O uno rápido, con un toque**: rejilla de dos columnas, casillas del mismo alto, icono de su
   grupo y nombre. Los 8, sin «Más»: Laboratorios, Estudio de imagen, Valoración o interconsulta,
   Transfundir, Curación, Material de osteosíntesis, Envío a otra unidad, Donadores. Se esconden los
   ya abiertos (salvo la interconsulta) y, con «Se repite», los que la serie no admite.
5. **Agregar** y **Cancelar**.

Las vistas de segundo paso («Valoración o interconsulta» y «Donadores de sangre») conservan su
comportamiento y llevan debajo el mismo grupo de renglones.

## Lo que no cambió

- Un toque en un rápido guarda de inmediato con lo elegido (para, prioritario, se repite).
- Claves de idempotencia por apertura, avisos, «¿Se difiere el alta?», errores.
- Hoja quirúrgica y consentimiento ya no son rápidos: salen con «Programar cirugía»
  (`FORMATOS_DE_PENDIENTE.programar_cirugia`). Los tipos siguen y sus pendientes abiertos funcionan.
- La Hb posquirúrgica sigue naciendo sola (ingreso posquirúrgico, regreso de quirófano).

## Interruptor

`src/componentes/ui/Interruptor.tsx`: el riel, las marcas y la perilla son `span`; el `input`
(role="switch") va encima, invisible, con ancho y alto explícitos (65 × 45, el área táctil de 44
px). Acepta `tono="rojo"`.
