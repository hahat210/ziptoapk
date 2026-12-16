"""Capacitor'un urettigi android projesini ozellestirir:
ikon (icon.png), yatay ekran, tam ekran, ekran acik kalsin."""
import glob
import math
import os
import re
import shutil

from PIL import Image, ImageDraw

cap = os.environ["CAP"]
icon = os.environ.get("ICON", "")
main = os.path.join(cap, "android", "app", "src", "main")
res = os.path.join(main, "res")


def default_icon(S=1024):
    k = S / 192
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=int(40 * k), fill=(29, 78, 216, 255))
    pts = [(96, 24), (118, 72), (170, 78), (130, 114), (142, 166), (96, 138), (50, 166), (62, 114), (22, 78), (74, 72)]
    pts = [(x * k, y * k) for x, y in pts]
    d.polygon(pts, fill=(250, 204, 21, 255))
    d.line(pts + [pts[0], pts[1]], fill=(9, 13, 22, 255), width=int(10 * k), joint="curve")
    return img


# ---------------- ikon
if icon and os.path.isfile(icon):
    base = Image.open(icon).convert("RGBA")
    print("Ikon:", icon)
else:
    base = default_icon()
    print("icon.png bulunamadi, varsayilan yildiz ikonu kullaniliyor")

w, h = base.size
m = min(w, h)
base = base.crop(((w - m) // 2, (h - m) // 2, (w - m) // 2 + m, (h - m) // 2 + m))

for dpi, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    folder = os.path.join(res, "mipmap-" + dpi)
    os.makedirs(folder, exist_ok=True)
    sq = base.resize((px, px), Image.LANCZOS)
    sq.save(os.path.join(folder, "ic_launcher.png"))
    mask = Image.new("L", (px * 4, px * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, px * 4 - 1, px * 4 - 1), fill=255)
    mask = mask.resize((px, px), Image.LANCZOS)
    rd = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    rd.paste(sq, (0, 0), mask)
    rd.save(os.path.join(folder, "ic_launcher_round.png"))

# adaptive ikon tanimlarini sil, boylece yukaridaki PNG'ler her surumde kullanilir
shutil.rmtree(os.path.join(res, "mipmap-anydpi-v26"), ignore_errors=True)

# ---------------- manifest: yatay ekran
mf = os.path.join(main, "AndroidManifest.xml")
s = open(mf, encoding="utf-8").read()
if "screenOrientation" not in s:
    s = s.replace("<activity ", '<activity android:screenOrientation="sensorLandscape" ', 1)

# ---------------- izinler (oyunun gercekten kullandiklari)
#  INTERNET            : Firebase canli coklu oyuncu + three.js (CDN)
#  ACCESS_NETWORK_STATE: baglanti durumu (Firebase / WebView)
#  VIBRATE             : navigator.vibrate (vurus titresimi)
PERMISSIONS = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.VIBRATE",
]
for perm in PERMISSIONS:
    if perm not in s:
        s = s.replace("</manifest>", '    <uses-permission android:name="%s" />\n</manifest>' % perm)
open(mf, "w", encoding="utf-8").write(s)

# ---------------- tema: tam ekran + çentik
st = os.path.join(res, "values", "styles.xml")
s = open(st, encoding="utf-8").read()
if "windowFullscreen" not in s:
    s = s.replace(
        '<item name="windowNoTitle">true</item>',
        '<item name="windowNoTitle">true</item>\n'
        '        <item name="android:windowFullscreen">true</item>\n'
        '        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>',
    )
open(st, "w", encoding="utf-8").write(s)

# ---------------- MainActivity: sistem çubuklarını gizle, ekran açık kalsın
jf = glob.glob(os.path.join(main, "java", "**", "MainActivity.java"), recursive=True)[0]
pkg = re.search(r"^package\s+([\w.]+);", open(jf, encoding="utf-8").read(), re.M).group(1)
open(jf, "w", encoding="utf-8").write(
    f"""package {pkg};

import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {{
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {{
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {{
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }}
    }}
}}
"""
)
print("Android ozellestirme tamam")
