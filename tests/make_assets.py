#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""빚 탈출 수첩 — 아이콘(192/512/apple-touch)과 OG 이미지(1200×630) 생성."""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ICONS = os.path.join(ROOT, "icons")
PREVIEWS = os.path.join(ROOT, "previews")
os.makedirs(ICONS, exist_ok=True)
os.makedirs(PREVIEWS, exist_ok=True)

SAGE = (94, 139, 110)
SAGE_LIGHT = (110, 155, 125)
CREAM = (255, 243, 214)
BUTTER = (255, 224, 138)
CORAL = (232, 129, 92)
PAPER = (255, 247, 234)
INK = (58, 49, 38)

FONT_SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"
FONT_SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
FONT_SANS_BOLD = "/workspace/booth/product2-seoul-shopping-guide/fonts/NotoSansKR-Bold.ttf"
if not os.path.exists(FONT_SANS_BOLD):
    FONT_SANS_BOLD = FONT_SANS


def draw_icon(size):
    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S, S], radius=224, fill=SAGE)
    d.ellipse([-180, -220, 520, 420], fill=SAGE_LIGHT)
    # jar body
    d.rounded_rectangle([250, 560, 774, 830], radius=110, fill=CREAM)
    # jar rim
    d.rounded_rectangle([300, 520, 724, 590], radius=40, fill=(255, 250, 235))
    # eyes
    d.ellipse([368, 672, 432, 736], fill=SAGE)
    d.ellipse([592, 672, 656, 736], fill=SAGE)
    # little smile
    d.arc([420, 690, 604, 790], start=20, end=160, fill=SAGE, width=22)
    # upward arrow
    d.polygon([(512, 150), (700, 380), (580, 380), (580, 500), (444, 500), (444, 380), (324, 380)], fill=BUTTER)
    # coral spark
    d.arc([690, 110, 900, 320], start=200, end=330, fill=CORAL, width=26)
    return img.resize((size, size), Image.LANCZOS)


def make_icons():
    for name, size in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)):
        draw_icon(size).save(os.path.join(ICONS, name))
        print("wrote", name)


def make_og():
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    # dot grid
    for y in range(0, H, 26):
        for x in range(0, W, 26):
            d.ellipse([x, y, x + 2, y + 2], fill=(233, 220, 198))
    # soft corner blobs
    d.ellipse([-220, -260, 460, 340], fill=(222, 238, 226))
    d.ellipse([860, -200, 1420, 320], fill=(255, 226, 210))
    # paper card
    d.rounded_rectangle([70, 80, 1130, 560], radius=44, fill=(255, 253, 248), outline=(234, 221, 198), width=4)
    # tape
    d.rounded_rectangle([140, 58, 320, 102], radius=8, fill=(255, 224, 130))
    # icon stamp
    icon = draw_icon(120)
    img.paste(icon, (120, 130), icon)
    # kicker pill
    f_kick = ImageFont.truetype(FONT_SANS_BOLD, 26)
    kick_text = "무료 웹툴 · 로그인 없음 · 서버 전송 없음"
    kw = d.textlength(kick_text, font=f_kick)
    d.rounded_rectangle([268, 140, 292 + kw + 24, 190], radius=25, fill=(255, 240, 196), outline=(237, 214, 138), width=3)
    d.text((292, 148), kick_text, font=f_kick, fill=(122, 90, 16))
    # title
    f_title = ImageFont.truetype(FONT_SERIF, 104)
    d.text((266, 200), "빚 탈출 수첩", font=f_title, fill=INK)
    f_sub = ImageFont.truetype(FONT_SANS_BOLD, 40)
    d.text((272, 334), "대출 상환 전략 보조기", font=f_sub, fill=SAGE)
    # lead
    f_lead = ImageFont.truetype(FONT_SANS, 29)
    d.text((120, 410), "눈사태(고금리) vs 눈덩이(저잔액) 상환 순서 비교 · 중도상환수수료 손익분기", font=f_lead, fill=(87, 73, 58))
    d.text((120, 452), "매달 추가 상환 효과 · 빚 탈출 게이지와 오늘의 응원 한 줄", font=f_lead, fill=(87, 73, 58))
    # chips
    f_chip = ImageFont.truetype(FONT_SANS_BOLD, 26)
    chips = [("눈사태 vs 눈덩이", (228, 240, 229), (190, 217, 195)),
             ("중도상환 손익분기", (255, 227, 212), (244, 194, 170)),
             ("빚 탈출 게이지", (238, 232, 250), (213, 203, 238))]
    x = 120
    for text, bg, border in chips:
        tw = d.textlength(text, font=f_chip)
        d.rounded_rectangle([x, 502, x + tw + 40, 548], radius=23, fill=bg, outline=border, width=3)
        d.text((x + 20, 509), text, font=f_chip, fill=INK)
        x += tw + 54
    # url
    f_url = ImageFont.truetype(FONT_SANS, 24)
    d.text((74, 582), "koreansumilim.github.io/debt-payoff-strategy-calc/", font=f_url, fill=(133, 114, 94))
    img.save(os.path.join(PREVIEWS, "og.png"))
    print("wrote og.png")


if __name__ == "__main__":
    make_icons()
    make_og()
