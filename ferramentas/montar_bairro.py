"""Monta a folha do Bairro (a vista de frente da página Mundo): static/mundo/bairro.png + bairro.json.

As peças vêm do PixelLab (arte/pixellab/bairro, geradas com arte/pixellab/fachada/gerar.py): cada PNG é recortado
no conteúdo e posto lado a lado. O json diz onde cada uma ficou: {"nome": [x, y, w, h]}.
Capricho F5: o chalé do escritório ganha três versões regionais (litoral, sertão e serra, ver static/regiao.js),
derivadas aqui do escritorio.png por troca de paleta e retoque procedural (sem PixelLab), e três plantas da região
(coqueiro, mandacaru e araucária) desenhadas pixel a pixel. Tudo sai igual a cada rodada (test_bairro_regioes.py).
Uso: python3 ferramentas/montar_bairro.py
"""
import json
import os
from PIL import Image

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ORIGEM, SAIDA = os.path.join(RAIZ, "arte", "pixellab", "bairro"), os.path.join(RAIZ, "static", "mundo")
# o cachorro e o banco saem grandes perto da gente (12x18 px): metade, sem suavizar
MEIA = {"cachorro", "banco"}
PECAS = ["escritorio", "vizinho_cafe", "vizinho_casa", "arvore1", "arvore2", "poste", "banco", "carro", "cachorro"]
REGIOES = ["litoral", "sertao", "serra"]
PLANTAS = ["coqueiro", "mandacaru", "araucaria"]


def _rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


# as cores do escritorio.png por papel: parede de cima, parede de baixo, frisos, base, sombras e os toldos
CIMA = {"#f2d6a2": 0, "#f3d29d": 1, "#ecbd81": 2}
SOMBRA = ("#8e5e66", "#93636a", "#875b63")
BAIXO = {"#e9b178": 0, "#ce8d61": 1}
BASE = {"#9f5f49": 0, "#804140": 1, "#753d3c": 1, "#854945": 2}
TOLDO = {"#45b1a5": 0, "#43aca2": 0, "#216669": 1, "#205e63": 1, "#1d323e": 2, "#1d2e38": 2, "#192335": 2}
TOLDO_LINHAS = set(range(21, 25)) | set(range(45, 52))   # as linhas dos dois toldos (o vidro, mais abaixo, fica)
TETO = 13   # a primeira linha da cornija; acima dela, o jardim do terraço
PALETAS = {
    # casario colorido: rosa em cima, amarelo embaixo e toldos azuis
    "litoral": {"cima": ("#f4a6ae", "#f6b0b6", "#e8949e"), "sombra": "#b5707c", "baixo": ("#f4d06a", "#d8ac46"),
                "base": ("#c0583e", "#8c3a2c", "#9a4a35"), "toldo": ("#3f7fc4", "#2c5e9a", "#1c3557")},
    # casa caiada: branco em cima, barra de ocre embaixo e toldos de telha de barro; sem o jardim no terraço
    "sertao": {"cima": ("#f3efe4", "#ece6d6", "#dcd3bd"), "sombra": "#b3a58c", "baixo": ("#d98d52", "#b76c38"),
               "base": ("#7c4528", "#5e321e", "#6a3a22"), "toldo": ("#d0773f", "#a3532a", "#5d2d17")},
    # enxaimel: creme com vigas escuras em cima, pedra embaixo, toldos verde-musgo e telhado de duas águas
    "serra": {"cima": ("#f1e6cc", "#ebdfc2", "#dccca8"), "sombra": "#a8906a", "baixo": ("#a39e94", "#6f6a62"),
              "base": ("#5f5a52", "#4a463f", "#4a463f"), "toldo": ("#4f7a46", "#365a31", "#1e351c")},
}
ALTO_TELHADO = 14   # linhas a mais em cima, para o telhado da serra


def chale(base, regiao):
    """O chalé do escritório na versão da região: troca de paleta por papel e o retoque de cada uma."""
    pal = PALETAS[regiao]
    im = base.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            h = "#%02x%02x%02x" % (r, g, b)
            novo = None
            if y < TETO:
                novo = None if regiao == "litoral" else (0, 0, 0, 0)   # o jardim do terraço só fica no litoral
                if novo:
                    px[x, y] = novo
                continue
            if h in CIMA:
                novo = pal["cima"][CIMA[h]]
            elif h in SOMBRA:
                novo = pal["sombra"]
            elif h in BAIXO:
                novo = pal["baixo"][BAIXO[h]]
            elif h in BASE:
                novo = pal["base"][BASE[h]]
            elif h in TOLDO and y in TOLDO_LINHAS:
                novo = pal["toldo"][TOLDO[h]]
            if novo:
                px[x, y] = _rgb(novo) + (255,)
    if regiao == "serra":
        im = _serra(im, pal)
    elif regiao == "sertao":
        _sertao(im, pal)
    return im


