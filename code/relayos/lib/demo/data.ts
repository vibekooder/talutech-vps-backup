// Fictional sample data for the demo workspace: a car repair shop in Tallinn.
// Every person, email address and phone number here is made up (example.com addresses only).

export const DEMO_NAME = "Näidis: Kase Autoteenindus";

export type DemoCustomer = { key: string; name: string; email: string; phone?: string; company?: string };
export const CUSTOMERS: DemoCustomer[] = [
  { key: "mari", name: "Mari Tamm", email: "mari.tamm@example.com", phone: "+372 5000 0101" },
  { key: "jaan", name: "Jaan Kask", email: "jaan.kask@example.com", phone: "+372 5000 0102" },
  { key: "liis", name: "Liis Saar", email: "liis.saar@example.com" },
  { key: "toomas", name: "Toomas Lepp", email: "toomas@example.com", phone: "+372 5000 0104", company: "Lepp Ehitus OÜ" },
  { key: "kadri", name: "Kadri Mägi", email: "kadri.magi@example.com", phone: "+372 5000 0105" },
  { key: "andres", name: "Andres Põld", email: "andres.pold@example.com" },
  { key: "eva", name: "Eva Sepp", email: "eva.sepp@example.com", phone: "+372 5000 0107" },
  { key: "rasmus", name: "Rasmus Kuusk", email: "rasmus@example.com", company: "Kuusk Logistika OÜ" },
];

export type DemoLead = {
  key: string; customer: string; title: string; status: "new" | "contacted" | "qualified" | "proposal" | "won" | "lost";
  priority: "low" | "medium" | "high"; source: string; value: number | null; daysAgo: number; tags?: string[];
  ai?: { score: number; fit: "hot" | "warm" | "cold"; reasoning: string; next: string };
};
export const LEADS: DemoLead[] = [
  { key: "brakes", customer: "mari", title: "Piduriklotsid ja -kettad, Toyota Corolla 2016", status: "new", priority: "high", source: "email", value: 32000, daysAgo: 0,
    ai: { score: 86, fit: "hot", reasoning: "Konkreetne töö, auto ja soovitud aeg on teada. Klient küsib hinda ja vaba aega sel nädalal.", next: "Saada hinnapakkumine ja paku vabu aegu." } },
  { key: "fleet", customer: "toomas", title: "Firma 4 kaubiku hooldusleping", status: "proposal", priority: "high", source: "web_form", value: 240000, daysAgo: 6, tags: ["firma"],
    ai: { score: 78, fit: "hot", reasoning: "Ettevõtte klient, korduv töö ja suur summa. Otsustaja on ise ühendust võtnud.", next: "Helista ja lepi kokku esimese kaubiku hooldus." } },
  { key: "ac", customer: "jaan", title: "Kliimaseadme täitmine, VW Passat", status: "contacted", priority: "medium", source: "web_form", value: 8900, daysAgo: 2,
    ai: { score: 64, fit: "warm", reasoning: "Lihtne töö, kuid klient võrdleb hindu.", next: "Paku vaba aega järgmisel nädalal." } },
  { key: "tyres", customer: "liis", title: "Rehvivahetus ja rehvihotell", status: "won", priority: "low", source: "booking", value: 6500, daysAgo: 9 },
  { key: "check", customer: "kadri", title: "Check engine tuli põleb, Škoda Octavia", status: "qualified", priority: "high", source: "email", value: 12000, daysAgo: 1,
    ai: { score: 72, fit: "warm", reasoning: "Kiire mure, klient soovib diagnostikat lähipäevil.", next: "Broneeri diagnostika ja teavita hinnast (45 €)." } },
  { key: "inspection", customer: "andres", title: "Ülevaatuseelne kontroll", status: "new", priority: "medium", source: "web_form", value: 4500, daysAgo: 0 },
  { key: "clutch", customer: "eva", title: "Siduri vahetus, Ford Focus", status: "lost", priority: "medium", source: "email", value: 68000, daysAgo: 14 },
  { key: "van", customer: "rasmus", title: "Kaubiku õlivahetus ja filtrid", status: "won", priority: "medium", source: "web_form", value: 14500, daysAgo: 12, tags: ["firma"] },
];

