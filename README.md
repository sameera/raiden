<p align="center">
  <img src="docs/assets/raiden.png" width="144" height="144" alt="Raiden logo, an angular cyan and blue R">
</p>

# Raiden

Raiden is a self-hostable Chrome extension designed to bring sprint goals and an epic-to-story timeline directly into GitHub Projects. Built for teams using the Nexus pipeline, it helps teams keep sprint goals in view and see how stories roll up into epics without leaving GitHub.

[Product context](docs/product/context.md)

## Run the PWA locally

From the repo root, run `nx run web:dev` and open
<http://localhost:4210>. The target builds the web app before serving it.

After editing, restart the target and reload the page. To verify the loaded build,
compare the terminal's `Raiden build` timestamp with the `raiden-build` meta tag
in DevTools Elements and the `Raiden build` message in DevTools Console. All three
show the build time in the build machine's local timezone, with milliseconds and
the UTC offset.

## License

Raiden is free software: you can redistribute it and/or modify it under the terms
of the GNU General Public License as published by the Free Software Foundation,
either version 3 of the License, or (at your option) any later version. See
[LICENSE](LICENSE) for the full text.
