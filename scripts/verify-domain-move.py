#!/usr/bin/env python3
"""Verify the move from www.snippysaurus.com to snippy.tv.

  python3 scripts/verify-domain-move.py [--report out.json] [--workers 8]

Sweeps every real page it can list and prints a checklist; any failed line exits 1.

  1. Old-address pages answer 301 to the same path and query on snippy.tv, and the target serves 200:
     every Snippy Daily list/day/clip/archive page, every static site page, every speaker page.
  2. The bare domain does the same.
  3. What must stay on the old address is not redirected: /api (probed with OPTIONS, so no handler runs),
     /_next, and the Daily machinery (admin, email pages, unsubscribe, version.json, email images).
  4. Newsletter links: every link in every edition's web copy keeps its path and query through the redirect;
     one clip link per edition is followed to the end and must open the clip with its player.
  5. The old name is not shown anywhere on the pages or scripts fetched (file names, the storage bucket and
     old-address links that redirect are listed separately).

Stdlib only. Speaker targets are checked on a sample, because each one is a server render.
"""
import argparse, concurrent.futures as cf, json, re, sys, time, urllib.error, urllib.parse, urllib.request

NEW, OLD, APEX = "https://snippy.tv", "https://www.snippysaurus.com", "https://snippysaurus.com"
UA = "Mozilla/5.0 (compatible; domain-move-check)"
STATIC_PAGES = ["/", "/about", "/browse", "/chat", "/search", "/research", "/transcribe", "/snippy", "/snippy/edit",
                "/edit", "/edit3", "/edit4", "/parity-test", "/preview/chat", "/preview/drag", "/preview/elon",
                "/snippy-smoke", "/yt-embed-test", "/admin/add-video", "/admin/log", "/speakers/credits.html"]
API_ROUTES = """admin/add-video admin/clip-log admin/log admin/log-event bunny-lookup bunny-proxy bunny/videos chat clip
clip-download clip-estimate clip-finder clip-gcs clip-gcs-check clip-status clips/export clips/video debug-segments
download download-client-error download-clip-stats download-crash download-curl-test download-debug download-render
download-system expenses export-transcripts feedback research/candidates research/process research/search research/vet
snippets/auto snippy-clip/x snippy-render snippy-transcribe speakers transcript/x trigger-bunny trigger-download
vector-upload video-meta""".split()
DAILY_KEPT = ["/daily/admin", "/daily/admin/email", "/daily/admin/email.json", "/daily/admin/registrations.csv",
              "/daily/unsubscribe", "/daily/version.json", "/daily/downloads.json", "/daily/register",
              "/daily/public.css", "/daily/gate.js", "/daily/track.js", "/daily/assets/snippysaurus-logo.png",
              "/daily/assets/snippysaurus-name.png", "/daily/assets/snippy-daily-social-v3.png"]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def fetch(url, method="GET", read=False):
    """One request, redirects not followed. Returns (status, location, content_type, body)."""
    req = urllib.request.Request(url, method=method, headers={"User-Agent": UA, "Accept": "*/*"})
    for attempt in range(4):
        try:
            with OPENER.open(req, timeout=40) as r:
                return r.status, r.headers.get("Location", ""), r.headers.get("Content-Type", ""), (r.read() if read else b"")
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503, 504) and attempt < 3:
                time.sleep(2 * (attempt + 1)); continue
            return e.code, e.headers.get("Location", ""), e.headers.get("Content-Type", ""), (e.read() if read else b"")
        except Exception as e:  # network error
            if attempt < 3:
                time.sleep(2 * (attempt + 1)); continue
            return 0, "", "", str(e).encode()


def same_target(location, expected):
    """True when a Location header names `expected` (same host, path and query values; encoding may differ)."""
    a, b = urllib.parse.urlsplit(location), urllib.parse.urlsplit(expected)
    return (a.scheme, a.netloc) == (b.scheme, b.netloc) and urllib.parse.unquote(a.path) == urllib.parse.unquote(b.path) \
        and urllib.parse.parse_qsl(a.query, keep_blank_values=True) == urllib.parse.parse_qsl(b.query, keep_blank_values=True)


def pmap(fn, items, workers):
    with cf.ThreadPoolExecutor(workers) as ex:
        return list(ex.map(fn, items))


LEGACY = re.compile(r"snippysaurus", re.I)


