# Pase de visita, modo pendientes y secciones plegadas

Propuesta para Ángel · 3 de diciembre de 2026 · nada de esto se construye hasta que la apruebe.
Maqueta: [`docs/maquetas/pase-de-visita-y-modo-pendientes.html`](../maquetas/pase-de-visita-y-modo-pendientes.html) (teléfono y computadora, tema claro y oscuro; la tarjeta del pase y el Resumen plegado funcionan al tocarlos).
Origen: [`docs/decisiones/2026-12-03-ideas-en-espera-piso.md`](../decisiones/2026-12-03-ideas-en-espera-piso.md), [`2026-12-03-modo-pendientes.md`](../decisiones/2026-12-03-modo-pendientes.md), [`2026-12-02-pendientera-inteligente.md`](../decisiones/2026-12-02-pendientera-inteligente.md) y el «Criterio de diseño» de [`origen/valoraciones-preoperatorias.md`](../especificacion/origen/valoraciones-preoperatorias.md).

Marcas de origen: **[Ángel]** lo dijo él · **[Aceptada]** recomendación que él ya aceptó · **[Propuesta]** es de este documento y espera su visto bueno.

---

## 0. La idea en una página

Son tres maneras de mirar el mismo piso, con las mismas piezas por debajo. No son tres motores.

| | Se recorre | Sirve para | Quién |
|---|---|---|---|
| **Pase de visita** | **Paciente por paciente**, en orden de cama | Ver a cada uno y que **nazcan** los pendientes | Jefe, médicos de base y residentes |
| **Modo pendientes** | **Tarea por tarea**, en el orden que decide Argus | **Resolver** los pendientes sin pensar qué sigue | Solo residentes |
| **Resumen de piso** | Nada: se mira | El panorama, sin bombardeo | Todos |

1. **Pase de visita.** Una tarjeta por paciente que cabe entera en el teléfono, sin bajar con el dedo. Se desliza como galería de fotos. Desde la tarjeta: agregar un pendiente y asignarlo en el mismo toque, «Sigue igual», completar un pendiente y «Visto». Queda escrito «Visto en pase de visita por…» con hora.
2. **Modo pendientes.** Pantalla completa, sin menú. Argus propone una tanda («Tomar 4 muestras, camas 301 a 307») y dice por qué. Luego un pendiente a la vez, con su acción ahí mismo. Tres botones, los que ya aceptaste: **Empezar, Hecho, No ahora**.
3. **Secciones plegadas.** Abiertas solo «Prioritarios del jefe» y «El piso ahora». Las otras ocho, plegadas, con título grande, cuenta y una línea. En rojo cuando hay algo urgente, y la línea dice qué.

**Recomendación de orden:** primero las secciones plegadas (es lo más barato y no toca la base de datos), luego el pase de visita en tres entregas, y al final el modo pendientes, que es lo más grande y depende de que el flujo de valoraciones esté terminado.

**Lo que más me preocupa, dicho de frente:**
- El «Visto» del pase se puede volver palomeo: tocar 38 veces sin mirar. No hay diseño que lo impida; solo se puede medir.
- El modo pendientes vale lo que valga su orden. Si las primeras semanas sugiere tonterías, los residentes lo abandonan y no vuelven. Necesita sus horarios reales del hospital, que siguen pendientes.
- El rojo en los títulos plegados deja de servir si siempre está encendido. En un piso de 40 camas casi siempre hay un grave. Por eso la regla de rojo es corta y estricta (§5.3).

---

## 1. Lo que ya existe (para no construirlo dos veces)

Leído en el código de `origin/foundation`:

| Ya existe | Dónde | Se reutiliza en |
|---|---|---|
| Tarjeta de paciente de la entrega de guardia (cama, estado, grave, días, alertas) | `src/componentes/censo/salidas/TarjetaEntrega.tsx` | Pase de visita: misma familia visual |
| Lectura del censo en un solo paso, con pendientes, laboratorios, valoraciones y recomendaciones por paciente | `PacienteDelCenso`, `src/lib/datos/censo` | La tarjeta del pase no necesita lectura nueva en su primera entrega |
| «Sigue igual» de un toque con «Deshacer» | `_piso/SigueIgual.tsx`, migración 0340 | Botón dentro de la tarjeta |
| Hojas para completar un pendiente (recabar, valoración, «Otro» con nota o foto, asignar) | `_piso/CicloPendiente.tsx` | Se abren encima de la tarjeta y del modo pendientes, sin cambios |
| Agregar pendiente; el médico de base pide y asigna | `Ficha.tsx` (`AgregarPendiente`), 0352 | Se rehace como una sola hoja «agregar y asignar» (también es lo que pidió el jefe el 3 dic por la tarde) |
| Pendientes en dos tiempos: pedir → recabar | 0401 | Renglones de la tarjeta y tareas del modo |
| Prioritarios del jefe, «Voy yo», tomas | 0380 (`pendiente_tomas`) | Modo pendientes: «Empezar» es una toma |
| Tarjeta «Ahora» con su escalera | `src/lib/dominio/hoy/ahora.ts` | Puerta al modo pendientes |
| Recomendaciones escritas y programar sin pregunta | 0450, 0451 | Tarjeta del pase y línea de «Listos para programar» |
| Secciones del Resumen: componente `Seccion` sin plegado; «Les falta algo» ya se pliega en computadora | `hoy/piezas-hoy.tsx`, `HoyEnElPiso.tsx` | Se cambia por una sección plegable única |

