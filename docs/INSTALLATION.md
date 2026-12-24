# Installing Nova 2

Nova 2 is an alpha. The default plugins are included. See [What's in this release](../README.md#whats-in-this-release).

## Requirements

| Software | Needed for |
|---|---|
| Node.js 20 or newer | Running Nova |
| [Ollama](https://ollama.com) | Local models |
| Docker, running Linux containers | The tool sandbox, which chat and tasks need, and Qdrant |
| Qdrant | Document search. Started with Docker below. |

## 1. Install Nova

```bash
git clone https://github.com/doctarock/local-ai-home-assistant.git
cd local-ai-home-assistant
npm install
```

If PowerShell blocks `npm`, use `npm.cmd` instead.

## 2. Set up models

Nova looks for Ollama at `http://127.0.0.1:11434`. The default models are:

```bash
ollama pull qwen2.5:1.5b   # intake: conversation and planning
ollama pull qwen3.5:9b     # worker: tasks that use tools
ollama pull gemma3:1b      # helper: summaries and triage
```

You can choose other models and endpoints in the **Brains** tab.

**Document search** also needs an embedding model, which isn't set up by default. Run `ollama pull nomic-embed-text`, then add a brain in the **Brains** tab that uses that model, with its kind set to **Worker** and its specialty set to **Retrieval**.

## 3. Set up the sandbox and Qdrant

From the repository folder:

```bash
docker build -t nova-safe .
docker compose up -d qdrant
```

Without the `nova-safe` image, Nova can't answer messages. Nova creates the sandbox container itself. If a tool needs another system program, add it to the `Dockerfile`, rebuild `nova-safe`, then remove the `nova2-sandbox` container so Nova recreates it.

## 4. Start Nova

```bash
npm start
```

Open <http://127.0.0.1:3220>. Press `Ctrl+C` in the terminal to stop Nova.

## 5. Turn on voice

Voice input uses the browser's speech recognition. Nova has been used with Chrome and Edge. These browsers may send audio to an online speech service, so voice input isn't fully local.

1. Click **Enable voice** and allow the microphone. You need to do this after each page load.
2. Say **"Nova"**, then your request, then **"thank you"**.

If Nova doesn't hear you:

| What you see | What to try |
|---|---|
| "Last heard: nothing yet" | Check that the right microphone is the default in your system's sound settings and in the browser. Nova uses the browser's default microphone. |
| "microphone permission denied" | Allow the microphone for `127.0.0.1:3220` in the browser. |
| "recognition error: network" | The browser can't reach its speech service. Check your connection or try another browser. |
| "Unknown speaker" or "commands blocked" | Record your voice again under **Nova → Trust → Capture voice**, or lower that record's voice threshold. A new microphone can cause this. |

## Installing more plugins

- **From the [Genesis plugin library](https://github.com/Genesis-Runtime/genesis-plugins):** run `git clone https://github.com/Genesis-Runtime/genesis-plugins.git ../genesis-plugins`, add plugin names to `enabledPlugins` in `profiles/default.json`, then run `npm run plugins:sync`. It lists any npm packages you still need to install. Keep the folder name `genesis-plugins`.
- **By hand:** put the plugin in its own folder under `plugins/`, with an entry file named `<name>-plugin.js`, and restart Nova.

Plugins run with Nova's own permissions, so only install ones you trust.

## Settings and data

Everything Nova writes goes in `runtime-data/`, which Git ignores. Its main settings file, `runtime-data/nova/observer.config.json`, is created on first start. Back up the folder to keep your data, or delete it to start again.

Passwords and tokens are kept in your operating system's keychain, through the **Secrets** tab.

## Environment variables

All are optional.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3220` | Web interface port |
| `NOVA_HOST` | `127.0.0.1` | Address to listen on. Don't expose Nova to the internet. |
| `NOVA_DATA_DIR` | `runtime-data` | Where settings and data are kept |
| `NOVA_INPUT_DIR` | `runtime-data/input` | Files for Nova to read |
| `NOVA_OUTPUT_DIR` | `runtime-data/output` | Files Nova produces |
| `QDRANT_URL` | `http://127.0.0.1:6333` | Qdrant address |
| `QDRANT_COLLECTION` | `observer_chunks` | Qdrant collection |
| `NOVA_SANDBOX_IMAGE` | `nova-safe` | Sandbox image |
| `NOVA_SANDBOX_CONTAINER` | `nova2-sandbox` | Sandbox container name |
| `NOVA_SANDBOX_STATE_VOLUME` | `nova2-sandbox-state` | Sandbox storage volume |
| `GENESIS_UI_LOCK_INACTIVITY_MS` | `1800000` (30 minutes) | Idle time before the voice lock returns |
| `GENESIS_SERVER_UNLOCK_TOKEN` | random | Token for unlocking without voice |

## Check that it's running

- <http://127.0.0.1:3220/api/health> should return `{"ok":true}`.
- `docker ps --filter name=nova` lists the containers, if you use them.
