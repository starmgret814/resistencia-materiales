# Analítica y recursos

Estado al 30 de noviembre de 2026. Sección privada: `/workspace-mc361/management/analytics`. La regla privada de caché se publicó con autorización en una etapa anterior. En esta investigación no se hizo push ni despliegue, no se habilitó facturación y no se contrataron planes. La web publicada no se utiliza como evidencia de que los cambios locales actuales ya estén instalados.

## Preparación del traslado a producción: 30/11/2026

Esta ampliación responde al objetivo de consultar las métricas desde el dashboard publicado sin depender de una computadora local. Conserva el desarrollo anterior y separa tres estados: **Vercel ejecutado sin sesión personal y empaquetado localmente**, **Firebase directo preparado pero pendiente de permiso**, y **publicación/verificación remota pendientes**. No se modificaron IAM, planes, facturación, APIs habilitadas ni variables remotas. La revisión de metadatos confirmó que las quince variables privadas de analítica ya existen con destino production, incluidas las sensibles; no se descifraron ni comprobaron sus valores.

### Identidad temporal de Google para Monitoring

La cuenta de servicio actual ya tiene `roles/monitoring.viewer` y el rol de metadatos definido anteriormente. Añadirle Owner, Editor o Firebase Admin no responde al diagnóstico: la consulta impersonada devuelve un rechazo que exige facturación, aun con Monitoring Viewer. Se conservaron esos permisos y no se crearon claves.

Se probó el intercambio **Vercel OIDC → Google STS sin impersonación de cuenta de servicio**, con las credenciales temporales existentes. El intercambio funcionó; `testIamPermissions` devolvió una lista vacía y Monitoring respondió `403 Permission denied`, sin el mensaje de facturación de la cuenta de servicio. La política del proyecto confirmó que no hay asignaciones directas a identidades federadas. Esta prueba utiliza un subject de **development**: no acredita acceso del subject production ni demuestra todavía que, tras concederle permiso, no aparezca otra restricción del proveedor.

