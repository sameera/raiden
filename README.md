<p align="center">
  <img src="docs/assets/raiden.png" width="144" height="144" alt="Raiden logo, an angular cyan and blue R">
</p>

# Raiden

Raiden is a self-hostable Chrome extension designed to bring sprint goals and an epic-to-story timeline directly into GitHub Projects. Built for teams using the Nexus pipeline, it helps teams keep sprint goals in view and see how stories roll up into epics without leaving GitHub.

[Product context](docs/product/context.md)

## Run the PWA locally

From the repo root, run `pnpm local:web` and open
<http://localhost:4210>. The target builds the web app before serving it.

After editing, restart the target and reload the page. To verify the loaded build,
compare the terminal's `Raiden build` timestamp with the `raiden-build` meta tag
in DevTools Elements and the `Raiden build` message in DevTools Console. All three
show the build time in the build machine's local timezone, with milliseconds and
the UTC offset.

### Use the live backend locally

Run `pnpm local:server` for the GitHub sign-in exchange. In another terminal,
run `pnpm local:web:live` and open <http://localhost:4210>. **Writes affect
production.** Stop the web server and run `pnpm local:web` to switch back.

Both modes use the host and port from `RAIDEN_WEB_RETURN_URL` in
`.env.frontend.local` for the server and `/api/*` proxy. Opening the other
loopback name (`localhost` or `127.0.0.1`) redirects to the configured origin
so GitHub sign-in keeps its state. Live mode takes the backend URL
and web origin from `.env.frontend.prod`. The initial `/auth/exchange` uses
`.env.frontend.local` because the production backend only accepts its deployed
callback. Both files must use the same GitHub client ID. Keep the localhost
callback registered with that GitHub App.

## License

Raiden is free software: you can redistribute it and/or modify it under the terms
of the GNU General Public License as published by the Free Software Foundation,
either version 3 of the License, or (at your option) any later version. See
[LICENSE](LICENSE) for the full text.
