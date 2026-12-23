# Page Override: Aplikasi Kebun (`app`) — Log Air KWT Sindangjawa

Overrides `MASTER.md` with the warm garden-board direction produced by the `unslop` pass (methodology adapted from Damir Sokolovsky `@heydamir`, CC BY 4.0).

## Warm Garden-Board Palette
- `--color-background: #F5F3EE` (warm chalk/paper)
- `--color-card: #FCFBF8` (clean notebook surface)
- `--color-muted: #ECE9E1` (warm earth stone)
- `--color-border: rgba(26, 29, 26, 0.10)` (quiet hairline)
- `--color-border-input: rgba(26, 29, 26, 0.22)` (outdoor-readable field border)
- `--color-foreground: #1A1D1A` (primary ink, >16:1)
- `--color-secondary-fg: #4A5049` (secondary text, >7.8:1)
- `--color-muted-foreground: #686E66` (muted meta & icons, >4.8:1)
- `--color-primary: #1B6B3A` (deep leaf green, 6.5:1 with `#FFFFFF`), hover `#14532D`

## Restrained Semantic Water Tones (Always Paired With Status Dot + Label)
- **Lancar**: `#1B6B3A` text/dot/bar on `rgba(27, 107, 58, 0.09)`
- **Terbatas**: `#8A5311` text/dot, `#B7791F` bar on `rgba(138, 83, 17, 0.10)`
- **Kering**: `#A62626` text/dot, `#C53030` bar on `rgba(166, 38, 38, 0.09)`

## Typography, Layout & Signature
- Interface: `"DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif` (weights 400–600, base `16px`, sentence case).
- Times, durations, volumes: `"IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace` with `tabular-nums`.
- Papan Piket Hari Ini: flattened 2-lane ruled layout separated by hairlines (no card-in-card nesting); single primary green CTA reserved for uncompleted shifts.
- Signature: monospace shift stamp (`Pagi · 06.00` / `Sore · 15.30`) paired with a `6px` water indicator dot.
