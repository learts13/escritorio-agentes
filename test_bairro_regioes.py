"""Capricho F5: os chalés regionais e as plantas do Bairro (ferramentas/montar_bairro.py).
A folha do repositório (static/mundo/bairro.png e .json) é a que a montagem gera hoje, pixel a pixel, e sai igual a
cada rodada; as peças de antes não mudam de lugar nem de tamanho.
Uso: python -B -I -m unittest discover -p "test_bairro_regioes.py"
"""
import json
import os
import sys
import unittest

from PIL import Image

RAIZ = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(RAIZ, "ferramentas"))  # com -I a pasta não entra sozinha no sys.path
import montar_bairro as mb  # noqa: E402

SAIDA = os.path.join(RAIZ, "static", "mundo")
ANTES = {"escritorio": [0, 0, 72, 65], "vizinho_cafe": [73, 0, 72, 59], "vizinho_casa": [146, 0, 72, 54],
         "arvore1": [219, 0, 36, 58], "arvore2": [256, 0, 38, 56], "poste": [295, 0, 10, 55], "banco": [306, 0, 22, 11],
         "carro": [329, 0, 40, 19], "cachorro": [370, 0, 15, 14]}


class BairroRegioes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folha, cls.mapa = mb.montar()

    def test_folha_do_repositorio_e_a_montada(self):
        with open(os.path.join(SAIDA, "bairro.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f), self.mapa)
        no_disco = Image.open(os.path.join(SAIDA, "bairro.png")).convert("RGBA")
        self.assertEqual(no_disco.size, self.folha.size)
        self.assertEqual(no_disco.tobytes(), self.folha.tobytes(), "bairro.png desatualizado: rode ferramentas/montar_bairro.py")

    def test_determinismo(self):
        folha, mapa = mb.montar()
        self.assertEqual(mapa, self.mapa)
        self.assertEqual(folha.tobytes(), self.folha.tobytes())

    def test_pecas_de_antes_intactas(self):
        for nome, caixa in ANTES.items():
            self.assertEqual(self.mapa[nome], caixa, nome)

    def test_regioes_e_plantas(self):
        largura, base = ANTES["escritorio"][2], ANTES["escritorio"][3]
        for r in ("litoral", "sertao", "serra"):
            x, y, w, h = self.mapa["escritorio_" + r]
            self.assertEqual(w, largura, f"{r}: a mesma largura (a porta e as janelas acesas ficam no lugar)")
            self.assertEqual(h, base + (mb.ALTO_TELHADO + 6 if r == "serra" else 0), f"{r}: altura")
        for n in ("coqueiro", "mandacaru", "araucaria"):
            x, y, w, h = self.mapa[n]
            self.assertTrue(16 <= w <= 40 and 40 <= h <= 60, f"{n}: do porte das árvores ({w}x{h})")
        # a parte de baixo do chalé (porta e vitrine) fica na mesma posição em todas as versões
        orig = self.folha.crop(tuple(self.mapa["escritorio"][:2]) + (self.mapa["escritorio"][0] + 72, 65))
        for r in ("litoral", "sertao", "serra"):
            x, y, w, h = self.mapa["escritorio_" + r]
            v = self.folha.crop((x, y + h - 65, x + w, y + h))
            for px, py in ((20, 50), (47, 55)):   # o vidro da vitrine e o da porta
                self.assertEqual(v.getpixel((px, py))[3], 255)
                self.assertEqual(v.getpixel((px, py)), orig.getpixel((px, py)), f"{r}: o vidro em ({px},{py}) não muda")

    def test_cores_novas_so_da_paleta(self):
        # a troca é por papel: nenhuma cor do escritório original sobra nas paredes da versão do sertão
        x, y, w, h = self.mapa["escritorio_sertao"]
        cores = {"#%02x%02x%02x" % p[:3] for p in self.folha.crop((x, y, x + w, y + h)).getdata() if p[3]}
        for velha in list(mb.CIMA) + list(mb.BAIXO):
            self.assertNotIn(velha, cores)


if __name__ == "__main__":
    unittest.main()
