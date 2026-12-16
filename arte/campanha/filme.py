"""Da raiz, execute python3 arte/campanha/filme.py [prova|x|vertical|teaser]."""

from functools import lru_cache
from pathlib import Path
import sys, subprocess, wave
from math import sin, pi
import numpy as np
from PIL import Image, ImageDraw, ImageFont

out = Path(".previa/campanha")
out.mkdir(parents=True, exist_ok=True)
q = Path(__file__).parent / "quadros"
site = Path("site/img")
fps = 24
scenes = [
    ("CINCO FONTES", "Quem precisa", "de você?", "firmopolis-ao-anoitecer"),
    ("agentes.chat", "Veja quem pede", "sua aprovação.", "z-esperando"),
    ("Maestri", "Um workspace,", "uma sala.", "terminais-maestri"),
    ("Tucano", "Responda em", "particular no Ninho.", "tucano"),
    ("MausBot", "Pergunte direto", "ao seu bot.", "mausbot"),
    ("OpenBot", "Envie uma tarefa", "para a rotina.", "openbot"),
    ("GEMMA 3 4B", "Lia propõe.", "Bento questiona.", "gemma-mapa-0"),
    ("NO MAPA", "Acompanhe", "cada turno.", "gemma-mapa-1"),
    ("ATA DA REUNIÃO", "Revise a síntese.", "Escolha o que salvar.", "gemma-sintese"),
    ("SUA PONTE", "Escolha a IA", "de cada um.", "motores-390"),
    (
        "CÓDIGO ABERTO",
        "Firmópolis",
        "firmopolis.devmaniacs.com.br",
        "firmopolis-ao-anoitecer",
    ),
]
colors = [
    "#ffc54d",
    "#91cfff",
    "#adffa5",
    "#ffce65",
    "#66e6ba",
    "#ffab87",
    "#dab6ff",
    "#ffc54d",
    "#91cfff",
    "#96ffcb",
    "#ffc54d",
]
cream = "#fff6de"
sheet = Image.open(q / "elenco.png").convert("RGBA")


@lru_cache(None)
def font(px, pixel):
    f = ImageFont.truetype(
        "static/fontes/" + ("silkscreen" if pixel else "figtree") + ".ttf", px
    )
    if not pixel:
        f.set_variation_by_axes([820])
    return f


@lru_cache(None)
def shot(i):
    name = scenes[i][3]
    im = Image.open(
        site / (name + ".webp") if i in (0, 1, 2, 3, 10) else q / (name + ".png")
    ).convert("RGB")
    if i == 9:
        im = im.crop((18, 511, 372, 733))
    if i == 2:
        im = im.crop((57, 72, 901, 521))
    if i == 8:
        im = im.crop((0, 0, 644, 805))
    return im


def ease(t):
    return 1 - (1 - min(1, max(0, t))) ** 4


