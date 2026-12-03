# Spec: YouTube-only clipping (no stored video)

Status: **built and verified in production, 2026-10-24** (PR #65, merge `c68a5bb`).
The spec below is the original draft; results and deviations come first.

## Results (2026-10-24)

`scripts/verify-yt-only.mjs` against www.snippysaurus.com + Render: **18 pass, 1 warn, 0 fail**
(report: `.context/verify-yt-only/2026-10-24T10-35-05/report.json` in the working copy).

| Check | Result |
|---|---|
| Row `anAmTGcewX8`, `video_source='youtube'`, no Bunny asset | pass |
| Transcript | 1,082 segments covering 99% of 48:48; 1,082 search windows |
| `/edit?v=…&seg=252-297,1110.5-1160.5,2465-2500` | 200; panel shows `2:10.0`, rows equal the deep link; clean embed (controls=0, rel=0, fs=0, disablekb=1, iv_load_policy=3, shield); no Bunny/GCS lookups |
| Export payload | equals the panel byte for byte |
| Export | source `rapidapi-prefix`; stages fetching 1/3 → 2/3 → 3/3 → cutting 1/3 → 2/3 → 3/3 → joining → ready |
| Request → ready | 219.4 s on Render (fetch ~35 s, cutting ~180 s; locally 78–148 s) |
| File | 130.020 s, 1280×720 H.264 + AAC, 43.9 MB, `Sam-Altman-…-clip.mp4` |
| Cut accuracy (frame-matched against the source) | 0, −1, −1 frames (pass ≤ 1); audio −23.3 ms on every join |
| Render `/tmp` after the job | only `clip-<job>.mp4` |
| Bunny library | 1924 → 1924 |
| Add-video (Part 1) | 63 s; ingest verify `ok ok ok ok yt-only`; corpus-integrity all checks pass |

**Gates.**
- **A — fail.** RapidAPI's URL (`*.savenow.to/api/v2/download/…`) ignores `Range`: 200, no Content-Length, a fragmented MP4 streamed live. The exporter therefore streams once and stops as soon as the file covers the last out point (`rapidapi-prefix`); the walkthrough pulled ~324 MB of ~393 MB because segment 3 sits at 41:05. Ranged reads are used automatically if the URL ever answers 206.
- **B — fail on Render (0/3), pass on the Mac (3/3, 10–13 s).** Render's IP gets "Sign in to confirm you're not a bot". Both yt-dlp fallbacks are dead in production today; RapidAPI is the only working source.
- **C — pass with limits.** No control bar, title bar, "Watch on YouTube" or pause panel (screenshots: `qa-recordings/yt-only-gate-c/`). A poster hides YouTube's play button before the first play. Remaining: YouTube's small centre play/pause icon for ~3 s after playback starts, end-screen cards in the last 20 s, and YouTube's bot wall can replace the embed in automated/headless browsers.

**RapidAPI trim behaviour (measured 2026-10-24, 37 trims of `anAmTGcewX8`).** Exports ask RapidAPI to trim
each segment on its side (`start_time`/`end_time`, whole seconds), so a 2:10 clip pulls ~22 MB at 1080p.
- RapidAPI's whole-video stream is a **stream copy** of YouTube's DASH video (itag 298: H.264 Main 3.2, 947 kbps,
  "ISO Media file produced by Google Inc."), so its timestamps are YouTube's: frame k at y0 + k/fps, y0 = 1 frame
  (H.264 reorder delay). The verifier uses it as the reference timeline.
- Trims are **re-encoded** (ffmpeg 5.1 `Lavf59.27.100` + libx264, High, 2 B-frames, fragmented MP4) with video and
  audio as separate inputs. ffmpeg adds each input's start time to the seek, so the video starts at the first YouTube
  frame ≥ S + y0 (frame index ceil(S·fps)) and the audio at S (±12 ms, AAC packets). Deterministic: repeats and
  720p/1080p give the same frame. **1080p: 19/19 trims follow this; 720p: 2 of 18 start 1–2 frames early.**
- Trim video timestamps are unreliable: every trim starts at 0.0334 s (x264 delay, no edit list) and some step
  1.39 frames between frame 0 and 1. So the exporter cuts trims **by frame number**, never by timestamp.
- About 9% of trims (4 of 45 seen, 720p and 1080p, any worker host) start the video 1–2 frames **early**, never
  late; same request minutes later is normal, and audio is unaffected. Each segment therefore also requests a 3 s
  witness trim from the same second: two normal trims are bit-identical, so the main trim's offset from the witness
  is its early start, and the cut moves by that many frames (`job.trimChecks`).
- Joining AAC-in-MP4 pieces shifted the joined video 23 ms (one AAC priming packet) against the audio; pieces now
  carry PCM audio and AAC is encoded once at the join.
- Result (walkthrough, local, frame-matched on each segment's most-moving second): joins 0 / 0 / 0 frames,
  audio −4.8 / −4.8 / +5.4 ms.

**Frame-alignment study (2026-10-24, 158 trims, 10 Altman/Amodei videos at 23.976/24/29.97/30/59.94 fps).**
- Original path (track handler "ISO Media file produced by Google Inc.", 145 trims): first frame = YouTube frame
  ⌈S·fps⌉, every trim, every frame rate, 720p and 1080p.
- Copy path (handler "VideoHandler", 13 trims, 8%; rate varies by video, 0–5 of 16; many worker hosts; likely a
  RapidAPI-side cached copy): its clock runs a fixed ~13 ms ahead (5.7–19.8 ms fits all 13), so the first frame is
  the first one at or after S − 13 ms (1–2 frames before the original rule).
- Audio: trim audio pts + (first frame's time − video start) = YouTube time on the original path; one frame later
  on the copy path. Trims open with a frame-sized audio timestamp gap, which is why a fixed audio constant jumped
  by whole frames.
- Simulated with the server's code on 51 cuts: video 51/51 exact; audio −19…+6 ms (mean −1.7).
- Bug found on the way: frame-rate snapping matched 24→23.976 and 30→29.97 (first match within 0.2%), shifting
  frame indices on 24/30 fps videos (the Chamath −1 frame). Now nearest standard rate within 0.05%.

**Correction: the reference was a frame off (2026-10-25, 161 trims of 11 videos vs YouTube's own DASH streams).**
Clipping five videos on the live site as a user, the Sherman clip's sound ran 49 ms behind its picture. Checked
against YouTube's DASH video + original audio (yt-dlp, muxed by stream copy, frame k shown from k/fps — what the
player and so the editor show):
- RapidAPI's whole-video file is **not** a valid reference: its audio matches DASH, its video sits one frame late.
  The study above measured against it, so the fitted audio rule carried that frame: with it, every clip's sound
  ran late — 10–53 ms on original-path trims (≈ a frame at 24 fps), on all five walkthrough clips.
- The frame rule holds against DASH (160/161 trims): the cut's first frame is the frame YouTube shows at `in`.
- A trim's sound is in step with its own picture: −19…+6 ms on the original path (one −28 ms outlier), about one
  frame early on the copy path. So audio is now cut at the trim time of the first kept frame (one frame earlier on
  the copy path): sound vs picture −19…+6 ms. The rest can't be predicted per trim without a reference.
- Segments now run to the frame YouTube shows just before `out` (⌈out·fps⌉ − ⌊in·fps⌋ frames; was round(len·fps),
  which could drop that last frame).
- The whole-stream fallback (`rapidapi-range/prefix/full`) reads its video one frame later than its audio.
- `scripts/yt-only/check-clip.mjs` checks any downloaded clip against the editor's `seg=` value this way (first and
  last frame of every segment, sound vs picture at every cut, side-by-side PNGs); the verifier uses the same check.

**RapidAPI changed (2026-12-03).** Found while adding two Nate Soares videos (`RYn8d5hmKgw`, `CDZetGZiVGw`):
- ~20% of requests are refused (`progress: 1000, success: 0`, "YouTube is blocking this download right now" /
  "Unable to prepare streaming download link"). These sat out the 6 min stall timer, so Dec 2's four exports all
  failed after ~18 min. Refusals now fail fast and are retried.
- ~40% of `format=1080` requests come back 360p; RapidAPI's final `full_format` says so (`"mp4 [360p]"`).
  `rapidApiBest` re-requests (3 at a time, ≤ 12 requests / 150 s) until it gets the wanted height; otherwise it
  uses the best copy and marks the segment `lowRes`. `clip_exports.video_resolution` now records the output size.
- Nearly every 1080p trim is now copy path ("VideoHandler"); frames still land exactly.
- Trims start video at 2 frames and audio ~23 ms earlier (0.010–0.060 s). ffmpeg shifts all streams by that
  earliest start, so the audio cut is now moved onto ffmpeg's clock (`fileStart`). Before: sound early by exactly
  the audio start (+12…+60 ms, 6 videos); after: −0.3…+2.8 ms (4 videos, 24/25/29.97/59.94 fps), frames exact.

**Deviations.**
- Segment count: Apify returns 1,082 lines for this talk, not "2,9xx"; the verifier checks coverage (≥ 80% of the length, ≥ 1 line per 10 s) instead of > 2,000.
- Storyboard: works when fetched from a residential IP; from Vercel the watch page doesn't yield the spec, so production falls back to the static thumbnails (verifier warns).
- Cut accuracy is measured against the source file, not against embed screenshots: headless embeds hit YouTube's bot wall.
- `video_source` was backfilled to `'bunny'` on all 4,745 existing rows; 2,828 of them have no Bunny file (GCS-era or never downloaded) and keep the old Bunny → GCS → YouTube fallback.


## Goal

Add a YouTube video to Snippysaurus **without downloading or storing it**, edit it on
a YouTube embed with the site's own editor UI, pick **several ranges** from different
points in the video, and download them joined as one MP4. The video file is fetched
from YouTube only at export time, cut, sent to the user, and deleted.

## Walkthrough example

Everything below uses this video:

| | |
|---|---|
| URL | https://www.youtube.com/watch?v=anAmTGcewX8 |
| Title | Sam Altman, Co-Founder and CEO of OpenAI: Staying Human While Scaling Superintelligence |
| Channel | Stanford Graduate School of Business |
| Length | 48:48 (2,928 s) |
| Published | 2026-10-21 |

Target output: one **2:10 (130 s)** MP4 made of three pieces from different parts of the
talk, for example:

| # | In | Out | Length |
|---|---|---|---|
| 1 | 04:12.0 | 04:57.0 | 45 s |
| 2 | 18:30.5 | 19:20.5 | 50 s |
| 3 | 41:05.0 | 41:40.0 | 35 s |

(Timestamps are placeholders; the editor picks the real ones from the transcript.)

## Can the current editor do this?

**No.** `/edit` holds a single `startSec` / `endSec` pair
(`src/components/edit/clip-editor.tsx:43-44`) and every export route takes one range
(`services/download/server.js:492`, `:1159`). A 2:10 clip stitched from three places
needs a **segment list** in the UI, in the API payload and in the cutter. That is the
main new piece. The max-length rule (`MAX_CLIP_SEC = 11 min`, `clip-editor.tsx:30`)
should apply to the **sum** of the segments.

The YouTube embed path exists (`clip-editor.tsx:350-389`) but is the last fallback and
shows YouTube's full player chrome, which is what made the editor unpleasant before.
The spec fixes that too.

## What stays the same

- Transcript ingest (Apify → BigQuery → search windows → vector store) is unchanged.
  `scripts/ingest-batch.ts --only transcripts` already does this without touching video.
- Bunny-backed videos keep working exactly as they do now. This spec adds a second
  source, it does not remove the first.
- The existing download server on Render stays the place where cutting happens.

---

## Part 0 — Feasibility gates (do these first, 1–2 h)

Each gate is a yes/no with evidence. If a gate fails, stop and report; the rest of the
spec changes shape.

### Gate A: RapidAPI URL supports byte ranges from Render

The on-demand plan only saves time if the cutter can fetch *part* of the file.

1. On the Render download service, call the existing RapidAPI step for `anAmTGcewX8`
   at 720p and get the direct `downloadUrl` (same code as `server.js:509-626`).
2. `curl -sI -r 0-1023 "$URL"` → want `HTTP/2 206` and `Accept-Ranges: bytes`.
3. `ffmpeg -ss 252 -to 297 -i "$URL" -c copy -t 45 out.mp4` → note wall time and bytes
   transferred (`-stats`), compare with downloading the full file.

Pass: 206 + ffmpeg pulls well under the full file size for a 45 s piece.
Fail: every export re-downloads the whole video (still zero storage, just slower;
keep the current curl-full-then-cut code and only add segments).

### Gate B: yt-dlp `--download-sections` works from Render today

The fallback at `server.js:634-639` runs yt-dlp with PO tokens, no proxy. Run it once
by hand for one of the three ranges above and record: success/failure, stderr, time.
History (commits `8931f62`, `38bc992`, `8cc5d15`, `3a667f9`) says this was flaky in
March. It should be treated as fallback only unless Gate B passes cleanly three runs in
a row.

### Gate C: embed player can be made "clean" enough to edit on

Build a throwaway page (`/yt-embed-test`) with the player settings from Part 2.3 and
take screenshots at: loading, playing, hovering, paused, seeking, last 20 s. Confirm:
no control bar, no hover title bar, no "Watch on YouTube" link, no "More videos"
panel on pause. Record whether an ad played (use a monetized video as a second test;
the Stanford GSB video may not be monetized).

Known limits that cannot be fixed and must be accepted up front: ads inside the
embed, the first ~1 s of YouTube branding on load, and YouTube's embed terms (they
prohibit covering the player; low risk for an internal tool, real risk for a public one).

---

## Part 1 — Add the video (no download)

### 1.1 Entry point

Today there is no in-app "add a video" page; bulk adds go through
`scripts/ingest-batch.ts`. Add a small admin page:

`/admin/add-video`: paste one URL or ID → shows title/channel/length (from oEmbed or
the YouTube Data API) → speaker name field (prefilled from the title when obvious) →
**Add** button.

Behind it, `POST /api/admin/add-video` with `{ videoId, speaker, mode: "yt-only" }`.

### 1.2 What "added" means in yt-only mode

| Piece | Done? | Notes |
|---|---|---|
| `youtube_videos` row + transcript segments | yes | existing transcript path |
| `speaker_source` | yes | existing |
| `segment_search_windows` | yes | existing rebuild |
| Chat file in vector store | yes | existing |
| Video file in Bunny | **no** | new column `video_source = 'youtube'` |

Add `video_source` (`'bunny'` \| `'youtube'`) to `youtube_videos`. Bunny rows keep
`'bunny'`. The editor and the exporter branch on this field. `scripts/corpus-integrity`
must treat `video_source='youtube'` rows as complete without a Bunny asset.

### 1.3 Walkthrough

1. Open `/admin/add-video`, paste `https://www.youtube.com/watch?v=anAmTGcewX8`.
2. Page shows "Sam Altman… · Stanford GSB · 48:48". Speaker: `Sam Altman`.
3. Click Add. Status line shows: transcript fetched (Apify) → 2,9xx segments stored →
   search windows rebuilt → chat file uploaded → **Ready to clip**. Under a minute.
4. The video appears in Browse and Search; `/edit?v=anAmTGcewX8` opens the editor.

Acceptance: the four `ok` columns in the ingest verify phase pass for this ID with no
Bunny asset, and Bunny's library count did not change.

---

## Part 2 — Edit on the YouTube embed

### 2.1 Source selection

`/edit` loads the video row. If `video_source === 'youtube'` (or Bunny lookup fails),
the player mounts the YouTube iframe directly instead of trying Bunny → GCS → YouTube
in sequence. No 404s, no spinner while the Bunny lookup times out.

### 2.2 Player wrapper

Wrap the iframe in a component `YouTubeCleanPlayer` with this interface, which the
editor already expects (`clip-editor.tsx:340-348` builds the same shape for Bunny):

```
seekTo(sec), getCurrentTime(), getDuration(), playVideo(), pauseVideo(),
getPlayerState(), setPlaybackRate(r), destroy()
```

Plus `onTime(cb)` polled at 100 ms so the playhead and transcript highlighting move
smoothly (the iframe API has no timeupdate event).

### 2.3 Hiding YouTube's chrome (what "clean" means)

1. `playerVars`: `controls: 0, rel: 0, iv_load_policy: 3, disablekb: 1, fs: 0,
   playsinline: 1, origin: <site origin>`. Drop `modestbranding` (no effect since 2023).
2. **Shield**: a transparent `div` over the iframe with `pointer-events: auto`. It
   receives all mouse events, so YouTube never sees hover or clicks. Clicking the shield
   toggles play/pause through the API.
3. **Crop**: iframe height = 16:9 height + 2 × 60 px, container `overflow: hidden`,
   iframe translated up by 60 px. YouTube letterboxes the video and draws its title
   bar and pause panel in those bands. Tune 60 px against Gate C screenshots.
4. Pause behaviour: when the user pauses, YouTube may show a "More videos" panel.
   With the crop this should be out of view; if Gate C says it is not, pause by
   `seekTo(current)` + `pauseVideo()` and overlay a freeze frame from the storyboard
   (2.4) for the first 300 ms.
5. End screens: the editor never plays into the last 20 s automatically; the preview
   loop stops at the clip's out point.

### 2.4 Timeline filmstrip without video

Bunny videos get thumbnails from Bunny. For yt-only, use YouTube's storyboard sprites
(`storyboard` spec in the player response: 100 × 56 tiles at 5–10 s steps). Fetch once
server-side (`/api/video-meta?storyboard=1`) and cache the sprite URLs. If the
storyboard spec is not available, fall back to the 4 static thumbnails (`hq1/2/3`).

### 2.5 Multi-segment selection (new)

State: `segments: { in: number, out: number }[]`, ordered by the user, not by time.

UI:
- The existing timeline shows all segments as coloured bands; the active one has drag
  handles. Click a band to make it active.
- **"+ Add segment"** creates a new 10 s band at the playhead and makes it active.
- Transcript click moves the active segment's nearer handle (keep existing behaviour).
- Clip Finder result → new segment.
- Segment list panel on the right: `#`, in, out, length, ▲▼ reorder, ✕ remove, with
  the **total** shown at the bottom and turning red past 11:00.
- Preview: "Play all" plays segment 1, seeks to segment 2's in point, and so on.
  Seeks on the YouTube embed take 300–800 ms; show a short fade so it does not look
  broken.
- Deep link: `?v=ID&seg=252-297,1110.5-1160.5,2465-2500` (seconds, comma-separated).
  Keep `?start=&end=` working as a one-segment alias.

### 2.6 Walkthrough

1. Open `/edit?v=anAmTGcewX8`. Player mounts the clean embed; filmstrip loads from
   storyboard sprites; transcript appears on the right.
2. Search the transcript for the first quote, click the line → segment 1 at 04:12.
   Drag the out handle to 04:57. Panel shows `1 · 04:12.0 → 04:57.0 · 45.0 s`.
3. Click **+ Add segment**, scrub to 18:30, click the transcript line → segment 2,
   set out at 19:20.5.
4. Same for segment 3 at 41:05 → 41:40.
5. Total reads **2:10.0**. Press "Play all" and watch the three pieces in order.
6. Choose 720p or 1080p (availability comes from `getAvailableQualityLevels()` as
   today, `clip-editor.tsx:366-369`).

Acceptance: no YouTube control bar, title or "Watch on YouTube" visible at any step in
a recorded walkthrough; segment times shown in the panel match the API payload byte
for byte; total length enforces 11:00.

---

## Part 3 — Export: fetch on demand, cut, join, send, delete

### 3.1 API

`POST /api/clip` (and the Render `/clip`) accept:

```json
{
  "videoId": "anAmTGcewX8",
  "quality": "720p",
  "segments": [
    { "in": 252.0,  "out": 297.0  },
    { "in": 1110.5, "out": 1160.5 },
    { "in": 2465.0, "out": 2500.0 }
  ]
}
```

`startSec`/`endSec` remain accepted as a one-segment shorthand so nothing else breaks.
Validation: 1–20 segments, each ≥ 1 s, total ≤ 660 s, all within `lengthSeconds`.

### 3.2 Source resolution order (server)

1. `video_source === 'bunny'` → current Bunny path, unchanged.
2. Otherwise **RapidAPI direct URL** (existing code, `server.js:509`). Cache the URL
   per `videoId+quality` as today.
3. Fallback: `yt-dlp --download-sections` per segment (existing `server.js:634`),
   one call per segment, with `--force-keyframes-at-cuts`.
4. Last resort: full yt-dlp download, then cut. Report which path was used in the job
   status (`job.source = "rapidapi-range" | "rapidapi-full" | "ytdlp-sections" | "ytdlp-full"`).

### 3.3 Cutting and joining

For each segment, with the RapidAPI URL as input:

```
ffmpeg -ss {in} -to {out} -i "$URL" \
  -map 0:v:0 -map 0:a:0 -c:v libx264 -preset fast -b:v 2500k -g 30 -bf 0 \
  -c:a aac -b:a 128k -af "afade=t=in:d=0.03,afade=t=out:st={len-0.03}:d=0.03" \
  -movflags +faststart seg-{n}.mp4
```

Re-encode (not stream copy) so every piece has identical codec parameters and frame-
accurate cuts; the current single-range code already re-encodes for the same reason
(`server.js:1046-1056`). Then:

```
ffmpeg -f concat -safe 0 -i list.txt -c copy -movflags +faststart clip-{jobId}.mp4
```

If Gate A passed, ffmpeg reads only the byte ranges it needs. If it failed, keep
"curl full file once, then cut all segments from the local file".

Delete the segment files and any raw download the moment the concat finishes; the
final clip keeps the current 30 min TTL in `/tmp` (`server.js:481-490`), then is
deleted. Nothing is written to Bunny or GCS.

### 3.4 Progress

`job.stage` gains per-segment detail: `fetching 2/3`, `cutting 2/3`, `joining`.
The client's existing 3 s poll and blob download (`src/lib/download-context.tsx`)
need no change beyond showing the stage text.

### 3.5 Walkthrough

1. Click **Export Snippet** with the three segments at 720p.
2. Status: `resolving source` (RapidAPI, ~5–20 s on first request for this video) →
   `fetching 1/3` → `cutting 1/3` … → `joining` → `ready`.
3. The browser downloads `Sam-Altman-…-clip.mp4`. Expected: 130.0 s ± 0.1 s, 720p,
   H.264 + AAC, ~40 MB at 2.5 Mbps, plays in QuickTime and Chrome with three clean
   cuts and no audio pops at the joins.
4. On Render, `/tmp` contains only `clip-{jobId}.mp4`; after 30 min, nothing.
5. Bunny and GCS unchanged.

Acceptance: `ffprobe` duration 129.9–130.1 s; three cuts land within one frame of the
requested times (check by extracting frames at the join points and comparing with the
embed at the same timestamps); total bytes pulled from the RapidAPI URL < 25 % of the
full file when Gate A passed.

---

## Part 4 — Verifier

Add `scripts/verify-yt-only.mjs` that runs end to end against production with the
Altman video and the three segments above, and prints a checklist, red on any failure,
exit 1:

- video row exists, `video_source='youtube'`, no Bunny asset for the ID
- transcript segment count > 2,000 and search windows present
- `/edit?v=anAmTGcewX8&seg=…` returns 200 and the page contains the segment panel
  with total `2:10.0` (headless Chrome)
- export job completes, `job.source` recorded, duration 130 s ± 0.1
- cut accuracy: three join frames within 1 frame
- Render `/tmp` has no `seg-*` or `raw-*` files for the job afterwards
- Bunny library count unchanged before vs after

Also extend `scripts/corpus-integrity` so yt-only rows are not flagged as "approved
video without a Bunny asset".

---

## Out of scope

- Snippy (`/snippy`, Remotion overlays and karaoke captions). It needs a real video
  file in the browser; a yt-only Snippy would first fetch a short window around the
  pick to S3 and edit that. Separate spec.
- Migrating existing Bunny videos to yt-only. Once this works for a few weeks, decide
  per channel whether to stop storing new videos.
- Private, members-only or age-gated videos: RapidAPI and yt-dlp both fail without
  cookies. The add page should refuse them with a clear message.

## Risks, stated plainly

- **Ads in the embed** will interrupt editing on monetized videos. No fix.
- **YouTube bot checks** can break RapidAPI or yt-dlp on any given day. The job
  status must say which source was used and why the others failed, so a failed export
  is diagnosable in one look at `/admin/log`.
- **Deleted or private videos** stop being clippable immediately. With Bunny they
  did not. If that matters for a speaker, keep storing that speaker's videos.
- **Embed terms**: hiding player chrome is against YouTube's API terms. Acceptable for
  an internal editor; revisit before making it public.

## Effort

Human team ~2 weeks (segments UI, clean player, server cut/join, verifier, QA).
AI-assisted ~3–4 hours plus the Part 0 gates, which are the real unknown.
