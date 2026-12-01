"""Render standalone mobile previews from the actual technician templates."""
import re
from pathlib import Path
from flask import Flask, render_template

root = Path(__file__).resolve().parents[1]
app = Flask(__name__, template_folder=str(root / "templates"))
app.add_url_rule("/manifest", endpoint="pwa_manifest", view_func=lambda: "")
with app.test_request_context():
    shell = render_template("app_operativa_demo.html")
styles = "".join(re.findall(r"<style[^>]*>.*?</style>", shell, re.S))
for view, title in [("tcCatalog", "Manuales"), ("fieldWiring", "Eléctrico")]:
    section = re.search(fr'<section class="view" data-view="{view}".*?</section>', shell, re.S)[0]
    dialog = re.search(r'<dialog id="wireLight".*?</script>', shell, re.S)[0] if view == "fieldWiring" else ""
    content = (section + dialog).replace('class="view"', 'class="view active"').replace('src="/static/', 'src="../static/')
    out = root / "output"
    out.mkdir(exist_ok=True)
    (out / (view + ".html")).write_text(
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        + styles + '<body class="operations-ready"><div class="app"><header class="topbar"><span class="brand">HSC</span>'
        + '<div class="heading"><small class="eyebrow">TÉCNICO · HERRAMIENTAS</small><h1>' + title
        + '</h1></div></header><main>' + content + '</main></div></body>', encoding="utf-8")
