# Reingreso por afiliación y cuelgue del ingreso — 3 de diciembre de 2026

Dicho por Ángel al probar la tanda en staging.

## Defecto: la aplicación se cuelga

Pasos (le pasó dos veces): dar de alta voluntaria a un paciente y llenar los datos → regresar al censo → abrir «Ingresar». Queda la pantalla en blanco, no aparece el embudo de ingreso y hay que cerrar la aplicación instalada.

## Reingreso

1. **El número de afiliación es lo primero que pide el embudo de ingreso.** Si el paciente ya existe, se cargan solos el nombre, la edad, el agregado y los demás datos. Motivo: hoy se puede escribir mal el nombre y el sistema reingresa al paciente con el nombre equivocado.
2. **Defecto:** el embudo anuncia «regresa con su médico tratante» pero al avanzar asigna el tratante por rol.
3. **Decisión:** todo paciente que llega por urgencias, aunque sea reingreso, se asigna por rol, como hoy. Solo se marca «Reingreso»; se quita el aviso de que regresa con su tratante. Lo de consulta externa (lo manda su mismo médico) no se construye ahora: «son capas de complejidad que no aportan nada».
4. El código debe quedar limpio: sin restos de la regla anterior.

Esto sustituye lo acordado antes sobre que el reingreso regresa con su tratante.
