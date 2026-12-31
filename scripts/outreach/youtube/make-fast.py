#!/usr/bin/env python3
"""
Zero-budget kinetic Short factory (AI x Money lane).

Real motion footage (NASA public domain) + animated chart/phone visuals +
Edge neural voice with WordBoundary timings -> karaoke ASS captions +
ffmpeg xfade/zoom crops/grade. No paid generators, no static slideshows.

Output: fast1-never-sleeps.mp4 (1080x1920, ~26s, Goofy-style cut rate)
"""
import asyncio
import json
import math
import subprocess
import sys
import urllib.request
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
WORK = HERE / "_work" / "viral1"
STOCK = HERE / "_stock"
W, H = 1080, 1920          # final vertical
SW, SH = 1440, 2560        # source canvas (crop headroom for pan motion)
CW, CH = 1296, 2304        # scaled stage before animated crop (1.2x window)

FONT_BLACK = r"C:\Windows\Fonts\arialbd.ttf"
FONT_REG = r"C:\Windows\Fonts\arial.ttf"
EMERALD = (16, 185, 129)
EMERALD_D = (4, 120, 87)
MINT = (167, 243, 208)
GOLD = (252, 211, 77)
WHITE = (255, 255, 255)

NASA_COLLECTION = "https://images-assets.nasa.gov/video/GSFC_20170412_Lights_m12573_EarthAtNight/collection.json"

SCRIPT_TEXT = (
    "He fired his whole team. Then hired an employee that never sleeps. "
    "No salary. No sick days. No excuses. "
    "While everyone else sleeps, it answers customers, books meetings, chases invoices, and closes sales. "
    "In one second. All night. And it costs almost zero dollars. "
    "The scary part? Your competitor just hired one too. "
    "So hire the robot, before someone else hires theirs."
)
VOICE = "en-US-ChristopherNeural"

# (kind, nasa_start_seconds, pan_direction)  13 segments over ~26s = ~2s cuts (Goofy-style pace)
SEGMENTS = [
    ("hook", 0, "in"),
    ("nasa", 2, "in"),
    ("chart1", 0, "in"),
    ("nasa", 4, "right"),
    ("phone", 0, "in"),
    ("chart2", 0, "left"),
    ("nasa", 6, "right"),
    ("chart3", 0, "in"),
    ("phone", 0, "left"),
    ("nasa", 8, "in"),
    ("chart1", 0, "right"),
    ("end", 0, "in"),
    ("hook", 0, "right"),
]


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


