#!/usr/bin/env python3
"""
Goofy-style IShowSpeed edits from official stream excerpts (transformative recap/edit:
original narration, captions, restructuring, zoom punches added).

Source: _speed/wedding-raw.mp4 = DsT5ukdmwcs (Hangzhou VOD) section starting VOD 16880s.
File-relative time = VOD time - 16880.

Usage:
  python make-speed.py short   -> speed-married-short.mp4  (1080x1920, ~37s)
  python make-speed.py long    -> speed-married-long.mp4   (1280x720, ~2:45)
"""
import asyncio
import re
import subprocess
import sys
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SPEED = HERE / "_speed"
SRC = SPEED / "wedding-raw.mp4"
FONT_BLACK = r"C:\Windows\Fonts\arialbd.ttf"
FONT_REG = r"C:\Windows\Fonts\arial.ttf"
GOLD = (252, 211, 77)
EMERALD = (16, 185, 129)
EMERALD_D = (4, 120, 87)
MINT = (167, 243, 208)
WHITE = (255, 255, 255)
VOICE = "en-US-ChristopherNeural"


def ffmpeg_exe():
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def probe_dur(path):
    r = subprocess.run([ffmpeg_exe(), "-i", str(path)], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0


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


def ass_time(sec):
    sec = max(sec, 0.0)
    h = int(sec // 3600); m = int(sec % 3600 // 60); s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def kf_text(text, start, end):
    words = text.split()
    if not words:
        return ""
    cs = max(int((end - start) * 100 / len(words)), 4)
    return "".join("{\\kf%d}%s " % (cs, w) for w in words).strip()


# ---------------------------------------------------------------- SHORT
SHORT_SEGS = [  # (file_rel_start, dur, crop_w, crop_x) tuned per-shot (face position checked on frames)
    (310.0, 3.0, 340, 600),   # hook scream, face right-of-center -> punch crop right
    (271.0, 9.0, 405, 437),   # reveal, face centered
    (293.0, 4.0, 405, 520),   # "that's my wife?"
    (311.0, 4.0, 340, 600),   # scream again (punch)
    (316.0, 5.5, 405, 540),   # scream -> passport line
    (324.0, 7.0, 405, 500),   # why you ain't tell me / it's just a show
    (345.0, 4.5, 360, 380),   # stop saying congrats (wide group shot, punch toward Speed)
]
SHORT_CAPS = [  # (start, end, text) output timeline
    (0.3, 2.7, "BRO I JUST GOT MARRIED!"),
    (3.2, 5.2, "THAT'S OUR WEDDING CEREMONY"),
    (5.2, 6.8, "IN ANCIENT CHINA"),
    (6.8, 9.6, "AND NOW YOU ARE HER HUSBAND"),
    (9.8, 11.8, "I JUST GOT MARRIED?"),
    (12.3, 14.2, "THAT'S MY WIFE?"),
    (14.2, 15.8, "YES THAT'S MY WIFE"),
    (16.3, 19.8, "BRO I JUST GOT MARRIED!"),
    (20.3, 22.8, "BRO I JUST GOT MARRIED!"),
    (23.0, 25.3, "DO I GET A CHINESE PASSPORT?"),
    (25.8, 28.8, "BRO WHY YOU AIN'T TELL ME?"),
    (29.2, 31.8, "IT'S JUST A SHOW"),
    (32.8, 36.8, "STOP SAYING CONGRATS BRO"),
]
SHORT_TOP = [
    (0.0, 3.2, "SPEED ACCIDENTALLY GOT MARRIED"),
    (32.5, 37.0, "HE REALLY THOUGHT HE WAS MARRIED"),
]


def write_short_ass(path):
    lines = [
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Karaoke,Arial Black,84,&H00FFFFFF,&H0000E5FF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,6,2,2,30,30,700,1",
        "Style: TopTitle,Arial Black,64,&H004DD3FC,&H00FFFFFF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,6,2,8,40,40,60,1",
        "", "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for s, e, t in SHORT_CAPS:
        lines.append(f"Dialogue: 0,{ass_time(s)},{ass_time(e)},Karaoke,,0,0,0,,{kf_text(t, s, e)}")
    for s, e, t in SHORT_TOP:
        lines.append(f"Dialogue: 1,{ass_time(s)},{ass_time(e)},TopTitle,,0,0,0,,{t}")
    path.write_text("\n".join(lines), encoding="utf-8")
    print("ass:", path)


def build_short():
    ff = ffmpeg_exe()
    work = SPEED / "work-short"
    work.mkdir(parents=True, exist_ok=True)
    write_short_ass(HERE / "speed-short.ass")
    seg_files = []
    total = 0.0
    for idx, (start, dur, crop_w, crop_x) in enumerate(SHORT_SEGS):
        total += dur
        seg = work / f"s{idx}.mp4"
        crop_h = int(crop_w * 16 / 9)
        vf = f"setpts=PTS-STARTPTS,crop={crop_w}:{crop_h}:{crop_x}:{(720 - crop_h)//2},scale=1080:1920,fps=30"
        vf += ",eq=saturation=1.22:contrast=1.07:brightness=-0.01,vignette=PI/6,format=yuv420p"
        cmd = [ff, "-y", "-ss", str(start), "-i", str(SRC), "-t", str(dur),
               "-filter:v", vf, "-filter:a", "aresample=44100",
               "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
               "-c:a", "aac", "-b:a", "160k", "-pix_fmt", "yuv420p", "-r", "30", str(seg)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stderr[-2500:])
            raise RuntimeError(f"short segment {idx} failed")
        seg_files.append(seg)
        print(f" short seg {idx} ok (crop {crop_w}x{crop_h}@{crop_x})")
    args = [ff, "-y"]
    for s in seg_files:
        args += ["-i", str(s)]
    vnorm = "".join(f"[{i}:v]fps=30,settb=AVTB,setsar=1[v{i}];" for i in range(len(seg_files)))
    vcat = "".join(f"[v{i}]" for i in range(len(seg_files)))
    anorm = "".join(f"[{i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}];" for i in range(len(seg_files)))
    acat = "".join(f"[a{i}]" for i in range(len(seg_files)))
    fc = (vnorm + anorm +
          f"{vcat}concat=n={len(seg_files)}:v=1:a=0[v];"
          f"{acat}concat=n={len(seg_files)}:v=0:a=1[a0];"
          f"[v]subtitles=speed-short.ass[vout];"
          f"[a0]loudnorm=I=-14:TP=-1:LRA=11,afade=t=out:st={max(total - 0.6, 0):.2f}:d=0.6[aout]")
    out = HERE / "speed-married-short.mp4"
    args += ["-filter_complex", fc, "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "4000k", "-bufsize", "8000k",
             "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)]
    r = subprocess.run(args, capture_output=True, text=True, cwd=str(HERE))
    if r.returncode != 0:
        print(r.stderr[-4000:])
        raise RuntimeError("short concat failed")
    print("rendered:", out, f"({out.stat().st_size // 1024} KB) dur~{total:.1f}s")
    return out


# ---------------------------------------------------------------- LONG
ACTS = [
    ("It started with a ball. During his China tour, Speed stopped at a Song Dynasty theme park in Hangzhou, "
     "where performers reenact an ancient matchmaking custom. A woman on a balcony throws an embroidered ball. "
     "Whoever catches it becomes the chosen groom. Speed was just watching the crowd. Then the ball landed in his hands. "
     "Someone shouted, 'You going to marry her?' Speed laughed and said the words that would haunt him: 'I'm getting married.'",
     [6, 24, 42, 47]),
    ("Staff rushed him backstage and dressed him in a red groom's robe and a gold hat. Minutes later he was standing "
     "on the stage, married to a performer he had just met, giving a speech to strangers. Then came the father-in-law "
     "interview. Name? Age? Education? Speed answered honestly: twenty-one. Then the old man laid down the rules of the "
     "house, and asked the only question that mattered: can you obey them all? Speed did not hesitate. 'I can't.' "
     "The whole crowd lost it.",
     [88, 104, 132, 153, 208]),
    ("But the show did not stop. Bow to heaven. Bow to the elders. Bow to the guests. Wedding wine, lifelong "
     "togetherness, tea service, the full ceremony, every step performed flawlessly by a groom who understood "
     "absolutely none of it. Speed smiled, bowed, drank, and played along, convinced he was just part of a tourist "
     "performance. He was right about that part. He was wrong about everything else.",
     [238, 252, 262]),
    ("Because after the photos, someone finally told him the truth in English. This was a real ancient wedding "
     "ceremony, and now, he was her husband. Speed froze. 'I just got married? That's my wife?' Then he screamed it "
     "to the entire park, three times, before asking the only question that mattered to a tourist: "
     "'Do I get a Chinese passport?'",
     [271, 282, 295, 311]),
    ("Relax. Nobody filed any paperwork. The bride was a performer, the wedding was a folk show, and the certificate "
     "was imaginary. Speed played along, begged chat to stop saying congratulations, and walked away a free man, "
     "still wearing the groom's hat. But for one perfect minute, live to millions, Speed really thought he had just "
     "gotten married in China. And honestly? Looking at his face, so did we.",
     [318, 324, 346, 368, 375]),
]
COLD_DUR = 4.0     # scream clip, full audio (file-rel 310)
TITLE_DUR = 2.5    # title card, silent
OUTRO_SRC = 311.0  # scream + passport + why tell me, full audio
OUTRO_DUR = 12.0
END_DUR = 3.0      # end card, silent


async def synth_text(text, out_mp3, rate="+5%"):
    bounds = []
    comm = edge_tts.Communicate(text, VOICE, rate=rate)
    with open(out_mp3, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                bounds.append((chunk["text"], chunk["offset"] / 10_000_000, chunk["duration"] / 10_000_000))
    if not bounds:
        total = probe_dur(out_mp3)
        words = text.split()
        weights = [max(len(w), 2) for w in words]
        tot = sum(weights)
        t = 0.0
        for w, wt in zip(words, weights):
            d = total * wt / tot
            bounds.append((w, t, d))
            t += d
        print(f"fallback proportional timings over {total:.1f}s")
    return bounds


def wide_crop(direction, frames):
    CW, CH, W, H = 1440, 810, 1280, 720
    maxx, maxy = CW - W, CH - H
    if direction == "left":
        return f"crop={W}:{H}:x='({maxx})*(1-n/{frames})':y='{maxy//2}'"
    if direction == "right":
        return f"crop={W}:{H}:x='({maxx})*(n/{frames})':y='{maxy//2}'"
    return f"crop={W}:{H}:x='({maxx})*(n/{frames})':y='({maxy})*(1-n/{frames})'"


def title_card(path, lines):
    img = vgradient((1280, 720), (6, 10, 28), (16, 10, 40))
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle([0, 0, 1280, 14], fill=GOLD)
    y = 200
    for text, size, color in lines:
        d.text((640, y), text, font=font(size), fill=color, anchor="ma", stroke_width=5, stroke_fill=(0, 0, 0))
        y += size + 46
    img.save(path)
    print("card:", path.name)


def write_long_ass(bounds, path, offset):
    lines = [
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1280", "PlayResY: 720", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Karaoke,Arial Black,46,&H00FFFFFF,&H0000E5FF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,4,2,2,40,40,36,1",
        "Style: Quote,Arial Black,58,&H00FFFFFF,&H0000E5FF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,5,2,2,40,40,36,1",
        "", "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    groups, cur = [], []
    for w, off, dur in bounds:
        cur.append((w, off, dur))
        if len(cur) == 3:
            groups.append(cur); cur = []
    if cur:
        groups.append(cur)
    for g in groups:
        start = offset + g[0][1]
        end = offset + g[-1][1] + g[-1][2] - 0.03
        text = "".join("{\\kf%d}%s " % (max(int(d * 100), 4), w) for w, _o, d in g).strip()
        lines.append(f"Dialogue: 0,{ass_time(start)},{ass_time(end)},Karaoke,,0,0,0,,{text}")
    # cold-open + outro original-audio quotes (offset filled by caller via extra events below)
    path.write_text("\n".join(lines), encoding="utf-8")
    print("ass:", path, f"({len(groups)} chunks)")


def build_long():
    ff = ffmpeg_exe()
    work = SPEED / "work-long"
    work.mkdir(parents=True, exist_ok=True)
    full_text = " ".join(a[0] for a in ACTS)
    narr_mp3 = work / "narration-long.mp3"
    bounds = asyncio.run(synth_text(full_text, narr_mp3))
    narr_dur = probe_dur(narr_mp3)
    print(f"narration {narr_dur:.1f}s, words={len(bounds)}")
    offset = COLD_DUR + TITLE_DUR
    write_long_ass(bounds, work / "long.ass", offset)
    # append quote events by rewriting file with extra dialogues
    ass_path = work / "long.ass"
    extra = []
    extra.append(f"Dialogue: 1,{ass_time(0.2)},{ass_time(3.8)},Quote,,0,0,0,,{kf_text('BRO I JUST GOT MARRIED!', 0.2, 3.8)}")
    o0 = offset + narr_dur
    extra.append(f"Dialogue: 1,{ass_time(o0 + 0.3)},{ass_time(o0 + 4.5)},Quote,,0,0,0,,{kf_text('BRO I JUST GOT MARRIED!', o0 + 0.3, o0 + 4.5)}")
    extra.append(f"Dialogue: 1,{ass_time(o0 + 5.0)},{ass_time(o0 + 8.0)},Quote,,0,0,0,,{kf_text('DO I GET A CHINESE PASSPORT?', o0 + 5.0, o0 + 8.0)}")
    extra.append(f"Dialogue: 1,{ass_time(o0 + 8.5)},{ass_time(o0 + 11.8)},Quote,,0,0,0,,{kf_text(chr(39).join(['WHY YOU AIN', 'T TELL ME?']), o0 + 8.5, o0 + 11.8)}")
    ass_path.write_text(ass_path.read_text(encoding="utf-8") + "\n" + "\n".join(extra) + "\n", encoding="utf-8")

    title_card(work / "title.png", [
        ("SPEED GOT MARRIED?!", 92, WHITE),
        ("HE CAUGHT THE BALL. THEN THIS HAPPENED.", 44, GOLD),
    ])
    title_card(work / "end.png", [
        ("HE REALLY THOUGHT HE WAS MARRIED", 62, WHITE),
        ("IT WAS JUST A SHOW", 54, GOLD),
        ("FOLLOW FOR DAILY SPEED MOMENTS", 40, MINT),
    ])

    grade = "eq=saturation=1.18:contrast=1.06:brightness=-0.01,vignette=PI/6,format=yuv420p"
    seg_files = []

    def seg_from_src(idx, start, dur, direction):
        seg = work / f"L{idx}.mp4"
        frames = max(int(dur * 30), 1)
        vf = (f"setpts=PTS-STARTPTS,scale=1440:810:force_original_aspect_ratio=increase,"
              f"crop=1440:810,fps=30,{wide_crop(direction, frames)},{grade}")
        cmd = [ff, "-y", "-ss", str(start), "-i", str(SRC), "-t", f"{dur:.3f}",
               "-filter:v", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
               "-pix_fmt", "yuv420p", "-r", "30", str(seg)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stderr[-2000:])
            raise RuntimeError(f"long segment {idx} failed")
        if seg.stat().st_size < 10000:
            raise RuntimeError(f"long segment {idx} empty (src start {start} beyond source duration?)")
        seg_files.append(seg)
        print(f" long seg {idx} ok (src {start} dur {dur:.1f})")

    def seg_from_img(idx, img, dur):
        seg = work / f"L{idx}.mp4"
        cmd = [ff, "-y", "-loop", "1", "-framerate", "30", "-i", str(img), "-t", f"{dur:.3f}",
               "-filter:v", f"setpts=PTS-STARTPTS,fps=30,{grade}",
               "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
               "-pix_fmt", "yuv420p", "-r", "30", str(seg)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stderr[-2000:])
            raise RuntimeError(f"long card segment {idx} failed")
        seg_files.append(seg)
        print(f" long seg {idx} card ok")

    dirs = ["in", "right", "left", "in"]
    seg_from_src(0, 310, COLD_DUR, "in")                      # cold-open scream (video)
    seg_from_img(1, work / "title.png", TITLE_DUR)           # title card
    idx = 2
    total_chars = sum(len(a[0]) for a in ACTS)
    for act_text, selects in ACTS:
        act_dur = narr_dur * len(act_text) / total_chars
        per = act_dur / len(selects)
        for s in selects:
            seg_from_src(idx, float(s), per, dirs[idx % len(dirs)])
            idx += 1
    seg_from_src(idx, OUTRO_SRC, OUTRO_DUR, "in"); idx += 1  # outro reaction
    seg_from_img(idx, work / "end.png", END_DUR); idx += 1   # end card

    # audio pieces (wav): cold full, silence (title+narr), outro full, silence (end)
    def audio_piece(name, start, dur):
        out = work / name
        cmd = [ff, "-y", "-ss", str(start), "-i", str(SRC), "-t", str(dur),
               "-vn", "-af", "aresample=44100", "-ac", "1", "-c:a", "pcm_s16le", str(out)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"audio piece {name} failed")
        return out

    def silence_piece(name, dur):
        out = work / name
        cmd = [ff, "-y", "-f", "lavfi", "-i", "anullsrc=channel_layout=mono:sample_rate=44100",
               "-t", str(dur), "-c:a", "pcm_s16le", str(out)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"silence piece {name} failed")
        return out

    a_cold = audio_piece("a-cold.wav", 310, COLD_DUR)
    a_sil1 = silence_piece("a-sil1.wav", TITLE_DUR + narr_dur)
    a_outro = audio_piece("a-outro.wav", OUTRO_SRC, OUTRO_DUR)
    a_sil2 = silence_piece("a-sil2.wav", END_DUR)

    args = [ff, "-y"]
    for s in seg_files:
        args += ["-i", str(s)]
    base_idx = len(seg_files)
    for a in [a_cold, a_sil1, a_outro, a_sil2, narr_mp3]:
        args += ["-i", str(a)]
    narr_idx = base_idx + 4
    vnorm = "".join(f"[{i}:v]fps=30,settb=AVTB,setsar=1[v{i}];" for i in range(len(seg_files)))
    vcat = "".join(f"[v{i}]" for i in range(len(seg_files)))
    anorm = "".join(f"[{base_idx + j}:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=mono[ba{j}];" for j in range(4))
    acat = "".join(f"[ba{j}]" for j in range(4))
    delay_ms = int(offset * 1000)
    fc = (vnorm + anorm +
          f"{vcat}concat=n={len(seg_files)}:v=1:a=0,subtitles=long.ass[vout];"
          f"{acat}concat=n=4:v=0:a=1[base];"
          f"[{narr_idx}:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=mono,adelay={delay_ms}[narrd];"
          f"[base][narrd]amix=inputs=2:weights=1 1:normalize=0[mix0];"
          f"[mix0]loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = HERE / "speed-married-long.mp4"
    args += ["-filter_complex", fc, "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "3500k", "-bufsize", "7000k",
             "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)]
    r = subprocess.run(args, capture_output=True, text=True, cwd=str(work))
    if r.returncode != 0:
        print(r.stderr[-4000:])
        raise RuntimeError("long concat failed")
    print("rendered:", out, f"({out.stat().st_size // 1024} KB) narr={narr_dur:.1f}s")
    return out


def main():
    if not SRC.exists():
        raise SystemExit(f"missing source {SRC} (download Hangzhou section first)")
    print("source dur:", probe_dur(SRC))
    mode = sys.argv[1] if len(sys.argv) > 1 else "short"
    if mode == "short":
        build_short()
    elif mode == "long":
        build_long()
    else:
        raise SystemExit("usage: make-speed.py short|long")


if __name__ == "__main__":
    main()
