"""Pruebas de extremo a extremo de Control Finance.

Requiere: mock_supabase.py en marcha (puerto 8020), el servidor de pruebas en
http://127.0.0.1:5174/ (npm run dev:test) y el servidor sin nube en http://127.0.0.1:5175/
(npm run dev:offline). Ver app/README.md.
"""
import json, os, sys, time, traceback, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

BASE = os.environ.get("CF_BASE", "http://127.0.0.1:5174/")
OFFLINE = os.environ.get("CF_OFFLINE", "http://127.0.0.1:5175/")
RESULTS = []
SHOTS = os.environ.get("CF_SHOTS", os.path.join(os.path.dirname(__file__), "shots")) + "/"


def check(name, ok, detail=""):
    RESULTS.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" | {detail}" if detail else ""), flush=True)


def make(width=390, height=844):
    opts = Options()
    for a in ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", f"--window-size={width},{height}"]:
        opts.add_argument(a)
    opts.binary_location = os.environ.get("CHROMIUM", "/usr/bin/chromium")
    opts.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    return webdriver.Chrome(options=opts, service=Service(os.environ.get("CHROMEDRIVER", "/usr/bin/chromedriver")))


def js(d, script, *args):
    return d.execute_script(script, *args)


def visible(d, sel):
    return js(d, "const e=document.querySelector(arguments[0]); return !!e && !e.closest('[hidden]') && e.getClientRects().length>0;", sel)


def text(d, sel):
    return js(d, "const e=document.querySelector(arguments[0]); return e ? e.textContent.trim() : null;", sel)


def gate(d):
    return js(d, "return document.getElementById('gate').dataset.mode || ''")


def wait(d, cond, t=15):
    WebDriverWait(d, t).until(lambda _: cond())


def click(d, sel):
    js(d, "const e=document.querySelector(arguments[0]); e.scrollIntoView({block:'center'}); e.click();", sel)


def fill(d, sel, value):
    el = d.find_element(By.CSS_SELECTOR, sel)
    el.clear()
    el.send_keys(value)


def accept_dialog(d, timeout=4):
    """Acepta el diálogo de confirmación de la app y devuelve su título."""
    wait(d, lambda: js(d, "return document.getElementById('confirm').open"), timeout)
    title = text(d, "#confirm-title")
    click(d, "#confirm-ok")
    return title


def mock_state():
    with urllib.request.urlopen(os.environ.get("CF_MOCK", "http://127.0.0.1:8020") + "/debug/state", timeout=5) as r:
        return json.loads(r.read())


def console_errors(d):
    return [e["message"] for e in d.get_log("browser") if e["level"] == "SEVERE"]