def _sertao(im, pal):
    """Platibanda com a cimalha em degrau (o frontão das casas do interior) no lugar do jardim."""
    px = im.load()
    claro, escuro = _rgb(pal["cima"][0]) + (255,), _rgb(pal["cima"][2]) + (255,)
    friso = _rgb(pal["baixo"][1]) + (255,)
    x0, x1 = 21, 74   # a largura da cornija (linha 13)
    for y, (a, b) in zip(range(TETO - 6, TETO), [(40, 55), (36, 59), (36, 59), (21, 74), (21, 74), (21, 74)]):
        for x in range(a, b + 1):
            px[x, y] = escuro if x in (a, b) or y == TETO - 6 else claro
    for x in range(36, 60):
        px[x, TETO - 4] = friso
    for x in range(x0, x1 + 1):
        px[x, TETO - 3] = friso


def _serra(im, pal):
    """Enxaimel na parede de cima, pedra na de baixo e um telhado de duas águas com óculo."""
    import random
    sorte = random.Random(7)
    px = im.load()
    viga = (90, 58, 36, 255)
    # vigas: as horizontais em cima e embaixo da parede, os esteios nas pontas e no meio, mãos-francesas no vão do meio
    for x in range(22, 74):
        px[x, 18] = viga
        px[x, 41] = viga
    for y in range(18, 42):
        for x in (22, 48, 73):
            px[x, y] = viga
    for y in range(19, 41):   # as diagonais dos vãos das pontas, espelhadas
        k = (y - 19) * 4 // 21
        px[23 + k, y] = viga
        px[72 - k, y] = viga
    # pedra na parede de baixo: blocos de 6x3 com a junta escura, em tons sorteados (sorteio fixo)
    pedra = [_rgb(c) + (255,) for c in ("#a39e94", "#9a958b", "#aca79d", "#938e84")]
    junta = _rgb(pal["baixo"][1]) + (255,)
    alvo = _rgb(pal["baixo"][0]) + (255,)
    for y in range(44, 69):
        for x in range(im.width):
            if px[x, y] != alvo:
                continue
            fiada = (y - 44) // 4
            if (y - 44) % 4 == 3 or (x + 3 * (fiada % 2)) % 7 == 0:
                px[x, y] = junta
            else:
                sorte.seed(fiada * 100 + (x + 3 * (fiada % 2)) // 7)
                px[x, y] = pedra[sorte.randrange(len(pedra))]
    # o telhado: o desenho cresce ALTO_TELHADO linhas para cima
    novo = Image.new("RGBA", (im.width, im.height + ALTO_TELHADO), (0, 0, 0, 0))
    novo.paste(im, (0, ALTO_TELHADO))
    px = novo.load()
    telha, sulco, beiral, borda = (122, 58, 46, 255), (90, 40, 32, 255), (58, 36, 24, 255), (150, 78, 60, 255)
    base_y, x0, x1 = TETO + ALTO_TELHADO, 17, 78
    meio, topo = (x0 + x1) / 2, base_y - 26
    for y in range(topo, base_y + 1):
        meia = (y - topo) / (base_y - topo) * (x1 - x0) / 2
        a, b = round(meio - meia), round(meio + meia)
        for x in range(a, b + 1):
            if x in (a, b) or y == base_y:
                px[x, y] = beiral
            elif (y - topo) % 3 == 0:
                px[x, y] = sulco
            elif x == a + 1:
                px[x, y] = borda
            else:
                px[x, y] = telha
    # o óculo do sótão, no meio da empena
    for y in range(base_y - 11, base_y - 4):
        for x in range(round(meio) - 4, round(meio) + 4):
            borda_oc = y in (base_y - 11, base_y - 5) or x in (round(meio) - 4, round(meio) + 3)
            px[x, y] = _rgb(pal["cima"][0]) + (255,) if borda_oc else (29, 50, 62, 255)
    px[round(meio), base_y - 8] = (69, 177, 165, 255)
    return novo


def _pintar(im, pontos, cor):
    px = im.load()
    for x, y in pontos:
        if 0 <= x < im.width and 0 <= y < im.height:
            px[x, y] = cor


def planta(nome):
    """As plantas da região, do tamanho das árvores da arte (uns 36x58), com contorno escuro como as do PixelLab."""
    if nome == "coqueiro":
        im = Image.new("RGBA", (34, 58), (0, 0, 0, 0))
        tronco, anel, sombra = (138, 98, 56, 255), (107, 74, 42, 255), (84, 58, 34, 255)
        for y in range(18, 58):   # o tronco sobe curvado para a direita
            x = 13 + round(((57 - y) / 39) ** 2 * 6)
            _pintar(im, [(x, y)], sombra)
            _pintar(im, [(x + 1, y), (x + 2, y)], anel if y % 3 == 0 else tronco)
            _pintar(im, [(x + 3, y)], sombra)
        cx, cy = 20, 17
        escuro, claro = (47, 107, 46, 255), (116, 180, 76, 255)
        for ang, comp in ((-165, 15), (-130, 12), (-95, 9), (-55, 12), (-15, 15), (160, 13), (20, 13)):
            import math
            a = math.radians(ang)
            for t in range(comp):
                x = round(cx + math.cos(a) * t)
                y = round(cy + math.sin(a) * t + 0.035 * t * t)
                _pintar(im, [(x, y + 1)], escuro)
                _pintar(im, [(x, y)], claro if t % 3 else escuro)
                if t > 2 and t % 2 == 0:
                    _pintar(im, [(x, y + 2)], escuro)   # os folíolos pendurados
        _pintar(im, [(18, 18), (19, 18), (18, 19), (19, 19), (21, 19), (22, 19), (21, 20), (22, 20)], (92, 62, 32, 255))
        return im
    if nome == "mandacaru":
        im = Image.new("RGBA", (26, 46), (0, 0, 0, 0))
        borda, corpo, gomo, espinho = (36, 69, 31, 255), (79, 143, 58, 255), (124, 192, 79, 255), (232, 226, 192, 255)

        def coluna(x0, y0, y1, larg):
            for y in range(y0, y1 + 1):
                for x in range(x0, x0 + larg):
                    topo = y == y0 and x in (x0, x0 + larg - 1)
                    if topo:
                        continue
                    lado = x in (x0, x0 + larg - 1) or y == y0
                    _pintar(im, [(x, y)], borda if lado else (gomo if (x - x0) % 2 else corpo))
                if y % 6 == 1:
                    _pintar(im, [(x0 - 1, y) if y % 12 == 1 else (x0 + larg, y)], espinho)
        coluna(10, 4, 42, 6)          # o tronco
        coluna(3, 14, 30, 5)          # o braço da esquerda: sobe e se liga embaixo
        coluna(18, 9, 26, 5)          # o da direita
        for x in range(7, 11):
            _pintar(im, [(x, 28), (x, 29), (x, 30)], corpo)
            _pintar(im, [(x, 31)], borda)
        for x in range(16, 19):
            _pintar(im, [(x, 24), (x, 25), (x, 26)], corpo)
            _pintar(im, [(x, 27)], borda)
        _pintar(im, [(12, 2), (13, 2), (12, 3), (13, 3), (20, 7), (21, 7)], (244, 241, 230, 255))   # as flores brancas
        for x in range(6, 22):   # o montinho de terra
            _pintar(im, [(x, 43), (x, 44)], (160, 119, 74, 255))
        for x in range(8, 20):
            _pintar(im, [(x, 45)], (128, 92, 56, 255))
        return im
    if nome == "araucaria":
        im = Image.new("RGBA", (40, 60), (0, 0, 0, 0))
        tronco, sombra = (107, 74, 50, 255), (76, 52, 36, 255)
        for y in range(8, 60):
            _pintar(im, [(19, y), (20, y)], tronco)
            _pintar(im, [(21, y)], sombra)
        escuro, medio, claro = (31, 74, 44, 255), (47, 107, 58, 255), (79, 143, 74, 255)
        # a copa em taça: andares de galhos, o mais largo em cima, grossos no meio e com as pontas viradas para cima
        for y0, meia in ((6, 19), (13, 15), (20, 11), (26, 6)):
            for dx in range(-meia, meia + 1):
                x, d = 20 + dx, abs(dx)
                sobe = 2 if d >= meia - 1 else 1 if d >= meia - 4 else 0
                grosso = 4 if d < meia - 5 else 3
                y = y0 - sobe
                _pintar(im, [(x, y + grosso - 1)], escuro)
                for k in range(1, grosso - 1):
                    _pintar(im, [(x, y + k)], medio)
                _pintar(im, [(x, y)], claro if (dx + y0) % 3 else medio)
        return im
    raise ValueError(nome)


def montar():
    """A folha e o mapa das peças, sem gravar (o teste compara com o que está no repositório)."""
    imgs = []
    for n in PECAS:
        im = Image.open(os.path.join(ORIGEM, n + ".png")).convert("RGBA")
        im = im.crop(im.getbbox())
        if n in MEIA: im = im.resize((im.width // 2, im.height // 2), Image.NEAREST)
        imgs.append((n, im))
    base = Image.open(os.path.join(ORIGEM, "escritorio.png")).convert("RGBA")
    for r in REGIOES:
        im = chale(base, r)
        imgs.append(("escritorio_" + r, im.crop(im.getbbox())))
    for n in PLANTAS:
        im = planta(n)
        imgs.append((n, im.crop(im.getbbox())))
    folha = Image.new("RGBA", (sum(im.width + 1 for _, im in imgs), max(im.height for _, im in imgs)), (0, 0, 0, 0))
    mapa, x = {}, 0
    for n, im in imgs:
        folha.paste(im, (x, 0)); mapa[n] = [x, 0, im.width, im.height]; x += im.width + 1
    return folha, mapa


def main():
    folha, mapa = montar()
    folha.save(os.path.join(SAIDA, "bairro.png"), optimize=True)
    with open(os.path.join(SAIDA, "bairro.json"), "w") as f:
        json.dump(mapa, f, separators=(",", ":"))
    print(mapa)


if __name__ == "__main__":
    main()
