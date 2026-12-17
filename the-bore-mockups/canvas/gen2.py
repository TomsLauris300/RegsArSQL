import os, json, shutil
OUT = "/tmp/claude-0/s/468395610295/scratchpad/wb/project"
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)

IMG = {
 "toon": "/_blob/9a8c0889b2d47261637ecf449cdd42cd", "toon_base": "/_blob/a48afb7e6f310d526602a9e985a4741c",
 "voxel": "/_blob/ea62beca6a183a42cf2015d2745aab7b", "voxel_base": "/_blob/6b32cd2c476418e3a56c618577c8e958",
 "low": "/_blob/baeb2aac36d72ce512dcbed618c8c8ea", "low_base": "/_blob/4bbd69f79792c0b7ff429a946cdb12ac",
 "neon": "/_blob/d8f95136a93cd8393ee509108cd8cf6c", "neon_base": "/_blob/3098caa6c0545df300c3877ee5dadd90",
 "ps1": "/_blob/0b493cdb6498815a343d3e37d416a120", "ps1_base": "/_blob/733185b6ca147fa84831365220ffb983",
}
ICONS = {
    "bounce": '<path d="M4 18 Q8 4 12 14 Q16 4 20 18" />',
    "chain": '<path d="M13 3 L6 13 H11 L9 21 L18 9 H13 Z" />',
    "blast": '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>',
    "pierce": '<path d="M3 12 H19 M14 7 L19 12 L14 17"/>',
    "ore": '<path d="M12 3 L20 9 L16 20 H8 L4 9 Z"/>',
    "crystal": '<path d="M12 2 L18 10 L12 22 L6 10 Z M6 10 H18"/>',
    "scrap": '<path d="M4 8 L10 4 L20 8 L16 18 L6 20 Z M10 4 L12 12 L20 8"/>',
    "coin": '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
}
def icon(name, color, size=20):
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[name]}</svg>'

def gf(q): return "https://fonts.googleapis.com/css2?" + q + "&amp;display=swap"

ST = {
 "toon": dict(n=1, name="Cel-shaded Toon", file="Main", font="'Lilita One', sans-serif", fontq=gf("family=Lilita+One&amp;family=Nunito:wght@700;800"), body="Nunito, sans-serif",
   bg="#ffffff", panel="border: 3px solid #1d1d1d; border-radius: 14px; box-shadow: 0 4px 0 #1d1d1d", tx="#1d1d1d", mu="#4a4a4a", acc="#8f6200", hp="#ff6f61", hpbg="#f0e6d6",
   cols=["#e06a00", "#0094b8", "#555555", "#e0a800"], slots=["#d9a400", "#0094b8", "#ff6f61", "#c2189f"], up=False, tsz=30),
 "voxel": dict(n=2, name="Voxel Mine", file="Voxel", font="'Pixelify Sans', sans-serif", fontq=gf("family=Pixelify+Sans:wght@500;700"), body="'Pixelify Sans', sans-serif",
   bg="rgba(26,22,18,0.86)", panel="border: 3px solid #f2b01e; border-radius: 0", tx="#fff4dc", mu="#d9c9a8", acc="#f2b01e", hp="#ff9c33", hpbg="#3a3128",
   cols=["#ff9c33", "#7ef0ff", "#c9bfb3", "#f2b01e"], slots=["#fff06a", "#7ef0ff", "#ff7a3d", "#ffd34d"], up=True, tsz=30),
 "low": dict(n=3, name="Low-poly Faceted", file="LowPoly", font="Fredoka, sans-serif", fontq=gf("family=Fredoka:wght@500;600;700"), body="Fredoka, sans-serif",
   bg="rgba(43,33,86,0.82)", panel="border-radius: 18px; border: 1px solid rgba(255,209,102,0.5)", tx="#fff8ee", mu="#e3d6f5", acc="#ffd166", hp="#ffd166", hpbg="#41337a",
   cols=["#ffd166", "#06d6a0", "#e3d6f5", "#ffd166"], slots=["#ffd166", "#9bf6ff", "#ef476f", "#06d6a0"], up=False, tsz=30),
 "neon": dict(n=4, name="Neon Wireframe", file="Neon", font="Orbitron, sans-serif", fontq=gf("family=Orbitron:wght@500;700;800&amp;family=Rajdhani:wght@500;600;700"), body="Rajdhani, sans-serif",
   bg="rgba(8,5,26,0.8)", panel="border: 1px solid #7df9ff; box-shadow: 0 0 14px rgba(125,249,255,0.45)", tx="#ffffff", mu="#b8c4ff", acc="#7df9ff", hp="#39ff88", hpbg="#22184a",
   cols=["#ffb000", "#7df9ff", "#b8c4ff", "#7df9ff"], slots=["#39ff88", "#7df9ff", "#ff2fa8", "#ffe14d"], up=True, tsz=26),
 "ps1": dict(n=5, name="PS1 Retro Mine", file="Retro", font="VT323, monospace", fontq=gf("family=VT323"), body="VT323, monospace",
   bg="rgba(12,10,8,0.85)", panel="border: 2px solid #8a6a3a", tx="#ffd9a0", mu="#d4b17c", acc="#ffb347", hp="#ffb347", hpbg="#2b2620",
   cols=["#ff9a2e", "#6fe3ff", "#c9b8a0", "#ffb347"], slots=["#ffe08a", "#bfefff", "#ff7a1a", "#ffb347"], up=True, tsz=34, big=True),
}

