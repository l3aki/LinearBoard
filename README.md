# LinearBoard for Kiro Crew

Your Linear issues as a Kanban board inside Kiro Crew.

![Board](assets/screenshots/board.png)

## What it does

- **Board.** Issues from the Linear projects you choose, one column per workflow state. Cards show the fields of your saved Linear board view (falls back to ID, status, assignee, priority, project, labels and created date).
- **Kiro → Linear.** Drag a card to another column and the issue's state changes in Linear at once. If Linear refuses, the card goes back and a notice says why.
- **Linear → Kiro.** While the board is open and visible, the app asks Linear every 15 seconds for issues changed since its last read. The last synced board shows at once when you open the page and updates when fresh data arrives.
- **Issue view.** Click a card to read the issue inside Kiro: description, sub-issues, attachments, comments, activity and properties.
- **Several workspaces.** A Linear personal API key belongs to one workspace. Add each workspace with its own key and switch between them above the board.

The board shows open issues plus issues closed in the last two weeks, up to 1000 per workspace.

## Set up

This app has a Python backend: its routes run inside the Kiro Crew gateway and call the Linear API. Kiro Crew refuses third-party code by default, so allow it first: confirm the trust prompt when you enable the app, or set `agent.apps_allow_third_party` to `true` in `config.json`. Without it the install shows `app_execution_denied`.

1. Install the app from the Kiro Crew App Store and enable it.
2. In Linear open **Settings → Account → Security & access → Personal API keys** and create a key with Read and Write access.
3. Open **Linear** in the Kiro Crew sidebar, paste the key and choose the projects to show.
4. To add another workspace, press **Add workspace** and repeat with that workspace's key.

## Privacy

- No server, webhook or Linear admin rights are needed. Each person connects with their own key and sees what Linear lets them see.
- Keys are stored in the app's data folder under `secrets/` with owner-only permissions. The manifest lists that folder in `credentialMasks`, so agent shells and other apps cannot read it.
- The app talks only to `api.linear.app` and, for images inside issues, `uploads.linear.app`.

## Develop

```bash
cd ui && npm install && npm run build && cd ..
kirocrew app install "$(pwd)"
kirocrew app enable linear-kanban
```

Tests:

```bash
python3 -m unittest discover -s tests -v   # needs aiohttp; Kiro Crew's bundled Python has it
cd ui && npx tsc --noEmit -p tsconfig.json
```

## License

MIT
