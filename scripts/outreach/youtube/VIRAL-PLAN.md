# Viral AI Video Plan (replaces the binned slideshow Shorts)

## Why the first attempt was trash (honest post-mortem)
- Workspace image/video generators: **all dead** — tested defaults + Veo 3.1 Fast + Seedream 5.5.
  Video = "Missing API key" for every model. Images = "Invalid credential" for every model.
  No provider key is configured in this environment, so real AI motion clips cannot be produced here
  until a key/credits plan exists (e.g. fal.ai / Kling / Runway / Luma — user decision).
- Fallback used Pillow slides + Windows Zira voice + a stripped ffmpeg (no xfade). Result: slideshow. Binned.

## The money math nobody puts in thumbnails (researched Dec 2026)
- **Shorts RPM is tiny:** ~$0.03–$0.45 per 1,000 views. 1M Shorts views ≈ $30–$450.
- **Long-form RPM is where thousands live:** Personal Finance $8–$15, AI Tools $6–$14, Business $5–$12
  (US Tier-1 audiences; sponsorships multiply finance/AI several×).
- 1M long-form views at $12 RPM = **$12,000**. The same views as Shorts ≈ $150.
- => **Shorts = discovery funnel. 8–12 min faceless documentaries = the money.** Anyone selling
  "Shorts printing thousands" is selling volume: tens of millions of views/month across many uploads.

## Chosen strategy: ONE niche, 90 days, Shorts → long-form ladder
### Lane A (recommended): "AI × Money" faceless documentaries
"How AI is printing money / the trillion-dollar race / jobs AI eats next" — sits on the
Finance×AI overlap (top RPM tiers), infinite topic supply, visuals = stock motion + chart animations +
AI stills (once a generator key exists). Retention format: 50–60s Shorts cut from each long-form script.

### Lane B: AI Tools & Workflows (screen-record demos)
Exploding demand, $6–$14 RPM (sponsors higher). Producible with zero video-gen: real screen recordings
of tools + neural voice + kinetic captions. Fastest to ship credibly; depends on tool news cycle.

### Lane C: Dark psychology / history facts
Best raw retention/virality, but RPM ~$4–$8. Volume game. Only if the goal is views first, money later.

## The actual viral format (what "graphics-heavy VFX" means in practice)
1. **Hook 0–3s:** bold claim/question on screen + motion footage start mid-action. No logo intros.
2. **Cut every 1–2 seconds** between real motion clips (stock now; AI-gen when funded). Static slides never survive.
3. **Kinetic captions:** word-by-word karaoke subtitles (ASS via libass), punchy font, center-bottom third.
4. **Camera energy:** constant zoompan push-ins, speed ramps, whip/zoom/glitch transitions (full ffmpeg build needed — imageio-ffmpeg static binary).
5. **Sound design:** neural voice (Edge TTS en-US-ChristopherNeural/GuyNeural — installed, tested),
   ducked background music (YouTube Audio Library), whoosh/riser SFX on cuts.
6. **Structure (long-form):** cold-open mystery → stakes ($/jobs/seconds) → 3 acts with pattern interrupts
   every ~45s → payoff + loop-to-hook ending. Shorts = the single strongest 45s arc, standalone.
7. **Thumbnails/titles:** 3-word titles, shocked-number format ("The $0 Employee"), faces/objects big, 3 colors max.

## Local pipeline (zero-budget track, buildable now)
- Script: original writing (not templated AI slop — YouTube's inauthentic-content enforcement targets that).
- Voice: Edge TTS neural (done, tested).
- Visuals: free-license stock motion (Pexels/Pixabay/Coverr) downloaded per-topic + generated chart/diagram
  animations in Python (matplotlib/Pillow) for money numbers.
- Assembly: full static ffmpeg (pip `imageio-ffmpeg`) — xfade/zoompan/glitch/vignette + ASS captions + loudnorm.
- Output: one 10-min long-form master + 2–3 Shorts cuts per topic. User uploads (channel creation is theirs).

## Funded track (real AI VFX)
Add a video-gen provider key with credits (Kling/Veo via fal.ai ≈ $10–$30 test budget) → true AI motion
clips per scene (flythroughs, transformations, impossible chambers) → same assembly pipeline.
**Decision needed from owner:** zero-budget stock track first, or fund AI-gen credits first?

## First 5 topic candidates (Lane A)
1. "The $0 Employee: AI Agents That Work While You Sleep"
2. "How One Person With AI Replaced a 50-Person Company"
3. "The Trillion-Dollar Mistake Big Tech Is Afraid To Talk About"
4. "AI Just Killed These 7 Jobs. Here's The Timeline."
5. "Inside The $100B Race To Own Your Brain Data"

## Status: prototype rendered (zero-budget track)
`viral1-zero-employee.mp4` — 45s vertical Short: NASA Earth-at-Night motion (public domain) + animated
chart/phone visuals with pan/zoom crops, xfade cuts every ~5s, saturation/vignette grade,
Edge neural voice (ChristopherNeural) + word-by-word karaoke captions (proportional timing fallback;
Edge stream sent no WordBoundary events in this environment). Render: `python make-viral.py`
(full ffmpeg via pip imageio-ffmpeg; capped 2.8Mbit/s — the noise filter was removed after it
blew bitrate to 12Mbit/s and filled the disk mid-render). Still NOT AI-generated motion:
all generators in this workspace lack valid credentials (tested Veo/Seedream/muse defaults).
