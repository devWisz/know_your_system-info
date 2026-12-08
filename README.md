# know_your_system-info

A clean, static, client-side web tool to:

1. **Diagnose system info** — paste output from Windows (`systeminfo`, PowerShell, `ipconfig`, `powercfg`, BSOD stop codes) or macOS (`sw_vers`, `system_profiler`, `df -h`, `vm.swapusage`, `memory_pressure`, panic logs) to automatically detect common OS, memory, storage, battery, uptime, thermal, crash, and network issues along with actionable fixes.
2. **Browse Windows and macOS commands by scenario** — searchable, filterable list of copyable commands covering System Info, Memory & CPU, Storage & Disk, Battery & Power, Network, System Repair, Logs & Crashes, and Updates & Security.

## Privacy and Public Repo Safety

- Runs 100% locally in the browser with vanilla HTML, CSS, and JavaScript.
- Requires no API keys, no `.env` files, no build step, and no backend server.
- No pasted system information is sent anywhere.

## Project Structure

```
.
├── index.html          # Main page layout
├── styles.css          # Minimal flat stylesheet
├── data/
│   └── commands.js     # Windows and macOS command reference, collectors, and samples
├── js/
│   ├── analyzer.js     # Client-side system info parser and diagnostic rules engine
│   └── app.js          # UI controller for analyzer, filters, and clipboard copy
├── .gitignore
└── README.md
```

## Running Locally

Open `index.html` directly in any modern browser, or serve the folder locally:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Deployment

This repository is ready for static hosting on GitHub Pages, Cloudflare Pages, Netlify, or Vercel with no build command and root output directory (`.`).

## Author

Developed by [Sarjak khanal](https://sarjakkhanal.com).
