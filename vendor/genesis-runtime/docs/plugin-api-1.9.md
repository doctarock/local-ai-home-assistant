# Plugin API 1.9: deleting plugin data

Core API 1.9.0 adds one method to a plugin's data store. It is additive; 1.8 manifests normalise as before.

## `api.data.deleteJson(key)`

A plugin with `permissions.data: true` could read, write and update its JSON keys but never remove one, so a plugin that keeps a record per item (a task, a conversation) could only grow. `deleteJson` removes the key's file:

```js
await api.data.writeJson(`tasks/${id}`, task);
const removed = await api.data.deleteJson(`tasks/${id}`);   // true, or false if there was none
```

- Keys are normalised and resolved exactly as for `readJson`/`writeJson`, inside the plugin's own data folder; a key cannot reach another plugin's data.
- A missing key returns `false` and is not an error.
- Each call is written to the plugin audit log as `plugin_data_delete`, like reads and writes.

The first user is `agent-runtime` 0.4's task retention (`agentRuntime.retainFinishedTasks`).

## Convention: a tool result's `summary`

No core change, but a convention the catalog now follows. A tool whose result is an object may give it a `summary`: a sentence or two, in plain words, saying what the call did ("Drew a picture of: a cosy cabin in the snow (1 file).", "Searched the web for \"…\" and found: …"). Observers that record or report tool calls use it in place of the raw result: `cognition` 0.4 records it as the call's outcome, keeps a task's episode as its calls' summaries, and gives them to a reply writer through its `task` context provider (audience `chat`, by `metadata.taskId`). The tool knows what it made; nobody else has to reconstruct it from the raw result. `comfyui` 1.3, `web-search` 1.1 and `echo-chat` 2.1's tools give one.
