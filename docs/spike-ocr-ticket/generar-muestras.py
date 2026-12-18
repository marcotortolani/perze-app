"""Generate the synthetic sample receipts of spike #090 (fictitious merchants, deterministic seed).

Run from docs/spike-ocr-ticket/: writes muestras/*.png|jpg and verdad.json (the ground truth).
"""
import json, random, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

random.seed(90)
OUT = "muestras"
TRUTH = "verdad.json"
os.makedirs(OUT, exist_ok=True)

MONO = "/System/Library/Fonts/Menlo.ttc"
SANS = "/System/Library/Fonts/Helvetica.ttc"


def receipt(lines, width=420, size=20, font=MONO, fg=(20, 20, 20), bg=(250, 250, 245)):
    f = ImageFont.truetype(font, size)
    fb = ImageFont.truetype(font, size, index=1) if font == MONO else f
    lh = int(size * 1.45)
    h = 40 + lh * len(lines) + 40
    im = Image.new("RGB", (width, h), bg)
    d = ImageDraw.Draw(im)
    y = 40
    for ln in lines:
        bold = ln.startswith("**")
        txt = ln[2:] if bold else ln
        if txt.startswith("^"):
            txt = txt[1:]
            w = d.textlength(txt, font=fb if bold else f)
            x = (width - w) / 2
        else:
            x = 20
        d.text((x, y), txt, font=fb if bold else f, fill=fg)
        y += lh
    return im


def photo(im, angle=3.0, blur=1.0, noise=12, dark=0.85):
    """Simulate a phone photo: table background, rotation, blur, noise, uneven light."""
    bg = Image.new("RGB", (im.width + 160, im.height + 160), (95, 80, 65))
    bg.paste(im, (80, 80))
    bg = bg.rotate(angle, resample=Image.BICUBIC, expand=False, fillcolor=(95, 80, 65))
    bg = bg.filter(ImageFilter.GaussianBlur(blur))
    px = bg.load()
    w, h = bg.size
    for yy in range(h):
        for xx in range(w):
            r, g, b = px[xx, yy]
            shade = dark + (1 - dark) * (xx / w)
            n = random.randint(-noise, noise)
            px[xx, yy] = tuple(max(0, min(255, int(c * shade) + n)) for c in (r, g, b))
    return bg


tickets = []

# 1. Clean UY supermarket
l1 = ["**^SUPERMERCADO LA ESQUINA", "^Av. Rivera 3412 - Montevideo", "^RUT 21 999999 0011", "",
      "e-Ticket  Serie A  Nro 0012345", "Fecha: 03/12/2026   Hora 18:42", "-" * 32,
      "LECHE ENTERA 1L  2 x 52,00  104,00", "PAN FLAUTA           45,00", "YERBA 1KG           289,00",
      "QUESO DAMBO 0,4KG   312,40", "MANZANA 1,2KG       118,80", "DETERGENTE 750ML    365,30", "-" * 32,
      "SUBTOTAL          1.011,89", "IVA                 222,61", "**TOTAL $         1.234,50", "",
      "Pago: DEBITO ****1234", "^Gracias por su compra"]
receipt(l1).save(f"{OUT}/t01.png")
tickets.append({"id": "t01", "kind": "ticket", "desc": "Supermercado UY, limpio (escaneo)",
                "rows": [{"amount": "1234.50", "currency": "UYU", "merchant": "SUPERMERCADO LA ESQUINA", "date": "2026-12-03"}]})

# 2. Same type, phone photo
l2 = ["**^FARMACIA DEL PUERTO", "^Sarandi 501 - Montevideo", "", "Fecha 07/11/2026  10:05",
      "-" * 32, "IBUPROFENO 400 X10     168,00", "PROTECTOR SOLAR 50     890,00", "ALGODON 100G            74,00",
      "-" * 32, "**TOTAL               1.132,00", "Efectivo              1.200,00", "Cambio                   68,00"]
photo(receipt(l2), angle=4.0, blur=1.1).save(f"{OUT}/t02.jpg", quality=80)
tickets.append({"id": "t02", "kind": "ticket", "desc": "Farmacia UY, foto con giro 4°, desenfoque y luz despareja",
                "rows": [{"amount": "1132.00", "currency": "UYU", "merchant": "FARMACIA DEL PUERTO", "date": "2026-11-07"}]})

