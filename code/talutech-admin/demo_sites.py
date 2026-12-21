"""Näidislehtede generaator: demo.talutech.ee/<slug>/

Eraldi moodul, server.py kutsub ainult handle(...) välja.
Lehed on staatilised HTML-failid kaustas DEMO_ROOT.
"""
from __future__ import annotations

import html
import json
import os
import re
import shutil
import time
import urllib.parse
from pathlib import Path

DEMO_ROOT = Path(os.environ.get("TALUTECH_DEMO_ROOT", "/var/www/demo"))
DEMO_BASE_URL = os.environ.get("TALUTECH_DEMO_URL", "https://demo.talutech.ee")
ALLOWED_ROLES = ("admin", "müügispetsialist")
RESERVED = {"assets", "static", "api", "index", "admin", "www"}

E = html.escape

# ---------------------------------------------------------------- valdkonnad
INDUSTRIES: dict[str, dict] = {
    "ehitus": {
        "label": "Ehitus ja renoveerimine", "dark": True,
        "bg": "#14181d", "surface": "#1d232a", "fg": "#f2f4f6", "mute": "#9aa5b1", "accent": "#f5a524", "accent2": "#ffcf70",
        "font": "Archivo", "weight": "800",
        "hero": "Ehitame kindlalt, tähtajaks ja ausa hinnaga",
        "sub": "{name} teeb ehitus- ja renoveerimistöid {area}. Väikesest remondist kuni võtmed-kätte lahendusteni.",
        "services": [
            ("Üldehitustööd", "Vundamendist katuseni, korralikult ja ehitusnormide järgi."),
            ("Renoveerimine", "Värskendame korteri, maja või äripinna vastavalt teie soovidele."),
            ("Katusetööd", "Uued katused, remont ja vihmaveesüsteemid."),
            ("Fassaaditööd", "Soojustus, krohv ja voodrid, mis peavad vastu aastaid."),
            ("Siseviimistlus", "Seinad, põrandad ja laed. Puhas tulemus, korras tööala."),
            ("Projektijuhtimine", "Hoiame ajakava ja eelarve kontrolli all, teie ei pea muretsema."),
        ],
        "why": [("Kogenud meeskond", "Oma ala meistrid, kes vastutavad tulemuse eest."),
                ("Selge hinnapakkumine", "Teate enne töö algust, mis see maksma läheb."),
                ("Garantii", "Anname tehtud töödele garantii.")],
        "quotes": [("Kõik sai valmis lubatud ajaks ja tööala jäeti iga päev korda.", "Marko, eramu omanik"),
                   ("Väga professionaalne suhtlus algusest lõpuni. Soovitan!", "Kertu, korteri renoveerimine")],
    },
    "autoremont": {
        "label": "Autoremont ja hooldus", "dark": True,
        "bg": "#0e0f12", "surface": "#18191e", "fg": "#f4f4f5", "mute": "#a1a1aa", "accent": "#ef3b48", "accent2": "#ff7a83",
        "font": "Barlow Condensed", "weight": "700",
        "hero": "Teie auto on heades kätes",
        "sub": "{name} hooldab ja remondib sõiduautosid {area}. Ausad hinnad, kiire teenindus ja selge selgitus, mida tehti.",
        "services": [
            ("Hooldus ja õlivahetus", "Tootja nõuetele vastav hooldus, säilib ka garantii."),
            ("Diagnostika", "Leiame vea kiiresti ja selgitame, mida on vaja teha."),
            ("Pidurid ja veermik", "Ohutus eelkõige: klotsid, kettad, amordid ja rattakoopad."),
            ("Rehvitööd", "Rehvivahetus, tasakaalustamine ja rehvihotell."),
            ("Kliimaseadme hooldus", "Täitmine, desinfitseerimine ja lekete otsing."),
            ("Ülevaatuseks valmistumine", "Kontrollime auto üle, et ülevaatus läheks esimese korraga."),
        ],
        "why": [("Kiire aeg", "Saate aja tavaliselt samaks või järgmiseks päevaks."),
                ("Hind enne tööd", "Ühtegi üllatust arvel. Kooskõlastame kõik enne."),
                ("Kvaliteetsed varuosad", "Kasutame usaldusväärseid tootjaid.")],
        "quotes": [("Leidsid vea, mida teised ei leidnud, ja hind oli täpselt see, mis lubati.", "Rain, Audi A4"),
                   ("Kiire ja sõbralik teenindus. Auto oli valmis juba lõunaks.", "Liis, Toyota Corolla")],
    },
    "ilu": {
        "label": "Ilusalong ja juuksur", "dark": False,
        "bg": "#faf6f2", "surface": "#ffffff", "fg": "#3a2e2a", "mute": "#8a7a73", "accent": "#b4786a", "accent2": "#e3b9ad",
        "font": "Cormorant Garamond", "weight": "600",
        "hero": "Aeg iseendale",
        "sub": "{name} on hubane ilusalong {area}. Tule ja lase end hellitada, meie hoolitseme ülejäänu eest.",
        "services": [
            ("Juukselõikus ja soeng", "Naiste, meeste ja laste lõikused ning pidulikud soengud."),
            ("Värvimine", "Balayage, triibud ja toonimine, mis sobib just sulle."),
            ("Maniküür ja pediküür", "Hoolitsetud käed ja jalad, geellakk ja disain."),
            ("Näohooldus", "Puhastus, niisutus ja hooldused vastavalt nahatüübile."),
            ("Ripsmed ja kulmud", "Pikendused, lamineerimine, värvimine ja kujundamine."),
            ("Meik", "Päeva-, õhtu- ja pulmameik."),
        ],
        "why": [("Kogenud meistrid", "Täiendame end pidevalt ja jälgime trende."),
                ("Kvaliteetsed tooted", "Kasutame professionaalseid ja nahasõbralikke tooteid."),
                ("Mugav broneerimine", "Helista või kirjuta, leiame sobiva aja.")],
        "quotes": [("Parim lõikus, mis mul aastate jooksul olnud on. Tulen kindlasti tagasi!", "Maria"),
                   ("Väga hubane koht ja meister kuulas täpselt, mida ma soovisin.", "Helen")],
    },
    "toitlustus": {
        "label": "Kohvik, restoran ja catering", "dark": False,
        "bg": "#fff8ef", "surface": "#ffffff", "fg": "#2b1d14", "mute": "#8b735f", "accent": "#c2410c", "accent2": "#f59e0b",
        "font": "Playfair Display", "weight": "700",
        "hero": "Värske toit, mille pärast tullakse tagasi",
        "sub": "{name} pakub maitsvat kodust toitu {area}. Kohalikud toorained, sõbralik teenindus ja hubane õhkkond.",
        "services": [
            ("Päevapakkumised", "Iga päev uus ja soodne lõunapakkumine."),
            ("À la carte menüü", "Hooajalised road kohalikust toorainest."),
            ("Catering", "Toitlustame sünnipäevi, firmaüritusi ja pulmi."),
            ("Peod ja sündmused", "Broneeri ruum oma seltskonnale."),
            ("Kaasa võtmiseks", "Telli ette ja võta toit kaasa."),
            ("Kohvik ja küpsetised", "Värske kohv ja kohapeal küpsetatud koogid."),
        ],
        "why": [("Kohalik tooraine", "Teeme koostööd lähedal asuvate tootjatega."),
                ("Valmistatud kohapeal", "Kõik road tehakse meie köögis algusest lõpuni."),
                ("Sõbralik teenindus", "Tunned end nagu kodus.")],
        "quotes": [("Parimad lõunad linnas ja alati naeratusega serveeritud.", "Andres"),
                   ("Tellisime cateringi firmapeole, kõik olid vaimustuses.", "Kristiina, üritusejuht")],
    },
    "majutus": {
        "label": "Majutus ja puhkemaja", "dark": False,
        "bg": "#f3f6f4", "surface": "#ffffff", "fg": "#1f2d27", "mute": "#6b7c74", "accent": "#2f6f5e", "accent2": "#c9a86a",
        "font": "Fraunces", "weight": "600",
        "hero": "Rahulik puhkus looduse keskel",
        "sub": "{name} pakub hubast majutust {area}. Ideaalne koht puhkuseks, perepäevadeks ja seminarideks.",
        "services": [
            ("Mugavad toad", "Puhtad ja valgusküllased toad kõigi mugavustega."),
            ("Saun", "Puuküttega saun, mis teeb meele rahulikuks."),
            ("Hommikusöök", "Kohalikest toodetest valmistatud hommikusöök."),
            ("Seminarid ja peod", "Ruumid kuni suurema seltskonna jaoks."),
            ("Grillimisvõimalus", "Õdus terrass ja grillnurk õhtuteks."),
            ("Loodus lähedal", "Matkarajad, metsad ja veekogud käe-jala juures."),
        ],
        "why": [("Rahu ja vaikus", "Eemal linnakärast, ometi kergesti ligipääsetav."),
                ("Paindlik broneerimine", "Kirjuta või helista, leiame sobiva lahenduse."),
                ("Personaalne vastuvõtt", "Võõrustaja, kes teab kohalikke häid kohti.")],
        "quotes": [("Imeline koht, kus tõesti puhata. Saun oli suurepärane!", "Perekond Tamm"),
                   ("Pidasime siin firma suvepäevi ja kõik sujus laitmatult.", "Tiina, projektijuht")],
    },
    "raamatupidamine": {
        "label": "Raamatupidamine ja finants", "dark": False,
        "bg": "#f5f7fc", "surface": "#ffffff", "fg": "#14213d", "mute": "#64708a", "accent": "#2b59c3", "accent2": "#7aa2ff",
        "font": "Manrope", "weight": "800",
        "hero": "Raamatupidamine, mille pärast ei pea muretsema",
        "sub": "{name} pakub raamatupidamis- ja nõustamisteenust väikese- ja keskmise suurusega ettevõtetele {area}.",
        "services": [
            ("Raamatupidamisteenus", "Igapäevane arvestus täpselt ja tähtaegselt."),
            ("Palgaarvestus", "Palgad, maksud ja deklaratsioonid korrektselt."),
            ("Aruandlus", "Majandusaasta aruanded ja juhtimisaruanded."),
            ("Maksunõustamine", "Aitame teha õigeid ja säästlikke otsuseid."),
            ("Ettevõtte asutamine", "Juhendame algusest peale, et start oleks sujuv."),
            ("E-arved ja digilahendused", "Paberivaba ja automatiseeritud asjaajamine."),
        ],
        "why": [("Täpsus ja tähtajad", "Kõik aruanded esitatakse õigel ajal."),
                ("Kindel kontaktisik", "Teil on oma raamatupidaja, kes tunneb teie äri."),
                ("Läbipaistev hind", "Kuutasu vastavalt mahule, ilma peidetud kuludeta.")],
        "quotes": [("Saan nüüd keskenduda oma äri arendamisele, raamatupidamine on heades kätes.", "Siim, OÜ juhataja"),
                   ("Alati kiire vastus ja asjalik nõu. Väga rahul!", "Kadri, e-poe omanik")],
    },
    "koristus": {
        "label": "Koristus ja puhastus", "dark": False,
        "bg": "#f2fbfa", "surface": "#ffffff", "fg": "#123634", "mute": "#5f7f7c", "accent": "#0e9f9a", "accent2": "#6ee7df",
        "font": "Nunito", "weight": "800",
        "hero": "Puhas kodu ja kontor ilma vaevata",
        "sub": "{name} pakub professionaalset koristusteenust kodudele ja ettevõtetele {area}.",
        "services": [
            ("Kodukoristus", "Regulaarne või ühekordne koristus, teie aja järgi."),
            ("Kontorikoristus", "Puhas töökeskkond iga päev."),
            ("Suurpuhastus", "Põhjalik puhastus nurgast nurka."),
            ("Akende pesu", "Säravad aknad seest ja väljast."),
            ("Remondijärgne koristus", "Eemaldame ehitustolmu ja jäägid."),
            ("Vaipade ja mööbli puhastus", "Sügavpuhastus pehmele mööblile ja vaipadele."),
        ],
        "why": [("Usaldusväärsed töötajad", "Kontrollitud ja koolitatud meeskond."),
                ("Keskkonnasõbralikud vahendid", "Ohutud lastele ja lemmikloomadele."),
                ("Paindlik graafik", "Koristame ka õhtuti ja nädalavahetustel.")],
        "quotes": [("Kodu on pärast nende külastust nagu uus. Täpsed ja sõbralikud.", "Merike"),
                   ("Meie kontor on alati korras ja suhtlus lihtne.", "Jaan, büroojuht")],
    },
    "elekter": {
        "label": "Elektritööd", "dark": True,
        "bg": "#0b1220", "surface": "#131c2e", "fg": "#eef2f8", "mute": "#94a3b8", "accent": "#facc15", "accent2": "#fde68a",
        "font": "Space Grotesk", "weight": "700",
        "hero": "Elektritööd ohutult ja korrektselt",
        "sub": "{name} teeb elektripaigaldus- ja hooldustöid eraisikutele ning ettevõtetele {area}.",
        "services": [
            ("Elektripaigaldus", "Uued paigaldused ja olemasolevate uuendamine."),
            ("Rikkeotsing ja remont", "Leiame ja kõrvaldame rikked kiiresti."),
            ("Valgustus", "Sise- ja välisvalgustuse lahendused."),
            ("Elektrikilbid", "Kilpide paigaldus ja moderniseerimine."),
            ("Päikesepaneelid", "Päikeseelektrijaamade paigaldus ja ühendamine."),
            ("Mõõtmised ja auditid", "Kontrollmõõtmised ja vajalikud dokumendid."),
        ],
        "why": [("Pädev ja kogenud", "Töid teevad vajaliku kvalifikatsiooniga spetsialistid."),
                ("Ohutus eelkõige", "Järgime kõiki nõudeid ja standardeid."),
                ("Kiire reageerimine", "Rikke korral jõuame kohale võimalikult kiiresti.")],
        "quotes": [("Tulid kiiresti ja leidsid rikke kohe üles. Väga asjalikud mehed.", "Toomas"),
                   ("Paigaldasid meie majale päikesepaneelid, kõik sujus suurepäraselt.", "Pille")],
    },
    "torutood": {
        "label": "Torutööd ja küte", "dark": False,
        "bg": "#f2f7fc", "surface": "#ffffff", "fg": "#0f2740", "mute": "#5b7189", "accent": "#0369a1", "accent2": "#38bdf8",
        "font": "Rubik", "weight": "700",
        "hero": "Kiire ja korralik abi torustikuga",
        "sub": "{name} teeb santehnika-, kütte- ja kanalisatsioonitöid {area}. Tuleme kohale ka avarii korral.",
        "services": [
            ("Avariitööd", "Lekked ja ummistused kõrvaldame kiiresti."),
            ("Santehnika paigaldus", "WC-potid, valamud, dušid ja segistid."),
            ("Küttesüsteemid", "Põrandaküte, radiaatorid ja soojuspumbad."),
            ("Kanalisatsioon", "Ummistuste likvideerimine ja torustiku uuendus."),
            ("Boilerid", "Boilerite paigaldus, hooldus ja vahetus."),
            ("Vannitoa remont", "Vannitoa uuendus algusest lõpuni."),
        ],
        "why": [("Kiire kohalejõudmine", "Avarii korral tuleme samal päeval."),
                ("Korralik töö", "Tööd tehakse korralikult, et probleem ei korduks."),
                ("Ausad hinnad", "Hinnad on selged enne töö algust.")],
        "quotes": [("Toru purunes reede õhtul ja nad tulid tunni ajaga. Suur aitäh!", "Kaido"),
                   ("Uus vannituba sai täpselt selline, nagu soovisime.", "Anneli")],
    },
    "haljastus": {
        "label": "Haljastus ja aiatööd", "dark": False,
        "bg": "#f5f8ef", "surface": "#ffffff", "fg": "#1f2a13", "mute": "#6b7558", "accent": "#4d7c0f", "accent2": "#a3c95a",
        "font": "DM Serif Display", "weight": "400",
        "hero": "Ilus aed ilma muredeta",
        "sub": "{name} hoolitseb aedade ja haljasalade eest {area}. Kujundame, rajame ja hooldame.",
        "services": [
            ("Muru niitmine", "Regulaarne niitmine kogu hooaja vältel."),
            ("Haljastus ja istutus", "Peenrad, hekid ja puud teie soovide järgi."),
            ("Hekkide pügamine", "Korras ja kaunid hekid."),
            ("Kiviparketi paigaldus", "Teed, platsid ja terrassid."),
            ("Lumekoristus", "Talvine hooldus, et teed oleks alati puhtad."),
            ("Puude hooldus", "Võrade hooldus ja ohtlike puude langetamine."),
        ],
        "why": [("Aastaringne hooldus", "Kevadest talveni oleme olemas."),
                ("Oma tehnika", "Kaasaegsed masinad ja tööriistad."),
                ("Rohelise näpuga meeskond", "Teame, mis Eesti kliimas kasvab.")],
        "quotes": [("Aed on nii ilus, et naabrid käivad küsimas, kes selle tegi.", "Ülle"),
                   ("Usaldusväärsed ja täpsed. Hooldavad meie kortermaja territooriumi.", "KÜ esimees Peeter")],
    },
    "transport": {
        "label": "Kolimine ja transport", "dark": True,
        "bg": "#10141c", "surface": "#1a202b", "fg": "#f3f4f6", "mute": "#9ca3af", "accent": "#f97316", "accent2": "#fdba74",
        "font": "Archivo", "weight": "800",
        "hero": "Kolimine ja vedu ilma stressita",
        "sub": "{name} aitab kolida ja vedada kaupa {area}. Hoolikalt, kiiresti ja kokkulepitud ajal.",
        "services": [
            ("Kodukolimine", "Pakime, veame ja tõstame, teie ainult juhendate."),
            ("Kontorikolimine", "Minimaalse seisakuga ka nädalavahetusel."),
            ("Kaubavedu", "Väiksemad ja suuremad saadetised üle Eesti."),
            ("Mööbli kokkupanek", "Võtame lahti ja paneme uuesti kokku."),
            ("Utiliseerimine", "Viime vana mööbli ja prahi ära."),
            ("Pakkematerjalid", "Kastid, kile ja kõik vajalik."),
        ],
        "why": [("Hoolikas käsitlemine", "Teie asjad on kaitstud ja kindlustatud."),
                ("Täpselt kokkulepitud ajal", "Hoiame ajakavast kinni."),
                ("Fikseeritud hind", "Teate hinda juba enne kolimist.")],
        "quotes": [("Kolimine võttis poole vähem aega kui kartsin. Mitte ükski asi ei läinud katki.", "Karl"),
                   ("Väga professionaalne meeskond, kasutame ka edaspidi.", "Evelin, kontorijuht")],
    },
    "it": {
        "label": "IT-abi ja arvutiremont", "dark": True,
        "bg": "#0a0f1c", "surface": "#121a2c", "fg": "#e8eefc", "mute": "#8b98b5", "accent": "#22d3ee", "accent2": "#818cf8",
        "font": "Space Grotesk", "weight": "700",
        "hero": "Teie IT töötab, kui meie hoolitseme",
        "sub": "{name} pakub arvutiabi ja IT-tuge kodudele ning ettevõtetele {area}.",
        "services": [
            ("Arvutiremont", "Sülearvutite ja lauaarvutite parandus ning uuendus."),
            ("IT-tugi ettevõtetele", "Igapäevane tugi ja hooldus kuutasuga."),
            ("Võrgud ja WiFi", "Kiire ja turvaline võrk kontorisse ja koju."),
            ("Andmete taastamine", "Päästame kaotatud failid ja pildid."),
            ("Varundus ja turvalisus", "Kaitse viiruste ja andmekao vastu."),
            ("Seadmete seadistus", "Arvutid, printerid ja telefonid tööle."),
        ],
        "why": [("Kiire abi", "Kaugtugi juba samal päeval."),
                ("Arusaadav keel", "Selgitame ilma keerulise žargoonita."),
                ("Ettevõtetele ja eraisikutele", "Lahendused igale vajadusele.")],
        "quotes": [("Sülearvuti töötab nagu uus ja kõik failid jäid alles.", "Mari"),
                   ("Meie kontori IT on nüüd lõpuks korras ja muret pole.", "Rasmus, tegevjuht")],
    },
    "massaaz": {
        "label": "Massaaž ja heaolu", "dark": False,
        "bg": "#f4f7f4", "surface": "#ffffff", "fg": "#26332c", "mute": "#6f7d75", "accent": "#5b8a72", "accent2": "#c9b28a",
        "font": "Cormorant Garamond", "weight": "600",
        "hero": "Lõõgastus kehale ja meelele",
        "sub": "{name} pakub massaaži ja heaoluteenuseid {area}. Võta hetk endale ja tule puhkama.",
        "services": [
            ("Klassikaline massaaž", "Leevendab pingeid ja parandab enesetunnet."),
            ("Spordimassaaž", "Aitab taastuda ja ennetab vigastusi."),
            ("Lõõgastav massaaž", "Rahulik ja rahustav hoolitsus."),
            ("Selja- ja kaelamassaaž", "Kontoritöö pingete leevendamiseks."),
            ("Kinkekaardid", "Ideaalne kingitus igaks puhuks."),
            ("Ettevõtete massaažipäevad", "Tuleme ise teie kontorisse."),
        ],
        "why": [("Kogenud massöör", "Kutseline ja pidevalt täienduv."),
                ("Rahulik keskkond", "Hubane ruum ja aeg ainult sinule."),
                ("Paindlikud ajad", "Ka õhtuti ja nädalavahetustel.")],
        "quotes": [("Pärast massaaži on selg nagu uus. Käin nüüd regulaarselt.", "Katrin"),
                   ("Väga professionaalne ja meeldiv kogemus.", "Martin")],
    },
    "uldine": {
        "label": "Muu teenus (üldine)", "dark": False,
        "bg": "#f7f7fb", "surface": "#ffffff", "fg": "#1d1b2e", "mute": "#6b6880", "accent": "#6d28d9", "accent2": "#a78bfa",
        "font": "Plus Jakarta Sans", "weight": "800",
        "hero": "Usaldusväärne partner teie igapäevastes vajadustes",
        "sub": "{name} pakub kvaliteetset teenust eraisikutele ja ettevõtetele {area}.",
        "services": [
            ("Konsultatsioon", "Kuulame ära ja leiame parima lahenduse."),
            ("Planeerimine", "Selge plaan ja ajakava enne töö algust."),
            ("Teostus", "Teeme töö korralikult ja õigel ajal."),
            ("Hooldus ja tugi", "Oleme olemas ka pärast töö lõppu."),
            ("Ettevõtetele", "Paindlikud lahendused ärikliendile."),
            ("Eraklientidele", "Isiklik lähenemine igale kliendile."),
        ],
        "why": [("Kogemus", "Oleme oma valdkonnas tegutsenud aastaid."),
                ("Kvaliteet", "Hoolime igast detailist."),
                ("Usaldus", "Meie kliendid tulevad tagasi.")],
        "quotes": [("Väga meeldiv koostöö ja tulemus ületas ootusi.", "Kristjan"),
                   ("Kiire, asjalik ja sõbralik. Soovitan kõigile!", "Laura")],
    },
}