export type DemoMessage = { from: "customer" | "team" | "note"; body: string; hoursAgo: number };
export type DemoConversation = {
  customer: string; lead?: string; subject: string; channel: "email" | "web_form"; status: "open" | "pending" | "closed";
  messages: DemoMessage[];
  summary?: { text: string; category: string; next: string };
  draft?: { reply: string; category: string; confidence: "low" | "medium" | "high"; missing: string[] };
  urgency?: "low" | "normal" | "high";
};
export const CONVERSATIONS: DemoConversation[] = [
  { customer: "mari", lead: "brakes", subject: "Piduri hind Corollale", channel: "email", status: "open", urgency: "high",
    messages: [{ from: "customer", hoursAgo: 0.6, body: "Tere!\n\nMul on Toyota Corolla 2016 ja pidurid kriuksuvad. Kui palju maksaks esimeste piduriklotside ja ketaste vahetus? Kas sel nädalal oleks mõni aeg vaba?\n\nMari" }],
    summary: { text: "Klient soovib hinda ja aega Corolla esipidurite (klotsid + kettad) vahetuseks sel nädalal.", category: "quote_request", next: "Saada hind (320 €) ja paku 2–3 vaba aega." },
    draft: { category: "quote_request", confidence: "high", missing: [],
      reply: "Tere, Mari!\n\nAitäh, et kirjutasite. Corolla esimeste piduriklotside ja ketaste vahetus maksab koos varuosade ja tööga 320 €. Töö võtab umbes 1,5 tundi.\n\nLähimad vabad ajad:\n• {slot1}\n• {slot2}\n• {slot3}\n\nAndke teada, milline aeg sobib, ja panen selle kirja.\n\nParimate soovidega\nKase Autoteenindus" } },
  { customer: "kadri", lead: "check", subject: "Check engine tuli", channel: "email", status: "open", urgency: "normal",
    messages: [
      { from: "customer", hoursAgo: 26, body: "Tere, mu Octavial süttis eile check engine tuli. Auto sõidab normaalselt. Kas saaksite vaadata?" },
      { from: "team", hoursAgo: 25, body: "Tere, Kadri! Teeme veakoodide diagnostika, see maksab 45 € ja võtab umbes 30 minutit. Kas homme kell 10 sobiks?" },
      { from: "customer", hoursAgo: 3, body: "Homme ei saa kahjuks. Kas mõni teine hommik sel nädalal oleks võimalik?" }],
    summary: { text: "Check engine tuli põleb, auto sõidab. Diagnostika hind on teatatud, klient soovib teist hommikust aega.", category: "booking", next: "Paku hommikust aega ja küsi registreerimisnumbrit." },
    draft: { category: "booking", confidence: "medium", missing: ["Auto registreerimisnumber"],
      reply: "Tere, Kadri!\n\nVaba on {slot1}. Kui see sobib, panen Teid kirja. Diagnostika võtab umbes 30 minutit ja maksab 45 €.\n\nPalun saatke ka auto registreerimisnumber.\n\nKase Autoteenindus" } },
  { customer: "andres", lead: "inspection", subject: "Kontroll enne ülevaatust", channel: "web_form", status: "open",
    messages: [{ from: "customer", hoursAgo: 5, body: "Ülevaatus on järgmise kuu alguses. Kas saate enne üle vaadata tuled, pidurid ja vedrustuse? Auto on Mazda 6, 2014." }],
    summary: { text: "Klient soovib ülevaatuseelset kontrolli (tuled, pidurid, vedrustus) Mazda 6 jaoks.", category: "booking", next: "Paku aega ja ülevaatuseelse kontrolli hinda (45 €)." } },
  { customer: "jaan", lead: "ac", subject: "Konditsioneer ei jahuta", channel: "web_form", status: "pending",
    messages: [
      { from: "customer", hoursAgo: 50, body: "Konditsioneer puhub sooja õhku. Kui palju maksab täitmine?" },
      { from: "team", hoursAgo: 48, body: "Tere, Jaan! Kliimaseadme kontroll ja täitmine maksab 89 €. Kui leiame lekke, anname enne parandust eraldi hinna. Kas järgmise nädala esmaspäev sobib?" },
      { from: "note", hoursAgo: 47, body: "Helistasin, klient mõtleb ja annab nädala lõpuks teada." }] },
  { customer: "toomas", lead: "fleet", subject: "Kaubikute hooldus", channel: "web_form", status: "open",
    messages: [
      { from: "customer", hoursAgo: 140, body: "Tere! Meil on 4 Ford Transitit. Otsime partnerit, kes teeks regulaarset hooldust. Kas teete firmadele hooldusleppeid?" },
      { from: "team", hoursAgo: 120, body: "Tere, Toomas! Jah, teeme. Saatsin manuses pakkumise: hooldus iga 15 000 km järel, 10% soodustus varuosadelt ja eelisaeg. Kas saaksime lähipäevil helistada?" }] },
  { customer: "liis", lead: "tyres", subject: "Rehvivahetus", channel: "web_form", status: "closed",
    messages: [
      { from: "customer", hoursAgo: 216, body: "Tahaksin talverehvid alla panna ja suverehvid hoiule jätta." },
      { from: "team", hoursAgo: 214, body: "Tere, Liis! Broneerisin Teile aja. Rehvivahetus koos hoiuga on 65 €. Kohtumiseni!" }] },
  { customer: "rasmus", subject: "Arve küsimus", channel: "email", status: "closed",
    messages: [
      { from: "customer", hoursAgo: 280, body: "Tere, kas saaksite arve saata firma nimele Kuusk Logistika OÜ?" },
      { from: "team", hoursAgo: 279, body: "Tere! Saatsin uue arve firma nimele. Aitäh!" }] },
];

