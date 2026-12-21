import { brand, legal } from "@/lib/brand";
export function Estonian() {
  return (<>
    <p>Need tingimused on leping sinu (ettevõte, kes kasutab {brand.name}i) ja {legal.entity}{legal.registryCode && `, registrikood ${legal.registryCode},`} vahel. Konto loomisega nõustud nendega.</p>
    <h2>Teenus</h2>
    <p>{brand.name} on ärikasutajatele mõeldud tööriist klientide päringute, vestluste, broneeringute ja ülesannete haldamiseks, valikulise AI abiga. See ei ole mõeldud tarbijatele.</p>
    <h2>Sinu kohustused</h2>
    <ul><li>Hoia oma sisselogimine turvaliselt ja anna meeskonnaliikmetele ainult vajalik ligipääs.</li>
      <li>Sul on õiguslik alus töödelda oma klientide andmeid {brand.name}is ja teavitad neid nii, nagu seadus nõuab.</li>
      <li>Ära kasuta teenust rämpsposti, ebaseadusliku sisu või teistesse süsteemidesse sissemurdmise jaoks.</li>
      <li>AI mustandid võivad eksida. Vaatad iga sõnumi enne saatmist üle ja vastutad saadetu eest.</li></ul>
    <h2>Paketid ja maksmine</h2>
    <p>Tasuta pakett ei maksa midagi. Tasulised paketid arveldatakse igakuiselt ette Stripe'i kaudu; hinnad on ilma käibemaksuta. Saad igal ajal tühistada; pakett jääb kehtima makstud perioodi lõpuni. Hindu võime muuta 30-päevase etteteatamisega.</p>
    <h2>Kättesaadavus</h2>
    <p>Teeme tööd, et teenus oleks kättesaadav ja andmed turvalised, kuid teenust pakutakse „nagu on“, ilma garanteeritud tööajata. Plaanilistest hooldustöödest teatame võimalusel ette.</p>
    <h2>Vastutus</h2>
    <p>Kumbki pool ei vastuta kaudse kahju ega saamata jäänud tulu eest. Meie kogu vastutus on piiratud nõudele eelnenud 12 kuu jooksul makstud tasudega. Miski ei piira vastutust tahtluse või raske hooletuse korral.</p>
    <h2 id="dpa">Andmetöötluse tingimused</h2>
    <p>Sinu klientide isikuandmete osas oled sina vastutav töötleja ja meie volitatud töötleja (IKÜM art 28). Töötleme andmeid ainult teenuse osutamiseks ja sinu dokumenteeritud juhiste järgi; hoiame need konfidentsiaalsena; kaitseme neid asjakohaste turvameetmetega; kasutame ainult <a href="/privacy">privaatsuspoliitikas</a> loetletud alamtöötlejaid ja teavitame sind enne uute lisamist; aitame sul vastata andmesubjektide taotlustele; teavitame sind põhjendamatu viivituseta isikuandmetega seotud rikkumisest; ning kustutame andmed, kui sina need kustutad või teenuse kasutamise lõpetad.</p>
    <h2>Lepingu lõpetamine</h2>
    <p>Saad oma tööruumi või konto seadetes igal ajal kustutada. Võime peatada kontod, mis neid tingimusi rikuvad. Ekspordi oma andmed enne lahkumist.</p>
    <h2>Kohaldatav õigus</h2>
    <p>Kohaldub Eesti õigus. Vaidlused lahendab Harju Maakohus, kui seadus ei näe ette teisiti. Küsimused: <a href={`mailto:${legal.email}`}>{legal.email}</a>.</p>
  </>);
}