# 3. AR kiosk with thousands and IVA
l3 = ["**^KIOSCO EL TREBOL", "^de Juan Perez", "^CUIT 20-12345678-9", "^Corrientes 1234 CABA",
      "FACTURA B  0003-00004567", "Fecha: 15-11-2026", "-" * 32, "GASEOSA 2,25L         4.200,00",
      "ALFAJOR X3            3.300,00", "CIGARRILLOS           5.000,00", "-" * 32,
      "**TOTAL $            12.500,00", "^IVA contenido 2.169,42"]
photo(receipt(l3), angle=-2.0, blur=0.8, noise=8, dark=0.9).save(f"{OUT}/t03.jpg", quality=85)
tickets.append({"id": "t03", "kind": "ticket", "desc": "Kiosco AR, factura B con CUIT y miles",
                "rows": [{"amount": "12500.00", "currency": "ARS", "merchant": "KIOSCO EL TREBOL", "date": "2026-11-15"}]})

# 4. Restaurant with tip, two-digit year
l4 = ["**^PARRILLA DON TITO", "^Bvar. Artigas 1100", "", "Mesa 12   Mozo: Carlos", "Fecha: 22/11/26 21:37",
      "-" * 32, "2 CHIVITO AL PLATO    1.380,00", "1 ENSALADA MIXTA        260,00", "2 CERVEZA 1L            640,00",
      "-" * 32, "SUBTOTAL              2.280,00", "Propina sugerida 10%    228,00",
      "**TOTAL A PAGAR         2.508,00", "^*** NO VALIDO COMO FACTURA ***"]
photo(receipt(l4), angle=1.5, blur=0.6, noise=6, dark=0.92).save(f"{OUT}/t04.jpg", quality=85)
tickets.append({"id": "t04", "kind": "ticket", "desc": "Restaurante UY con subtotal y propina, año de 2 dígitos",
                "rows": [{"amount": "2508.00", "currency": "UYU", "merchant": "PARRILLA DON TITO", "date": "2026-11-22"}]})

# 5. Faded thermal (low contrast)
l5 = ["**^ESTACION SERVICIO RUTA 5", "^Km 32 - Canelones", "", "Fecha: 28/10/2026 07:12", "-" * 32,
      "NAFTA SUPER  32,5 L x 79,90", "                      2.596,75", "-" * 32,
      "**TOTAL               2.596,75", "Tarjeta CREDITO ****9876"]
im5 = receipt(l5, fg=(150, 150, 150), bg=(235, 232, 225))
photo(im5, angle=-3.0, blur=1.3, noise=14, dark=0.8).save(f"{OUT}/t05.jpg", quality=75)
tickets.append({"id": "t05", "kind": "ticket", "desc": "Estación de servicio, térmico gastado (bajo contraste) y foto mala",
                "rows": [{"amount": "2596.75", "currency": "UYU", "merchant": "ESTACION SERVICIO RUTA 5", "date": "2026-10-28"}]})

# 6. EUR cafe, English-ish, ISO date
l6 = ["**^CAFE LUNA", "^Calle Mayor 10, Madrid", "^NIF B12345678", "", "Date: 2026-10-05  09:31", "-" * 32,
      "1 Cafe con leche          1,80", "1 Tostada tomate          2,60", "2 Zumo naranja            4,00",
      "-" * 32, "Base imponible            7,64", "IVA 10%                   0,76", "**TOTAL EUR               8,40"]
receipt(l6).save(f"{OUT}/t06.png")
tickets.append({"id": "t06", "kind": "ticket", "desc": "Café en Madrid, EUR, fecha ISO",
                "rows": [{"amount": "8.40", "currency": "EUR", "merchant": "CAFE LUNA", "date": "2026-10-05"}]})


# 7. Bank app screenshot (dark), single movement
def app_screen(rows, title):
    W, H = 390, 160 + 110 * len(rows)
    im = Image.new("RGB", (W, H), (18, 18, 22))
    d = ImageDraw.Draw(im)
    ft = ImageFont.truetype(SANS, 26)
    fs = ImageFont.truetype(SANS, 17)
    fm = ImageFont.truetype(SANS, 20)
    d.text((20, 50), title, font=ft, fill=(240, 240, 240))
    y = 120
    for r in rows:
        d.rounded_rectangle((12, y, W - 12, y + 96), radius=14, fill=(34, 34, 40))
        d.text((28, y + 14), r[0], font=fm, fill=(235, 235, 235))
        d.text((28, y + 48), r[1], font=fs, fill=(150, 150, 160))
        w = d.textlength(r[2], font=fm)
        d.text((W - 28 - w, y + 14), r[2], font=fm, fill=(235, 235, 235))
        y += 110
    return im


