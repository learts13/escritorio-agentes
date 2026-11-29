"""Desenha as peças das festas da fase 3 (arte/festas/<nome>.png) pixel a pixel, em 1x, e salva a fonte .aseprite.

Cada peça é feita de primitivas (retângulos, elipses, pontos) nas cores da festa (festas.js) mais as fixas do
mundo_festa.js, com o contorno #231c2b por fora, como as peças do atlas. Depois, a CLI do Aseprite abre o PNG, grava o
.aseprite e exporta de novo o PNG (o arquivo que o montar_mundo.py lê).

Uso: python3 arte/festas/desenhar.py [nome ...]   (sem nomes, todas)
"""
import os
import subprocess
import sys

from PIL import Image

PASTA = os.path.dirname(os.path.abspath(__file__))
ASEPRITE = os.environ.get("ASEPRITE", "aseprite")
K = "#231c2b"   # o contorno das peças


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


class Tela:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = [[None] * w for _ in range(h)]

    def p(self, x, y, cor):
        if 0 <= x < self.w and 0 <= y < self.h and cor:
            self.px[y][x] = cor

    def ret(self, x0, y0, x1, y1, cor):   # inclusivo
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.p(x, y, cor)

    def elipse(self, cx, cy, rx, ry, cor):
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0:
                    self.p(x, y, cor)

    def linhas(self, x0, y0, linhas, cores):   # um desenho em texto: cada letra uma cor de `cores`, "." vazio
        for j, l in enumerate(linhas):
            for i, ch in enumerate(l):
                if ch != ".":
                    self.p(x0 + i, y0 + j, cores[ch])

    def contorno(self, cor=K):   # o contorno por fora, nas 4 direções, só onde é vazio
        borda = [(x, y) for y in range(self.h) for x in range(self.w) if self.px[y][x] is None and any(
            0 <= x + dx < self.w and 0 <= y + dy < self.h and self.px[y + dy][x + dx] not in (None, cor)
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        for x, y in borda:
            self.px[y][x] = cor

    def imagem(self):
        im = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        for y in range(self.h):
            for x in range(self.w):
                if self.px[y][x]:
                    im.putpixel((x, y), rgb(self.px[y][x]))
        return im


def flor(t, x, y, cor, sombra, miolo):   # uma rosa de 3x3 vista de cima, com o miolo e a sombra embaixo à direita
    t.p(x, y - 1, cor); t.p(x - 1, y, cor); t.p(x + 1, y, sombra); t.p(x, y + 1, sombra); t.p(x, y, miolo)


# Iemanjá (R-d): o balaio de palha cheio de flores brancas e azuis, com as fitas brancas e azuis caindo pelos lados.
# Sem figura da orixá.
def balaio_iemanja():
    t = Tela(22, 16)
    W, Ws, b, bs, n = "#f8fafc", "#cbd5e1", "#7dd3fc", "#38a3d6", "#1e3a8a"
    palha, palha2, palha3, verde, verde2, y = "#e0b066", "#b9853f", "#7a4a24", "#2f8f46", "#1d5e30", "#facc15"
    # o monte de flores, em cúpula sobre a borda: folhas por baixo e as rosas brancas e azuis por cima
    t.elipse(10.5, 7, 8.6, 5.6, verde2)
    t.elipse(10.5, 7, 7.6, 4.8, verde)
    flores = [(4, 7, W), (7, 6, b), (10, 6, W), (13, 6, b), (16, 7, W), (6, 4, W), (9, 3, b), (12, 3, W), (15, 4, W),
              (11, 5, W), (8, 5, W), (14, 5, b), (18, 8, b), (2, 8, W), (10, 1, W), (12, 1, b)]
    for x, yy, c in flores:
        flor(t, x, yy, c, Ws if c == W else bs, y if c == W else n)
    # o corpo do balaio: uma tigela larga, a trama em xadrez e a borda grossa
    for j, (a, z) in enumerate([(2, 19), (2, 19), (3, 18), (3, 18), (4, 17), (5, 16), (7, 14)]):
        for x in range(a, z + 1):
            t.p(x, 9 + j, palha if (x + j) % 2 else palha2)
        t.p(z, 9 + j, palha3); t.p(z - 1, 9 + j, palha2); t.p(a, 9 + j, palha2)
    t.ret(1, 8, 20, 8, palha3); t.ret(2, 8, 18, 8, palha2); t.ret(3, 8, 15, 8, palha)   # a borda, com o brilho
    # as fitas brancas e azuis, presas na borda e caindo pelos lados
    for x, c, comp, lado in [(1, W, 6, -1), (2, n, 5, -1), (20, b, 6, 1), (19, W, 5, 1)]:
        for j in range(comp):
            t.p(x + (lado if (j // 2) % 2 else 0), 9 + j, c)
    t.contorno()
    return t


# Círio de Nazaré (R-d): a berlinda dourada com o vidro, a silhueta do manto dentro (sem rosto), a coroa no alto e as
# flores brancas e amarelas na base, sobre o andor de madeira.
def berlinda():
    t = Tela(20, 28)
    W, Ws, azul, azul2, ouro, ouro2, ouro3 = "#f8fafc", "#cbd5e1", "#1e40af", "#16307e", "#facc15", "#d69e0b", "#9a6a07"
    vidro, vidro2, madeira, madeira2, verde = "#bfdbfe", "#93c5fd", "#7a4a24", "#5a3418", "#2f8f46"
    # a coroa e a cruz no alto
    t.linhas(7, 0, ["..a..", ".aaa.", "..a..", "a.a.a", "abbba"], {"a": ouro, "b": ouro2})
    # a cúpula azul com o friso dourado
    t.elipse(9.5, 8, 6.5, 3.2, azul)
    t.ret(3, 8, 16, 8, azul2)
    for x in range(4, 16, 3):
        t.p(x, 7, ouro); t.p(x + 1, 6, ouro2)
    t.ret(2, 9, 17, 9, ouro); t.ret(2, 10, 17, 10, ouro3)
    # a caixa de vidro com os montantes dourados
    t.ret(3, 11, 16, 20, vidro)
    for x in (3, 4, 15, 16):
        t.ret(x, 11, x, 20, ouro if x in (3, 15) else ouro2)
    for yy in range(12, 20, 3):
        t.p(5, yy, W); t.p(6, yy + 1, vidro2)   # o reflexo no vidro
    # a silhueta do manto: o véu branco por cima e o manto azul em sino, sem rosto
    t.linhas(6, 11, ["...ww...", "..wwww..", "..wsws..", ".wbbbbw.", ".bbbbbb.", ".bbcbbb.", "bbbbbbbb", "bbbcbbbb", "bbbbbbbb"],
             {"w": W, "s": Ws, "b": azul, "c": ouro})
    # a base dourada com as flores e o andor de madeira
    t.ret(1, 21, 18, 22, ouro); t.ret(1, 22, 18, 22, ouro3)
    for x in range(2, 18, 3):
        flor(t, x, 24, W if x % 2 == 0 else ouro, Ws if x % 2 == 0 else ouro3, ouro if x % 2 == 0 else W)
        t.p(x + 1, 24, verde)
    t.ret(0, 26, 19, 27, madeira2); t.ret(0, 26, 19, 26, madeira)
    t.contorno()
    return t


# Día de Muertos (R-d): o altar em três degraus com a toalha roxa e as guirlandas de cempasúchil, o papel picado no
# alto, velas, pan de muerto e porta-retratos sem rosto. Nada de caveira.
def altar_muertos():
    t = Tela(28, 24)
    lar, lar2, roxo, roxo2, ama, rosa = "#f97316", "#c2410c", "#a855f7", "#7e3fc0", "#facc15", "#ec4899"
    W, Ws, pao, pao2, pao3, madeira, cinza, cinza2 = "#f8fafc", "#cbd5e1", "#d98a3d", "#9a5a22", "#f2b36a", "#7a4a24", "#94a3b8", "#64748b"

    def vela(x, base, alta):
        t.ret(x, base - alta + 1, x, base, W); t.p(x, base - alta, ama); t.p(x, base - alta - 1, lar)

    def retrato(x0, y0):   # a moldura dourada com o retrato sem rosto (só o fundo e o ombro)
        t.ret(x0, y0, x0 + 3, y0 + 4, ama); t.ret(x0 + 1, y0 + 1, x0 + 2, y0 + 3, cinza); t.ret(x0 + 1, y0 + 3, x0 + 2, y0 + 3, cinza2)

    def pan(x, base):   # o pan de muerto: o pão redondo com o brilho em cima
        t.ret(x, base - 1, x + 2, base, pao); t.p(x + 1, base - 2, pao); t.p(x + 1, base - 1, pao3); t.ret(x, base, x + 2, base, pao2)

    # os postes e o cordão do papel picado
    for x in (1, 26):
        t.ret(x, 2, x, 22, madeira)
    for x in range(2, 26):
        t.p(x, 2 + (1 if 5 <= x <= 22 else 0), "#4b4453")
    for i, x in enumerate(range(3, 24, 4)):
        c = [lar, roxo, rosa, ama, lar, roxo][i]
        yy = 3 + (1 if 5 <= x <= 22 else 0)
        t.ret(x, yy, x + 2, yy + 2, c); t.p(x + 1, yy + 3, c)
    # os degraus com a toalha roxa, a barra rosa e a guirlanda de cempasúchil na frente
    for (x0, x1, y0, y1) in [(8, 19, 12, 14), (4, 23, 15, 18), (2, 25, 19, 23)]:
        t.ret(x0, y0, x1, y1, roxo)
        t.ret(x1, y0, x1, y1, roxo2)
        t.ret(x0, y1, x1, y1, rosa)
        for x in range(x0, x1 + 1):
            t.p(x, y0, lar if x % 2 else ama)
            if x % 3 == 0:
                t.p(x, y0 + 1, lar2)
    # degrau de cima: dois porta-retratos e a vela no meio
    retrato(9, 7); retrato(15, 7); vela(13, 11, 4); vela(14, 11, 3)
    # degrau do meio: o pan de muerto e uma vela de cada lado
    pan(4, 14); vela(7, 14, 3); vela(20, 14, 3); pan(21, 14)
    # degrau de baixo: as velas altas
    vela(3, 18, 4); vela(24, 18, 4)
    t.contorno()
    return t


# Hanami: a cerejeira em flor, a copa rosa em cachos, o tronco escuro e as pétalas no chão.
def sakura():
    t = Tela(28, 30)
    rosa, rosa2, rosa3, claro, tronco, tronco2, grama, grama2 = "#f9a8d4", "#e879b9", "#be4b8f", "#fce7f3", "#5a3418", "#3b2210", "#a7f3d0", "#5fbf8f"
    # o chão com as pétalas
    t.elipse(14, 27.5, 10, 2, grama2); t.elipse(13.5, 27, 8.5, 1.4, grama)
    for x, yy in [(6, 27), (10, 28), (17, 27), (21, 28), (13, 26)]:
        t.p(x, yy, rosa)
    # o tronco e os galhos
    t.ret(12, 16, 15, 27, tronco); t.ret(15, 17, 15, 27, tronco2); t.ret(11, 26, 16, 27, tronco)
    for i in range(5):
        t.p(11 - i, 15 - i, tronco); t.p(16 + i, 15 - i, tronco); t.p(12 - i, 15 - i, tronco2)
    t.ret(13, 10, 14, 16, tronco)
    # a copa: cachos de flores, a sombra embaixo e o brilho em cima
    for cx, cy, rx, ry in [(7, 10, 6, 5), (20, 10, 6.5, 5), (13.5, 6, 8, 5.5), (5, 5, 4, 3.5), (22, 5, 4.5, 3.5), (13.5, 12, 7, 3.5)]:
        t.elipse(cx, cy + 1, rx, ry, rosa3)
    for cx, cy, rx, ry in [(7, 10, 6, 4.5), (20, 10, 6.5, 4.5), (13.5, 6, 8, 5), (5, 5, 4, 3), (22, 5, 4.5, 3), (13.5, 11, 7, 3)]:
        t.elipse(cx, cy, rx, ry, rosa)
    for cx, cy, rx, ry in [(6, 8, 3, 2), (12, 3, 4, 2), (19, 7, 3, 2), (4, 3, 1.5, 1), (21, 3, 2, 1)]:
        t.elipse(cx, cy, rx, ry, claro)
    for x, yy in [(9, 6), (16, 9), (3, 9), (24, 10), (11, 12), (18, 12), (14, 4)]:
        t.p(x, yy, rosa2)
    t.contorno()
    return t


# Os bois de Parintins, em pé de igualdade: o mesmo desenho recolorido. O boi-bumbá de fantasia, com a saia que cobre o
# brincante (os pés aparecem embaixo); o Garantido é branco com o coração vermelho na testa, o Caprichoso é preto com a
# estrela azul.
def boi_parintins(corpo, corpo2, brilho, marca, saia, saia2, forma):
    t = Tela(16, 14)
    chifre, k2 = "#f8fafc", "#3b3346"
    # o corpo, com o brilho no lombo, e a saia com a barra
    t.elipse(9.5, 6.5, 5.5, 3, corpo); t.ret(5, 8, 14, 8, corpo2); t.ret(7, 4, 13, 4, brilho)
    t.ret(4, 9, 15, 10, saia); t.ret(4, 11, 15, 11, saia2)
    for x in range(5, 16, 2):
        t.p(x, 10, chifre)   # as miçangas da barra
    t.ret(7, 12, 7, 13, k2); t.ret(12, 12, 12, 13, k2)   # os pés do brincante
    t.p(15, 5, corpo2); t.p(15, 4, corpo)   # o rabo
    # a cabeça grande, o focinho e os chifres; o coração ou a estrela ocupa a testa
    t.ret(0, 2, 5, 7, corpo); t.ret(0, 6, 2, 7, corpo2); t.ret(1, 2, 4, 2, brilho)
    t.p(0, 1, chifre); t.p(0, 0, chifre); t.p(5, 1, chifre); t.p(5, 0, chifre)
    t.linhas(1, 2, forma, {"m": marca})
    t.contorno()
    return t


def boi_garantido():
    return boi_parintins("#f8fafc", "#cbd5e1", "#ffffff", "#dc2626", "#dc2626", "#991b1b", ["mm.mm", "mmmmm", ".mmm.", "..m.."])


def boi_caprichoso():
    return boi_parintins("#2b2540", "#18141f", "#4b4453", "#3b82f6", "#1d4ed8", "#1e3a8a", ["..m..", "mmmmm", ".mmm.", "m...m"])


# O bumba-meu-boi do Maranhão: o boi de veludo preto bordado de miçangas coloridas, as fitas nos chifres e a saia
# colorida com a barra franjada.
def boi_bumba():
    t = Tela(24, 20)
    preto, preto2, ver, ama, verde, azul, W = "#1f1b2b", "#111019", "#dc2626", "#facc15", "#16a34a", "#1d4ed8", "#f8fafc"
    cores = [ver, ama, verde, azul]
    # o corpo bordado
    t.elipse(14, 9, 8.5, 4.5, preto); t.ret(7, 10, 22, 12, preto2)
    for i, (x, yy) in enumerate([(9, 7), (12, 6), (15, 6), (18, 7), (11, 9), (14, 9), (17, 9), (20, 9), (13, 11), (16, 11), (19, 11), (10, 11)]):
        t.p(x, yy, cores[i % 4])
    t.ret(10, 8, 19, 8, ama)   # a faixa bordada
    # a saia colorida e a franja
    for x in range(6, 24):
        t.ret(x, 13, x, 15, cores[(x // 3) % 4])
        t.p(x, 16, cores[(x // 3 + 1) % 4] if x % 2 else None)
    t.ret(10, 17, 10, 19, "#3b3346"); t.ret(18, 17, 18, 19, "#3b3346")   # os pés do brincante
    t.p(23, 8, preto); t.p(23, 9, ver)   # o rabo com a fita
    # a cabeça, os chifres com as fitas
    t.ret(1, 5, 7, 11, preto); t.ret(1, 9, 3, 11, preto2); t.p(5, 7, W); t.p(2, 10, ver)
    t.p(4, 6, ama); t.p(3, 5, ama)   # a estrela bordada na testa
    t.p(0, 4, W); t.p(1, 3, W); t.p(7, 4, W); t.p(8, 3, W)
    for j, c in enumerate(cores):   # as fitas que descem do chifre de trás
        t.p(8, 4 + j, c); t.p(9, 5 + j, cores[(j + 1) % 4])
    t.contorno()
    return t


# Oktoberfest: o barril de madeira deitado no cavalete, com as cintas, a torneira e a caneca de chope ao lado.
def barril():
    t = Tela(22, 20)
    mad, mad2, mad3, cinta, cinta2, azul, W, ama, ama2 = "#b9773a", "#8a5226", "#e0a060", "#94a3b8", "#64748b", "#1d4ed8", "#f8fafc", "#facc15", "#d69e0b"
    # o cavalete
    for x in (3, 13):
        t.ret(x, 14, x + 1, 18, mad2)
    t.ret(2, 15, 15, 15, mad2)
    # o barril deitado: as aduelas, as cintas e o tampo da frente com a torneira
    t.elipse(9, 9, 7.5, 5.5, mad); t.ret(2, 9, 16, 13, mad2); t.elipse(9, 8, 7, 4.5, mad)
    for yy in (5, 8, 11):
        t.ret(3, yy, 15, yy, mad3 if yy == 5 else mad2)
    for x in (5, 13):
        t.ret(x, 4, x, 14, cinta); t.p(x, 14, cinta2)
    t.elipse(2.5, 9, 2, 4.5, mad3); t.p(2, 9, mad2); t.ret(0, 10, 1, 10, cinta); t.p(0, 11, cinta2)
    # as cores da Baviera numa fita no barril
    for x in range(7, 12):
        t.p(x, 6, azul if x % 2 else W); t.p(x, 7, W if x % 2 else azul)
    # a caneca de chope com a espuma
    t.ret(17, 13, 20, 18, ama); t.ret(20, 13, 20, 18, ama2); t.ret(17, 12, 20, 12, W); t.p(18, 11, W); t.p(19, 11, W)
    t.ret(21, 14, 21, 16, "#cbd5e1"); t.p(18, 14, "#fde68a")
    t.contorno()
    return t


# Festa da Uva: o cacho grande de uva roxa com a folha e a gavinha, sobre o caixote de madeira.
def uva():
    t = Tela(20, 20)
    roxo, roxo2, roxo3, verde, verde2, ama, mad, mad2 = "#7e22ce", "#581c87", "#a855f7", "#16a34a", "#166534", "#facc15", "#b9773a", "#8a5226"
    # o caixote
    t.ret(1, 14, 18, 19, mad); t.ret(1, 16, 18, 16, mad2); t.ret(1, 19, 18, 19, mad2); t.ret(17, 14, 18, 19, mad2)
    for x in (4, 9, 14):
        t.p(x, 15, ama)
    # o cacho: as bagas em triângulo, cada uma com o brilho
    bagas = [(4, 5), (7, 4), (10, 4), (13, 5), (5, 7), (8, 7), (11, 7), (14, 8), (6, 10), (9, 10), (12, 10), (8, 13), (11, 13), (3, 12), (15, 12)]
    for x, yy in bagas:
        t.elipse(x, yy, 1.6, 1.6, roxo2)
    for x, yy in bagas:
        t.ret(x - 1, yy - 1, x, yy, roxo); t.p(x - 1, yy - 1, roxo3)
    # a folha e a gavinha
    t.elipse(13, 2, 3, 1.6, verde); t.p(12, 2, verde2); t.p(15, 2, verde2); t.ret(9, 0, 9, 2, verde2)
    for x, yy in [(16, 1), (17, 0), (18, 1)]:
        t.p(x, yy, verde)
    t.contorno()
    return t


PECAS = {"festa-balaio-iemanja": balaio_iemanja, "festa-berlinda": berlinda, "festa-altar-muertos": altar_muertos,
         "festa-sakura": sakura, "festa-boi-garantido": boi_garantido, "festa-boi-caprichoso": boi_caprichoso,
         "festa-boi-bumba": boi_bumba, "festa-barril": barril, "festa-uva": uva}


def salvar(nome, tela):
    png = os.path.join(PASTA, nome + ".png")
    fonte = os.path.join(PASTA, nome + ".aseprite")
    tela.imagem().save(png)
    # a fonte .aseprite e o PNG exportado de volta pelo Aseprite (o PNG final sai dele)
    subprocess.run([ASEPRITE, "-b", png, "--save-as", fonte], check=True)
    subprocess.run([ASEPRITE, "-b", fonte, "--save-as", png], check=True)


if __name__ == "__main__":
    for nome in sys.argv[1:] or PECAS:
        salvar(nome, PECAS[nome]())
        print(nome, Image.open(os.path.join(PASTA, nome + ".png")).size)
