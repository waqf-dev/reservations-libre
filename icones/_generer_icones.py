# Rendu de l'icône (SVG -> PNG) avec Chrome, puis réductions.  python _generer_icones.py
import os, subprocess
from PIL import Image
ICI = os.path.dirname(os.path.abspath(__file__)); os.chdir(ICI)
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
h = os.path.join(ICI, "_r.html")
open(h, "w").write("<html><body style='margin:0'><img src='icone.svg' width='1024' height='1024' style='display:block'></body></html>")
subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1024,1024", "--screenshot=" + os.path.join(ICI, "_big.png"), "file:///" + h.replace("\\", "/")], capture_output=True)
os.remove(h)
im = Image.open("_big.png").convert("RGB")
for s in (512, 192, 180, 32):
    im.resize((s, s), Image.LANCZOS).save(f"icone-{s}.png", optimize=True)
os.remove("_big.png")
