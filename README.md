<div align="center">

# Tidy

**Scan. Clean. Reclaim.**

A desktop disk cleaner for Windows built with Electron, React and Vite.
Tidy scans known junk locations on your C: drive, groups what it finds into
clear categories, and keeps anything that needs your judgment behind review.

[![Latest release](https://img.shields.io/github/v/release/Vanflame/tidy-disk-cleaner)](https://github.com/Vanflame/tidy-disk-cleaner/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Website](https://img.shields.io/badge/site-tidy.vanflame.dev-9BE216)](https://tidy.vanflame.dev/)
[![Platform](https://img.shields.io/badge/platform-Windows-5AB1F7)](https://github.com/Vanflame/tidy-disk-cleaner/releases/latest)

</div>

![Tidy overview](docs/assets/overview.webp)

## What it does

| Surface | What you get |
| --- | --- |
| **Overview** | Free space, used space, reclaimable space, drive breakdown and top storage categories |
| **Safe cleanup** | Known caches, temp files, crash dumps and other low-risk cleanup targets |
| **Needs review** | Larger files and ambiguous categories stay unselected until you choose them |
| **Activity** | Recent scans and cleanup runs so you can see what happened |
| **Automation** | Daily safe cleanup, quick clean and a floating clean button |
| **Desktop widget** | A small always-on-top control that can collapse against the screen edge |

## Screens

<table>
  <tr>
    <td width="50%"><img src="docs/assets/scan.webp" alt="Tidy scan progress"></td>
    <td width="50%"><img src="docs/assets/clean.webp" alt="Tidy safe cleanup list"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/review.webp" alt="Tidy review dialog"></td>
    <td width="50%"><img src="docs/assets/automation.webp" alt="Tidy automation page"></td>
  </tr>
</table>

## Safety model

- Scans are presented before cleanup starts
- Review categories are not selected by default
- Safe cleanup focuses on known junk locations instead of broad personal folders
- `Clean all safe` applies only to items marked safe
- Large or ambiguous files stay behind the review step

## Install

1. Download `Disk Cleaner Setup` from [Releases](https://github.com/Vanflame/tidy-disk-cleaner/releases/latest)
2. Run the Windows installer
3. Open Tidy, scan, then review the suggested cleanup

Website: https://tidy.vanflame.dev/

## Develop

```sh
npm install
npm run dev
```

## Build

```sh
npm run build
```

Produces a Windows installer in `release/`. The directory is git-ignored.

## Project layout

```text
build/              App icon resources
docs/               Marketing site and product media
src/main/           Electron main process, preload and floating widget
src/renderer/       React renderer for the app UI
```

## License

MIT. See [LICENSE](LICENSE).
