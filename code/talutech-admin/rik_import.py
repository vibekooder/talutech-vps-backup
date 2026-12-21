#!/usr/bin/env python3
"""Kontaktide otsija: import Järvamaa companies from the Estonian e-Business Register open data.

Source: Äriregistri avaandmed (RIK), CC BY 4.0, https://avaandmed.ariregister.rik.ee
Builds DATA_DIR/companies.db with active Järva county companies, their public contacts
(e-mail, phone, website) and main activity, then checks whether a company that lists no
website already has one on its own e-mail domain.

Usage: rik_import.py [--no-download] [--no-webcheck]
"""

from __future__ import annotations

import concurrent.futures
import csv
import io
import json
import os
import re
import socket
import sqlite3
import ssl
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

DATA_DIR = Path(os.environ.get("RIK_DATA_DIR", "/var/lib/talutech-rik"))
BASE_URL = "https://avaandmed.ariregister.rik.ee/sites/default/files/avaandmed/"
BASIC = "ettevotja_rekvisiidid__lihtandmed.csv.zip"
GENERAL = "ettevotja_rekvisiidid__yldandmed.json.zip"
COUNTY = "Järva maakond"
SKIP_FORMS = {"Korteriühistu", "Kohaliku omavalitsuse asutus", "Riigiasutus", "Hooneühistu", "Korteriühistute liit", "Avalik-õiguslik juriidiline isik"}
FREE_MAIL = {
    "gmail.com", "googlemail.com", "hot.ee", "mail.ee", "hotmail.com", "outlook.com", "live.com", "yahoo.com",
    "neti.ee", "online.ee", "icloud.com", "me.com", "msn.com", "inbox.lv", "mail.ru", "yandex.ru", "zoho.com",
    "zohomail.eu", "proton.me", "protonmail.com", "gmx.com", "gmx.net", "hotmail.ee", "suhtlus.ee", "starman.ee",
    "elion.ee", "estpak.ee", "uninet.ee", "tele2.ee", "kpnqwest.ee", "aol.com", "list.ru", "bk.ru", "rambler.ru",
}


def log(*a) -> None:
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def download(name: str) -> Path:
    dst = DATA_DIR / name
    tmp = dst.with_suffix(".part")
    log("download", name)
    req = urllib.request.Request(BASE_URL + name, headers={"User-Agent": "TalutechAdmin/1.0"})
    with urllib.request.urlopen(req, timeout=120) as res, open(tmp, "wb") as out:
        while chunk := res.read(1 << 20):
            out.write(chunk)
    zipfile.ZipFile(tmp).testzip()
    tmp.replace(dst)
    return dst


def load_basic() -> dict[int, dict]:
    z = zipfile.ZipFile(DATA_DIR / BASIC)
    rows = csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding="utf-8-sig"), delimiter=";")
    out: dict[int, dict] = {}
    for r in rows:
        if r["ettevotja_staatus"] != "R" or COUNTY not in (r["asukoha_ehak_tekstina"] or ""):
            continue
        if r["ettevotja_oiguslik_vorm"] in SKIP_FORMS:
            continue
        parts = [p.strip() for p in r["asukoha_ehak_tekstina"].split(",")]
        out[int(r["ariregistri_kood"])] = {
            "code": int(r["ariregistri_kood"]),
            "name": r["nimi"],
            "form": r["ettevotja_oiguslik_vorm"],
            "address": r["ads_normaliseeritud_taisaadress"] or r["asukoht_ettevotja_aadressis"],
            "municipality": parts[-2] if len(parts) >= 2 else "",
            "settlement": parts[0] if parts else "",
            "registered": r["ettevotja_esmakande_kpv"],
            "link": r["teabesysteemi_link"],
        }
    return out


def iter_general(wanted: set[int]):
    """Stream the 4+ GB JSON array, parsing only objects whose registry code is wanted."""
    z = zipfile.ZipFile(DATA_DIR / GENERAL)
    with z.open(z.namelist()[0]) as f:
        buf: list[bytes] = []
        keep = None
        for raw in f:
            if raw.startswith(b"    {") and raw.strip() == b"{":
                buf, keep = [raw], None
                continue
            if keep is None and buf:
                m = re.match(rb'\s*"ariregistri_kood"\s*:\s*(\d+)', raw)
                if m:
                    keep = int(m.group(1)) in wanted
            if keep:
                buf.append(raw)
            if raw.startswith(b"    }") and raw.strip() in (b"}", b"},"):
                if keep:
                    buf[-1] = b"}"
                    try:
                        yield json.loads(b"".join(buf))
                    except Exception as exc:
                        log("parse error", exc)
                buf, keep = [], None


def active(items) -> list[dict]:
    return [i for i in (items or []) if isinstance(i, dict) and not i.get("lopp_kpv")]