def legacy_hits(text):
    """Classify each appearance of the old name in a document."""
    out = []
    for m in LEGACY.finditer(text):
        after, ctx = text[m.end():m.end() + 14], text[max(0, m.start() - 50):m.end() + 40].replace("\n", " ")
        if re.match(r"\.com", after): kind = "old-address link"
        elif re.match(r"-(logo|name)\.png", after): kind = "image file name"
        elif re.match(r"-clips", after): kind = "storage bucket name"
        elif re.match(r":new-chat", after): kind = "browser storage key"
        elif re.match(r"rex", after): kind = "account handle"
        else: kind = "SHOWN"
        out.append((kind, ctx))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report"); ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args(); W = a.workers
    checks, fails, legacy = [], [], {}

    def ok(label, good, total, bad=()):
        checks.append((label, good, total))
        print(f"{'PASS' if good == total else 'FAIL'}  {label}: {good}/{total}", flush=True)
        for b in list(bad)[:12]:
            print("        ", b)
        if good != total:
            fails.append(label)

    def scan(url, body):
        try: text = body.decode("utf-8", "ignore")
        except Exception: return
        for kind, ctx in legacy_hits(text):
            legacy.setdefault(kind, []).append((url, ctx))

    # ---- enumerate Snippy Daily: archive pages -> days -> clips
    archive_pages, days, seen, queue = [], set(), set(), ["/daily/archive"]
    while queue:
        p = queue.pop(0)
        if p in seen: continue
        seen.add(p)
        st, _, _, body = fetch(NEW + p, read=True)
        if st != 200: continue
        archive_pages.append(p); t = body.decode("utf-8", "ignore"); scan(NEW + p, body)
        days.update(re.findall(r'href="/daily/(\d{4}-\d{2}-\d{2})"', t))
        queue += [h for h in re.findall(r'href="(/daily/archive/[^"?#]+)"', t) if h not in seen]
    st, _, _, body = fetch(NEW + "/daily/version.json", read=True)
    for d in json.loads(body).get("days", []):
        days.add(d["run_date"] if isinstance(d, dict) else d)
    days = sorted(days)

    def day_page(d):
        st, _, _, body = fetch(f"{NEW}/daily/{d}", read=True)
        if st == 200: scan(f"{NEW}/daily/{d}", body)
        return d, st, sorted(set(re.findall(r'href="(/daily/clip/' + d + r'/[^"?#]+)', body.decode("utf-8", "ignore"))))
    day_res = pmap(day_page, days, W)
    ok("every Daily edition page serves on snippy.tv", sum(st == 200 for _, st, _ in day_res), len(day_res),
       [f"{d} -> {st}" for d, st, _ in day_res if st != 200])
    clips = sorted({c for _, _, cs in day_res for c in cs})

    def target_ok(path):
        st, _, _, body = fetch(NEW + path, read=True)
        if st == 200: scan(NEW + path, body)
        return path, st
    clip_res = pmap(target_ok, clips, W)
    ok("every clip page serves on snippy.tv", sum(st == 200 for _, st in clip_res), len(clip_res),
       [f"{p} -> {st}" for p, st in clip_res if st != 200])
    static_res = pmap(target_ok, STATIC_PAGES, W)
    ok("every static site page serves on snippy.tv", sum(st == 200 for _, st in static_res), len(static_res),
       [f"{p} -> {st}" for p, st in static_res if st != 200])

    # ---- speakers
    st, _, _, body = fetch(NEW + "/api/speakers", read=True)
    speakers = ["/browse/" + urllib.parse.quote(s["slug"]) for s in json.loads(body).get("speakers", [])] if st == 200 else []
    ok("speaker list loads", int(bool(speakers)), 1)
    sample = speakers[:: max(1, len(speakers) // 6)][:6]
    sp_res = pmap(target_ok, sample, W)
    ok("sampled speaker pages serve on snippy.tv", sum(st == 200 for _, st in sp_res), len(sp_res),
       [f"{p} -> {st}" for p, st in sp_res if st != 200])

    # ---- 1/2. redirects from the old www name and from the bare domain
    daily_pages = ["/daily"] + archive_pages + [f"/daily/{d}" for d in days] + clips

    def redirect(args):
        origin, path = args
        st, loc, _, _ = fetch(origin + path)
        return origin + path, st, loc, st == 301 and same_target(loc, NEW + path)
    for label, origin, paths in [
        ("old www address: every Daily list/day/clip/archive page 301s to the same page", OLD, daily_pages),
        ("old www address: every static site page 301s to the same page", OLD, STATIC_PAGES),
        ("old www address: every speaker page 301s to the same page", OLD, speakers),
        ("bare domain: every Daily list/day/clip/archive page 301s to the same page", APEX, daily_pages),
        ("bare domain: every static site page 301s to the same page", APEX, STATIC_PAGES),
        ("bare domain: every speaker page 301s to the same page", APEX, speakers),
    ]:
        res = pmap(redirect, [(origin, p) for p in paths], W)
        ok(label, sum(r[3] for r in res), len(res), [f"{u} -> {st} {loc}" for u, st, loc, good in res if not good])

    # ---- edge cases, followed hop by hop
    def chain(url):
        hops, cur = [], url
        for _ in range(6):
            st, loc, _, _ = fetch(cur)
            hops.append(st)
            if st in (301, 302, 307, 308) and loc:
                cur = urllib.parse.urljoin(cur, loc); continue
            break
        return url, hops, cur
    a_day, a_clip = (days[-1] if days else "2026-12-10"), (clips[-1] if clips else "/daily")
    edges = [(OLD + "/about/", NEW + "/about"), (OLD + "/daily/", NEW + "/daily"),
             (OLD + "/search?q=agi%20risk&page=2", NEW + "/search?q=agi%20risk&page=2"),
             (OLD + "/browse?sort=new#top", NEW + "/browse?sort=new"),
             (OLD + a_clip + "?utm_source=snippy-daily&utm_medium=email&utm_campaign=" + a_day,
              NEW + a_clip + "?utm_source=snippy-daily&utm_medium=email&utm_campaign=" + a_day),
             ("http://www.snippysaurus.com/about", NEW + "/about"), ("http://snippysaurus.com/daily", NEW + "/daily"),
             ("https://www.snippy.tv/daily/" + a_day + "?x=1", NEW + "/daily/" + a_day + "?x=1"),
             ("http://snippy.tv/about", NEW + "/about")]
    res = pmap(lambda e: (e, chain(e[0])), edges, W)
    good = [(e, c) for e, c in res if c[1][-1] == 200 and same_target(c[2], e[1])]
    ok("edge cases (trailing slash, query strings, http, www) end on the right snippy.tv page", len(good), len(res),
       [f"{c[0]} -> {c[1]} {c[2]}" for e, c in res if (e, c) not in good])
    for e, c in res:
        print(f"         {len(c[1]) - 1} hop(s): {c[0]}")

    # ---- 3. what must stay on the old address
    def stays(args):
        method, path = args
        st, loc, _, _ = fetch(OLD + path, method=method)
        return path, st, loc, not (st in (301, 302, 307, 308) and "snippy.tv" in loc) and st != 0
    res = pmap(stays, [("OPTIONS", "/api/" + r) for r in API_ROUTES], W)
    ok("old www address: no /api route is redirected (OPTIONS probe)", sum(r[3] for r in res), len(res),
       [f"{p} -> {st} {loc}" for p, st, loc, good in res if not good])
    res = pmap(stays, [("GET", p) for p in DAILY_KEPT], W)
    ok("old www address: Daily admin/unsubscribe/assets are served there, not redirected", sum(r[3] for r in res), len(res),
       [f"{p} -> {st} {loc}" for p, st, loc, good in res if not good])
    chunks = set()
    for p, _ in static_res[:6]:
        st, _, _, body = fetch(NEW + p, read=True)
        chunks.update(re.findall(r'/_next/static/[^"\'\\ )]+\.(?:js|css)', body.decode("utf-8", "ignore")))
    chunks = sorted(chunks)
    res = pmap(lambda c: (c,) + fetch(OLD + c)[:2], chunks, W)
    ok("old www address: /_next assets are served there, not redirected", sum(st == 200 for _, st, _ in res), len(res),
       [f"{c} -> {st} {loc}" for c, st, loc in res if st != 200])

    # ---- 4. newsletter web copies and every link inside them
    def email(d):
        st, loc, _, body = fetch(f"{OLD}/daily/email/{d}", read=True)
        t = body.decode("utf-8", "ignore") if st == 200 else ""
        links = sorted({h.replace("&amp;", "&") for h in re.findall(r'href="(https?://[^"]+)"', t)})
        imgs = sorted({h.replace("&amp;", "&") for h in re.findall(r'<img[^>]+src="(https?://[^"]+)"', t)})
        return d, st, loc, links, imgs
    em = pmap(email, days, W)
    with_copy = [e for e in em if e[1] == 200]
    ok("old www address: newsletter web copies are served there, not redirected", sum(e[1] in (200, 404) for e in em), len(em),
       [f"{e[0]} -> {e[1]} {e[2]}" for e in em if e[1] not in (200, 404)])
    print(f"         {len(with_copy)} of {len(em)} editions have a web copy of the email")
    links = sorted({l for e in with_copy for l in e[3]}); imgs = sorted({i for e in with_copy for i in e[4]})
    site_links = [l for l in links if urllib.parse.urlsplit(l).netloc in ("www.snippysaurus.com", "snippysaurus.com", "snippy.tv")]
    page_links = [l for l in site_links if "/daily/unsubscribe" not in l]

    def email_link(l):
        st, loc, _, _ = fetch(l)
        u = urllib.parse.urlsplit(l)
        if u.netloc == "snippy.tv": return l, st, loc, st == 200
        return l, st, loc, st == 301 and same_target(loc, NEW + u.path + ("?" + u.query if u.query else ""))
    res = pmap(email_link, page_links, W)
    ok("every page link in every newsletter redirects with its path and query intact", sum(r[3] for r in res), len(res),
       [f"{l} -> {st} {loc}" for l, st, loc, good in res if not good])
    res = pmap(lambda l: (l,) + fetch(l)[:2], [l for l in site_links if "/daily/unsubscribe" in l], W)
    ok("every unsubscribe link in every newsletter is served directly", sum(st == 200 for _, st, _ in res), len(res),
       [f"{l} -> {st} {loc}" for l, st, loc in res if st != 200])
    res = pmap(lambda i: (i,) + fetch(i)[:3], imgs, W)
    ok("every image in every newsletter loads without a redirect", sum(st == 200 and ct.startswith("image/") for _, st, _, ct in res), len(res),
       [f"{i} -> {st} {ct}" for i, st, _, ct in res if not (st == 200 and ct.startswith("image/"))])

    def click(e):
        link = next((l for l in e[3] if "/daily/clip/" in l and "utm_medium=email" in l), None)
        if not link: return e[0], None, "no clip link"
        st, loc, _, _ = fetch(link)
        st2, _, _, body = fetch(urllib.parse.urljoin(link, loc), read=True) if loc else (st, "", "", b"")
        t = body.decode("utf-8", "ignore")
        # The pass shows the player. The teaser a stranger gets has no <video>. Both carry the download sign-up form.
        return e[0], st == 301 and st2 == 200 and "<video" in t, f"{st}->{st2} video={'<video' in t}"
    res = pmap(click, with_copy, W)
    ok("one newsletter clip link per edition, followed to the end, opens the clip with its player",
       sum(bool(r[1]) for r in res), len(res), [f"{d}: {why}" for d, good, why in res if not good])

    # ---- 5. the old name in what was fetched
    for u in [NEW + "/daily/public.css", NEW + "/daily/gate.js", NEW + "/daily/track.js"] + [NEW + c for c in chunks]:
        st, _, _, body = fetch(u, read=True)
        if st == 200: scan(u, body)
    shown = legacy.get("SHOWN", [])
    ok("the old name is not shown on any page or script fetched", int(not shown), 1,
       [f"{u}: …{ctx}…" for u, ctx in shown[:12]])
    for kind, hits in sorted(legacy.items()):
        if kind != "SHOWN":
            print(f"         {kind}: {len(hits)} mentions on {len({u for u, _ in hits})} documents, e.g. {hits[0][1].strip()[:90]}")

    counts = {"editions": len(days), "clip_pages": len(clips), "archive_pages": len(archive_pages),
              "static_pages": len(STATIC_PAGES), "speaker_pages": len(speakers), "api_routes": len(API_ROUTES),
              "newsletter_links": len(page_links), "newsletter_images": len(imgs), "next_assets": len(chunks)}
    print("\ncounts:", json.dumps(counts))
    print(("ALL PASS" if not fails else f"{len(fails)} CHECK(S) FAILED") + f" · {time.strftime('%Y-%m-%d %H:%M:%S %Z')}")
    if a.report:
        json.dump({"when": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "counts": counts, "checks": checks, "failed": fails,
                   "legacy": {k: v[:200] for k, v in legacy.items()}}, open(a.report, "w"), indent=1)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
