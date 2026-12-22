"""Gera os ícones do TelhadoMage (build/icon.png e build/icon.ico)."""
from PIL import Image, ImageDraw

S = 1024
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Fundo: quadrado arredondado com gradiente roxo
grad = Image.new('RGBA', (S, S))
gd = ImageDraw.Draw(grad)
for y in range(S):
    t = y / (S - 1)
    r = int(0x4B + (0x7D - 0x4B) * t)
    g = int(0x2F + (0x5C - 0x2F) * t)
    b = int(0xA3 + (0xE8 - 0xA3) * t)
    gd.line([(0, y), (S, y)], fill=(r, g, b, 255))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=190, fill=255)
img.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(img)

# Botão branco central (o produto: botão em tamanho real)
cx = cy = S // 2
radius = 300
d.ellipse([cx - radius - 18, cy - radius + 26, cx + radius + 18, cy + radius + 26],
          fill=(30, 16, 70, 70))
d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=(255, 255, 255, 255))
d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], outline=(232, 224, 255, 255), width=10)

# Estrela amarela (figurinha)
pts = []
for i in range(10):
    import math
    ang = -math.pi / 2 + i * math.pi / 5
    rad = 210 if i % 2 == 0 else 88
    pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
d.polygon(pts, fill=(255, 176, 46, 255), outline=(232, 137, 12, 255), width=12)

for size in (16, 24, 32, 48, 64, 128, 256, 512):
    img.resize((size, size), Image.LANCZOS).save(
        f'/tmp/opencode/icon-{size}.png')

img.resize((512, 512), Image.LANCZOS).save('/home/etelhado/Pessoais/Mage/build/icon.png')
img.save('/home/etelhado/Pessoais/Mage/build/icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('ícones gerados: build/icon.png (512) e build/icon.ico')
