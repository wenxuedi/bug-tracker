# Bug Tracker (Chrome Extension)

A Chrome extension that reads your team's bug tables from Google Sheets and reports bugs by **developer** (Assignee), **tester** (Reporter) and **status**.

## Installation

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and select this folder (`bug-tracker`).
   If an older version is already installed, click the reload button (⟳) on its card instead.
3. Pin the extension to the toolbar.

## Getting started

1. Click the extension icon, then **Open dashboard** and go to **Sources**.
2. Open your Google Sheet, switch to the tab that holds the bug table and copy its URL from the address bar. The URL must include `#gid=`.
3. Paste the URL, give the sheet a name, optionally add its Jira release link, and click **Connect**.

You can connect several sheets or tabs, for example one per sprint or project.

## Features

### Popup

- **Sheet picker**: view the bugs of one sheet, or choose **All sheets** to combine them.
- Number of open bugs, closed and total, plus a breakdown of open bugs by status.
- **Developer | Tester** switch:
  - **Developer**: open bugs per developer.
  - **Tester**: open bugs per tester, and how many of them are waiting for that tester to retest.
- The selected sheet and tab are remembered for next time.
- **Open dashboard** opens the dashboard filtered to the selected sheet.

### Dashboard

- **Overview**
  - Summary numbers: open bugs, closed, completion, developers, testers.
  - Status distribution bar.
  - **By developer** table: bug counts per status, with progress.
  - **By tester** table: reported, still open, waiting for retest and closed, with progress.
  - Click any number to open the matching list of bugs.
- **Bugs**
  - Search by Jira ID, title or description.
  - Filter by sheet, status, developer, tester, priority and screen. Click a column header to sort.
  - Pagination with 25, 50 or 100 rows per page.
  - Click a row to see its description, comment, attachments and its position in the sheet. The ↗ button opens that row in Google Sheets.
- **Sources**
  - Add, edit or remove Google Sheet links, and see the sync status of each sheet.
  - Each sheet can have its own **Jira link** (a release or project page, e.g. `https://yourteam.atlassian.net/projects/KEY/versions/12332/...`). Jira IDs from that sheet link to the same Jira site.
  - Settings (saved automatically):
    - **Auto refresh**: how old the data can get before the extension reloads it.
    - **Closed statuses**: which statuses count as closed when calculating open bugs and progress. Statuses found in your sheets can be added with one click.

## Sheet access

The extension downloads each sheet as CSV using the Google account you are signed in with in Chrome. Either:

- Chrome is signed in to a Google account that **can view** the sheet, or
- the sheet is shared as **Anyone with the link can view**.

Sheet links and bug data are stored only on your device, in `chrome.storage.local`.

## Sheet format

The header row is detected automatically within the first 20 rows. Column names are not case-sensitive.

| Column | Required | Used for |
|---|---|---|
| `Status` | Yes | Status breakdown, open/closed counts |
| `Assignee` or `Issue Title` | At least one | Developer stats, bug title |
| `Reporter` | | Tester stats |
| `Issue #`, `Jira ID`, `In JIRA?` | | Bug details, Jira links |
| `Issue Type`, `Priority`, `Screen name` | | Filters and details |
| `Description`, `Comment`, `Screenshot URL`, `Retest` | | Bug details |

Statuses that contain "retest", "ready for test" or "testing" are counted as **waiting for retest**.

## Project structure

```
manifest.json     Extension manifest (Manifest V3)
popup.html/js     Toolbar popup
dashboard.html/js Dashboard: Overview, Bugs, Sources
lib/common.js     Shared code: storage, Google Sheet fetching, CSV parsing
styles.css        Styles for the popup and the dashboard
icons/            Extension icons (SVG source and PNG sizes)
fonts/            Bundled Inter and JetBrains Mono fonts (Latin, Latin Extended, Vietnamese)
```

## Privacy

The extension only reads data. Its only network requests are downloads of your connected sheets as CSV from `docs.google.com`. Fonts are bundled with the extension, so no other requests are made.

## Credits

- [Inter](https://github.com/rsms/inter) and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) are licensed under the SIL Open Font License 1.1. See `fonts/Inter-OFL.txt` and `fonts/JetBrainsMono-OFL.txt`.