def P(s, extra=""):
    return f'background: {s["bg"]}; {s["panel"]}; {extra}'

def res_block(s):
    sz = 15 if s.get("big") else 12
    vs = 22 if s.get("big") else 18
    rows = [("ore", "Ore", "1,284"), ("crystal", "Crystal", "37"), ("scrap", "Scrap", "512"), ("coin", "Credits", "8,920")]
    h = "".join(f'<div style="display: flex; align-items: center; gap: 8px; padding: 5px 12px; {P(s)}">{icon(i, s["cols"][k])}<span style="font-size: {sz}px; color: {s["mu"]}; letter-spacing: 1px; text-transform: uppercase">{n}</span><span style="font-family: {s["font"]}; font-size: {vs}px; color: {s["tx"]}; min-width: 56px; text-align: right">{v}</span></div>' for k, (i, n, v) in enumerate(rows))
    return f'<div style="position: absolute; top: 20px; right: 24px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end">{h}</div>'

def tag(s, text, pos):
    return f'<div style="position: absolute; {pos}; padding: 6px 12px; {P(s)}; font-family: {s["font"]}; font-size: {16 if s.get("big") else 13}px; color: {s["acc"]}; letter-spacing: 1px">{text}</div>'

def bore_hud(s):
    sm = 15 if s.get("big") else 12
    slots = [("bounce", "Bounce", "1"), ("chain", "Chain", "2"), ("blast", "Blast", "3"), ("pierce", "Pierce", "4")]
    sh = "".join(f'<div style="width: 76px; height: 76px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; position: relative; {P(s)}; {("outline: 3px solid " + s["acc"] + "; outline-offset: 3px;") if k == 0 else ""}"><span style="position: absolute; top: 3px; left: 7px; font-size: {sm}px; color: {s["mu"]}">{key}</span>{icon(i, s["slots"][k], 28)}<span style="font-size: {sm}px; color: {s["tx"]}; font-weight: 700">{n}</span></div>' for k, (i, n, key) in enumerate(slots))
    return f'''
<div style="position: absolute; top: 20px; left: 24px; display: flex; flex-direction: column; gap: 6px; padding: 12px 16px; {P(s)}">
<span style="font-size: {sm}px; letter-spacing: 2px; color: {s["mu"]}">DEPTH −16 m · INSIDE THE BORE</span>
<span style="font-family: {s["font"]}; font-size: {s["tsz"]}px; color: {s["tx"]}; line-height: 1">LAYER 2 / ∞</span>
<div style="width: 220px; height: 8px; background: {s["hpbg"]}"><div style="width: 58%; height: 8px; background: {s["hp"]}"></div></div>
<span style="font-size: {sm + 1}px; color: {s["mu"]}">Wall integrity 58% · next: Crystal stratum</span>
</div>
{res_block(s)}
<div style="position: absolute; left: 24px; bottom: 24px; display: flex; gap: 10px; align-items: flex-end">{sh}</div>
<div style="position: absolute; left: 380px; bottom: 28px; display: flex; flex-direction: column; gap: 2px; padding: 8px 14px; {P(s)}">
<span style="font-size: {sm}px; letter-spacing: 2px; color: {s["mu"]}">COMBO</span>
<span style="font-family: {s["font"]}; font-size: 28px; color: {s["acc"]}; line-height: 1">x14 <span style="font-size: 15px; color: {s["tx"]}">CHAIN 5 · CRIT 312</span></span>
</div>
{tag(s, "POWER-UP · MULTIBALL x3 · 8s", "left: 24px; top: 168px")}
<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" style="position: absolute; left: 620px; top: 300px"><g stroke="#ffffff" stroke-width="2.5"><line x1="20" y1="4" x2="20" y2="14"/><line x1="20" y1="26" x2="20" y2="36"/><line x1="4" y1="20" x2="14" y2="20"/><line x1="26" y1="20" x2="36" y2="20"/></g><circle cx="20" cy="20" r="2" fill="#ffffff"/></svg>'''

