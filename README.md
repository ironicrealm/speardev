# speardev

The Spearhead Discord bot. It handles:

- **Verification**: links a Discord account to a Roblox account (a code in their Roblox profile "About").
- **Waves**: staff open and close application waves.
- **Applications**: verified players apply through a form, staff accept or deny with one click.
- **Group**: accepted players are let into the Roblox group automatically and land on **Waved**.
- **PD logs**: deaths from the game are posted live per event, and the player gets a 2-minute timeout in every server.
- **Deployment alerts**: staff type `;alert` in game, fill in a header and message, and it posts to Discord (pinging @Waved) with a Deploy button that joins that server.
- **Tickets**: Death Appeal, General Support and Event Request, each in its own private channel. Appeals can be voided, which restores the character in game automatically.
- **Memorial wall**: every permadeath gets a memorial entry; it's removed again if the death is voided.
- **Dossier**: `/dossier` shows a Processor's service record.
- **Soft bans**: `/ban` gives the Banned role. Banned members stay in the server but can only read the tickets channel and open a Ban Appeal.
- **Leave of absence**: `/loa request`, approved or denied by staff. People on leave are skipped by activity checks and the 7-day rule.
- **Activity checks**: `/activity start` posts a roll call. When it closes, staff confirm who gets moved to Inactive.
- **7-day rule** (off until you turn it on): a warning DM after 5 days without playing, moved to the Inactive rank after 7.
- **Nicknames**: everyone's Discord nickname follows their character, "Lore Name [username]", or just their username when they have no character. In every server the bot is in.
- **`/me`**: your character right now (wounds, unspent points, letters, your last requisition). Only you see it.
- **Letters**: `/letter` writes to another character. It turns up in their barracks locker at their next deployment, and comes back if they die first.
- **Requisitions**: `/requisition` asks for ammunition, medical supplies, rations, building materials or a Juggernaut repair. Staff approve or deny; approved ones arrive as a crate at the map's supply drop.
- **Front line**: a live servers list (staff are never counted) and a map of each sector, sent from the game's staff MAP tab.

---

## How it works for players

1. Press **Verify** on the panel, type their Roblox username, put the code they get into their Roblox **About**, press **Check**.
2. While a wave is open, press **Apply** and answer the questions. Roblox username and profile link are filled in automatically.
3. Staff accept or deny. They get a DM either way (with the reason, if staff gave one).
4. If accepted, they request to join the Roblox group. The bot accepts the request within about a minute and gives them **Waved**.

## Staff commands

| Command | What it does |
|---|---|
| `/setup` | Posts the Verify / Apply panel in the current channel. `/setup panel:Tickets` posts the ticket panel |
| `/dossier` | Anyone: shows a Processor's service record (events, last seen, KIA) |
| `/ban @member [reason]` | Soft ban: they can only see the tickets channel. Rejoining doesn't remove it |
| `/unban @member` | Lifts a soft ban |
| `/loa request days reason` | Anyone: ask for a leave of absence. `/loa end` ends it early, `/loa list` (staff) shows who is on leave |
| `/activity start hours [note]` | Posts a roll call here, pinging @Waved. `/activity end` closes it early, `/activity status` shows the count |
| `/inactivity enable / disable / status / preview` | The automatic 7-day rule. **Off by default**: turn it on once the game is out. `preview` shows who would be warned or removed without doing anything |
| `/waves open name:Wave 3` | Opens a wave (the Apply button turns on) |
| `/waves close` | Closes the wave (shows how many were accepted / denied / still waiting) |
| `/waves status` | Shows the current wave and its numbers |
| `/wave roblox` | Waves someone straight away: their group join request is accepted (now, or when they send it) and they get the Waved rank. Logged in the wave logs channel |
| `/unwave roblox [reason]` | Moves a Waved member to Inactive and takes the Waved role. Logged in the wave logs channel |
| `/whois` | Who a member or Roblox account is linked to, and their application status |
| `/unlink` | Removes someone's link so they can verify again |
| `/update` | Anyone: fixes your Verified / Waved roles from your group rank. `/update member:@x` (staff) does it for someone else, `/update everyone:True` (staff) checks every linked member at once |

Applications show up in the review channel with **Accept** and **Deny** buttons. Anyone with the Moderator, Admin or Developer role (or Discord Administrator) can review. Only the first click counts.

## Staff team

The bot keeps the staff team: ranks Trial Mod, Mod, Admin, Vice Head and Head. It gives the roles in the main server, the staff server and the squadron server, and the permissions in game (the game asks the bot when someone joins). Settings are under `Staff` in `src/config.js`.

