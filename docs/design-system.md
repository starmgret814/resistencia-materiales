# Guía de consistencia visual — Plataforma UNI MC361

Este documento define las reglas visuales y de componentes que deben respetarse al crear o modificar interfaces en la plataforma, especialmente en el módulo administrativo **Analítica y recursos** (`src/styles/analytics.css`).

## 1. Tokens y paleta institucional

En el ámbito `.analytics` (`src/styles/analytics.css`), todos los componentes deben usar las variables CSS definidas:

- **Color principal (institucional UNI):** `--an-red: #8b0000`
- **Fondo suave de acento:** `--an-red-soft: #f8eeee`
- **Texto principal:** `--an-text: #271e1e`
- **Texto secundario / atenuado:** `--an-muted: #6f625e` y `--an-subtle: #8f817c`
- **Bordes y separadores:** `--an-line: #e8e0dd`
- **Superficies:** `--an-card: #ffffff` y `--an-soft: #f6f2f0`
- **Tipografía:** `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif` con `font-variant-numeric: tabular-nums` para cifras.

## 2. Regla de controles personalizados (sin UI nativa inconsistente)

- **Listas desplegables:** No utilizar `<select>` nativo en las vistas principales del dashboard. Usar el componente reutilizable `Select` (`components/analytics-select.tsx`) basado en el patrón accesible `combobox` + `listbox` (`role="listbox"`, `aria-selected`, navegación por teclado con flechas, `Enter`, `Escape`, `Home` y `End`).
- **Selectores de fechas:** No utilizar `<input type="date">` nativo en la barra de filtros de tráfico. Usar `DateRangePicker` (`components/analytics-datepicker.tsx`), que respeta la zona horaria `America/Lima`, permite intervalos rápidos (`Hoy`, `Ayer`, `7 días`, `30 días`, `90 días`, `Personalizado`), navegación entre meses y años, y selección visual de rango.
- **Reutilización:** Antes de crear un componente nuevo, verificar los componentes existentes en `components/` y los helpers visuales de `components/analytics-visuals.tsx` (`Panel`, `Bars`, `Ring`, `LineChart`, `Heatmap`, `Empty`, `Brand`).

## 3. Convenciones de estilos y accesibilidad

- Todas las clases del módulo administrativo siguen el prefijo `.an-*` y se definen en `src/styles/analytics.css`.
- Todo control interactivo debe mantener contraste suficiente, foco visible (`outline: 2px solid var(--an-red); outline-offset: 2px`) y soporte completo en móvil (`@media (max-width: 640px)`).
- Los estados vacíos deben distinguir entre ausencia de datos, carga en curso y error de conexión.
