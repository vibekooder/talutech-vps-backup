import { brand, legal } from "@/lib/brand";
export function Estonian() {
  return (<>
    <p>See poliitika selgitab, kuidas {legal.entity}{legal.registryCode && ` (registrikood ${legal.registryCode})`}, {legal.address} („meie“) töötleb isikuandmeid teenuses {brand.name}. Kontakt: <a href={`mailto:${legal.email}`}>{legal.email}</a>.</p>
    <h2>Kaks rolli</h2>
    <p><strong>Sinu konto andmed</strong> (nimi, e-post, sisselogimine ja arveldusandmed): oleme vastutav töötleja.</p>
    <p><strong>Sinu klientide andmed</strong> (e-kirjad, päringud, broneeringud, nimed ja telefoninumbrid, mille sinu ettevõte {brand.name}i sisestab): vastutav töötleja on sinu ettevõte, meie töötleme neid ainult sinu juhiste järgi ja teenuse osutamiseks. Meie <a href="/terms#dpa">andmetöötluse tingimused</a> on kasutustingimuste osa.</p>
    <h2>Mida kogume ja miks</h2>
    <ul><li>Konto: nimi, e-post, parooli räsi, kuuluvus tööruumidesse. Vajalik teenuse osutamiseks (IKÜM art 6 lg 1 p b).</li>
      <li>Tööruumi sisu: sõnumid, kliendid, müügivihjed, ülesanded, broneeringud, teadmusbaas, ühendatud postkasti seaded. Töötleme sinu nimel teenuse osutamiseks.</li>
      <li>Tehnilised logid: IP-aadress, brauser ja vealogid, säilitame kuni 30 päeva turvalisuse ja vigade lahendamise jaoks (õigustatud huvi, art 6 lg 1 p f).</li>
      <li>Arveldus: pakett ja makse olek. Kaardiandmeid töötleb Stripe, mitte meie.</li></ul>
    <h2>Kes töötlevad andmeid meie jaoks</h2>
    <ul><li>Supabase Inc. – andmebaas ja autentimine.</li><li>Meie serveriteenuse pakkuja – rakenduse majutus EL-is.</li>
      <li>OpenAI – ainult AI-funktsiooni kasutamisel: asjakohane vestluse tekst ja teadmusbaasi kirjed saadetakse mustandi, kokkuvõtte või hinnangu loomiseks. OpenAI ei kasuta API andmeid mudelite treenimiseks.</li>
      <li>Sinu e-posti teenusepakkuja (nt Google, Zone, Zoho) – kui ühendad postkasti.</li><li>Stripe – maksed, kui tellid tasulise paketi.</li></ul>
    <p>Kui töötleja asub väljaspool EL-i/EMP-d, põhineb edastamine EL-i tüüptingimustel või EL–USA andmekaitseraamistikul.</p>
    <h2>Turvalisus</h2>
    <p>Kogu andmeside on krüpteeritud (HTTPS). Iga tööruum on andmebaasi tasemel eraldatud. Postkasti paroolid hoitakse krüpteeritult (AES-256-GCM). Sinu klientidele ei saadeta midagi ilma inimese kinnituseta.</p>
    <h2>Kui kaua andmeid hoiame</h2>
    <p>Nii kaua, kui sinu konto või tööruum on olemas. Kui kustutad tööruumi või konto seadetes, kustuvad andmed kohe töös olevast andmebaasist ja varukoopiatest 30 päeva jooksul.</p>
    <h2>Sinu õigused</h2>
    <p>Võid oma andmeid vaadata, parandada, eksportida (Seaded → Andmed) ja kustutada, esitada vastuväiteid ning pöörduda Andmekaitse Inspektsiooni poole (<a href="https://www.aki.ee">aki.ee</a>). Muude küsimustega kirjuta <a href={`mailto:${legal.email}`}>{legal.email}</a>.</p>
    <h2>Küpsised</h2>
    <p>Kasutame ainult hädavajalikke küpsiseid: sisselogituna püsimiseks, valitud tööruumi ja keele meelespidamiseks. Reklaami- ega jälgimisküpsiseid me ei kasuta.</p>
  </>);
}