| Command | What it does |
|---|---|
| `/staff profile [user]` | Rank, time this week and all time, events hosted / present, voids, warnings |
| `/staff list` | Everyone on the team |
| `/staff set user rank` | Vice Head and up: add someone or change their rank. Use this once for everyone already on staff |
| `/staff lore user on/off` | Vice Head and up: lore commands in game (`;glitchspecial`, `;nuke`, `;awaken`, `;endpd`, lore talents) |
| `/staff warn user reason` | Admin and up, on staff below them. 2 at most, each runs out after 30 days. Going over asks Head / Vice to Remove or Keep |
| `/staff unwarn user [warning]` | Vice Head and up: takes a warning back |
| `/staff remove user [reason]` | Vice Head and up: roles, staff server and in-game permissions gone |
| `/staff report` | Head: post the weekly time report now and start a new week |
| `/staffapps open / close / panel` | Vice Head and up: staff applications, and the Apply for Staff button |
| `/hosting event [details]` | Any staff: posts in the hosting channel and pings every staff rank. Others press **Partake in hosting**, the host (or an Admin) allows or denies |
| `/staff points view [user]` | Someone's shop points and what they earned lately |
| `/staff points give / take user amount reason` | Vice Head and up: points for anything else that helps (they get a DM) |

- **Applications**: two-page form, reviewed in the staff app logs channel. Admins press **Vote Yes**, Head / Vice **Approve**, **Deny** or **Interview** (a private channel). Approved people become Trial Mods, get a one-time invite to the staff server by DM and their roles when they join.
- **Time**: every minute the game reports staff on the Staff slot who aren't idle (no input for 5 minutes). The time logs channel has a live list; Sunday 20:00 (Berlin) it posts the week with a ping and warns anyone under 2 hours (not on leave, not Head / Vice, not new that week).
- **Event logs**: when an event ends, who hosted it and which staff were on the Staff slot.
- **Voids**: Mods and up accept death appeals; a Trial Mod pressing Accept asks a Mod instead. Every void is logged in the void logs channel.
- **Trial review**: a week after joining, a Trial Mod's stats are posted in the staff app logs channel with Promote / Extend / Remove.
- **Staff shop**: points for closing or deciding a ticket (5), each hour on the Staff slot (10, paid at the weekly report), reaching the weekly hours (20), hosting an event (25) and being there when one ends (10). The shop channel has the panel: hair colour change, appearance change (an Admin does it), custom eyes, talent hands (7 a week) and attribute resets. Game items arrive on their character (Default slot) next time they play it; a failed delivery refunds. Purchases and appearance requests (Done / Refund) go to the command logs channel. Prices and limits are in `Staff.Shop` in `src/config.js`.
- **Names in the staff server**: `Username [Rank]` with their Roblox username (Discord username until they verify). Character nicknames don't apply there. Set when the bot starts, when their rank changes and when they join.
- **Squadrons**: 14 squadrons (Spearhead is invite only). Captains and Vice-Captains recruit in game; the squad logs channel in the staff server gets joins, kicks, promotions, the fallen and squadrons without a leader. The roster channel keeps a squadron standing board and posts each week's results (the best squadron gets an extra Fido cart). Every squadron has a Discord role; Captain and Vice-Captain keep theirs. Nicknames start with the squadron's code (VG, BY...).
- **Wave logs**: the wave logs channel in the staff server shows who waved who (accepted applications and `/wave`) and who was moved to Inactive (`/unwave` and the inactivity rules).
- **Event requests**: staff press **Request an event** in the event requests channel (name, what happens, what they need). Admins and up **Accept**, **Accept with changes** or **Deny** (not their own); every decision moves to the accepted events channel (the request is removed) and the host gets a DM.
- **Command guide**: the commands channel in the staff server keeps every game command by topic and rank, plus the bot's commands. Game servers send their list when they start, so it stays up to date by itself.
- The bot needs to be in the staff server with **Manage Roles**, **Kick Members** and **Create Invite**, and its role above the staff roles in every server.

## Settings

- Secrets and channel IDs go in `.env` (copy `.env.example`). **Never upload `.env`.**
- Everything else is in `src/config.js`: staff role names, the Verified / Waved Discord roles, group ID and rank, and the application questions.

---

## Setup (one time)

### 1. Discord bot

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**. Name it.
2. Open **Bot**, click **Reset Token**, copy the token. This goes in `.env` as `DISCORD_TOKEN`.
3. Open **OAuth2 → URL Generator**. Tick `bot` and `applications.commands`. Under bot permissions tick
   **View Channels, Send Messages, Embed Links, Attach Files, Read Message History, Manage Roles, Manage Channels, Moderate Members**. Open the link and add the bot to your server.