TRANS = str.maketrans({"õ": "o", "ä": "a", "ö": "o", "ü": "u", "š": "s", "ž": "z", "Õ": "o", "Ä": "a", "Ö": "o", "Ü": "u", "Š": "s", "Ž": "z"})
LEGAL = re.compile(r"\b(oü|as|mtü|fie|tü|uü|sa)\b", re.I)


def slugify(name: str) -> str:
    s = LEGAL.sub(" ", name.lower()).translate(TRANS)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:48].strip("-") or "firma"


def area_phrase(city: str) -> str:
    c = city.strip()
    if not c:
        return "üle Eesti"
    gen = c + "a" if c[-1].lower() not in "aeiouõäöüy" else c
    return f"{gen} ja lähiümbruse klientidele"


def initials(name: str) -> str:
    words = [w for w in re.split(r"\s+", LEGAL.sub(" ", name)) if w and w[0].isalnum()]
    if not words:
        return "•"
    return (words[0][0] + (words[1][0] if len(words) > 1 else "")).upper()


# ---------------------------------------------------------------- HTML
def build_html(d: dict) -> str:
    ind = INDUSTRIES.get(d["industry"]) or INDUSTRIES["uldine"]
    name = d["company"].strip()
    area = area_phrase(d.get("city", ""))
    hero = d.get("tagline") or ind["hero"]
    sub = ind["sub"].format(name=name, area=area)
    if d.get("services"):
        custom = [s.strip() for s in re.split(r"[,\n;]+", d["services"]) if s.strip()][:9]
        services = [(s, "") for s in custom]
    else:
        services = ind["services"]
    phone, email, addr, city = (d.get(k, "").strip() for k in ("phone", "email", "address", "city"))
    full_addr = ", ".join(x for x in (addr, city) if x)
    font_q = urllib.parse.quote_plus(ind["font"])
    year = time.strftime("%Y")

    contact_rows = []
    if phone:
        contact_rows.append(f'<a class="crow" href="tel:{E(re.sub(r"[^0-9+]", "", phone))}"><span class="ci">☎</span><span><small>Telefon</small>{E(phone)}</span></a>')
    if email:
        contact_rows.append(f'<a class="crow" href="mailto:{E(email)}"><span class="ci">✉</span><span><small>E-post</small>{E(email)}</span></a>')
    if full_addr:
        contact_rows.append(f'<div class="crow"><span class="ci">⌖</span><span><small>Aadress</small>{E(full_addr)}</span></div>')
    if not contact_rows:
        contact_rows.append('<div class="crow"><span class="ci">☎</span><span><small>Kontakt</small>Telefon ja e-post lisatakse siia</span></div>')
    map_html = ""
    if full_addr:
        q = urllib.parse.quote(full_addr + ", Eesti")
        map_html = f'<iframe class="map" loading="lazy" title="Kaart" src="https://maps.google.com/maps?q={q}&z=14&output=embed"></iframe>'

    svc_html = "".join(
        f'<article class="svc reveal"><div class="num">{i+1:02d}</div><h3>{E(t)}</h3>{f"<p>{E(p)}</p>" if p else ""}</article>'
        for i, (t, p) in enumerate(services))
    why_html = "".join(f'<div class="why reveal"><div class="tick">✓</div><div><h4>{E(t)}</h4><p>{E(p)}</p></div></div>' for t, p in ind["why"])
    quote_html = "".join(f'<figure class="quote reveal"><blockquote>“{E(q)}”</blockquote><figcaption>{E(a)}</figcaption></figure>' for q, a in ind["quotes"])
    cta_href = f"tel:{E(re.sub(r'[^0-9+]', '', phone))}" if phone else "#kontakt"
    cta_label = "Helista kohe" if phone else "Võta ühendust"

    v = ind
    return f"""<!doctype html>
<html lang="et">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{E(name)} | {E(ind["label"])}</title>
<meta name="description" content="{E(sub)}">
<meta property="og:title" content="{E(name)}">
<meta property="og:description" content="{E(hero)}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='{urllib.parse.quote(v['accent'])}'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family={font_q}:wght@400;600;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{{--bg:{v['bg']};--sf:{v['surface']};--fg:{v['fg']};--mute:{v['mute']};--ac:{v['accent']};--ac2:{v['accent2']};--hf:'{v['font']}',Georgia,serif;--line:{'#ffffff14' if v['dark'] else '#00000012'}}}
*{{box-sizing:border-box;margin:0;padding:0}}
html{{scroll-behavior:smooth}}
body{{background:var(--bg);color:var(--fg);font:16px/1.65 Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}}
a{{color:inherit;text-decoration:none}}
.wrap{{max-width:1160px;margin:0 auto;padding:0 24px}}
h1,h2,h3,h4{{font-family:var(--hf);font-weight:{v['weight']};line-height:1.1;letter-spacing:-.01em}}
.nav{{position:sticky;top:0;z-index:20;backdrop-filter:blur(14px);background:color-mix(in srgb,var(--bg) 82%,transparent);border-bottom:1px solid var(--line)}}
.nav .wrap{{display:flex;align-items:center;justify-content:space-between;height:72px}}
.logo{{display:flex;align-items:center;gap:12px;font-family:var(--hf);font-weight:{v['weight']};font-size:20px}}
.mark{{width:40px;height:40px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(135deg,var(--ac),var(--ac2));color:{'#111' if v['dark'] else '#fff'};font:700 15px Inter;letter-spacing:.02em}}
.links{{display:flex;gap:30px;font-size:15px;color:var(--mute)}}
.links a:hover{{color:var(--fg)}}
.btn{{display:inline-flex;align-items:center;gap:8px;padding:14px 24px;border-radius:999px;font-weight:600;font-size:15px;transition:transform .2s,box-shadow .2s}}
.btn.p{{background:var(--ac);color:{'#111' if v['dark'] else '#fff'};box-shadow:0 10px 30px -10px var(--ac)}}
.btn.p:hover{{transform:translateY(-2px);box-shadow:0 16px 36px -10px var(--ac)}}
.btn.g{{border:1px solid var(--line);background:var(--sf)}}
.hero{{position:relative;overflow:hidden;padding:110px 0 120px}}
.hero::before{{content:"";position:absolute;width:720px;height:720px;right:-180px;top:-220px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--ac) 38%,transparent),transparent 65%);filter:blur(10px)}}
.hero::after{{content:"";position:absolute;inset:0;background-image:radial-gradient(var(--line) 1px,transparent 1px);background-size:26px 26px;mask-image:linear-gradient(180deg,#000,transparent 80%);pointer-events:none}}
.hero .wrap{{position:relative;z-index:1;display:grid;grid-template-columns:1.25fr .9fr;gap:56px;align-items:center}}
.eyebrow{{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;border:1px solid var(--line);background:var(--sf);font-size:13px;color:var(--mute);margin-bottom:26px}}
.eyebrow i{{width:8px;height:8px;border-radius:50%;background:var(--ac);box-shadow:0 0 12px var(--ac)}}
.hero h1{{font-size:clamp(40px,6vw,72px);margin-bottom:22px}}
.hero h1 em{{font-style:normal;background:linear-gradient(90deg,var(--ac),var(--ac2));-webkit-background-clip:text;background-clip:text;color:transparent}}
.hero p.lead{{font-size:19px;color:var(--mute);max-width:560px;margin-bottom:36px}}
.cta{{display:flex;gap:14px;flex-wrap:wrap}}
.card{{background:var(--sf);border:1px solid var(--line);border-radius:22px;padding:30px;box-shadow:0 30px 80px -40px #0006}}
.qform h3{{font-size:24px;margin-bottom:6px}}
.qform p{{color:var(--mute);font-size:14px;margin-bottom:18px}}
.qform input,.qform textarea{{width:100%;padding:13px 15px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:inherit;font-size:15px;margin-bottom:10px}}
.qform button{{width:100%;justify-content:center;border:0;cursor:pointer}}
section{{padding:100px 0}}
.sh{{max-width:640px;margin-bottom:52px}}
.sh small{{color:var(--ac);font-weight:600;letter-spacing:.14em;text-transform:uppercase;font-size:12px}}
.sh h2{{font-size:clamp(32px,4vw,48px);margin-top:10px}}
.grid{{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}}
.svc{{background:var(--sf);border:1px solid var(--line);border-radius:20px;padding:30px;transition:transform .25s,border-color .25s}}
.svc:hover{{transform:translateY(-4px);border-color:color-mix(in srgb,var(--ac) 55%,transparent)}}
.svc .num{{font:600 13px Inter;color:var(--ac);margin-bottom:28px;display:flex;align-items:center;gap:10px}}
.svc .num::after{{content:"";height:1px;flex:1;background:var(--line)}}
.svc h3{{font-size:23px;margin-bottom:10px}}
.svc p{{color:var(--mute);font-size:15px}}
.about{{background:var(--sf);border-block:1px solid var(--line)}}
.about .wrap{{display:grid;grid-template-columns:1fr 1fr;gap:64px;align-items:center}}
.about p.big{{font-size:20px;color:var(--mute);margin-top:18px}}
.why{{display:flex;gap:18px;padding:22px 0;border-bottom:1px solid var(--line)}}
.why:last-child{{border:0}}
.tick{{flex:none;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,var(--ac) 16%,transparent);color:var(--ac);font-weight:700}}
.why h4{{font-size:20px;margin-bottom:4px}}
.why p{{color:var(--mute);font-size:15px}}
.quotes{{display:grid;grid-template-columns:1fr 1fr;gap:20px}}
.quote{{background:var(--sf);border:1px solid var(--line);border-radius:20px;padding:34px}}
.quote blockquote{{font-family:var(--hf);font-size:24px;line-height:1.35;margin-bottom:18px}}
.quote figcaption{{color:var(--mute);font-size:14px}}
.contact .wrap{{display:grid;grid-template-columns:1fr 1.1fr;gap:40px;align-items:stretch}}
.crow{{display:flex;gap:16px;align-items:center;padding:18px 0;border-bottom:1px solid var(--line);font-size:18px}}
.crow small{{display:block;color:var(--mute);font-size:12px;letter-spacing:.08em;text-transform:uppercase}}
.ci{{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--ac) 16%,transparent);color:var(--ac);font-size:19px}}
.map{{width:100%;height:100%;min-height:340px;border:0;border-radius:22px;filter:{'invert(.9) hue-rotate(180deg) saturate(.6)' if v['dark'] else 'saturate(.85)'}}}
.band{{margin:0 24px 100px;border-radius:28px;padding:64px 40px;text-align:center;background:linear-gradient(135deg,var(--ac),color-mix(in srgb,var(--ac) 60%,var(--ac2)));color:{'#111' if v['dark'] else '#fff'}}}
.band h2{{font-size:clamp(30px,4vw,44px);margin-bottom:12px}}
.band p{{opacity:.85;margin-bottom:28px}}
.band .btn{{background:{'#111' if v['dark'] else '#fff'};color:{'#fff' if v['dark'] else v['accent']}}}
footer{{border-top:1px solid var(--line);padding:34px 0;color:var(--mute);font-size:14px}}
footer .wrap{{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}}
.demo-tag{{position:fixed;left:16px;bottom:16px;z-index:50;display:flex;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;background:#0b0d12e6;color:#e8ecf3;font:500 12.5px Inter;box-shadow:0 10px 30px -10px #000a;backdrop-filter:blur(8px)}}
.demo-tag b{{color:#6fd6ff}}
.reveal{{opacity:0;transform:translateY(18px);transition:opacity .7s,transform .7s}}
.reveal.in{{opacity:1;transform:none}}
.toast{{position:fixed;right:20px;bottom:20px;z-index:60;padding:14px 18px;border-radius:14px;background:var(--fg);color:var(--bg);font-size:14px;opacity:0;transform:translateY(10px);transition:.3s;pointer-events:none}}
.toast.show{{opacity:1;transform:none}}
@media(max-width:900px){{.links{{display:none}}.hero{{padding:70px 0 80px}}.hero .wrap,.about .wrap,.contact .wrap{{grid-template-columns:1fr;gap:36px}}.grid,.quotes{{grid-template-columns:1fr}}section{{padding:72px 0}}.band{{margin:0 16px 72px;padding:48px 24px}}}}
</style>
</head>
<body>
<header class="nav"><div class="wrap">
  <a class="logo" href="#"><span class="mark">{E(initials(name))}</span>{E(name)}</a>
  <nav class="links"><a href="#teenused">Teenused</a><a href="#meist">Meist</a><a href="#tagasiside">Tagasiside</a><a href="#kontakt">Kontakt</a></nav>
  <a class="btn p" href="{cta_href}">{cta_label}</a>
</div></header>

<section class="hero"><div class="wrap">
  <div>
    <div class="eyebrow"><i></i>{E(ind["label"])}{(" · " + E(city)) if city else ""}</div>
    <h1>{_emph(hero)}</h1>
    <p class="lead">{E(sub)}</p>
    <div class="cta"><a class="btn p" href="#kontakt">Küsi pakkumist →</a><a class="btn g" href="#teenused">Vaata teenuseid</a></div>
  </div>
  <form class="card qform" onsubmit="return demoSend(event)">
    <h3>Küsi pakkumist</h3>
    <p>Vastame tavaliselt ühe tööpäeva jooksul.</p>
    <input placeholder="Nimi" required>
    <input placeholder="Telefon või e-post" required>
    <textarea rows="3" placeholder="Kirjelda lühidalt, mida vajad"></textarea>
    <button class="btn p" type="submit">Saada päring</button>
  </form>
</div></section>

<section id="teenused"><div class="wrap">
  <div class="sh"><small>Teenused</small><h2>Mida me pakume</h2></div>
  <div class="grid">{svc_html}</div>
</div></section>

<section id="meist" class="about"><div class="wrap">
  <div><div class="sh" style="margin:0"><small>Meist</small><h2>Miks valida {E(name)}?</h2></div>
  <p class="big">Usume, et hea teenus algab ausast suhtlusest. Kuulame teie soove, pakume selge lahenduse ja teeme töö nii, et võiksite meid julgelt ka teistele soovitada.</p></div>
  <div>{why_html}</div>
</div></section>

<section id="tagasiside"><div class="wrap">
  <div class="sh"><small>Tagasiside</small><h2>Mida kliendid ütlevad</h2></div>
  <div class="quotes">{quote_html}</div>
</div></section>

<div class="band reveal"><h2>Valmis alustama?</h2><p>Võta ühendust ja räägime, kuidas saame aidata.</p><a class="btn" href="{cta_href}">{cta_label}</a></div>

<section id="kontakt" class="contact" style="padding-top:0"><div class="wrap">
  <div class="card"><div class="sh" style="margin-bottom:18px"><small>Kontakt</small><h2>Võta ühendust</h2></div>{"".join(contact_rows)}</div>
  {map_html or '<div class="card" style="display:grid;place-items:center;color:var(--mute);min-height:300px">Kaart lisatakse aadressi põhjal</div>'}
</div></section>

<footer><div class="wrap"><span>© {year} {E(name)}</span><span>{E(ind["label"])}</span></div></footer>

<a class="demo-tag" href="https://talutech.ee/?utm_source=demo&utm_medium=badge" target="_blank" rel="noopener">Näidisleht · tegi <b>Talutech</b></a>
<div class="toast" id="toast">Tegemist on näidislehega, päringut ei saadetud.</div>
<script>
function demoSend(e){{e.preventDefault();var t=document.getElementById('toast');t.classList.add('show');setTimeout(function(){{t.classList.remove('show')}},3200);return false}}
var io=new IntersectionObserver(function(es){{es.forEach(function(x){{if(x.isIntersecting){{x.target.classList.add('in');io.unobserve(x.target)}}}})}},{{threshold:.12}});
document.querySelectorAll('.reveal').forEach(function(el){{io.observe(el)}});
</script>
</body>
</html>"""


