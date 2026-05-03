# bastion-discord

A minimal single-process Discord bot that bridges Discord interactions with locally-running AI coding harnesses (gemini-cli via ACP or pi-agent via RPC).

## Discord Setup

Create a Discord application and bot before running for the first time.

### 1. Create the Application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**
2. Give it a name (e.g. `bastion`) and click **Create**
3. Copy the **Application ID** — this is your `discord.clientId`

### 2. Create the Bot

1. In the left sidebar click **Bot**
2. Click **Add Bot** → **Yes, do it!**
3. Under **Token** click **Reset Token**, copy it — this is your `discord.token` (treat it like a password)
4. Enable the following **Privileged Gateway Intents**:
   - **Server Members Intent** — required for role-based access control
   - **Message Content Intent** — required to read message text in threads and DMs

### 3. Invite the Bot to Your Server

1. In the left sidebar click **OAuth2 → URL Generator**
2. Under **Scopes** select: `bot`, `applications.commands`
3. Under **Bot Permissions** select:
   - `Read Messages / View Channels`
   - `Send Messages`
   - `Create Public Threads`
   - `Send Messages in Threads`
   - `Manage Threads` *(to rename threads after first message)*
   - `Attach Files` *(for long responses sent as file)*
   - `Read Message History`
4. Copy the generated URL, open it in a browser, and invite the bot to your server
5. Copy your **Server ID** (right-click server icon → **Copy Server ID** with Developer Mode on) — this is your `discord.guildId`

### 4. Configure the Bot

Copy `.bastion.example.json` to `.bastion.json` and fill in your values:

| Field | Required | Description |
|---|---|---|
| `discord.token` | ✅ | Bot token from step 2 |
| `discord.clientId` | ✅ | Application ID from step 1 |
| `discord.guildId` | ✅ | Server ID from step 3 |
| `discord.defaultChannelId` | optional | Fallback channel for `/thread` promotions |
| `harness.type` | ✅ | `"gemini-acp"` or `"pi-agent-rpc"` |
| `harness.path` | optional | Path to harness binary (auto-detected via `which` if omitted) |
| `harness.cwd` | optional | Working directory for the harness (defaults to `process.cwd()`) |
| `harness.idleTimeoutMs` | optional | Thread process idle kill timeout in ms (default: `1800000` = 30 min) |
| `harness.ephemeralTimeoutMs` | optional | DM process idle kill timeout in ms (default: `60000` = 60 sec) |
| `access.allowedRoles` | optional | Array of role IDs allowed to use the bot — empty means all members |

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the bot:
   ```bash
   npm start
   ```

## Multiple Instances

Use `--config` to point at a different config file per instance:

```bash
node src/index.ts --config ~/.bastion-gemini.json &
node src/index.ts --config ~/.bastion-pi.json &
```

Slash commands are registered automatically on each startup (guild-scoped for instant updates, global for DM access).

## Commands

| Command | Surface | Description |
|---|---|---|
| `/new [message]` | Guild channel or DM | Create a new session (thread in guild, ephemeral in DM) |
| `/list [query]` | Any | List recent sessions |
| `/resume [query] [message]` | Guild channel or DM | Fuzzy search sessions → resume in thread or DM |
| `/thread [channel-id] [message]` | DM | Promote active DM session to a guild thread |
| `/end` | Thread or DM | Kill process; session path retained (resumable later) |
| `/stop` | Thread or DM | Interrupt current agent turn |
| `/call name:<prompt>` | Thread or DM | Send harness trigger string for named prompt/skill |

Plain messages in a thread are forwarded to the harness process (auto-spawned if dead, resuming saved session).  
Plain DMs continue the current session or start a new one if none exists.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for a full breakdown of the module structure, data flow diagrams, and session lifecycle.