4. In your server settings → **Roles**, drag the bot's role **above** `Verified` and `Waved`, or it can't give those roles out.

### 2. Discord server

1. Create the roles `Verified` and `Waved` (or change the names in `src/config.js`).
2. Make an applications channel (public) and a review channel (staff only). Optional: a log channel (staff only).
3. Turn on **Developer Mode** (User Settings → Advanced), then right-click to **Copy ID** for the server and channels. These go in `.env`.

### 3. Roblox group and API key

1. Your group must use **manual approval** for join requests (Community settings), otherwise anyone can join without applying.
2. Go to the [Creator Dashboard → Open Cloud → API Keys](https://create.roblox.com/dashboard/credentials) and click **Create API Key**.
   Create it as the group owner, or with the Spearhead group selected.
3. Under **Access Permissions**, add **groups**, pick the Spearhead group, and allow **read** and **write**.
4. Under **Security**, add your server's IP address (or `0.0.0.0/0` to allow any).
5. Save and copy the key. It goes in `.env` as `ROBLOX_API_KEY`.

### 4. Run it on the DigitalOcean server

Connect to your server (DigitalOcean → your Droplet → **Console**), then:

```bash
# Node.js 22 (skip if `node --version` already shows v22.13 or newer)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# GitHub CLI, to download the private repo
sudo apt-get install -y gh
gh auth login            # pick GitHub.com, HTTPS, log in with a browser code

# Download the bot
gh repo clone ironicrealm/speardev
cd speardev
npm install

# Settings
cp .env.example .env
nano .env                # fill in the values, then Ctrl+O, Enter, Ctrl+X

# Check it works
npm test

# Keep it running (and restart it if the server reboots)
sudo npm install -g pm2
pm2 start npm --name speardev -- start
pm2 save
pm2 startup              # run the command it prints
```

Then in Discord: go to the applications channel, run `/setup`, and open a wave with `/waves open`.

### 5. Connect the game (PD logs, deaths, deployment alerts)

The game sends events to `https://spear.realmgame.info`. Four parts:

**a) Make a password.** On the server, run `openssl rand -hex 32` and copy the result.
Add it to `.env` as `GAME_SECRET=...`, then `pm2 restart speardev`.

**b) Point the subdomain at the server.** In Porkbun → your domain → **DNS**, add a record:
Type `A`, Host `spear`, Answer = your Droplet's IP address. Leave TTL as is.

**c) Add HTTPS in front of the bot.** Use whichever web server already runs your website.

If it's **nginx**, create `/etc/nginx/sites-available/spear`:

```nginx
server {
    server_name spear.realmgame.info;
    location / {
        proxy_pass http://127.0.0.1:3005;
        proxy_set_header Host $host;
    }
}
```

then:

```bash
sudo ln -s /etc/nginx/sites-available/spear /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d spear.realmgame.info
```

If it's **Caddy**, add this to `/etc/caddy/Caddyfile` and run `sudo systemctl reload caddy` (Caddy gets HTTPS by itself):

```
spear.realmgame.info {
    reverse_proxy 127.0.0.1:3005
}
```

Check it: open `https://spear.realmgame.info/health` in your browser. It should say `{"ok":true}`.

**d) Give the game the password.**
1. Creator Dashboard → your game → **Secrets** → **Create Secret**. Name `SpearBot`, secret = the same password, domain `spear.realmgame.info`.
2. In Studio: **File → Experience Settings → Security** → turn on **Allow HTTP Requests**.
3. Optional, for testing in Studio: add the same secret under **Local Secrets** there.

Each map can show a nicer name on Discord: select **Workspace** and add a string attribute `MapName`, e.g. `Wilderness 1`.

The bot also needs the **Moderate Members** permission in every Discord server for the death timeout, and its role must be above the people it times out.

### 5b. The website (spearhead.community)

The bot serves the website itself, from the `site/` folder, so `git pull` + `pm2 restart speardev` updates both.
Once the bot is restarted, the site already works at `https://spear.realmgame.info` (a handy preview).
The site reads live data from the bot: `/api/live` (servers and player dots, never staff), `/api/status`
(squadrons and whether applications are open) and `/api/map/<placeId>` (the last map scan from the MAP tab).