Google documenta y recomienda el [acceso directo de identidades federadas a recursos](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-other-providers#direct-resource-access). Se prepara esa vía exclusivamente para Monitoring en production. GA4 y los metadatos mantienen la impersonación existente, porque su autorización y sus APIs son distintas. La caché de tokens distingue ambos propósitos; los tokens se obtienen de la identidad rotatoria de la función y no se guardan de forma permanente. Preview sigue excluido.

| Elemento | Alcance preparado | Justificación |
| --- | --- | --- |
| Permiso de ejecución nuevo | `monitoring.timeSeries.list` | Es el permiso de [`projects.timeSeries.list`](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.timeSeries/list), usado tanto para cuota diaria como almacenamiento. |
| Rol personalizado | `MC361AnalyticsSeriesReader`, solo ese permiso | Evita conceder todas las lecturas de configuración incluidas en Monitoring Viewer. |
| Miembro | `principal://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/subject/owner:TEAM:project:PROJECT:environment:production` | Coincide con `google.subject=assertion.sub`, confirmado al leer el proveedor existente. Restringe equipo, proyecto y entorno. |
| Recurso | Proyecto Google de la plataforma | Monitoring aplica este permiso a nivel de proyecto; el código filtra la base predeterminada y las métricas específicas. El rol permite leer otras series del mismo proyecto: el filtro de código no es una frontera IAM por tipo de métrica. |
| Scope OAuth | `https://www.googleapis.com/auth/monitoring.read` | Lectura, sin scopes de modificación. No sustituye al permiso IAM. |
| Permisos no añadidos | Owner, Editor, Firebase Admin, Token Creator, Service Usage Admin/Consumer, acceso a documentos | No son necesarios para la llamada preparada. No se añade `x-goog-user-project`, que con el proyecto Spark ya produjo rechazo de facturación. |

La persona que realice la configuración necesita `iam.roles.create`, `iam.roles.get`, `resourcemanager.projects.getIamPolicy` y `resourcemanager.projects.setIamPolicy` en el proyecto. **Son permisos del operador de configuración, no de la aplicación.** La aplicación no crea roles ni modifica su propia política. No se elimina el Monitoring Viewer existente de la cuenta de servicio durante esta etapa para no alterar otras funciones antes de comprobar el reemplazo.

El archivo con la asignación exacta se prepara, sin ejecutarlo, mediante:

```powershell
node scripts/prepare-analytics-production.mjs
```

Genera `.tmp/analytics-production/monitoring-production-setup.sh`. Contiene los identificadores concretos del entorno local, sin secretos. Revisar ese archivo y ejecutar su contenido en **Google Cloud Shell** con la cuenta propietaria del proyecto. Solo crea el rol de un permiso y añade la asignación al subject production. Si el rol ya existe, comprueba que no contenga permisos adicionales antes de utilizarlo. No habilita APIs, no toca billing y no otorga acceso a development para facilitar una prueba local.

Tras configurar IAM, la comprobación decisiva debe hacerse con la función publicada y su subject production. Una prueba local con el token development seguirá sin tener el permiso nuevo; esto es intencional. Si la lectura de producción sigue rechazada, se conserva como pendiente y se revisa el error antes de proponer cualquier otro permiso. **No se afirma que el bloqueo de facturación esté resuelto definitivamente con esta alternativa hasta obtener esa lectura.** Las cifras anteriores conservadas no cuentan como éxito de la identidad nueva.

### Vercel en la función publicada, sin sesión personal de CLI

Se examinó el [OpenAPI público oficial](https://openapi.vercel.sh/) y el [SDK oficial](https://github.com/vercel/sdk). Los endpoints `/v2/observability/query` y `/v2/observability/schema/{metricId}` están publicados allí. Su esquema permite consultar los nombres y sus agregaciones; `sum` es la agregación de esos contadores en esta versión, mientras que la CLI actual utiliza `count` en su interfaz nueva. Las cuatro consultas REST correctas de infraestructura devolvieron **402 payment_required** aun para una ventana reciente. No se contrata Plus.

El [código fuente oficial de la CLI](https://github.com/vercel/vercel/blob/main/packages/cli/src/commands/metrics/query.ts) explica la diferencia: la CLI actual usa su interfaz canónica más reciente, no siempre el endpoint REST anterior. Se mantiene el contrato documentado de [`vercel metrics`](https://vercel.com/docs/cli/metrics), sin invocar directamente esa ruta interna no incluida en el OpenAPI consultado.

Una prueba del JWT de workload contra la API Vercel devolvió **403 Not authorized**. El [OIDC de Vercel](https://vercel.com/docs/oidc) está diseñado para federarse con proveedores externos o APIs propias; no se asume que dé permisos sobre la API de control de Vercel. `getVercelToken()` del paquete `@vercel/oidc` lee/renueva una sesión local de CLI: no se utiliza en producción. `exchangeVercelOidcToken()` cambia la audiencia de un JWT, no constituye una concesión de acceso REST. Los flujos OAuth e integraciones documentados requieren su propia instalación/consentimiento y no se presentan como un intercambio automático disponible para este workload.

La vía implementada usa **el token API Vercel ya configurado como variable sensible del servidor**, sin concederle permisos nuevos. El token mantiene las capacidades de su cuenta y ámbito: **no es correcto llamarlo token de solo lectura**. El código fija únicamente comandos de consulta, equipo, proyecto y métricas. La lectura real demuestra que ese token existente ya tiene acceso; no se ha identificado la necesidad de otro permiso Vercel para esas cuatro lecturas. No se crea un nuevo token administrativo ni se cambia el rol del usuario. Su expiración/revocación sigue requiriendo sustitución o rotación en las variables privadas; no depende de mantener una sesión en otra computadora.

Al compilar se copia **únicamente el ejecutable nativo oficial instalado de Vercel CLI 68.0.0** al artefacto de la función. No se incluyen la configuración CLI del usuario, `.env.local`, `auth.json`, cookies, refresh tokens, ni los lectores locales de Firebase. La función ejecuta el binario ya incluido; no descarga herramientas ni ejecuta `npx` durante una petición. El token se pasa con la opción oficial `--token`; no se escribe un archivo de autenticación. La carpeta temporal de trabajo/configuración comienza vacía y se elimina al terminar, incluso si falla. Los errores de subproceso pueden contener sus argumentos: se descartan y solo se devuelven errores fijos. El entorno hijo excluye credenciales Google, Cloudinary, OIDC y demás secretos del proceso.

Se validaron consultas reales sin sesión de CLI y, después, usando **el binario que quedó dentro de la función empaquetada**. Ambas devolvieron solicitudes CDN, invocaciones, CPU y bytes al origen. Esa prueba se ejecutó localmente con el sistema Windows del equipo; **no es una prueba en Vercel/Linux**. Las pruebas aisladas cubren comandos permitidos, ámbitos fijos, separación de secretos, limpieza y errores sin token. La función local empaquetada ocupa aproximadamente 172 MiB, incluyendo el ejecutable de Windows; el tamaño y el ejecutable finales de Linux deben comprobarse en su build.

El [Build Output API de Vercel](https://vercel.com/docs/build-output-api) indica que los binarios deben compilarse/prepararse en Linux con arquitectura compatible. Por ello, publicar desde el repositorio mediante el build Linux normal de Vercel. **No ejecutar `vercel deploy --prebuilt` con la salida creada en Windows.** El paquete obtiene el binario para la plataforma del build y no copia el ejecutable personal instalado fuera del proyecto. El proyecto fija Node 22; el aviso local del adaptador se debe al host Node 24 y no debe utilizarse como certificación del runtime publicado.

Los recursos siguen siendo telemetría de ventanas recientes y de un proyecto, no el saldo mensual de todo Hobby. No se reconstruye un mes a partir de ventanas con huecos ni se mide Fast Data Transfer o memoria por inferencia. La caché actual consulta al abrir/actualizar el dashboard, sin tarea programada ni recolector en una computadora externa.

### Pasos de cierre y estados

1. Revisar y ejecutar en Cloud Shell el archivo de asignación mínima generado anteriormente. Esta es la configuración manual necesaria; no contiene credenciales.
2. Publicar los cambios desde el repositorio para que Vercel haga el build Linux. Las claves de variables necesarias están presentes según la revisión de metadatos; se desconoce si todos sus valores son correctos. No copiar rutas/tokens OIDC locales ni sesiones personales.
3. Abrir el dashboard publicado con una sesión admin, actualizar recursos tras el enfriamiento y comprobar que Firebase informa lectura **directa** reciente. Vercel debe mostrar sus intervalos recientes. Si se conserva una cifra anterior, no se interpreta como prueba del nuevo acceso.
4. Confirmar que facturación permanece deshabilitada. Un rechazo adicional se investiga; no se resuelve concediendo roles generales o vinculando billing.

**Desarrollo:** integración preparada y mejoras anteriores conservadas. **Verificación:** compilación y pruebas aisladas aprobadas; Vercel CLI con token API y sin sesión personal comprobado desde el artefacto empaquetado. STS directo y ausencia de permisos de la identidad de prueba comprobados. **Pendientes:** asignación mínima, lectura real del subject production, build Linux y comprobación del dashboard desplegado. **Publicación:** no realizada en esta etapa.

## Investigación del consumo gratuito: 30/11/2026

Esta etapa revisa y corrige conclusiones anteriores sobre las fuentes de consumo. **Spark no impide toda lectura automática de Monitoring**: la identidad federada de servicio recibió un rechazo, pero la sesión de usuario que ya existía en Firebase CLI pudo leer las métricas del mismo proyecto sin activar facturación. También se encontró telemetría reciente accesible con Vercel CLI en Hobby. No se publicaron estos cambios ni se modificaron cuentas, permisos, APIs habilitadas, facturación, reglas o planes en esta investigación.

### Firebase: cuota real frente a operaciones de documentos

Se confirmaron mediante API `billingEnabled=false`, `freeTier=true` y base `FIRESTORE_NATIVE`, edición estándar. Cloud Monitoring ya estaba habilitado. Se probaron dos identidades existentes: WIF/cuenta de servicio y usuario de Firebase CLI. La primera devolvió HTTP 403 y exigió facturación; la segunda devolvió HTTP 200. Forzar `x-goog-user-project` al propio proyecto Spark también produjo 403 con la identidad de usuario. Esto es coherente con la distinción oficial entre el recurso consultado y el [proyecto consumidor de cuota](https://docs.cloud.google.com/docs/quotas/quota-project); no se ha demostrado que cambiar scopes o conceder más permisos resuelva el rechazo. No se probó ningún proyecto facturable alternativo.

La fuente preferida para el consumo diario es la métrica pública [`serviceruntime.googleapis.com/quota/rate/net_usage`](https://docs.cloud.google.com/monitoring/api/metrics_gcp_p_z#serviceruntime), tipo DELTA, filtrada por proyecto, servicio Firestore y `quota_metric`:

- `firestore.googleapis.com/read_operations_per_project`.
- `firestore.googleapis.com/write_operations_per_project`.
- `firestore.googleapis.com/delete_operations_per_project`.

Se suman intervalos cerrados desde medianoche en `America/Los_Angeles`, con su cambio de horario estacional, hasta un corte de quince minutos que deja al menos cinco minutos para procesamiento. La ausencia de una serie se conserva como desconocida. Las respuestas paginadas o con intervalos incompatibles no se utilizan como totales completos.

Una comparación real, con corte **30/11/2026 a las 19:30 de Lima** —01/12 a las 00:30 UTC—, obtuvo:

| Recurso | Cuota consumida | Operaciones de documentos del mismo intervalo | Límite gratuito documentado |
| --- | ---: | ---: | ---: |
| Lecturas | 3.082 | 2.688 | 50.000 por día del Pacífico |
| Escrituras | 88 | 88 | 20.000 por día del Pacífico |
| Eliminaciones | Sin serie | Sin serie | 20.000 por día del Pacífico |
| Datos e índices | 2.065.584 bytes, muestra a las 19:38 de Lima | No aplica | 1 GiB |

Los valores cambian con la actividad del proyecto. Las primeras pruebas de operaciones, a las 19:15, devolvieron 2.343 lecturas y 83 escrituras; no deben confundirse con la comparación posterior ni con contadores de cuota. En el corte comparado, la cuota de lecturas corresponde al 6,164 % del límite y la de escrituras al 0,44 %. Son valores derivados hasta el corte, no una promesa de saldo en tiempo real ni una fecha estimada de agotamiento.

Las métricas `firestore.googleapis.com/document/*_ops_count` quedan como alternativa **operativa**, identificada expresamente; no producen porcentaje, saldo exacto ni proyección de agotamiento. Firebase documenta [diferencias entre operaciones y consumo facturable](https://firebase.google.com/docs/firestore/monitor-usage), entre ellas consultas vacías y lecturas de índices. El almacenamiento utiliza las muestras originales de `storage/data_and_index_storage_bytes`, conservando su fecha; no suma tamaños históricos ni atribuye al dato la hora de consulta.

### Automatización local comprobada

En `astro dev`, el adaptador consulta automáticamente las fuentes con la sesión Firebase CLI existente y el token Vercel ya configurado, dentro de la caché de recursos del dashboard. No solicita login, no copia tokens al navegador y no exporta la sesión personal a producción. Los lectores y dependencias de CLI se excluyen de la compilación de producción mediante la bandera de desarrollo existente.

Comandos reproducibles de solo lectura:

```powershell
node scripts/read-firestore-usage.mjs resistencia-materiales
node scripts/read-vercel-usage.mjs
node scripts/check-analytics.mjs --live --local-metrics
node scripts/probe-analytics-usage.mjs --live --firebase-cli
```

Los tres primeros consultan agregados. El último reproduce las comparaciones de identidades, metadatos, cuotas GA4 y accesos Vercel; **consume una pequeña cantidad de cuota API**. Sus evidencias y archivos de autenticación temporales están en `.tmp`, ignorado por Git. Los archivos temporales de autenticación Vercel se eliminan al terminar. El diagnóstico no invoca el almacén del dashboard ni escribe documentos de producción. Abrir el dashboard sí conserva su comportamiento previo de caché y permisos administrativos.

La versión instalada de Firebase CLI es 13.35.1. Su lista de comandos no ofrece un informe histórico de consumo gratuito de Firestore; `firestore:databases:get` entrega metadatos. Se reutiliza la renovación de la sesión existente desde el módulo de autenticación de la CLI y se consulta la API **pública** de Monitoring. Ese módulo local no es un contrato estable: su compatibilidad requiere la prueba del lector tras actualizar Firebase CLI. `database:profile` corresponde a Realtime Database y no es un sustituto de Firestore. No se ejecutaron recuentos de documentos, inventarios de usuarios ni barridos de contenido.

### Vercel Hobby: alternativa automática parcial

Se confirmó `billing.plan=hobby` con HTTP 200. [`GET /v1/billing/charges`](https://vercel.com/docs/rest-api/billing/list-focus-billing-charges) devolvió `404 costs_not_found` para los treinta días cerrados consultados. [`vercel billing usage`](https://vercel.com/docs/cli/usage), versión instalada 68.0.0, también informó que no había datos de costos para el rango. Ninguna de las respuestas significa consumo cero. La documentación de [permisos de integraciones](https://vercel.com/docs/integrations/create-integration/vercel-api-integrations#billing) limita el acceso Billing de integraciones a Pro/Enterprise; no es prueba de que un token personal siempre reciba el mismo error.

La documentación de [`vercel metrics`](https://vercel.com/docs/cli/metrics) declara Observability Plus para infraestructura. Sin embargo, las pruebas del **comando documentado** encontraron una excepción reciente en este equipo: una hora de invocaciones fue rechazada por requerir Plus cuando la ventana empieza más de treinta minutos atrás; consultas de unos quince minutos sí funcionaron. No se accedió directamente a endpoints privados internos de la CLI.

| Métrica | Resultado real de la CLI en Hobby | Integración |
| --- | --- | --- |
| Catálogo `metrics schema` | Accesible | Confirma nombres y agregaciones, no prueba acceso a sus datos |
| Invocaciones recientes | Accesibles | Consulta automática local |
| Solicitudes CDN recientes | Accesibles con agregación `count` | Consulta automática local |
| CPU activa reciente | Accesible como suma de milisegundos | Conversión explícita a CPU-h |
| Transferencia al origen reciente | Accesible como suma de bytes | Mantiene bytes originales |
| Fast Data Transfer | `payment_required`, incluso en ventana reciente | Desconocido; no se contrata Plus |
| Invocaciones de una hora | `payment_required` | No se interpreta como cero |
| Memoria GB-h y cuota mensual completa | No obtenidas | No se deducen multiplicando métricas incompatibles |

Una consulta conjunta confirmada entre **19:21:52 y 19:36:53 de Lima** entregó 74 invocaciones, 9.951,666666666668 ms de CPU —0,00276435185 CPU-h— y 1.155.011 bytes al origen. Otra consulta individual, entre 19:24 y 19:40, obtuvo 102 solicitudes CDN. Los intervalos son distintos y no se suman. El lector consulta las funciones en conjunto y las solicitudes CDN en un comando independiente: mezclar ambas familias fue rechazado por Hobby. Conserva el intervalo efectivo de cada consulta; el último minuto del contador CDN puede estar todavía incompleto. No se publican identificadores internos del equipo o del proyecto en esta documentación.

Cada lectura reciente usa identificadores propios y `period=report`, sin límite mensual. El ámbito es **un proyecto, todos sus entornos**, mientras que los límites Hobby pertenecen al equipo. No se calcula cuota restante ni agotamiento a partir de esta ventana. La caché horaria deja huecos entre ventanas: no existe un historial mensual completo. Recolectar periódicamente intervalos cerrados en el futuro permitiría un historial observado desde su inicio, pero requeriría planificar un recolector, deduplicación y cobertura; **no se ha programado ni instalado**. Los rangos pasados inaccesibles no se recuperan por acumulación futura.

La excepción de ventana reciente es una observación de esta cuenta y versión de CLI, no una garantía contractual para todo Hobby. Los lectores manejan un rechazo futuro como desconocido. Los [Drains](https://vercel.com/docs/drains#usage-and-pricing) requieren Pro/Enterprise y se descartaron para este requisito. Los logs breves, Web Analytics y Speed Insights no representan por sí solos transferencia, CPU, memoria o saldo mensual. No se activaron nuevos recolectores ni se estimó CPU a partir del número de visitas.

### Google Analytics Data API: cálculo corregido

Según [`QuotaStatus`](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1alpha/QuotaStatus), `consumed` es el cargo de **esa solicitud** y `remaining` el saldo posterior. El cálculo anterior `limit = consumed + remaining` y `used = consumed` mostraba un cargo individual como acumulado y reducía artificialmente el límite tras cada consulta.

La prueba real de dos solicitudes Core consecutivas devolvió `consumed=1` en ambas, pero el saldo diario descendió de 199.933 a 199.932. Una solicitud Realtime consumió 25 tokens y afectó sus propios saldos, no Core. Los cargos diario, horario y del proyecto/hora son deducciones simultáneas del mismo costo: **no se suman entre sí**.

Se integra el endpoint público [`properties.getPropertyQuotasSnapshot`](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1alpha/properties/getPropertyQuotasSnapshot). Devuelve Core y Realtime separados, con buckets diario, horario, proyecto/hora, concurrencia, errores y consultas sujetas a umbral. Es una API **v1alpha** documentada; consume un token de la categoría con más cuota. Los informes individuales conservan el cargo de su solicitud. El cargo de una instantánea puede ser cero en Core y Realtime si Google lo asignó a Funnel.

El consumo de un bucket se deriva como `límite documentado del nivel verificado - remaining`. Solo se elige la tabla Estándar/360 después de leer `serviceLevel` en la [Analytics Admin API](https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1beta/properties#ServiceLevel). En este proyecto respondió HTTP 403 `SERVICE_DISABLED`: por ello ya se muestran saldos reales separados, pero acumulado, límite y porcentaje se conservan desconocidos. No se infiere Estándar porque el saldo sea menor a 200.000. Los ejemplos de acumulados Estándar/360 están verificados con pruebas aisladas, no con una activación real de esa API.

Se distinguen ceros omitidos por protobuf dentro de un bucket presente y buckets ausentes. Se invalidan las cachés que contenían los cálculos anteriores y se usan nuevos identificadores de recurso. No se inventa el próximo reinicio horario. Las cuotas diarias de Data API se documentan en PST, independientemente de la zona de la propiedad y de las cuotas diarias de Firestore.

### Alternativas contrastadas y límites pendientes

| Alternativa | Resultado / decisión |
| --- | --- |
| Service Usage `consumerQuotaMetrics.list` | HTTP 200 con límites reales, incluidos 50.000/20.000/20.000. No incluye consumo. El consumo se obtuvo por Monitoring, no por esos límites. |
| `quota/allocation/usage` | Expuso cantidad de bases, no lecturas diarias. No se reutiliza para otro recurso. |
| `quota/ratev2/net_usage` | Sin series en la comprobación. No se interpreta como cero. |
| Contar documentos o estimar tamaño por JSON | Describe inventario y además puede consumir lecturas; no representa cuota de operaciones ni tamaño con todos los índices. No ejecutado. |
| Listar usuarios de Authentication | Inventario con datos personales, no usuarios activos mensuales ni cuota de autenticaciones. No ejecutado. |
| Firebase Analytics / GA4 | Visitas consentidas; no consumo Firestore ni CPU/transferencia de Vercel. |
| Hosting, Storage, Realtime Database | Familias separadas; el código actual utiliza Firebase Auth y Firestore y aloja la web en Vercel. No se atribuye el Hosting de Vercel a Firebase Hosting ni se presentan estos servicios como medidos. |
| Paneles oficiales | Mantienen valor para corroborar cobertura y para las cuotas mensuales de Vercel que no se obtuvieron automáticamente. Registro manual únicamente para los datos que siguen sin fuente automática compatible. |

Los [precios de Monitoring](https://cloud.google.com/products/observability/pricing) distinguen la ingestión gratuita de métricas Google de sus consultas API. No se generaliza que toda consulta de Monitoring sea ilimitada o gratuita: en este proyecto se confirmó facturación deshabilitada antes de las consultas y no se conectó una cuenta de cobro. La automatización local está acotada por la caché existente y no crea métricas personalizadas, alertas de pago o sondeos de disponibilidad.

**Intervención concreta pendiente:** para obtener los porcentajes acumulados de GA4, el propietario debe habilitar **Google Analytics Admin API** (`analyticsadmin.googleapis.com`) en el proyecto Google configurado, sin cambiar Spark ni vincular facturación. Después, actualizar los recursos tras el intervalo de enfriamiento. Si la consola exige facturación, detenerse; los saldos ya funcionan sin esa API. La lectura autónoma de Firebase y la telemetría Vercel verificadas aquí son **locales**: la cuenta WIF de producción sigue limitada y no se ha instalado un puente/recolector externo. No basta desplegar el código para trasladar la sesión local.

**Desarrollo:** adaptadores y corrección de cuotas implementados localmente, sin rediseño. **Verificación:** consultas oficiales reales de solo lectura y pruebas aisladas de cálculo, periodos, errores, ámbitos y unidades; compilación completa aprobada, guías y ausencia de secretos en JavaScript público comprobadas. El dashboard se verificó con una instantánea auténtica en Chromium aislado a 1280, 768 y 390 px, sin desbordamiento horizontal ni errores JavaScript. No se afirma una prueba manual de producción. **Publicación:** sin push, despliegue ni cambios de configuración remota en esta investigación.

## Cierre de la reparación de caché

Tras iniciar sesión en Firebase CLI, la API confirmó que las reglas activas no incluían `platformAnalytics`: esa era la causa del rechazo. Se preparó una candidata que añadía únicamente el bloque local de esa colección, conservando byte por byte el resto de producción. La candidata también resultó semánticamente equivalente al archivo local completo y aprobó en el emulador: acceso admin, rechazo a colaboradores y anónimos, validación del payload, límite de tamaño y revocación de permisos.

Se publicó la candidata mediante Firebase Rules API, comprobando antes que la publicación activa no hubiese cambiado y verificando después el contenido exacto de la nueva versión. No se cambiaron usuarios, IAM ni reglas de otras colecciones. La copia anterior se conserva en archivos locales ignorados.

Una petición del navegador real al servidor Astro fue validada como admin y recibió HTTP 200 con tráfico y recursos disponibles, sin datos obsoletos. Los documentos reales `traffic-30`, `resources` e `history` quedaron persistidos. Lecturas posteriores conservaron sus versiones y fechas de sincronización, demostrando reutilización sin reescritura. Los GET anónimos a esos documentos devolvieron 403. La API realtime también respondió 200 con datos vigentes y sin aviso de error al comprobarla mediante la misma sesión válida. Las sondas temporales no registraron credenciales y se retiraron.

La reparación funcional no requiere más intervención del usuario. No se hizo una revisión visual manual mediante control nativo, que seguía indisponible; la comprobación anterior corresponde a solicitudes auténticas del navegador, autorización del servidor y persistencia del proveedor. La publicación de la web y su configuración en Vercel siguen siendo una etapa independiente.

## Resultado de las conexiones reales

| Fuente | Comprobación | Límite |
| --- | --- | --- |
| Vercel OIDC → Google STS → IAM | Identidad temporal de development e impersonación comprobadas desde el equipo local | La ejecución dentro de una función de producción queda pendiente de publicación autorizada. Preview está excluido. |
| GA4 Data API | Informes reales y consulta de `customEvent:workspace_audience` aceptados; sin vistas registradas en el intervalo consultado | Cero registrado no equivale a ausencia de visitantes. La propiedad aún no tiene datos útiles para proyectar. |
| Metadatos de Firestore | API confirma `freeTier=true`, región y facturación deshabilitada | No equivale a consumo observado ni identifica por sí solo todas las cuotas de Firebase. |
| Cloud Monitoring | Respuesta real HTTP 403: exige facturación habilitada para esta consulta | Se mantiene deshabilitada. No se solicitan más permisos para resolver una restricción de facturación. Consumo desconocido; alternativa: consola de uso de Firebase y registro oficial fechado. |
| Cloudinary Admin API | Plan Free, uso y créditos disponibles mediante GET /usage | No todos los recursos tienen límite separado; una fecha sin hora conserva esa precisión. |
| Vercel REST / FOCUS | Plan Hobby y despliegue READY confirmados; FOCUS responde `costs_not_found` | Ausencia de cargos disponibles no demuestra consumo cero ni costo total cero. Web Analytics respondió que no está habilitado; no se activa otro sistema. |

La inspección GET del HTML público existente confirmó que todavía no incluye el ID de medición, la etiqueta de Google ni el componente de consentimiento de esta implementación. Es una causa comprobada de ausencia de recopilación desde ese HTML; no demuestra que nunca hayan existido otras fuentes de eventos. No se enviaron visitas de prueba a la propiedad real.

Las cifras privadas y los identificadores de acceso se conservan en archivos locales ignorados; no se incluyen aquí. El informe de esta etapa está en [informes/2026-11-30-analitica-oidc.md](informes/2026-11-30-analitica-oidc.md).

## Actividad en tiempo real y prueba del etiquetado

El endpoint privado `/api/analytics-realtime` usa `runRealtimeReport`: totales independientes de activeUsers, screenPageViews y eventCount; páginas por título (unifiedScreenName); eventos por nombre (eventName). La ventana inclusiva va de 29 minutos atrás a 0. Se solicitan hasta 100 páginas y 50 eventos. No se suman usuarios de las filas para obtener únicos.

`pagePath` y `customEvent:workspace_audience` no son compatibles con tiempo real. La segmentación de evento permanece en los informes históricos. Una subconsulta fallida devuelve null; una respuesta válida sin filas representa cero registrado. GA4 puede omitir cabeceras en un informe vacío: solo se admite su respuesta reconocida con kind y propertyQuota, nunca un objeto arbitrario.

Caché en memoria por instancia durante sesenta segundos, hasta cuatro configuraciones, deduplicación concurrente y espera tras errores. No escribe en Firestore ni conserva eventos individuales. No es un bloqueo distribuido: varias instancias pueden consultar por separado. La actualización automática es opcional y se detiene al ocultar la pestaña o salir de Vista general. Un error conserva la lectura anterior con aviso y hora.

`pnpm test:analytics-tag` utiliza el módulo real de consentimiento y gtag.js oficial en Chromium aislado. Intercepta la recogida por defecto. Comprueba ausencia de solicitudes antes del consentimiento y tras rechazar, eliminación de query/hash, una sola vista ante señales de navegación repetidas, exclusión del workspace y revocación. No elimina la protección de localhost: el origen QA se sirve mediante interceptación local del navegador.

La opción explícita `--live` permite una única vista QA marcada debug con un título de prueba inequívoco; el resto se intercepta. La prueba real obtuvo HTTP 204 del colector el 30/11. Eso confirma transporte, no procesamiento posterior en la propiedad. No se usan visitas QA como crecimiento orgánico. Se comprueban por separado los informes, la propiedad, el flujo y los filtros.

La comprobación posterior de las 15:07 (Lima) seguía mostrando cero usuarios, vistas y eventos registrados y no incluía el título QA. No se afirma recepción procesada en la propiedad. La consulta de flujos mediante Analytics Admin API devolvió `SERVICE_DISABLED`; no se habilitó esa API. Pendiente comprobar en GA4 → Administrar → Flujos de datos que el Measurement ID corresponde a la propiedad configurada, y revisar el estado de los filtros internos/de desarrolladores sin cambiarlos. Los [filtros de desarrolladores](https://support.google.com/analytics/answer/13296662) pueden excluir depuración de los informes y conservarla en DebugView; es una posibilidad documentada, no una causa confirmada en esta propiedad.

## Firebase: alternativas de la revisi?n inicial y correcciones

| Dato | Fuente y alcance | Decisión |
| --- | --- | --- |
| Elegibilidad gratuita y región de Firestore | Metadatos de la base, comprobados con la cuenta existente | Mostrar como configuración real, no consumo. |
| Estado de facturación | Cloud Billing projects.getBillingInfo, comprobado sin activarla | Mostrar estado, no deducir factura total. |
| Cuota diaria de Firestore y almacenamiento | La investigación posterior obtuvo contadores de cuota y almacenamiento por Monitoring con la sesión Firebase CLI existente, sin facturación | Automatización local implementada; WIF de producción sigue limitada. Transferencia sin adaptador. Ver la investigación al principio de este documento. |
| Service Usage | Expone límites y ajustes de cuotas; la documentación remite a Monitoring para consumo | No solicitar permisos adicionales como supuesto reemplazo de los contadores. |
| Número de documentos mediante count() | Agregación de una consulta; consume lecturas de índice/cuota y requiere acceso a datos | No equivale a operaciones consumidas, tamaño con índices ni cuota restante. No se ejecutan barridos ni se amplía IAM. |
| Cuentas mediante Admin listUsers | Inventario paginado que contiene información personal y necesita permisos de Authentication | No equivale a MAU ni sesiones. No se descarga PII ni se solicitan permisos para esta finalidad. |
| Firebase Analytics | Actividad de aplicación en su propiedad GA4 vinculada | No mide operaciones facturables de Firestore. |

Fuentes: [GA4 realtime](https://developers.google.com/analytics/devguides/reporting/data/v1/realtime-api-schema), [metadatos Firestore](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases/get), [uso Firestore](https://firebase.google.com/docs/firestore/monitor-usage), [límites frente a consumo](https://docs.cloud.google.com/service-infrastructure/docs/manage-consumer-quota), [agregaciones](https://firebase.google.com/docs/firestore/query-data/aggregation-queries), [cuentas de Authentication](https://firebase.google.com/docs/auth/admin/manage-users#list_all_users).

## Preparación de producción y reglas: antecedentes

El inventario siguiente describe la revisión inicial. La revisión posterior al principio de este documento ya encontró las claves de variables de producción; no deben tratarse como ausentes a partir de este antecedente.

La ruta y las dos APIs son privadas y validan sesión vigente y rol admin. Los tokens de proveedores permanecen en el servidor. La revisión GET de metadatos de Vercel confirmó que las dieciséis variables de la plantilla de analítica todavía no están configuradas con destino production. No se descifraron ni imprimieron sus valores ni se modificaron variables remotas. La lista exacta está en `.env.analytics.example`: configurar sus valores privados antes del despliegue autorizado, sin copiar VERCEL_OIDC_TOKEN_FILE ni el token temporal local.

OIDC del proyecto sí está habilitado en modo Team, confirmado por API. Los ajustes remotos indican Node 24; `package.json` fija Node 22 y la salida local usa nodejs22.x. Según la [prioridad oficial de engines](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), el valor de package.json prevalece en el siguiente despliegue. No se cambió la configuración remota ni se afirma que el despliegue actual ya use esta compilación.

El dashboard general necesita el bloque `match /platformAnalytics/{aggregateId}` incluido en `firestore.rules`: lectura solo admin, escrituras admin restringidas al campo payload y tamaño máximo. Ese bloque ya se publicó y verificó en el proyecto actual, usando la sesión Firebase CLI autorizada y conservando las demás reglas activas. En otros entornos habrá que comprobar su existencia antes de usar caché, ajustes e historial. Realtime no añade reglas ni escribe en esa colección; su sesión usa las reglas de usuarios existentes del workspace.

Comprobaciones locales de esta ampliación: autenticación y revocación para el endpoint nuevo, consultas GA4 reales, esquema y fallos parciales, caché concurrente y espera tras error, compilación, inspección de credenciales en recursos públicos, navegador a 1280/768/390 px y prueba de pausa al ocultar la vista con reloj virtual. El navegador de etiquetado usa un perfil separado sin sesión personal; el informe local conserva únicamente campos semánticos, sin cookies ni identificadores de cliente.

Antes de publicar: configurar las variables de production, mantener OIDC modo Team y Preview excluido, revisar reglas privadas, confirmar propiedad/flujo y filtros GA4, y posteriormente comprobar una sesión admin y una visita consentida en el despliegue autorizado. No se habilitan facturación ni planes de pago ni otro recolector.


## Autenticación sin claves permanentes

### Corrección del servidor Astro local

El 30/11 se reprodujo la diferencia entre consola y servidor activo: `VERCEL_OIDC_TOKEN_FILE` existía en `import.meta.env`, pero no en `process.env`, donde lo busca `@vercel/oidc`. El token todavía era válido y los informes funcionaban en consola. Esa fue la causa comprobada del fallo OIDC local, no falta de cuota ni de permisos GA4.

La inicialización de desarrollo copia únicamente la ubicación del archivo al arrancar el módulo, respetando una configuración de proceso existente. No inyecta el contenido del token ni cambia variables por petición. Una bandera literal de compilación excluye el adaptador y su CLI de producción. El proveedor de tokens espera esa inicialización antes de llamar a la biblioteca oficial.

Si el archivo falta o vence, el adaptador local ejecuta el comando oficial de renovación con las credenciales Vercel existentes, una sola vez entre solicitudes concurrentes. Hay espera de un minuto tras fallar y un límite de tiempo. El archivo se reemplaza atómicamente y, si su ruta no cambia, no se reescribe `.env.local`: así se evita reiniciar Astro en mitad de una renovación. La identidad de producción sigue procediendo de Vercel, sin esta CLI local.

La sonda temporal dentro del proceso Astro activo confirmó informes históricos y realtime después del ajuste; se retiró sin añadir rutas de diagnóstico ni omitir autorización. Las solicitudes HTTP sin sesión siguieron devolviendo 401.

La primera revisión de reglas remotas quedó bloqueada por ausencia de sesión Firebase CLI; la cuenta de analítica recibió `403 IAM_PERMISSION_DENIED`. Después del inicio de sesión autorizado se completaron la comparación, publicación y verificación descritas al principio. No se amplió el IAM de la cuenta de lectura. El servidor comprobó el rol admin de la sesión real y la causa del rechazo quedó confirmada: faltaba el bloque de caché en producción. Los rechazos de caché registran solo su HTTP en el servidor, nunca el token, documento o contenido.

Se usan las bibliotecas oficiales `@vercel/oidc` y `google-auth-library`. `IdentityPoolClient` recibe un proveedor dinámico de token, intercambia la identidad por Google STS e impersona la cuenta de lectura mediante IAM Credentials. No se utiliza `ANALYTICS_GOOGLE_PRIVATE_KEY`, firma local RSA ni una clave JSON.

El helper oficial obtiene la identidad de la petición Vercel, del archivo rotatorio local o de la variable OIDC de la plataforma. No se captura un token al crear el cliente. Google administra expiración y renovación del token de acceso; se reutilizan clientes por configuración y scopes, con deduplicación de intercambios concurrentes y caché acotada. El adaptador Astro renueva el archivo de desarrollo con las credenciales Vercel existentes; el comando siguiente permite hacerlo también de forma manual.

Se diferencian dos audiencias:

- Token OIDC: `https://vercel.com/<team-slug>`, según la configuración del proveedor.
- STS: `//iam.googleapis.com/projects/<project-number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>`.

Los identificadores se validan y los endpoints de STS/IAM son fijos. El servidor comprueba issuer, audiencia, propietario, proyecto, subject, expiración y entorno antes del intercambio. Esa comprobación local no sustituye la verificación criptográfica y de condiciones que realiza Google. Solo production y development están autorizados; Preview se rechaza incluso si existe un token de acceso en caché.

Scopes de métricas: `analytics.readonly` y `monitoring.read`. Scopes de metadatos: `datastore` y `cloud-billing.readonly`. El scope datastore no concede permisos IAM para leer documentos: la cuenta mantiene exclusivamente los permisos de metadatos autorizados.

## Configuración y renovación local

Plantillas sin secretos: [`.env.example`](../.env.example) y [`.env.analytics.example`](../.env.analytics.example). Completar el entorno privado; no sobrescribir las credenciales existentes de otros servicios.

| Variables | Uso |
| --- | --- |
| `GCP_PROJECT_ID`, `GCP_PROJECT_NUMBER` | Proyecto y audiencia de STS |
| `GCP_SERVICE_ACCOUNT_EMAIL` | Cuenta de lectura que impersona la identidad federada |
| `GCP_WORKLOAD_IDENTITY_POOL_ID`, `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID` | Proveedor WIF ya configurado |
| `ANALYTICS_VERCEL_TEAM_SLUG`, `ANALYTICS_VERCEL_PROJECT_NAME` | Validación del emisor y claims del proyecto |
| `ANALYTICS_GA4_PROPERTY_ID` | ID numérico de propiedad, distinto del ID G- del flujo web |
| `ANALYTICS_GA4_AUDIENCE_DIMENSION` | `customEvent:workspace_audience`, registrada con ámbito evento |
| `PUBLIC_ANALYTICS_MEASUREMENT_ID` | Identificador público del etiquetado; no es una credencial |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | API oficial de consumo; secretos solo en servidor |
| `ANALYTICS_VERCEL_TOKEN`, `ANALYTICS_VERCEL_PROJECT_ID`, `ANALYTICS_VERCEL_TEAM_ID` | Lectura del proyecto, plan, despliegue y FOCUS |
| `VERCEL_OIDC_TOKEN_FILE` | Solo local: lo escribe el comando de renovación; no copiar a Vercel |

Usar Node 22 y las dependencias del lockfile:

```sh
pnpm refresh:analytics-oidc
pnpm check:analytics
pnpm check:analytics -- --live
```

El primer comando usa Vercel CLI oficial con el proyecto/equipo existentes y descarga exclusivamente el entorno development a un archivo temporal ignorado. Reutiliza el token de equipo local mediante un archivo de autenticación aislado; no lo pasa como argumento ni lo imprime. Si no hay token, utiliza la sesión CLI existente (`pnpm exec vercel login`). Conserva únicamente la identidad temporal en `.tmp`, elimina los archivos temporales de configuración/autenticación y actualiza su ruta en `.env.local` solo si cambia. No modifica variables remotas ni despliega. La renovación del mismo archivo no necesita reinicio; si es la primera configuración, reiniciar el servidor local.

El diagnóstico imprime variables faltantes, estados y agregados; nunca credenciales. La instantánea privada queda en `.tmp/analytics-validation/live.json`. La opción `--discover` solo completa IDs vacíos tras coincidencia única; no es necesaria si ya están configurados.

## Permisos mínimos y preparación de publicación

La cuenta de lectura requiere `roles/monitoring.viewer`, el rol personalizado con `datastore.databases.get`, `datastore.databases.getMetadata` y `resourcemanager.projects.get`, y rol Lector en la propiedad GA4. La política de la cuenta debe conceder `roles/iam.workloadIdentityUser` únicamente a los subjects WIF autorizados. No necesita Firebase Admin ni acceso a documentos.

APIs: Analytics Data, Monitoring, Cloud Billing, IAM Service Account Credentials y STS. Analytics Admin API solo se usa si se necesita descubrir una propiedad; no hace falta con ID conocido. No desactivar la política que impide claves JSON.

Para una publicación futura, primero revisar y autorizar expresamente las reglas privadas `platformAnalytics`, configurar variables de servidor en production y development, mantener OIDC en modo Team y conservar CEL y subjects sin Preview. No copiar tokens temporales locales ni `VERCEL_OIDC_TOKEN_FILE` a producción: Vercel suministra la identidad rotatoria de la petición. Después de esa publicación autorizada habrá que verificar la función desplegada y una sesión administrativa real. Estos pasos no se ejecutaron.

## Arquitectura y permisos

El dashboard React conserva los cinco módulos, estilos compartidos y diseño compacto. La página Astro es SSR privada. Middleware y API validan la sesión vigente y el rol administrador; guardar exige además controles de origen y tamaño. Los tokens de proveedores permanecen en módulos de servidor y sus errores se reducen a mensajes seguros, sin cuerpos ni cabeceras de autenticación.

Los adaptadores de tráfico, servicios, metadatos y FOCUS están separados del modelo de proyección. Incorporar otro proveedor no requiere cambiar la autorización. La caché usa el token Firebase de la cuenta administradora y las reglas, no la cuenta Google de lectura.

Las escrituras usan `documents:commit` con precondiciones dentro del cuerpo; un conflicto nunca se presenta como guardado exitoso. Se conserva el control de revisiones y el bloqueo compartido entre instancias.

## Procedencia y cobertura

Los datos distinguen API real, registro manual, límite documentado con elegibilidad API, estimación y proyección. Un error o falta de observaciones no se reemplaza por cero. GA4 solo rellena fechas sin filas después de una consulta exitosa.

GA4 agrega únicos, sesiones, activos, vistas y duración media según las definiciones del proveedor. Los únicos del periodo no se obtienen sumando únicos diarios. Páginas: las cien rutas con más vistas. Dispositivos, navegadores, países y fuentes: sesiones. La dimensión de audiencia mide contexto aproximado, no personas identificadas.

Firebase cubre operaciones de lectura, escritura y eliminación, y datos/índices de la base predeterminada cuando Monitoring permita consultarlos. Authentication, Cloud Storage, transferencia y copias requieren adaptadores adicionales. Se consultan intervalos cerrados de 15 minutos con margen de retraso; almacenamiento usa la observación más reciente, sin sumar tamaños históricos. La elegibilidad gratuita no garantiza que la plataforma se detenga al superar un umbral.

FOCUS procesa JSONL con límites de tamaño/filas y filtra ProjectId. No atribuye suscripciones ni filas sin proyecto. Su intervalo de informe de treinta días UTC no se confunde con el ciclo contratado.

## Caché e historial

Tráfico: quince minutos, cuatro rangos acotados. Servicios: una hora. Metadatos de Firebase: un día. Sincronización al abrir la sección; no hay cron ni llamadas por visitante a Firestore. Bloqueo compartido de dos minutos y espera tras errores evitan consultas simultáneas repetidas.

El namespace cambia al modificar configuración o credenciales de proveedores, incluyendo WIF; excluye la identidad OIDC rotatoria para no invalidar la caché en cada renovación. Historial diario acotado a sesenta observaciones y 500 KB; payload total limitado. Las observaciones conservadas mantienen su fecha y aviso de antigüedad.

## Periodos y sostenibilidad

Las cuotas diarias de Firestore se renuevan en horario del Pacífico, incluidos cambios de horario. Créditos Cloudinary: ventana móvil de treinta días. Almacenamiento: stock, sin reinicio. Cada recurso conserva inicio, fin y precisión de observación.

El consumo por visitante exige intervalos y zonas horarias coincidentes y al menos siete días observados; utiliza visitante-día, no la suma como supuesto único mensual. Sin base suficiente no se calcula capacidad ni se inventa cuello de botella. La menor capacidad calculable es parcial, no una garantía global.

El simulador acepta visitantes diarios y crecimiento compuesto cada treinta días (−95 % a 500 %), con horizontes de 7, 30, 90, 180 y 365 días. Las cuotas diarias se reinician; las móviles liberan consumo antiguo. Se explicitan los supuestos. No se extrapola almacenamiento ni se inventa un calendario de renovación mensual.

El costo actual se totaliza solo con importes confirmados en USD para todos los proveedores. Un plan gratuito o ausencia de cargos FOCUS no confirma por sí solo costo total cero. Las tarifas de pago son referencias configuradas y fechadas: el cálculo exige base compatible e identifica subtotal, partidas omitidas e impuestos no incluidos; nunca contrata ni modifica planes.

## Registros avanzados y alternativas

La API disponible tiene prioridad. Si un servicio no expone consumo bajo el plan actual, la alternativa es revisar su consola oficial e importar una observación fechada, con unidad, periodo y fuente; se etiqueta manual. No es una consulta automática ni debe presentarse como tal.

Estructura mínima: `{"contracts":[],"imports":[]}`. Conservar los registros de otros proveedores. Contratos: proveedor, plan, fecha de confirmación, costo mensual o null, moneda USD, nota y límites con recurso/valor/periodo. Importaciones: proveedor, fecha observada, fuente y recursos con unidad, consumo, límite, periodo, inicio y fin. Bytes no equivalen a GB.

Base opcional: `baseline: {amount, range: {start, end}, timezone}`, total medido del intervalo exacto del simulador. Tarifas: `paid: {name, monthlyBase, rates: [{resource, included, perUnit}]}`, con fecha, región y alcance documentados en costNote. No introducir estimaciones como observaciones reales.

## Privacidad y etiquetado

Solo se carga Google tras consentimiento explícito; no se envían pings de consentimiento antes de aceptarlo. Producción y Measurement ID válido son requisitos; localhost queda bloqueado incluso con build de producción. Rechazar permite seguir utilizando la web. Revocar elimina cookies accesibles y recarga para retirar listeners; si el almacenamiento local está bloqueado, no se inicia.

Se envían ruta sin query/hash, título público y solo origen del referente. Se excluyen búsquedas, formularios, UID, nombres, correos y tokens. Google puede procesar datos de conexión e identificadores de navegador de hasta siete días; no se promete anonimato absoluto. Google Signals y personalización publicitaria están desactivados. Medición mejorada desactivada en la propiedad para conservar el control de eventos.

`send_page_view:false` y evento explícito evitan el duplicado inicial. La navegación Astro se deduplica por página; volver del workspace a una página pública reinicia correctamente el seguimiento consentido. Workspace y muestras privadas quedan excluidos.

`workspace_audience` es una cookie de contexto sin identidad, válida una hora tras autenticar y eliminada al salir. Colaborador incluye administradores; no es un permiso ni una lista de personas. Se envía por evento y no reescribe visitas anteriores.

## Alertas, validación y límites pendientes

Se presenta el mayor umbral de cuota alcanzado entre 50, 75, 90 y 100 %. Tráfico anormal: último día frente a siete previos, media mínima diez vistas y factor 2,5. Consumo no diario: siete observaciones de días distintos con recurso, periodo, unidad y origen compatibles. No equivalen a una prueba de caída ni prometen ahorros. Se evalúan al abrir el dashboard, sin correos ni procesos continuos.

Pruebas: `pnpm test:analytics`, autenticación, guías, login, dashboard, reglas e integración REST en emulador de demostración. `pnpm build` verifica tipos y genera salida local Node 22. `node scripts/test-analytics.mjs --build` revisa que credenciales y módulos de autenticación no lleguen a recursos públicos. Chromium recorre cinco módulos a 1280/768/390 px, teclado, fechas, formularios y simulador, con instantánea API real y sin escrituras de producción.

Las pruebas aisladas usan fixtures explícitas que nunca se envían a proveedores ni se guardan como métricas reales. La renovación y la autenticación OIDC local sí se prueban con APIs auténticas. Pendientes: ejecución de OIDC en función publicada, sesión administrativa integrada contra reglas publicadas y recepción de visitas públicas consentidas después de una publicación autorizada. Sin consumos comparables no hay proyecciones fundamentadas ni una capacidad máxima comprobada.

Referencias oficiales: [Vercel OIDC y Google](https://vercel.com/docs/oidc/gcp), [Google Auth Library](https://github.com/googleapis/google-auth-library-nodejs), [GA4 Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/basics), [esquema GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema), [cuotas Firestore](https://firebase.google.com/docs/firestore/quotas), [Cloudinary usage](https://cloudinary.com/documentation/admin_api#usage), [FOCUS](https://vercel.com/docs/rest-api/billing/list-focus-billing-charges).