**No existe todavía:** ninguna pantalla de pase de visita; nada de la etapa 2 de la pendientera (ni el puntaje, ni las tandas, ni presencias, ni aplazamientos); el tipo de personal «interno» (hoy solo hay jefe, médico de base y residente); la «línea de la pelota» de las valoraciones (entrega 6 de ese flujo, en construcción).

---

## 2. Pase de visita

### 2.1 Lo que dijo Ángel y cómo queda

| Dijo | Queda así |
|---|---|
| Cama por cama, paciente por paciente | Orden de cama de fábrica (§2.3) |
| Una tarjeta general por paciente, como la entrega | Misma familia que `TarjetaEntrega`, con más contenido |
| Qué tiene pendiente, qué ya se hizo **y cuándo** | Renglones de pendientes con su estado y «Lo último» con fecha, hora y quién |
| Si ya está listo para programar | Chip de estado y la franja «Quién tiene la pelota» |
| Se cambia deslizando, «como una galería de fotos»; rápido, todo a la vista | Deslizar con el dedo; la tarjeta no baja; flechas y teclado como alternativa |
| Se marca qué se completó y **se agregan pendientes nuevos** | Botón de acción en cada renglón y «＋ Pendiente» siempre abajo |
| Regreso rápido al censo y de vuelta al mismo paciente | Botón «Censo» y pastilla flotante «Pase de visita · cama 305 · Volver» |
| Disponible todo el día | No se abre ni se cierra: es una vista, no una ceremonia |
| En la oficina con los expedientes o caminando | Versión de computadora con teclado (§2.8) y de teléfono |

### 2.2 Quién lo usa y qué ve cada quien

| | Residente | Médico de base | Jefe |
|---|---|---|---|
| Qué pacientes | Todo el piso | Abre en **«Mis pacientes»**; un toque pasa a todo el piso | Todo el piso |
| Renglón de pendiente | Su acción: «Pedir», «Imprimir», «Recabar», «Capturar», «Hecha» | **«Asignar»** (no completa, decisión del 3 dic) | **«Asignar»**; completar queda dentro de la ficha, secundario |
| «＋ Pendiente» | Agrega (queda «nadie lo tiene») | Agrega y asigna a un residente en el mismo paso; lleva la leyenda de que lo pidió él | Agrega, asigna y puede marcar **Prioritario** en el mismo paso |
| «Sigue igual» | Sí | No (es captura clínica del residente; ver pregunta 3 si lo quiere distinto) | Sí |
| «Visto» | Sí | Sí | Sí |

Residente, médico de base y jefe ven **la misma tarjeta**. Solo cambian el botón del renglón y la hoja de «＋ Pendiente». Así se mantiene un solo componente.

### 2.3 Orden de los pacientes

**Recomendada: por cama**, en el mismo orden físico del censo. Los que esperan cama (urgencias, recuperación) van al final, juntos, porque están en otro lugar.

Por qué: es como se camina y como usted lo describió; es predecible (uno sabe dónde va y cuánto falta); y permite retomar sin pensar. Arriba de la tarjeta hay una tira con un punto por paciente: verde si ya se vio hoy, rojo si está grave. Tocar un punto salta a esa cama.

Tres filtros, de un toque: **Todo el piso · Mis pacientes · Faltan de ver**.

| Alternativa | A favor | En contra |
|---|---|---|
| **Por cama** (recomendada) | Sin vueltas; predecible; retomar es trivial | El grave de la 320 se ve hasta el final |
| Graves primero, luego por cama | Lo delicado se ve con la cabeza fresca | Obliga a ir y venir por el pasillo; la entrega de guardia ya los pone primero |
| «Mis pacientes» primero | Cómodo para el médico de base | Para el residente no significa nada: lleva todo el piso |

El inconveniente de «por cama» se cubre sin cambiar el orden: los graves ya están marcados en rojo en la tira y se puede saltar a ellos; y la entrega de guardia, que ocurre antes, ya los trae al principio.

### 2.4 Qué lleva la tarjeta (sin bajar con el dedo, a 390 px)

De arriba abajo. Medido en la maqueta: cabe en 690 px de alto con el caso más cargado.

1. **Cama** en grande (roja si está grave), **nombre**, edad, sexo, **día de estancia** y médico tratante. A la derecha, «Visto hoy 08:12» si ya se vio.
2. **Chips de estado**: el mismo del censo, «Grave», «Cadera · 52 h», «Espera cama».
3. **Diagnóstico** y plan o cirugía realizada, dos renglones como máximo.
4. Solo si toca: **«Sin actualizar hoy»** con dos botones, «Sigue igual» y «Cambió algo».
5. **Quién tiene la pelota**: una franja de color con una frase. «Nosotros: pedir revaloración a Medicina interna», «Jefatura: asignar fecha de cirugía», «Nadie: está completo». Debajo, cuánto lleva. Si el paciente está listo **con recomendaciones**, aquí va el texto escrito a mano, dos renglones.
6. **Laboratorios clave**: Hb, leucocitos, plaquetas, glucosa y creatinina, en rojo lo que está fuera de rango, con fecha y hasta cuándo están vigentes.
7. **Pendientes**: hasta tres renglones (dos si hay recomendaciones; uno si hay «Sin actualizar hoy»), cada uno con su estado («Solicitud impresa ayer 11:20 · Dr. Ku») y su botón. Si hay más: «y 3 más · abrir ficha». Se muestran primero los que más mueven al paciente, con el mismo criterio del modo pendientes.
8. **Lo último**: los dos hechos más recientes con día, hora y quién.
9. Abajo, fijos: **«＋ Pendiente»** y **«Visto ›»**.

