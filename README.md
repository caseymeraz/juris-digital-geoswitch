# Juris Digital GeoSwitch

Unpacked Chrome extension for local SEO location testing on Google Search.

## Team install

See [INSTALL.md](INSTALL.md) for the Chrome install steps to send to the team.

## What it does

- Applies a Google `x-geo` request header built from the selected latitude and longitude.
- Adds a Google `uule` location parameter to generated search URLs.
- While enabled, rewrites normal Google search URLs to the active market automatically.
- Applies matching `Accept-Language`, `hl`, and `gl` search settings.
- Keeps separate active states for regular and incognito Chrome via Manifest V3 `incognito: "split"`.
- Stores a shared market library with Juris Digital legal SEO presets.
- Finds worldwide cities/markets from the popup and applies the selected result immediately.
- Adds a context menu for fast switching between recent markets.
- Provides search URL tools, UULE cookie clearing, import/export, and manual coordinate entry.

## Local install

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Click "Load unpacked".
4. Select this folder: `juris-digital-geo-switcher`.
5. Open the extension details and turn on "Allow in Incognito" for incognito use.

Chrome still requires the user-level incognito toggle. The manifest makes the extension eligible and keeps incognito state separate, but Chrome will not grant incognito access automatically.

## Notes

This is a clean Juris Digital rebuild and does not rely on the installed Web Store extension source.
