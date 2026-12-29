# D365 UI Testkit

Pruebas de interfaz de extremo a extremo para **Dynamics 365 CE / aplicaciones basadas en modelo de Power Apps**, escritas en **lenguaje natural** (español o inglés) o en TypeScript, y ejecutadas en un navegador real con [Playwright](https://playwright.dev).

[English version](./README.md)

```markdown
# Cuentas

## El límite de crédito se bloquea mientras la cuenta está en suspensión de crédito
- Crear una nueva cuenta
- Rellenar el formulario:
  - Nombre de cuenta: Contoso {{aleatorio}}
  - Tipo de relación: Cliente
- Abrir la pestaña Detalles
- Establecer Suspensión de crédito a Sí
- Límite de crédito está bloqueado
- Guardar
- El registro está guardado
```

Ese archivo es la prueba. Sin selectores, sin código y sin esperas manuales.

## Lo más fácil: un comando, una ventana

```bash
npx d365-ui-testkit@beta ui
```

Se abre una ventana en la que haces todo: pegas la dirección de tu Dynamics 365, inicias sesión una vez y ya puedes ejecutar pruebas y crear otras nuevas. Puedes contarle a la IA qué hay que probar, darle un Excel con tus casos de uso, grabar una prueba usando la aplicación o escribirla con una lista de frases. Cada ejecución guarda un informe con una captura de cada paso, y un vídeo si lo quieres. Solo hace falta [Node.js](https://nodejs.org) 22.12 o posterior. En Windows se usa el Chrome instalado; si no lo hay, se descarga un navegador la primera vez. Si no tienes un entorno, marca «Probar sin entorno».

Para la IA necesitas [Claude Code](https://claude.com/claude-code) con la sesión iniciada, o credenciales de la API de Claude. Lo que describes, el texto del Excel y los nombres del formulario se envían a Claude.

Para tenerlo como comando propio, instálalo una vez con `npm install -g d365-ui-testkit@beta`. Después, `d365-test` abre la ventana. Para quien no tenga Node.js, la carpeta `desktop` genera lo mismo como programa de Windows. [Cómo se usa la aplicación (en inglés)](./tutorials/21_App.md)

Tus pruebas quedan en la carpeta `d365-tests` de tu usuario, o en la carpeta actual si ya tiene un `d365-test.config.json`. Son los mismos archivos que usa la línea de comandos.

## Pruébalo en dos minutos

No hace falta ningún entorno de Dynamics 365: el paquete incluye uno simulado.

```bash
npm install --save-dev d365-ui-testkit playwright
npx playwright install chromium
npx d365-test demo --lang es          # añade --headed para ver el navegador
```

## Prueba tu entorno

```bash
npx d365-test init --lang es   # crea d365-test.config.json, scenarios/ y la configuración para agentes de IA
npx d365-test login            # abre un navegador, inicias sesión una vez a mano (con MFA si hace falta) y se guarda la sesión
npx d365-test run              # ejecuta todos los archivos *.d365.md de scenarios/
```

| Comando | Para qué sirve |
| --- | --- |
| `npx d365-test steps --lang es` | Lista todas las frases que se entienden. `--search subcuadrícula` filtra. |
| `npx d365-test describe account` | Muestra campos, pestañas, secciones, subcuadrículas y botones de un formulario con los nombres exactos que hay que usar. |
| `npx d365-test check` | Revisa todos los escenarios en un segundo, sin navegador. Los errores de escritura vienen con un «did you mean». |
| `npx d365-test run --headed --slow-mo 300` | Para ver la ejecución. `--tags smoke` y `--name "crédito"` seleccionan escenarios. |

Los informes quedan en `reports/`: un archivo JUnit para el pipeline y una captura de pantalla por cada escenario fallido.

## Cómo se escribe un escenario

```markdown
---
app: Centro de ventas
---
# Cuentas

## Antecedentes
- Crear una nueva cuenta

## Crear una cuenta @smoke
- Poner Nombre de cuenta a "Contoso {{aleatorio}}"
- Seleccionar "Cliente" en Tipo de relación
- Establecer Contacto principal a "Jane Doe"
- Guardar
- Recordar el registro como cliente
- Nombre de cuenta es "Contoso {{aleatorio}}"

### Limpieza
- Eliminar {{cliente}} por API
```

- `## Título` empieza un escenario y cada elemento de lista es un paso. Las etiquetas (`@smoke`) van detrás del nombre.
- `## Antecedentes` se ejecuta antes de cada escenario y `### Limpieza` después, también si ha fallado.
- Campos, pestañas, secciones, subcuadrículas y botones se nombran por su **etiqueta**, tal como la ve el usuario, o por su nombre lógico. Mayúsculas y acentos no importan.
- Los valores se convierten según el tipo de campo: números (`50000,5`), `Sí`/`No`, opciones por su texto, fechas (`31/12/2026`, `hoy`, `mañana`, `hoy + 7 días`) y búsquedas por nombre del registro.
- `{{aleatorio}}`, `{{hoy}}`, `{{timestamp}}`, `{{guid}}` y `{{env.NOMBRE}}` existen siempre. `Recordar ... como nombre` crea variables propias.
- Las comprobaciones esperan hasta que se cumple lo esperado, así que no hay esperas fijas.

Todas las frases: [tutorials/16_StepCatalog.md](./tutorials/16_StepCatalog.md). Ejemplos completos: [examples/scenarios/es](./examples/scenarios/es).

El motor es determinista: el mismo archivo hace siempre lo mismo y ninguna IA interviene al ejecutar una prueba. La IA ayuda a *escribirlas*:

## Que la IA escriba las pruebas

**Con un agente (Claude Code, VS Code, Cursor...)**: `npx d365-test init` ya ha creado `.mcp.json` y una skill en `.claude/skills`. Abre el agente en el proyecto y pídeselo con tus palabras:

> Prueba que una cuenta en suspensión de crédito no puede tener límite de crédito y que los clientes preferidos lo necesitan.

El agente consulta las frases disponibles, abre el formulario para leer las etiquetas reales, prueba los pasos en un navegador, corrige lo que falla y guarda el archivo. La URL del entorno y las credenciales se leen de tu configuración: el agente no puede recibirlas ni leerlas a través de las herramientas.

**Desde la línea de comandos**:

```bash
npx d365-test generate "Una cuenta en suspensión de crédito no puede tener límite de crédito" --lang es --table account --out scenarios/credito.d365.md
```

Usa la API de Claude (`npm install --save-dev @anthropic-ai/sdk` y después `ant auth login`, o la variable `ANTHROPIC_API_KEY`). El resultado se valida contra el catálogo de frases y se corrige solo si alguna no se entiende.

## Inicio de sesión y secretos

- **Sesión guardada (recomendado)**: `npx d365-test login` una vez. Se guarda en `.auth/d365.json` y se reutiliza.
- **Usuario y contraseña**: variables de entorno `D365_UI_TEST_USERNAME` y `D365_UI_TEST_PASSWORD`, por ejemplo en un archivo `.env` o como secretos del pipeline.
- **MFA**: además `D365_UI_TEST_MFA_SECRET` con el secreto TOTP del usuario de pruebas.

Las contraseñas solo se leen de variables de entorno, nunca del archivo de configuración ni de opciones de la línea de comandos. `init` añade `.env` y `.auth/` a `.gitignore`.

## Más

- Con Playwright Test, la API de TypeScript y pasos propios: ver el [README en inglés](./README.md).
- Qué viene después: [ROADMAP.md](./ROADMAP.md). Qué ha cambiado: [CHANGELOG.md](./CHANGELOG.md).
- Estado: todo está cubierto por pruebas automáticas contra un Dynamics 365 simulado; verificado además en un entorno real con el Sales Hub (usuario en inglés, etiquetas en español). Faltan usuarios con otro idioma, apps propias, Power Pages, páginas personalizadas y Azure DevOps Test Plans. Si algo no funciona en tu entorno, abre una incidencia con el paso y el mensaje de error.
