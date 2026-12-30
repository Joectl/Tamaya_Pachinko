# Tamaya Pachinko

[Play Tamaya in your browser](https://tamaya-pachinko-jackpots.pithypassionflower8.chatgpt.site/play) or run the 64-bit Windows game. Pick a cabinet and tap or hold **Launch**, or hold **Space**. See [the player guide](docs/How-to-play.txt) for controls and odds.

### Online match in 1.9.3

A room supports **2–8 players** on the web and Windows. Everyone needs version 1.9.3.

- **Join without a code** by opening **Online match → Public rooms**. Choose a host and select **Join**. Only open rooms with space appear.
- **Use an invitation** by choosing **Join with code**, entering the eight characters and selecting **Join room**.

To host a game, follow these steps.

1. Pick the cabinet, open **Online match → Create** and set the starting tray (1–9,999 balls per player) and match length (10–1,800 seconds). The defaults are 120 balls and 60 seconds.
2. Rooms are public by default. Check **Private room** for code-only entry, then select **Create room**. The owner can copy the code in the lobby. Guests review the settings and select **Ready**.
3. The owner selects **Start match** when every guest is ready. Only the owner can edit the settings, including visibility. Switching to private keeps current guests and requires a code from new ones. Saving changes resets guest readiness.
4. The highest total score wins. Results show regular payouts and chance points for every player. Choose **Rematch** to play again or have the owner return to the lobby to change the rules or invite more players.

Match shots are free. When the first round starts, the server copies the current solo JP and EXJP amounts, including decimals, into the room. Misses and wins change only that room's pots. A rematch keeps the room totals, including after a trip back to the lobby. Create a new room for a fresh copy. Every award earned in JP Chance or EXJP Chance, including the jackpot itself, adds its value to the winner's score. Solo balances and shots left stay unchanged. The score resets for each rematch. The owner must stay connected.

Open **My records → Online matches** or **Online match → My match records** for matches played, wins, win rate and highest score on each cabinet. The total win rate is wins divided by all completed matches. A rematch counts as a separate game. Tied first places count as games played with no win. Leaving before the result or a canceled round adds no record. High scores include both chance stages. Earlier versions did not save complete standings, so these records begin with 1.9.3.

### Accounts and shared jackpots

Version 1.9.3 requires a Tamaya account and internet access. Use **Create account** on the device with the save you want to keep. Choose a username and password of 6–20 characters each. Sign in on the other device with the same details. One account has one active game, one tray, all four cabinets, machine statistics and award history. Older saves can be imported once when the account has no online save. The [live jackpot board](https://tamaya-pachinko-jackpots.pithypassionflower8.chatgpt.site/hall) remains public. All prizes are virtual balls.

The hosted hall reserves Admin69. Only the server can assign the admin role. All other accounts default to user. Initial setup requires a per-profile Windows DPAPI proof, the password and a Yubico-attested hardware credential. Both clients use the same hosted WebAuthn origin. The Windows app opens /verify for a short-lived, single-use code and never saves admin sessions to Credential Manager. Keep the enrolled key available. There is no password-only reset. Private servers do not inherit the hosted administrator or its registration.

Administrators can open **Settings → Admin panel** to view accounts, adjust balances and manage live jackpot values. Only a verified admin session receives diagnostics or admin results. The service records each adjustment with a unique ticket. Player updates use whole balls, while jackpot adjustments use integer hundredths. An active client receives any balance change in the next save receipt. Returning players and new accounts receive the adjusted amount at game start. Edits leave lifetime winnings, payout rates and jackpot resets intact. Run `node --test tests/admin.test.mjs` for the in-memory account and jackpot checks.

For maintenance, the hosted secret TAMAYA_ADMIN69 contains a salt, scrypt verifier and SHA-256 digest of the initial Windows activation proof. It can seed the reserved account only once. It cannot overwrite an existing password or credential. No setup proof or account secrets ship with the game. Run `node tests/security-key.mjs` after installing dependencies in pool-service.

Press **T** in solo play for the best tested power and timing on the current machine. **How to play → Strategy** explains the inputs and can start guided play. **Settings → My records** shows actual solo return by machine since 1.3. For admins, F3 shows the same percentage alongside the older base counter. A guided shot uses the same code path, costs one virtual ball and earns the same prizes as a manual shot.

Each miss contributes 0.05 to JP and 0.25 to EXJP. The service calculates in integer hundredths and rounds down only at payout. A win resets the winning pot to 1,000.00 or 5,000.00. Dragon and Koi keep a separate ten-slot reserve in addition to the active spin. Overflow pays five extra balls.

Version 1.6.0 pauses the Crimson Dragon rush timer from a qualifying 777 through the last result of JP Chance or EXJP Chance. START stays open and keeps paying 2 balls. The ten-slot reserve accepts new spins. When the result closes, the exact remaining time and regular spins resume. During a match each replay verifies that the pause follows an earned 777 and fits within a full bonus presentation. The match clock continues.

The shared physics engine uses sustained rolling contact on guides. Slow balls no longer get a random launch toward the middle of the board. An exactly balanced ball on a nail tips from a tiny contact offset. Moving balls can still bounce off the hardware or each other. Lucky Neko uses a shallower open tulip angle. All four machines have fresh payout measurements.

Crimson Dragon slows the last reel whenever the first two digits match. A regular third reel then coasts for 3.20 seconds after the second lock. JP Chance adds 3.40 seconds of motion and EXJP Chance adds 4.20 seconds. `web/reels.mjs` provides a continuous position function for all three displays. Long spins travel whole extra turns, preserving the selected stop. The same function times the clutch, ratchet and latch sounds and controls the direction and speed of the cabinet lamps. JP Chance uses gold and amber. EXJP Chance uses violet and cyan. The ordinary display uses red and brass. Reduced effects keeps the regular spin clock, hides the extra lighting and plays a brief still reveal for the bonuses. Admins can press F3 to try **Regular 776**, **Rush 888**, **Catch START**, **JP 000**, **JP 776** and **Test 999 → 778** in a separate test session.

Three quarters of regular pairs now match on reels one and two. Regular outcomes still split into 5% sevens, 8% other triples, 25% pairs and 62% non-paying spins. Ordinary bonus stops favor a matching first pair with a different third digit. This occurs on 813 of 3,992 JP tickets (20.37%) and 380 of 1,998 EXJP tickets (19.02%). The JP mapping preserves the digit sum of each ticket. For each EXJP value 770 through 779 except 777, the two values equally far above and below it by 20, 30, …, 130 have the same combined value as two copies of that stop. One complete unweighted set remains in the draw. The ordinary prize means are exactly 13,452 / 998 and 498,723 / 999. The server chooses the final ticket before the animation begins.

The Crimson Dragon START opening grew from 32 to 34 playfield units. The brass guide pin stays 36 units above the center. The side returns pay 3 balls each. START pays 2 balls and starts a spin whether or not the 10-second rush gate is open. Reserved turns continue during rush. A pair pays 4. A triple other than 777 pays 33 and starts or refreshes rush, including 000. Only 777 earns JP Chance, with no regular reel payout or rush. The pocket payout is independent of the reels. A 777 preserves the remaining rush time.

Regular, JP and EXJP reels all use 0 through 9. The numerical results and probabilities appear in the bonus paytable and [player guide](docs/How-to-play.txt). JP Chance awards JP on 777, opens EXJP Chance on 999 and pays the digit sum otherwise. EXJP Chance awards EXJP on 777 and pays the numerical value for every other stop from 000 to 999. A zero result in either bonus is a valid receipt with no credit and no pot reset.

Koi Current earns JP Chance only on its gold slice and its highest numbered slice pays 25. Sakura Moon uses an open-wing V catch. Lucky Neko requires all three tulip colors. Each has its own odds to account for differences in how often the board awards a turn. Koi's regular wheel takes 1.8 seconds to settle so more spins can be played before its reserve fills. The displays, practice game, and online service read the same tables. See [payout comparison](docs/Balance.txt) for sample sizes and assumptions.

## Build the game

The release uses the x64 Visual Studio C++ Build Tools, PowerShell 7 and Node.js 24.20. In a terminal at the source root, run

```powershell
.\Build.ps1 -GetSdk
```

The first build downloads the pinned Microsoft WebView2 SDK and Windows SDK components into `build`. Subsequent builds can use `.\Build.ps1`. The game is written to `..\output\Pachinko\TamayaPachinko.exe`. Use `-OutDir` to change the output folder. Every file in `web` is embedded as a Windows resource and the WebView2 loader is statically linked. The player needs the installed Microsoft Edge WebView2 Runtime. The build produces an unsigned executable.

The game does not require npm, Python, an open TCP port or a separate launcher on the player's machine. The developer tests and optional hosting tools have their own dependencies.

## Source map

* `native` contains the Windows window, icon, manifest, asset handler, fullscreen controls, isolated diagnostic profile and save handshake.
* `web/sim.mjs` and `machines.mjs` implement seeded physics and cabinet rules. `renderer.mjs`, `displays.mjs`, `finish.mjs` and `cabinet.mjs` draw the glass, hardware, lights, balls and prize displays.
* `web/game.mjs` manages input, audio, cabinets, profile saves and isolated debug sessions. `online.mjs` provides the lobby and results. `match-room.mjs` connects each guest to the owner, who relays timed inputs. `race.mjs` independently replays all participants on each device to verify standings.
* `web/strategy.mjs` supplies the launch decisions used by guided play and the calibration runner. `web/timing.mjs` sets the actual motion, guide and result durations. During the longer bonus displays a live countdown shows any open gate. Reduced motion keeps the results readable without a long moving sequence.
* `web/room-directory.mjs` advertises open lobbies to signed-in players. `pool-service/lib/rooms.mjs` checks the active game session and stores a listing with a 45-second expiry. It contains a peer address, the host's chosen display name, the cabinet, rules and seat count. The invitation code stays out of the directory. The owner checks private invitations even when a guest has cached a public listing.
* `web/progressive.mjs` defines the two draw stages and reset rules. Keep the copy in `pool-service/lib/progressive.mjs` identical. A regression test checks this. The server draws online awards and `web/chance.mjs` renders the two stages. The v10 pool protocol weights ordinary Dragon stops, supports zero-value receipts in both bonus rounds and keeps the existing database, including unconfirmed receipts and reserved turns. Use version 1.9.3 for online play. Solo and match progress remain separate. A D result reports 777, K reports the JP slice, and E or L consumes the corresponding turn without a draw. Spin stops never count a ball twice. Match protocol 14 verifies the regular payout by replay and checks the number of earned draws against the hall. Each device reads the hall’s per-player bonus totals before determining ranks. Each finisher submits the same regular scores. The hall combines these with its own chance totals and confirms the matching reports together. Unique round and seat constraints keep retries from double counting. Account and admin views use only confirmed records.
* `web/player.mjs` provides registration, sign-in and save selection. `web/session.mjs` sends progress to the account service. `web/pools.mjs` receives awards and keeps debug draws isolated.
* `pool-service/lib/auth.mjs` handles game credentials and sessions. The public board reads /api/pool. Only authenticated requests to /api/player can change the online save and jackpots. `pool-service/lib/player.mjs` commits the save and its jackpot receipt in one D1 transaction. Like earlier releases, ordinary catches and payouts rely on client simulation. This is a casual virtual-ball game.
* `web/art` and `web/audio` hold all game-ready art, sound and music. [Art and sound](Art-and-sound.md) records the prompts and locations. Raw recording sessions are excluded from the portable source archive. Font, PeerJS and WebView2 notices are in `web/vendor`.

## Independent server

```powershell
node server/start.mjs
```

The private browser hall at http://127.0.0.1:8787/ and the display at http://127.0.0.1:8787/hall use a separate player database. The Windows app connects to the official online hall. See [hosting instructions](docs/Server-guide.txt). The optional Dockerfile uses the project root as its build context and requires persistent storage at `/data`. The Windows zip contains a signed, unmodified Node.js runtime plus its license.

The deployment source is under `pool-service`. Its included starter documentation describes the Vinext tools. The GitHub checkout excludes the personal Sites manifest. For a fresh deployment, create `pool-service/.openai/hosting.json` with `{"d1":"DB","r2":null}` and register your own project. The portable source archive already includes this template. Never distribute repository credentials or a player's saved browser data.

## Account validation

With the migrated local Worker on 127.0.0.1 port 49897, run `node tests/accounts.mjs`. This uses disposable accounts on loopback and verifies username and password bounds, login, records, retries, device transfer, conflict handling and sign-out. `python tests/native_verify.py` checks the signed-out Windows host. Run `node --test tests/*.test.mjs` for the mechanics suite. Earlier anonymous-play scripts are historical fixtures.

## Earlier gameplay validation

```powershell
node --test tests/game.test.mjs tests/pots.test.mjs tests/mechanics.test.mjs tests/qualifiers.test.mjs tests/timing.test.mjs
node tests/flow.mjs 1000 0 20 40 60 80 100
python tests/native_verify.py
python tests/screens.py
python tests/reserve.py
python tests/reserve_save.py
python tests/qualifiers_ui.py
python tests/guided.py
python tests/last_ball.py
python tests/chances.py
python tests/chance_effects.py
python tests/dragon_reels.py
python tests/dragon_controls.py
python tests/rush_online.py
python tests/version_update.py
python tools/start_preview.py
python tests/rush_chain.py
python tests/rush_online.py slow
node tools/rolling_check.mjs
python tests/client.py
python tests/recovery.py
python tests/display.py
python tests/native_pool.py
```

Browser tests use Python 3.11 or later, Playwright for Python and Chrome or Microsoft Edge. They start temporary servers on loopback. The reserve save test earns spins in normal play, changes cabinets, reloads and checks the balance and server records after all turns finish. The recovery test intentionally disconnects its own network requests and checks that retrying does not pay twice.

`python tests/net_game.py` uses PeerJS signaling over the internet, two local browser profiles and a disposable database. Use `--rush` to reproduce a timed 888 → 777 sequence on Dragon from seed 3044 at 10% power and verify the pause on both clients. Add `--wheel` for Koi Current, `--neko` for Lucky Neko or `--dragon` for Crimson Dragon. `python tests/native_live.py` checks the built-in public endpoint with two isolated Windows profiles without submitting any play. Run those tests with network access. The optional peer-hosted mode has separate tests in `community.py` and `native_hall.py`. Never aim synthetic play tests at the public jackpot service.

The rolling check exercises 18,000 shots per machine in continuous play and another 18,000 with one ball on the board at a time. The probe measures velocity just before and after `roll`, before ball collisions. For every starting speed below 25 units/s, it reports the largest velocity change in a 1/180-second tick and flags any change above 90 units/s. The regression tests separately cover reversed directions on both slopes, motion after loading an old save, exact balance on a pin, and a genuine two-ball impact.

## Payout calibration

The archived counts in `build/rolling-baseline.json` use the same probe, launch settings and seeds on version 1.5.0. A sharp reversal means a change in the velocity vector of over 90 units/s that turns the ball by more than 90 degrees in a tick. To regenerate the baseline, copy the contents of the 1.5.0 source archive’s `web` folder into `build/ref150` and run `node tools/rolling_check.mjs --baseline`. The normal check and the report need only the included counts for the previous version.

The source ZIP includes the full sweep and two independent validation batches. Read the [return estimates](docs/Balance.txt) for assumptions and the results by machine. To check the archived counts without running millions of shots again, run

```powershell
node tools/balance.mjs build/check-a.json build/check-b.json
node tools/strategies.mjs report
node tools/strategy_comparison.mjs
node --test tests/balance.test.mjs
```

For offline tuning, `node tools/calibrate.mjs build/check-a.json build/check-b.json` prints a candidate set of integer basis points for a 98.95% design target. It solves the expected ordinary reward per chance while keeping each cabinet near 55 JP wins and 22 EXJP wins per million misses. It then checks nearby whole basis points against the solo and shared-hall targets. A different range of feasible weights can reach a similar return. The command only prints a projection. Since draw length can change the next catch, use fresh physics runs for validation. The shipped probabilities are fixed for all players.

To reproduce all measurements, run the following commands. The optional final argument sets the number of workers. Each command writes its JSON file in `build`.

```powershell
node tools/strategies.mjs sweep 5
node tools/strategies.mjs check-a 5
node tools/strategies.mjs check-b 5
node tools/shortlist.mjs trials 5
node tools/measure.mjs build/nearby-config.json build/nearby.json
node tools/measure.mjs build/leaders-config.json build/leaders.json
node tools/shortlist.mjs confirm 5
node tools/measure.mjs build/confirm-config.json build/confirm.json
node tools/compare_rush.mjs 5
node tools/rolling_check.mjs
node tools/report.mjs
```

The last command generates `docs/Balance.txt` and `web/estimates.mjs` from the archived runs. The game uses the estimates only in its Strategy panel. Rebuild the Windows game after regenerating them.

The short sweep covers every integer dial setting, several launch speeds and strategies that use visible cabinet state. Expect noise when picking the largest value among many short runs. The two checks use independent seeds and fixed strategies. Across both, the Dragon sample covers ten million shots and each other sample covers five million. Longer Dragon sessions reduce the sampling error from repeated rushes. The hall prices still give each machine one quarter of the total play. Each measurement replays the 180 Hz engine, moving gates, colliding balls, feature windows, active turns, reserve overflow and jackpot animations. It settles the last balls and spins before counting the return.

The model substitutes the exact conditional prize means for the regular reels and wheel, and computes the probability and expected value of each bonus outcome. Real stops still control the feature clocks in the simulation. Estimates include rounded growth from a shared hall with equal shot volume per machine. The one-machine comparison assigns a single cabinet all of its own progressive growth. The mix bounds take the smallest and largest predicted growth for each pot across the four settings. A hall with any mix of the four recommended strategies has a wins-to-misses ratio between those extremes. The interval estimates leave out one independent group of four sessions at a time and recompute both shared pot averages. They describe sampling uncertainty under the stated model. The live pots, player mix and short-session outcomes can differ.

Version 1.6.0 replays all four boards with the new rolling physics. The paired comparison repeats the first five Dragon sessions from check-a with the countdown running through bonus draws. Both arms use the same physical simulation, dial strategy, random seeds and prize tables. Only the timer behavior changes. Run `python tools/start_preview.py` to render the regular and open START gate using the cabinet geometry.

The additional comparisons use 500,000 shots for each of five nearby strategies per machine and 250,000 shots for each of five other leading choices from an earlier short sweep. Each machine gets a separate comparison of guided play with its top alternative. Each setting has 10 million additional shots on Dragon and 3 million per setting on each other cabinet. The comparison holds the average pot values fixed. This models a single player changing strategy in an otherwise unchanged hall. Each gap is the estimated change in percentage points. The error column estimates one standard error in the gap and excludes uncertainty in the fixed pot prices.

All simulated play stays local. The server has no player-specific payout adjustment, target-tracking counter or test endpoint.

## Slow-motion replay

Run `python tools/rolling_preview.py` for the silent 8.5-second comparison in `build/Dragon-rolling.mp4`. The left panel replays recorded positions and velocities from version 1.5.0 in `build/slide-example.json`. The right panel restores the very same ball and integrates the current engine directly. The older branch records a ball on the right slope with a starting speed of 11.79 units/s to the right. Its direction changes abruptly at tick 78 without a collision. The replay shows a frame per physics tick, with short holds so the speed reversal is easy to read.

## Bonus preview

Run `python tools/bonus_preview.py` to render a 1280 × 720 MP4 with stereo effects in `build` with a local H.264-capable Chrome or Edge and FFmpeg. This plays both rounds on all four machines at the game's normal solo speed and includes a Crimson Dragon 999 → 778 example. The demo uses the actual canvas renderer and the same timing rules as the Windows client. It never contacts a live hall. Use `--crimson` for a close-up of 888 and 777, two START catches during the bonus, and the first saved turn playing as the rush clock resumes. Add `--poster` to save one still per cabinet instead.

## Browser game

Run `node tools/sync_site.mjs` from this directory to prepare `pool-service/public` after changing `web/` or unpacking the source archive. Keep `web/progressive.mjs` and `pool-service/lib/progressive.mjs` in sync. The template adds browser controls and board navigation. The layout and bootstrap live in `pool-service/public/browser.css` and `pool-service/public/browser.mjs`.

Run `node tools/sync_site.mjs --check` before building the site. To verify a running deployment, run `node tests/browser-site.mjs https://tamaya-pachinko-jackpots.pithypassionflower8.chatgpt.site` or supply the local preview URL. This check only reads the game, assets, board and pool.

## Packaging

Run `python tools/release.py` after building and capturing the test previews to create the Windows, private server and source ZIPs. It expects the Node 24.20.0 runtime on PATH and the matching official license at `build/Node-LICENSE.txt`. The ZIP contents are checked and SHA-256 sums are generated. Run `python tests/package_check.py` to start an extracted server on loopback and test durable receipts after a restart. A separate game-only build needs just the PowerShell step.