def _emph(text: str) -> str:
    """Tõsta pealkirja viimased 1–2 sõna esile."""
    words = text.split()
    if len(words) < 3:
        return E(text)
    k = 2 if len(words) > 4 else 1
    return E(" ".join(words[:-k])) + " <em>" + E(" ".join(words[-k:])) + "</em>"


# ---------------------------------------------------------------- DB + failid
FIELDS = ("company", "industry", "phone", "email", "address", "city", "tagline", "services")


def init_tables(conn) -> None:
    conn.execute(
        """CREATE TABLE IF NOT EXISTS demo_sites (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            data TEXT NOT NULL,
            created_by TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )"""
    )


def _clean(body: dict) -> dict:
    d = {k: str(body.get(k) or "").strip()[:600] for k in FIELDS}
    if d["industry"] not in INDUSTRIES:
        d["industry"] = "uldine"
    return d


def _write(slug: str, d: dict) -> None:
    target = DEMO_ROOT / slug
    target.mkdir(parents=True, exist_ok=True)
    tmp = target / "index.html.tmp"
    tmp.write_text(build_html(d), encoding="utf-8")
    tmp.replace(target / "index.html")


def _row(r) -> dict:
    d = json.loads(r["data"])
    return {"id": r["id"], "slug": r["slug"], "url": f"{DEMO_BASE_URL}/{r['slug']}/", "created_by": r["created_by"],
            "created_at": r["created_at"], "updated_at": r["updated_at"], **d,
            "industry_label": INDUSTRIES.get(d.get("industry"), INDUSTRIES["uldine"])["label"]}


