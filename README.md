# Tidy

A desktop disk cleaner for Windows built with Electron, React and Vite.

Tidy scans well-known caches, temp directories and other junk locations on
your C: drive, groups them into categories, and lets you reclaim space in a
couple of clicks. Categories that might contain things you care about are
held back for review before anything is deleted.

## Automation

- **Daily cleanup**: schedule a safe cleanup to run once a day at a time you
  pick, with an optional Windows notification when it finishes.
- **Floating clean button**: a small always-on-top widget you can park
  anywhere on screen. Drag it to a screen edge and it collapses into a slim
  tab that slides out on hover, like the Edge drop flyout. One click cleans
  every safe category.
- **Quick clean**: trigger the same one-tap cleanup from the Automation page.

## Develop

```sh
npm install
npm run dev
```

## Build

```sh
npm run build
```

Produces a Windows installer in `release/`.