def base_hud(s):
    sm = 15 if s.get("big") else 12
    return f'''
<div style="position: absolute; top: 20px; left: 24px; display: flex; flex-direction: column; gap: 4px; padding: 12px 16px; {P(s)}">
<span style="font-size: {sm}px; letter-spacing: 2px; color: {s["mu"]}">BASE CAMP · THE PIT</span>
<span style="font-family: {s["font"]}; font-size: {s["tsz"] - 4}px; color: {s["tx"]}; line-height: 1.1">Deepest: Layer 37</span>
<span style="font-size: {sm + 1}px; color: {s["mu"]}">2 drones · 1 turret · refinery 64%</span>
</div>
{res_block(s)}
<div style="position: absolute; left: 24px; bottom: 24px; display: flex; flex-direction: column; gap: 6px; padding: 12px 16px; width: 330px; box-sizing: border-box; {P(s)}">
<span style="font-family: {s["font"]}; font-size: 18px; color: {s["acc"]}">[E] WORKSHOP</span>
<span style="font-size: {sm + 2}px; color: {s["tx"]}">Launcher · Ball Lab · Suit · Automation</span>
<span style="font-size: {sm + 1}px; color: {s["mu"]}">New recipe unlocked: Storm Mine (Chain + Blast)</span>
</div>
{tag(s, "WALK IN · THE BORE ↑", "left: 560px; bottom: 120px")}'''

def board(st, view):
    s = ST[st]
    img = IMG[st if view == "bore" else st + "_base"]
    title = f'Mockup {s["n"]} — {s["name"]} — {"Inside the Bore" if view == "bore" else "Base camp"}'
    hud = bore_hud(s) if view == "bore" else base_hud(s)
    alt = f'{s["name"]} style, first-person ' + ("view inside the mining tunnel: broken first block layer, second layer under fire, deeper layers beyond" if view == "bore" else "view of the base camp pit with workshop, refinery and the tunnel entrance")
    fn = f'{s["file"]}.dc.html' if view == "bore" else f'{s["file"]}Base.dc.html'
    body = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="{s["fontq"]}">
<style>
body{{margin:0}}
a{{color:#666}}a:hover{{color:#333}}
</style>
</helmet>
<div style="width: 1280px; height: 720px; position: relative; overflow: hidden; background: #000; font-family: {s["body"]}">
<img src="{img}" alt="{alt}" style="position: absolute; inset: 0; width: 1280px; height: 720px; object-fit: cover">
{hud}
<div style="position: absolute; right: 24px; bottom: 24px; padding: 6px 10px; {P(s)}; font-size: 13px; color: {s["mu"]}; letter-spacing: 1px">MOCKUP {s["n"]} · {s["name"].upper()}</div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":1280,"height":720}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''
    open(os.path.join(OUT, fn), "w").write(body)
    return fn

files = []
for st in ["toon", "voxel", "low", "neon", "ps1"]:
    files.append((board(st, "bore"), board(st, "base"), ST[st]))
json.dump([[a, b, s["name"], s["n"]] for a, b, s in files], open("/tmp/claude-0/s/468395610295/scratchpad/boards.json", "w"))
print(files and [f[:2] for f in files])
