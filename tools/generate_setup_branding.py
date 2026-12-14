import os
from PIL import Image, ImageDraw, ImageFont

def generate_branding():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    logo_path = os.path.join(base_dir, 'logo.png')
    packaging_dir = os.path.join(base_dir, 'packaging')
    os.makedirs(packaging_dir, exist_ok=True)

    logo = None
    if os.path.exists(logo_path):
        logo = Image.open(logo_path).convert('RGBA')

    # 1. Wizard Large Image (164 x 314 px)
    large_w, large_h = 164, 314
    large_img = Image.new('RGB', (large_w, large_h), color=(11, 25, 44))
    draw = ImageDraw.Draw(large_img)

    # Vertical gradient from #0B192C (11, 25, 44) to #1E3E62 (30, 62, 98)
    for y in range(large_h):
        r = int(11 + (30 - 11) * (y / large_h))
        g = int(25 + (62 - 25) * (y / large_h))
        b = int(44 + (98 - 44) * (y / large_h))
        draw.line([(0, y), (large_w, y)], fill=(r, g, b))

    # Paste Logo
    if logo:
        # Resize logo to fit nicely (e.g. 110x110)
        logo_resized = logo.copy()
        logo_resized.thumbnail((120, 120), Image.Resampling.LANCZOS)
        lw, lh = logo_resized.size
        paste_x = (large_w - lw) // 2
        paste_y = 45
        large_img.paste(logo_resized, (paste_x, paste_y), mask=logo_resized.split()[3])

    # Text at the bottom
    try:
        font_title = ImageFont.truetype("arialbd.ttf", 15)
        font_sub = ImageFont.truetype("arial.ttf", 10)
        font_dev = ImageFont.truetype("arial.ttf", 9)
    except Exception:
        font_title = ImageFont.load_default()
        font_sub = ImageFont.load_default()
        font_dev = ImageFont.load_default()

    draw.text((large_w // 2, 185), "ISIS Lab", fill=(255, 255, 255), anchor="mm", font=font_title)
    draw.text((large_w // 2, 205), "Clinical LIMS Desktop", fill=(147, 197, 253), anchor="mm", font=font_sub)
    draw.text((large_w // 2, 222), "ISO 15189 Verified", fill=(52, 211, 153), anchor="mm", font=font_sub)

    # Developer branding
    draw.line([(25, 250), (large_w - 25, 250)], fill=(51, 65, 85))
    draw.text((large_w // 2, 268), "ISIS Lab maintainers", fill=(226, 232, 240), anchor="mm", font=font_sub)
    draw.text((large_w // 2, 283), "+200000000000", fill=(148, 163, 184), anchor="mm", font=font_dev)

    large_path = os.path.join(packaging_dir, 'wizard_large.bmp')
    large_img.save(large_path, 'BMP')
    print(f"Generated {large_path} ({large_w}x{large_h})")

    # 2. Wizard Small Image (55 x 55 px)
    small_w, small_h = 55, 55
    small_img = Image.new('RGB', (small_w, small_h), color=(255, 255, 255))
    if logo:
        logo_small = logo.copy()
        logo_small.thumbnail((48, 48), Image.Resampling.LANCZOS)
        sw, sh = logo_small.size
        paste_x = (small_w - sw) // 2
        paste_y = (small_h - sh) // 2
        small_img.paste(logo_small, (paste_x, paste_y), mask=logo_small.split()[3])

    small_path = os.path.join(packaging_dir, 'wizard_small.bmp')
    small_img.save(small_path, 'BMP')
    print(f"Generated {small_path} ({small_w}x{small_h})")

if __name__ == '__main__':
    generate_branding()