def enrich(basic: dict[int, dict]) -> None:
    n = 0
    for obj in iter_general(set(basic)):
        c = basic.get(int(obj.get("ariregistri_kood") or 0))
        if not c:
            continue
        y = obj.get("yldandmed") or {}
        contacts = active(y.get("sidevahendid"))
        c["emails"] = sorted({str(i["sisu"]).strip().lower() for i in contacts if i.get("liik") == "EMAIL" and i.get("sisu")})
        c["phones"] = sorted({str(i["sisu"]).strip() for i in contacts if i.get("liik") in ("TEL", "MOB") and i.get("sisu")})
        c["www"] = sorted({str(i["sisu"]).strip() for i in contacts if i.get("liik") == "WWW" and i.get("sisu")})
        acts = active(y.get("teatatud_tegevusalad"))
        main = next((a for a in acts if a.get("on_pohitegevusala")), acts[0] if acts else None)
        c["emtak"] = (main or {}).get("emtak_kood") or ""
        c["activity"] = (main or {}).get("emtak_tekstina") or ""
        reports = y.get("info_majandusaasta_aruannetest") or []
        emp = None
        for rep in reports:
            try:
                emp = int(rep.get("tootajate_arv"))
                break
            except (TypeError, ValueError):
                continue
        c["employees"] = emp
        if not c["activity"] and reports:
            c["activity"] = reports[0].get("tegevusala_emtak_tekstina") or ""
            c["emtak"] = reports[0].get("tegevusala_emtak_kood") or ""
        n += 1
    log("enriched", n)


def site_for_domain(domain: str) -> str:
    """Return a URL if the domain serves a real-looking website, else ''."""
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    for url in (f"https://{domain}", f"https://www.{domain}", f"http://{domain}"):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (TalutechAdmin site check)"})
            with urllib.request.urlopen(req, timeout=8, context=ctx) as res:
                body = res.read(60000).decode("utf-8", errors="replace").lower()
                final = res.geturl().lower()
            if res.status >= 400 or len(body) < 400:
                continue
            parked = any(s in body for s in ("domain is for sale", "domeen on müügis", "parked", "this domain", "zone.ee", "default web site page", "coming soon", "index of /"))
            if parked:
                continue
            return res.geturl()
        except Exception:
            continue
    return ""


LEGAL_WORDS = {"oü", "ou", "osaühing", "osauhing", "as", "aktsiaselts", "fie", "mtü", "mtu", "tü", "tu", "uü", "uu", "tulundusühistu", "usaldusühing", "täisühing"}


def _norm(s: str) -> str:
    return s.lower().translate(str.maketrans("õäöüšž", "oaousz"))


def name_matches_domain(name: str, domain: str) -> bool:
    label = re.sub(r"[^a-z0-9]", "", _norm(domain.rsplit(".", 1)[0].split(".")[-1]))
    tokens = [t for t in re.findall(r"[a-z0-9]+", _norm(name)) if t not in {_norm(w) for w in LEGAL_WORDS}]
    joined = "".join(tokens)
    if len(label) >= 4 and label in joined:
        return True
    return any(len(t) >= 4 and t in label for t in tokens)


def web_check(companies: list[dict]) -> None:
    domains: dict[str, list[dict]] = {}
    for c in companies:
        c["found_site"] = ""
        c["maybe_site"] = ""
        if c.get("www"):
            continue
        for e in c.get("emails", []):
            d = e.split("@")[-1].strip(". ")
            if d and d not in FREE_MAIL and "." in d:
                domains.setdefault(d, []).append(c)
    log("web check domains", len(domains))
    socket.setdefaulttimeout(10)
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        for d, url in zip(domains, ex.map(site_for_domain, domains)):
            if url:
                shared = len(domains[d]) > 2
                for c in domains[d]:
                    if not shared and name_matches_domain(c["name"], d):
                        c["found_site"] = url
                    else:
                        c["maybe_site"] = url


def name_tokens(name: str) -> list[str]:
    legal = {_norm(w) for w in LEGAL_WORDS}
    return [t for t in re.findall(r"[a-z0-9]+", _norm(name.replace("&", " ja "))) if t not in legal]


def fetch_page(url: str) -> tuple[str, str]:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (TalutechAdmin site check)"})
    with urllib.request.urlopen(req, timeout=8, context=ctx) as res:
        if res.status >= 400:
            return "", ""
        return res.geturl(), res.read(150000).decode("utf-8", errors="replace")


PARKED = ("domain is for sale", "domeen on müügis", "domeen on müüa", "parked", "this domain", "default web site page",
          "coming soon", "index of /", "hosting by", "is registered with", "buy this domain", "domain name for sale")


