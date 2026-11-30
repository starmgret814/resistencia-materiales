# Analítica y recursos

Estado al 30 de noviembre de 2026. Sección privada: `/workspace-mc361/management/analytics`. La regla privada de caché se publicó con autorización y quedó comprobada. La web continúa sin desplegar en Vercel; no se hizo push, no se habilitó facturación y no se contrataron planes.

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

## Firebase sin Cloud Monitoring: alternativas investigadas

| Dato | Fuente y alcance | Decisión |
| --- | --- | --- |
| Elegibilidad gratuita y región de Firestore | Metadatos de la base, comprobados con la cuenta existente | Mostrar como configuración real, no consumo. |
| Estado de facturación | Cloud Billing projects.getBillingInfo, comprobado sin activarla | Mostrar estado, no deducir factura total. |
| Lecturas, escrituras y eliminaciones diarias, almacenamiento y transferencia | No se identificó una API oficial alternativa que exponga esos contadores del proyecto actual sin Monitoring | Mantener desconocidos. Consultar la consola oficial si está disponible y registrar observaciones fechadas. La consola no garantiza una API pública alternativa ni coincide siempre con la facturación. |
| Service Usage | Expone límites y ajustes de cuotas; la documentación remite a Monitoring para consumo | No solicitar permisos adicionales como supuesto reemplazo de los contadores. |
| Número de documentos mediante count() | Agregación de una consulta; consume lecturas de índice/cuota y requiere acceso a datos | No equivale a operaciones consumidas, tamaño con índices ni cuota restante. No se ejecutan barridos ni se amplía IAM. |
| Cuentas mediante Admin listUsers | Inventario paginado que contiene información personal y necesita permisos de Authentication | No equivale a MAU ni sesiones. No se descarga PII ni se solicitan permisos para esta finalidad. |
| Firebase Analytics | Actividad de aplicación en su propiedad GA4 vinculada | No mide operaciones facturables de Firestore. |

Fuentes: [GA4 realtime](https://developers.google.com/analytics/devguides/reporting/data/v1/realtime-api-schema), [metadatos Firestore](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases/get), [uso Firestore](https://firebase.google.com/docs/firestore/monitor-usage), [límites frente a consumo](https://docs.cloud.google.com/service-infrastructure/docs/manage-consumer-quota), [agregaciones](https://firebase.google.com/docs/firestore/query-data/aggregation-queries), [cuentas de Authentication](https://firebase.google.com/docs/auth/admin/manage-users#list_all_users).

## Preparación de producción y reglas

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