**Lo que no cabe se resume, nunca se desplaza.** Regla dura: la tarjeta no tiene barra de desplazamiento. El costo honesto: un paciente con ocho pendientes enseña tres y «y 5 más»; para verlos todos hay que abrir la ficha (un toque, se abre encima y al cerrar sigue en el mismo paciente). En teléfonos chicos (menos de 670 px de alto) «Lo último» baja a un renglón.

### 2.5 Qué se hace desde la tarjeta con un toque

- **Visto ›** — deja el registro y pasa al siguiente. Es el único botón relleno de la pantalla.
- **Sigue igual** — la actualización del día que ya existe, con «Deshacer». Solo aparece si al paciente le falta.
- **El botón de cada pendiente** — abre la hoja que ya existe para ese pendiente (imprimir la solicitud, capturar el resultado, la valoración con su embudo). Al cerrar se queda en el mismo paciente.
- **＋ Pendiente** — una sola hoja (maqueta, pantalla 2):
  - Arriba, **¿Para quién?**: «Quien lo tome» o un residente. La elección **se queda puesta** mientras dure el pase, porque en la visita casi siempre se le dicta todo al mismo residente. El jefe tiene además «Prioritario».
  - Abajo, los pendientes rápidos ligados a su formato (laboratorios, estudio de imagen, interconsulta, curación, transfundir, envío, consentimiento, hoja quirúrgica). **Cada toque agrega uno**; la hoja no se cierra, para agregar varios seguidos. «Deshacer» a la vista.
  - Un renglón de texto: **«Otro: escribe o dicta la indicación»**.
- **Dictar una indicación** — recomiendo usar **el micrófono del teclado del teléfono**, no un botón de voz propio. Lo dictado queda como pendiente «Otro» (que ya exige decir cómo se cumplió al cerrarlo). Motivo: un reconocimiento de voz hecho por la app manda el audio a servidores de terceros; con datos de pacientes no conviene, y el del teclado ya está en todos los teléfonos y no cuesta nada. Lo que se pierde: no hay un botón grande de «dictar», son dos toques (campo y micrófono).

### 2.6 Gestos y movimiento

- **Deslizar** a los lados sigue al dedo y se acomoda sola en la tarjeta vecina. Se puede interrumpir a medio camino. En los extremos rebota suave. Se asoma el borde de la tarjeta siguiente para que se entienda que hay más.
- **Sin gesto:** flechas ‹ › arriba, puntos de la tira, y el botón «Visto ›» que también avanza. Nada depende solo de deslizar.
- **Teclado:** ← → (o ↑ ↓ en computadora) cambian de paciente; **V** visto; **P** pendiente; **I** sigue igual; **Enter** abre el primer pendiente; **Esc** sale.
- **Movimiento reducido** (`prefers-reduced-motion`): el cambio de tarjeta es instantáneo, sin deslizamiento animado.
- Riesgo técnico: en iPhone, deslizar desde el borde izquierdo es «atrás» del navegador. Se deja margen en la tarjeta y, si aun así se sale, el pase retoma en el mismo paciente (§2.7), así que no se pierde nada.

### 2.7 Si se interrumpe

- La dirección de la pantalla lleva al paciente actual. Volver con «atrás» o con la pastilla flotante regresa a esa tarjeta.
- Si se cierra la app, Resumen de piso muestra arriba **«Pase de visita · sin terminar · Vas en la 305 · 14 de 38 · Continuar»** (maqueta, pantalla 3). Desaparece al día siguiente.
- El punto de retorno es el primer paciente sin ver después del último visto. No hay nada que «guardar»: sale de los vistos.
- Al llegar al final: «Faltan 3 de ver» con sus camas para ir directo, o «Pase completo».

### 2.8 Qué queda registrado

- **«Visto en pase de visita por Dr. Prueba · hoy 08:12»**, por paciente. Aparece en la ficha («Registro»), en «Lo último» de la tarjeta y en la tarjeta de quien pase después.
- Con cada visto se guarda, sin que nadie lo teclee, **cuántos pendientes abiertos tenía el paciente** en ese momento. Sirve para medir el palomeo sin preguntar nada.
- Los pendientes que nacen en el pase llevan la marca **«nació en el pase de visita»**. Usted dijo que «del pase de visita salen todos los pendientes del piso»: con esa marca se puede comprobar.
- **Lo que verá el jefe** (entrega posterior): una línea en «Cómo va la guardia» — «Pase de hoy: 35 de 38 vistos · 21 pendientes nuevos» — y, en la entrega de guardia del día siguiente, «No se vieron ayer en pase: 312, 318, Urg.». Sin avisos repetidos durante el día.
- **Lo que no es:** no es una nota médica ni sustituye el expediente. Dice que alguien abrió la tarjeta de ese paciente y la marcó, nada más. Por eso se llama «visto», no «revisado» ni «valorado».

### 2.9 En computadora

Maqueta, pantalla 4. Tres zonas: el menú de siempre, la **lista de camas** con su punto de visto y su número de pendientes, y la **tarjeta en grande** en dos columnas (a la izquierda quién es y cómo está; a la derecha sus pendientes y los dos botones). Se maneja completa con el teclado. Es la versión para la oficina con los expedientes al lado.

### 2.10 Dos caminos, y cuál recomiendo

