# Plugin API 1.10: introspection and the plugin:failure hook

Core API 1.10.0 lets a plugin watch the host it runs on. Everything is additive: 1.9 manifests normalise as before, and the new permission is off unless declared.

## Introspection

A plugin that monitors or audits its host needs to see what the host sees: which plugins loaded, at which versions, and what has failed. A plugin that declares `permissions.introspection: true` gets read-only views:

```js
// manifest.permissions.introspection: true
const plugins = api.listPlugins();                 // the same descriptors as GET /api/plugins/list
const failures = api.listPluginFailures("mail");   // [{ pluginId, stage, message, at }]; omit the id for all
const stats = api.getHookRuntimeStats();           // per hook: calls, failures, durations
```

- The views are copies. Nothing a plugin does with them changes the host.
- Without the permission each returns an empty result (`[]` or `{}`) and records a `manifest:introspection-denied` failure.
- `api.listCapabilityProviders(name)` predates 1.10 and stays available to every plugin.

## `plugin:failure`

Core records a plugin failure whenever a hook handler throws or times out, a route, tool or capability fails, or a manifest permission is denied. From 1.10 core also announces each one on a standard observer hook:

| Hook | Kind | Payload | When |
|---|---|---|---|
| `plugin:failure` | observer | `{ pluginId, stage, message, at }` | A plugin failure is recorded |

```js
// manifest.permissions.hooks: ["plugin:failure"]
api.addHook("plugin:failure", ({ pluginId, stage, message }) => noteFailure(pluginId, stage, message));
```

A failure inside a `plugin:failure` handler is recorded like any other but is not announced again, so a broken observer cannot loop. The hook runs after the failure is recorded and never delays the work that failed.