**a) Porkbun: point the domain at the Droplet.** Porkbun → **Domain Management** → `spearhead.community` → **DNS**.
1. Delete the parking records: anything pointing at `pixie.porkbun.com` (usually an `ALIAS` with no host and a `CNAME` with host `*`).
   Leave any `MX` or `TXT` records alone.
2. Add two records (Answer = the Droplet's IP, the same IP the `spear` record on realmgame.info uses):
   - Type `A`, Host empty, Answer = Droplet IP
   - Type `A`, Host `www`, Answer = Droplet IP

**b) The Droplet: add the domain to the web server.** Same as step 5c, with the new names.

nginx, `/etc/nginx/sites-available/spearhead`:

```nginx
server {
    listen 80;
    server_name spearhead.community www.spearhead.community;
    location / {
        proxy_pass http://127.0.0.1:3005;
        proxy_set_header Host $host;
    }
    # the game's door stays on spear.realmgame.info only
    location /game/ {
        return 404;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/spearhead /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d spearhead.community -d www.spearhead.community
```

Caddy, in `/etc/caddy/Caddyfile`, then `sudo systemctl reload caddy`:

```
spearhead.community, www.spearhead.community {
    respond /game/* 404
    reverse_proxy 127.0.0.1:3005
}
```

**c) News on the site.** The News page reads the announcements channel (`Site.NewsChannel` in `src/config.js`).
For posts written by people (not the bot), turn on **Message Content Intent**: Discord Developer Portal → your app →
**Bot** → Privileged Gateway Intents. Without it those posts show up empty and are left out.

Check it: `https://spearhead.community` shows the site and `https://spearhead.community/api/live` shows the live data.
The live map, the player count and the squadron numbers only appear once game servers are checking in.

### 6. Tickets

- Run `/setup panel:Tickets` in your tickets channel.
- Ticket channels are created in the tickets category. The bot needs **Manage Channels** (and **Manage Roles**) there.
- Staff (Moderator / Admin / Developer) see every ticket. Transcripts go to the log channel when a ticket closes.
- **Death Appeal → Accept Void** queues a restore. Game servers ask the bot every 10 seconds and apply it as soon as the player is in a server.

### 7. Soft bans

1. Discord Developer Portal → your app → **Bot** → turn on **Server Members Intent**. (Needed to put the Banned role back if someone leaves and rejoins. Without it the bot won't start.)
2. Server Settings → **Roles**: keep the bot's role **above** the Banned role.
3. The Banned role's ID is in `src/config.js` (`BannedRoleId`). On start the bot sets every channel so the Banned role can't see it, except the tickets channel (read only). New channels get the same rule automatically.

### 8. Activity

- Removing someone means: group rank → **Inactive** (rank 2), Waved Discord role removed, DM. Only Waved members are ever moved, never staff ranks. Staff, anyone on leave and active Patreon supporters (anyone with a Patreon tier role) are skipped.
- They can apply again in a later wave. When accepted, the bot moves them from Inactive back to Waved.
- The bot's Roblox account needs a group role **above Inactive** that can change ranks.
- Days and limits are in `src/config.js` under `Activity`.

### 9. Nicknames, letters, requisitions and the front line

- In **every** server the bot is in, give it **Manage Nicknames** and drag its role **above everyone's roles**. Discord never lets bots rename the server owner.
- Requisition cards go to `Channels.Requisitions`, the live servers list and maps to `Channels.Frontline` (both in `src/config.js`). Staff roles approve requisitions.
- In each map, tag one part `SupplyDrop` (hangar or barracks). Approved crates appear there. A map without one passes the crate on to the next server that has one.
- Maps: in game, open the staff **MAP** tab, make sectors with **NEW** (two clicks for the corners), set each one's name and state, then press **SEND**. What the camera sees is what gets drawn.

### Updating the bot later

```bash
cd speardev
git pull
npm install
pm2 restart speardev
```

Useful: `pm2 logs speardev` shows what the bot is doing, `pm2 status` shows if it's running.

---

## For developers

```
src/
  index.js              starts the bot, routes commands and buttons
  config.js             all settings
  core/database.js      SQLite storage (Node's built-in, no extra install)
  services/             the actual logic, no Discord code in here
    roblox.js           Roblox API (users, group join requests, ranks)
    links.js            Discord <-> Roblox verification
    waves.js            open / close waves
    applications.js     applications and their review result
    groupSync.js        lets accepted players into the group
  discord/              panels, forms, embeds, small helpers
  interactions/         Verify, Apply and Accept / Deny buttons and forms
  commands/             slash commands
tests/                  npm test
```

Needs Node.js 22.13 or newer. Data is kept in `data/speardev.db`.