| | **A. Pase personal** (recomendado) | B. Pase del servicio |
|---|---|---|
| Cómo es | Cada quien entra cuando quiere. Los vistos son de cada persona; la tarjeta enseña también quién más lo vio hoy | Alguien «abre el pase del día», todos ven el mismo avance, y alguien lo cierra, como la entrega |
| A favor | Cero ceremonia; sirve igual al que pasa solo en la tarde; no hay «se me olvidó cerrarlo» | Una sola verdad: «el pase de hoy se hizo» |
| En contra | No existe «el pase de hoy» como cosa cerrada; el jefe lo deduce de los vistos | Otra cosa que abrir y cerrar; choca con «disponible todo el día»; si nadie lo abre no hay pase |

Cuando pasan visita juntos, con A basta que marque quien lleva el teléfono: el registro dice quién fue.

### 2.11 Costos y riesgos, sin adornos

1. **Palomeo.** «Visto» de un toque invita a pasar 38 tarjetas en un minuto. Se mide (segundos por tarjeta, vistos sin tocar nada) y se enseña al jefe **solo en conjunto**, no como lista de culpables: si se usa para vigilar, se palomea más.
2. **La tarjeta está muy cargada.** Diez cosas en una pantalla de teléfono. Cabe, pero al límite. Si en la prueba real estorba, lo primero que quitaría son los laboratorios (pasan a un toque) y «Lo último» a un renglón.
3. **La franja «Quién tiene la pelota» depende del flujo de valoraciones** (entrega 6). Antes de eso solo puede decir lo que hoy se sabe: «Le falta: laboratorios, VPO», «Lista para programar», «Solicitud impresa hace 14 h». Sirve, pero es menos fina.
4. **Dos lugares para lo mismo.** La tarjeta del pase y la ficha se parecen. Se evita que diverjan haciendo que la tarjeta use las mismas piezas de la ficha, pero es trabajo de mantenimiento permanente.
5. **Laboratorios clave fijos.** Cinco valores no sirven igual para todos (al infectado le importa PCR y VSG). Empieza fijo; si lo pide, se vuelve configurable por la jefatura.
6. **No sustituye la entrega de guardia.** La entrega cubre lo nuevo de la guardia; el pase, todo lo demás. Si se parecen demasiado, la gente hará una sola de las dos.

### 2.12 Datos, a grandes rasgos (sin migraciones)

- **Una tabla nueva de vistos**: servicio y unidad obligatorios con su llave compuesta; estancia, persona, hora, fecha del servicio (calculada con la función que recibe el servicio, no con una zona fija), cuántos pendientes abiertos había, desde qué aparato. Solo se inserta; «Deshacer» marca el visto como anulado, no lo borra. RLS activo y forzado, filtrado por `app.servicio_id()`. La clave para no duplicar incluye el servicio.
- **Una función** para marcar visto (y otra para anularlo): toma el servicio de la sesión en su primera línea y busca la estancia dentro de él. Nada de unidad ni servicio desde la pantalla.
- **Origen del pendiente**: un valor nuevo, «pase de visita», en el origen que ya tienen los pendientes.
- **Agregar y asignar en un paso**: una función que hace las dos cosas juntas (hoy son dos llamadas). Reutiliza las reglas de 0352 y 0380.
- **Lectura**: la primera entrega no necesita ninguna; usa el censo en un paso. Después se le agregan los vistos de hoy por paciente.
- **Prueba SQL** con dos unidades: la vecina no ve vistos ni puede marcar pacientes ajenos.
- Sin caché sobre datos; sin tareas programadas.

---

## 3. Modo pendientes

### 3.1 Lo ya decidido, que no se toca

- **[Ángel]** Pantalla completa en el teléfono, sin barra lateral ni menú; un botón regresa a inicio. «Literal están sacando pendientes, nada más.»
- **[Ángel]** Solo residentes e internos. El jefe y el médico de base no tienen modo pendientes.
- **[Ángel]** Los prioritarios del jefe van al frente.
- **[Ángel]** En computadora, la mesa de trabajo ya aprobada. Los residentes pueden trabajar en equipo, uno caminando y otro en la computadora, coordinados.
- **[Aceptada]** Tres botones: **Empezar, Hecho, No ahora**; «No ahora» ofrece «Más tarde» o «No se pudo» con motivo. A la tercera queda como atorado para el jefe.
- **[Aceptada]** Argus sugiere y cada quien toma; no reparte por su cuenta. La sugerencia nunca esconde pendientes ni impide hacer otro.
- **[Ángel]** La antigüedad de un pendiente no se falsea: posponer, tomar y soltar viven aparte.

Nota sobre el encargo: se pidió «saltar con motivo». Respeto lo que usted ya aceptó: **«Más tarde» no pide motivo; «No se pudo» sí**, de un toque. Si quiere motivo siempre, cuesta un toque más cada vez (pregunta 5).

### 3.2 Cómo decide Argus qué sigue

El orden ya está especificado con puntos (`docs/especificacion/pendientera-inteligente.md` §3.3). En palabras:

1. **Prioritarios del jefe**, en orden de llegada. Fuera de toda cuenta.
2. **Lo clínico urgente**: paciente grave, transfundir, Hb posquirúrgica.
3. **Lo que deja a un paciente listo para cirugía.** Más si es lo único que le falta. Más si destraba otro paso (el laboratorio que falta para pedir la revaloración).
4. **Lo que acerca un egreso** y libera cama.
5. **Lo del paciente en urgencias sin cama**, porque ahí su protocolo no avanza solo.
6. Al final, la antigüedad.

Después **junta para no dar vueltas**: las tomas y los trámites, por tipo y en orden de cama («Tomar 4 muestras · 301, 302, 305, 307»); lo de pie de cama, por paciente. Tandas de seis como máximo. Y mira el reloj: lo que cierra pronto (ventanilla, laboratorio) sube.

