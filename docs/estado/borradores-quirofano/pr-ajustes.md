## Qué cambia

Fase 1 de guardados en Quirófano, segundo de 5 PR: **los ajustes** (pedido 2026-12-26-22; orden en `docs/propuestas/fase-1-quirofano.md`). Va después del 257 y con el **interruptor apagado**.

**Con el interruptor encendido, para dos personas que configuran a la vez:**

1. **Horario del hospital y de cada sala, reglas y nombre de la sala:** cada hora y cada regla se compara por su lado. Si cambian horas distintas, se quedan las dos.
2. **Servicios del hospital y vigencias:** al marcar y desmarcar se aplica solo lo que esa persona cambió; el servicio que otra acaba de agregar se queda. Nombre, siglas, color e icono chocan solo si es el mismo dato.
3. **Días, servicios y cierres de una sala, y festivos:** lo mismo. «Deshacer» regresa solo lo que ese guardado cambió, en un paso, y no se ofrece si no cambió nada.
4. Si las dos cambian lo mismo, la segunda ve qué hay, quién y cuándo. «Dejar…» suelta solo ese dato y guarda lo demás; la X no guarda y conserva lo escrito. Quien modera la colegiada sin jefatura también se compara.

**Repetir un guardado cuya respuesta se perdió** (Ana guarda, se corta la señal, Beto cambia ese dato, Ana vuelve a tocar «Guardar»): ya no contesta «listo» en falso, en la ficha, códigos, requisitos, anestesiólogo, procedencia, cola y todos los ajustes. Usa la pieza de Base (1367); `app.quirofano_revisar` solo junta la primera vez y la repetida.

- Si sigue lo que Ana dejó, contesta «listo» sin escribir otra vez.
- Si no, sale la tarjeta, encendido o apagado. «Poner…» guarda, con otra clave.
- Apagado, donde la pantalla manda la versión (ficha, reglas, horario, días y servicios de la sala), se rechaza una vez, se vuelve a leer y el siguiente intento guarda. El código también se rechaza y se vuelve a leer, pero apagado no se corrige desde ahí.
- En la cola cuenta también el puro orden. Si una paciente llega o sale, no choca.
- Vale aunque la pantalla no mande lo que vio.
- En los ajustes, al perder la respuesta la hoja sigue abierta con lo escrito. Antes, «Cerrar por fecha» decía que la sala ya estaba cerrada sin saberlo.

**Vale también con el interruptor apagado:**

- El material de una cirugía se decide por su propio pedido, no por el paciente, y lo que falta se dice una vez.
- Enlace del día: dice que está apagado o sin conexión aunque su programa no cargue, y lo que pide responde con las mismas cabeceras que la página. El QR ya no dice «no está registrado» cuando falló la lectura.
- Configuración (Salas y horario, Servicios, Colegiada y Festivos): lo que otra persona cambia antes de quedar conectada en vivo ya se ve sin recargar.

Trae además arreglos de pruebas inestables de Quirófano (`mesa-telefono`, `mesa-configuracion`, solicitud externa y las de dos personas).

**Migraciones: 1463, 1464, 1465, 1469 y 1478, números provisionales.** No crean tablas. La 1478 parte de la definición vigente de las funciones de 1361, 1362 y 1363 y falla si ya no es la esperada. Conservan lo que hacían las funciones para quien no mande lo nuevo.

## Cómo se probó

@@PRUEBAS@@

**No se probó** en Safari ni en un teléfono real, ni se midieron tiempos. Las demás e2e no se corrieron aquí.

**Queda pendiente:** apagado, un código de cirugía que otra persona ya cambió se rechaza sin enseñar la tarjeta, porque apagado no se puede corregir desde ahí.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Guardar en estas pantallas, sin choque | igual | igual |

## Lista de RLS (si crea o cambia tablas)

- [x] Las migraciones son nuevas y no modifican las fusionadas; no crean tablas.
- [x] La unidad y el servicio salen de la sesión.
- [x] Prueba con dos unidades: la vecina no ve ni toca nada, tampoco por el aviso de choque.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env`.

https://claude.ai/code/session_01SFKuRWs5cd9RVzFAgmdX45

🤖 Generated with [Claude Code](https://claude.com/claude-code)
