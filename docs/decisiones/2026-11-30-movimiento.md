# Movimiento: fluidez y salidas limpias (Ángel, 30 nov)

Tras ver la app instalada en una Mac con pantalla retina (video del embudo de entrega de guardia), Ángel fija estas metas para toda la plataforma:

- **Fluidez de 60 a 120 cuadros por segundo.** 120 donde la pantalla lo soporte; 60 firmes como piso.
- **Salidas pulidas.** Todo lo que sale de pantalla lo hace con su desvanecimiento; nunca quedan dos textos encimados ni contenido "impreso" detrás del que entra.
- **Universal.** Aunque el diseño es tipo iOS, debe verse y moverse bien en la mayoría de los dispositivos actuales (Windows, Linux, Android, Mac, iPhone; equipos modestos como la computadora del piso), con degradación elegante donde el equipo no alcance.
- Se revisa de manera global, no solo el embudo donde se vio.

Defecto que lo originó: al cambiar de paso, el contenido saliente seguía opaco mientras el entrante ya estaba encima y medio transparente, con el botón del pie duplicado.

## Rendimiento primero y niveles de efectos (Ángel, 30 nov)

- **Primero el rendimiento, luego la estética.** En un equipo bueno, toda la estética; en uno muy limitado (poca memoria, navegador limitado, gráficos débiles), lo más simple que haga falta para que vaya rápido. Debe funcionar "hasta en un cacahuate".
- **Sin meter mucha complejidad** en la detección: hay que cotejar el costo y quedarse con lo que convenga.

Propuesta del orquestador, aceptada para construir y evaluar: tres niveles de efectos (Completo, Ligero, Mínimo) resueltos en el sistema de diseño; selección con tres señales baratas (lo que declara el equipo, una medición única al abrir, e interruptor manual "Efectos: Automático · Completos · Sencillos" en la pantalla de Tema, que manda sobre la detección); sin ajuste en vivo cuadro por cuadro. El nivel se guarda por dispositivo.