def chart_visual(path, big_text, seed_points, line_color=EMERALD):
    img = vgradient((SW, SH), (6, 16, 32), (10, 38, 66))
    d = ImageDraw.Draw(img, "RGBA")
    # grid
    for gx in range(120, SW, 180):
        d.line([(gx, 380), (gx, SH - 700)], fill=(56, 120, 180, 55), width=3)
    for gy in range(420, SH - 620, 180):
        d.line([(120, gy), (SW - 120, gy)], fill=(56, 120, 180, 55), width=3)
    # polyline with glow passes
    pts = []
    n = len(seed_points)
    for i, v in enumerate(seed_points):
        x = 140 + i * (SW - 280) / (n - 1)
        y = (SH - 760) - v * (SH - 1250)
        pts.append((x, y))
    for width, alpha in [(26, 60), (16, 110), (8, 255)]:
        col = line_color + (alpha,)
        d.line(pts, fill=col, width=width, joint="curve")
    for (x, y) in pts[::3]:
        d.ellipse([x - 16, y - 16, x + 16, y + 16], fill=GOLD)
    # big number
    f = font(300)
    d.text((SW // 2, 330), big_text, font=f, fill=WHITE, anchor="ma",
           stroke_width=6, stroke_fill=(0, 0, 0))
    img.save(path)
    print("visual:", path.name)


def phone_visual(path):
    img = vgradient((SW, SH), (4, 30, 22), (6, 84, 60))
    d = ImageDraw.Draw(img, "RGBA")
    pw, ph = 760, 1500
    x0, y0 = (SW - pw) // 2, 420
    d.rounded_rectangle([x0, y0, x0 + pw, y0 + ph], radius=64, fill=(8, 20, 16), outline=(52, 199, 123), width=8)
    scr = [x0 + 36, y0 + 36, x0 + pw - 36, y0 + ph - 36]
    d.rounded_rectangle(scr, radius=40, fill=(244, 250, 247))
    bx = scr[0] + 48
    msgs = [(470, "Hi! Do you have openings tomorrow?"), (420, "Yes! 2 PM or 4 PM works."), (460, "Booked. Confirmation sent.")]
    y = scr[1] + 90
    for i, (bw, _t) in enumerate(msgs):
        fill = (209, 250, 229) if i % 2 == 0 else (219, 234, 254)
        d.rounded_rectangle([bx, y, bx + bw, y + 150], radius=34, fill=fill)
        d.rounded_rectangle([bx + 30, y + 48, bx + bw - 30, y + 82], radius=17, fill=(52, 199, 123))
        d.rounded_rectangle([bx + 30, y + 94, bx + bw - 150, y + 122], radius=14, fill=(110, 231, 183))
        y += 215
    # alert card
    ay = scr[3] - 330
    d.rounded_rectangle([scr[0] + 40, ay, scr[2] - 40, ay + 240], radius=30, fill=(4, 120, 87))
    d.text((scr[0] + 80, ay + 45), "NEW BOOKING", font=font(54), fill=WHITE, anchor="la")
    d.text((scr[0] + 80, ay + 125), "Tomorrow · 2:00 PM", font=font(48, False), fill=MINT, anchor="la")
    d.ellipse([scr[2] - 150, scr[3] - 140, scr[2] - 60, scr[3] - 50], fill=EMERALD)
    img.save(path)
    print("visual:", path.name)


def end_visual(path):
    img = vgradient((SW, SH), (4, 36, 27), (6, 95, 68))
    d = ImageDraw.Draw(img, "RGBA")
    bw, bh = 560, 330
    bx, by = (SW - bw) // 2, 760
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=64, fill=WHITE)
    d.polygon([(bx + 120, by + bh), (bx + 120, by + bh + 110), (bx + 300, by + bh)], fill=WHITE)
    for i in range(3):
        dx = bx + 150 + i * 125
        d.ellipse([dx, by + 130, dx + 70, by + 200], fill=EMERALD)
    d.text((SW // 2, 1350), "WORKING WHILE", font=font(120), fill=WHITE, anchor="ma", stroke_width=5, stroke_fill=(0, 0, 0))
    d.text((SW // 2, 1505), "YOU SLEEP", font=font(120), fill=MINT, anchor="ma", stroke_width=5, stroke_fill=(0, 0, 0))
    d.text((SW // 2, 1750), "FOLLOW FOR DAILY AI MONEY DROPS", font=font(52), fill=GOLD, anchor="ma")
    img.save(path)
    print("visual:", path.name)


def hook_visual(path):
    img = vgradient((SW, SH), (6, 10, 28), (16, 10, 40))
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle([0, 0, SW, 26], fill=GOLD)
    d.text((SW // 2, 430), "HE FIRED HIS TEAM", font=font(92), fill=GOLD, anchor="ma", stroke_width=4, stroke_fill=(0, 0, 0))
    d.text((SW // 2, 640), "AI EMPLOYEE", font=font(170), fill=WHITE, anchor="ma", stroke_width=8, stroke_fill=(0, 0, 0))
    d.text((SW // 2, 900), "NEVER SLEEPS", font=font(148), fill=GOLD, anchor="ma", stroke_width=7, stroke_fill=(0, 0, 0))
    d.rounded_rectangle([SW // 2 - 430, 1100, SW // 2 + 430, 1370], radius=36, fill=EMERALD_D)
    d.text((SW // 2, 1212), "COSTS $0", font=font(116), fill=WHITE, anchor="ma", stroke_width=5, stroke_fill=(0, 0, 0))
    img.save(path)
    print("visual:", path.name)


def download_nasa():
    STOCK.mkdir(parents=True, exist_ok=True)
    dest = STOCK / "earth-at-night.mp4"
    if dest.exists() and dest.stat().st_size > 1_000_000:
        print("nasa cached:", dest.stat().st_size // 1024, "KB")
        return dest
    print("fetching NASA collection.json ...")
    data = json.loads(urllib.request.urlopen(NASA_COLLECTION, timeout=60).read())
    urls = [u for u in data if isinstance(u, str) and u.lower().endswith(".mp4")]
    print(f" mp4 candidates: {len(urls)}")
    sized = []
    for u in urls:
        try:
            req = urllib.request.Request(u, method="HEAD")
            with urllib.request.urlopen(req, timeout=30) as r:
                sized.append((int(r.headers.get("Content-Length") or 0), u))
        except Exception as e:
            print(" head fail:", u, e)
    sized = [(s, u) for s, u in sized if 0 < s <= 70_000_000]
    if not sized:
        print(" no suitable NASA mp4 under 70MB")
        return None
    sized.sort(reverse=True)
    size, url = sized[0]
    print(f" downloading {size//1024//1024}MB -> {url}")
    urllib.request.urlretrieve(url, dest)
    print(" saved:", dest.stat().st_size // 1024, "KB")
    return dest


async def synth():
    mp3 = WORK / "narration-fast.mp3"
    bounds = []
    comm = edge_tts.Communicate(SCRIPT_TEXT, VOICE, rate="+12%")
    with open(mp3, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                bounds.append((chunk["text"], chunk["offset"] / 10_000_000, chunk["duration"] / 10_000_000))
    if not bounds:
        # Fallback: proportional word timings by character share of total duration
        import imageio_ffmpeg, re
        probe = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-i", str(mp3)], capture_output=True, text=True)
        m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", probe.stderr)
        total = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 45.0
        words = SCRIPT_TEXT.split()
        weights = [max(len(w), 2) for w in words]
        tot_w = sum(weights)
        t = 0.0
        for w, wt in zip(words, weights):
            dur = total * wt / tot_w
            bounds.append((w, t, dur))
            t += dur
        print(f"fallback proportional timings: {len(bounds)} words over {total:.1f}s")
    return mp3, bounds


def ass_time(sec):
    h = int(sec // 3600); m = int(sec % 3600 // 60); s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def write_ass(bounds, path):
    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        "PlayResX: 1080", "PlayResY: 1920",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Karaoke,Arial Black,96,&H00FFFFFF,&H0000E5FF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,6,2,2,30,30,700,1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    # group 3 words per dialogue for punchy karaoke chunks
    groups = []
    cur = []
    for w, off, dur in bounds:
        cur.append((w, off, dur))
        if len(cur) == 3:
            groups.append(cur); cur = []
    if cur:
        groups.append(cur)
    for g in groups:
        start = g[0][1]
        end = g[-1][1] + g[-1][2] - 0.03
        # NOTE: commas are safe raw in the last ASS field; escaping them renders a literal backslash
        text = "".join("{\\kf%d}%s " % (max(int(d * 100), 4), w) for w, _o, d in g).strip()
        lines.append(f"Dialogue: 0,{ass_time(start)},{ass_time(end)},Karaoke,,0,0,0,,{text}")
    path.write_text("\n".join(lines), encoding="utf-8")
    print("ass:", path, f"({len(groups)} caption chunks)")


def crop_expr(direction, frames):
    # scaled stage CWxCH -> window WxH animated by crop x/y using frame number n
    maxx, maxy = CW - W, CH - H
    if direction == "left":
        return f"crop={W}:{H}:x='({maxx})*(1-n/{frames})':y='{maxy//2}'"
    if direction == "right":
        return f"crop={W}:{H}:x='({maxx})*(n/{frames})':y='{maxy//2}'"
    # in: start slightly zoomed (smaller effective window can't change size) -> descend diagonally = push feel
    return f"crop={W}:{H}:x='({maxx})*(n/{frames})':y='({maxy})*(1-n/{frames})'"


def render(nasa, audio, ass_name, out_name):
    import imageio_ffmpeg
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    visuals = {
        "chart1": WORK / "chart1.png", "chart2": WORK / "chart2.png", "chart3": WORK / "chart3.png",
        "phone": WORK / "phone.png", "end": WORK / "end.png", "hook": WORK / "hook.png",
    }
    # narration duration from mp3 via ffprobe-less estimate: use ffmpeg -i parse
    probe = subprocess.run([ffmpeg, "-i", str(audio)], capture_output=True, text=True)
    import re
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", probe.stderr)
    total = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    print(f"audio duration {total:.1f}s")
    n = len(SEGMENTS)
    fade = 0.15
    d_raw = (total + (n - 1) * fade) / n
    frames = max(int(d_raw * 30), 1)
    print(f"segments={n} raw_dur={d_raw:.2f}s frames/seg={frames}")

    args = [ffmpeg, "-y"]
    # input 0: nasa (may be None -> substitute chart1 loop; handled by caller mapping)
    args += ["-i", str(nasa)]
    img_inputs = []
    for kind in ["chart1", "chart2", "chart3", "phone", "end", "hook"]:
        img_inputs.append(kind)
        args += ["-loop", "1", "-framerate", "30", "-i", str(visuals[kind])]
    args += ["-i", str(audio)]
    input_index = {k: i + 1 for i, k in enumerate(img_inputs)}
    audio_index = 1 + len(img_inputs)

    fc = []
    # split nasa into needed segments
    nasa_segs = [(idx, spec[1]) for idx, spec in enumerate(SEGMENTS) if spec[0] == "nasa"]
    if nasa_segs:
        labels = "".join(f"[sp{idx}]" for idx, _ in nasa_segs)
        fc.append(f"[0:v]split={len(nasa_segs)}{labels}")
    seg_labels = []
    for idx, (kind, start, direction) in enumerate(SEGMENTS):
        lbl = f"s{idx}"
        if kind == "nasa" and nasa_segs:
            src = f"[sp{idx}]"
            trim = f"trim=start={start}:duration={d_raw:.3f},setpts=PTS-STARTPTS,"
        elif kind == "nasa":  # fallback visual
            src = f"[{input_index['chart1']}:v]"
            trim = f"trim=duration={d_raw:.3f},setpts=PTS-STARTPTS,"
        else:
            src = f"[{input_index[kind]}:v]"
            trim = f"trim=duration={d_raw:.3f},setpts=PTS-STARTPTS,"
        fc.append(
            f"{src}{trim}scale={CW}:{CH}:force_original_aspect_ratio=increase,"
            f"crop={CW}:{CH},fps=30,{crop_expr(direction, frames)},"
            f"eq=saturation=1.18:contrast=1.06:brightness=-0.01,vignette=PI/6,"
            f"format=yuv420p[{lbl}]"
        )
        seg_labels.append(f"[{lbl}]")
    cur = seg_labels[0]
    cur_dur = d_raw
    for i in range(1, n):
        off = cur_dur - fade
        fc.append(f"{cur}{seg_labels[i]}xfade=transition=fade:duration={fade}:offset={off:.3f}[x{i}]")
        cur = f"[x{i}]"
        cur_dur = cur_dur + d_raw - fade
    fc.append(f"{cur}subtitles={ass_name}[vout]")
    fc.append(f"[{audio_index}:a]loudnorm=I=-14:TP=-1:LRA=11,afade=t=out:st={max(total-0.5,0):.2f}:d=0.5[aout]")
    out = HERE / out_name
    args += ["-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-maxrate", "2800k", "-bufsize", "5600k", "-pix_fmt", "yuv420p",
             "-r", "30", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)]
    r = subprocess.run(args, capture_output=True, text=True, cwd=str(HERE))
    if r.returncode != 0:
        print(r.stderr[-4000:])
        raise RuntimeError("ffmpeg render failed")
    print("rendered:", out, f"({out.stat().st_size//1024} KB)")
    return out


def render_fast(nasa, audio, ass_name, out_name):
    """Two-pass hard-cut render: per-segment clips -> concat + subtitles + audio.
    Avoids the chained-xfade mega-graph (OOM with many looped inputs)."""
    import imageio_ffmpeg
    import re
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    visuals = {
        "chart1": WORK / "chart1.png", "chart2": WORK / "chart2.png", "chart3": WORK / "chart3.png",
        "phone": WORK / "phone.png", "end": WORK / "end.png", "hook": WORK / "hook.png",
    }
    probe = subprocess.run([ffmpeg, "-i", str(audio)], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", probe.stderr)
    total = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    print(f"audio duration {total:.1f}s")
    n = len(SEGMENTS)
    seg_dur = total / n
    frames = max(int(seg_dur * 30), 1)
    print(f"segments={n} seg_dur={seg_dur:.2f}s frames/seg={frames}")
    grade = "eq=saturation=1.18:contrast=1.06:brightness=-0.01,vignette=PI/6,format=yuv420p"
    seg_files = []
    for idx, (kind, start, direction) in enumerate(SEGMENTS):
        seg = WORK / f"seg{idx}.mp4"
        filt = (f"setpts=PTS-STARTPTS,scale={CW}:{CH}:force_original_aspect_ratio=increase,"
                f"crop={CW}:{CH},fps=30,{crop_expr(direction, frames)},{grade}")
        common = ["-filter:v", filt, "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
                  "-pix_fmt", "yuv420p", "-r", "30", str(seg)]
        if kind == "nasa":
            cmd = [ffmpeg, "-y", "-ss", str(start), "-i", str(nasa), "-t", f"{seg_dur:.3f}"] + common
        else:
            cmd = [ffmpeg, "-y", "-loop", "1", "-framerate", "30", "-i", str(visuals[kind]), "-t", f"{seg_dur:.3f}"] + common
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stderr[-2500:])
            raise RuntimeError(f"segment {idx} ({kind}) render failed")
        seg_files.append(seg)
        print(f" segment {idx} {kind} ok")
    args = [ffmpeg, "-y"]
    for s in seg_files:
        args += ["-i", str(s)]
    args += ["-i", str(audio)]
    audio_index = len(seg_files)
    concat_in = "".join(f"[{i}:v]" for i in range(len(seg_files)))
    fc = (f"{concat_in}concat=n={len(seg_files)}:v=1:a=0,subtitles={ass_name}[vout];"
          f"[{audio_index}:a]loudnorm=I=-14:TP=-1:LRA=11,afade=t=out:st={max(total - 0.5, 0):.2f}:d=0.5[aout]")
    out = HERE / out_name
    args += ["-filter_complex", fc, "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-maxrate", "2800k", "-bufsize", "5600k",
             "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)]
    r = subprocess.run(args, capture_output=True, text=True, cwd=str(HERE))
    if r.returncode != 0:
        print(r.stderr[-4000:])
        raise RuntimeError("ffmpeg concat render failed")
    print("rendered:", out, f"({out.stat().st_size // 1024} KB)")
    return out


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    chart_visual(WORK / "chart1.png", "$0", [0.05, 0.12, 0.1, 0.25, 0.38, 0.55, 0.8, 1.0])
    chart_visual(WORK / "chart2.png", "24/7", [0.1, 0.22, 0.2, 0.42, 0.5, 0.68, 0.85, 1.0])
    chart_visual(WORK / "chart3.png", "1 SEC", [0.02, 0.08, 0.18, 0.3, 0.48, 0.66, 0.88, 1.0])
    phone_visual(WORK / "phone.png")
    end_visual(WORK / "end.png")
    hook_visual(WORK / "hook.png")
    nasa = download_nasa()
    mp3, bounds = asyncio.run(synth())
    print(f"tts words={len(bounds)}")
    # write ass inside HERE (cwd for ffmpeg) with short name
    write_ass(bounds, HERE / "fast1.ass")
    out = render_fast(nasa, mp3, "fast1.ass", "fast1-never-sleeps.mp4")
    print("DONE", out)


if __name__ == "__main__":
    main()