def guess_site(c: dict) -> str:
    """Try likely domains built from the company name and keep one whose page names the company."""
    toks = name_tokens(c["name"])
    joined, hyph = "".join(toks), "-".join(toks)
    if len(joined) < 4:
        return ""
    labels = [joined] + ([hyph] if hyph != joined else [])
    y = "".join(re.findall(r"[a-z0-9]+", c["name"].lower().translate(str.maketrans("õäöüšž", "oaoysz"))))
    ytoks = [t for t in re.findall(r"[a-z0-9]+", c["name"].lower().translate(str.maketrans("õäöüšž", "oaoysz"))) if t not in {_norm(w) for w in LEGAL_WORDS} | {"osayhing", "tulundusyhistu", "usaldusyhing", "taisyhing"}]
    if "".join(ytoks) != joined and len("".join(ytoks)) >= 4:
        labels.append("".join(ytoks))
    places = {"paide", "turi", "tyri", "jarva", "eesti", "koeru", "ambla", "aravete", "imavere", "albu", "kareda", "roosna", "oisu", "estonia", "baltic", "nordic"}
    if len(toks) > 1 and len(toks[0]) >= 5 and toks[0] not in places:
        labels.append(toks[0])
    domains = [f"{l}.ee" for l in labels] + [f"{joined}.com", f"{joined}.eu"]
    key = [t for t in toks if len(t) >= 3] or toks
    for d in domains:
        if any(len(part) > 63 or not part for part in d.split(".")):
            continue
        try:
            socket.getaddrinfo(d, 443)
        except Exception:
            continue
        for url in (f"https://{d}", f"https://www.{d}", f"http://{d}"):
            try:
                final, body = fetch_page(url)
            except Exception:
                continue
            if len(body) < 400:
                continue
            text = _norm(re.sub(r"<[^>]+>", " ", body))
            flat = re.sub(r"[^a-z0-9]", "", text)
            if any(p in text for p in PARKED) and joined not in flat:
                break
            host = re.sub(r"^https?://(www\.)?", "", final.lower()).split("/")[0]
            if not any(l in re.sub(r"[^a-z0-9]", "", host) for l in labels):
                break  # redirected to some other site
            named = str(c["code"]) in body or joined in flat or all(t in text for t in key)
            estonian = host.endswith(".ee") or str(c["code"]) in body or "+372" in body or any(
                w in text for w in ("eesti", "estonia", "paide", "turi", "jarva", "koeru", "ambla", "imavere", "aravete", "oisu"))
            if named and estonian:
                return final
            break
    return ""


def _safe_guess(c: dict) -> str:
    try:
        return guess_site(c)
    except Exception:
        return ""


def name_check(companies: list[dict]) -> None:
    todo = [c for c in companies if not c.get("www") and not c.get("found_site")]
    log("name-based domain check", len(todo))
    hits = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
        for c, url in zip(todo, ex.map(_safe_guess, todo)):
            if url:
                c["found_site"] = url
                hits += 1
    log("name-based hits", hits)


def write_db(companies: list[dict]) -> None:
    tmp = DATA_DIR / "companies.db.tmp"
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.execute(
        """CREATE TABLE companies (
            code INTEGER PRIMARY KEY, name TEXT, form TEXT, address TEXT, municipality TEXT, settlement TEXT,
            registered TEXT, link TEXT, emails TEXT, phones TEXT, www TEXT, found_site TEXT,
            emtak TEXT, activity TEXT, employees INTEGER, maybe_site TEXT)"""
    )
    db.executemany(
        "INSERT INTO companies VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [
            (c["code"], c["name"], c["form"], c["address"], c["municipality"], c["settlement"], c["registered"], c["link"],
             ", ".join(c.get("emails", [])), ", ".join(c.get("phones", [])), ", ".join(c.get("www", [])),
             c.get("found_site", ""), c.get("emtak", ""), c.get("activity", ""), c.get("employees"), c.get("maybe_site", ""))
            for c in companies
        ],
    )
    db.execute("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)")
    db.execute("INSERT INTO meta VALUES ('imported_at', ?)", (time.strftime("%Y-%m-%d %H:%M"),))
    db.commit()
    db.close()
    tmp.replace(DATA_DIR / "companies.db")


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if "--no-download" not in sys.argv:
        download(BASIC)
        download(GENERAL)
    basic = load_basic()
    log("Järva companies", len(basic))
    enrich(basic)
    companies = list(basic.values())
    if "--no-webcheck" not in sys.argv:
        web_check(companies)
        name_check(companies)
    write_db(companies)
    log("done", len(companies), "companies;",
        sum(1 for c in companies if not c.get("www") and not c.get("found_site")), "without website")


if __name__ == "__main__":
    main()