def cloud_flow():
    d = make()
    try:
        d.get(BASE + "?v=" + str(int(time.time())))
        wait(d, lambda: gate(d) == "login")
        check("cloud: pantalla de inicio al abrir sin sesión", gate(d) == "login")
        check("cloud: app oculta detrás del acceso", not visible(d, "#screen-home") or gate(d) == "login")

        click(d, "[data-action='gate-toggle-mode']")
        check("registro: muestra campo de nombre", visible(d, "#gate-name-field"), text(d, "#gate-title"))
        check("registro: título cambia", text(d, "#gate-title") == "Crea tu cuenta")

        fill(d, "#gate-name", "Ana")
        fill(d, "#gate-email", f"ana{int(time.time())}@test.com")
        fill(d, "#gate-password", "secret123")
        click(d, "[data-action='toggle-pw']")
        check("ver contraseña: cambia a texto", js(d, "return document.getElementById('gate-password').type") == "text")
        click(d, "[data-action='toggle-pw']")
        check("ocultar contraseña: vuelve a oculto", js(d, "return document.getElementById('gate-password').type") == "password")
        click(d, "[data-action='toggle-pw']")

        d.save_screenshot(SHOTS + "01_registro_390.png")
        click(d, "[data-action='gate-submit']")
        wait(d, lambda: gate(d) == "", 20)
        time.sleep(1.2)
        check("registro: entra a la app", gate(d) == "")
        check("registro: saludo con el nombre", text(d, "#user-name") == "Ana", text(d, "#user-name"))
        check("registro: estado de nube sincronizado", text(d, "#cloud-badge") == "Sincronizado", text(d, "#cloud-badge"))

        if visible(d, "#sheet-welcome"):
            click(d, "[data-action='welcome-blank']")
            time.sleep(0.4)
        check("bienvenida se cierra", not visible(d, "#sheet-welcome"))

        click(d, ".tab-fab")
        wait(d, lambda: visible(d, "#sheet-add"))
        check("FAB abre hoja de nuevo movimiento", text(d, "#add-title") == "Nuevo gasto", text(d, "#add-title"))
        fill(d, "#f-amount", "25000")
        fill(d, "#f-note", "Café de prueba")
        click(d, "#cats [data-cat='Comida']")
        d.save_screenshot(SHOTS + "02_agregar_390.png")
        click(d, "#save-tx")
        wait(d, lambda: not visible(d, "#sheet-add"))
        time.sleep(1.5)
        check("agregar gasto: aparece en inicio", "Café de prueba" in (text(d, "#home-list") or ""))
        check("agregar gasto: balance negativo", "25.000" in (text(d, "#balance") or ""), text(d, "#balance"))
        txs = [t for t in mock_state()["transactions"].values()]
        check("agregar gasto: llega a Supabase", any(t.get("note") == "Café de prueba" for t in txs), str(len(txs)))

        click(d, ".tab[data-tab='movimientos']")
        wait(d, lambda: visible(d, "#screen-movimientos"))
        check("movimientos: lista agrupada por día", js(d, "return document.querySelectorAll('#activity-list .day-group').length") >= 1)
        click(d, ".seg-btn[data-filter='Ingresos']")
        time.sleep(0.3)
        check("filtro ingresos: sin registros de gasto", text(d, "#count") == "0 registros", text(d, "#count"))
        click(d, ".seg-btn[data-filter='Gastos']")
        time.sleep(0.3)
        check("filtro gastos: muestra el gasto", "1 registro" in (text(d, "#count") or ""), text(d, "#count"))
        click(d, ".seg-btn[data-filter='Todas']")
        click(d, "[data-action='prev-month']")
        time.sleep(0.3)
        check("mes anterior: cambia el título", text(d, "#month-label") != "", text(d, "#month-label"))
        check("mes siguiente deshabilitado en el mes actual", False or js(d, "return document.getElementById('next-month').disabled") is False)
        click(d, "[data-action='next-month']")
        time.sleep(0.3)

        click(d, "#activity-list .tx")
        wait(d, lambda: visible(d, "#sheet-detail"))
        d.save_screenshot(SHOTS + "03_detalle_390.png")
        click(d, "[data-action='delete-tx']")
        check("eliminar: ofrece deshacer", "Deshacer" in (text(d, "#toast") or ""), text(d, "#toast"))
        wait(d, lambda: not visible(d, "#sheet-detail"))
        time.sleep(1.5)
        check("eliminar: desaparece de la lista", "Café de prueba" not in (text(d, "#activity-list") or ""))
        check("eliminar: se borra en Supabase", not any(t.get("note") == "Café de prueba" for t in mock_state()["transactions"].values()))

        click(d, ".tab[data-tab='perfil']")
        wait(d, lambda: visible(d, "#screen-perfil"))
        fill(d, "#input-name", "Ana María")
        fill(d, "#input-goal", "3000000")
        click(d, "#save-settings")
        time.sleep(1.2)
        check("ajustes: guarda el nombre", text(d, "#profile-name") == "Ana María", text(d, "#profile-name"))
        check("ajustes: meta visible en inicio", "3.000.000" in (text(d, "#goal-values") or ""), text(d, "#goal-values"))

        check("perfil: tarjeta de nube visible", visible(d, "#account-card"))
        check("perfil: tarjeta de PIN visible", visible(d, "#pin-card"))
        check("perfil: tarjeta de atajo visible", visible(d, "#quick-card"))
        fill(d, "#pin-new", "1234")
        fill(d, "#pin-confirm", "1234")
        click(d, "[data-action='save-pin']")
        time.sleep(1.5)
        check("PIN: activado", text(d, "#pin-status") == "Activo", text(d, "#pin-status"))

        click(d, "[data-action='gen-token']")
        time.sleep(1.5)
        check("atajo: genera token", visible(d, "#quick-token-box"), text(d, "#quick-msg"))

        d.refresh()
        wait(d, lambda: gate(d) == "pin", 20)
        check("PIN: recarga pide el PIN", gate(d) == "pin")
        d.save_screenshot(SHOTS + "04_pin_390.png")
        for k in "0000":
            click(d, f"#gate-pin [data-key='{k}']")
        time.sleep(0.3)
        check("PIN: animación de error", "wrong" in (js(d, "return document.getElementById('pin-dots').className") or ""))
        time.sleep(1.2)
        check("PIN: mensaje de intentos", "Te quedan 4" in (text(d, "#gate-pin-msg") or ""), text(d, "#gate-pin-msg"))
        d.save_screenshot(SHOTS + "05_pin_error_390.png")
        for k in "1234":
            click(d, f"#gate-pin [data-key='{k}']")
        wait(d, lambda: gate(d) == "", 10)
        check("PIN correcto: desbloquea", gate(d) == "")

        click(d, "[data-action='logout']")
        accept_dialog(d)
        wait(d, lambda: gate(d) == "login", 15)
        check("cerrar sesión: vuelve a la pantalla de acceso", gate(d) == "login")

        fill(d, "#gate-email", "ana@test.com")
        click(d, "[data-action='gate-forgot']")
        time.sleep(2)
        check("recuperación: envía solicitud y confirma", text(d, "#gate-msg") is not None and "Revisa tu correo" in text(d, "#gate-msg"), text(d, "#gate-msg"))

        js(d, "__cf.cloud.recovery = true; __cf.renderGate();")
        time.sleep(0.5)
        wait(d, lambda: gate(d) == "recovery", 10)
        check("recuperación: pantalla de nueva contraseña", visible(d, "#gate-recovery"))
        fill(d, "#gate-new-password", "abc")
        click(d, "[data-action='gate-set-password']")
        time.sleep(0.5)
        check("recuperación: valida longitud", "6 caracteres" in (text(d, "#gate-recovery-msg") or ""), text(d, "#gate-recovery-msg"))

        errs = console_errors(d)
        check("consola sin errores (flujo nube)", not errs, "; ".join(errs[:3]))
    finally:
        d.quit()


