/* Talutech Admin – Marketing section (brand files + ready-made post texts) */
(function () {
  const BASE = "/marketing";
  const CONTACT = "📞 +372 5444 0406 · ✉️ info@talutech.ee · 📍 Jaama 15, Paide";

  const ASSETS = [
    { group: "Logod", items: [
      { name: "Logo tumedale taustale", file: "logo/talutech-logo-tumedale-taustadele", size: "vektor", use: "koduleht, e-kirja allkiri", fmt: ["svg", "png"] },
      { name: "Logo heledale taustale", file: "logo/talutech-logo-heledatele-taustadele", size: "vektor", use: "arved, dokumendid", fmt: ["svg", "png"], light: true },
      { name: "Logo tumeda taustaga", file: "logo/talutech-logo-tumedale-taustadele-taustaga", size: "vektor", use: "valmis taustaga plokk", fmt: ["svg", "png"] },
      { name: "Logo heleda taustaga", file: "logo/talutech-logo-heledatele-taustadele-taustaga", size: "vektor", use: "valmis taustaga plokk", fmt: ["svg", "png"], light: true },
      { name: "Vertikaalne logo, tume", file: "logo/talutech-logo-vertikaalne-tumedale-taustadele", size: "vektor", use: "kleebised, uks, auto", fmt: ["svg", "png"] },
      { name: "Vertikaalne logo, hele", file: "logo/talutech-logo-vertikaalne-heledatele-taustadele", size: "vektor", use: "kleebised heledale pinnale", fmt: ["svg", "png"], light: true },
      { name: "Ühevärviline valge", file: "logo/talutech-logo-uhevarviline-valge", size: "vektor", use: "graveering, ühevärviline trükk", fmt: ["svg", "png"] },
      { name: "Ühevärviline must", file: "logo/talutech-logo-uhevarviline-must", size: "vektor", use: "tempel, ühevärviline trükk", fmt: ["svg", "png"], light: true },
      { name: "Märk, tume", file: "logo/talutech-mark-tume", size: "512 px", use: "favicon, väike ikoon", fmt: ["svg", "png"] },
      { name: "Märk, hele", file: "logo/talutech-mark-hele", size: "512 px", use: "heledale taustale", fmt: ["svg", "png"], light: true },
      { name: "Rakenduse ikoon", file: "logo/talutech-ikoon-1024", size: "1024×1024", use: "Google Business logo", fmt: ["png", "svg"] }
    ]},
    { group: "Sotsiaalmeedia", items: [
      { name: "Profiilipilt", file: "sotsiaalmeedia/profiilipilt-1080", size: "1080×1080", use: "Facebook, Instagram, LinkedIn, Google", fmt: ["png", "svg"] },
      { name: "Facebooki kaanepilt", file: "sotsiaalmeedia/facebook-kaanepilt-1640x624", size: "1640×624", use: "Facebooki leht", fmt: ["png", "svg"], wide: true },
      { name: "LinkedIni kaanepilt", file: "sotsiaalmeedia/linkedin-kaanepilt-1584x396", size: "1584×396", use: "LinkedIni ettevõtte leht", fmt: ["png", "svg"], wide: true },
      { name: "Jagamispilt (OG)", file: "sotsiaalmeedia/jagamispilt-og-1200x630", size: "1200×630", use: "lingi eelvaade", fmt: ["png", "svg"], wide: true },
      { name: "Postitus 1: avapilt", file: "sotsiaalmeedia/instagram-postitus-1-avapilt-1080", size: "1080×1080", use: "avapostitus", fmt: ["png", "svg"] },
      { name: "Postitus 2: hinnakiri", file: "sotsiaalmeedia/instagram-postitus-2-hinnakiri-1080", size: "1080×1080", use: "hinnad", fmt: ["png", "svg"] },
      { name: "Postitus 3: puhastus", file: "sotsiaalmeedia/instagram-postitus-3-puhastus-1080", size: "1080×1080", use: "puhastus ja termopasta", fmt: ["png", "svg"] },
      { name: "Postitus 4: veebilehed", file: "sotsiaalmeedia/instagram-postitus-4-veebilehed-1080", size: "1080×1080", use: "veebilehed", fmt: ["png", "svg"] },
      { name: "Story", file: "sotsiaalmeedia/instagram-story-1080x1920", size: "1080×1920", use: "IG ja FB story", fmt: ["png", "svg"], tall: true }
    ]},
    { group: "Trükis", items: [
      { name: "Plakat „Arvuti jukerdab?”", file: "trukis/plakat-arvutiabi", size: "A4, A3", use: "poed, raamatukogu, infotahvlid", fmt: ["pdf:A4", "pdf:A3", "png", "svg"], tall: true },
      { name: "Plakat „Veebileht”", file: "trukis/plakat-veebileht", size: "A4, A3", use: "ettevõtted, kontorid", fmt: ["pdf:A4", "pdf:A3", "png", "svg"], tall: true },
      { name: "Visiitkaart, esikülg", file: "trukis/visiitkaart-esikulg", size: "90×50 mm + 3 mm", use: "trükikojale", fmt: ["pdf", "png", "svg"], wide: true },
      { name: "Visiitkaart, tagakülg", file: "trukis/visiitkaart-tagakulg", size: "90×50 mm + 3 mm", use: "trükikojale", fmt: ["pdf", "png", "svg"], wide: true }
    ]}
  ];

  const POSTS = [
    /* ---------- Facebook & Instagram ---------- */
    { ch: "Facebook / Instagram", title: "Avapostitus", img: "instagram-postitus-1-avapilt-1080",
      text: `Arvuti jukerdab? Teeme korda. 💻

Talutech on Paide oma IT-tegija. Teeme arvutid korda, ehitame veebilehti ja tuleme vajadusel ise kohale.

✔️ Paides, Jaama 15
✔️ Hind enne tööd
✔️ Väljakutse koju või kontorisse
✔️ Üks kontakt nii arvuti kui veebi jaoks

${CONTACT}
talutech.ee

#Paide #Järvamaa #arvutiabi #arvutiremont #Talutech` },
    { ch: "Facebook / Instagram", title: "Hinnakiri", img: "instagram-postitus-2-hinnakiri-1080",
      text: `Hind on selge enne tööd. 🧾

• Diagnostika alates 15 €
• Puhastus ja termopasta alates 35 €
• SSD või RAM-i paigaldus 15 €
• Viiruste eemaldus alates 30 €
• Operatsioonisüsteemi paigaldus alates 40 €
• Väljakutse kohale alates 25 €
• Veebileht alates 150 €

Diagnostika järel ütleme täpse hinna ja alles siis alustame. Üllatusi arvel ei ole.

Kogu hinnakiri: talutech.ee/#hinnad
${CONTACT}

#Paide #arvutiremont #hinnakiri #Talutech` },
    { ch: "Facebook / Instagram", title: "Arvuti on aeglane ja kuum", img: "instagram-postitus-3-puhastus-1080",
      text: `Arvuti on aeglane ja kuum? 🔥

Väga tihti on süüdi tolm ja kuivanud termopasta. Protsessor kuumeneb, ventilaator undab ja arvuti hakkab ennast pidurdama.

Puhastus ja uus termopasta alates 35 €. Tavaliselt on arvuti pärast seda vaiksem, jahedam ja kiirem.

Too arvuti Jaama 15 või helista ja lepime aja kokku.
${CONTACT}

#arvutipuhastus #Paide #Järvamaa #Talutech` },
    { ch: "Facebook / Instagram", title: "Veebileht ettevõttele", img: "instagram-postitus-4-veebilehed-1080",
      text: `Veebileht, mis töötab ka telefonis. 📱

Enamik inimesi otsib sind telefonist. Kui leht seal ei tööta, lähevad nad järgmise juurde.

Teeme Järvamaa ettevõtetele lihtsaid ja kiireid veebilehti: kujundus, tekstid, pildid ja domeen. Hind enne tööd, veebileht alates 150 €.

Vaata tehtud töid: portfolio.talutech.ee
${CONTACT}

#veebileht #veebidisain #Järvamaa #väikeettevõte #Talutech` },
    { ch: "Facebook / Instagram", title: "Enne ja pärast", img: null,
      text: `Enne ja pärast. 👀

See arvuti tuli meile, sest käivitus [X minutit] ja ventilaator müras nagu lennuk. Vahetasime ketta SSD vastu, puhastasime tolmust ja panime uue termopasta.

Nüüd käivitub [Y sekundiga] ja on vaikne.

(Lisa enne/pärast foto.)

Kui sinu arvuti teeb sama, tule läbi: Jaama 15, Paide.
${CONTACT}

#enneJaPärast #SSD #arvutiremont #Paide` },
    { ch: "Facebook / Instagram", title: "Nõuanne: SSD", img: null,
      text: `💡 Kiire nõuanne: vana arvutit ei pea alati välja vahetama.

Kui arvuti on 5–8 aastat vana ja käib aeglaselt, aitab väga tihti SSD-ketas. See on kõige odavam viis, kuidas vana arvuti uuesti kiireks teha.

SSD paigaldus 15 € + ketta hind. Andmed tõstame vanalt kettalt üle.

Küsi julgelt, ütleme ausalt, kas tasub.
${CONTACT}

#nõuanne #SSD #arvutiabi #Talutech` },
    { ch: "Facebook / Instagram", title: "Nõuanne: petukõned", img: null,
      text: `⚠️ Keegi helistab ja ütleb, et sinu arvutis on viirus?

See on pettus. Microsoft, pank ega politsei ei helista ise ja ei palu sul arvutisse programmi installida.

Kui oled juba midagi installinud või andmeid andnud:
1. Lülita internet välja
2. Helista oma panka
3. Too arvuti meile kontrolli

Jaga seda oma vanematele ja vanavanematele. 🙏
${CONTACT}

#turvalisus #pettus #arvutiabi #Paide` },
    { ch: "Facebook / Instagram", title: "Väljakutse koju", img: null,
      text: `Ei saa arvutit ise tuua? Tuleme kohale. 🚗

Väljakutse koju või kontorisse üle Järvamaa, alates 25 €. Sobib hästi eakatele, kellel on keeruline liikuda, ja firmadele, kus töö ei tohi seisma jääda.

Selgitame rahulikult, mis viga oli ja kuidas edaspidi hoida.

${CONTACT}

#väljakutse #arvutiabi #Järvamaa #Talutech` },
    { ch: "Facebook / Instagram", title: "WiFi igasse nurka", img: null,
      text: `WiFi kaob teisel korrusel või saunas ära? 📶

Ehitame korraliku võrgu ka suurde majja või mitme hoonega kinnistule: mesh-süsteemid, kaablid, kaamerad ja seadistus.

Tuleme kohale, vaatame olukorra üle ja ütleme hinna enne tööd.

${CONTACT}

#WiFi #kodu #talu #Järvamaa #Talutech` },
    { ch: "Facebook / Instagram", title: "Varundus", img: null,
      text: `Millal sa viimati oma pilte varundasid? 📸

Ketas võib ära surra ilma hoiatuseta. Siis on lapse esimesed sammud ja pulmapildid läinud.

Aitame seadistada automaatse varunduse pilve või välisele kettale, et sa ei peaks sellele enam mõtlema.

${CONTACT}

#varundus #andmed #nõuanne #Talutech` },
    { ch: "Facebook / Instagram", title: "Jõulueelne", img: null,
      text: `Jõulud tulevad ja vanaema arvuti on jälle aeglane? 🎄

Too see enne pühi meile. Puhastame, kiirendame ja kontrollime viirused üle, et videokõne lastelastega töötaks.

${CONTACT}

#jõulud #Paide #Talutech` },
    { ch: "Facebook / Instagram", title: "Kooli algus", img: null,
      text: `Kool algab, kas arvuti on valmis? 🎒

Kontrollime üle, puhastame, paigaldame vajalikud programmid ja seadistame lapsevanema kontrolli.

Õpilase arvuti kontroll ja puhastus alates 35 €. Helista ja lepime aja kokku.

${CONTACT}

#koolialgus #arvuti #Paide #Järvamaa` },

    /* ---------- Facebooki grupid ---------- */
    { ch: "Facebooki grupid", title: "Tutvustus kohalikku gruppi", img: "instagram-postitus-1-avapilt-1080",
      text: `Tere, Paide ja Järvamaa! 👋

Olen Talutechist, kohalik IT-tegija Jaama 15 peal. Kui arvuti on aeglane, ei käivitu, viirus kiusab või WiFi hangub, siis aitan.

Hind enne tööd, diagnostika alates 15 €. Vajadusel tulen ka koju kohale.

Teen ka väikeettevõtetele veebilehti (alates 150 €).

Küsimused julgelt kommentaari või sõnumisse. 🙂
📞 +372 5444 0406` },
    { ch: "Facebooki grupid", title: "Vastus „kes oskab arvutit parandada?”", img: null,
      text: `Tere! Talutech Paides, Jaama 15, aitab hea meelega. Diagnostika alates 15 € ja hinna ütleme enne, kui midagi teeme. Vajadusel tuleme ka kohale. Helista +372 5444 0406 või vaata talutech.ee 🙂` },

    /* ---------- Google Business ---------- */
    { ch: "Google Business", title: "Uudis: diagnostika", img: "instagram-postitus-2-hinnakiri-1080",
      text: `Arvuti jukerdab? Diagnostika Paides alates 15 €. Leiame vea põhjuse ja ütleme hinna enne, kui remonti alustame. Too arvuti Jaama 15 või kutsu meid kohale.` },
    { ch: "Google Business", title: "Uudis: puhastus", img: "instagram-postitus-3-puhastus-1080",
      text: `Aeglane ja kuum arvuti? Puhastus ja termopasta vahetus alates 35 €. Arvuti jääb vaiksemaks, jahedamaks ja kiiremaks. Talutech, Jaama 15, Paide.` },
    { ch: "Google Business", title: "Uudis: veebilehed", img: "instagram-postitus-4-veebilehed-1080",
      text: `Teeme Järvamaa ettevõtetele veebilehti, mis töötavad ka telefonis. Kujundus, tekstid ja domeen ühest kohast, alates 150 €. Vaata töid: portfolio.talutech.ee` },
    { ch: "Google Business", title: "Ettevõtte kirjeldus", img: null,
      text: `Talutech on Paide kohalik IT-ettevõte. Teeme arvutite diagnostikat, remonti ja hooldust, eemaldame viirusi, paigaldame SSD-sid ja operatsioonisüsteeme, ehitame kodu- ja kontorivõrke ning teeme ettevõtetele veebilehti ja tarkvara. Hinna ütleme enne tööd. Arvuti saab tuua Jaama 15 või kutsuda meid kohale üle Järvamaa.` },

    /* ---------- LinkedIn ---------- */
    { ch: "LinkedIn", title: "Sinu firma IT-osakond", img: "linkedin-kaanepilt-1584x396",
      text: `Väikeettevõttel pole tavaliselt oma IT-inimest. Kui arvuti seisab, võrk kaob või veebileht on 10 aastat vana, jääb see kõik omaniku kaela.

Talutech on Järvamaa firmadele nagu oma IT-osakond Paides: arvutid, võrgud, veebileht ja hooldus ühest kohast. Hind enne tööd ja vajadusel tuleme kohale.

Pakume ka igakuist hoolduslepingut, et probleemid lahendataks enne, kui need tööd segavad.

Kirjuta info@talutech.ee või helista +372 5444 0406.

#Järvamaa #väikeettevõte #IT #hooldus` },
    { ch: "LinkedIn", title: "Uus portfoolio töö", img: null,
      text: `Valmis uus veebileht! 🚀

[Kliendi nimi] vajas lihtsat ja kiiret lehte, mis töötaks hästi ka telefonis ja tooks päringuid otse postkasti.

Mida tegime:
• kujundus ja tekstid
• mobiilivaade ja kiirus
• kontaktivorm ja Google'i seadistus

Vaata lähemalt: portfolio.talutech.ee

Kas sinu firma leht vajab värskendust? Kirjuta info@talutech.ee

#veebileht #Järvamaa #portfoolio` },

    /* ---------- SMS / sõnumid ---------- */
    { ch: "SMS ja sõnumid", title: "Arvustuse palve", img: null,
      text: `Tere! Aitäh, et usaldasid Talutechi. Kui jäid tööga rahule, oleksime väga tänulikud, kui jätaksid Google'is lühikese arvustuse: [LINK]. See aitab väikest kohalikku ettevõtet palju. 🙏` },
    { ch: "SMS ja sõnumid", title: "Arvuti on valmis", img: null,
      text: `Tere! Sinu arvuti on valmis ja ootab Jaama 15 peal. Tasuda saab kohapeal kaardiga või arve alusel. Küsimuste korral helista +372 5444 0406. Talutech` },
    { ch: "SMS ja sõnumid", title: "Hinnapakkumine pärast diagnostikat", img: null,
      text: `Tere! Diagnostika on tehtud. Vea põhjus: [KIRJELDUS]. Parandus maksab [SUMMA] € ja võtab umbes [AEG]. Kas alustame? Vasta jah või ei. Talutech` },

    /* ---------- E-kirjad ---------- */
    { ch: "E-kiri", title: "Pakkumine ettevõttele (veebileht)", img: null,
      text: `Teema: Veebileht [Firma nimi] jaoks

Tere, [Nimi]!

Olen Andreas Talutechist, Paides. Vaatasin [Firma nimi] veebilehte ja märkasin, et [nt see ei tööta hästi telefonis / see puudub / info on vananenud].

Teeme Järvamaa ettevõtetele lihtsaid ja kiireid veebilehti, mis töötavad ka telefonis ja toovad päringuid otse postkasti. Hind on enne tööd selge, leht alates 150 €.

Mõned tehtud tööd leiad siit: portfolio.talutech.ee

Kas sobiks 15-minutiline kõne või kohtumine järgmisel nädalal?

Parimate soovidega
Andreas
Talutech · +372 5444 0406 · info@talutech.ee · Jaama 15, Paide` },
    { ch: "E-kiri", title: "Pakkumine ettevõttele (hooldusleping)", img: null,
      text: `Teema: IT-hooldus [Firma nimi] jaoks

Tere, [Nimi]!

Paljudel Järvamaa väikefirmadel pole oma IT-inimest ja iga arvuti- või võrgumure jääb kellegi teise töö kõrvale.

Talutech pakub igakuist hoolduslepingut: hoiame arvutid, võrgu, varundused ja veebilehe korras ning tuleme kiiresti kohale, kui midagi juhtub. Kõik ühest kohast ja kindla kuutasuga.

Kas teeksime 15-minutilise kõne, et aru saada, mida teil vaja on?

Parimate soovidega
Andreas
Talutech · +372 5444 0406 · info@talutech.ee · Jaama 15, Paide` },
    { ch: "E-kiri", title: "Koostööpakkumine partnerile", img: null,
      text: `Teema: Koostöö soovituste osas

Tere, [Nimi]!

Olen Andreas Talutechist, Paides. Teie kliendid küsivad ilmselt vahel, kes aitaks arvuti, võrgu või veebilehega.

Pakun lihtsat koostööd: kui soovitate meid ja klient tellib töö, maksame soovitajale 10% esimesest arvest või teeme teie arvutitele tasuta hoolduse.

Kas teid huvitaks? Saan tuua ka visiitkaardid, mida klientidele jagada.

Parimate soovidega
Andreas
Talutech · +372 5444 0406 · info@talutech.ee` },

    /* ---------- Kuulutused ---------- */
    { ch: "Kuulutus", title: "Lehekuulutus (lühike)", img: null,
      text: `ARVUTI JUKERDAB? TEEME KORDA.
Arvutite remont ja hooldus Paides, Jaama 15. Diagnostika alates 15 €, hind enne tööd. Tuleme ka koju. Veebilehed ettevõtetele alates 150 €.
Tel +372 5444 0406 · talutech.ee` },
    { ch: "Kuulutus", title: "Arvutikliinik raamatukogus", img: null,
      text: `TASUTA ARVUTIKLIINIK 💻
[KUUPÄEV] kell [AEG] · [KOHT], Paide

Too oma arvuti, telefon või küsimus. Vaatame koos üle, miks arvuti on aeglane, kuidas petukõnesid ära tunda ja kuidas pilte varundada.

Osalemine on tasuta, registreerumist pole vaja.
Korraldab Talutech · +372 5444 0406` }
  ];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fileName = (path) => path.split("/").pop();
  let channel = "Kõik";

  function dlButtons(a) {
    return a.fmt.map((f) => {
      const [ext, tag] = f.split(":");
      const path = ext === "pdf" && tag ? `${BASE}/${a.file}-${tag}.pdf` : `${BASE}/${a.file}.${ext}`;
      const label = tag ? `${ext.toUpperCase()} ${tag}` : ext.toUpperCase();
      return `<a class="btn ${f === a.fmt[0] ? "primary" : "ghost"} xs" href="${path}" download="${esc(fileName(path))}">↓ ${label}</a>`;
    }).join("");
  }

  function assetCard(a) {
    const thumb = `${BASE}/thumbs/${fileName(a.file)}.png`;
    const shape = a.tall ? "tall" : a.wide ? "wide" : "";
    return `<div class="mk-asset">
      <div class="mk-prev ${a.light ? "light" : ""} ${shape}"><img src="${thumb}" alt="${esc(a.name)}" loading="lazy"></div>
      <div class="mk-meta">
        <b>${esc(a.name)}</b>
        <span>${esc(a.size)} · ${esc(a.use)}</span>
      </div>
      <div class="mk-dl">${dlButtons(a)}</div>
    </div>`;
  }

  function postCard(p, i) {
    const img = p.img ? `<a class="mk-post-img" href="${BASE}/sotsiaalmeedia/${p.img}.png" download="${p.img}.png" title="Laadi pilt alla"><img src="${BASE}/thumbs/${p.img}.png" alt="" loading="lazy"><em>↓ pilt</em></a>` : "";
    return `<article class="mk-post">
      <header><span class="badge b-hot">${esc(p.ch)}</span><b>${esc(p.title)}</b><span class="mk-count">${p.text.length} märki</span></header>
      <div class="mk-post-body">${img}<pre>${esc(p.text)}</pre></div>
      <footer><button class="btn primary xs" data-mk-copy="${i}">Kopeeri tekst</button></footer>
    </article>`;
  }

  window.renderMarketing = function () {
    const channels = ["Kõik", ...new Set(POSTS.map((p) => p.ch))];
    const shown = POSTS.map((p, i) => [p, i]).filter(([p]) => channel === "Kõik" || p.ch === channel);
    const total = ASSETS.reduce((n, g) => n + g.items.length, 0);
    return `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">Brändifaile</div><div class="kpi-val pos">${total}</div><div class="kpi-sub">PNG, SVG ja PDF</div></div>
        <div class="kpi"><div class="kpi-label">Valmis tekste</div><div class="kpi-val hot">${POSTS.length}</div><div class="kpi-sub">${channels.length - 1} kanalit</div></div>
        <div class="kpi mk-zip"><div class="kpi-label">Kõik korraga</div><div class="kpi-val">ZIP</div>
          <div class="kpi-sub"><a class="btn primary sm" href="${BASE}/talutech-brandimaterjalid.zip" download>↓ Laadi kõik alla (18 MB)</a></div></div>
      </div>

      <div class="card mk-overview">
        <div class="card-head"><h3>Ülevaade materjalidest</h3><a class="btn ghost xs" href="${BASE}/ulevaade.jpg" download="talutech-ulevaade.jpg">↓ JPG</a></div>
        <img src="${BASE}/ulevaade.jpg" alt="Kõik brändimaterjalid ühel pildil" loading="lazy">
        <p class="muted mk-rules">Reeglid: ära venita ega pööra logo, jäta logo ümber vabaks vähemalt ühe ruudu laius. Tumedal taustal kasuta heledat ja heledal tumedat versiooni. Visiitkaardi PDF-il on 3 mm lõikevaru, ütle seda trükikojale.</p>
      </div>

      ${ASSETS.map((g) => `
        <section class="mk-group">
          <div class="mk-group-head"><span class="label"><b>${String(ASSETS.indexOf(g) + 1).padStart(2, "0")}</b> ${esc(g.group)}</span><span class="muted">${g.items.length} faili</span></div>
          <div class="mk-assets">${g.items.map(assetCard).join("")}</div>
        </section>`).join("")}

      <section class="mk-group" id="mk-posts">
        <div class="mk-group-head"><span class="label"><b>04</b> Postituste tekstid</span><span class="muted">Kopeeri, asenda [nurksulgudes] osad ja postita</span></div>
        <div class="toolbar"><div class="tabs-inline">${channels.map((c) => `<button class="pill-btn ${c === channel ? "active" : ""}" data-mk-ch="${esc(c)}">${esc(c)}</button>`).join("")}</div></div>
        <div class="mk-posts">${shown.map(([p, i]) => postCard(p, i)).join("")}</div>
      </section>`;
  };

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  }

  document.addEventListener("click", async (e) => {
    const copyBtn = e.target.closest("[data-mk-copy]");
    if (copyBtn) {
      const ok = await copyText(POSTS[Number(copyBtn.dataset.mkCopy)].text);
      copyBtn.textContent = ok ? "✓ Kopeeritud" : "Kopeerimine ebaõnnestus";
      setTimeout(() => (copyBtn.textContent = "Kopeeri tekst"), 1800);
      return;
    }
    const chBtn = e.target.closest("[data-mk-ch]");
    if (chBtn) {
      channel = chBtn.dataset.mkCh;
      const y = window.scrollY;
      document.getElementById("content").innerHTML = window.renderMarketing();
      window.scrollTo(0, y);
    }
  });
})();
