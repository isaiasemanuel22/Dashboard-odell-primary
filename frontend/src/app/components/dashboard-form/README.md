# DashboardForm

Biblioteca de componentes de formulario con prefijo `db-` para Odell Dashboard.

Ubicación: `frontend/src/app/components/dashboard-form/`

## Uso

```typescript
import { DashboardFormModule } from '@dashboard-form';
// o importar componentes standalone:
import { DbInputComponent, DbSelectComponent } from '@dashboard-form';
```

## Componentes

| Selector | Descripción |
|---|---|
| `db-form` | Contenedor de formulario |
| `db-form-grid` | Grilla 2 o 3 columnas |
| `db-form-grid-full` | Celda ancho completo |
| `db-form-field` | Label + hint + error + slot |
| `db-input` | Input text/number/search (CVA) |
| `db-duration` | Tiempo en tres cajas h : min : s; valor en horas decimales o `null` (CVA) |
| `db-select` | Select con opciones (CVA) |
| `db-cascade-select` | Selector para «agregar» con menú en cascada de dos niveles (no guarda valor; avisa por `picked`) |
| `db-textarea` | Textarea (CVA) |
| `db-checkbox` | Checkbox (CVA o controlado) |
| `db-checkbox-group` | Grupo de checkboxes |
| `db-fieldset` | Fieldset con legend |
| `db-form-footer` | Footer de acciones |
| `db-file-upload` | Subida de archivos con preview (CVA) |
| `db-form-hint` | Texto de ayuda |
| `db-form-error` | Mensaje de error |

## db-cascade-select

```html
<db-cascade-select
  placeholder="Agregar categoría..."
  ariaLabel="Agregar categoría"
  [options]="options"
  (picked)="add($event)"
/>
```

`options: DbCascadeOption[]` (`{ value, label, disabled?, children? }`, dos niveles).
Con mouse, el submenú abre al costado al señalar la principal; en celular (ancho
mobile o sin hover) la flechita despliega las hijas debajo. Una principal con hijas
y `disabled` no se elige: solo abre las hijas. Esc y el clic afuera cierran solo el
menú, no el modal que lo contiene.
