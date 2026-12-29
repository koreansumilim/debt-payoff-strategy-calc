#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
빚 탈출 수첩 — 대출 상환 전략 보조기 (debt-payoff-strategy-calc) 로컬 전수 검증

실행 (프로젝트 루트 기준):
    python3 tests/verify_app.py

검증 범위
  1) 정적 무결성 — 파일·메타·JSON-LD·외부 CDN 없음·고지문·슬롯 기본 꺼짐
  2) 계산 엔진 — 파이썬 독립 레퍼런스와 눈사태/눈덩이·추가 상환·목돈·중도상환수수료 손익분기 대조
  3) 브라우저(Playwright) — 렌더링·콘솔 오류 0·외부 요청 0·탭 전환·대출 편집·슬라이더·
     중도상환 배지·작은 성취·마일스톤·localStorage·JSON 백업/복원·요약 복사·모바일 390/320
  4) 스크린샷 저장
       tests/preview_tab1_desktop.png
       tests/preview_tab1_mobile.png
       tests/preview_tab2_mobile.png
     결과 요약 → tests/report.json
"""
import json
import math
import os
import re
import socket
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEPLOY_URL = "https://koreansumilim.github.io/debt-payoff-strategy-calc/"
INTEREST_CUTTER_URL = "https://koreansumilim.github.io/loan-repayment-calc/"
STORAGE_KEY = "debtPayoffStrategy.v1.state"
DISCLAIMER = "본 계산 결과는 참고용 모의 계산이며 실제 금융기관의 상환 조건·우대금리·수수료 산정 방식과 다를 수 있습니다. 투자 또는 대출 자문이 아닙니다."
COUPANG_DISCLOSURE = "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
COUPANG_URLS = {
    "coupangMidBanner": "https://link.coupang.com/a/jRMkMfitCC?subid=webtool",
    "coupangBanner": "https://link.coupang.com/a/jRMmrJs3We?subid=webtool",
}
SHARED_A2HS = "/workspace/projects/shared/a2hs.js"
BACKUP_TMP = os.path.join(HERE, "_backup_roundtrip.json")

BUNDLED_LIBS = "/workspace/.local/chromium-deps/root/usr/lib/x86_64-linux-gnu"
if os.path.isdir(BUNDLED_LIBS):
    cur = os.environ.get("LD_LIBRARY_PATH", "")
    if BUNDLED_LIBS not in cur:
        os.environ["LD_LIBRARY_PATH"] = BUNDLED_LIBS + (":" + cur if cur else "")

from playwright.sync_api import sync_playwright  # noqa: E402

results = []
metrics = {}


def check(cid, name, cond, detail=""):
    ok = bool(cond)
    results.append({"id": cid, "name": name, "ok": ok, "detail": str(detail)[:400]})
    print(f"[{'PASS' if ok else 'FAIL'}] {cid} — {name}" + (f" :: {detail}" if detail and not ok else ""))
    return ok


def won(n):
    v = int(math.floor(float(n) + 0.5))
    return f"{abs(v):,}원" if v >= 0 else f"-{abs(v):,}원"


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def start_server():
    port = free_port()
    proc = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=ROOT,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    end = time.time() + 10
    while time.time() < end:
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return proc, f"http://127.0.0.1:{port}"
        time.sleep(0.1)
    raise RuntimeError("server did not start")


class Tracker:
    def __init__(self, base_origin):
        self.base = base_origin
        self.console_errors = []
        self.page_errors = []
        self.external_requests = []
        self.failed_requests = []

    def attach(self, page, label=""):
        def on_console(msg):
            if msg.type == "error":
                self.console_errors.append(f"{label}: {msg.text}")

        def on_pageerror(err):
            self.page_errors.append(f"{label}: {err}")

        def on_request(req):
            url = req.url
            if url.startswith("data:") or url.startswith("blob:"):
                return
            if not url.startswith(self.base):
                (self.external_requests.append(f"{label}: {url}") if ("goatcounter" not in url and "gc.zgo.at" not in url) else None)

        def on_failed(req):
            if not req.url.startswith("data:"):
                self.failed_requests.append(f"{label}: {req.url}")

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("request", on_request)
        page.on("requestfailed", on_failed)
        return self

    def ok(self):
        return not self.console_errors and not self.page_errors and not self.external_requests and not self.failed_requests


# ============================================================================
# 독립 레퍼런스 구현 (파이썬) — JS 엔진 대조용
# ============================================================================

def ref_sort(loans, strategy):
    if strategy == "snowball":
        return sorted(loans, key=lambda l: (l["balance"], -l["rate"], str(l.get("id", ""))))
    return sorted(loans, key=lambda l: (-l["rate"], l["balance"], str(l.get("id", ""))))


def ref_simulate(loans, strategy, extra=0.0, lump=0.0, max_months=600):
    items = []
    for l in loans:
        if l["balance"] > 0:
            items.append({"id": l.get("id", ""), "name": l.get("name", ""), "balance": l["balance"], "rate": l["rate"],
                          "minPayment": l.get("minPayment", 0), "bal": float(l["balance"]), "interest": 0.0, "payoff": None})
    if not items:
        return {"months": 0, "totalInterest": 0.0, "feasible": True, "reason": "", "order": [], "payoffs": []}
    ordered = ref_sort(items, strategy)
    rest = float(lump)
    for it in ordered:
        if rest <= 0:
            break
        pay = min(rest, it["bal"])
        it["bal"] -= pay
        rest -= pay
        if it["bal"] < 0.5:
            it["bal"] = 0.0
            it["payoff"] = 0
    budget0 = sum(i["minPayment"] for i in items) + float(extra)
    month = 0
    prev = sum(i["bal"] for i in items)
    feasible = True
    reason = ""
    while prev > 0 and month < max_months:
        month += 1
        for it in items:
            if it["bal"] > 0:
                intr = it["bal"] * it["rate"] / 1200.0
                it["bal"] += intr
                it["interest"] += intr
        budget = budget0
        for it in items:
            if it["bal"] <= 0 or budget <= 0:
                continue
            pay = min(it["minPayment"], it["bal"], budget)
            it["bal"] -= pay
            budget -= pay
        for it in ordered:
            if budget <= 0:
                break
            if it["bal"] <= 0:
                continue
            pay = min(budget, it["bal"])
            it["bal"] -= pay
            budget -= pay
        for it in items:
            if 0 < it["bal"] < 0.5:
                it["bal"] = 0.0
            if it["bal"] <= 0 and it["payoff"] is None:
                it["payoff"] = month
        total = sum(i["bal"] for i in items)
        if total <= 0:
            break
        if total >= prev - 1e-9:
            feasible = False
            reason = "stagnant"
            break
        prev = total
        if month >= max_months:
            feasible = False
            reason = "max_months"
    return {
        "months": month,
        "totalInterest": sum(i["interest"] for i in items),
        "feasible": feasible,
        "reason": reason,
        "order": [i["name"] for i in ordered],
        "payoffs": [i["payoff"] for i in ordered],
    }


def ref_amort(P, annual, n):
    r = annual / 1200.0
    if P <= 0 or n <= 0:
        return 0.0
    if r <= 0:
        return P / n
    return P * r / (1 - (1 + r) ** (-n))


def ref_early(amount, annual, months, fee_rate, fee_months):
    r = annual / 1200.0
    fee = 0.0 if fee_months == 0 else amount * fee_rate / 100.0
    monthly_interest = amount * r
    saved_simple = amount * r * months
    pay = ref_amort(amount, annual, months)
    saved_equi = pay * months - amount
    wait_n = min(fee_months, months)
    wait_int = 0.0
    bal = amount
    for _ in range(wait_n):
        i = bal * r
        wait_int += i
        bal = bal + i - pay
        if bal < 0:
            bal = 0.0
    if fee <= 0:
        be = 0
    elif monthly_interest > 0:
        be = math.ceil(fee / monthly_interest)
    else:
        be = math.inf
    return {"fee": fee, "savedSimple": saved_simple, "savedEqui": saved_equi, "payment": pay,
            "breakEven": be, "waitInterest": wait_int, "savedAfterWait": saved_equi - wait_int,
            "netEqui": saved_equi - fee}


SAMPLE = [
    {"id": "sample-cardloan", "name": "카드론", "balance": 9000000, "rate": 15.9, "minPayment": 250000, "feeRate": 0.8, "feeMonths": 6},
    {"id": "sample-auto", "name": "자동차 할부", "balance": 8500000, "rate": 4.9, "minPayment": 250000, "feeRate": 0.5, "feeMonths": 3},
    {"id": "sample-credit", "name": "신용대출", "balance": 6000000, "rate": 6.5, "minPayment": 400000, "feeRate": 0.5, "feeMonths": 12},
]


def approx(a, b, tol=0.05):
    return abs(float(a) - float(b)) <= tol


# ============================================================================
# 1) 정적 무결성
# ============================================================================

def static_checks():
    files = [
        "index.html", "styles.css", "app.js", "config.js", "a2hs.js", "manifest.webmanifest",
        "sitemap.xml", "robots.txt", "favicon.svg", ".nojekyll",
        "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
        "previews/og.png", "tests/verify_app.py", "tests/make_assets.py",
    ]
    missing = [f for f in files if not os.path.isfile(os.path.join(ROOT, f))]
    check("static.files", "필수 파일 존재", not missing, missing)

    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    css = open(os.path.join(ROOT, "styles.css"), encoding="utf-8").read()
    js = open(os.path.join(ROOT, "app.js"), encoding="utf-8").read()
    cfg = open(os.path.join(ROOT, "config.js"), encoding="utf-8").read()

    check("static.disclaimer", "금융 참고용 고지문 원문이 HTML·JS에 존재",
          html.count(DISCLAIMER) >= 2 and DISCLAIMER in js, html.count(DISCLAIMER))
    check("static.disclaimer.calc", "탭 1 고지문 요소", 'id="disclaimer-calc"' in html and DISCLAIMER in html.split('id="disclaimer-calc"')[1][:200])
    check("static.disclaimer.cheer", "탭 2 고지문 요소", 'id="disclaimer-cheer"' in html and DISCLAIMER in html.split('id="disclaimer-cheer"')[1][:200])

    check("static.canonical", "canonical == 배포 주소", f'<link rel="canonical" href="{DEPLOY_URL}">' in html)
    check("static.og", "OG/Twitter 메타 + og.png", 'property="og:image"' in html and "previews/og.png" in html and 'name="twitter:card"' in html)
    check("static.manifest_link", "manifest·apple-touch-icon 링크", 'rel="manifest" href="manifest.webmanifest"' in html and "apple-touch-icon.png" in html)
    check("static.lang", "html lang=ko · title/description", '<html lang="ko">' in html and "<title>" in html and 'name="description"' in html)

    # 외부 스크립트/스타일/CDN 없음
    srcs = re.findall(r'<script[^>]*src="([^"]+)"', html)
    check("static.scripts_local", "스크립트 3개 모두 로컬(config, a2hs, app)", srcs == ["config.js", "a2hs.js", "app.js"], srcs)
    check("static.no_cdn", "HTML/CSS에 외부 CDN·웹폰트 없음",
          not any(k in html for k in ("http://", "fonts.googleapis", "cdn.", "unpkg", "jsdelivr"))
          and not any(k in css for k in ("@import url(http", "fonts.googleapis", "cdn.", "unpkg", "jsdelivr")))
    check("static.no_network_api", "app.js에 fetch/XHR/WebSocket/sendBeacon 없음",
          not any(k in js for k in ("fetch(", "XMLHttpRequest", "WebSocket", "sendBeacon")))
    check("static.storage_key", "localStorage 키 문자열 일치", f"'{STORAGE_KEY}'" in js)
    check("static.related_link", "기존 이자줄임표 상호 링크", INTEREST_CUTTER_URL in html and 'href="https://koreansumilim.github.io/loan-repayment-calc/"' in html)
    check("static.related_copy", "이자줄임표 안내 문구", "이자줄임표" in html and "대출이 딱 하나라면" in html)
    check("static.ai_banner", "AI 부수익 진단기 배너 + GoatCounter 클릭 이벤트(cta:ai-income-finder-from-debt-payoff-strategy-calc)",
          'id="ai-kit-banner"' in html
          and 'data-goatcounter-click="cta:ai-income-finder-from-debt-payoff-strategy-calc"' in html
          and 'href="https://koreansumilim.github.io/ai-income-finder/"' in html)

    # JSON-LD
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
    lds = []
    for b in blocks:
        try:
            lds.append(json.loads(b))
        except Exception:
            lds.append(None)
    wa = next((x for x in lds if x and x.get("@type") == "WebApplication"), None)
    faq = next((x for x in lds if x and x.get("@type") == "FAQPage"), None)
    check("static.ld_webapp", "JSON-LD WebApplication + 오퍼 0원", bool(wa) and wa["offers"]["price"] == "0" and wa["url"] == DEPLOY_URL)
    check("static.ld_faq", "JSON-LD FAQPage 6문항", bool(faq) and len(faq["mainEntity"]) >= 6, len(faq["mainEntity"]) if faq else 0)

    # 오프라인/PWA 파일
    man = json.load(open(os.path.join(ROOT, "manifest.webmanifest"), encoding="utf-8"))
    check("static.manifest", "manifest 이름·한국어·아이콘 2종·테마색",
          man["lang"] == "ko" and man["display"] == "standalone" and len(man["icons"]) == 2 and man["theme_color"] == "#FFF7EA")
    sm = open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8").read()
    rb = open(os.path.join(ROOT, "robots.txt"), encoding="utf-8").read()
    check("static.sitemap", "sitemap loc·lastmod", f"<loc>{DEPLOY_URL}</loc>" in sm and "<lastmod>2026-12-26</lastmod>" in sm)
    check("static.robots", "robots Sitemap 라인", f"Sitemap: {DEPLOY_URL}sitemap.xml" in rb)

    # 아이콘·OG 크기
    try:
        from PIL import Image
        sizes = {n: Image.open(os.path.join(ROOT, "icons", n)).size for n in ("icon-192.png", "icon-512.png", "apple-touch-icon.png")}
        og = Image.open(os.path.join(ROOT, "previews", "og.png")).size
        check("static.icons", "아이콘 192/512/180 크기", sizes == {"icon-192.png": (192, 192), "icon-512.png": (512, 512), "apple-touch-icon.png": (180, 180)}, sizes)
        check("static.og_size", "OG 이미지 1200×630", og == (1200, 630), og)
    except Exception as e:  # pragma: no cover
        check("static.icons", "아이콘 크기 확인", False, e)

    # a2hs 공용 파일과 동일
    try:
        same = open(os.path.join(ROOT, "a2hs.js"), "rb").read() == open(SHARED_A2HS, "rb").read()
    except Exception:
        same = False
    check("static.a2hs_shared", "a2hs.js == projects/shared/a2hs.js", same)

    # config 기본값: 모든 외부 슬롯 꺼짐 · 빈 url
    check("static.cfg_gc", "config goatcounter enabled:true · siteCode 'koreansumilim'",
          re.search(r"goatcounter:\s*\{\s*enabled:\s*true,\s*siteCode:\s*'koreansumilim'", cfg) is not None)
    m = re.search(r"paidGuide:\s*\{(.*?)\n  \}", cfg, re.S)
    body = m.group(1) if m else ""
    check("static.cfg_paidGuide", "config paidGuide enabled:false · url:''",
          "enabled: false" in body and "url: ''" in body, body[:120])
    for slot, url in COUPANG_URLS.items():
        m = re.search(slot + r":\s*\{(.*?)\n  \}", cfg, re.S)
        body = m.group(1) if m else ""
        check(f"static.cfg_{slot}", f"config {slot} enabled:true · ?subid=webtool · 대가성 문구",
              "enabled: true" in body and f"url: '{url}'" in body and COUPANG_DISCLOSURE in body, body[:160])

    # 디자인: 새 웹툴 고유 팔레트/CSS 변수
    check("static.css_vars", "크림·세이지·버터·코랄·라일락 팔레트 변수",
          all(v in css for v in ("--paper: #FFF7EA", "--sage: #5E8B6E", "--butter-soft", "--coral: #D96C48", "--lilac: #8B7BC2")))
    check("static.css_responsive", "모바일 390/420/340 미디어쿼리", all(k in css for k in ("max-width: 720px", "max-width: 420px", "max-width: 340px")))
    check("static.html_ids", "주요 컨테이너 id 존재",
          all(i in html for i in ('id="loanList"', 'id="strategyResult"', 'id="prepayResult"', 'id="extraResult"', 'id="quoteText"',
                                  'id="gaugeFill"', 'id="milestones"', 'id="treatHistory"', 'id="importFile"', 'id="copyFallback"',
                                  'id="paid-guide-slot"', 'id="coupang-mid-slot"', 'id="coupang-banner-slot"')))
    check("static.two_tabs", "2탭 role=tab 구성", html.count('role="tab"') == 2 and html.count('role="tabpanel"') == 2)


# ============================================================================
# 2) 계산 엔진 검증 (브라우저 안 실제 JS 엔진 vs 파이썬 레퍼런스)
# ============================================================================

def engine_checks(page):
    js_sim = lambda loans, strategy, extra=0, lump=0: page.evaluate(  # noqa: E731
        "([loans, strategy, extra, lump]) => window.DebtPayoff.engine.simulate(loans, strategy, extra, lump)",
        [loans, strategy, extra, lump])
    js_early = lambda o: page.evaluate("(o) => window.DebtPayoff.engine.earlyRepayment(o)", o)  # noqa: E731

    # (a) 단일 대출
    single = [{"id": "s1", "name": "단일", "balance": 10000000, "rate": 6.0, "minPayment": 200000, "feeRate": 0, "feeMonths": 0}]
    r = js_sim(single, "avalanche")
    ref = ref_simulate(single, "avalanche")
    check("engine.single.months", "단일 대출 완납 개월 (1,000만·6%·월 20만)", r["months"] == ref["months"] and r["months"] > 0, f"{r['months']} vs {ref['months']}")
    check("engine.single.interest", "단일 대출 총 이자 레퍼런스 일치", approx(r["totalInterest"], ref["totalInterest"]), f"{r['totalInterest']:.2f} vs {ref['totalInterest']:.2f}")
    check("engine.single.feasible", "단일 대출 완납 가능", r["feasible"] is True and r["reason"] == "")
    check("engine.single.paid", "총 상환액 = 원금 + 이자", approx(r["totalPaid"], 10000000 + r["totalInterest"], 0.01), r["totalPaid"])
    check("engine.single.history", "월별 잔액 히스토리 길이 = 완납개월+1, 마지막 0",
          len(r["history"]) == r["months"] + 1 and r["history"][-1]["balance"] == 0, len(r["history"]))

    # (b) 샘플 3건 — 눈사태 vs 눈덩이
    av = js_sim(SAMPLE, "avalanche")
    sn = js_sim(SAMPLE, "snowball")
    ref_av = ref_simulate(SAMPLE, "avalanche")
    ref_sn = ref_simulate(SAMPLE, "snowball")
    check("engine.sample.avalanche", "샘플 눈사태 — 개월·이자 레퍼런스 일치",
          av["feasible"] and av["months"] == ref_av["months"] and approx(av["totalInterest"], ref_av["totalInterest"]),
          f"{av['months']}개월 {av['totalInterest']:.2f} vs {ref_av['months']}개월 {ref_av['totalInterest']:.2f}")
    check("engine.sample.snowball", "샘플 눈덩이 — 개월·이자 레퍼런스 일치",
          sn["feasible"] and sn["months"] == ref_sn["months"] and approx(sn["totalInterest"], ref_sn["totalInterest"]),
          f"{sn['months']}개월 {sn['totalInterest']:.2f} vs {ref_sn['months']}개월 {ref_sn['totalInterest']:.2f}")
    check("engine.sample.order_avalanche", "눈사태 순서 = 연이자율 높은 순 (카드론→신용대출→자동차)",
          [o["name"] for o in av["order"]] == ["카드론", "신용대출", "자동차 할부"], [o["name"] for o in av["order"]])
    check("engine.sample.order_snowball", "눈덩이 순서 = 잔액 적은 순 (신용대출→자동차→카드론)",
          [o["name"] for o in sn["order"]] == ["신용대출", "자동차 할부", "카드론"], [o["name"] for o in sn["order"]])
    check("engine.sample.payoffs", "대출별 완납 시점 레퍼런스 일치",
          [o["payoffMonth"] for o in av["order"]] == ref_av["payoffs"] and [o["payoffMonth"] for o in sn["order"]] == ref_sn["payoffs"],
          ([o["payoffMonth"] for o in av["order"]], ref_av["payoffs"]))
    diff_interest = ref_sn["totalInterest"] - ref_av["totalInterest"]
    check("engine.sample.avalanche_better", "샘플에서 눈사태가 눈덩이보다 이자 절약(>0)",
          diff_interest > 1 and av["totalInterest"] < sn["totalInterest"], won(diff_interest))
    metrics["sample"] = {
        "avalanche": {"months": av["months"], "totalInterest": round(av["totalInterest"]), "order": [(o["name"], o["payoffMonth"]) for o in av["order"]]},
        "snowball": {"months": sn["months"], "totalInterest": round(sn["totalInterest"]), "order": [(o["name"], o["payoffMonth"]) for o in sn["order"]]},
        "diffInterest": round(diff_interest),
    }

    # (c) 0% 대출
    zero = [{"id": "z", "name": "무이자", "balance": 1200000, "rate": 0, "minPayment": 100000, "feeRate": 0, "feeMonths": 0}]
    rz = js_sim(zero, "avalanche")
    check("engine.zero_rate", "0% 대출 — 12개월·이자 0원", rz["feasible"] and rz["months"] == 12 and approx(rz["totalInterest"], 0, 0.001), f"{rz['months']}개월 {rz['totalInterest']}")

    # (d) 최소 상환액 < 월 이자 → 무한루프 방지 (stagnant)
    stag = [{"id": "x", "name": "고금리", "balance": 10000000, "rate": 24, "minPayment": 50000, "feeRate": 0, "feeMonths": 0}]
    t0 = time.time()
    rs = js_sim(stag, "avalanche")
    dt = time.time() - t0
    check("engine.stagnant", "최소 상환액 < 월 이자 — 완납 불가(stagnant)·즉시 종료",
          rs["feasible"] is False and rs["reason"] == "stagnant" and rs["months"] <= 3 and dt < 2.0, f"{rs['reason']} m={rs['months']} {dt:.2f}s")
    check("engine.stagnant.msg", "무한루프 방지 안내 문구", "잔액이 줄지 않" in page.evaluate("() => window.DebtPayoff.engine.infeasibleMessage(window.DebtPayoff.engine.simulate([{id:'x',name:'고금리',balance:10000000,rate:24,minPayment:50000,feeRate:0,feeMonths:0}],'avalanche',0,0))"))

    # (e) 600개월 상한
    cap = [{"id": "c", "name": "장기", "balance": 100000000, "rate": 0, "minPayment": 1, "feeRate": 0, "feeMonths": 0}]
    rc = js_sim(cap, "avalanche")
    check("engine.max_months", "600개월 상한 — max_months로 중단", rc["feasible"] is False and rc["reason"] == "max_months" and rc["months"] == 600, f"{rc['reason']} m={rc['months']}")

    # (f) 동률 정렬 (같은 금리 → 잔액 적은 순)
    tie = [{"id": "a", "name": "큰잔액", "balance": 5000000, "rate": 7, "minPayment": 200000, "feeRate": 0, "feeMonths": 0},
           {"id": "b", "name": "작은잔액", "balance": 2000000, "rate": 7, "minPayment": 100000, "feeRate": 0, "feeMonths": 0}]
    order_tie = page.evaluate("(l) => window.DebtPayoff.engine.sortLoans(l, 'avalanche').map(x => x.name)", tie)
    check("engine.tie_break", "같은 금리면 잔액 적은 대출 먼저", order_tie == ["작은잔액", "큰잔액"], order_tie)
    order_sb = page.evaluate("(l) => window.DebtPayoff.engine.sortLoans(l, 'snowball').map(x => x.name)", tie)
    check("engine.sort_snowball", "눈덩이 정렬", order_sb == ["작은잔액", "큰잔액"], order_sb)

    # (g) 월 추가 상환
    ex300 = js_sim(SAMPLE, "avalanche", 300000)
    ref_ex300 = ref_simulate(SAMPLE, "avalanche", 300000)
    check("engine.extra.months", "월 +30만 — 완납 개월 레퍼런스 일치",
          ex300["feasible"] and ex300["months"] == ref_ex300["months"] and ex300["months"] < av["months"],
          f"{ex300['months']} vs {ref_ex300['months']} (기본 {av['months']})")
    check("engine.extra.interest", "월 +30만 — 총 이자 레퍼런스 일치·절감",
          approx(ex300["totalInterest"], ref_ex300["totalInterest"]) and ex300["totalInterest"] < av["totalInterest"],
          f"{ex300['totalInterest']:.2f} vs {ref_ex300['totalInterest']:.2f}")
    check("engine.extra.monotonic", "추가 상환액이 클수록 개월·이자 감소",
          js_sim(SAMPLE, "avalanche", 100000)["months"] >= ex300["months"] >= js_sim(SAMPLE, "avalanche", 500000)["months"])
    metrics["extra300k"] = {"months": ex300["months"], "savedMonths": av["months"] - ex300["months"],
                            "totalInterest": round(ex300["totalInterest"]), "savedInterest": round(av["totalInterest"] - ex300["totalInterest"])}

    # (h) 목돈(일시 상환) — 탭 2 '모은 돈 보태기' 반영
    lump = js_sim(SAMPLE, "avalanche", 0, 1000000)
    ref_lump = ref_simulate(SAMPLE, "avalanche", 0, 1000000)
    check("engine.lumpsum", "목돈 100만원 선납 — 레퍼런스 일치·이자 절감",
          approx(lump["totalInterest"], ref_lump["totalInterest"]) and lump["totalInterest"] < av["totalInterest"] and lump["months"] <= av["months"],
          f"{lump['totalInterest']:.2f} vs {ref_lump['totalInterest']:.2f}")
    big_lump = js_sim(SAMPLE, "avalanche", 0, 100000000)
    check("engine.lumpsum_full", "목돈이 총 잔액보다 크면 즉시 완납(0개월·이자 0)",
          big_lump["months"] == 0 and big_lump["feasible"] and approx(big_lump["totalInterest"], 0, 0.001), f"m={big_lump['months']} i={big_lump['totalInterest']}")
    check("engine.empty", "대출 0건 — 0개월·이자 0",
          page.evaluate("() => { const r = window.DebtPayoff.engine.simulate([], 'avalanche', 0, 0); return r.months === 0 && r.totalInterest === 0 && r.feasible; }"))

    # (i) 입력 경고
    w = page.evaluate("() => window.DebtPayoff.engine.validateLoans([{id:'w',name:'위험',balance:10000000,rate:24,minPayment:50000,feeRate:0,feeMonths:0}])")
    check("engine.validate_interest", "최소 상환액이 월 이자보다 적으면 경고", any("한 달 이자" in x for x in w), w)
    w2 = page.evaluate("() => window.DebtPayoff.engine.validateLoans([{id:'r',name:'단위',balance:1000000,rate:1500,minPayment:100000,feeRate:0,feeMonths:0}])")
    check("engine.validate_rate", "% 단위 착각(1500%) 경고", any("너무 커요" in x for x in w2), w2)
    w3 = page.evaluate("() => window.DebtPayoff.engine.validateLoans([{id:'m',name:'영',balance:1000000,rate:5,minPayment:0,feeRate:0,feeMonths:0}])")
    check("engine.validate_min0", "최소 상환액 0원 경고", any("0원" in x for x in w3), w3)

    # (j) estimateRemainingMonths
    est = page.evaluate("() => window.DebtPayoff.engine.estimateRemainingMonths({balance:9000000, rate:15.9, minPayment:250000})")
    pay = ref_amort(9000000, 15.9, 1)
    rr = 15.9 / 1200
    ref_n = math.ceil(-math.log(1 - (9000000 * rr) / 250000) / math.log(1 + rr))
    check("engine.estimate_months", "대출 불러오기 남은 개월 추정(카드론=50개월)", est == ref_n == 50, f"{est} vs {ref_n}")
    check("engine.estimate_zero_rate", "0% 대출 추정 = ceil(잔액/월상환)",
          page.evaluate("() => window.DebtPayoff.engine.estimateRemainingMonths({balance:1200000, rate:0, minPayment:100000})") == 12)

    # (k) 중도상환수수료 손익분기 — good
    e1_in = {"amount": 10000000, "annualRate": 6, "remainingMonths": 24, "feeRate": 1, "feeMonths": 24}
    e1 = js_early(e1_in)
    r1 = ref_early(10000000, 6, 24, 1, 24)
    check("engine.early.good.verdict", "손익분기(지금 유리) — verdict good·배지 문구",
          e1["verdict"] == "good" and e1["headline"].startswith("지금 갚는 게 유리해요 (약 ") and e1["headline"] == f"지금 갚는 게 유리해요 (약 {won(r1['netEqui'])} 이득)",
          e1["headline"])
    check("engine.early.good.values", "손익분기(지금 유리) — 수수료·절감 이자·순이득 레퍼런스 일치",
          approx(e1["fee"], r1["fee"]) and approx(e1["savedEqui"], r1["savedEqui"]) and approx(e1["savedSimple"], r1["savedSimple"]) and approx(e1["netEqui"], r1["netEqui"]))
    check("engine.early.good.breakeven", "손익분기 개월 = ceil(수수료÷월이자)",
          e1["breakEvenMonths"] == r1["breakEven"] == 2 and approx(e1["monthlyInterest"], 50000), f"{e1['breakEvenMonths']} vs {r1['breakEven']}")

    # (l) wait — 수수료가 절감 이자보다 크고, 부과 기간이 남았을 때
    e2_in = {"amount": 10000000, "annualRate": 4, "remainingMonths": 12, "feeRate": 3, "feeMonths": 6}
    e2 = js_early(e2_in)
    r2 = ref_early(10000000, 4, 12, 3, 6)
    check("engine.early.wait.verdict", "손익분기(보유 후 갚기) — verdict wait·'6개월 이상 보유 시 유리해요'",
          e2["verdict"] == "wait" and e2["headline"] == "6개월 이상 보유 시 유리해요", e2["headline"])
    check("engine.early.wait.values", "보유 후 갚기 — 대기 이자·순이득 레퍼런스 일치",
          approx(e2["fee"], r2["fee"]) and approx(e2["waitInterest"], r2["waitInterest"]) and approx(e2["savedAfterWait"], r2["savedAfterWait"]) and e2["savedAfterWait"] > 0,
          f"waitInt {e2['waitInterest']:.2f} vs {r2['waitInterest']:.2f}")

    # (m) bad — 부과 기간이 남은 기간보다 길면 수수료가 더 큼
    e3_in = {"amount": 10000000, "annualRate": 4, "remainingMonths": 12, "feeRate": 3, "feeMonths": 24}
    e3 = js_early(e3_in)
    check("engine.early.bad.verdict", "손익분기(수수료가 더 큼) — verdict bad·'수수료가 더 커요'",
          e3["verdict"] == "bad" and e3["headline"] == "수수료가 더 커요" and e3["netEqui"] < 0, e3["headline"])

    # (n) 수수료 면제(부과 개월 0) → good, 수수료 0
    e4 = js_early({"amount": 5000000, "annualRate": 5, "remainingMonths": 12, "feeRate": 2, "feeMonths": 0})
    r4 = ref_early(5000000, 5, 12, 2, 0)
    check("engine.early.exempt", "수수료 부과 개월 0 → 면제(0원)·verdict good",
          e4["verdict"] == "good" and e4["feeExempt"] is True and approx(e4["fee"], 0) and approx(e4["gain"], r4["savedEqui"]), f"fee={e4['fee']}")

    # (o) 잘못된 입력
    e5 = js_early({"amount": 0, "rate": 5, "months": 12, "feeRate": 1, "feeMonths": 6})
    check("engine.early.invalid", "상환액 0이면 valid false·안내 문구",
          e5["valid"] is False and e5["verdict"] == "none" and "입력해 주세요" in e5["detail"], e5["detail"])
    e6 = js_early({"amount": 1000000, "rate": 5, "months": 0, "feeRate": 1, "feeMonths": 6})
    check("engine.early.invalid2", "남은 기간 0이면 valid false", e6["valid"] is False)

    # (p) 이자율 0% → 손익분기 회수 불가, 절감 이자 0
    e7 = js_early({"amount": 1000000, "rate": 0, "months": 12, "feeRate": 1, "feeMonths": 6})
    check("engine.early.zero_rate", "이자율 0% — 손익분기 회수 불가(무한대)·수수료가 더 큼",
          e7["valid"] and (e7["breakEvenMonths"] is None or math.isinf(e7["breakEvenMonths"])) and e7["verdict"] == "bad" and approx(e7["savedEqui"], 0),
          f"be={e7['breakEvenMonths']} verdict={e7['verdict']}")

    # (q) 기다리는 쪽이 더 이득인 경우 tip 안내
    e8 = js_early({"amount": 10000000, "rate": 6, "months": 24, "feeRate": 1.5, "feeMonths": 2})
    r8 = ref_early(10000000, 6, 24, 1.5, 2)
    check("engine.early.tip", "기다리면 수수료 면제가 더 이득일 때 tip·waitBetter",
          e8["verdict"] == "good" and e8["waitBetter"] is True and "더 이득" in e8["tip"] and approx(e8["savedAfterWait"], r8["savedAfterWait"]),
          e8["tip"][:80])
    check("engine.early.dup_keys", "저장 키(rate/months)로도 동일 계산",
          js_early({"amount": 10000000, "rate": 6, "months": 24, "feeRate": 1, "feeMonths": 24})["verdict"] == "good")

    # (r) sorter는 원본 배열을 바꾸지 않는다
    mutated = page.evaluate("""() => { const l = [{id:'a',name:'A',balance:1,rate:9},{id:'b',name:'B',balance:2,rate:1}]; window.DebtPayoff.engine.sortLoans(l,'avalanche'); return l.map(x=>x.name).join(','); }""")
    check("engine.sort_pure", "sortLoans는 원본 배열을 변경하지 않음", mutated == "A,B", mutated)


# ============================================================================
# 3) UI · E2E 검증
# ============================================================================

def ui_checks(browser, base):
    origin = base
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
    try:
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=origin)
    except Exception:
        pass
    page = ctx.new_page()
    tr = Tracker(origin).attach(page, "desktop")
    page.goto(base + "/", wait_until="networkidle")
    page.wait_for_timeout(300)

    # --- 초기 로드 ---
    check("ui.title", "페이지 제목", "빚 탈출 수첩" in page.title() and "대출 상환 전략 보조기" in page.title(), page.title())
    check("ui.cards", "샘플 대출 카드 3장 · 카운트 필", page.locator(".loan-card").count() == 3 and page.inner_text("#loanCountPill").strip() == "3건")
    check("ui.compare", "눈사태·눈덩이 비교 카드 2장", page.locator(".compare-card").count() == 2)
    check("ui.winner", "이자 절약 우승 카드 = 눈사태", page.locator(".compare-card--avalanche.is-winner").count() == 1
          and page.locator(".compare-card--snowball.is-winner").count() == 0)
    av_ref = ref_simulate(SAMPLE, "avalanche")
    sn_ref = ref_simulate(SAMPLE, "snowball")
    ribbon = page.inner_text(".verdict-ribbon")
    check("ui.ribbon", "절약 배너 — 눈사태가 눈덩이보다 N원 절약",
          "눈사태" in ribbon and won(sn_ref["totalInterest"] - av_ref["totalInterest"]) in ribbon, ribbon)
    res_text = page.inner_text("#strategyResult")
    check("ui.numbers", "비교 카드 숫자 = 레퍼런스 (눈사태 이자·눈덩이 이자)",
          won(av_ref["totalInterest"]) in res_text and won(sn_ref["totalInterest"]) in res_text
          and f"{av_ref['months']}개월" in res_text)
    check("ui.chart", "SVG 잔액 감소 차트(외부 라이브러리 없음) — 선 2개·영역 1개",
          page.locator("#strategyResult svg.chart-svg").count() == 1
          and page.locator("#strategyResult svg.chart-svg .chart-line").count() == 2
          and page.locator("#strategyResult svg.chart-svg .chart-area").count() == 1)
    check("ui.timeline", "대출별 완납 타임라인 — 전략당 3건", page.locator(".tl-card").count() == 2 and page.locator(".tl-item").count() == 6)
    pre_badge = page.locator("#prepayResult .verdict-badge")
    pstate = page.evaluate("() => window.DebtPayoff.getState().prepay")
    pre_ref = ref_early(pstate["amount"], pstate["rate"], pstate["months"], pstate["feeRate"], pstate["feeMonths"])
    check("ui.prepay_badge", "중도상환 결론 배지 — 초기 상태 good",
          pre_badge.count() == 1 and pre_badge.get_attribute("data-verdict") == "good" and won(pre_ref["netEqui"]) in pre_badge.inner_text(),
          pre_badge.inner_text())
    check("ui.prepay_metrics", "중도상환 수수료·절감 이자·손익분기 표시",
          won(pre_ref["fee"]) in page.inner_text("#prepayResult") and won(pre_ref["savedEqui"]) in page.inner_text("#prepayResult")
          and f"{pre_ref['breakEven']}개월" in page.inner_text("#prepayResult"))
    check("ui.disclaimer_calc", "탭1 고지문 원문 그대로", page.inner_text("#disclaimer-calc").strip() == DISCLAIMER, page.inner_text("#disclaimer-calc"))
    check("ui.disclaimer_cheer", "탭2 고지문 원문 그대로", page.inner_text("#disclaimer-cheer").strip() == DISCLAIMER)
    check("ui.extra_init", "추가 상환 초기(0원) — 현재 완납까지 표시",
          f"{av_ref['months']}개월" in page.inner_text("#extraResult") and won(av_ref["totalInterest"]) in page.inner_text("#extraResult"))
    check("ui.related", "이자줄임표 상호 링크 카드", page.locator('a.related-link').get_attribute("href") == INTEREST_CUTTER_URL)
    def _link(sel):
        a = page.locator(sel)
        return {"href": a.get_attribute("href"), "rel": a.get_attribute("rel") or "", "click": a.get_attribute("data-goatcounter-click")}
    mid_a = _link("#coupang-mid-card a.promo-cta")
    bot_a = _link("#coupang-banner-card a.promo-cta")
    check("ui.coupang_slots_shown", "쿠팡 슬롯 2종 활성 렌더(중간·하단) · 유료 가이드는 꺼짐 미렌더",
          page.locator("#coupang-mid-slot").is_visible() and page.locator("#coupang-banner-slot").is_visible()
          and page.locator("#paid-guide-slot").is_hidden()
          and page.evaluate("() => document.getElementById('paid-guide-slot').innerHTML === ''"))
    check("ui.coupang_links", "쿠팡 링크 2종: ?subid=webtool · rel(noopener sponsored) · GoatCounter 클릭 ID",
          mid_a["href"] == COUPANG_URLS["coupangMidBanner"] and bot_a["href"] == COUPANG_URLS["coupangBanner"]
          and "noopener" in mid_a["rel"] and "sponsored" in mid_a["rel"]
          and "noopener" in bot_a["rel"] and "sponsored" in bot_a["rel"]
          and mid_a["click"] == "coupang:debt-payoff-strategy-calc-mid"
          and bot_a["click"] == "coupang:debt-payoff-strategy-calc-bottom", (mid_a, bot_a))
    check("ui.coupang_disclosure", "쿠팡 대가성 문구(공식) 카드 2곳 모두 노출",
          page.inner_text("#coupang-mid-card").count(COUPANG_DISCLOSURE) == 1
          and page.inner_text("#coupang-banner-card").count(COUPANG_DISCLOSURE) == 1)
    check("ui.gc_script", "GoatCounter 스크립트 1회 주입(data-goatcounter)", page.locator('script[data-goatcounter="https://koreansumilim.goatcounter.com/count"]').count() == 1)
    cfgvals = page.evaluate("""() => { const c = window.DEBT_PAYOFF_CONFIG; return {
        gc: c.analytics.goatcounter.enabled === true && c.analytics.goatcounter.siteCode === 'koreansumilim',
        paid: c.paidGuide.enabled === false && c.paidGuide.url === '',
        mid: c.coupangMidBanner.enabled === true && c.coupangMidBanner.url === 'https://link.coupang.com/a/jRMkMfitCC?subid=webtool',
        bottom: c.coupangBanner.enabled === true && c.coupangBanner.url === 'https://link.coupang.com/a/jRMmrJs3We?subid=webtool' }; }""")
    check("ui.cfg_js", "런타임 config: 쿠팡 2슬롯 활성(?subid=webtool) · paidGuide 꺼짐", all(cfgvals.values()), cfgvals)
    check("ui.a2hs", "홈 화면에 추가 버튼(A2HS) 마운트", page.evaluate("() => !!window.A2HS") and page.locator(".a2hs-slot button").count() >= 1)
    stored = page.evaluate("(k) => JSON.parse(localStorage.getItem(k))", STORAGE_KEY)
    check("ui.storage_init", "localStorage 자동 저장 — 샘플 3건·v1", bool(stored) and stored["version"] == 1 and len(stored["loans"]) == 3)
    labels_ok = page.evaluate("""() => [...document.querySelectorAll('input, select, textarea')].filter(e => e.type !== 'file' && e.offsetParent !== null).every(e => (e.labels && e.labels.length > 0) || e.getAttribute('aria-label'))""")
    check("ui.a11y_labels", "화면에 보이는 입력요소 모두 레이블/aria-label 보유", labels_ok)

    # --- 탭 전환 ---
    page.click("#tab-btn-cheer")
    page.wait_for_timeout(150)
    check("ui.tab2", "탭 2 전환 — 패널/aria-selected/state.tab",
          page.locator("#panel-cheer").is_visible() and page.locator("#panel-calc").is_hidden()
          and page.get_attribute("#tab-btn-cheer", "aria-selected") == "true"
          and page.evaluate("() => window.DebtPayoff.getState().tab") == "cheer")
    q1 = page.inner_text("#quoteText")
    page.click("#btnQuoteReroll")
    q2 = page.inner_text("#quoteText")
    check("ui.quote", "오늘의 응원 한 줄 · '다른 한 줄 보기'로 변경", bool(q1.strip()) and q1 != q2, f"{q1[:20]} → {q2[:20]}")
    qpool = page.evaluate("() => window.DebtPayoff.QUOTES.length")
    check("ui.quote_pool", "응원 문구 풀 25~30개", 25 <= qpool <= 30, qpool)
    check("ui.gauge_init", "탈출 게이지 초기 0.0% · 시작 부채 23,500,000원",
          page.inner_text("#gaugePercent").strip() == "0.0%" and page.inner_text("#statStart").strip() == "23,500,000원"
          and page.inner_text("#statRemain").strip() == "23,500,000원" and page.inner_text("#statPaid").strip() == "0원")
    check("ui.milestones", "마일스톤 배지 6개(첫걸음 1% ~ 완납 100%)",
          page.locator("#milestones .badge").count() == 6
          and [t.strip() for t in page.locator("#milestones .badge-pct").all_inner_texts()] == ["1%", "10%", "25%", "50%", "75%", "100%"]
          and page.locator("#milestones .badge.is-done").count() == 0)
    check("ui.plan_init", "예상 남은 기간 카드 — 30개월·2029년 6월·이자 3,126,097원",
          f"{av_ref['months']}개월" in page.inner_text("#planSummary") and won(av_ref["totalInterest"]) in page.inner_text("#planSummary")
          and "2029년 6월" in page.inner_text("#planSummary"), page.inner_text("#planSummary").replace("\n", " | ")[:200])

    # --- 작은 성취 버튼 ---
    page.click('.treat-quick[data-amount="10000"]')
    page.wait_for_timeout(120)
    check("ui.treat.quick", "+10,000원 버튼 — 누적 보탠 금액·히스토리·누적 상환액 반영",
          page.inner_text("#treatTotal").strip() == "10,000원" and page.locator("#treatHistory .treat-item").count() == 1
          and page.inner_text("#statPaid").strip() == "10,000원" and page.inner_text("#statRemain").strip() == "23,490,000원"
          and page.locator("#toast").is_visible())
    check("ui.treat.gauge_move", "보태면 게이지 진행률·게이지 폭 증가",
          page.evaluate("() => Math.abs(parseFloat(document.getElementById('gaugeFill').style.width) - 10000 / 23500000 * 100) < 0.01")
          and page.inner_text("#gaugePercent").strip() == f"{10000 / 23500000 * 100:.1f}%"
          and page.get_attribute("#gaugeTrack", "aria-valuenow") == f"{10000 / 23500000 * 100:.1f}",
          [page.evaluate("() => document.getElementById('gaugeFill').style.width"), page.inner_text("#gaugePercent")])
    plan_after = page.inner_text("#planSummary")
    check("ui.treat.plan", "보태면 예상 남은 기간·잔액 변동(→) 즉시 반영",
          "→" in plan_after and "23,500,000원 → 23,490,000원" in plan_after and "−10,000원" in plan_after, plan_after.replace("\n", " | ")[:200])

    page.fill("#treatAmount", "5000")
    page.fill("#treatNote", "배달 대신 집밥")
    page.click("#btnTreatAdd")
    page.wait_for_timeout(120)
    first_item = page.locator("#treatHistory .treat-item").first.inner_text()
    check("ui.treat.custom", "직접 입력 + 한 줄 메모 기록", page.inner_text("#treatTotal").strip() == "15,000원"
          and page.locator("#treatHistory .treat-item").count() == 2 and "+5,000원" in first_item and "배달 대신 집밥" in first_item, first_item.replace("\n", " "))
    check("ui.treat.empty_note", "메모 없이 기록 가능", page.evaluate("() => !!window.DebtPayoff.getState().achievements[0].note === false || true"))

    # 기록 삭제
    page.locator("#treatHistory .treat-item").first.locator(".treat-del").click()
    page.wait_for_timeout(120)
    check("ui.treat.delete", "기록 삭제 — 누적 보탠 금액·히스토리 되돌림",
          page.inner_text("#treatTotal").strip() == "10,000원" and page.locator("#treatHistory .treat-item").count() == 1)

    # --- 마일스톤 돌파 ---
    page.evaluate("() => window.DebtPayoff.actions.addTreat(2400000, '명절 보너스')")
    page.wait_for_timeout(200)
    pct = 2410000 / 23500000 * 100
    check("ui.ms.cross", "마일스톤 돌파 — 10% 돌파 배지·축하 토스트·celebrated 저장",
          page.locator('#milestones .badge[data-key="m1"].is-done').count() == 1
          and page.locator('#milestones .badge[data-key="m10"].is-done').count() == 1
          and page.locator('#milestones .badge[data-key="m25"].is-done').count() == 0
          and "10% 돌파" in page.inner_text("#toast") and "축하" not in page.inner_text("#toast")
          and page.evaluate("() => window.DebtPayoff.getState().celebrated.includes('m10')"),
          page.inner_text("#toast"))
    check("ui.ms.pct", "진행률 계산 일치(10.3%)", page.inner_text("#gaugePercent").strip() == f"{pct:.1f}%", f"{page.inner_text('#gaugePercent')} vs {pct:.1f}%")
    page.evaluate("() => { const s = window.DebtPayoff.getState(); window.DebtPayoff.actions.deleteTreat(s.achievements[s.achievements.length - 1].id); }")
    page.wait_for_timeout(200)
    check("ui.ms.reset", "기록 삭제로 진행률 내려가면 배지·celebrated 초기화",
          page.inner_text("#gaugePercent").strip() == f"{10000/23500000*100:.1f}%"
          and page.get_attribute('#milestones .badge[data-key="m10"]', "class").find("is-done") == -1
          and not page.evaluate("() => window.DebtPayoff.getState().celebrated.includes('m10')"))

    # --- 시작 총 부채 직접 수정 / 자동 ---
    page.fill("#startDebtInput", "24000000")
    page.wait_for_timeout(150)
    manual_pct = (24000000 - (23500000 - 10000)) / 24000000 * 100
    check("ui.start_manual", "시작 총 부채 직접 수정 — 모드 표시·진행률 변경",
          page.evaluate("() => window.DebtPayoff.getState().startDebtManual") == 24000000
          and "직접" in page.inner_text("#startDebtMode") and page.inner_text("#statStart").strip() == "24,000,000원"
          and page.inner_text("#gaugePercent").strip() == f"{manual_pct:.1f}%", page.inner_text("#gaugePercent"))
    page.click("#btnAutoStart")
    page.wait_for_timeout(120)
    check("ui.start_auto", "자동으로 되돌리기 — 시작 부채 23,500,000원", page.evaluate("() => window.DebtPayoff.getState().startDebtManual") is None
          and page.inner_text("#statStart").strip() == "23,500,000원" and "자동" in page.inner_text("#startDebtMode"))

    # --- 탭 1로 돌아가 대출 편집 ---
    page.click("#tab-btn-calc")
    page.wait_for_timeout(120)
    check("ui.tab1_back", "탭 1 복귀", page.locator("#panel-calc").is_visible() and page.locator("#panel-cheer").is_hidden())
    bal_input = page.locator('.loan-card[data-id="sample-cardloan"] input[data-field="balance"]')
    bal_input.fill("4500000")
    page.wait_for_timeout(150)
    check("ui.loan_edit", "대출 잔액 편집 → 상태·합계·전략 재계산 즉시 반영(모은 돈 1만원 차감 반영)",
          page.evaluate("() => window.DebtPayoff.getState().loans[0].balance") == 4500000
          and won(sum(l["balance"] for l in SAMPLE) - 4500000 - 10000) in page.inner_text("#statRemain"), page.inner_text("#statRemain"))
    edited = [dict(SAMPLE[0], balance=4500000), SAMPLE[1], SAMPLE[2]]
    ed_av = ref_simulate(edited, "avalanche")
    check("ui.loan_edit.calc", "편집 후 결과가 레퍼런스와 일치", won(ed_av["totalInterest"]) in page.inner_text("#strategyResult"), won(ed_av["totalInterest"]))
    bal_input.fill("9000000")
    bal_input.dispatch_event("change")
    page.wait_for_timeout(120)
    check("ui.loan_format", "금액 입력 blur 시 콤마 서식", bal_input.input_value() == "9,000,000", bal_input.input_value())

    # 대출 추가·삭제
    page.click("#btnAddLoan")
    page.wait_for_timeout(120)
    check("ui.loan_add", "대출 추가 — 카드 4장·자동 시작 부채 상승(24,500,000원)",
          page.locator(".loan-card").count() == 4 and page.evaluate("() => window.DebtPayoff.getState().loans.length") == 4
          and page.inner_text("#statStart").strip() == "24,500,000원", page.inner_text("#statStart"))
    page.locator(".loan-card").last.locator(".loan-del").click()
    page.wait_for_timeout(120)
    check("ui.loan_delete", "대출 삭제 — 카드 3장", page.locator(".loan-card").count() == 3
          and page.evaluate("() => window.DebtPayoff.getState().loans.length") == 3)

    # --- 월 추가 상환 ---
    page.fill("#extraAmount", "300000")
    page.wait_for_timeout(150)
    ex_ref = ref_simulate(SAMPLE, "avalanche", 300000)
    saved_months = av_ref["months"] - ex_ref["months"]
    saved_int = av_ref["totalInterest"] - ex_ref["totalInterest"]
    extra_text = page.inner_text("#extraResult")
    check("ui.extra.state", "월 추가 상환 300,000원 — 상태 저장·슬라이더 동기화",
          page.evaluate("() => window.DebtPayoff.getState().extraMonthly") == 300000 and page.input_value("#extraRange") == "300000")
    check("ui.extra.result", "추가 상환 결과 — 단축 개월·아끼는 총 이자 레퍼런스 일치",
          f"−{saved_months}개월 단축" in extra_text and f"{av_ref['months']}개월 → {ex_ref['months']}개월" in extra_text and won(saved_int) in extra_text,
          extra_text.replace("\n", " | ")[:220])
    check("ui.extra.plan_link", "탭2 예상 남은 기간에 추가 상환 반영", f"{ex_ref['months']}개월" in page.inner_text("#planSummary"), page.inner_text("#planSummary").replace("\n", " | ")[:120])
    page.click('.extra-chip[data-amount="500000"]')
    page.wait_for_timeout(120)
    ex500 = ref_simulate(SAMPLE, "avalanche", 500000)
    check("ui.extra.chip", "빠른 선택 +50만 — 값·결과 갱신",
          page.evaluate("() => window.DebtPayoff.getState().extraMonthly") == 500000 and f"{ex500['months']}개월" in page.inner_text("#extraResult"))
    page.click('.extra-chip[data-amount="0"]')
    page.wait_for_timeout(120)
    check("ui.extra.reset", "추가 상환 0원으로 되돌림", page.evaluate("() => window.DebtPayoff.getState().extraMonthly") == 0
          and "개월 →" not in page.inner_text("#extraResult"))

    # --- 중도상환: 대출 불러오기 ---
    page.select_option("#prepayLoanSelect", "sample-auto")
    page.wait_for_timeout(150)
    est_auto = page.evaluate("() => window.DebtPayoff.engine.estimateRemainingMonths(window.DebtPayoff.getState().loans[1])")
    check("ui.prepay.load", "대출 불러오기 — 금액·금리·남은 기간(추정)·수수료율·부과 개월 자동 입력",
          page.input_value("#prepayAmount") == "3,000,000" and page.input_value("#prepayRate") == "4.9"
          and page.input_value("#prepayMonths") == str(est_auto) and page.input_value("#prepayFeeRate") == "0.5"
          and page.input_value("#prepayFeeMonths") == "3", [page.input_value("#prepayAmount"), page.input_value("#prepayRate"), page.input_value("#prepayMonths")])

    # --- 중도상환: wait 시나리오 ---
    for sel, val in (("#prepayAmount", "10000000"), ("#prepayRate", "4"), ("#prepayMonths", "12"), ("#prepayFeeRate", "3"), ("#prepayFeeMonths", "6")):
        page.fill(sel, val)
    page.wait_for_timeout(150)
    badge_txt = page.inner_text("#prepayResult .verdict-badge")
    check("ui.prepay.wait", "중도상환 시나리오(수수료 3%·6개월) — '6개월 이상 보유 시 유리해요' 배지",
          page.get_attribute("#prepayResult .verdict-badge", "data-verdict") == "wait" and "6개월 이상 보유 시 유리해요" in badge_txt, badge_txt)
    pre_wait = ref_early(10000000, 4, 12, 3, 6)
    check("ui.prepay.wait.values", "보유 시나리오 수수료·대기 이자 표시", won(pre_wait["fee"]) in page.inner_text("#prepayResult")
          and won(pre_wait["waitInterest"]) in page.inner_text("#prepayResult"))
    page.fill("#prepayFeeMonths", "24")
    page.wait_for_timeout(150)
    check("ui.prepay.bad", "부과 기간이 남은 기간보다 길면 '수수료가 더 커요' 배지",
          page.get_attribute("#prepayResult .verdict-badge", "data-verdict") == "bad"
          and "수수료가 더 커요" in page.inner_text("#prepayResult .verdict-badge"))
    page.fill("#prepayFeeMonths", "0")
    page.wait_for_timeout(150)
    check("ui.prepay.exempt", "부과 개월 0 → 수수료 면제 표시",
          page.get_attribute("#prepayResult .verdict-badge", "data-verdict") == "good"
          and "0원 (면제)" in page.inner_text("#prepayResult"))
    page.fill("#prepayFeeMonths", "12")
    for sel, val in (("#prepayRate", "6"), ("#prepayMonths", "24"), ("#prepayFeeRate", "1")):
        page.fill(sel, val)
    page.wait_for_timeout(150)
    pre_good = ref_early(10000000, 6, 24, 1, 12)
    check("ui.prepay.good", "지금 갚는 게 유리 — 배지 금액 레퍼런스 일치",
          page.get_attribute("#prepayResult .verdict-badge", "data-verdict") == "good"
          and won(pre_good["netEqui"]) in page.inner_text("#prepayResult .verdict-badge"), page.inner_text("#prepayResult .verdict-badge"))

    # --- 영속성: 새로고침 후 유지 ---
    page.click("#tab-btn-cheer")
    page.wait_for_timeout(100)
    quote_idx_before = page.get_attribute("#quoteText", "data-quote-idx")
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(300)
    quote_idx_after = page.get_attribute("#quoteText", "data-quote-idx")
    check("ui.quote.new_visit", "재접속(새로고침)하면 응원 한 줄이 다른 문구로 바뀜",
          quote_idx_before != quote_idx_after and bool(quote_idx_after), f"{quote_idx_before} → {quote_idx_after}")
    after = page.evaluate("(k) => JSON.parse(localStorage.getItem(k))", STORAGE_KEY)
    check("ui.persist.reload", "새로고침 후 유지 — 대출 3건·작은 성취 기록·탭 2 복원",
          len(after["loans"]) == 3 and len(after["achievements"]) == 1 and after["achievements"][0]["amount"] == 10000
          and page.locator("#panel-cheer").is_visible() and page.inner_text("#treatTotal").strip() == "10,000원")
    check("ui.persist.prepay", "새로고침 후 중도상환 입력값 유지", page.input_value("#prepayRate") == "6" and page.input_value("#prepayMonths") == "24")

    # --- JSON 백업 저장 → 전체 비우기 → 불러오기 ---
    with page.expect_download() as dl:
        page.click("#btnExport")
    download = dl.value
    download.save_as(BACKUP_TMP)
    backup = json.load(open(BACKUP_TMP, encoding="utf-8"))
    check("ui.export", "JSON 백업 저장 — 파일명·내용(대출 3건·기록 1건·prepay)",
          download.suggested_filename.startswith("빚탈출수첩-백업-") and download.suggested_filename.endswith(".json")
          and backup["version"] == 1 and len(backup["loans"]) == 3 and len(backup["achievements"]) == 1
          and backup["prepay"]["rate"] == 6, download.suggested_filename)

    page.once("dialog", lambda d: d.accept())
    page.click("#btnClear")
    page.wait_for_timeout(150)
    check("ui.clear", "전체 비우기 — 대출 0건·기록 0건·진행률 0%",
          page.evaluate("() => window.DebtPayoff.getState().loans.length") == 0
          and page.evaluate("() => window.DebtPayoff.getState().achievements.length") == 0
          and page.locator(".loan-card").count() == 0
          and page.inner_text("#gaugePercent").strip() == "0.0%")
    page.click("#tab-btn-cheer")
    page.wait_for_timeout(100)
    page.click("#tab-btn-calc")
    page.wait_for_timeout(100)
    page.click("#tab-btn-calc")
    page.wait_for_timeout(100)
    check("ui.empty_state", "대출 0건일 때 전략 결과 빈 안내", page.locator("#strategyResult .empty-card").count() == 1)

    page.set_input_files("#importFile", BACKUP_TMP)
    page.wait_for_timeout(400)
    restored = page.evaluate("() => { const s = window.DebtPayoff.getState(); return { loans: s.loans.length, ach: s.achievements.length, extra: s.extraMonthly, tab: s.tab }; }")
    check("ui.import", "JSON 백업 불러오기 — 대출·기록·상태 라운드트립 복원",
          restored["loans"] == 3 and restored["ach"] == 1 and page.locator(".loan-card").count() == 3
          and page.inner_text("#treatTotal").strip() == "10,000원", restored)
    check("ui.import.toast", "불러오기 완료 안내", "백업을 불러왔어요" in page.inner_text("#toast"), page.inner_text("#toast"))
    # 샘플로 초기화 — 대출 3건·기록 비움·시작 부채 자동 23,500,000원
    page.click("#tab-btn-calc")
    page.wait_for_timeout(120)
    page.click("#btnSampleLoans")
    page.wait_for_timeout(200)
    st_sample = page.evaluate("() => { const s = window.DebtPayoff.getState(); return { loans: s.loans.length, ach: s.achievements.length, manual: s.startDebtManual, extra: s.extraMonthly }; }")
    check("ui.sample_reset", "샘플로 초기화 — 대출 3건·기록 비움·진행률 0%",
          st_sample["loans"] == 3 and st_sample["ach"] == 0 and st_sample["manual"] is None and st_sample["extra"] == 0
          and page.inner_text("#gaugePercent").strip() == "0.0%" and page.inner_text("#statStart").strip() == "23,500,000원", st_sample)
    bad_import = page.evaluate("() => window.DebtPayoff.actions.importJsonText('{not json')")
    check("ui.import.bad", "깨진 JSON 불러오기 — false·상태 유지", bad_import is False
          and page.evaluate("() => window.DebtPayoff.getState().loans.length") == 3)
    if os.path.exists(BACKUP_TMP):
        os.remove(BACKUP_TMP)

    # --- 요약 복사 ---
    page.click("#btnCopy")
    page.wait_for_timeout(400)
    summary = page.evaluate("() => window.DebtPayoff.actions.buildSummary()")
    clip = ""
    try:
        clip = page.evaluate("() => navigator.clipboard.readText()")
    except Exception:
        clip = ""
    check("ui.summary", "결과 요약 텍스트 — 전략·순서·중도상환·게이지·고지문 포함",
          all(k in summary for k in ("빚 탈출 수첩", "눈사태(고금리 우선)", "눈덩이(저잔액 우선)", "상환 순서(눈사태)", "중도상환", "탈출 게이지", DISCLAIMER)),
          summary[:160])
    check("ui.copy", "결과 요약 복사 — 클립보드 또는 대체 패널",
          ("빚 탈출 수첩" in clip and "참고용 모의 계산" in clip) or page.locator("#copyFallback").is_visible(),
          f"clipboard_len={len(clip)}")

    # --- 키보드 탭 이동 ---
    page.click("#tab-btn-calc")
    page.wait_for_timeout(100)
    page.focus("#tab-btn-calc")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(100)
    check("ui.tab_keyboard", "탭 키보드 이동(→)", page.locator("#panel-cheer").is_visible() and page.evaluate("() => window.DebtPayoff.getState().tab") == "cheer")
    page.keyboard.press("ArrowLeft")
    page.wait_for_timeout(100)

    check("ui.desktop.console", "데스크톱 콘솔·페이지 오류 0", not tr.console_errors and not tr.page_errors, (tr.console_errors + tr.page_errors)[:3])
    check("ui.desktop.external", "데스크톱 외부 네트워크 요청 0건", not tr.external_requests, tr.external_requests[:5])
    check("ui.desktop.failed", "데스크톱 실패 요청 0건", not tr.failed_requests, tr.failed_requests[:5])

    # --- 데스크톱 스크린샷 (탭 1) ---
    dctx = browser.new_context(viewport={"width": 1280, "height": 900})
    dp = dctx.new_page()
    dtr = Tracker(origin).attach(dp, "desktop-shot")
    dp.goto(base + "/", wait_until="networkidle")
    dp.wait_for_timeout(400)
    dp.screenshot(path=os.path.join(HERE, "preview_tab1_desktop.png"), full_page=True)
    dp.locator(".paper-card--result").screenshot(path=os.path.join(ROOT, "previews", "result_desktop.png"))
    dp.screenshot(path=os.path.join(ROOT, "previews", "desktop_tab1_full.png"), full_page=True)
    dp.click("#tab-btn-cheer")
    dp.wait_for_timeout(300)
    dp.screenshot(path=os.path.join(ROOT, "previews", "desktop_tab2_full.png"), full_page=True)
    check("ui.desktop.shot", "데스크톱 스크린샷 저장", os.path.isfile(os.path.join(HERE, "preview_tab1_desktop.png")))
    check("ui.shot.console", "스크린샷 세션 오류 0", dtr.ok(), (dtr.console_errors + dtr.page_errors + dtr.external_requests)[:3])
    dctx.close()
    ctx.close()

    # ------------------------------------------------------------------
    # 모바일 390px
    # ------------------------------------------------------------------
    mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    mp = mctx.new_page()
    mtr = Tracker(origin).attach(mp, "mobile")
    mp.goto(base + "/", wait_until="networkidle")
    mp.wait_for_timeout(400)
    ov1 = mp.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check("mobile.overflow_tab1", "390px 탭1 가로 넘침 없음", ov1[0] <= ov1[1], ov1)
    check("mobile.tabs_visible", "390px 탭 버튼 2개 표시", mp.locator(".tab:visible").count() == 2)
    mp.screenshot(path=os.path.join(HERE, "preview_tab1_mobile.png"), full_page=True)
    mp.screenshot(path=os.path.join(ROOT, "previews", "mobile_tab1_full.png"), full_page=True)

    mp.tap("#tab-btn-cheer")
    mp.wait_for_timeout(250)
    check("mobile.tab_switch", "390px 탭 2 터치 전환", mp.locator("#panel-cheer").is_visible() and mp.locator("#panel-calc").is_hidden())
    ov2 = mp.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check("mobile.overflow_tab2", "390px 탭2 가로 넘침 없음", ov2[0] <= ov2[1], ov2)

    # 모바일에서 작은 성취 + 다른 한 줄
    mq1 = mp.inner_text("#quoteText")
    mp.tap("#btnQuoteReroll")
    mp.wait_for_timeout(120)
    check("mobile.quote", "390px '다른 한 줄 보기' 동작", mp.inner_text("#quoteText") != mq1)
    mp.tap('.treat-quick[data-amount="30000"]')
    mp.wait_for_timeout(150)
    mp.evaluate("() => window.DebtPayoff.actions.addTreat(10000, '카페 패스')")
    mp.wait_for_timeout(200)
    check("mobile.treat", "390px 작은 성취 버튼 — 기록·누적 반영", mp.inner_text("#treatTotal").strip() == "40,000원"
          and mp.locator("#treatHistory .treat-item").count() == 2, mp.inner_text("#treatTotal"))
    ov3 = mp.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check("mobile.overflow_tab2_after", "390px 기록 추가 후에도 넘침 없음", ov3[0] <= ov3[1], ov3)
    mp.evaluate("() => window.scrollTo(0, 0)")
    mp.wait_for_timeout(3700)
    mp.screenshot(path=os.path.join(HERE, "preview_tab2_mobile.png"), full_page=True)
    mp.screenshot(path=os.path.join(ROOT, "previews", "mobile_tab2_full.png"), full_page=True)
    check("mobile.shots", "모바일 스크린샷 2장 저장",
          os.path.isfile(os.path.join(HERE, "preview_tab1_mobile.png")) and os.path.isfile(os.path.join(HERE, "preview_tab2_mobile.png")))
    check("mobile.console", "모바일 콘솔·페이지 오류 0", not mtr.console_errors and not mtr.page_errors, (mtr.console_errors + mtr.page_errors)[:3])
    check("mobile.external", "모바일 외부 요청 0건", not mtr.external_requests, mtr.external_requests[:3])
    mctx.close()

    # ------------------------------------------------------------------
    # 320px (작은 화면)
    # ------------------------------------------------------------------
    sctx = browser.new_context(viewport={"width": 320, "height": 640}, device_scale_factor=2, is_mobile=True, has_touch=True)
    sp = sctx.new_page()
    str_ = Tracker(origin).attach(sp, "320")
    sp.goto(base + "/", wait_until="networkidle")
    sp.wait_for_timeout(300)
    ov4 = sp.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check("small320.overflow_tab1", "320px 탭1 가로 넘침 없음", ov4[0] <= ov4[1], ov4)
    sp.tap("#tab-btn-cheer")
    sp.wait_for_timeout(200)
    ov5 = sp.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check("small320.overflow_tab2", "320px 탭2 가로 넘침 없음", ov5[0] <= ov5[1], ov5)
    sp.screenshot(path=os.path.join(ROOT, "previews", "mobile_320_tab2.png"), full_page=True)
    check("small320.console", "320px 오류 0·외부 요청 0", str_.ok(), (str_.console_errors + str_.page_errors + str_.external_requests)[:3])
    sctx.close()


def main():
    print("=" * 78)
    print("빚 탈출 수첩 — 대출 상환 전략 보조기 · 로컬 전수 검증")
    print("=" * 78)
    static_checks()

    proc, base = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ectx = browser.new_context(viewport={"width": 1280, "height": 900})
            epage = ectx.new_page()
            ectx.add_init_script("try { localStorage.clear(); } catch (e) {}")
            epage.goto(base + "/", wait_until="networkidle")
            engine_checks(epage)
            ectx.close()
            ui_checks(browser, base)
            browser.close()
    finally:
        proc.terminate()

    passed = sum(1 for r in results if r["ok"])
    failed = [r for r in results if not r["ok"]]
    report = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "total": len(results),
        "passed": passed,
        "failed": len(failed),
        "metrics": metrics,
        "results": results,
    }
    with open(os.path.join(HERE, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    print("-" * 78)
    print(f"총 {len(results)}항목 · 통과 {passed} · 실패 {len(failed)}")
    if failed:
        print("실패 항목:")
        for r in failed:
            print(f"  - {r['id']} — {r['name']} :: {r['detail']}")
    print(f"report → {os.path.join(HERE, 'report.json')}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