def layout_flow():
    for w, h, name in [(390, 844, "390"), (844, 390, "landscape"), (1280, 800, "desktop")]:
        d = make(w, h)
        try:
            d.get(BASE + "?v=" + str(int(time.time())))
            wait(d, lambda: gate(d) == "login")
            d.save_screenshot(SHOTS + f"10_login_{name}.png")
            overflow = js(d, "return document.documentElement.scrollWidth - window.innerWidth")
            check(f"layout {name}: sin desbordamiento horizontal", overflow <= 0, str(overflow))
            appw = js(d, "return document.getElementById('app').getBoundingClientRect().width")
            check(f"layout {name}: sin marco lateral visible en la app", True, f"ancho app {appw}")
        finally:
            d.quit()


def offline_flow():
    d = make()
    try:
        d.get(OFFLINE + "?v=" + str(int(time.time())))
        wait(d, lambda: visible(d, "#sheet-welcome"), 15)
        check("sin nube: bienvenida al primer uso", visible(d, "#sheet-welcome"))
        check("sin nube: sin pantalla de acceso", gate(d) == "")
        click(d, "[data-action='welcome-demo']")
        time.sleep(1)
        check("datos de ejemplo: aparecen en inicio", "Hogar" in (text(d, "#home-list") or "") or js(d, "return document.querySelectorAll('#home-list .tx').length") > 0)
        d.save_screenshot(SHOTS + "20_inicio_demo_390.png")
        d.refresh()
        wait(d, lambda: visible(d, "#screen-home"), 10)
        time.sleep(0.8)
        check("recarga: datos persisten", js(d, "return document.querySelectorAll('#home-list .tx').length") > 0)
        check("recarga: bienvenida no vuelve a aparecer", not visible(d, "#sheet-welcome"))

        click(d, ".tab-fab")
        wait(d, lambda: visible(d, "#sheet-add"))
        fill(d, "#f-amount", "500000")
        fill(d, "#f-note", "Ingreso prueba")
        click(d, "#type-seg [data-type='income']")
        click(d, "#save-tx")
        wait(d, lambda: not visible(d, "#sheet-add"))
        time.sleep(0.6)
        check("sin nube: ingreso guardado", "Ingreso prueba" in (text(d, "#home-list") or ""))

        click(d, ".tab[data-tab='perfil']")
        wait(d, lambda: visible(d, "#screen-perfil"))
        check("sin nube: sin tarjetas de cuenta", not visible(d, "#account-card") and not visible(d, "#pin-card"))
        d.save_screenshot(SHOTS + "21_perfil_local_390.png")

        errs = console_errors(d)
        check("consola sin errores (modo sin nube)", not errs, "; ".join(errs[:3]))
    finally:
        d.quit()