Con las valoraciones: los pendientes hijos de una valoración llevan la leyenda «Para la VPO» y suben; **«Pedir revaloración a…» sube casi al principio**, porque es el olvido que usted describió. La valoración que está «en espera de Cardiología» **no es tarea de nadie del piso**: no aparece en la ruta; aparece en «esperan respuesta».

### 3.3 Las pantallas (maqueta, pantallas 1 a 6)

1. **La tanda.** «Sigue: Tomar 4 muestras», en qué camas, y **el porqué en tres líneas como máximo**. Abajo, qué viene después y qué está haciendo el compañero. Botones: **Empezar** · **No ahora**.
2. **Un pendiente a la vez.** Cama en grande, paciente, qué es exactamente y por qué importa. Un botón relleno con la acción real («Hecho: muestra tomada», «Imprimir solicitud», «Capturar resultado»). Debajo, «No ahora». Y una línea: «Sigue: 307».
3. **No ahora.** «Más tarde» (vuelve a salir en una hora) o «No se pudo» con siete motivos de un toque.
4. **Pendiente con formato.** «Imprimir solicitud» abre la hoja de impresión encima; al cerrar, el pendiente cambia solo a «recabar» y sale de la ruta hasta que toque. «Ya la entregué» para quien no imprimió desde Argus. **La valoración** abre su embudo encima («¿Cómo salió?», «¿Por qué?», «¿Qué pidió?»); lo que nace de ahí entra a la ruta en ese momento.
5. **Entra un prioritario.** La pantalla cambia en el acto; la tanda queda en pausa y vuelve sola. Solo «Voy yo» o «No se pudo».
6. **Al corriente.** «Por ahora, nada más para ti», y por qué no hay más: tantos esperan resultado, tantos son de computadora y los lleva tal persona, tantos no se pudieron.

**Progreso.** Arriba dice «12 hechos hoy · quedan 9». No hay barra del día: como nacen pendientes todo el tiempo, una barra que retrocede desanima. La barra es solo de la tanda («2 de 4»).

**Salir no se castiga.** «✕ Salir» regresa a Resumen de piso. Al volver, sigue en el mismo pendiente. Una tanda sin avance se suelta sola a los 45 minutos.

### 3.4 Entre varios residentes

- **«Empezar» es tomar**: a los demás se les propone otra cosa. Si dos tocan casi a la vez, gana el primero y al otro se le dice «Dra. Pech la tomó; te toca…» y pasa a la siguiente.
- Se ve al compañero en una línea: «Dra. Pech, en computadora: pide laboratorios, 3 de 6 · hace 2 min».
- **Relevos**: ella imprime cuatro solicitudes y a quien camina le aparece «Tomar 4 muestras · Dra. Pech las acaba de imprimir».
- **Retraso**: unos 8 a 10 segundos (la pantalla pregunta cada 8 s si algo cambió). Ya se había planteado como aceptable. Tiempo real cuesta más y falla en redes de hospital; se agrega solo si el retraso estorba de verdad.
- Sin conexión: la pantalla lo dice («Sin conexión · datos de hace 2 min») y el «Hecho» se reintenta solo.

### 3.5 Cómo convive con la tarjeta «Ahora»

- La tarjeta «Ahora» del Resumen **se queda** y es la puerta. Para el residente, cuando su escalón es la sugerencia, enseña la primera tanda con su porqué y el botón **«Entrar a modo pendientes»**. Hay además un renglón en el menú.
- Los escalones anteriores no cambian: prioritario del jefe, lo que dejó a medias, entrega de guardia.
- **Un solo cerebro.** Hoy «Ahora» decide con una regla sencilla propia. Cuando exista el modo, «Ahora» debe preguntarle al mismo cálculo; si no, la tarjeta dirá una cosa y el modo otra. Es trabajo de la primera entrega del modo (§6, M1).
- Jefe y médico de base: su «Ahora» sigue igual («Lo atorado», «Tus pacientes»). No ven la puerta.

### 3.6 Dos caminos, y cuál recomiendo

| | **A. Una tarea a la vez, por tandas** (recomendado) | B. Lista ordenada a pantalla completa |
|---|---|---|
| Cómo es | Lo de arriba | La misma pantalla sin menú, pero con la lista entera en el orden sugerido; el residente toca la que quiera |
| A favor | Es lo que usted describió: «los va guiando camino por camino». Menos que pensar | Más barata (se parece a lo que ya hay); el residente conserva el panorama |
| En contra | Si el orden falla, estorba; hay que construir puntaje, tandas, tomas y coordinación | No quita la carga de decidir, que es el problema de origen |

Recomiendo A, con B dentro: «Ver todos los pendientes del piso» está siempre a un toque, para que nadie se sienta encerrado.

### 3.7 Costos y riesgos, sin adornos

1. **Es la pieza más grande de las tres**: puntaje, tandas, presencia de cada quien, sondeo, mesa de computadora, medición. Varias semanas, no días.
2. **Las primeras sugerencias serán imperfectas.** Los pesos son una estimación. Hay que mirarlas con usted sobre casos reales antes de soltarlas, y dejar una forma fácil de decir «esto no era lo siguiente».
3. **Faltan los horarios reales** (laboratorio, ventanilla, rayos X). Sin ellos, «faltan 48 min» es inventado. Sigue pendiente de usted desde el 2 de diciembre.
4. **Imprimir desde el teléfono casi nunca se puede.** En modo recorrido, las tareas de «imprimir solicitud» se le ofrecen primero a quien está en la computadora. Si el residente está solo, el teléfono le dirá que hay cosas que solo salen sentado.
5. **Internos**: hoy no existen en la app. Darlos de alta es otra decisión (qué pueden cerrar, si entran a guardias). Propongo salir solo con residentes (pregunta 4).
6. **Tomar y no hacer.** Alguien toca «Empezar» y se va a comer: la tanda queda secuestrada hasta 45 minutos. A los 35 pregunta «¿Sigues con esto?».
7. **Costo de servidor**: con ocho personas activas son unas 60 consultas ligeras por minuto. Cabe hoy; se revisa al sumar unidades.

