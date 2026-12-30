#!/usr/bin/env python3
"""
MedspaDesk YouTube Shorts factory (no external generation APIs).

Renders branded vertical scenes + banner/logo with Pillow, narrates with the
Windows US voice (tts.ps1), and assembles 1080x1920 Shorts with ffmpeg
(crossfades between scenes, loudness-normalized audio).

Usage:
    python scripts/outreach/youtube/make-shorts.py
Optional env: FFMPEG=/path/to/ffmpeg.exe (auto-detected in the yt-tools cache)
"""
import os
import subprocess
import sys
import wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
WORK = HERE / "_work"
W, H = 1080, 1920

FONT_BLACK = r"C:\Windows\Fonts\arialbd.ttf"
FONT_REG = r"C:\Windows\Fonts\arial.ttf"

EMERALD = (4, 120, 87)
EMERALD_LIGHT = (52, 199, 123)
MINT = (167, 243, 208)
WHITE = (255, 255, 255)
GOLD = (252, 211, 77)


def font(size, black=True):
    return ImageFont.truetype(FONT_BLACK if black else FONT_REG, size)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vgradient(size, top, bottom):
    w, h = size
    img = Image.new("RGB", (1, h))
    for y in range(h):
        img.putpixel((0, y), lerp(top, bottom, y / max(h - 1, 1)))
    return img.resize((w, h))


def hgradient(size, left, right):
    w, h = size
    img = Image.new("RGB", (w, 1))
    for x in range(w):
        img.putpixel((x, 0), lerp(left, right, x / max(w - 1, 1)))
    return img.resize((w, h))


def add_stars(draw, w, h, n=70, seed=7):
    import random
    rng = random.Random(seed)
    for _ in range(n):
        x, y = rng.randrange(w), rng.randrange(h)
        r = rng.choice([2, 2, 3, 4])
        c = rng.choice([(255, 255, 255), (191, 219, 254), (167, 243, 208)])
        draw.ellipse([x - r, y - r, x + r, y + r], fill=c)


