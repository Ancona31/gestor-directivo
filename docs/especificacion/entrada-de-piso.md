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

## Lo que la maqueta no enseña (resuelto al construir; el Project Manager se lo cuenta a Ángel)
- **La cuenta es la del filtro.** «N prioritarios por terminar» usa la regla del filtro «Prioritarios» de «Pendientes» (`esPrioritarioPorTerminar`): lo que el jefe marcó como prioritario y lo que pidió el jefe. Así el número es el que se ve al entrar. Si solo hay de lo segundo, sale el renglón con el número, sin «Hecho» ni «Voy yo».
- **Un solo botón relleno por pantalla.** Para el residente es «Ir a Pendientes»; «Entregar guardia», «Recibido», «Continuar» y «Entrar a modo pendientes» van en tono suave. Sin pendientes, esos quedan como antes.
- **«No se pudo» y la nota del jefe** siguen, dentro del panel rojo.
- El residente nunca ve «Piso al corriente»: con pendientes contradiría el número.
- «N camas», en «Pendientes» de computadora, cuenta también las que ya terminaron todo y puede ser mayor que «N pacientes con pendientes». No se cambió.

## Descartado (no se construye)
Lista de pendientes por cama en el resumen y completar ahí mismo, para residentes y para el jefe.

## Al construir
- Ningún dato nuevo de la base: Resumen ya lee todo.
- Medir el tiempo de apertura contra el de hoy: no debe tardar más.
- La franja conserva las reglas y frenos de «Pendientes», incluido el del doble toque.
- Compatible con el conector MCP: las cuentas salen de `src/lib`, no de la pantalla.

## Medición de la apertura
`e2e/medicion-entrada.spec.ts` mide, con 20 pacientes ficticios, para residente y jefe, en computadora y en teléfono con el procesador 4 veces más lento: recargar Resumen, llegar a él con un toque desde el censo y cuántas consultas hace la app a la base.

Va contra un Supabase propio, no el compartido de 54322. No basta una base suelta (`BD_LOCAL`): la app necesita también el acceso y la API. Para tener uno: copiar `supabase/` a otra carpeta, cambiar en su `config.toml` el `project_id` y los puertos (aquí, API 64331, base 64332 y sombra 64330), `supabase start` ahí y aplicar `supabase/local/rol_pruebas_e2e.sql`. `develop` y esta rama se compilan cada una en su árbol con esa dirección y esa clave, y se corren alternadas, sin nada más en la máquina:

```bash
# Al árbol de develop se le copian antes, de esta rama: e2e/medicion-entrada.spec.ts y, de e2e/apoyo, otro-paciente.ts y supabase.ts.
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:64331 SUPABASE_BD_PUERTO=64332
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SECRET_KEY=… SUPABASE_JWT_SECRET=…   # de `supabase status -o env`
export ACCESO_PIMIENTA="$(head -c 32 /dev/urandom | base64)" E2E_PUERTO=3940
for vuelta in 1 2; do
  for arbol in develop rama; do
    (cd "$arbol" && MEDIR_ENTRADA="$arbol" MEDIR_SALIDA=/tmp/entrada.jsonl npx playwright test medicion-entrada)
  done
done
```

Rendimiento ya la midió: la apertura queda igual que en `develop`.

Abrir la pantalla no agrega lecturas propias, pero en teléfono sí hay una precarga nueva: el enlace a los prioritarios queda a la vista y se pide por adelantado (menos de 1 KB, 2 consultas). Se queda, porque así el primer toque responde de inmediato. Al repetir la medición, pasa si no hay más consultas que esas 2 y si las medianas quedan dentro del rango de `develop`.