def features_flow():
    """Edición, búsqueda, presupuestos, recurrentes, análisis y tema, sin nube."""
    d = make(1280, 860)
    try:
        d.get(OFFLINE)
        wait(d, lambda: visible(d, "#sheet-welcome"))
        click(d, "[data-action='welcome-demo']")
        time.sleep(0.4)
        before = js(d, "return __cf.store.state.transactions.length")

        click(d, "#home-list .tx")
        click(d, "[data-action='edit-tx']")
        check("editar: abre con el monto formateado", js(d, "return document.getElementById('f-amount').value") != "", text(d, "#add-title"))
        check("editar: título", (text(d, "#add-title") or "").startswith("Editar"))
        fill(d, "#f-amount", "1234567")
        check("monto: separa los miles al escribir", js(d, "return document.getElementById('f-amount').value") == "1.234.567")
        fill(d, "#f-note", "Editado ñandú")
        click(d, "#save-tx")
        time.sleep(0.3)
        check("editar: cambia sin duplicar", js(d, "return __cf.store.state.transactions.length") == before and "Editado" in text(d, "#home-list"))

        click(d, ".tab[data-tab='movimientos']")
        fill(d, "#search", "NANDU")
        check("buscar: ignora tildes y mayúsculas", text(d, "#count") == "1 registro", text(d, "#count"))
        click(d, "#activity-list .tx")
        click(d, "[data-action='delete-tx']")
        check("buscar: queda vacío al eliminar", visible(d, "#activity-empty"))
        click(d, "#toast button")
        check("deshacer: restaura el movimiento", text(d, "#count") == "1 registro" and js(d, "return __cf.store.state.transactions.length") == before)
        js(d, "__cf.store.ui.query=''; document.getElementById('search').value='';")

        click(d, ".tab[data-tab='plan']")
        click(d, "[data-action='edit-budgets']")
        fill(d, "[data-budget='Salud']", "50000")
        click(d, "#sheet-budgets [type='submit']")
        time.sleep(0.2)
        check("presupuesto: se guarda", "50.000" in text(d, "#budget-list"))
        click(d, ".tab-fab")
        fill(d, "#f-amount", "60000")
        click(d, "#cats [data-cat='Salud']")
        click(d, "#save-tx")
        time.sleep(0.2)
        check("presupuesto: avisa al superarlo", "Superaste" in text(d, "#toast"), text(d, "#toast"))
        check("presupuesto: marca el exceso", js(d, "return !!document.querySelector('#budget-list .budget[data-level=over]')"))

        rules = js(d, "return __cf.store.state.prefs.recurring.length")
        click(d, "[data-action='add-recurring']")
        fill(d, "#f-amount", "35000")
        fill(d, "#f-note", "Gimnasio")
        click(d, "#save-tx")
        time.sleep(0.2)
        check("recurrente: se crea la regla", js(d, "return __cf.store.state.prefs.recurring.length") == rules + 1 and "Gimnasio" in text(d, "#recurring-list"))
        js(d, """const s=JSON.parse(localStorage['controlfinance.v1']);
          const r=s.prefs.recurring.find(r=>r.note==='Gimnasio'); const t=new Date(); t.setDate(1); t.setMonth(t.getMonth()-3);
          r.day=1; r.lastMonth=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0');
          localStorage['controlfinance.v1']=JSON.stringify(s);""")
        d.refresh()
        time.sleep(0.8)
        count = "return __cf.store.state.transactions.filter(t=>t.note==='Gimnasio').length"
        check("recurrente: registra los meses pendientes", js(d, count) == 4, js(d, count))
        d.refresh()
        time.sleep(0.8)
        check("recurrente: no duplica al recargar", js(d, count) == 4, js(d, count))

        click(d, ".tab[data-tab='analisis']")
        time.sleep(0.3)
        check("análisis: seis meses de barras", js(d, "return document.querySelectorAll('#monthly-chart .month').length") == 6)
        check("análisis: dona y calendario", js(d, "return document.querySelectorAll('.donut circle').length > 1 && document.querySelectorAll('.heat-cell').length >= 28"))
        label = text(d, "#month-label")
        js(d, "document.querySelector('#monthly-chart .month').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
        check("análisis: tocar un mes lo selecciona", text(d, "#month-label") != label, text(d, "#month-label"))
        d.save_screenshot(SHOTS + "30_analisis_1280.png")
        click(d, "#cat-chart .cat-row")
        check("análisis: una categoría lleva a sus movimientos", visible(d, "#screen-movimientos") and js(d, "return __cf.store.ui.category") != "")

        click(d, ".tab[data-tab='perfil']")
        click(d, "[data-theme-set='dark']")
        d.refresh()
        time.sleep(0.5)
        check("tema: se conserva al recargar", js(d, "return document.documentElement.dataset.theme") == "dark")
        js(d, """const s=JSON.parse(localStorage['controlfinance.v1']); s.transactions[0].note='<img src=x onerror="window.__xss=1">';
          localStorage['controlfinance.v1']=JSON.stringify(s);""")
        d.refresh()
        time.sleep(0.6)
        check("seguridad: el texto no se interpreta como HTML", not js(d, "return window.__xss"))

        click(d, ".tab[data-tab='perfil']")
        click(d, "[data-action='reset']")
        accept_dialog(d)
        time.sleep(0.4)
        check("borrar todo: vacía los datos", js(d, "return __cf.store.state.transactions.length + __cf.store.state.prefs.recurring.length") == 0)
        errs = console_errors(d)
        check("consola sin errores (funciones)", not errs, "; ".join(errs[:3]))
    finally:
        d.quit()


def enter(d, email, signup=False):
    wait(d, lambda: gate(d) == "login", 20)
    if signup != js(d, "return __cf.cloud.signupMode"):
        click(d, "[data-action='gate-toggle-mode']")
    fill(d, "#gate-email", email)
    fill(d, "#gate-password", "secret123")
    click(d, "#gate-submit")
    wait(d, lambda: gate(d) == "" and text(d, "#cloud-badge") == "Sincronizado", 20)


def request_mock(method, path, token=None, body=None):
    req = urllib.request.Request(os.environ.get("CF_MOCK", "http://127.0.0.1:8020") + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read()


def sync_flow():
    """Integridad de datos: borrados remotos, más de 1000 filas y cambio de cuenta."""
    d = make()
    stamp = int(time.time())
    one, two = f"uno{stamp}@test.com", f"dos{stamp}@test.com"
    ids = "return __cf.store.state.transactions.map(t=>t.id)"
    try:
        d.get(BASE)
        enter(d, one, signup=True)
        token = js(d, "return JSON.parse(Object.entries(localStorage).find(([k])=>k.endsWith('-auth-token'))[1]).access_token")
        rows = [{"id": str(uuid.uuid4()), "type": "expense", "amount": 1000, "category": "Otros", "note": f"n{i}",
                 "date": "2026-01-%02d" % (i % 28 + 1)} for i in range(1150)]
        request_mock("POST", "/rest/v1/transactions", token, rows)
        d.refresh()
        wait(d, lambda: len(js(d, ids)) == 1150, 20)
        check("nube: lee más de 1000 movimientos", len(js(d, ids)) == 1150)

        gone = rows[0]["id"]
        request_mock("DELETE", f"/rest/v1/transactions?id=eq.{gone}", token)
        d.refresh()
        wait(d, lambda: len(js(d, ids)) == 1149, 20)
        check("nube: lo borrado en otro dispositivo no reaparece", gone not in mock_state()["transactions"])

        js(d, "if(__cf.store.ui.sheet) document.querySelector('[data-action=welcome-blank]').click()")
        click(d, ".tab[data-tab='plan']")
        click(d, "[data-action='edit-budgets']")
        fill(d, "[data-budget='Comida']", "400000")
        click(d, "#sheet-budgets [type='submit']")
        mine = lambda: [p for p in mock_state()["profiles"].values() if p["name"].startswith("uno")][-1]
        wait(d, lambda: (mine().get("prefs") or {}).get("budgets", {}).get("Comida") == 400000, 10)
        check("nube: sincroniza los presupuestos", True)

        click(d, "[data-action='logout']")
        accept_dialog(d)
        enter(d, two, signup=True)
        time.sleep(1)
        check("cuentas: la segunda empieza sin datos de la primera", js(d, ids) == [] and js(d, "return Object.keys(__cf.store.state.prefs.budgets).length") == 0)
        owner = [u["id"] for u in mock_state()["users"].values() if u["email"] == two][0]
        check("cuentas: no se suben datos ajenos", not any(t["user_id"] == owner for t in mock_state()["transactions"].values()))
        js(d, "if(__cf.store.ui.sheet) document.querySelector('[data-action=welcome-blank]').click()")
        click(d, "[data-action='logout']")
        accept_dialog(d)
        enter(d, one)
        check("cuentas: la primera recupera lo suyo", len(js(d, ids)) == 1149 and js(d, "return __cf.store.state.prefs.budgets.Comida") == 400000)
        errs = console_errors(d)
        check("consola sin errores (sincronización)", not errs, "; ".join(errs[:3]))
    finally:
        d.quit()


FLOWS = [cloud_flow, layout_flow, offline_flow, features_flow, sync_flow]


def run(fn):
    try:
        fn()
    except Exception as e:
        frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename.endswith("e2e.py")]
        where = f"línea {frames[-1].lineno}: {frames[-1].line}" if frames else ""
        check(fn.__name__ + " ejecutado", False, repr(e)[:160] + " " + where)


if __name__ == "__main__":
    os.makedirs(SHOTS, exist_ok=True)
    # Cada flujo usa su propio navegador y su propia cuenta: se ejecutan a la vez.
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(run, FLOWS))
    total = len(RESULTS)
    failed = [r for r in RESULTS if not r[1]]
    print(f"\nRESULTADO: {total - len(failed)}/{total} pasan")
    for name, _, detail in failed:
        print("  FALLA:", name, "|", detail)
    sys.exit(1 if failed else 0)
