# Herdr-Hansol

Herdr-Hansol is a pixel-art layout for [Herdr App](https://herdr.dev) that shows the status of your coding agents at a glance. The default scene is **MOSSES**, a space console where each workspace is a planetary system, and you can switch to an **adventurers' guild hall** scene. The interface is in Korean, with the Hansol logo and a dark theme.

![MOSSES overview](hansol/preview-mosses.png)

## Screenshots

The screenshots show made-up demo agents.

| MOSSES: one workspace | MOSSES: board |
| --- | --- |
| ![MOSSES planetary system](hansol/preview-mosses-system.png) | ![MOSSES board](hansol/preview-mosses-board.png) |

Adventurers' guild hall, with 8 demo agents in 3 workspaces (North, West, East). In the app, name tags and status marks are shown as well.

![Adventurers' guild hall sample](hansol/preview-guild-day.png)

## Pros and cons

Pros:

- One screen shows every workspace (planet) and agent (moon). The ring color gives each agent's state, and a moon stays visible while it passes behind its planet.
- **INBOX** lists approval requests with the choices the terminal offers, so you can answer without opening the terminal.
- **AGENT STATUS** keeps what each agent is doing and has done.
- Git, pull requests, CI and dev tools open from a planet's menu.
- Planets can be dragged into place, and a workspace opens in its own close-up view.
- **BOARD** shows the same agents as cards, one column per workspace.

Cons:

- The app stops a view that takes too long to draw. When the CPU is busy, "This view could not be re-rendered" can appear for a moment. On one PC, stops fell from at least 513 to 56.5 an hour (89%) after the redesign. They did not reach zero.
- The screen froze once with a `Null "null"` error after switching layouts. The cause is not known. Saving `main.js` in the installed mod folder again reloaded the mod and brought the screen back.
- The interface is in Korean only.
- It was made and measured on Windows. The fonts Malgun Gothic and Consolas are expected, and other systems were not tested.
- The theme file has to be copied by hand (see Installation).
- Planet positions, workspace order and app settings stay on each PC. They are not part of this repository.
- By default the mod closes a workspace after its last agent leaves (when no terminal is left in it), names new ones and moves a team into one workspace. Set `office.auto_rooms` to `false` in `config.json` to turn this off.

## Features

- Shows running agents, such as Claude Code and Codex, by workspace in MOSSES (default) or the guild hall.
- Switch the layout from the **설정** (Settings) menu in the header.
- In MOSSES, select **Color** in the header to choose a dark theme. Nuxt is the default, alongside Linear, LangChain, Sentry, Storybook and Raycast. Hover over a swatch for its name.
- Shows the working, awaiting approval, reported and idle counts in the header.
- Selecting an agent opens its terminal in a popup, with its workspace and status.
- **에이전트 상세** (Agent details) at the bottom shows the conversation and tool runs.
- Right-click a planet in MOSSES for its menu. **GIT** there opens the workspace's repository: commit graph, changed files, commit, push (with a confirm step), branch switch, GitHub PRs and CI runs (`gh`), GitLab merge requests, issues and pipelines (the token Git already stores), and dev tools (Explorer, VS Code, a terminal, npm scripts, `.env` keys, listening ports).
- A Codex conversation is linked only when the request and history on screen match exactly one session. Otherwise the terminal screen is shown.

## Installation

Herdr App and herdr-core must be installed. Python 3.10 or later with `numpy` and `Pillow` is also required.

Ask an agent in Herdr App:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/evelynn/Herdr-Hansol/tree/main/hansol
```

Copy the JSON files from `hansol/themes/` to `~/.config/herdr-app/themes/` so all six terminal palettes are available from **Color**.

After installing, select the layout. It opens in MOSSES:

```powershell
python -m pip install numpy pillow
herdr-app check "$env:USERPROFILE\.config\herdr-app\mods\hansol"
herdr-app do layout.switch --name hansol
```

The first run generates the scene images, so the screen may take a while to appear.

## Configuration

To change workspaces, weather, colors and agent launch settings, create `config.json` in the installed mod folder, using `hansol/mods/hansol/config.example.json` as a reference. The defaults work without it.

```powershell
herdr-app do hansol.demo
```

This command turns the demo agents on or off. [hansol/RECIPE.md](hansol/RECIPE.md) describes the screen layout and behavior.

## License

[MIT License](LICENSE). The pixel art is under the same license.