def frame(i, t, d, vertical=False):
    w, h = (720, 1280) if vertical else (1280, 720)
    im = Image.new("RGB", (w, h), "#0b1024")
    draw = ImageDraw.Draw(im)
    u = t / d
    c = colors[i]

    def text(x, y, s, n, color=cream, pixel=False, center=False, limit=None):
        f = font(n, pixel)
        if limit and f.getlength(s) > limit:
            f = font(int(n * limit / f.getlength(s)), pixel)
        draw.text(
            (round(x), round(y)), s, font=f, anchor="mm" if center else "lm", fill=color
        )

    def person(j, x, y, z, a):
        k = int((t + j * 0.15) * 6) % 4 + 4 * a
        b = sheet.crop((k * 32, j * 32, k * 32 + 32, j * 32 + 32)).resize(
            (32 * z, 32 * z), 0
        )
        im.paste(b, (int(x - 16 * z), int(y - 28 * z)), b)

    def picture(img, box, focus, zoom):
        x, y, b, r = box
        sw, sh = img.size
        scale = max((b - x) / sw, (r - y) / sh) * zoom
        dx, dy = (sw - (b - x) / scale) * focus[0], (sh - (r - y) / scale) * focus[1]
        im.paste(
            img.resize(
                (b - x, r - y),
                Image.Resampling.NEAREST,
                box=(
                    max(0, dx),
                    max(0, dy),
                    min(sw, dx + (b - x) / scale),
                    min(sh, dy + (r - y) / scale),
                ),
            ),
            (x, y),
        )

    tag, a, b, _ = scenes[i]
    if i in (0, 10):
        ph = 910 if vertical else 580
        picture(
            shot(i), (0, 0, w, ph), (0.84, 0.51), 1.01 + 0.06 * (u if i == 0 else 1 - u)
        )
        if vertical:
            draw.rectangle((0, 0, w, 345), fill="#0b1024")
        else:
            draw.polygon(
                [(0, 0), (466, 0), (466, 302), (424, 344), (0, 344)], fill="#0b1024"
            )
        tx = 360 if vertical else 52
        text(tx, 85 if vertical else 74, tag, 23, c, True, vertical)
        text(
            tx,
            178 if vertical else 166,
            a,
            79 if i == 10 else 70,
            cream,
            False,
            vertical,
            600 if vertical else 390,
        )
        text(
            tx,
            263 if vertical else 249,
            b,
            32 if i == 10 else 73,
            c,
            False,
            vertical,
            605 if vertical else 378,
        )
        for j, name in enumerate(
            ["agentes.chat", "Maestri", "Tucano", "MausBot", "OpenBot"]
        ):
            x = (j + 0.5) * w / 5
            off = (1 - ease(t * 1.65 - j * 0.15)) * 140
            y = ph + 47 + off - abs(sin(3 * t + j)) * 6
            person(
                j,
                x,
                y,
                6 if vertical else 7,
                int(t > 1.6 and (j + int(t * 2)) % 4 == 0),
            )
            text(
                x, ph + 94, name, 21 if vertical else 28, cream, False, True, w / 5 - 9
            )
        if vertical:
            text(360, 1111, "FIRMÓPOLIS", 27, c, True, True)
    else:
        # A troca de sala segue a batida. A câmera atravessa as plantas sem distorcer os pixels.
        for j in range(19):
            x = (j * 83 + int(t * 13)) % w
            draw.line((x, 0, x - 300, h), fill="#101730", width=2)
        left = 52
        text(left, 98 if vertical else 60, "FIRMÓPOLIS", 22, cream, True)
        text(w - 70, 98 if vertical else 60, "%02d" % i, 22, c, True, True)
        top = 210 if vertical else 211
        x = left - int(105 * (1 - ease(t * 3)))
        text(
            x, top, tag, 58 if i < 6 else 34, c, i >= 6, False, 600 if vertical else 430
        )
        for j, s in enumerate([a, b]):
            text(
                left,
                top + 90 + j * 65 + int(23 * (1 - ease(3 * t - j * 0.25))),
                s,
                60 if vertical else 54,
                cream,
                False,
                False,
                620 if vertical else 447,
            )
        pic = shot(i)
        if i == 7 and u > 0.5:
            pic = Image.open(q / "gemma-mapa-2.png").convert("RGB")
        if i in (1, 2, 3, 6, 7):
            if vertical:
                rect = (0, 513, 720, 980)
            else:
                rect = (532, 132, 1280, 568)
            focus = (0.35 + 0.28 * u, 0.5) if i not in (6, 7) else (0.5, 0.48)
            picture(pic, rect, focus, 1 + 0.07 * u if i != 3 else 1)
        else:
            scale = min(
                (600 if vertical else 684) / pic.width,
                (440 if vertical else 570) / pic.height,
            ) * (1 + 0.035 * u)
            x, y = (360, 715) if vertical else (890, 360)
            sz = (int(pic.width * scale), int(pic.height * scale))
            im.paste(
                pic.resize(sz, Image.Resampling.LANCZOS),
                (x - sz[0] // 2, y - sz[1] // 2),
            )
        if i in (4, 5, 9):
            # Ponteiro de demonstração. Só destaca o campo, sem simular uma confirmação.
            px = x + int(sz[0] * (0.22 + 0.21 * (1 - ease(t * 0.65))))
            py = (
                y
                + int(sz[1] * (0.07 if i != 9 else 0.14))
                + int(38 * (1 - ease(t * 0.7)) + 5 * sin(t * 3))
            )
            draw.polygon(
                [
                    (px + dx, py + dy)
                    for dx, dy in [
                        (0, 0),
                        (2, 40),
                        (13, 31),
                        (21, 47),
                        (29, 43),
                        (21, 27),
                        (37, 26),
                    ]
                ],
                cream,
                "#101020",
                3,
            )
        group = [i - 1] if i < 6 else [5, 6]
        for j, person_id in enumerate(group):
            x = (100 if vertical else 129) + 146 * j + int(55 * ease(t * 0.8))
            y = (1090 if vertical else 577) - int(abs(sin(4 * t + j)) * 6)
            person(
                person_id,
                x,
                y,
                6 if vertical else 8,
                0 if t < 0.7 else 2 if person_id == 6 else 1,
            )
        footer = (
            "Escritório de demonstração"
            if i <= 5
            else (
                "Debate real • pauta de teste"
                if i <= 8
                else "Ollama local ou serviço externo • pode haver custos"
            )
        )
        text(
            left,
            1153 if vertical else 653,
            footer,
            23,
            "#c4cee7",
            False,
            False,
            596 if vertical else 532,
        )
        for j in range(9):
            x = left + j * 37
            draw.rectangle(
                (x, 1196 if vertical else 684, x + 28, 1201 if vertical else 689),
                fill=c if j < i else "#384368",
            )
    # Cortina de pixels escalonada, em oito faixas.
    if t < 0.28 and i != 0:
        for j in range(8):
            end = int(w * (1 - ease((t - j * 0.012) / 0.19)))
            if end > 0:
                draw.rectangle((0, j * h // 8, end, (j + 1) * h // 8), fill="#161e3b")
                draw.rectangle((end, j * h // 8, end + 14, (j + 1) * h // 8), fill=c)
    return im


def music(seconds):
    sr = 44100
    a = np.zeros((seconds * sr, 2))
    rng = np.random.default_rng(73)

    def note(start, dur, n, vol, pan=0, kind="lead"):
        first = int(start * sr)
        t = np.arange(min(int(dur * sr), len(a) - first)) / sr
        f = 440 * 2 ** ((n - 69) / 12)
        wave0 = np.sin(2 * pi * f * t)
        env = np.minimum(1, t * 140) * np.minimum(1, (dur - t) * 45)
        if kind == "kick":
            s = np.sin(2 * pi * (50 * t - 2 * np.exp(-t * 30))) * np.exp(-13 * t)
        elif kind == "hat":
            s = rng.normal(size=len(t)) * np.exp(-48 * t)
        else:
            s = (
                wave0 + 0.23 * np.sin(6 * pi * f * t) + 0.12 * np.sin(4 * pi * f * t)
            ) * np.exp(-t * (5 if kind == "lead" else 1.5))
        a[first : first + len(t)] += (
            vol * (env * s)[:, None] * np.array([1 - pan, 1 + pan])
        )

    for k in range(seconds * 4):
        t = k / 4
        root = [50, 45, 47, 43][k // 10 % 4]
        if k % 2 == 0:
            note(t, 0.31, 0, 0.38, kind="kick")
        if k % 4 == 2:
            note(t, 0.14, 0, 0.18, kind="hat")
        note(t + 0.125, 0.084, 0, 0.057, kind="hat")
        if k % 2 == 0:
            note(t, 0.42, root - 12, 0.21, kind="bass")
        if k % 5 == 0:
            for v in [0, 3 if root == 47 else 4, 7, 14]:
                note(t, 0.86, root + v, 0.05, (v - 6) / 18, "pad")
        if seconds == 55 and 30 <= t < 40 and k % 4:
            continue
        if k % 10 not in [3, 7, 9]:
            n = root + [12, 19, 24, 19, 21, 19, 14, 12, 19, 12][k % 10]
            note(t, 0.34, n, 0.112, 0.28 * sin(k))
            note(t + 0.375, 0.24, n, 0.023, -0.45)
        if k % 20 == 0:
            for j in range(3):
                note(t + j * 0.06, 0.24, 74 + [0, 7, 12][j], 0.11)
    a = np.tanh(1.6 * a) * 0.9
    a[-sr:] *= np.linspace(1, 0, sr)[:, None]
    path = out / f"{seconds}.wav"
    with wave.open(str(path), "wb") as stream:
        stream.setparams((2, 2, sr, 0, "NONE", "NONE"))
        stream.writeframes((a * 32767).astype("<i2").tobytes())
    return path


def render(mode):
    v = mode == "vertical"
    cuts = (
        [(0, 3), (1, 1.5), (2, 1.5), (3, 1.5), (4, 1.5), (5, 1.5), (6, 2), (10, 2.5)]
        if mode == "teaser"
        else [(i, 5) for i in range(11)]
    )
    wav = music(int(sum(d for _, d in cuts)))
    cmd = [
        "ffmpeg",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pixel_format",
        "rgb24",
        "-video_size",
        "720x1280" if v else "1280x720",
        "-framerate",
        str(fps),
        "-i",
        "-",
        "-i",
        str(wav),
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-preset",
        "veryfast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        str(out / f"firmopolis-{mode}.mp4"),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i, d in cuts:
        for j in range(round(fps * d)):
            proc.stdin.write(frame(i, j / fps, d, v).tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("ffmpeg")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "prova"
    if mode == "prova":
        for i in range(11):
            for v in [0, 1]:
                frame(i, 2.25, 5, v).save(out / f"c{v}-{i:02d}.png")
    elif mode in ("x", "vertical", "teaser"):
        render(mode)
    else:
        raise ValueError(mode)
