# VINALL sound effects (1.01 Sonic Identity)

VINALL has five interface sounds. The engine and every level live in `assets/sound.js` (`SOUNDS`). The files are in `assets/sfx/`. `node scripts/traps.mjs` fails if a sixth sound, a synthesised one, or a sound in the wrong place appears.

| Sound | File (source as delivered by the owner) | Plays exactly when | Haptic |
|---|---|---|---|
| `like` | `like.mp3` (`liking song on fyp.mp3`, byte-identical) | For You heart turns on. An unlike is silent. | `soft` (was `good`); unlike `select` |
| `rate` | `rate.wav` (`confirming a song rating on fyp.wav`, converted from 32-bit float stereo to 16-bit mono; the source is pure mono, side channel −127 dB) | For You Rate / Change to N saves a score > 0. A skip, a press that changes nothing, and every other rating surface (album page, Rate sheet, imports, custom songs) are silent. | `good` (unchanged) |
| `discs` | `discs.mp3` (`collecting discs.mp3`, byte-identical) | Discs collected: a milestone claim (`payoutFrom`), the daily ladder claim, a reached streak goal (`StreakGoal.check`). | unchanged |
| `mission` | `mission.mp3` (`missions collect.mp3`, byte-identical) | A Daily Mission claim the server accepted. Never `discs` as well. | `good` (unchanged) |
| `fire` | `fire.mp3` (`tutorial fire streak.mp3`, byte-identical) | Onboarding v3 ignition, once per ignition. | the ignition pulse (unchanged) |

## Calibration

Measured with `PORT=<free port> node scripts/sfx/calibrate.mjs --json scripts/sfx/levels.json`, which renders each sound through the live engine graph (`Sfx._render` builds exactly the nodes `play()` builds) in an OfflineAudioContext in Chromium and WebKit. Both engines give identical figures. Loudness is BS.1770 K-weighted over the active part of the sound (blocks within 20 dB of its loudest 10 ms). "Speaker" repeats that after a 4th-order 300 Hz high-pass, a proxy for an iPhone speaker. Two of the files carry most of their energy below 150 Hz (rate 66%, fire 76%), so the gains were chosen to hold the order on both readings.

Source files (before the engine): discs true peak +0.03 dBTP (would clip if played at unity), rate −1.0 dBFS, like −1.8, mission −5.1, fire −0.6. The fire file ends on a hard cut at about −11 dB, with its loudest crackles at 3.74 s and 4.3–4.4 s.

| Sound | Gain | EQ | Start | Ear (LUFS) | Speaker | Momentary max | Peak dBFS | Lasts |
|---|---|---|---|---|---|---|---|---|
| like | −24.2 dB | none | first sound −3 ms | **−40.0** | −41.2 | −46.0 | −25.8 | 0.13 s |
| rate | −19.6 dB | HP 40 Hz | 34 ms in (skips silence; its first tick plays with the tap, the body lands ~140 ms later as the sleeve bottoms out in `fyPress`) | **−31.0** | −30.4 | −31.2 | −20.6 | 1.1 s |
| discs | −19.3 dB | high shelf −4 dB @ 8 kHz | first sound −3 ms | **−31.5** | −31.6 | −36.4 | −20.4 | 0.23 s |
| mission | −10.0 dB | high shelf −5 dB @ 6.5 kHz | first sound −3 ms | **−30.0** | −30.0 | −31.8 | −19.5 | 0.56 s |
| fire | −11.8 dB | HP 35 Hz | first sound −3 ms | −33.8 | −36.6 | **−31.0** | −12.2 | 4.2 s |

Over VINALL's own preview (owner decision, 2026-12-06: only `like` and `rate`): like −1.5 dB more (−41.5 LUFS; it is already at the edge of audibility), rate −3 dB more with a 140 Hz high-pass so its thump does not stack on the song's bass (−33.3 LUFS). Previews play at full element volume, so commercial masters around −8 to −12 LUFS sit 20+ dB above both.