### 3.8 Datos, a grandes rasgos

Lo que ya dice la especificación (§3.1 y §3.2), sin cambios de fondo: tres tablas nuevas (aplazamientos, presencias, sugerencias mostradas) y una chica para clasificar los «Otro»; una lectura única del estado y una función barata de «¿cambió algo?». Todas con unidad y servicio obligatorios, RLS forzado, sin borrar, funciones que toman el servicio de la sesión, la tarea que suelta tomas viejas yendo servicio por servicio, y prueba SQL de dos unidades. **El puntaje no vive en la base**: es lógica pura con sus pruebas, para poder ajustarlo sin migraciones.

Lo único que agrega este documento: el modo guarda **en qué pendiente iba cada quien** (sale de sus tomas vigentes; no hace falta tabla).

---

## 4. Un solo motor para las tres

Para que no haya tres criterios distintos de «qué importa»:

- **El orden** lo calcula un solo lugar (`src/lib/dominio/pendientera/`). Lo usan: el modo pendientes (qué tarea sigue), la tarjeta «Ahora» (la primera), la tarjeta del pase (qué tres pendientes enseña) y las líneas de resumen de las secciones plegadas.
- **Completar un pendiente** es siempre la misma hoja (`CicloPendiente`), se abra desde donde se abra.
- **Agregar un pendiente** es siempre la misma hoja nueva, en el pase y en la ficha.
- **La pelota** de las valoraciones se calcula una vez (flujo de valoraciones) y se pinta igual en la ficha, el pase, «Les falta algo» y el modo.

Y el día queda así: **entrega de guardia** (lo nuevo de la noche) → **pase de visita** (se ve a todos y nacen los pendientes) → **modo pendientes** (se resuelven; por la tarde, lo de recabar) → el **Resumen** como panorama en cualquier momento.

---

## 5. Secciones plegadas en Resumen de piso

### 5.1 Lo que dijo Ángel y cómo queda

Hoy hay ocho o nueve bloques abiertos: «un bombardeo visual» que «puede causar ansiedad». Plegados, con título en grande; cada quien abre lo que quiere. Abiertos solo **Prioritarios del jefe** y **El piso ahora**. «Esto debe aplicar a toda la aplicación.»

### 5.2 Lista exacta de secciones

Las mismas para todos los roles. En el teléfono, en este orden:

| # | Sección | De fábrica | Se puede plegar |
|---|---|---|---|
| — | **Prioritarios del jefe** (franja roja; uno a la vista y «y N más») | Abierta | **No.** Por decisión suya, queda fija hasta resolverse. Si no hay ninguno, no aparece |
| — | **Tarjeta «Ahora»** | A la vista | No es una sección: es una tarjeta con un botón. Ver pregunta 6 |
| 1 | **El piso ahora** | **Abierta** | Sí |
| 2 | Requiere atención | Plegada | Sí |
| 3 | Listos para programar | Plegada | Sí |
| 4 | Les falta algo | Plegada | Sí |
| 5 | Preparar para mañana | Plegada | Sí |
| 6 | Programados | Plegada | Sí |
| 7 | Salidas | Plegada | Sí |
| 8 | Pendientes del piso | Plegada | Sí |
| 9 | Cómo va la guardia | Plegada | Sí |

Diferencias por rol, todas pequeñas:
- **Residente**: «Ahora» es su siguiente paso y la puerta al modo pendientes.
- **Médico de base**: «Ahora» es «Tus pacientes». Las líneas de «Requiere atención», «Listos para programar» y «Les falta algo» agregan al final **«· N son tus pacientes»** cuando los hay.
- **Jefe**: «Ahora» es «Lo atorado». En «Cómo va la guardia» ve además «No se entregó» (como hoy, solo él y esa guardia).

En computadora se conserva el acomodo aprobado (franja y tres columnas). Cada bloque plegado ocupa un renglón; al abrirlo crece en su lugar (maqueta, última pantalla).

### 5.3 Texto de cada título plegado y regla de rojo

Cada título lleva: **nombre · cuenta · una línea**. La línea se arma con las dos o tres cosas más importantes, de más a menos grave, separadas por « · ». Si no cabe, se corta en la segunda.

