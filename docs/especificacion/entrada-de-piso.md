# Resumen de piso con los pendientes primero

**Estado:** maqueta aprobada por Ángel (30-dic-2026). **Ángel dio la salida para construirla el 30-dic-2026** (por el Project Manager, 05:32 UTC).
**Maqueta:** https://claude.ai/artifact/SY1cmoCVQ7vzwSfsausxDU

## Qué pidió Ángel
- «los pendientes directamente tienen que tomar un papel protagónico para los residentes»; lo que ve el jefe se queda en la pantalla.
- Sobre la primera maqueta: «EN LUGAR DE ESO QUIERO QUE EN RESUMEN DE PISO APAREZCAN CUANTOS PACIENTES TIENEN PENDIENTES HAY O SI HAY PENDIENTES PRIORITARIOS QUE TERMINAR, Y OFRECER ENTRAR A PENDIENTES A HACERLOS».

## Lo aprobado
1. **Residente:** el bloque va primero y en grande: «9 pacientes con pendientes», «2 prioritarios por terminar» en rojo y el botón «Ir a Pendientes». Lo demás del resumen queda debajo.
2. **Jefe y médicos de base:** lo mismo entre sí, en dos líneas.
3. **Sin prioritarios:** «Sin prioritarios». **Sin nada:** «Ningún paciente con pendientes».
4. **Toques:** uno entra a «Pendientes», con todos los del piso, también al médico de base (hoy le abre en «Míos» si tiene alguno; se usa el filtro «todos»). Tocar los prioritarios lleva a `/pendientes?filtro=prioritarios`.
5. **Para no repetir el mismo dato:**
   - La franja roja de prioritarios pasa al bloque, con su «Hecho» o «Voy yo»; su «y N más» se ve en la lista de prioritarios.
   - «Pendientes del piso» se queda abajo, por tipo y los más antiguos, sin el total; sin pendientes, no sale.
   - Al residente sin pendientes se le quita «Piso al corriente».
   - «Entrar a modo pendientes» sigue, con el botón más suave.

## Descartado (no se construye)
Lista de pendientes por cama en el resumen y completar ahí mismo, para residentes y para el jefe.

## Al construir
- Ningún dato nuevo de la base: Resumen ya lee todo.
- Medir el tiempo de apertura contra el de hoy: no debe tardar más.
- La franja conserva las reglas y frenos de «Pendientes», incluido el del doble toque.
- Compatible con el conector MCP: las cuentas salen de `src/lib`, no de la pantalla.
