# Diagnóstico de consumo después del despliegue — 30/11/2026

## Evidencia obtenida en producción

Consultas de solo lectura realizadas el 30 de noviembre de 2026, aproximadamente a las 20:39–20:49 de Lima. No se realizó push, despliegue, cambio IAM, activación de APIs ni modificación de facturación.

| Comprobación | Resultado real | Qué demuestra |
| --- | --- | --- |
| API de despliegues Vercel | HTTP 200, producción READY, commit `2d88e48` | Se identificó el código activo; no se confunde con los cambios locales de esta etapa. |
| Política IAM del proyecto | HTTP 200; binding sin condición al subject exacto de producción | El script IAM sí se aplicó al miembro esperado. |
| Rol personalizado | HTTP 200; solo `monitoring.timeSeries.list`; no eliminado | No falta la asignación declarada y no procede conceder Owner/Editor por suposición. |
| Proveedor WIF | HTTP 200, ACTIVE, `google.subject = assertion.sub`; condición restringida al equipo/proyecto y production/development esperados | La configuración existe. No prueba los claims emitidos por una función concreta. |
| Vercel CLI, logs de 24 h | HTTP 400, `bad_request`, fuera de retención Hobby | El rechazo corresponde a retención de logs, no a Monitoring ni a métricas. |
| Vercel CLI, logs de 30 min | Consulta aceptada; sin eventos de analítica | El código publicado no registra las causas capturadas. Se encontraron advertencias KaTeX ajenas a consumo; no explican estos fallos. |
| API real de tiempo real sin sesión | HTTP 401, sesión requerida | El acceso administrativo se mantiene protegido. El token de Vercel CLI no equivale a una sesión administradora Firebase. |

No se obtuvo una sesión administradora del navegador: la herramienta de control devuelve “native pipe unavailable”. No se copian perfiles, cookies ni sesiones personales a producción. Tampoco se forja una identidad OIDC de producción usando un token de desarrollo.

**Pendiente:** observar la identidad temporal emitida dentro de la función, la respuesta real de Monitoring para ella y la ejecución real del binario en Linux. No se atribuye a estas consultas un 403 histórico obtenido con otra identidad. Los tests locales de Windows no satisfacen esta verificación.

## Correcciones preparadas

- Se conservan únicamente códigos y campos seguros de error de Google (HTTP, estado, razón, permiso, exigencia explícita de facturación). Nunca se registran cuerpos completos, JWT, cabeceras, correos ni claves.
- Los fallos del ejecutable distinguen ausencia (`ENOENT`), permiso (`EACCES`), salida de CLI, señal, tiempo agotado y códigos documentados del sobre JSON de la CLI. El proceso tiene HOME y configuración temporales; se conserva el filtrado de variables y la limpieza.
- Nuevo endpoint administrativo `/api/analytics-diagnostics`: obtiene la identidad real de producción, prueba WIF directo y Monitoring, comprueba archivo y permiso de ejecución del binario, ejecuta `--version` y consulta las métricas recientes con la CLI oficial. No usa APIs privadas ni escribe en Firestore. Cada resultado tiene su estado; deben revisarse también los resultados internos de Monitoring y métricas.
- Nueva versión de la clave de caché de Recursos, para no heredar durante una hora los fallos guardados por el despliegue anterior. El diagnóstico no depende de esa caché persistida.
- No se ha identificado un permiso adicional necesario. Se conserva el rol mínimo asignado, sin ampliarlo ante un error cuya respuesta aún no se ha observado.

La comprobación temprana de los claims solo detecta errores de configuración. Google STS verifica el JWT y las condiciones del proveedor; IAM autoriza cada consulta. La ruta administrativa valida previamente la sesión y el rol.

## Interfaz y actualización

Recursos usa columnas con tarjetas de altura independiente y detalles accesibles. Google Analytics muestra inicialmente solo cuotas diarias Core/Realtime; se mantienen las demás métricas y la configuración por proveedor. Se muestran unidades CPU-h y GB-h junto a los valores. El saldo conocido, el límite verificado y el consumo desconocido se distinguen sin deducir ceros. Las métricas recientes Vercel no se extrapolan al mes ni reciben límites mensuales.

La causa reproducida del botón era un cooldown calculado con `Date.now()` sin un reloj que provocase renderizados. La actualización automática fija podía renovar el cooldown antes de que el usuario pudiera actuar; solo las peticiones manuales activaban el estado de carga. Ambos paneles comparten ahora la consulta activa, tienen reloj de cuenta regresiva, carga durante toda petición, espera corta tras error y conservación del informe exitoso. La actualización automática se programa después de completar la consulta, como mínimo 65 segundos después, y respeta la visibilidad. El servidor conserva deduplicación y caché de éxito de 60 s, con espera de error de 10 s. La hora visible de tiempo real procede de su propio informe.

## Verificación y publicación

Pruebas automatizadas de cuotas, aislamiento OIDC, códigos seguros, reintentos, autorización y empaquetado; compilación local con Node 22. Chromium con una instantánea auténtica de API a 1280, 768 y 390 px: capturas completas, sin desbordamiento horizontal, separación entre tarjetas de una columna de 16 px y dos métricas GA4 visibles al inicio. Probados cuenta regresiva, doble clic, reintento tras 503 y conservación de la última lectura. Los plazos del servidor simulado se acortan para probar la interacción; no se inventan consumos. Las capturas locales están en `.tmp/analytics-validation/*-resources-full.png`; no representan consultas actuales de producción.

Para terminar la verificación:

1. Publicar estos cambios mediante el procedimiento habitual, después de autorizar el push/despliegue. El proyecto declara Node 22; compilar con esa herramienta para evitar que el adaptador antiguo seleccione Node 18 al usar Node 24 localmente.
2. Iniciar sesión como administrador en el dominio publicado y abrir `/api/analytics-diagnostics` en el mismo navegador.
3. Comprobar `environment: production`, los checks de identidad, cada respuesta interna de Monitoring, y `vercel.result.binary` con `platform: linux`, `executable: true` y versión. Después comprobar `vercel.result.metrics.ok`, recursos e intervalos. `ok` del contenedor exterior solo indica que se ejecutó ese bloque, no que sus subconsultas tuvieron éxito.
4. Si falla, compartir únicamente el JSON del diagnóstico y consultar los eventos de los últimos 30 minutos inmediatamente. No compartir credenciales. Ejecutar `node scripts/diagnose-analytics-deployment.mjs --live` permite repetir la inspección de logs/IAM desde la estación de trabajo.
5. Abrir Recursos y actualizar una vez; comprobar las fechas reales de las observaciones. Las lecturas recientes Vercel son del proyecto y no confirman el consumo mensual completo del equipo.

Referencias oficiales: [Vercel logs](https://vercel.com/docs/cli/logs), [OIDC y claims](https://vercel.com/docs/oidc/reference), [unidades y cuotas Hobby](https://vercel.com/docs/plans/hobby), [CPU y memoria de funciones](https://vercel.com/docs/functions/usage-and-pricing).