app_screen([("Supermercado Disco", "Compra con débito · 1 dic 2026", "-$ 890,00")], "Movimientos").save(f"{OUT}/s07.png")
tickets.append({"id": "s07", "kind": "captura", "desc": "Captura de app bancaria, modo oscuro, 1 movimiento",
                "rows": [{"amount": "890.00", "currency": "UYU", "merchant": "Supermercado Disco", "date": "2026-12-01"}]})

# 8. Card summary screenshot with 3 movements
app_screen([("Netflix", "Tarjeta crédito · 02 dic 2026", "US$ 9,99"),
            ("Uber *Trip", "Tarjeta crédito · 03 dic 2026", "$ 312,00"),
            ("Tienda Inglesa", "Tarjeta crédito · 04 dic 2026", "$ 2.145,60")], "Resumen de tarjeta").save(f"{OUT}/s08.png")
tickets.append({"id": "s08", "kind": "captura", "desc": "Captura de resumen de tarjeta, 3 movimientos, 2 monedas",
                "rows": [{"amount": "9.99", "currency": "USD", "merchant": "Netflix", "date": "2026-12-02"},
                         {"amount": "312.00", "currency": "UYU", "merchant": "Uber *Trip", "date": "2026-12-03"},
                         {"amount": "2145.60", "currency": "UYU", "merchant": "Tienda Inglesa", "date": "2026-12-04"}]})


# 9. Low-res, heavy JPEG (photo sent over WhatsApp)
l9 = ["**^PANADERIA LA FLOR", "^8 de Octubre 2890", "", "Fecha: 12/12/2026 08:15", "-" * 32,
      "MEDIALUNAS X6           210,00", "PAN CASERO               95,00", "BIZCOCHOS 1/2 KG        180,00", "-" * 32,
      "**TOTAL                  485,00"]
im9 = photo(receipt(l9), angle=2.5, blur=0.9, noise=10, dark=0.85)
im9 = im9.resize((im9.width * 45 // 100, im9.height * 45 // 100), Image.BILINEAR)
im9.save(f"{OUT}/t09.jpg", quality=35)
tickets.append({"id": "t09", "kind": "ticket", "desc": "Panadería, foto chica (45%) con JPEG muy comprimido (tipo WhatsApp)",
                "rows": [{"amount": "485.00", "currency": "UYU", "merchant": "PANADERIA LA FLOR", "date": "2026-12-12"}]})

# 10. Perspective + shadow band across the total
l10 = ["**^FERRETERIA CENTRAL", "^Colonia 1450", "", "Fecha: 09/12/2026  16:20", "-" * 32,
       "TORNILLOS 6X40 X50       145,00", "TARUGOS 8MM X50          120,00", "CINTA AISLADORA          85,50",
       "LIJA AL AGUA 220 X3      96,00", "-" * 32, "**TOTAL                  446,50"]
im10 = photo(receipt(l10), angle=-5.0, blur=1.0, noise=10, dark=0.9)
w, h = im10.size
im10 = im10.transform((w, h), Image.QUAD, (30, 0, 0, h - 30, w, h, w - 60, 40), Image.BICUBIC)
d10 = ImageDraw.Draw(im10, "RGBA")
d10.polygon([(0, h * 0.62), (w, h * 0.55), (w, h * 0.80), (0, h * 0.88)], fill=(0, 0, 0, 90))
im10.save(f"{OUT}/t10.jpg", quality=80)
tickets.append({"id": "t10", "kind": "ticket", "desc": "Ferretería, foto en perspectiva con sombra sobre el total",
                "rows": [{"amount": "446.50", "currency": "UYU", "merchant": "FERRETERIA CENTRAL", "date": "2026-12-09"}]})

json.dump(tickets, open(TRUTH, "w"), ensure_ascii=False, indent=1)
print("ok", len(tickets))