def draw_moon(draw, cx, cy, r, bg):
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GOLD)
    draw.ellipse([cx - r // 3, cy - r, cx + r * 5 // 3, cy + r], fill=bg)


def fit_font(lines, max_w, start, black=True):
    size = start
    while size > 24:
        f = font(size, black)
        tw = 0
        tmp = ImageDraw.Draw(Image.new("RGB", (10, 10)))
        for ln in lines:
            tw = max(tw, tmp.textlength(ln, font=f))
        if tw <= max_w:
            return f, size
        size -= 6
    return font(size, black), size


def text_block(draw, lines, y, center_x, max_w, start, fill=WHITE, black=True, gap_ratio=1.18):
    f, size = fit_font(lines, max_w, start, black)
    lh = int(size * gap_ratio)
    total = lh * len(lines)
    yy = y - total // 2
    for ln in lines:
        draw.text((center_x, yy), ln, font=f, fill=fill, anchor="ma")
        yy += lh
    return total


def base(kind):
    if kind == "dark":
        img = vgradient((W, H), (3, 18, 13), (6, 46, 34))
    elif kind == "pain":
        img = vgradient((W, H), (10, 18, 38), (16, 44, 78))
    elif kind == "solution":
        img = vgradient((W, H), (3, 62, 44), (4, 120, 87))
    else:  # phone / end
        img = vgradient((W, H), (4, 32, 24), (6, 78, 58))
    return img


def accent_bar(draw, cx, y, w=150, h=14, color=EMERALD_LIGHT):
    draw.rounded_rectangle([cx - w // 2, y, cx + w // 2, y + h], radius=h // 2, fill=color)


def brand_footer(draw, y=H - 150):
    text_block(draw, ["MEDSPADESK"], y, W // 2, W - 120, 54, fill=MINT)
    draw.text((W // 2, y + 78), "medspa-desk.vercel.app", font=font(34, False), fill=(209, 250, 229), anchor="ma")


def scene(kind, lines, sub=""):
    img = base(kind)
    d = ImageDraw.Draw(img, "RGBA")
    if kind in ("dark", "pain"):
        add_stars(d, W, H, 80)
        draw_moon(d, W - 170, 230, 78, (5, 26, 20))
    cx = W // 2
    if kind == "phone":
        # phone mock centered upper area
        pw, ph = 470, 780
        x0, y0 = cx - pw // 2, 330
        d.rounded_rectangle([x0, y0, x0 + pw, y0 + ph], radius=46, fill=(8, 20, 16), outline=(52, 199, 123), width=6)
        scr = [x0 + 26, y0 + 26, x0 + pw - 26, y0 + ph - 26]
        d.rounded_rectangle(scr, radius=30, fill=(244, 250, 247))
        # chat bubbles inside screen
        bx = scr[0] + 36
        for i, bw in enumerate([330, 260, 300]):
            by = scr[1] + 70 + i * 170
            d.rounded_rectangle([bx, by, bx + bw, by + 105], radius=26, fill=(209, 250, 229))
            d.rounded_rectangle([bx + 24, by + 34, bx + bw - 24, by + 58], radius=12, fill=(52, 199, 123))
            d.rounded_rectangle([bx + 24, by + 66, bx + bw - 90, by + 88], radius=11, fill=(110, 231, 183))
        d.ellipse([scr[2] - 96, scr[3] - 110, scr[2] - 34, scr[3] - 48], fill=EMERALD)
        accent_bar(d, cx, 1240)
        text_block(d, lines, 1400, cx, W - 140, 84)
        if sub:
            text_block(d, [sub], 1620, cx, W - 160, 46, fill=MINT, black=False)
    elif kind == "end":
        accent_bar(d, cx, 640)
        text_block(d, lines, 820, cx, W - 140, 96)
        if sub:
            text_block(d, [sub], 1040, cx, W - 160, 50, fill=MINT, black=False)
        # chat bubble icon
        bw, bh = 420, 250
        bx, by = cx - bw // 2, 1180
        d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=52, fill=WHITE)
        d.polygon([(bx + 90, by + bh), (bx + 90, by + bh + 78), (bx + 220, by + bh)], fill=WHITE)
        for i in range(3):
            dx = bx + 120 + i * 95
            d.ellipse([dx, by + 100, dx + 52, by + 152], fill=EMERALD)
        brand_footer(d, 1620)
    else:
        accent_bar(d, cx, 560)
        text_block(d, lines, 800, cx, W - 140, 104)
        if sub:
            # wrap sub to <= 34 chars per line
            wrapped, cur = [], ""
            for word in sub.split():
                if len(cur) + len(word) + 1 > 34 and cur:
                    wrapped.append(cur)
                    cur = word
                else:
                    cur = (cur + " " + word).strip()
            if cur:
                wrapped.append(cur)
            text_block(d, wrapped, 800 + int(104 * 1.18 * len(lines)) + 130, cx, W - 160, 46, fill=MINT, black=False)
        brand_footer(d)
    return img


SHORTS = [
    {
        "file": "short1-dark-at-6pm.mp4",
        "scenes": [
            ("dark", ["YOUR CLINIC", "GOES DARK", "AT 6 PM"], "After the front desk closes..."),
            ("pain", ["Ads and Instagram", "send visitors all day.", "Then silence."], "Evening questions wait until tomorrow. If ever."),
            ("pain", ["Ready-to-book patients", "check three clinics", "that same night."], "The one that answers first wins."),
            ("solution", ["MedspaDesk answers", "instantly. All night."], "On your website. No new app to learn."),
            ("phone", ["Name · Phone", "Treatment · Time"], "A tidy request lands with your team."),
            ("solution", ["YOU CONFIRM", "EVERY BOOKING"], "Nothing auto-books. You stay in control."),
            ("end", ["See your clinic's", "free demo"], "Link in the description"),
        ],
        "narration": "Your clinic goes dark at six PM. Your ads and Instagram send visitors all day, then evening questions wait until tomorrow, if ever. Ready to book patients check three clinics that same night, and the one that answers first wins. MedspaDesk answers instantly on your website, all night. It captures the name, phone, treatment, and preferred time, and alerts your team. You confirm every booking. See your clinic's demo at the link in the description.",
    },
    {
        "file": "short2-midnight-dms.mp4",
        "scenes": [
            ("pain", ["THE OWNER ANSWERS", "DMS AT MIDNIGHT"], "Sound familiar?"),
            ("pain", ["A full day of", "treatments...", "then inbox duty."], "Patient messages, late at night."),
            ("dark", ["You didn't build a clinic", "to be a 24/7 inbox."], ""),
            ("solution", ["MEDSPADESK TAKES", "THE NIGHT SHIFT"], ""),
            ("phone", ["Instant answers.", "Tidy lead alerts."], "Your team follows up in the morning."),
            ("end", ["Sleep tonight."], "Free demo link in the description"),
        ],
        "narration": "The owner answers direct messages at midnight. A full day of treatments, then inbox duty. Sound familiar? You did not build a clinic to be a twenty four seven inbox. MedspaDesk takes the night shift. Instant answers on your website, and tidy lead alerts for your team in the morning. Sleep tonight. Free demo at the link in the description.",
    },
    {
        "file": "short3-test-tonight.mp4",
        "scenes": [
            ("dark", ["TONIGHT AT 9 PM:", "TEST YOUR", "OWN SITE"], ""),
            ("phone", ["Ask it like a real", "visitor would:"], "'How much is Botox?'"),
            ("dark", ["NOTHING", "ANSWERS BACK."], ""),
            ("pain", ["That silence books", "your competitor."], ""),
            ("solution", ["MEDSPADESK REPLIES", "IN SECONDS"], "And captures the booking request."),
            ("end", ["Try your clinic's demo"], "Link in the description"),
        ],
        "narration": "Tonight at nine PM, test your own site. Ask it a simple question, like how much is Botox, the way a real visitor would. Nothing answers back. And that silence books your competitor. MedspaDesk replies in seconds, and captures the booking request for your team. Try your clinic's demo at the link in the description.",
    },
]


def make_banner():
    w, h = 2560, 1440
    img = hgradient((w, h), (3, 32, 23), (4, 95, 68))
    d = ImageDraw.Draw(img, "RGBA")
    add_stars(d, w, h, 90, seed=11)
    draw_moon(d, w - 330, 250, 110, (4, 80, 58))
    # pill
    pill = "24/7 AI FRONT DESK FOR MED SPAS"
    pf = font(40)
    tw = d.textlength(pill, font=pf)
    d.rounded_rectangle([180, 330, 180 + tw + 90, 430], radius=50, outline=MINT, width=4)
    d.text((225, 380), pill, font=pf, fill=MINT, anchor="lm")
    tf, _ts = fit_font(["MEDSPADESK"], 1500, 210)
    d.text((185, 520), "MEDSPADESK", font=tf, fill=WHITE, anchor="la")
    d.text((185, 790), "Never miss another after-hours booking", font=font(72, False), fill=MINT, anchor="la")
    # phone mock right
    pw, ph = 520, 900
    x0, y0 = w - 760, 250
    d.rounded_rectangle([x0, y0, x0 + pw, y0 + ph], radius=52, fill=(8, 20, 16), outline=(52, 199, 123), width=6)
    scr = [x0 + 28, y0 + 28, x0 + pw - 28, y0 + ph - 28]
    d.rounded_rectangle(scr, radius=32, fill=(244, 250, 247))
    bx = scr[0] + 38
    for i, bw in enumerate([360, 280, 330]):
        by = scr[1] + 80 + i * 195
        d.rounded_rectangle([bx, by, bx + bw, by + 115], radius=28, fill=(209, 250, 229))
        d.rounded_rectangle([bx + 26, by + 38, bx + bw - 26, by + 64], radius=13, fill=(52, 199, 123))
    d.ellipse([scr[2] - 110, scr[3] - 120, scr[2] - 36, scr[3] - 46], fill=EMERALD)
    p = HERE / "channel-banner.png"
    img.save(p)
    print("banner:", p)


def make_logo():
    s = 800
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle([30, 30, s - 30, s - 30], radius=170, fill=EMERALD)
    bw, bh = 460, 300
    bx, by = (s - bw) // 2, 260
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=58, fill=WHITE)
    d.polygon([(bx + 110, by + bh), (bx + 110, by + bh + 95), (bx + 265, by + bh)], fill=WHITE)
    # check
    d.line([(bx + 120, by + 155), (bx + 200, by + 230), (bx + 350, by + 80)], fill=EMERALD, width=34, joint="curve")
    draw_moon(d, s - 205, 190, 52, EMERALD)
    p = HERE / "channel-logo.png"
    img.save(p)
    print("logo:", p)


def find_ffmpeg():
    env = os.environ.get("FFMPEG")
    if env and Path(env).exists():
        return env
    cand = Path(r"C:\Users\HP\AppData\Local\Temp\opencode\yt-tools\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe")
    if cand.exists():
        return str(cand)
    return "ffmpeg"


def tts(text, wav_path):
    txt = WORK / (wav_path.stem + ".txt")
    txt.write_text(text, encoding="utf-8")
    ps1 = HERE / "tts.ps1"
    r = subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps1), str(txt), str(wav_path)],
        capture_output=True, text=True,
    )
    if r.returncode != 0 or not wav_path.exists():
        raise RuntimeError(f"TTS failed: {r.stdout} {r.stderr}")
    with wave.open(str(wav_path), "rb") as wf:
        return wf.getnframes() / wf.getframerate()


def assemble(short, scene_paths, wav_path, total_dur, ffmpeg):
    out = HERE / short["file"]
    n = len(scene_paths)
    d = total_dur / n
    cur_dur = total_dur
    args = [ffmpeg, "-y"]
    for p in scene_paths:
        args += ["-loop", "1", "-framerate", "30", "-i", str(p)]
    args += ["-i", str(wav_path)]
    fc = []
    # Per-scene dip-to-black fades + concat (installer ffmpeg build has no xfade filter)
    for i in range(n):
        fc.append(
            f"[{i}:v]trim=duration={d:.3f},setpts=PTS-STARTPTS,scale=1080:1920:flags=lanczos,fps=30,format=yuv420p,"
            f"fade=t=in:st=0:d=0.25,fade=t=out:st={max(d - 0.25, 0):.3f}:d=0.25[v{i}]"
        )
    concat_in = "".join(f"[v{i}]" for i in range(n))
    fc.append(f"{concat_in}concat=n={n}:v=1:a=0[vout]")
    fc.append(f"[{n}:a]loudnorm=I=-14:TP=-1:LRA=11,afade=t=out:st={max(cur_dur - 0.4, 0):.3f}:d=0.4[aout]")
    args += ["-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
             "-r", "30", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)]
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg assemble failed:\n{r.stderr[-3000:]}")
    print("short:", out, f"({out.stat().st_size // 1024} KB, {cur_dur:.1f}s)")
    return out


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    ffmpeg = find_ffmpeg()
    make_banner()
    make_logo()
    for short in SHORTS:
        print("==", short["file"])
        scene_paths = []
        for idx, (kind, lines, sub) in enumerate(short["scenes"]):
            p = WORK / f"{Path(short['file']).stem}-s{idx}.png"
            scene(kind, lines, sub).save(p)
            scene_paths.append(p)
        wav = WORK / (Path(short["file"]).stem + ".wav")
        dur = tts(short["narration"], wav)
        print(f" narration {dur:.1f}s over {len(scene_paths)} scenes")
        assemble(short, scene_paths, wav, dur, ffmpeg)
    print("DONE")


if __name__ == "__main__":
    main()
