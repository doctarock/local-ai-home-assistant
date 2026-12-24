# Genesis 1.11: plugins come only from the application

Core 1.11.0 removes the `GENESIS_PLUGIN_DIR` environment variable. Genesis no longer loads plugins from a directory named in the environment, so a plugin catalog can't be run in place.

## Where plugins are discovered

- The application's own `plugins/` directory.
- The runtime's `runtime-data/modules/`.
- Any `pluginDirectories` a host passes to `initializePluginManager` explicitly. This is unchanged.

A plugin catalog is a store to copy from. Copy the plugins an application needs into its `plugins/` (`genesis create <profile>` does this, with each plugin's local imports). The copies then belong to that application.

## The CLI

`genesis create`, `genesis install profile` and `genesis catalog` find a local catalog from `--catalog <path>` or `GENESIS_PLUGIN_CATALOG`, as before. They no longer fall back to `GENESIS_PLUGIN_DIR`.

## Upgrading

- A deployment that set `GENESIS_PLUGIN_DIR` loses those plugins on upgrade. Copy them into the application's `plugins/` first, then remove the variable.
- Plugin manifests, hooks and the plugin API are unchanged. Plugins written for 1.10 load as before.