| Sección | Cuenta | Línea (ejemplo exacto) | Se pone en rojo cuando… | Vacía |
|---|---|---|---|---|
| El piso ahora | pacientes | «34 de 36 camas · 3 esperan cama» | alguien espera cama más del umbral: «1 espera cama hace 14 h» | — |
| Requiere atención | renglones | «4 graves · 3 caderas pasan de 48 h» | hay graves, caderas de más de 48 h, espera de cama o salida de la unidad pasadas del umbral, o entrega de guardia vencida | «Nada requiere atención» |
| Listos para programar | pacientes | «6 sin fecha · 2 con recomendaciones» | a uno le vencen los laboratorios en 3 días o menos: «1 con laboratorios por vencer» | «Nadie espera fecha» |
| Les falta algo | pacientes | «3 a un solo paso · 4 falta que pidamos» | la pelota es nuestra hace más de 12 h: «2 sin pedir hace más de 12 h» | «A nadie le falta nada» |
| Preparar para mañana | pacientes | «5 se operan mañana · 1 sin ayuno indicado» | falta algo de la preparación y ya pasó la hora de corte (de fábrica 18:00): «1 sin ayuno indicado» | «Nadie se opera mañana» |
| Programados | pacientes | «3 hoy · 5 mañana · 2 con recomendaciones» | un programado de hoy o mañana perdió su protocolo: «1 con laboratorios vencidos» | «Sin programados» |
| Salidas | pacientes | «2 por egresar hoy · 1 alta detenida · 3 prealtas» | hay un alta detenida de más de un día: «1 alta detenida hace 2 días» | «Sin salidas por ahora» |
| Pendientes del piso | abiertos | «12 por pedir · 18 por recabar · 6 pasan de 72 h» | hay un pendiente de tipo urgente que nadie ha tomado: «1 transfusión sin tomar» | «Sin pendientes abiertos» |
| Cómo va la guardia | letra de la guardia | «12 de 19 hechos · entrega a las 08:00» | la entrega no se hizo (solo lo ven el jefe y esa guardia) | — |

**Qué es «en rojo»**: un punto rojo junto al título, la cuenta en pastilla roja y la línea en rojo **empezando por lo urgente**. No es solo color: cambia el texto, así que también lo distingue quien no ve bien el rojo y quien usa lector de pantalla.

**Por qué la regla es tan corta.** «Pendientes del piso» **no** se pone en rojo por antigüedad: con 40 pacientes siempre hay alguno de más de 72 horas, y un rojo permanente deja de verse. La antigüedad va en la línea, en gris.

### 5.4 Que nada urgente quede escondido

1. Los **prioritarios del jefe no se pliegan** nunca.
2. La tarjeta **«Ahora»** sigue a la vista.
3. Todo renglón rojo de adentro **pinta de rojo su título** y aparece en su línea. Esto se comprueba con una prueba automática: «todo renglón rojo pertenece a una sección cuyo título está en rojo».
4. La cuenta está siempre visible, plegada o no.
5. Las secciones **no cambian de lugar** ni desaparecen cuando están vacías (se apagan), para que el ojo las encuentre siempre en el mismo sitio.

### 5.5 ¿Se recuerda lo que cada quien dejó abierto?

| | **A. Se recuerda por persona, en ese aparato** (recomendado) | B. Se recuerda por persona en todos sus aparatos | C. Siempre de fábrica |
|---|---|---|---|
| Cómo | Se guarda en el aparato, separado por persona (como los borradores de embudo) | Se guarda en la base, como «Mi vista» del censo | No se guarda nada |
| A favor | No toca la base; en la computadora compartida cada quien tiene lo suyo; el teléfono y la computadora pueden diferir, que es lo natural | Lo mismo en todos lados | Nadie vuelve nunca al bombardeo |
| En contra | Al cambiar de teléfono se pierde | Migración y prueba; teléfono y computadora querrían cosas distintas | Quien siempre abre «Listos» lo abre a diario: fricción |

Con A o B hay un riesgo real: alguien abre todo una vez y vuelve al bombardeo para siempre sin darse cuenta. Por eso abajo hay un enlace **«Volver a como viene de fábrica»**.

### 5.6 Dos caminos para lo urgente

| | **A. Título en rojo con su línea** (recomendado) | B. La sección se abre sola cuando hay algo rojo |
|---|---|---|
| A favor | Respeta «plegado»; el aviso cabe en un renglón | Imposible no verlo |
| En contra | Depende de que la regla de rojo sea buena | Casi siempre hay algo rojo: «Requiere atención» estaría abierta siempre y se pierde lo ganado |

### 5.7 «Esto debe aplicar a toda la aplicación»

Se construye **una sola pieza** (título grande, cuenta, línea, rojo, se recuerda) y se estrena en Resumen de piso. Después, en entregas aparte y cada una con su lista de qué abre de fábrica: la ficha del paciente (laboratorios, valoraciones, adjuntos, registro), el tablero del servicio y la entrega de guardia. No propongo hacerlo todo de golpe: cada pantalla necesita decidir qué queda abierto, y esa decisión es suya.

### 5.8 Costos y riesgos, sin adornos

1. **Las líneas de resumen son lógica nueva.** Nueve frases que deben coincidir siempre con lo de adentro. Se calculan con los mismos datos que el contenido y llevan pruebas; aun así es el lugar más probable de un error tonto («dice 4 graves y adentro hay 3»).
2. **Un toque más** para llegar a lo que hoy está a la vista. Es el precio de quitar el bombardeo.
3. **En computadora la pantalla se verá vacía** las primeras veces. Es intencional, pero puede extrañar.
4. **El rojo de «Preparar para mañana»** usa una hora de corte de fábrica (18:00) mientras no tengamos sus horarios.
5. **No ahorra tiempo de carga**: los datos se leen igual; solo se dibuja menos.

### 5.9 Datos

Ninguno con la opción A. Con la B: una preferencia por persona y servicio, con las reglas de siempre.

---

## 6. Entregas chicas y orden sugerido