def _unique_slug(conn, base: str, skip_id: int | None = None) -> str:
    base = base if base not in RESERVED else base + "-1"
    slug, n = base, 2
    while True:
        r = conn.execute("SELECT id FROM demo_sites WHERE slug = ?", (slug,)).fetchone()
        if not r or (skip_id and r["id"] == skip_id):
            return slug
        slug = f"{base}-{n}"
        n += 1


def handle(h, get_db, method: str, path: str, body: dict | None) -> bool:
    """Tagastab True, kui päring käsitleti. Eeldab, et require_auth on juba tehtud."""
    if not (path == "/api/demos" or path.startswith("/api/demos/")):
        return False
    u = h.current_user_row()
    if not u or u["role"] not in ALLOWED_ROLES:
        h.send_json(403, {"error": "Näidislehti saavad hallata admin ja müügispetsialist"})
        return True
    m = re.fullmatch(r"/api/demos/(\d+)", path)
    rec_id = int(m.group(1)) if m else None
    with get_db() as conn:
        init_tables(conn)
        if method == "GET" and path == "/api/demos":
            rows = conn.execute("SELECT * FROM demo_sites ORDER BY id DESC").fetchall()
            h.send_json(200, {"demos": [_row(r) for r in rows],
                              "industries": [{"key": k, "label": v["label"]} for k, v in INDUSTRIES.items()],
                              "base_url": DEMO_BASE_URL})
            return True
        if method == "POST" and path == "/api/demos":
            d = _clean(body or {})
            if not d["company"]:
                h.send_json(400, {"error": "Firma nimi on kohustuslik"})
                return True
            want = slugify(str((body or {}).get("slug") or "") or d["company"])
            slug = _unique_slug(conn, want)
            _write(slug, d)
            cur = conn.execute("INSERT INTO demo_sites (slug, data, created_by) VALUES (?, ?, ?)",
                               (slug, json.dumps(d, ensure_ascii=False), u["username"]))
            conn.commit()
            r = conn.execute("SELECT * FROM demo_sites WHERE id = ?", (cur.lastrowid,)).fetchone()
            h.send_json(200, _row(r))
            return True
        if rec_id is None:
            h.send_json(404, {"error": "Tundmatu API tee"})
            return True
        r = conn.execute("SELECT * FROM demo_sites WHERE id = ?", (rec_id,)).fetchone()
        if not r:
            h.send_json(404, {"error": "Näidislehte ei leitud"})
            return True
        if method == "POST":  # muuda + genereeri uuesti
            d = _clean(body or {})
            if not d["company"]:
                h.send_json(400, {"error": "Firma nimi on kohustuslik"})
                return True
            slug = r["slug"]
            new_slug = slugify(str((body or {}).get("slug") or slug))
            if new_slug != slug:
                new_slug = _unique_slug(conn, new_slug, rec_id)
                shutil.rmtree(DEMO_ROOT / slug, ignore_errors=True)
                slug = new_slug
            _write(slug, d)
            conn.execute("UPDATE demo_sites SET slug = ?, data = ?, updated_at = datetime('now') WHERE id = ?",
                         (slug, json.dumps(d, ensure_ascii=False), rec_id))
            conn.commit()
            r = conn.execute("SELECT * FROM demo_sites WHERE id = ?", (rec_id,)).fetchone()
            h.send_json(200, _row(r))
            return True
        if method == "DELETE":
            if r["slug"] and "/" not in r["slug"] and r["slug"] not in (".", ".."):
                shutil.rmtree(DEMO_ROOT / r["slug"], ignore_errors=True)
            conn.execute("DELETE FROM demo_sites WHERE id = ?", (rec_id,))
            conn.commit()
            h.send_json(200, {"ok": True})
            return True
    h.send_json(405, {"error": "Meetod pole lubatud"})
    return True
