<div align="center">

[Deutsch](README.md) | **English**

<img src="docs/readme/banner-en.png" alt="Netzblick: your electricity use at a glance. Three phones showing the overview, costs and energy community" width="100%" />

<a href="https://github.com/sponsors/xionix3"><img src="docs/readme/sponsor-en.png" alt="☕ Buy me a coffee via GitHub Sponsors" width="400" /></a><br />
<sub>or via <a href="https://paypal.me/geisterit">PayPal</a></sub><br />
<sub>☕ Netzblick is and stays free – no ads, no subscription. If you like the app, I'd be happy about a coffee. Entirely voluntary, thank you! ❤</sub>

[![CI](https://github.com/xionix3/netzblick/actions/workflows/ci.yml/badge.svg)](https://github.com/xionix3/netzblick/actions/workflows/ci.yml)
[![Release](https://github.com/xionix3/netzblick/actions/workflows/release.yml/badge.svg)](https://github.com/xionix3/netzblick/releases)

</div>

**Netzblick** shows your smart meter data clearly on phone, tablet and computer: consumption in quarter hours, days, months and years, your power peaks for the new power-based grid price, and what your electricity costs. It works with every electricity grid in Austria:

- **Netz Burgenland:** you sign in with your usual account. The [smart meter portal](https://smartmeter.netzburgenland.at/enview/enView.Portal/) and the [customer portal](https://portal.netzburgenland.at/) share the same login; Netzblick combines both and also shows your installations, bills and energy communities.
- **Salzburg Netz (beta):** you connect Netzblick through the grid operator's [official interface](https://www.salzburgnetz.at/service/serviceportal/programmierschnittstelle.html) with an API key that you create yourself in the service portal. Netzblick does not need your password, and new values arrive by themselves.
- **All other grid operators:** Netzblick reads the file with your values (CSV or Excel) from your grid operator's portal. If you like, it opens the portal itself (“Im Portal holen”, beta): sign in, download, done. Costs use the grid prices of your grid area.

> Netzblick is a private project by geister-it and **not an official app** of Netz Burgenland or any other grid operator. For Netz Burgenland it uses the same interfaces as the web portals. If Netz Burgenland changes them, the app may stop working for a while.
>
> **The app itself is in German**, as are the detailed documents in `docs/`. This page summarises everything in English.

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Installation](#installation)
- [Desktop program](#desktop-program)
- [How to use it](#how-to-use-it)
- [Figures and costs explained](#figures-and-costs-explained)
- [Privacy and security](#privacy-and-security)
- [Staying up to date](#staying-up-to-date)
- [Building it yourself](#building-it-yourself)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Tests](#tests)
- [Releases](#releases)
- [License](#license)

## Screenshots

All images show demo mode with made-up sample data.

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/readme/uebersicht.png" width="200" alt="Monthly overview with two metering points" /><br /><sub><b>Overview</b><br />total, comparison, forecast</sub></td>
    <td align="center" width="25%"><img src="docs/readme/tag.png" width="200" alt="Day view with meter reading and load curve" /><br /><sub><b>Day</b><br />meter reading and quarter hours</sub></td>
    <td align="center" width="25%"><img src="docs/readme/leistung-monat.png" width="200" alt="Quarter hours of a month in kW with the 10 kW line" /><br /><sub><b>Power</b><br />quarter hours, 10 kW limit</sub></td>
    <td align="center" width="25%"><img src="docs/readme/leistung.png" width="200" alt="Monthly peaks and power price from 2028" /><br /><sub><b>Power from 2028</b><br />monthly peaks, cost comparison</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/kosten.png" width="200" alt="Cost breakdown into energy, grid and taxes" /><br /><sub><b>Costs</b><br />energy, grid, taxes</sub></td>
    <td align="center"><img src="docs/readme/kosten-seite.png" width="200" alt="Costs page with monthly chart" /><br /><sub><b>Costs per year</b><br />month by month, per meter</sub></td>
    <td align="center"><img src="docs/readme/aufteilung.png" width="200" alt="Donut chart: consumption by time of day" /><br /><sub><b>Breakdown</b><br />by meter, time of day, weekday</sub></td>
    <td align="center"><img src="docs/readme/analyse.png" width="200" alt="Load heat map and typical daily profile" /><br /><sub><b>Analysis</b><br />load map and daily profile</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/strompreis.png" width="200" alt="Supplier price and reminder" /><br /><sub><b>Electricity price</b><br />supplier and reminder</sub></td>
    <td align="center"><img src="docs/readme/abrechnung.png" width="200" alt="Current billing year with forecast" /><br /><sub><b>Billing</b><br />forecast and instalments</sub></td>
    <td align="center"><img src="docs/readme/energiegemeinschaft.png" width="200" alt="Energy communities with participation factor" /><br /><sub><b>Energy community</b><br />memberships and factors</sub></td>
    <td align="center"><img src="docs/readme/anlagen.png" width="200" alt="Installations with meter number and supplier" /><br /><sub><b>Installations</b><br />meter, grid tariff, supplier</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/stoerung.png" width="200" alt="Fault service and emergency line to call" /><br /><sub><b>Power outage</b><br />call directly</sub></td>
    <td align="center"><img src="docs/readme/jahr-dunkel.png" width="200" alt="Year view in dark mode" /><br /><sub><b>Dark mode</b><br />year comparison</sub></td>
    <td align="center"><img src="docs/readme/menue.png" width="200" alt="Menu with all pages" /><br /><sub><b>Menu</b><br />everything one tap away</sub></td>
    <td align="center"><img src="docs/readme/boersenpreis.png" width="200" alt="Exchange prices of the day, cheap in blue, expensive in red" /><br /><sub><b>Exchange price</b><br />cheap and expensive, neighbours</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/readme/tablet.png" width="100%" alt="Tablet in landscape: menu on the side, totals next to the chart" /><br /><sub><b>Tablet</b>: menu on the side, totals next to the chart. A phone in landscape shows both side by side too.</sub></p>

## Features

### Consumption

| | |
|---|---|
| **Periods** | Day, week, month, year, all time and custom, including "since the last bill". Swipe or use the arrows. |
| **Meter reading** | Current reading of the consumption register, shown as a rolling counter. |
| **Comparison** | Against the previous period or the previous year; running periods are compared up to the same point in time. |
| **Charts** | Bars, lines, area or donut. Load curve in quarter hours, bars per day, month or year, comparison as a grey line. |
| **Analysis** | Load heat map, typical daily profile (weekdays, weekends), consumption per weekday, year calendar, years compared. |
| **Filters** | Weekdays and hours (e.g. nights 10 pm–6 am); they apply to all figures and charts. |
| **Several meters** | Combine any metering points and toggle them in the chart legend. Without a custom name, each one is called by its metering point number. |
| **Values and export** | Value table and CSV export (Excel-friendly). Substitute, provisional and missing values are marked. |

### Power

| | |
|---|---|
| **Power chart** | Its own chart right below consumption: average power of every quarter hour in kW, even for a whole month. For year and all time the highest quarter hour per month. |
| **10 kW line** | Shown or hidden at the top right of the chart. With the new power price (in most areas from January 2028), the part of the monthly peak above 10 kW costs more. The highest peak is marked, and below the chart each meter shows how often it went above 10 kW. |
| **"Leistung" page** | Monthly peaks of the last 13 months per meter, months above 10 kW, the peak so far this month, yearly power price, grid costs with the flat fee vs. the power price, flexible withdrawal, tips. |
| **Basis** | E-Control's tariff regulation 2027 ([BGBl. II 381/2026](https://www.ris.bka.gv.at/eli/bgbl/II/2026/381)) and the switch dates per grid area ([BGBl. II 372/2026](https://www.ris.bka.gv.at/eli/bgbl/II/2026/372)): Carinthia and Klagenfurt switch on 1 July 2027, Salzburg on 1 October 2027, Kleinwalsertal on 1 July 2028, all others on 1 January 2028. Until then there is a flat fee (2027: €82.80 net per year, metering included). Prices for 2028 are not set yet, so Netzblick uses the draft of October 2026 until then. |

### Exchange price

| | |
|---|---|
| **Day-ahead prices** | A page of its own with the EPEX Spot Austria prices for every day since October 2018, today and, from about 1 pm, tomorrow. Bars per quarter hour or per hour (switchable): blue is cheaper, red more expensive than the day's average. Average, cheapest and most expensive quarter hour, price right now. |
| **Cheapest and most expensive times** | The best and the most expensive 1, 2, 3 and 4 hours in a row, today from now on. For the washing machine, dishwasher, heat pump or charging the car. |
| **Where is it cheaper?** | Daily average in Austria, Germany, Switzerland, Czechia, Hungary, Slovenia and northern Italy, with a table. |
| **When is it usually cheap?** | Over 7 days up to 12 months: every day hour by hour as a carpet, the typical day for weekdays and weekends, negative prices. |
| **Your price** | With a dynamic tariff the page can show your final price with markup and VAT instead of the exchange price. |

### Costs and billing

| | |
|---|---|
| **Electricity price** | Fixed price (energy price and base fee) or a **dynamic tariff**: EPEX Spot Austria exchange price plus a markup in cents and/or percent, per quarter hour or hour. Presets for aWATTar, smartENERGY, VERBUND and oekostrom. A fixed price per meter (e.g. a heat pump) is possible. |
| **Earlier tariffs** | Prices change and suppliers switch: for each earlier tariff you enter when it started, the supplier and the price (fixed or dynamic). Netzblick prices every quarter hour with the tariff valid at the time, even after a switch in the middle of the year. |
| **Savings** | From the last 12 months of quarter-hour data: base load and its cost, peaks above 10 kW by weekday and hour, tariff comparison with new-customer tariffs and your own offers, cheap hours with reminders (dynamic tariff), expected annual bill, energy communities near your postcode. |
| **Tariff list** | Tariffs of the suppliers in your grid area with price history, from Netzblick's own tariff crawler (`tarife/`, daily, data in the `tarife-daten` branch). Pick your current or a past tariff from the list. |
| **PV calculator** | Is solar or a battery worth it? Your own consumption with PVGIS solar data (EU, 2020–2023 average) for your region: yield, self-consumption, self-sufficiency, payback; with an existing system, a battery from your real feed-in. |
| **Widget** | Android home screen: consumption yesterday and this month, highest quarter hour. |
| **Feed-in** | Its own menu item. With a PV system: feed-in tariff fixed or based on the exchange price (share and deduction), also with periods. Revenue in the overview and for the last 12 months. What you give to your energy community follows with the EDA portal. |
| **Exchange price today and tomorrow** | With a dynamic tariff: your energy price now, on average, and the cheapest two hours today and tomorrow, as a chart. Exchange prices from Energy-Charts (Fraunhofer ISE), during an outage directly from SMARD.de, data Bundesnetzagentur/SMARD, CC BY 4.0. |
| **Grid costs** | Calculated from the regulated grid prices of your grid area, including the summer low tariff (1 April to 30 September, 10 am–4 pm) taken from the quarter-hour values. With the flat fee until the switch, then with the power price from the monthly peak; winter low tariff from October 2027 (11 pm–5 am). For Netz Burgenland the customer portal tells whether a meter is on the household or the interruptible tariff; imported files use the household tariff. |
| **Taxes and levies** | Electricity tax, renewable energy flat fee and renewable energy contribution (both suspended for 2027), 20 % VAT. |
| **Cost breakdown** | In the overview with shares; cost per day and forecast for the period. "What a year costs you" based on the last 12 months. |
| **"Kosten" page** | Last 12 months or a calendar year: total and shares, cost per kWh, per month and per day, month-by-month chart (energy, grid, levies), cost per meter, full breakdown, table of all months as CSV. Calculated from quarter-hour values, so low tariffs are exact. |
| **Reminder** | Notification and in-app hint before a new-customer discount or a minimum term ends; calendar entry; link to E-Control's tariff calculator. |
| **Billing** | Current billing year with forecast, measured vs. billed, costs vs. instalments, billed annual consumption, bills. |

### Grid operators

On first start you choose your grid operator; besides the large grids, the municipal utilities and small grid operators are listed too (with search). You can sign in directly at **Netz Burgenland**. **Salzburg Netz** connects with an API key from its service portal (beta until it has been checked with real accounts): Netzblick fetches the load profile up to three years back and then once a day whatever is new. For all others you start with the **file from your grid operator's portal** (CSV, Excel or ZIP): Netzblick recognises separators, columns, units and time steps by itself, and the values stay on your device. **“Im Portal holen”** (beta) does it in one go: the portal opens in its own window, you sign in there and download the file, and Netzblick picks it up. Your sign-in goes straight to the grid operator and is deleted when the window closes. Afterwards Netzblick asks once whether the values are right; answering is optional, contains no readings and shows the project where everything works. With **“Portal erkunden”** (explore portal) you can help connect your grid operator directly: Netzblick notes how the portal delivers its data, without any values, names or passwords, and you decide whether to send the report. The tariff list works for every grid area. The EDA portal for energy communities is planned as a future data source.

### Netz Burgenland

| | |
|---|---|
| **Installations** | Metering point number, address, meter number, device, grid tariff, grid level, load profile, supplier, contract start, last bill. |
| **Energy community** | All memberships: type, community ID, market partner, direction, allocation model, status, participation factor per meter and history. Energy received from and given to each EEG and BEG is prepared and arrives with the EDA portal. |
| **Power outage** | Call the fault service or emergency line directly, tips before calling, outage map, online report. |
| **Contact** | Customer hotline, e-mail, contact form, service centres with map links, topic links. |

### Convenience

**Simple or detailed view** (simple: consumption, costs and the 10 kW limit), explanatory notes can be switched off, portrait and landscape, built for phones and tablets, dark mode, offline display of the last loaded values, automatic re-login, demo mode with sample data, animated logo on start.

## Installation

| Device | Where |
|---|---|
| **Android** 7.0 or newer | [Google Play](https://play.google.com/store/apps/details?id=at.xionix.netzblick) |
| **Windows** 10/11 | [Microsoft Store](https://apps.microsoft.com/detail/9P6CZRPD1Z5X) or download, see [Desktop program](#desktop-program) |
| **macOS** and **Linux** | Download, see [Desktop program](#desktop-program) |
| **iPhone and iPad** | Submitted, still under review by Apple |

On first start you choose your grid operator.

- **Netz Burgenland:** sign in with the username (or e-mail) and password of your portal account. If you use a different account for the customer portal, expand "Andere Zugangsdaten für das Kundenportal?". No account yet? Register at [portal.netzburgenland.at](https://portal.netzburgenland.at/auth/).
- **Salzburg Netz (beta):** create an API key in the [service portal](https://www.salzburgnetz.at/portal) under "Mein Benutzerkonto" and enter it in Netzblick together with your customer number.
- **All others:** download the file with your consumption values (CSV or Excel) from your grid operator's portal and pick it in Netzblick, or use “Im Portal holen”.

To try it out, tap **"Demo mit Beispieldaten ansehen"**.

## Desktop program

Netzblick is also available for **Windows, macOS and Linux**, with the same features as the app. As on the phone, requests go straight from your computer to the portal, with no other server in between.

Download the right file from [**Releases**](https://github.com/xionix3/netzblick/releases):

| System | File | Install |
|---|---|---|
| Windows 10/11 | `Netzblick-X.Y.Z-Windows-Setup.exe` | open it, no administrator needed |
| macOS 10.15 or later (Apple silicon and Intel) | `Netzblick-X.Y.Z-macOS.dmg` | open it, drag Netzblick to Applications |
| Linux | `Netzblick-X.Y.Z-Linux-x86_64.AppImage` | make it executable (`chmod +x`) and run it |
| Debian, Ubuntu, Mint | `netzblick_X.Y.Z_amd64.deb` | `sudo apt install ./netzblick_X.Y.Z_amd64.deb` |

**Warning on first start.** The Windows download from GitHub is not certified by Microsoft, so Windows warns the first time: "Windows protected your PC" → **More info** → **Run anyway**. There is no warning with the [Microsoft Store](https://apps.microsoft.com/detail/9P6CZRPD1Z5X). On **macOS**, Netzblick is signed and notarised by Apple since 1.21.0 and starts without a warning. Linux shows no warning.

**Updates.** Netzblick checks GitHub at every start (or any time via Info → “Nach neuer Version suchen”). From version 1.8.3 on, one click on **Jetzt aktualisieren** downloads the new version, verifies its signature, installs it and restarts, without any warning; settings and login are kept. The DEB package is updated with the new file as usual; versions up to 1.8.2 need one manual update.

**Verify a file (optional).** `SHA256SUMS.txt` in the release lists the checksums. With the [GitHub CLI](https://cli.github.com) you can prove a file was built on GitHub from this repository: `gh attestation verify <file> --repo xionix3/netzblick`.

## How to use it

- **Menu:** ☰ at the top left, or swipe in from the left edge. On tablets it stays on the side.
  It contains Verbrauch (consumption), Leistung (power), Kosten (costs), Strompreis (price), Abrechnung (billing), Anlagen (installations), Energiegemeinschaft, Störung (outage), Kontakt, Konto (account), Einstellungen (settings), Info and Abmelden (sign out).
- **Period:** the bar at the top. The calendar icon opens a custom period with presets.
- **Browse:** arrows next to the date, or swipe across the total. Tap the date to pick one.
- **Meters:** tap the name at the top (tick several or "nur dieser"), or tap them in the chart legend.
- **Power:** its own chart below consumption; toggle the 10 kW line at its top right.
- **Chart type:** icons above the chart; the choice is remembered per resolution.
- **Zoom:** with many values (quarter hours over days or weeks) there is a slider under the chart: drag the ends to zoom, the middle to pan. With mouse or touchpad also Ctrl + mouse wheel or pinch, pan with Shift + wheel or a sideways swipe; double-click shows everything again.
- **Desktop program:** Ctrl + plus/minus (Mac: ⌘) zooms the whole view, Ctrl + 0 resets it.
- **Comparison and filters:** chips below the date. Active filters turn dark and can be removed with ✕.
- **Strompreis:** supplier price (incl. VAT), reminder, yearly cost, grid prices.
- **Konto:** status of both portals and how the app signs in to the customer portal.
- **Einstellungen:** meter names, light or dark.

## Figures and costs explained

| Figure | Meaning and calculation |
|---|---|
| **Consumption** | Sum of all values in the period in kWh, filtered if a filter is active. |
| **Comparison** | Change against the comparison period. If the period is still running, the comparison is cut to the same length. |
| **Forecast** | Average per day × days of the whole period; shown from 1 day of data (week), 3 days (month) or 14 days (year). |
| **Average per day** | Consumption ÷ days with values; partial days count proportionally. |
| **Peak power** | Highest quarter-hour value × 4 = average power in kW during that quarter hour. With several meters, the highest single meter. |
| **Power price** | Per meter and month the highest quarter hour, rounded to two decimals. Netz Burgenland from 2028: up to 10 kW × €3.40, the part above × €5.10 (net, draft). Example 12 kW: 10 × 3.40 + 2 × 5.10 = €44.20 net per month. Interruptible meters pay none. |
| **Base load** | 10th percentile of quarter-hour power: what is practically always running. A good place to start saving. |
| **Night 10 pm–6 am** | Share of consumption between 10 pm and 6 am. |
| **Costs** | **Supplier:** kWh × energy price + base fee pro rata (incl. VAT, as entered). **Grid** (grid level 7, net + 20 % VAT): kWh × grid usage price, quarter hours from April to September between 10 am and 4 pm at the summer low tariff, plus the yearly flat fee pro rata (until 2026 also the monthly metering fee). **Levies:** electricity tax per kWh, renewable energy flat fee per year, renewable energy contribution per year and per kWh. Prices live in [`src/netzdaten.js`](src/netzdaten.js). This is an estimate; your bill is what counts. |
| **Billing year** | Consumption since the end of the last bill × (consumption of the 12 months before ÷ the same span one year earlier), so winter weighs more than summer. From 14 days on. Costs are calculated month by month with the prices valid at the time. |

**Data sources:** quarter-hour values (register 1.8.0, from mid-2023) and daily values per tariff (1.8.1/1.8.2, since the smart meter was installed); Netzblick picks the finest data available. Values arrive about one day late.
**Status codes:** W = measured, E = substitute, V = provisional, F = missing, G = faulty, M = manual. Everything other than "W" is shown paler or marked in the table.

## Privacy and security

- For Netz Burgenland, Netzblick talks to `smartmeter.netzburgenland.at` and `api.portal.netzburgenland.at`, for Salzburg Netz to `api.salzburgnetz.at` (HTTPS). Imported files stay on your device.
- Public data is fetched without anything about you: exchange prices from `api.energy-charts.info` (during an outage from `www.smard.de`), the tariff list from `raw.githubusercontent.com`, solar data from `re.jrc.ec.europa.eu`. No server for your data, no ads, no tracking.
- Feedback and reports (“Portal erkunden”, structure of a file) are only sent when you send them yourself.
- Data from the customer portal is **read only**.
- **Credentials** are stored only with "Angemeldet bleiben" (stay signed in), encrypted with AES-256-GCM; the key lives in the Android Keystore.
- **Values** are cached for offline display. Signing out deletes credentials and cache.
- Android backups are disabled. Permissions: internet, notifications (only for the reminder), boot completed (so a scheduled reminder survives a restart).
- **Desktop program:** with "stay signed in", the login is kept in the system keychain (Windows Credential Manager, macOS Keychain, Secret Service on Linux such as GNOME Keyring or KWallet). On start the program asks GitHub for a new version, without any data about you (in the Microsoft Store and the Mac App Store, the store updates it).

Details in the [privacy policy](DATENSCHUTZ.md) (German).

## Staying up to date

For everyone who builds the app with Android Studio. New versions arrive on GitHub in the `main` branch.

**On Windows:** double-click **`aktualisieren.cmd`** in the project folder. It pulls the latest version from GitHub, installs new packages and copies the web part into the Android project. Then press **Run** ▶ in Android Studio.

**By hand** (cmd, PowerShell or a terminal, in the project folder):

```bash
git pull
npm run sync
```

`npm run sync` installs missing packages itself and builds the web part. Then **Run** ▶ in Android Studio.

> Don't edit files in the project folder by hand, then `git pull` always works. If Android Studio changed files (e.g. a suggested Gradle upgrade), `git checkout -- android` resets them.

Without Android Studio it's even simpler: install Netzblick from [Google Play](https://play.google.com/store/apps/details?id=at.xionix.netzblick).

## Building it yourself

| Tool | Version | Note |
|---|---|---|
| [Node.js](https://nodejs.org) | 22 or newer | see `.nvmrc` |
| [Android Studio](https://developer.android.com/studio) | **Otter (2025.2.1) or newer** | ships JDK 21 and the Android SDK |
| Git | current | |

```bash
git clone https://github.com/xionix3/netzblick.git
cd netzblick
npm run sync          # install packages, build the web part, copy it into the Android project
```

Then open the **`android/`** folder in Android Studio, wait for Gradle, connect a phone with USB debugging and press **Run**. With the SDK but without Android Studio: `npm run apk`.
Every push also builds a debug APK on GitHub as a check (it is not published).

**Desktop program:** you also need [Rust](https://rustup.rs) (stable), on Linux the WebKitGTK packages (`libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libdbus-1-dev patchelf`), on Windows "Desktop development with C++" from the Visual Studio Build Tools. Then `npm ci && npx tauri build`; the files end up in `src-tauri/target/release/bundle/`. A push to a `desktop/…` branch builds all three systems on GitHub (**Actions** → **Desktop** → **Artifacts**).

## Troubleshooting

| Message / problem | Fix |
|---|---|
| `incompatible version (AGP 8.13.0) of the Android Gradle plugin` | Android Studio is too old: install Otter (2025.2.1) or newer. |
| Android Studio suggests upgrading to AGP 9 | Decline. Capacitor 8 is tested with AGP 8.13. |
| `error: invalid source release: 21` | *Settings → Build Tools → Gradle → Gradle JDK*: choose the bundled JDK 21. |
| `SDK location not found` | Open the project once in Android Studio or set `ANDROID_HOME`. |
| `Could not resolve "@capacitor/…"` | A new package came with `git pull`. From version 1.2.0 `npm run sync` installs it itself; otherwise run `npm install` once. |
| `npm warn install-scripts … esbuild … blocked` (npm 12) | Already allowed in `package.json`. Run `npm rebuild esbuild` once. After `npm install-scripts approve`: `git checkout -- package.json`. |
| Sign-in fails although the password is right | Sign in on the [web portal](https://smartmeter.netzburgenland.at/enview/enView.Portal/); if it asks for a new password, change it there. |
| Today's values are missing | Normal, values arrive about one day late. |
| "Anlagen" or "Abrechnung" is empty | Check the customer portal access under *Konto*; choose "Eigene Zugangsdaten" if needed. |
| "Rechnungen stellt … aus" | Your supplier bills you directly; consumption and forecast still work. |
| "App not installed" on update | Different signature (debug vs. release): uninstall the old version and install again. |
| No reminder notification | Allow notifications for Netzblick in Android settings; the in-app hint appears anyway. |

## Development

The source code, comments and detailed docs are in German.

```
netzblick/
├── src/                 app logic (JavaScript, bundled with esbuild)
│   ├── api.js           smart meter API: sign-in, series, peak power
│   ├── kundenportal.js  customer portal: profile, metering points, energy communities, contracts, billing
│   ├── model.js         loading, caching, filters, figures, breakdowns
│   ├── costs.js         cost model: supplier, grid, levies, low tariffs, power price from 2028
│   ├── costview.js      cost breakdown for the overview and the costs page
│   ├── salzburg.js      Official interface of Salzburg Netz (beta), values go to the store of the file import
│   ├── spot.js          EPEX Spot exchange prices for Austria and neighbours (Energy-Charts, fallback SMARD)
│   ├── spotstats.js     exchange price analysis: time windows, typical day, carpet
│   ├── spotpage.js      "Börsenpreis" page
│   ├── netzdaten.js     grid prices, levies, outage and contact data (with sources)
│   ├── billing.js       current billing year and forecast
│   ├── reminder.js      reminder date and calendar file
│   ├── charts.js        charts (Apache ECharts)
│   ├── main.js          start, sign-in, menu, consumption view
│   ├── pages.js         pages: power, costs, price, billing, installations, energy community, outage, contact, account, info
│   ├── ui.js            DOM helpers, bottom sheet, rolling counter, logo
│   ├── platform.js      native bridge: HTTP without CORS, secure storage, share, notifications (Android and desktop)
│   ├── update.js        desktop: notice about new versions
│   ├── demo.js          demo data in the format of the real APIs
│   └── cache.js, format.js, icons.js, time.js
├── www-src/             index.html and app.css
├── android/             Capacitor Android project (SecureStorePlugin.java: Keystore encryption)
├── src-tauri/           desktop program (Tauri): HTTP, keychain, saving, links (src/main.rs)
├── test/unit/           unit tests (node:test)
├── test/e2e/            UI test in real Chrome
├── scripts/             build, release and image scripts
└── docs/                images for README and store, screenshots
```

| Command | Purpose |
|---|---|
| `npm test` | unit tests |
| `npm run build` | build the web part into `www/` (installs missing packages) |
| `npm run sync` | build and copy into the Android project |
| `npm run test:e2e` | UI test in Chrome |
| `npm run screenshots` | UI test, updates `docs/screenshots/` |
| `node scripts/readme-images.mjs` | images for this README (`docs/readme/`) |
| `node scripts/store-assets.mjs` | Google Play graphics (`docs/store/`) |
| `npm run check` | tests, build and UI test together |
| `npm run apk` | debug APK from the command line |

**In the browser:** `npm run build`, serve `www/` with a local web server (e.g. `npx serve www`) and append `?demo=1`. Real sign-in only works in the app, because the browser blocks the portal APIs (CORS).

## Tests

Every push runs three stages on GitHub ([CI](.github/workflows/ci.yml)):

1. **Unit tests** (`test/unit/`, 96 cases):
   - periods incl. daylight saving time, number formats
   - API clients with error cases and re-login
   - data model and filters, cache
   - customer portal and energy communities
   - billing year incl. interim bills
   - cost model, checked against Netz Burgenland's comparison chart
   - power price from 2028 with monthly peaks, transitional flat fee 2027 and winter low tariff
   - earlier tariffs and feed-in revenue
   - exchange prices and dynamic tariff (quarter hour, hourly mean, daily mean, missing prices)
   - exchange price analysis: neighbouring zones, wait times of the service, time windows, typical day
   - reminder and calendar file, version numbers
2. **UI test** (`test/e2e/smoke.mjs`, about 60 scenarios):
   - all periods, dark mode, filters, multi-select, chart types, power chart with 10 kW line
   - simple view, notes switched off, feed-in page, chart tooltip closes
   - costs and reminder, exchange prices with neighbouring countries, every page
   - tablet, landscape, tall status bar, sign-out
   - checks for console errors, empty views and broken text
3. **Android build:** builds the debug APK.

## Releases

New version: add an entry to [CHANGELOG.md](CHANGELOG.md), raise the version in `package.json` and push to `main`. GitHub builds the desktop programs and publishes them under **Releases**. The Android APK and app bundle go into a non-public draft; users get the app through Google Play.

## License

© 2026 geister-it, **all rights reserved** ([LICENSE](LICENSE)). The source code is public so you can check what Netzblick does; copying, redistributing or publishing your own versions is not allowed without permission. Versions up to 1.8.6 remain under the MIT licence.
Netzblick is not affiliated with Netz Burgenland or VIVAVIS; names belong to their owners.
Uses [Capacitor](https://capacitorjs.com) (MIT), [Tauri](https://tauri.app) (MIT/Apache-2.0), [Apache ECharts](https://echarts.apache.org) (Apache-2.0) and the [Barlow](https://github.com/jpt/barlow) typeface (SIL OFL 1.1).