| # | Entrega | Qué ve Ángel al terminar | Base de datos | Depende de |
|---|---|---|---|---|
| **S1** | Secciones plegadas en Resumen de piso | Dos abiertas, ocho plegadas con cuenta, línea y rojo; se recuerda por persona en el aparato | No | Nada |
| **V1** | Pase de visita: la tarjeta y deslizar | Entrar desde Resumen y desde una cama; tarjeta completa; deslizar, flechas, teclado; ida y vuelta al censo; completar un pendiente desde su renglón; «Sigue igual» | No | Nada |
| **V2** | Agregar y asignar en un paso | La hoja «＋ Pendiente» con «¿Para quién?» y «Prioritario»; la misma hoja en la ficha (resuelve lo que pidió el jefe el 3 dic); marca «nació en el pase» | Poco | Nada |
| **V3** | Visto y retomar | «Visto ›», tira de puntos, «Faltan de ver», «Continuar en la 305» en Resumen, registro en la ficha | Sí (tabla de vistos, prueba de dos unidades) | V1 |
| **V4** | Pase en computadora y lo del jefe | Mesa con lista y tarjeta grande; línea «Pase de hoy» y «no se vieron ayer» en la entrega | Lectura | V3 |
| **M1** | El cerebro del modo | Nada en pantalla todavía, salvo que «Ahora» ya sugiere con el cálculo nuevo; se revisan con usted las sugerencias sobre el piso de prueba | Lectura | **Valoraciones 3** (madre viva e hijos) |
| **M2** | Modo pendientes en teléfono | Pantalla completa; tanda; un pendiente a la vez; Empezar, Hecho, No ahora; prioritario que interrumpe; al corriente | Sí (aplazamientos) | M1 |
| **M3** | Coordinación y mesa de computadora | Ver al compañero, relevos, mesa de tres columnas con teclado | Sí (presencias) | M2 |
| **M4** | Medición y tablero del jefe | Avance, atorados con motivo, «¿sirve?» | Sí (sugerencias) | M3 |
| **S2** | Secciones plegadas en otras pantallas | Ficha, tablero, entrega | No | S1 |

**Orden recomendado:** S1 → V1 → V2 → V3 → V4 → M1 → M2 → M3 → M4, con S2 cuando haya hueco. S1 y V1 pueden empezar ya, en paralelo con valoraciones.

Cada entrega pasa `lint`, `tipos`, `pruebas`, `build` y, si toca SQL, `bd:todo`.

### Dependencias con el flujo de valoraciones (en construcción)

| De valoraciones | La necesita | Mientras no esté |
|---|---|---|
| Entregas 1 y 2 (recomendaciones a la vista, programar sin pregunta) — **ya integradas** | Tarjeta del pase; líneas de «Listos» y «Programados» | — |
| Entrega 3 (la valoración no se cierra con «no apto»; hijos; «Pedir revaloración») | M1: el orden del modo cuenta con esos pendientes | El modo no debe salir antes: ordenaría mal justo lo que más importa |
| Entrega 6 (la pelota a la vista) | Franja «Quién tiene la pelota» del pase; línea de «Les falta algo» («4 falta que pidamos») y su regla de rojo | La franja dice «Le falta: …» y la línea dice «3 a un solo paso»; el rojo usa «solicitud sin recabar hace más de 12 h» |

**Choque de archivos:** V2 toca `Ficha.tsx` (agregar pendiente), que también están tocando quienes construyen valoraciones. Conviene hacer V2 cuando la entrega 3 de valoraciones esté integrada, o coordinarlo.

---

## 7. Preguntas que solo Ángel puede contestar

La primera opción es la recomendada.

1. **Orden del pase de visita.**
   a) Por cama; los que esperan cama, al final. b) Graves primero y luego por cama. c) Que cada quien elija y se recuerde.

2. **«Visto».**
   a) Lo marca con un toque quien lleva el teléfono; si pasan juntos, vale el de uno. b) Se marca solo al pasar la tarjeta. c) No registrar vistos: el pase es solo para ver y agregar.

3. **«Sigue igual» en el pase: ¿quién puede?**
   a) Residentes y jefe, como hoy. b) También el médico de base en sus pacientes. c) Nadie desde el pase; solo desde la lista de siempre.

4. **Internos en el modo pendientes.** Hoy la app no tiene internos.
   a) Salir solo con residentes; los internos, en una entrega aparte cuando usted diga qué pueden cerrar. b) Darlos de alta ya, con lo mismo que un residente. c) Darlos de alta ya, sin poder capturar valoraciones ni resultados.

5. **«No ahora».**
   a) Como ya quedó: «Más tarde» sin motivo; «No se pudo» con motivo. b) Siempre con motivo, también «Más tarde».

6. **La tarjeta «Ahora» en el Resumen plegado.**
   a) Se queda a la vista, arriba: es un solo botón y es la puerta al modo pendientes. b) También se pliega.

7. **Lo que cada quien deja abierto en el Resumen.**
   a) Se recuerda por persona en ese aparato. b) Se recuerda por persona en todos sus aparatos. c) No se recuerda: siempre abre de fábrica.

Sigue pendiente de antes, y ahora estorba más: **los horarios reales del hospital** (hasta qué hora recibe laboratorio, ventanilla, rayos X; a qué hora se indica el ayuno).

---

## 8. Lo que no se propone

- **Avisos repetidos** durante el pase («te faltan 5»). Consta en la entrega del día siguiente y ya.
- **Amarrar el pase al R1** o a un rol. Lo usa quien lo abra.
- **Reconocimiento de voz propio**, por lo dicho en §2.5.
- **Repartir tareas automáticamente** entre residentes. Argus sugiere; cada quien toma.
- **Modo pendientes para el jefe o el médico de base.** Decisión suya.
- **Nada** que envíe, lea o copie de sistemas del Instituto. Las solicitudes se imprimen y se entregan en papel.
