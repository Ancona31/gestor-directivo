# v4 · Aviso de pendientes asignados

Rama local `v4-aviso-de-asignados`, creada desde `origin/foundation` (trae 0593). No hubo push ni
PR. Solo datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

**Referencias:**
- origen: `docs/especificacion/origen/aviso-de-asignados.md` (las palabras de Ángel del 5 dic, lo
  aceptado, lo que decidió el escritor y lo que no se habló);
- migración: `supabase/migrations/0595_aviso_de_asignados.sql`;
- prueba SQL: `supabase/tests/595_aviso_de_asignados.sql` (dos unidades) y el renglón nuevo en
  `999_guardas_globales.sql`;
- dominio: `src/lib/dominio/asignados.ts` (pruebas en `asignados.test.ts`);
- datos: `src/lib/datos/asignados.ts`, `cargarMisAsignados` en `src/app/(personal)/_piso/datos.ts`,
  `src/app/(personal)/_piso/acciones-asignados.ts`;
- pantallas: `src/app/(personal)/_piso/Asignados.tsx` (proveedor, franja, marca y aviso), montado en
  `MarcoPiso.tsx`; franja en `hoy/HoyEnElPiso.tsx`, `censo/Censo.tsx` y
  `pendientes/ModoPendientes.tsx`; marca en `censo/Censo.tsx` y `hoy/pase/TarjetaPase.tsx`;
- e2e: `e2e/aviso-de-asignados.spec.ts`;
- capturas: `docs/capturas/v4-aviso-de-asignados/` (390 y 1280).

## Qué había

- La asignación ya existía (`public.pendiente_asignaciones`): la escriben el médico de base al pedir
  (0352), el jefe al dirigir un prioritario (0380) y los dos con «Asignar» (0401).
- El residente solo lo veía abriendo la ficha del paciente: «Para ti · lo pidió …» en el renglón del
  pendiente. Fuera de ahí, nada.
- Los prioritarios del jefe sí tenían franja roja, hoja con «Enterado» y realerta (0380).

## Qué se hizo, en palabras simples

1. **Una sola lectura**: `app.mis_asignados()` (0595). Devuelve los pendientes abiertos asignados a
   quien mira, de pacientes en el censo: qué es, paciente, cama (o dónde espera), cuándo se asignó,
   quién lo asignó (y si fue el jefe) y si además es prioritario. Servicio y persona salen de la
   sesión; sin sesión, 42501; la unidad vecina no ve nada. Usa el índice que ya había
   (`pendiente_asignaciones_persona`). De ella sale todo lo demás.
2. **Franja** arriba de Resumen de piso, del censo (teléfono y escritorio) y del modo pendientes:
   «El jefe te asignó 2 pendientes» o «Tienes 3 pendientes asignados a ti: 2 del jefe, 1 de la Dra.
   Cámara». Debajo, hasta tres renglones (qué · cama · paciente; de quién · hace cuánto) y «y N
   más». Un toque abre la ficha en ese pendiente. En el teléfono del modo pendientes va plegada.
3. **Marca** «Para ti · del jefe», «Para ti · Dra. Cámara», «2 para ti» en el renglón del censo
   (tabla y teléfono) y en la tarjeta del pase.
4. **Aviso de lo nuevo** sin recargar: el banner de siempre, «El jefe te asignó un pendiente» y
   «Llamar a la familia · 305 · Paciente…», con «Ver». Sale en cualquier pantalla del piso.
5. **Se apaga sola**: lo resuelto, cancelado, anulado, reasignado o de un paciente egresado deja de
   llegar; el conteo baja sin tocar nada.

### Cómo llega lo nuevo

- El marco de las pantallas del piso (`ProveedorAsignados`, solo para residentes) se suscribe a la
  **misma señal en vivo de 0590** (`suscribirEnVivo`: una conexión por pestaña, compartida con el
  pase; el disparador de `pendiente_asignaciones` ya existía). Con cada ráfaga de avisos (junta 1 s,
  nunca más de 3 s) vuelve a preguntar `mis_asignados` (una lectura pequeña), no toda la pantalla.
  Si cambió, actualiza franja y marcas en el acto y pide datos frescos de la pantalla en una
  transición (para que la ficha ya tenga el pendiente).
- Sin canal (no conecta o `NEXT_PUBLIC_EN_VIVO=sondeo`): pregunta cada 15 s con la pestaña a la
  vista, y al volver a la pestaña.
- No es la etapa 2 del tiempo real: ninguna pantalla nueva se vuelve «en vivo»; solo el aviso y su
  conteo oyen la señal. Lo que sí cambia: un residente con Resumen de piso, censo o modo pendientes
  abiertos ahora tiene abierta la conexión en vivo (antes solo en el pase).

## Decisiones

- **Prioritarios** (punto 6): el conteo es de todo lo asignado a mí, prioritario o no (es lo que pidió
  Ángel). El renglón de un prioritario dice «Prioritario ·» en rojo, para que se lea como el mismo
  de la franja roja. El banner de lo nuevo NO sale para un prioritario: ya tiene su hoja con
  «Enterado». Nadie recibe dos avisos de lo mismo.
- **Médico de base** (punto 5): ya podía elegir residente al pedir («¿Para un residente?», 0352) y
  con «Asignar» de la ficha (0401). No se construyó otro camino. Sus asignados avisan igual, con su
  nombre corto y su artículo («del Dr. Baeza», «de la Dra. Cámara»).
- **Suplente del jefe**: cuenta como «el jefe» (la base guarda esas asignaciones con origen jefe).
- **El aviso** es solo de lo que llega con la pantalla abierta. Lo que ya estaba al abrir no se
  vuelve a avisar: está en la franja. Dura 10 s; se cierra al tocarlo o deslizándolo.
- **Teléfono**: en el renglón del censo la marca va sobre la línea de datos, para no encoger el
  nombre.
- **Ancho de la lectura**: `cargarMisAsignados` solo pregunta a la base si quien mira es residente.

## Verificación

(ver al final)

## Preguntas abiertas

1. ¿El jefe o el médico de base deben ver si el residente ya vio lo asignado?
2. ¿La franja también en «Pendientes de hoy» del residente (`/pendientes?vista=hoy`)?
3. Dentro de la ficha, el renglón dice «Para ti · lo pidió <apellido del jefe>» (0352, la lectura
   no trae el origen). La franja dice «del jefe». ¿Se unifica a «lo pidió el jefe»?
4. ¿El banner debe quedarse hasta tocarlo en vez de irse a los 10 s?
