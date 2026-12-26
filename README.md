# Omarchy Motorsport

A bar widget for the Omarchy desktop. It shows the next race session and a countdown.
A click opens a panel with the sessions to come, in your local time.

```
F1 Las Vegas 4d 09h
```

Series: F1, MotoGP, NASCAR Cup, Formula E, WEC, IMSA, Supercars, IndyCar. Flagship classes only: no support series.
F1 and MotoGP are on by default.

Unofficial. Not affiliated with any race series. See [NOTICE](NOTICE).

## Install

```bash
omarchy plugin add https://github.com/GrantCharge/omarchy-motorsport.git
```

```bash
omarchy plugin enable io.github.grantcharge.motorsport
```

Plug-ins run unsandboxed inside the Omarchy shell. Read the code before you enable it.

## Use

| Action | Result |
|---|---|
| Left click | Open or close the sessions panel |
| Middle click | Refresh the calendars now |
| Escape | Close the panel |
| Tab | Go to the next bar panel |

While a session runs, the bar shows `● live`.

## Settings

Set these in the widget settings, or inline on the widget entry in `~/.config/omarchy/shell.json`.

| Key | Type | Default | Meaning |
|---|---|---|---|
| `f1`, `motogp` | boolean | `true` | Show this series |
| `nascar`, `fe`, `wec`, `imsa`, `supercars`, `indycar` | boolean | `false` | Show this series |
| `showCountdown` | boolean | `true` | Countdown in the bar |
| `showSeriesLabel` | boolean | `true` | Series name in the bar |
| `panelRows` | integer 3–12 | `6` | Sessions listed in the panel |
| `raceOnly` | boolean | `false` | Hide practice and qualifying |

Example entry:

```json
{ "id": "io.github.grantcharge.motorsport", "wec": true, "raceOnly": true }
```

## What it needs

- Omarchy Quattro (the Quickshell desktop).
- `curl`. Omarchy installs it by default.

There is no installer, no build step, no service and no account.

## Network and privacy

The plug-in makes read-only requests with `curl` to these five hosts, and to no other host:

| Host | Series |
|---|---|
| `api.motogp.pulselive.com` | MotoGP |
| `cf.nascar.com` | NASCAR Cup |
| `www.formula1.com` | F1 |
| `www.fiaformulae.com` | Formula E |
| `www.fiawec.com` | WEC |

- It contacts a host only if you turned on a series from that host.
- It asks at most every 6 hours. Within 48 hours of a session it asks at most every hour.
- It sends no personal data and has no telemetry.
- It runs no shell command other than `curl` and one `mkdir -p` for the cache folder.

## Offline

`calendar.json` is the bundled calendar for the 2027 season. It has F1, MotoGP, NASCAR Cup, WEC, IMSA, Supercars and IndyCar.
The widget uses it when a source does not answer. The panel footer then says `offline, bundled calendar`.
Formula E needs the network once.

IMSA, Supercars and IndyCar have no live feed. They come only from `calendar.json`.
IMSA, Supercars, WEC, NASCAR and most MotoGP rounds show the race day, with no countdown, until the series publishes session times.
The live NASCAR and MotoGP feeds add times when they have them.

F1 includes pre-season testing: four days in Sakhir, Bahrain, from 24 to 27 February 2027. F1 says the times are TBC, so each day shows as a date with no countdown.

NASCAR shows only races with Shane van Gisbergen. He races every Cup round in 2027 (Trackhouse #88), so the widget shows the full Cup Series.
He also makes select O'Reilly starts for JR Motorsports (#9). JR Motorsports has not published which races yet, so the O'Reilly Series is not in the widget. Moto2, Moto3, the O'Reilly Series and the Truck Series were removed.

`tools/build-calendar.js` rebuilds `calendar.json`. See the comments at the top of that file.

## Files it writes

One file: `~/.cache/omarchy-motorsport/cache.json` (or under `$XDG_CACHE_HOME`).

## Remove

```bash
omarchy plugin remove io.github.grantcharge.motorsport
```

```bash
rm -r ~/.cache/omarchy-motorsport
```

Nothing else stays on the machine. No process keeps running.

## Develop

```bash
node --test tests/model.test.js
```

```bash
node tests/live-check.js
```

The first command tests the calendar rules and parsers with saved pages. It needs no network and no Omarchy.
The second command fetches each real source once and prints the next session per series.

On an Omarchy machine:

```bash
omarchy plugin validate ~/.config/omarchy/plugins/io.github.grantcharge.motorsport
```

```bash
omarchy-shell shell summon io.github.grantcharge.motorsport '{}'
```

## Known limits

- F1, Formula E and WEC have no public feed. The plug-in reads their web pages. A site redesign can break a parser. The widget then keeps the last good data.
- Formula E publishes days, not times, so it shows no countdown.
- The F1, IMSA, Supercars and IndyCar race lists come from the bundled calendar. Each new season needs a new `calendar.json`.
- With more than one monitor, each bar loads its own copy of the calendars.

## Credits

- Calendar rules and parsers: ported from [OmarchyTV](https://github.com/piermark/omarchytv) (MIT, © Marco Porro; racing calendars by Grant Charge).
- Widget and panel structure: the Omarchy built-in clock and weather plug-ins (MIT).

MIT. See [LICENSE](LICENSE).
