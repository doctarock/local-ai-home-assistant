![Preview](https://repository-images.githubusercontent.com/1188661951/fd2bd3dd-5d6e-489e-9259-59c827988f06)

# Nova

Nova is a self-hosted AI assistant and operator that runs on your own machine with local models. It has a web control panel, a task queue, sandboxed tools, voice and a 3D avatar.

## Built on Genesis

**Nova is the reference application for [Genesis Runtime](https://github.com/Genesis-Runtime/genesis-runtime).** Genesis was originally extracted from Nova and is now the independent infrastructure underneath it. Nova demonstrates how a complete AI operator can build its own orchestration, identity and autonomy on top of Genesis, while using independently developed plugins for shared capabilities.

| Layer | What it provides | Where it lives |
|---|---|---|
| **Nova** | Orchestration, identity, autonomy and the interface | `plugins/nova-runtime`, `plugins/nova-identity`, `plugins/nova-autonomy` and `public/` |
| **Shared plugins** | Capabilities any Genesis application can use, such as memory, sandboxing and mail | [Genesis plugin library](https://github.com/Genesis-Runtime/genesis-plugins) |
| **Genesis Runtime** | Plugin hosting, permissions, hooks and tools | [Genesis Runtime](https://github.com/Genesis-Runtime/genesis-runtime), bundled in `vendor/genesis-runtime/` |

## Nova is back

I said 1.6 would be the last Nova interface release. In the end, I've decided to refresh Nova instead.

Nova 2 keeps the interface, avatar, voice and queue-first way of working, and rebuilds what's underneath on Genesis. Nova's own engine is now a set of plugins too.

**This is an alpha.** Please read [What's in this release](#whats-in-this-release) before installing.

- **Looking for 1.6?** It's still here, at [commit 7420ce6](https://github.com/doctarock/local-ai-home-assistant/tree/7420ce6).
- **Upgrading?** Nova 2 is a fresh start. It doesn't import 1.x settings, tasks or data, so install it in a new folder.

## What's in this release

This repository contains Nova's host, web interface and engine, plus the default Genesis plugins it relies on:

| Plugin | What it adds |
|---|---|
| `sandbox` | Runs tools in a locked-down Docker container. Chat and tasks need it. |
| `workspace` | File and project tools |
| `memory` | Lessons and notes Nova keeps between tasks |
| `retrieval` | Document indexing and search, using Qdrant. You choose the embedding model. |
| `secrets` | Passwords and tokens, stored in your system's keychain |
| `model-provider` | Connections to Ollama and other model providers |

For mail, calendar, finance, Home Assistant and more, see the [Genesis plugin library](https://github.com/Genesis-Runtime/genesis-plugins).

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer, [Docker](https://www.docker.com) and [Ollama](https://ollama.com), all running.

```bash
git clone https://github.com/doctarock/local-ai-home-assistant.git
cd local-ai-home-assistant
npm install

docker build -t nova-safe .     # the tool sandbox
docker compose up -d qdrant     # document search

ollama pull qwen2.5:1.5b        # conversation
ollama pull qwen3.5:9b          # tasks

npm start
```

Then open <http://127.0.0.1:3220>. Nova writes its default settings on first start.

For document search, voice and other models, see the [installation guide](docs/INSTALLATION.md).

## What Nova does

- **Queue-first tasks:** requests become tasks you can follow, pause, answer or stop.
- **Several models at once:** a small model handles conversation while larger ones do the work, on one machine or across your network.
- **Sandboxed tools:** tools run in a locked-down Docker container, not on your computer directly.
- **Memory and document search:** Nova remembers lessons from past tasks and searches your files.
- **Voice:** say "Nova" to start and "thank you" to finish.
- **A 3D avatar** that reacts to the conversation and moves her mouth with the words she speaks. The mouth shapes follow the approach in [AI Video Call](https://github.com/bentay85/AI-Video-Call) by bentay85.
- **Plugins** that add tools, tabs, hooks and scheduled jobs.

## Security

- **Run Nova on a trusted local machine or network only.** The interface isn't suitable for the open internet. It listens on `127.0.0.1` by default.
- **Don't rely on voice recognition as security.** Its accuracy is limited.
- **Email trust has no spoofing protection**, so be careful about which senders you trust.
- **Keep the Docker sandbox in place.** It is the main barrier between the models and your computer.
- Passwords and tokens belong in the **Secrets** tab, which uses your operating system's keychain. Your settings and data stay in `runtime-data/`, which Git ignores.

## Documentation

- [Installation](docs/INSTALLATION.md)
- [Genesis plugin library](https://github.com/Genesis-Runtime/genesis-plugins)
- [Plugin developer guide](docs/PLUGIN-SYSTEM.md)
- [Standard Genesis hooks](vendor/genesis-runtime/docs/hooks.md)
- [API reference](docs/API.md)
- [Changelog](CHANGELOG.md)

## Project layout

| Path | Contents |
|---|---|
| `server.js` | The host: web server, admin security and plugin manager |
| `public/` | Web interface and avatar |
| `plugins/nova-runtime/` | Nova's engine: queue, intake, workers and tools |
| `plugins/nova-autonomy/` | Periodic background jobs |
| `plugins/nova-identity/` | Nova's persona and trust rules |
| `plugins/_catalog/` | The default Genesis plugins |
| `profiles/default.json` | The list of enabled plugins |
| `vendor/genesis-runtime/` | The bundled Genesis runtime |
| `runtime-data/` | Your settings and data, created on first start |

## More plugins

The [Genesis plugin library](https://github.com/Genesis-Runtime/genesis-plugins) has 51 plugins, sorted by category. To add some, clone it beside your Nova folder:

```bash
git clone https://github.com/Genesis-Runtime/genesis-plugins.git ../genesis-plugins
```

Add the names of the plugins you want to `enabledPlugins` in `profiles/default.json`, then run:

```bash
npm run plugins:sync
npm start
```

The library's `agent-runtime` plugin isn't for Nova, which has its own engine.

### Plugins for Nova 1.x

These older versions were written for 1.x and haven't been tested with Nova 2. Many have newer versions in the library:

- [Sprite](https://github.com/doctarock/Sprite-Plugin-for-Home-Assistant)
- [Multilingual Recognition](https://github.com/doctarock/Multilingual-Recognition-Plugin-for-Home-Assistant)
- [Governance](https://github.com/doctarock/Governance-Plugin-for-Home-Assistant)
- [Code Review](https://github.com/doctarock/Code-Review-Plugin-for-Home-Assistant)
- [Auto-plan](https://github.com/doctarock/Auto-plan-Plugin-for-Home-Assistant)
- [Browser (Playwright)](https://github.com/doctarock/Browser-Plugin-for-Home-Assistant-playwright-)
- [Philosophy](https://github.com/doctarock/Philosophy-Plugin-for-Home-Assistant)
- [WordPress Bridge](https://github.com/doctarock/Wordpress-Bridge-Plugin-for-Home-Assistant)
- [Finance](https://github.com/doctarock/Finance-Plugin-for-Home-Assistant)
- [Mail](https://github.com/doctarock/Mail-Plugin-for-Home-Assistant)
- [Calendar](https://github.com/doctarock/Calendar-Plugin-For-Home-Assistant)
- [Project](https://github.com/doctarock/Project-Plugin-for-Home-Assistant)

## Related projects

- [Speck](https://github.com/doctarock/Speck), a cognitive runtime for small local models, also built on Genesis
- [AI suite](https://github.com/Pixel-Forge-AU/Hilbert-Unofficial-Suite/tree/main/ai-suite)

## Contributing and support

Issues, forks and pull requests are welcome. If Nova is useful to you, you can [buy me a coffee](https://buymeacoffee.com/pixelforgestudio).

Nova is licensed under the [GNU GPL v3](LICENSE).
