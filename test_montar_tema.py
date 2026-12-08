"""Confere a orientação do hatch na folha publicada, conforme a arte original, e a saída da ferramenta
(--saida, --nome, --licenca e --logo). Precisa de Pillow, então fica fora da suíte do CI."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
import unittest

try:
    from PIL import Image, ImageChops
except ImportError:
    Image = ImageChops = None

RAIZ = Path(__file__).resolve().parent
FERRAMENTA = RAIZ / "ferramentas" / "montar_tema.py"
TEMA = RAIZ / "static" / "tema"


@unittest.skipIf(Image is None, "Pillow é necessário para comparar os pixels do atlas")
class Veiculos(unittest.TestCase):
    def test_hatch_da_fachada_segue_o_farol_da_arte_original(self):
        raiz = Path(__file__).resolve().parent
        tema = raiz / "static" / "tema"
        sprites = json.loads((tema / "atlas.json").read_text(encoding="utf-8"))["sprites"]
        with Image.open(raiz / "arte" / "pixellab" / "bairro" / "carro.png") as fonte:
            original = fonte.convert("RGBA")
        hatch = original.crop(original.getbbox())
        hatch = hatch.crop((0, 0, hatch.width, hatch.height - 2))
        hatch = hatch.resize((32, 14), Image.Resampling.NEAREST)
        # A composição do atlas zera o RGB dos pixels totalmente transparentes.
        direita = Image.new("RGBA", hatch.size)
        direita.alpha_composite(hatch)
        with Image.open(tema / "atlas.png") as atlas:
            for nome, esperado in (
                ("carro1", direita),
                ("carro1_esq", direita.transpose(Image.Transpose.FLIP_LEFT_RIGHT)),
            ):
                with self.subTest(sprite=nome):
                    x, y, w, h = sprites[nome]
                    publicado = atlas.crop((x, y, x + w, y + h)).convert("RGBA")
                    diferenca = ImageChops.difference(publicado, esperado)
                    self.assertTrue(all(canal.getbbox() is None for canal in diferenca.split()))


@unittest.skipIf(Image is None, "Pillow é necessário para montar o atlas")
class Saida(unittest.TestCase):
    """--saida e --nome: o atlas de um tema próprio, sem tocar no tema padrão."""
    def rodar(self, *args, dados=None):
        ambiente = {**os.environ, **({"ESCRITORIO_DADOS": dados} if dados else {})}
        return subprocess.run([sys.executable, "-B", str(FERRAMENTA), *args], capture_output=True, text=True,
                              env=ambiente, timeout=600)

    def test_saida_escreve_na_pasta_pedida_sem_tocar_no_padrao(self):
        antes = {n: (TEMA / n).read_bytes() for n in ("atlas.png", "atlas.json")}
        with tempfile.TemporaryDirectory() as pasta:
            r = self.rodar("--saida", pasta, "--licenca", "arte de teste")
            self.assertEqual(r.returncode, 0, r.stderr)
            atlas = json.loads((Path(pasta) / "atlas.json").read_text(encoding="utf-8"))
            self.assertEqual(sorted(atlas), ["licenca", "quadros", "sprites", "versao"])
            self.assertEqual(atlas["licenca"], "arte de teste")
            self.assertGreater(len(atlas["sprites"]), 100)
            self.assertTrue((Path(pasta) / "atlas.png").read_bytes().startswith(b"\x89PNG"))
        self.assertEqual({n: (TEMA / n).read_bytes() for n in antes}, antes)

    def test_nome_grava_em_dados_temas(self):
        with tempfile.TemporaryDirectory() as pasta:
            r = self.rodar("--nome", "minha-empresa", dados=os.path.join(pasta, "dados"))
            self.assertEqual(r.returncode, 0, r.stderr)
            do_tema = Path(pasta) / "dados" / "temas" / "minha-empresa"
            self.assertTrue((do_tema / "atlas.png").is_file())
            self.assertEqual(json.loads((do_tema / "atlas.json").read_text(encoding="utf-8"))["licenca"],
                             "arte própria (PixelLab) e desenhada em código")
            self.assertFalse((Path(pasta) / "dados" / "tema.json").exists(), "escolher o tema é da tela, não da ferramenta")

    def test_nome_invalido_recusa_sem_gravar(self):
        with tempfile.TemporaryDirectory() as pasta:
            for nome in ("../x", "Verde", "a" * 33, "com espaco", ""):
                with self.subTest(nome=nome):
                    r = self.rodar("--nome", nome, dados=os.path.join(pasta, "dados"))
                    self.assertEqual(r.returncode, 2, r.stderr)
            self.assertFalse((Path(pasta) / "dados").exists())

    def test_logo_recusa_saida_e_nome(self):
        with tempfile.TemporaryDirectory() as pasta:
            self.assertEqual(self.rodar("--logo", "--saida", pasta).returncode, 2)
            self.assertEqual(self.rodar("--logo", "--nome", "verde", dados=os.path.join(pasta, "dados")).returncode, 2)
            self.assertFalse((Path(pasta) / "atlas.png").exists())