Choices and reasons:
- **Anchor.** The previous synthesised bells, already cut by 10 dB in October after "loud enough to dominate" and then accepted, measured −27.8 LUFS (rate bell), −31.9 (discs), −26.2 (celebrate) through the same analysis. The frequent sounds now sit 3 dB under the old rate bell, and the rewards sit at or under the old Disc chime.
- **Order.** like (−40) ≪ rate (−31) ≈ discs (−31.5) < mission (−30). Like is about 9 dB under the rate, roughly half as loud again. Mission is 1.5 dB over discs: distinct, not louder by much. The fire is a 4-second bed, so it is judged on its momentary maximum (−31, level with a rating), not its average.
- **Harshness.** discs (32% of its energy above 12 kHz) and mission (76% at 6–12 kHz) get a gentle high shelf instead of more gain cut. Both stay bright, without the glassy edge.
- **Headroom.** The loudest sample anywhere is −12.2 dBFS (fire). Two sounds overlapping cannot clip. Nothing passes through a compressor, limiter or reverb (the old bus had all three); the owner's files are heard as made.
- **Fire settle.** The level holds for 1.3 s (the surge and flash), then follows (1−u)^2.2 to exactly zero at 4.40 s, before the file's own hard cut. By 100 ms blocks: flat to 1.3 s, −10 dB by 2.4 s, the 3.74 s crackle peak 30 dB down, silence from 4.2 s (`node scripts/sfx/envelope.mjs fire 200`). Leaving the flame early (Back, the cover lifting at the end, the app hiding) fades it over 0.6 / 0.9 / 0.12 s.
- **MP3 padding.** Decoders pad MP3s differently (Chromium 18 ms vs WebKit 7 ms on `discs.mp3`), so `offset: 'auto'` measures the decoded buffer's own first sound in each browser. The rendered onset is the same in both (3–8 ms after the trigger).

## Behaviour (`assets/sound.js`)

- Web Audio buffers only, never an `<audio>` element. The media hook would treat an element as music: it would claim `.playback`, defeat the silent switch and could stop the person's Spotify.
- **Silent mode.** Effects play in the ambient session (follows the ringer switch, mixes with other apps, never ducks them). While the session is `.playback` with no VINALL music audible (the 2.5 s grace after a preview), nothing plays. While VINALL music is audible, only `like`/`rate` play, quieter. All of this uses `navigator.audioSession` and the app's existing `AVAudioSession` categories: no private API, no ringer probe, no native change.
- **Loading.** The four small sounds' bytes are fetched 1.2 s after load. `fire` is fetched when onboarding v3 starts. Decoding happens at the first gesture, so the first real trigger plays from memory. Nothing is fetched while Sound effects is off.
- **Timing.** No queueing: a sound that cannot start now (context not running, still decoding) is dropped, never played late.
- **Rapid use.** One voice per sound: a retrigger takes over with a 15 ms fade. Cooldowns: like 110 ms, rate 220 ms, mission 500 ms, discs 900 ms. discs and mission never sound within 900 ms of each other.
- **Lifecycle.** On hide or pagehide, whatever is sounding fades over 120 ms and the context is suspended. It resumes when the app returns.
- **Daily ladder at app open.** The automatic claim runs before the first tap on a cold open. Nothing can sound before a gesture, so that claim is silent (dropped, never played later). On a return to the app, where the context already exists, it plays.
- **Silent by decision.** Discs earned without a claim are silent: per rating (a For You rating already has `rate`), game awards, trigger awards (`syncAward`), Draw Disc prizes, record-sale refunds, referrals and Bid Wars payouts. Every game is silent.
- **Setting.** `vinall_sfx` (`on`/`off`) is a device preference outside the account-owned prefixes, so it survives logout and account switches. Switching on plays nothing.

## Checks

- `scripts/tests/sfx.spec.mjs` covers every mapped moment, the adjacent silent ones, rapid taps, the silent-mode policy, the setting across reload and logout, the hidden lifecycle, and fire once/settle/early leave. Run it in Chromium and WebKit, classic and `UI2=1`.
- `node scripts/traps.mjs` (trap `sfx`) checks the repo-wide audit: exactly the five files, the five names each in its own place, no oscillators outside the `?audio=mock` music test transport, no `<audio>` elements outside the music engines in `index.html`, and that `V` is bumped when a file changes.
- `docs/qa/sfx-audition.html` (on the Lab site: `/docs/qa/sfx-audition.html`) plays the five at their calibrated levels, singly, ×20, and over a song you pick. Use it for the listening pass.
