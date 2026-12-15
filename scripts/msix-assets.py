#!/usr/bin/env python3
"""Erzeugt die Bilder für das Windows-Store-Paket (MSIX) aus dem App-Symbol.
Aufruf: python3 scripts/msix-assets.py   (Ergebnis liegt in src-tauri/msix/Assets und ist eingecheckt)"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Image.open(ROOT / 'src-tauri/icons/source-1024.png').convert('RGBA')
OUT = ROOT / 'src-tauri/msix/Assets'
OUT.mkdir(parents=True, exist_ok=True)


def icon(size):
    return SRC.resize((size, size), Image.LANCZOS)


def tile(w, h, share):
    """Symbol mittig auf durchsichtiger Kachel; share = Anteil der kürzeren Seite"""
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    s = round(min(w, h) * share)
    img.alpha_composite(icon(s), ((w - s) // 2, (h - s) // 2))
    return img


for scale in (100, 200, 400):
    f = scale / 100
    tile(round(150 * f), round(150 * f), 0.62).save(OUT / f'Square150x150Logo.scale-{scale}.png')
    tile(round(310 * f), round(150 * f), 0.62).save(OUT / f'Wide310x150Logo.scale-{scale}.png')
    icon(round(44 * f)).save(OUT / f'Square44x44Logo.scale-{scale}.png')
    icon(round(50 * f)).save(OUT / f'StoreLogo.scale-{scale}.png')
# Taskleiste, Startmenü-Liste, Alt+Tab: ohne Kachel dahinter
for n in (16, 24, 32, 48, 256):
    icon(n).save(OUT / f'Square44x44Logo.targetsize-{n}.png')
    icon(n).save(OUT / f'Square44x44Logo.targetsize-{n}_altform-unplated.png')
print(len(list(OUT.glob('*.png'))), 'Bilder in', OUT)