export type DemoTask = { title: string; description?: string; dueInHours: number | null; lead?: string; done?: boolean };
export const TASKS: DemoTask[] = [
  { title: "Vasta Marile piduri hinnaga", lead: "brakes", dueInHours: 2, description: "Agent märkis kiireloomuliseks: klient soovib aega sel nädalal." },
  { title: "Helista Toomasele hoolduslepingu asjus", lead: "fleet", dueInHours: 26 },
  { title: "Telli Corolla piduriklotsid", lead: "brakes", dueInHours: 30 },
  { title: "Küsi Jaanilt, kas kliimaaeg sobib", lead: "ac", dueInHours: -20 },
  { title: "Tagasiside Liisile pärast rehvivahetust", lead: "tyres", dueInHours: null, done: true },
];

export type DemoAppointment = { title: string; customer?: string; lead?: string; dayOffset: number; hour: number; minutes: number; status?: "booked" | "completed" | "no_show"; source?: "manual" | "public"; notes?: string };
export const APPOINTMENTS: DemoAppointment[] = [
  { title: "Rehvivahetus", customer: "liis", lead: "tyres", dayOffset: -8, hour: 10, minutes: 60, status: "completed", source: "public" },
  { title: "Õlivahetus ja filtrid", customer: "rasmus", lead: "van", dayOffset: -6, hour: 9, minutes: 90, status: "completed" },
  { title: "Diagnostika", customer: "eva", dayOffset: -3, hour: 14, minutes: 60, status: "no_show" },
  { title: "Teise kaubiku õlivahetus", customer: "rasmus", dayOffset: 1, hour: 14, minutes: 90, notes: "Filtrid laos" },
  { title: "Talverehvide vahetus", dayOffset: 2, hour: 15, minutes: 60, source: "public", notes: "Klient helistas, nimi: Peeter" },
  { title: "Kaubiku hooldus #1", customer: "toomas", lead: "fleet", dayOffset: 3, hour: 9, minutes: 120 },
  { title: "Pidurivedeliku vahetus", customer: "liis", dayOffset: 4, hour: 11, minutes: 60, source: "public" },
];

export const KNOWLEDGE = [
  { title: "Hinnakiri", kind: "pricing", content: "Hinnad sisaldavad käibemaksu.\n\nDiagnostika (veakoodid): 45 €\nÜlevaatuseelne kontroll: 45 €\nÕlivahetus koos filtriga: alates 75 €\nRehvivahetus: 45 €, koos rehvihotelliga 65 €\nPiduriklotsid (esi): alates 120 €\nPiduriklotsid ja kettad (esi): alates 280 €\nKliimaseadme kontroll ja täitmine: 89 €\nSiduri vahetus: alates 550 €\nTunnitöö: 55 €/h" },
  { title: "Korduma kippuvad küsimused", kind: "faq", content: "Lahtiolekuajad: E–R 9–17, laupäeval ja pühapäeval suletud.\nAadress: Näidise tn 1, Tallinn (fiktiivne).\nAsendusautot ei paku.\nVarem tellitud varuosad saabuvad tavaliselt järgmiseks tööpäevaks.\nGarantii tööle 12 kuud.\nMakseviisid: kaart, sularaha, arve ettevõtetele." },
];

export const AI_INSTRUCTIONS = "Vasta viisakalt ja lühidalt, eesti keeles, teietades. Too alati hind hinnakirjast ja paku 2–3 vaba aega. Allkiri: Kase Autoteenindus.";
