import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, BookOpen, CalendarDays, Check, ChevronRight, Clock, GraduationCap,
  Headphones, Heart, Home, Landmark, LocateFixed, MapPin, Moon, MoonStar, Pause,
  Pencil, Play, Plus, RefreshCw, ScrollText, Search, Sparkles, Sunrise, Sunset,
  Trash2, Tv, User, Users, X,
} from "lucide-react";
import { client, SdkRequestError } from "./client";
import {
  api, type Agenda, type Doa, type Majelis, type Ndy,
  type PrayerSchedule, type Session, type SuratDetail, type SuratMeta, type TafsirItem,
} from "./api";
import mosqueImg from "./assets/masjid_popout.png";
import quranImg from "./assets/quran_popout.png";
import lenteraImg from "./assets/lentera_popout.png";
import logoImg from "./assets/logo_yakf.png";

type View = "intro" | "home" | "quran" | "sebaran" | "jadwal" | "profil" | "mz";
type JadwalTab = "wirid" | "itikaf" | "pelatihan" | "shalat";
const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"] as const;

const errMsg = (e: unknown) =>
  e instanceof SdkRequestError ? e.message : "Terjadi kendala. Coba lagi sebentar lagi.";
const minsOf = (time: string) => {
  const [h, m] = time.replace(".", ":").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const fmtMins = (mins: number) => {
  const t = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}.${String(t % 60).padStart(2, "0")}`;
};

/* ---------- Jadwal shalat: lewat server aplikasi, bukan browser ----------
   Error di konsol pengguna (403 + Permissions-Policy geolocation) berasal
   dari bingkai artefak Meta AI: browser di dalam bingkai dilarang fetch
   ke domain luar dan dilarang memakai GPS. Karena itu data jadwal diambil
   fungsi server (myQuran/Aladhan), dan GPS hanya dicoba bila bingkai
   mengizinkannya — bila tidak, langsung diarahkan ke pencarian kota
   tanpa memanggil geolocation sama sekali, jadi tidak ada error konsol. */
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function geolocationAllowedByFrame(): boolean {
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?: (f: string) => boolean };
    featurePolicy?: { allowsFeature?: (f: string) => boolean };
  };
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  try {
    return policy?.allowsFeature ? policy.allowsFeature("geolocation") : true;
  } catch {
    return true;
  }
}
/* ---------- Jadwal shalat perkiraan (Depok, metode sudut Kemenag) ---------- */
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
function prayerTimes(date: Date) {
  const lat = -6.4025, lng = 106.7942, tz = 7;
  const jd = date.getTime() / 86400000 + 2440587.5;
  const D = jd - 2451545.0;
  const g = 357.529 + 0.98560028 * D;
  const q = 280.459 + 0.98564736 * D;
  const L = q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g));
  const e = 23.439 - 0.00000036 * D;
  let RA = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15;
  RA = ((RA % 24) + 24) % 24;
  const decl = deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L))));
  const eqT = q / 15 - RA;
  const noon = 12 - eqT - lng / 15 + tz;
  const hourAngle = (altDeg: number) => {
    const cosH =
      (Math.sin(rad(altDeg)) - Math.sin(rad(lat)) * Math.sin(rad(decl))) /
      (Math.cos(rad(lat)) * Math.cos(rad(decl)));
    return deg(Math.acos(Math.max(-1, Math.min(1, cosH)))) / 15;
  };
  const asrAlt = deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(lat - decl))))));
  const list = [
    { name: "Subuh", t: noon - hourAngle(-20), icon: Sunrise },
    { name: "Terbit", t: noon - hourAngle(-0.833), icon: Sunrise },
    { name: "Zuhur", t: noon + 2 / 60, icon: Sparkles },
    { name: "Asar", t: noon + hourAngle(asrAlt), icon: Clock },
    { name: "Magrib", t: noon + hourAngle(-0.833), icon: Sunset },
    { name: "Isya", t: noon + hourAngle(-18), icon: Moon },
  ];
  return list.map((p) => {
    const mins = Math.round((((p.t % 24) + 24) % 24) * 60);
    const hh = Math.floor(mins / 60), mm = mins % 60;
    return { ...p, mins, label: `${String(hh).padStart(2, "0")}.${String(mm).padStart(2, "0")}` };
  });
}

/* ---------- Konten Al-Qur'an & doa ---------- */
type Verse = { ar: string; id: string };
const SURAHS: { name: string; ref: string; verses: Verse[] }[] = [
  {
    name: "Al-Fatihah", ref: "Surah 1 · 7 ayat",
    verses: [
      { ar: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", id: "Dengan nama Allah Yang Maha Pengasih, Maha Penyayang." },
      { ar: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", id: "Segala puji bagi Allah, Tuhan seluruh alam." },
      { ar: "الرَّحْمَٰنِ الرَّحِيمِ", id: "Yang Maha Pengasih, Maha Penyayang." },
      { ar: "مَالِكِ يَوْمِ الدِّينِ", id: "Pemilik hari pembalasan." },
      { ar: "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", id: "Hanya kepada Engkau kami menyembah dan hanya kepada Engkau kami mohon pertolongan." },
      { ar: "اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ", id: "Tunjukilah kami jalan yang lurus." },
      { ar: "صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ", id: "Yaitu jalan orang-orang yang telah Engkau beri nikmat, bukan jalan mereka yang dimurkai dan bukan pula jalan mereka yang sesat." },
    ],
  },
  {
    name: "Ayat Kursi", ref: "Al-Baqarah 2:255",
    verses: [
      { ar: "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ", id: "Allah, tidak ada tuhan selain Dia. Yang Maha Hidup lagi terus-menerus mengurus makhluk-Nya. Dia tidak mengantuk dan tidak tidur. Milik-Nya apa yang ada di langit dan di bumi. Tidak ada yang dapat memberi syafaat di sisi-Nya tanpa izin-Nya. Dia mengetahui apa yang ada di hadapan mereka dan apa yang ada di belakang mereka, dan mereka tidak mengetahui apa pun dari ilmu-Nya kecuali apa yang Dia kehendaki. Kursi-Nya meliputi langit dan bumi. Dia tidak merasa berat memelihara keduanya. Dia Mahatinggi lagi Mahaagung." },
    ],
  },
  {
    name: "Al-Ikhlas", ref: "Surah 112 · 4 ayat",
    verses: [
      { ar: "قُلْ هُوَ اللَّهُ أَحَدٌ", id: "Katakanlah, Dialah Allah Yang Maha Esa." },
      { ar: "اللَّهُ الصَّمَدُ", id: "Allah tempat meminta segala sesuatu." },
      { ar: "لَمْ يَلِدْ وَلَمْ يُولَدْ", id: "Dia tidak beranak dan tidak diperanakkan." },
      { ar: "وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ", id: "Dan tidak ada sesuatu pun yang setara dengan Dia." },
    ],
  },
  {
    name: "Al-Falaq", ref: "Surah 113 · 5 ayat",
    verses: [
      { ar: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ", id: "Katakanlah, aku berlindung kepada Tuhan yang menguasai subuh." },
      { ar: "مِن شَرِّ مَا خَلَقَ", id: "Dari kejahatan makhluk yang Dia ciptakan." },
      { ar: "وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ", id: "Dan dari kejahatan malam apabila telah gelap gulita." },
      { ar: "وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ", id: "Dan dari kejahatan para penyihir yang meniup pada buhul-buhul." },
      { ar: "وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ", id: "Dan dari kejahatan orang yang dengki apabila ia dengki." },
    ],
  },
  {
    name: "An-Nas", ref: "Surah 114 · 6 ayat",
    verses: [
      { ar: "قُلْ أَعُوذُ بِرَبِّ النَّاسِ", id: "Katakanlah, aku berlindung kepada Tuhan manusia." },
      { ar: "مَلِكِ النَّاسِ", id: "Raja manusia." },
      { ar: "إِلَٰهِ النَّاسِ", id: "Sembahan manusia." },
      { ar: "مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ", id: "Dari kejahatan bisikan setan yang bersembunyi." },
      { ar: "الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ", id: "Yang membisikkan kejahatan ke dalam dada manusia." },
      { ar: "مِنَ الْجِنَّةِ وَالنَّاسِ", id: "Dari golongan jin dan manusia." },
    ],
  },
];
const DOAS: { title: string; ar: string; id: string }[] = [
  { title: "Penutup majelis", ar: "سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ، أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا أَنْتَ، أَسْتَغْفِرُكَ وَأَتُوبُ إِلَيْكَ", id: "Mahasuci Engkau ya Allah dan dengan memuji-Mu, aku bersaksi tidak ada tuhan selain Engkau, aku memohon ampun dan bertobat kepada-Mu." },
  { title: "Kebaikan dunia & akhirat", ar: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ", id: "Ya Tuhan kami, berilah kami kebaikan di dunia dan kebaikan di akhirat, dan lindungilah kami dari azab neraka." },
  { title: "Masuk masjid", ar: "اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ", id: "Ya Allah, bukakanlah untukku pintu-pintu rahmat-Mu." },
  { title: "Keluar masjid", ar: "اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ", id: "Ya Allah, sesungguhnya aku memohon kepada-Mu sebagian dari karunia-Mu." },
  { title: "Sebelum tidur", ar: "بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا", id: "Dengan nama-Mu ya Allah, aku mati dan aku hidup." },
  { title: "Bangun tidur", ar: "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ", id: "Segala puji bagi Allah yang telah menghidupkan kami setelah mematikan kami, dan kepada-Nya kami dibangkitkan." },
  { title: "Untuk kedua orang tua", ar: "رَّبِّ اغْفِرْ لِي وَلِوَالِدَيَّ وَارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا", id: "Ya Tuhanku, ampunilah aku dan kedua orang tuaku, dan sayangilah mereka sebagaimana mereka menyayangiku di waktu kecil." },
];

/* Data resmi bkmz.my.id: 7 NDY = 7 Nilai Dasar Yayasan Abdul Khalik Fajduani */
const OFFICIAL_NDY: Ndy[] = [
  { id: 1, title: "Bahagia mematuhi Allah Swt", body: "Ingat mati dan setia pada kebenaran." },
  { id: 2, title: "Bersyukur, rendah hati dan sederhana", body: "Mensyukuri nikmat Allah dengan hati yang rendah dan hidup yang sederhana." },
  { id: 3, title: "Patuh pemimpin dan taat peraturan", body: "Taat kepada pemimpin dan menaati peraturan yang berlaku." },
  { id: 4, title: "Cinta ilmu dan suka diskusi", body: "Gemar menuntut ilmu dan berdiskusi untuk menambah pemahaman." },
  { id: 5, title: "Suka membantu, melayani dan memudahkan orang lain", body: "Hadir untuk membantu, melayani, dan memudahkan urusan sesama." },
  { id: 6, title: "Responsif, solutif dan tidak pemarah", body: "Cepat tanggap, mencari jalan keluar, dan menjaga emosi." },
  { id: 7, title: "Pembersih, bersih diri dan bersih lingkungan", body: "Menjaga kebersihan diri dan lingkungan sekitar." },
];
const ADDRESS = "Majelis Zikir Fadlul Khaliq (MZFK), Jl. Anggrek Kav. A5–A6 RT 04–05 RW 05, Kel. Sawangan, Kec. Sawangan, Kota Depok, Jawa Barat";

/* Sebaran MZ BKMZ Jakarta menurut bkmz.my.id */
const SEBARAN = [
  { place: "MZFK — Depok", note: `Majelis Zikir Fadlul Khaliq, pusat BKMZ Jakarta. ${ADDRESS}.` },
  { place: "MZSK — Pondok Aren", note: "Majelis Zikir di Pondok Aren, Tangerang Selatan." },
  { place: "MZ Kelapa Gading", note: "Majelis Zikir di Kelapa Gading, Jakarta Utara." },
  { place: "MZ Palmerah", note: "Majelis Zikir di Palmerah, Jakarta Barat." },
  { place: "MZ Penjaringan", note: "Majelis Zikir di Penjaringan, Jakarta Utara." },
  { place: "MZ Pasar Minggu", note: "Majelis Zikir di Pasar Minggu, Jakarta Selatan." },
  { place: "MZ Serang", note: "Majelis Zikir di Serang." },
  { place: "MZ Bekasi", note: "Majelis Zikir di Bekasi." },
  { place: "MZ Bogor", note: "Majelis Zikir di Bogor." },
  { place: "MZ Karawang", note: "Majelis Zikir di Karawang." },
  { place: "MZ Rumpin", note: "Majelis Zikir di Rumpin." },
  { place: "MZ Solear", note: "Majelis Zikir di Solear." },
  { place: "MZ Bandar Lampung", note: "Majelis Zikir di Bandar Lampung." },
  { place: "MZ Bakauheni", note: "Majelis Zikir di Bakauheni." },
  { place: "MZ Suka Banjar", note: "Majelis Zikir di Suka Banjar." },
];

/* Logo resmi Yayasan Abdul Khalik Fajduani warna biru aslinya, PNG transparan:
   kotak-kotak persegi di sekeliling lingkaran tengah tampil utuh, tidak terpotong,
   bintang tengah 7 sudut. Selalu object-contain tanpa pemotongan (tanpa overflow
   hidden / rounded-full) agar seluruh emblem terlihat. */
function LogoMark({ size = "md", light = false }: { size?: "md" | "lg"; light?: boolean }) {
  const img = (
    <img
      src={logoImg}
      alt="Logo Yayasan Abdul Khalik Fajduani"
      className={`shrink-0 object-contain ${size === "lg" ? "h-40 w-40 sm:h-48 sm:w-48" : "h-12 w-12 lg:h-16 lg:w-16"}`}
    />
  );
  /* Di atas latar hijau, logo biru ditaruh di bidang putih agar tetap terbaca utuh */
  return light ? (
    <span className="inline-grid shrink-0 place-items-center rounded-[1.6rem] bg-white p-2 shadow-sm">{img}</span>
  ) : (
    img
  );
}

function OfficialSiteCard() {
  return (
    <div className="flex items-center gap-4 rounded-[1.8rem] bg-[var(--surface)] p-5 shadow-sm">
      <a href="https://bkmz.my.id" target="_blank" rel="noopener" className="shrink-0">
        <img
          src={logoImg}
          alt="BKMZ Jakarta - YAYASAN ABDUL KHALIK FAJDUANI"
          className="h-24 w-24 object-contain"
        />
      </a>
      <div className="min-w-0">
        <a
          href="https://bkmz.my.id"
          target="_blank"
          rel="noopener"
          className="font-display block text-lg font-bold leading-snug text-[var(--green)] [overflow-wrap:anywhere]"
        >
          BKMZ Jakarta - YAYASAN ABDUL KHALIK FAJDUANI
        </a>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          Membangun Generasi Bersyukur, Berilmu, dan Bermanfaat · bkmz.my.id
        </p>
      </div>
    </div>
  );
}

/* Rujukan model layar: TV Masjid EQuran.id. Mikroweb MZ di aplikasi ini
   meniru polanya — MZ terdaftar sekali, lalu layarnya menampilkan nama MZ,
   deskripsi, jadwal, dan panel pendukung. */
function TvMasjidCard() {
  return (
    <div className="flex items-center gap-4 rounded-[1.8rem] bg-[var(--surface)] p-5 shadow-sm">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--gold-soft)] text-[var(--green)]">
        <Tv size={22} />
      </span>
      <div className="min-w-0">
        <a
          href="https://equran.id/tv-masjid"
          target="_blank"
          rel="noopener"
          className="font-display block text-lg font-bold leading-snug text-[var(--green)] [overflow-wrap:anywhere]"
        >
          TV Masjid: Layar Jadwal Shalat Gratis untuk Masjid
        </a>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          Model layarnya ditiru mikroweb MZ di sini: nama dan alamat MZ, jam besar,
          tanggal Masehi–Hijriyah, hitung mundur shalat berikutnya, jadwal lengkap
          dengan iqomah, info Jumat, slide bergantian, dan running text di bawah.
        </p>
      </div>
    </div>
  );
}

const inputCls = "w-full rounded-2xl border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]";
const labelCls = "block text-xs font-bold uppercase tracking-wide text-[var(--muted)] mb-1.5";

export default function App() {
  const [view, setView] = useState<View>("intro");
  const [session, setSession] = useState<Session>({ signedIn: false, isOwner: false });
  const [majelis, setMajelis] = useState<Majelis[]>([]);
  const [agenda, setAgenda] = useState<Agenda[]>([]);
  const [ndy, setNdy] = useState<Ndy[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [now, setNow] = useState(new Date());
  const [remotePrayer, setRemotePrayer] = useState<PrayerSchedule | null>(null);
  const [jadwalTab, setJadwalTab] = useState<JadwalTab>("wirid");

  const load = useCallback(async () => {
    setLoading(true); setLoadError("");
    try {
      const [s, m, a, n] = await Promise.all([
        client.getSession(), client.listMajelis(), client.listAgenda(), client.listNdy(),
      ]);
      setSession(s); setMajelis(m); setAgenda(a); setNdy(n);
    } catch (e) { setLoadError(errMsg(e)); }
    finally { setLoading(false); }
  }, []);
  const loadStarted = useRef(false);
  useEffect(() => {
    if (loadStarted.current) return;
    loadStarted.current = true;
    void load();
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const go = (v: View) => { setView(v); window.scrollTo({ top: 0 }); };
  const selected = majelis.find((m) => m.id === selectedId) ?? null;
  const prayers = useMemo(() => prayerTimes(now), [now]);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const estimateNext = prayers.find((p) => p.name !== "Terbit" && p.mins > nowMins) ?? prayers[0];
  const remoteNext = remotePrayer
    ? remotePrayer.times.find(
        (t) => !["Imsak", "Terbit", "Duha"].includes(t.name) && minsOf(t.time) > nowMins)
      ?? remotePrayer.times.find((t) => t.name === "Subuh")
    : undefined;
  const nextPrayer = remoteNext
    ? { name: remoteNext.name, label: remoteNext.time }
    : { name: estimateNext.name, label: estimateNext.label };

  const nav: { v: View; label: string; icon: typeof Home }[] = [
    { v: "home", label: "Beranda", icon: Home },
    { v: "quran", label: "Al-Qur'an", icon: BookOpen },
    { v: "sebaran", label: "Sebaran MZ", icon: MapPin },
    { v: "jadwal", label: "Jadwal", icon: CalendarDays },
    { v: "profil", label: "Profil MZ", icon: User },
  ];

  return (
    <div
      data-safe-area-inset-root
      className="min-h-screen overflow-x-clip bg-[var(--cream)]"
      style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)" }}
    >
      {view === "intro" ? (
        <Intro onStart={() => go("home")} onPrayer={() => { setJadwalTab("shalat"); go("jadwal"); }} />
      ) : (
        <>
          <header
            data-safe-area-sticky-top
            className="sticky z-30 border-b border-[var(--line)] bg-[var(--cream)]/95 backdrop-blur"
            style={{ top: "var(--safe-area-inset-top)" }}
          >
            <div className="mx-auto flex w-full max-w-[92rem] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 lg:gap-x-8 lg:px-10 lg:py-4">
              <button onClick={() => go("intro")} className="flex items-center gap-2.5 text-left">
                <LogoMark />
                <span>
                  <span className="font-display block text-xl font-bold leading-none text-[var(--green)] lg:text-[1.7rem]">BKMZ Jakarta</span>
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)] lg:mt-1 lg:text-xs">Yayasan Abdul Khalik Fajduani</span>
                </span>
              </button>
              <nav className="ml-auto hidden items-center gap-1 lg:flex" aria-label="Menu utama">
                {nav.map((n) => (
                  <button
                    key={n.v}
                    onClick={() => go(n.v)}
                    className={`rounded-full px-4 py-2 text-sm font-bold transition lg:px-5 lg:py-2.5 lg:text-base ${
                      view === n.v || (view === "mz" && n.v === "sebaran")
                        ? "bg-[var(--green)] text-white"
                        : "text-[var(--green)] hover:bg-[var(--green-soft)]"
                    }`}
                  >
                    {n.label}
                  </button>
                ))}
              </nav>
              <span className="ml-auto rounded-full bg-[var(--gold-soft)] px-3 py-1.5 text-xs font-bold text-[var(--green)] lg:ml-0 lg:px-4 lg:py-2 lg:text-sm">
                {nextPrayer.name} {nextPrayer.label}
              </span>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[92rem] px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-14 lg:pt-9">
            {loadError && (
              <div className="mb-5 flex flex-wrap items-center gap-3 rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{loadError}</span>
                <button onClick={() => void load()} className="rounded-full bg-red-700 px-4 py-2 font-bold text-white">Coba lagi</button>
              </div>
            )}
            {view === "home" && (
              <HomeView
                go={go} ndy={ndy} setNdy={setNdy} isOwner={session.isOwner}
                majelis={majelis} agenda={agenda} loading={loading}
                prayers={prayers} nextName={nextPrayer.name} remotePrayer={remotePrayer}
                openMz={(id) => { setSelectedId(id); go("mz"); }}
              />
            )}
            {view === "quran" && <QuranView />}
            {view === "sebaran" && (
              <SebaranView majelis={majelis} loading={loading} go={go}
                openMz={(id) => { setSelectedId(id); go("mz"); }} />
            )}
            {view === "jadwal" && (
              <JadwalView key={jadwalTab} initialTab={jadwalTab} majelis={majelis} agenda={agenda} setAgenda={setAgenda}
                isOwner={session.isOwner} prayers={prayers} nextName={nextPrayer.name}
                remotePrayer={remotePrayer} setRemotePrayer={setRemotePrayer}
                openMz={(id) => { setSelectedId(id); go("mz"); }} />
            )}
            {view === "profil" && (
              <ProfilView session={session} majelis={majelis} setMajelis={setMajelis}
                openMz={(id) => { setSelectedId(id); go("mz"); }} />
            )}
            {view === "mz" && (
              selected ? (
                <Microweb m={selected} back={() => go("sebaran")} go={go}
                  remotePrayer={remotePrayer} agenda={agenda} />
              ) : (
                <div className="rounded-3xl bg-[var(--surface)] p-8 text-center">
                  <p className="text-sm text-[var(--muted)]">Mikroweb MZ ini belum tersedia.</p>
                  <button onClick={() => go("sebaran")} className="mt-4 rounded-full bg-[var(--green)] px-5 py-2.5 text-sm font-bold text-white">Lihat sebaran MZ</button>
                </div>
              )
            )}
            <footer className="mt-14 border-t border-[var(--line)] pt-6 text-center text-xs leading-relaxed text-[var(--muted)]">
              <div className="flex justify-center"><LogoMark /></div>
              <p className="font-display mt-2 text-base font-bold text-[var(--green)]">YAYASAN ABDUL KHALIK FAJDUANI — BKMZ Jakarta</p>
              <p className="italic">Membangun Generasi Bersyukur, Berilmu, dan Bermanfaat</p>
              <p>{ADDRESS}</p>
              <p>
                Telp +62 817-7542-7966 · bkmz.dki@gmail.com ·{" "}
                <a href="https://bkmz.my.id" target="_blank" rel="noopener" className="font-bold text-[var(--green2)]">
                  BKMZ Jakarta - YAYASAN ABDUL KHALIK FAJDUANI
                </a>
              </p>
            </footer>
          </main>

          <nav
            className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--surface)]/97 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
            aria-label="Menu bawah"
          >
            <div className="grid grid-cols-5">
              {nav.map((n) => {
                const Icon = n.icon;
                const active = view === n.v || (view === "mz" && n.v === "sebaran");
                return (
                  <button key={n.v} onClick={() => go(n.v)}
                    className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold ${active ? "text-[var(--green)]" : "text-[var(--muted)]"}`}>
                    <span className={`grid h-8 w-12 place-items-center rounded-full ${active ? "bg-[var(--green-soft)]" : ""}`}>
                      <Icon size={19} />
                    </span>
                    {n.label}
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}

/* ================= INTRO ================= */
function Intro({ onStart, onPrayer }: { onStart: () => void; onPrayer: () => void }) {
  return (
    <section className="pattern relative mx-auto flex min-h-[calc(100dvh-var(--safe-area-inset-top))] w-full max-w-[92rem] flex-col items-center px-4 pb-10 pt-4 text-center sm:px-6 lg:px-10">
      <LogoMark size="lg" />
      <p className="mt-3 text-xs font-bold uppercase tracking-[0.22em] text-[var(--gold)]">
        Yayasan Abdul Khalik Fajduani
      </p>
      <h1 className="font-display mt-1 text-[clamp(3rem,12vw,6.8rem)] font-bold leading-none text-[var(--green)]">
        BKMZ <span className="italic text-[var(--gold)]">Jakarta</span>
      </h1>
      <p className="font-display mt-2 text-lg italic text-[var(--ink)] sm:text-2xl">
        Membangun Generasi Bersyukur, Berilmu, dan Bermanfaat
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <a
          href="https://bkmz.my.id"
          target="_blank"
          rel="noopener"
          className="rounded-full border border-[var(--gold)] bg-[var(--surface)]/80 px-4 py-1.5 text-xs font-bold text-[var(--green)] [overflow-wrap:anywhere]"
        >
          BKMZ Jakarta - YAYASAN ABDUL KHALIK FAJDUANI · bkmz.my.id
        </a>
        <a
          href="https://equran.id"
          target="_blank"
          rel="noopener"
          className="rounded-full border border-[var(--gold)] bg-[var(--surface)]/80 px-4 py-1.5 text-xs font-bold text-[var(--green)] [overflow-wrap:anywhere]"
        >
          EQuran.id - Al Quran Digital Bahasa Indonesia
        </a>
        <a
          href="https://equran.id/tv-masjid"
          target="_blank"
          rel="noopener"
          className="rounded-full border border-[var(--gold)] bg-[var(--surface)]/80 px-4 py-1.5 text-xs font-bold text-[var(--green)] [overflow-wrap:anywhere]"
        >
          TV Masjid: Layar Jadwal Shalat Gratis untuk Masjid
        </a>
      </div>
      <div className="relative mt-2 w-full max-w-3xl">
        <div aria-hidden="true" className="arch-bg absolute inset-x-[16%] bottom-8 top-4 rounded-t-full" />
        <img
          src={mosqueImg}
          alt="Masjid hijau berkubah emas tanpa latar"
          className="popout relative mx-auto w-full max-w-xl object-contain lg:max-w-3xl"
        />
      </div>
      <div className="-mt-3 max-w-xl">
        <p className="font-arabic text-2xl leading-relaxed text-[var(--green)]" dir="rtl" lang="ar">
          فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ
        </p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          “Maka ingatlah kepada-Ku, Aku pun akan ingat kepadamu. Bersyukurlah kepada-Ku dan janganlah kamu ingkar kepada-Ku.” — QS. Al-Baqarah 2:152
        </p>
      </div>
      <div className="mt-7 flex w-full max-w-md flex-col gap-3">
        <button onClick={onStart} className="rounded-full bg-[var(--green)] px-6 py-4 text-base font-bold text-white shadow-lg shadow-[var(--green)]/25 transition hover:bg-[var(--green2)]">
          Mulai
        </button>
        <button onClick={onPrayer} className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-6 py-4 text-base font-bold text-[var(--green)]">
          Jadwal Shalat &amp; Wirid
        </button>
      </div>
      <p className="mt-6 max-w-xl text-xs leading-relaxed text-[var(--muted)]">
        {ADDRESS} · Telp +62 817-7542-7966 · bkmz.dki@gmail.com
      </p>
    </section>
  );
}

/* ================= BERANDA ================= */
function HomeView(props: {
  go: (v: View) => void; ndy: Ndy[]; setNdy: (n: Ndy[]) => void; isOwner: boolean;
  majelis: Majelis[]; agenda: Agenda[]; loading: boolean;
  prayers: ReturnType<typeof prayerTimes>; nextName: string;
  remotePrayer: PrayerSchedule | null; openMz: (id: number) => void;
}) {
  const { go, ndy, majelis, agenda, prayers, nextName } = props;
  const [openNdy, setOpenNdy] = useState<number | null>(1);
  const [editNdy, setEditNdy] = useState<Ndy | null>(null);
  const [ndyMsg, setNdyMsg] = useState("");
  const todayName = DAYS[(new Date().getDay() + 6) % 7];
  const wiridToday = majelis.filter((m) => m.wiridDays.includes(todayName));

  const shortcuts = [
    { label: "Al-Qur'an & Doa", icon: BookOpen, v: "quran" as View },
    { label: "Sebaran MZ", icon: MapPin, v: "sebaran" as View },
    { label: "Jadwal Wirid", icon: MoonStar, v: "jadwal" as View },
    { label: "Itikaf", icon: Moon, v: "jadwal" as View },
    { label: "Pelatihan", icon: GraduationCap, v: "jadwal" as View },
    { label: "Profil & Mikroweb MZ", icon: Users, v: "profil" as View },
  ];

  const saveNdy = async () => {
    if (!editNdy) return;
    try {
      const saved = await client.updateNdy({ id: editNdy.id, title: editNdy.title, body: editNdy.body });
      props.setNdy(ndy.map((n) => (n.id === saved.id ? saved : n)));
      setEditNdy(null); setNdyMsg("7 NDY tersimpan.");
    } catch (e) { setNdyMsg(errMsg(e)); }
  };

  return (
    <div>
      <p className="text-sm font-bold uppercase tracking-wide text-[var(--gold)]">Yayasan Abdul Khalik Fajduani · BKMZ Jakarta</p>
      <h1 className="font-display mt-1 text-[clamp(1.9rem,6vw,3.9rem)] font-bold leading-tight text-[var(--green)]">
        Assalamu&apos;alaikum
      </h1>
      <p className="font-display mt-1 text-base italic text-[var(--muted)]">
        Membangun Generasi Bersyukur, Berilmu, dan Bermanfaat
      </p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold text-[var(--green)]">
        {["7 Nilai Dasar", "7 Wilayah", "20+ Pelatihan", "1000+ Peserta"].map((s) => (
          <span key={s} className="rounded-full bg-[var(--gold-soft)] px-3.5 py-1.5">{s}</span>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-5">
        <section className="pattern relative overflow-hidden rounded-[2rem] bg-[var(--green)] p-6 text-white sm:p-8 lg:col-span-3">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--gold-soft)]">Ayat hari ini</p>
          <p className="font-arabic mt-4 text-3xl leading-relaxed lg:text-[2.6rem]" dir="rtl" lang="ar">
            وَوَجَدَكَ ضَالًّا فَهَدَىٰ
          </p>
          <p className="font-display mt-3 text-xl italic leading-relaxed sm:text-2xl lg:text-[1.8rem]">
            “Dan Dia mendapatimu sebagai seorang yang bingung, lalu Dia memberikan petunjuk.”
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="text-sm font-bold text-[var(--gold-soft)]">QS. Ad-Duha 93:7</span>
            <button onClick={() => go("quran")} className="rounded-full bg-[var(--gold-soft)] px-4 py-2 text-sm font-bold text-[var(--green)]">
              Baca Al-Qur&apos;an
            </button>
          </div>
        </section>

        <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm lg:col-span-2" aria-label="Jadwal shalat hari ini">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[var(--green)]">Shalat hari ini</h2>
            <span className="text-right text-xs font-bold text-[var(--muted)] [overflow-wrap:anywhere]">
              {props.remotePrayer ? props.remotePrayer.lokasi : "Depok · perkiraan"}
            </span>
          </div>
          <ul className="mt-4 space-y-1">
            {(props.remotePrayer
              ? props.remotePrayer.times
                  .filter((t) => !["Imsak", "Terbit", "Duha"].includes(t.name))
                  .map((t) => ({ name: t.name, label: t.time }))
              : prayers.filter((p) => p.name !== "Terbit").map((p) => ({ name: p.name, label: p.label }))
            ).map((p) => (
              <li key={p.name}
                className={`flex items-center justify-between rounded-2xl px-4 py-2.5 text-sm ${p.name === nextName ? "bg-[var(--green)] font-bold text-white" : "bg-[var(--cream)]"}`}>
                <span className="flex items-center gap-2"><Clock size={16} />{p.name}</span>
                <span>{p.label}</span>
              </li>
            ))}
          </ul>
          <button onClick={() => go("jadwal")} className="mt-4 flex items-center gap-1 text-sm font-bold text-[var(--green2)]">
            {props.remotePrayer ? "Jadwal lengkap" : "Pilih kota & jadwal lengkap"} <ChevronRight size={16} />
          </button>
        </section>
      </div>

      <h2 className="font-display mt-9 text-2xl font-bold text-[var(--green)]">Akses cepat</h2>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {shortcuts.map((s) => (
          <button key={s.label} onClick={() => go(s.v)}
            className="flex flex-col items-center gap-2.5 rounded-[1.6rem] bg-[var(--surface)] px-3 py-5 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-[var(--gold-soft)] text-[var(--green)]">
              <s.icon size={22} />
            </span>
            <span className="text-sm font-bold leading-tight text-[var(--ink)]">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="mt-10 grid items-start gap-5 lg:grid-cols-5">
        <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3" aria-label="7 NDY">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl font-bold text-[var(--green)]">7 NDY — Nilai Dasar Yayasan</h2>
            <span className="text-xs font-semibold text-[var(--muted)]">Sumber: bkmz.my.id · ketuk untuk membuka</span>
          </div>
          {ndyMsg && <p className="mt-3 rounded-2xl bg-[var(--green-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--green)]">{ndyMsg}</p>}
          <ol className="mt-5 space-y-2.5">
            {(ndy.length
              ? ndy.map((n) => (n.title === `NDY ${n.id}` ? OFFICIAL_NDY[n.id - 1] : n))
              : OFFICIAL_NDY
            ).map((n) => (
              <li key={n.id} className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--cream)]/60">
                <div className="flex items-center gap-3 px-4 py-3">
                  <span className="font-display grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--green)] text-lg font-bold text-[var(--gold-soft)]">{n.id}</span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpenNdy(openNdy === n.id ? null : n.id)}>
                    <span className="block font-bold leading-snug text-[var(--ink)] [overflow-wrap:anywhere]">{n.title}</span>
                  </button>
                  {props.isOwner && (
                    <button aria-label={`Ubah ${n.title}`} onClick={() => setEditNdy({ ...n })}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[var(--green)]">
                      <Pencil size={16} />
                    </button>
                  )}
                  <ChevronRight size={18} className={`shrink-0 text-[var(--muted)] transition ${openNdy === n.id ? "rotate-90" : ""}`} />
                </div>
                {openNdy === n.id && (
                  <p className="whitespace-pre-wrap px-4 pb-4 pl-[4.25rem] text-sm leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">
                    {n.body || "Isi NDY ini disiapkan oleh pengurus BKMZ."}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {editNdy && (
            <div className="mt-5 rounded-3xl border border-[var(--gold)] bg-[var(--gold-soft)]/40 p-5">
              <h3 className="font-bold text-[var(--green)]">Ubah NDY {editNdy.id}</h3>
              <label className={`${labelCls} mt-4`}>Judul</label>
              <input className={inputCls} value={editNdy.title} maxLength={120}
                onChange={(e) => setEditNdy({ ...editNdy, title: e.target.value })} />
              <label className={`${labelCls} mt-4`}>Isi</label>
              <textarea className={inputCls} rows={4} value={editNdy.body} maxLength={600}
                onChange={(e) => setEditNdy({ ...editNdy, body: e.target.value })} />
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => void saveNdy()} className="rounded-full bg-[var(--green)] px-5 py-2.5 text-sm font-bold text-white">Simpan</button>
                <button onClick={() => setEditNdy(null)} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[var(--green)]">Batal</button>
              </div>
            </div>
          )}
        </section>

        <div className="space-y-5 lg:col-span-2">
          <section className="rounded-[2rem] bg-[var(--surface)] shadow-sm">
            <div className="relative flex justify-center">
              <div aria-hidden="true" className="arch-bg absolute left-1/2 top-3 h-44 w-44 -translate-x-1/2 rounded-full" />
              <img src={lenteraImg} alt="Lentera emas dan tasbih tanpa latar" className="popout floaty relative -mt-8 h-56 w-auto object-contain" />
            </div>
            <div className="p-6 pt-1">
              <h2 className="font-display text-xl font-bold text-[var(--green)]">Wirid {todayName} ini</h2>
              {props.loading ? (
                <p className="mt-2 text-sm text-[var(--muted)]">Memuat jadwal…</p>
              ) : wiridToday.length ? (
                <ul className="mt-3 space-y-2">
                  {wiridToday.map((m) => (
                    <li key={m.id}>
                      <button onClick={() => props.openMz(m.id)} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[var(--cream)] px-4 py-3 text-left">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold">{m.name}</span>
                          <span className="block truncate text-xs text-[var(--muted)]">{m.region}</span>
                        </span>
                        <span className="shrink-0 text-xs font-bold text-[var(--green2)]">{m.wiridTime || "—"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  Belum ada MZ yang mencantumkan wirid hari {todayName}. Lihat jadwal sepekan di menu Jadwal.
                </p>
              )}
              <button onClick={() => go("jadwal")} className="mt-4 flex items-center gap-1 text-sm font-bold text-[var(--green2)]">
                Jadwal wirid sepekan <ChevronRight size={16} />
              </button>
            </div>
          </section>

          <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm">
            <h2 className="font-display text-xl font-bold text-[var(--green)]">Itikaf &amp; pelatihan</h2>
            <p className="mt-1 text-xs font-semibold text-[var(--muted)]">Platform pelatihan AFAS (Alafaizin Alssakirin)</p>
            {agenda.length ? (
              <ul className="mt-3 space-y-3">
                {agenda.slice(0, 3).map((a) => (
                  <li key={a.id} className="rounded-2xl bg-[var(--cream)] px-4 py-3">
                    <span className="rounded-full bg-[var(--gold-soft)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--green)]">
                      {a.kind === "itikaf" ? "Itikaf" : "Pelatihan"}
                    </span>
                    <p className="mt-1.5 text-sm font-bold [overflow-wrap:anywhere]">{a.title}</p>
                    <p className="text-xs text-[var(--muted)]">{a.date}{a.time ? ` · ${a.time}` : ""}{a.place ? ` · ${a.place}` : ""}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                Jadwal itikaf dan pelatihan berikutnya diumumkan pengurus BKMZ di sini.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ================= AL-QUR'AN & DOA (API EQuran.id) ================= */
const QARI: Record<string, string> = {
  "01": "Abdullah Al-Juhany",
  "02": "Abdul Muhsin Al-Qasim",
  "03": "Abdurrahman as-Sudais",
  "04": "Ibrahim Al-Dossari",
  "05": "Misyari Rasyid Al-Afasi",
};

function EquranCard() {
  return (
    <div className="mt-5 flex items-center gap-4 rounded-[1.8rem] bg-[var(--surface)] p-5 shadow-sm">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--gold-soft)] text-[var(--green)]">
        <Headphones size={22} />
      </span>
      <div className="min-w-0">
        <a
          href="https://equran.id"
          target="_blank"
          rel="noopener"
          className="font-display block text-lg font-bold leading-snug text-[var(--green)] [overflow-wrap:anywhere]"
        >
          EQuran.id - Al Quran Digital Bahasa Indonesia
        </a>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          Sumber data halaman ini: 114 surat, terjemahan, tafsir, murotal, dan doa lengkap dari API EQuran.id.
        </p>
      </div>
    </div>
  );
}

function QuranView() {
  const [tab, setTab] = useState<"quran" | "doa">("quran");
  const [surahIdx, setSurahIdx] = useState(0);
  const [openDoa, setOpenDoa] = useState<number | null>(0);
  const surah = SURAHS[surahIdx];
  const [suratList, setSuratList] = useState<SuratMeta[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState(1);
  const [detail, setDetail] = useState<SuratDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [qari, setQari] = useState("05");
  const [playingKey, setPlayingKey] = useState("");
  const [audioMsg, setAudioMsg] = useState("");
  const [tafsir, setTafsir] = useState<TafsirItem[]>([]);
  const [tafsirLoading, setTafsirLoading] = useState(false);
  const [openTafsir, setOpenTafsir] = useState<number | null>(null);
  const [showDesc, setShowDesc] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [doaList, setDoaList] = useState<Doa[]>([]);
  const [doaLoading, setDoaLoading] = useState(false);
  const [doaError, setDoaError] = useState("");
  const [doaQ, setDoaQ] = useState("");
  const [grup, setGrup] = useState("");
  const [openDoaId, setOpenDoaId] = useState("");
  const [doaLimit, setDoaLimit] = useState(24);

  const stopAudio = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayingKey("");
  }, []);
  useEffect(() => stopAudio, [stopAudio]);

  const loadDetail = useCallback(async (nomor: number) => {
    setSelected(nomor);
    setDetailLoading(true); setDetailError(""); setAudioMsg("");
    setTafsir([]); setOpenTafsir(null); setShowDesc(false);
    stopAudio();
    try { setDetail(await client.getSurat({ nomor })); }
    catch (e) { setDetail(null); setDetailError(errMsg(e)); }
    finally { setDetailLoading(false); }
  }, [stopAudio]);

  const loadList = useCallback(async () => {
    setListLoading(true); setListError("");
    try {
      const list = await client.listSurat();
      setSuratList(list);
      void loadDetail(1);
    } catch (e) { setListError(errMsg(e)); }
    finally { setListLoading(false); }
  }, [loadDetail]);
  const listStarted = useRef(false);
  useEffect(() => {
    if (listStarted.current) return;
    listStarted.current = true;
    void loadList();
  }, [loadList]);

  const loadDoa = useCallback(async () => {
    setDoaLoading(true); setDoaError("");
    try { setDoaList(await client.listDoa()); }
    catch (e) { setDoaError(errMsg(e)); }
    finally { setDoaLoading(false); }
  }, []);
  const doaStarted = useRef(false);
  useEffect(() => {
    if (tab !== "doa" || doaStarted.current) return;
    doaStarted.current = true;
    void loadDoa();
  }, [tab, loadDoa]);

  const toggleAyatAudio = (ayatNomor: number, audio: Record<string, string>) => {
    const key = `${selected}-${ayatNomor}`;
    if (playingKey === key) { stopAudio(); return; }
    const url = audio[qari] ?? Object.values(audio)[0];
    if (!url) { setAudioMsg("Audio ayat ini belum tersedia."); return; }
    stopAudio(); setAudioMsg("");
    const el = new Audio(url);
    audioRef.current = el;
    el.onended = () => setPlayingKey("");
    el.onerror = () => {
      setPlayingKey("");
      setAudioMsg("Murotal tidak dapat diputar di sini. Buka sumbernya di EQuran.id.");
    };
    setPlayingKey(key);
    void el.play().catch(() => {
      setPlayingKey("");
      setAudioMsg("Murotal tidak dapat diputar di sini. Buka sumbernya di EQuran.id.");
    });
  };

  const toggleTafsir = async (ayatNomor: number) => {
    if (openTafsir === ayatNomor) { setOpenTafsir(null); return; }
    setOpenTafsir(ayatNomor);
    if (!tafsir.length && !tafsirLoading) {
      setTafsirLoading(true);
      try { setTafsir(await client.getTafsir({ nomor: selected })); }
      catch (e) { setAudioMsg(errMsg(e)); }
      finally { setTafsirLoading(false); }
    }
  };

  const filteredSurat = suratList.filter((s) =>
    `${s.nomor} ${s.namaLatin} ${s.arti}`.toLowerCase().includes(q.trim().toLowerCase()));
  const grups = useMemo(
    () => [...new Set(doaList.map((d) => d.grup).filter(Boolean))].sort(),
    [doaList]);
  const filteredDoa = doaList.filter((d) =>
    (!grup || d.grup === grup) &&
    `${d.nama} ${d.grup} ${d.tag.join(" ")}`.toLowerCase().includes(doaQ.trim().toLowerCase()));
  const fullAudio = detail ? detail.audioFull[qari] ?? Object.values(detail.audioFull)[0] : undefined;
  return (
    <div>
      <h1 className="font-display text-[clamp(1.9rem,6vw,3.9rem)] font-bold text-[var(--green)]">Al-Qur&apos;an &amp; Doa</h1>
      <div className="relative mt-2 grid items-center gap-2 sm:grid-cols-5">
        <div className="relative order-2 sm:order-1 sm:col-span-3">
          <p className="font-arabic text-3xl leading-relaxed text-[var(--green)]" dir="rtl" lang="ar">أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ</p>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
            “Ingatlah, hanya dengan mengingat Allah hati menjadi tenteram.” — QS. Ar-Ra&apos;d 13:28
          </p>
          <EquranCard />
        </div>
        <div className="relative order-1 sm:order-2 sm:col-span-2">
          <div aria-hidden="true" className="arch-bg absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full" />
          <img
            src={quranImg}
            alt="Al-Qur'an terbuka di atas rehal kayu dengan tasbih hijau, tanpa latar"
            className="popout relative mx-auto w-full max-w-sm object-contain sm:-my-4 sm:max-w-none"
          />
        </div>
      </div>

      <div className="mt-6 flex gap-2" role="tablist" aria-label="Pilih konten">
        {([["quran", "Al-Qur'an 114 Surat"], ["doa", "Doa-doa Lengkap"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full px-5 py-2.5 text-sm font-bold ${tab === k ? "bg-[var(--green)] text-white" : "bg-[var(--surface)] text-[var(--green)]"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "quran" ? (
        listLoading && !suratList.length ? (
          <p className="mt-6 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--muted)]">
            Memuat 114 surat dari EQuran.id…
          </p>
        ) : !suratList.length ? (
          <div className="mt-5">
            <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-[var(--gold)] bg-[var(--gold-soft)]/40 px-5 py-4 text-sm text-[var(--ink)]">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {listError || "API EQuran.id belum terjangkau."} Sementara ini ditampilkan surat pilihan yang tersimpan di aplikasi.
              </span>
              <button onClick={() => void loadList()} className="flex items-center gap-1.5 rounded-full bg-[var(--green)] px-4 py-2 font-bold text-white">
                <RefreshCw size={15} /> Coba lagi
              </button>
            </div>
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-4">
              <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {SURAHS.map((s, i) => (
                  <button key={s.name} onClick={() => setSurahIdx(i)}
                    className={`shrink-0 rounded-3xl px-5 py-4 text-left ${i === surahIdx ? "bg-[var(--green)] text-white" : "bg-[var(--surface)] text-[var(--ink)]"}`}>
                    <span className="font-display block text-lg font-bold">{s.name}</span>
                    <span className={`block text-xs ${i === surahIdx ? "text-white/75" : "text-[var(--muted)]"}`}>{s.ref}</span>
                  </button>
                ))}
              </div>
              <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3" aria-label={surah.name}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--line)] pb-4">
                  <h2 className="font-display text-3xl font-bold text-[var(--green)]">{surah.name}</h2>
                  <span className="text-sm font-semibold text-[var(--muted)]">{surah.ref}</span>
                </div>
                <ol className="divide-y divide-[var(--line)]/70">
                  {surah.verses.map((v, i) => (
                    <li key={i} className="py-5">
                      <p className="font-arabic text-right text-[1.7rem] leading-[2.2]" dir="rtl" lang="ar">
                        {v.ar} <span className="text-[var(--gold)]">﴿{i + 1}﴾</span>
                      </p>
                      <p className="mt-2 text-[15px] leading-relaxed text-[var(--ink)]">
                        <span className="mr-2 font-bold text-[var(--gold)]">{i + 1}.</span>{v.id}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-4">
            <div className="lg:sticky lg:top-[calc(var(--safe-area-inset-top)+5.5rem)]">
              <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
                <Search size={18} className="shrink-0 text-[var(--muted)]" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari surat / arti / nomor…"
                  className="w-full min-w-0 bg-transparent text-sm" aria-label="Cari surat" />
              </label>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:max-h-[62vh] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:pr-1">
                {filteredSurat.map((s) => (
                  <button key={s.nomor} onClick={() => void loadDetail(s.nomor)}
                    className={`flex shrink-0 items-center gap-3 rounded-3xl px-4 py-3 text-left lg:w-full ${s.nomor === selected ? "bg-[var(--green)] text-white" : "bg-[var(--surface)] text-[var(--ink)]"}`}>
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${s.nomor === selected ? "bg-white/15 text-[var(--gold-soft)]" : "bg-[var(--green-soft)] text-[var(--green)]"}`}>
                      {s.nomor}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-display block truncate text-base font-bold">{s.namaLatin}</span>
                      <span className={`block truncate text-xs ${s.nomor === selected ? "text-white/75" : "text-[var(--muted)]"}`}>
                        {s.arti} · {s.jumlahAyat} ayat · {s.tempatTurun}
                      </span>
                    </span>
                    <span className="font-arabic shrink-0 text-xl" dir="rtl" lang="ar">{s.nama}</span>
                  </button>
                ))}
                {!filteredSurat.length && (
                  <p className="rounded-3xl bg-[var(--surface)] px-5 py-6 text-sm text-[var(--muted)]">Tidak ada surat yang cocok.</p>
                )}
              </div>
            </div>

            <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3"
              aria-label={detail ? detail.namaLatin : "Detail surat"}>
              {detailLoading ? (
                <p className="py-10 text-center text-sm text-[var(--muted)]">Memuat surat…</p>
              ) : detailError || !detail ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">{detailError || "Surat belum termuat."}</p>
                  <button onClick={() => void loadDetail(selected)} className="mt-4 rounded-full bg-[var(--green)] px-5 py-2.5 text-sm font-bold text-white">
                    Coba lagi
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-5">
                    <div className="min-w-0">
                      <h2 className="font-display text-3xl font-bold text-[var(--green)] [overflow-wrap:anywhere]">
                        {detail.nomor}. {detail.namaLatin}
                      </h2>
                      <p className="mt-1 text-sm font-semibold text-[var(--muted)]">
                        {detail.arti} · {detail.jumlahAyat} ayat · {detail.tempatTurun}
                      </p>
                    </div>
                    <p className="font-arabic text-4xl leading-none text-[var(--green)]" dir="rtl" lang="ar">{detail.nama}</p>
                  </div>

                  {detail.deskripsi && (
                    <div className="mt-4">
                      <p className={`text-sm leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere] ${showDesc ? "" : "line-clamp-3"}`}>
                        {detail.deskripsi}
                      </p>
                      <button onClick={() => setShowDesc(!showDesc)} className="mt-1 text-sm font-bold text-[var(--green2)]">
                        {showDesc ? "Tutup keterangan surat" : "Baca keterangan surat"}
                      </button>
                    </div>
                  )}

                  <div className="mt-5 rounded-3xl bg-[var(--cream)] p-5">
                    <p className="flex items-center gap-2 font-bold text-[var(--green)]">
                      <Headphones size={18} className="text-[var(--gold)]" /> Murotal full surat
                    </p>
                    <label className={`${labelCls} mt-4`}>Qari</label>
                    <select className={inputCls} value={qari} onChange={(e) => { setQari(e.target.value); stopAudio(); }}
                      aria-label="Pilih qari murotal">
                      {Object.entries(QARI).map(([k, name]) => (
                        <option key={k} value={k}>{name}</option>
                      ))}
                    </select>
                    {fullAudio ? (
                      <audio
                        key={fullAudio}
                        controls
                        preload="none"
                        src={fullAudio}
                        className="mt-4 w-full"
                        aria-label={`Murotal ${detail.namaLatin} oleh ${QARI[qari] ?? "qari"}`}
                        onError={() => setAudioMsg("Murotal tidak dapat diputar di sini. Buka sumbernya di EQuran.id.")}
                      />
                    ) : (
                      <p className="mt-3 text-sm text-[var(--muted)]">Audio full surat ini belum tersedia.</p>
                    )}
                    <p className="mt-2 text-xs text-[var(--muted)]">Audio murotal dari EQuran.id. Tiap ayat di bawah juga bisa diputar sendiri-sendiri.</p>
                  </div>
                  {audioMsg && (
                    <p className="mt-4 rounded-2xl bg-[var(--gold-soft)]/50 px-4 py-3 text-sm font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">
                      {audioMsg}{" "}
                      <a href="https://equran.id" target="_blank" rel="noopener" className="font-bold text-[var(--green)]">
                        EQuran.id - Al Quran Digital Bahasa Indonesia
                      </a>
                    </p>
                  )}

                  <ol className="divide-y divide-[var(--line)]/70">
                    {detail.ayat.map((a) => {
                      const key = `${detail.nomor}-${a.nomor}`;
                      const tafsirAyat = tafsir.find((t) => t.ayat === a.nomor);
                      return (
                        <li key={a.nomor} className="py-5">
                          <p className="font-arabic text-right text-[1.7rem] leading-[2.2]" dir="rtl" lang="ar">
                            {a.arab} <span className="text-[var(--gold)]">﴿{a.nomor}﴾</span>
                          </p>
                          {a.latin && <p className="mt-2 text-sm italic leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere]">{a.latin}</p>}
                          <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">
                            <span className="mr-2 font-bold text-[var(--gold)]">{a.nomor}.</span>{a.indonesia}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button onClick={() => toggleAyatAudio(a.nomor, a.audio)}
                              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold ${playingKey === key ? "bg-[var(--green)] text-white" : "bg-[var(--green-soft)] text-[var(--green)]"}`}>
                              {playingKey === key ? <Pause size={15} /> : <Play size={15} />}
                              {playingKey === key ? "Jeda" : "Putar ayat"}
                            </button>
                            <button onClick={() => void toggleTafsir(a.nomor)}
                              className="flex items-center gap-1.5 rounded-full bg-[var(--cream)] px-4 py-2 text-sm font-bold text-[var(--green)]">
                              <BookOpen size={15} /> Tafsir
                              <ChevronRight size={15} className={`transition ${openTafsir === a.nomor ? "rotate-90" : ""}`} />
                            </button>
                          </div>
                          {openTafsir === a.nomor && (
                            <div className="mt-3 rounded-3xl bg-[var(--cream)] px-5 py-4">
                              {tafsirLoading ? (
                                <p className="text-sm text-[var(--muted)]">Memuat tafsir…</p>
                              ) : tafsirAyat ? (
                                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">{tafsirAyat.teks}</p>
                              ) : (
                                <p className="text-sm text-[var(--muted)]">Tafsir ayat ini belum tersedia.</p>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>

                  <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-5">
                    {detail.sebelumnya ? (
                      <button onClick={() => void loadDetail(detail.sebelumnya!)}
                        className="flex items-center gap-1.5 rounded-full bg-[var(--cream)] px-4 py-2.5 text-sm font-bold text-[var(--green)]">
                        <ArrowLeft size={15} /> Surat sebelumnya
                      </button>
                    ) : <span />}
                    {detail.selanjutnya && (
                      <button onClick={() => void loadDetail(detail.selanjutnya!)}
                        className="flex items-center gap-1.5 rounded-full bg-[var(--green)] px-4 py-2.5 text-sm font-bold text-white">
                        Surat selanjutnya <ChevronRight size={15} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )
      ) : (
        <div className="mt-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-3 sm:col-span-2">
              <Search size={18} className="shrink-0 text-[var(--muted)]" />
              <input value={doaQ} onChange={(e) => { setDoaQ(e.target.value); setDoaLimit(24); }}
                placeholder="Cari doa, misalnya: tidur, rezeki, orang tua…"
                className="w-full min-w-0 bg-transparent text-sm" aria-label="Cari doa" />
            </label>
            <select className={`${inputCls} !rounded-full`} value={grup}
              onChange={(e) => { setGrup(e.target.value); setDoaLimit(24); }} aria-label="Filter grup doa">
              <option value="">Semua grup doa</option>
              {grups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>

          {doaLoading && !doaList.length ? (
            <p className="mt-6 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--muted)]">
              Memuat doa lengkap dari EQuran.id…
            </p>
          ) : !doaList.length ? (
            <>
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-3xl border border-[var(--gold)] bg-[var(--gold-soft)]/40 px-5 py-4 text-sm text-[var(--ink)]">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {doaError || "API Doa EQuran.id belum terjangkau."} Sementara ini ditampilkan doa pilihan yang tersimpan di aplikasi.
                </span>
                <button onClick={() => void loadDoa()} className="flex items-center gap-1.5 rounded-full bg-[var(--green)] px-4 py-2 font-bold text-white">
                  <RefreshCw size={15} /> Coba lagi
                </button>
              </div>
              <div className="mt-5 grid items-start gap-3 sm:grid-cols-2">
                {DOAS.map((d, i) => (
                  <section key={d.title} className="rounded-[1.8rem] bg-[var(--surface)] p-6 shadow-sm">
                    <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpenDoa(openDoa === i ? null : i)}>
                      <span className="flex items-center gap-2.5 font-bold text-[var(--green)]">
                        <Heart size={18} className="text-[var(--gold)]" />{d.title}
                      </span>
                      <ChevronRight size={18} className={`shrink-0 text-[var(--muted)] transition ${openDoa === i ? "rotate-90" : ""}`} />
                    </button>
                    {openDoa === i && (
                      <div className="mt-4">
                        <p className="font-arabic text-right text-2xl leading-[2.1]" dir="rtl" lang="ar">{d.ar}</p>
                        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{d.id}</p>
                      </div>
                    )}
                  </section>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mt-4 text-sm font-semibold text-[var(--muted)]">
                {filteredDoa.length} doa{grup ? ` · grup ${grup}` : ""} dari API Doa EQuran.id
              </p>
              {filteredDoa.length ? (
                <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
                  {filteredDoa.slice(0, doaLimit).map((d) => (
                    <section key={d.id} className="rounded-[1.8rem] bg-[var(--surface)] p-6 shadow-sm">
                      <button className="flex w-full items-start justify-between gap-3 text-left"
                        onClick={() => setOpenDoaId(openDoaId === d.id ? "" : d.id)}>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2.5 font-bold text-[var(--green)] [overflow-wrap:anywhere]">
                            <Heart size={18} className="shrink-0 text-[var(--gold)]" />{d.nama}
                          </span>
                          {d.grup && <span className="mt-1 block pl-7 text-xs font-semibold text-[var(--muted)]">{d.grup}</span>}
                        </span>
                        <ChevronRight size={18} className={`mt-1 shrink-0 text-[var(--muted)] transition ${openDoaId === d.id ? "rotate-90" : ""}`} />
                      </button>
                      {openDoaId === d.id && (
                        <div className="mt-4">
                          {d.arab && <p className="font-arabic text-right text-2xl leading-[2.1]" dir="rtl" lang="ar">{d.arab}</p>}
                          {d.latin && <p className="mt-3 text-sm italic leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere]">{d.latin}</p>}
                          {d.arti && <p className="mt-2 text-sm leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">{d.arti}</p>}
                          {d.tentang && <p className="mt-3 text-xs leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere]">{d.tentang}</p>}
                          {d.tag.length > 0 && (
                            <p className="mt-3 flex flex-wrap gap-1.5">
                              {d.tag.map((t) => (
                                <span key={t} className="rounded-full bg-[var(--cream)] px-2.5 py-1 text-xs font-bold text-[var(--green)]">{t}</span>
                              ))}
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                  ))}
                </div>
              ) : (
                <p className="mt-5 rounded-3xl bg-[var(--surface)] px-6 py-8 text-center text-sm text-[var(--muted)]">
                  Tidak ada doa yang cocok dengan pencarian.
                </p>
              )}
              {filteredDoa.length > doaLimit && (
                <button onClick={() => setDoaLimit(doaLimit + 24)}
                  className="mx-auto mt-6 block rounded-full bg-[var(--green)] px-6 py-3 text-sm font-bold text-white">
                  Tampilkan doa berikutnya
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ================= SEBARAN MZ ================= */
function SebaranView({ majelis, loading, go, openMz }: {
  majelis: Majelis[]; loading: boolean; go: (v: View) => void; openMz: (id: number) => void;
}) {
  const [q, setQ] = useState("");
  const filtered = majelis.filter((m) =>
    `${m.name} ${m.region}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <h1 className="font-display text-[clamp(1.9rem,6vw,3.9rem)] font-bold text-[var(--green)]">Sebaran Majelis Zikir</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
        Majelis Zikir BKMZ Jakarta di bawah naungan Yayasan Abdul Khalik Fajduani, sebagaimana tercatat di
        bkmz.my.id. Setiap MZ yang sudah masuk dapat membuka mikroweb-nya sendiri di bawah.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {SEBARAN.map((s) => (
          <article key={s.place} className="rounded-[1.8rem] bg-[var(--surface)] p-6 shadow-sm">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--green-soft)] text-[var(--green)]">
              <MapPin size={20} />
            </span>
            <h2 className="font-display mt-3 text-xl font-bold leading-snug text-[var(--green)]">{s.place}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{s.note}</p>
          </article>
        ))}
        <button onClick={() => go("profil")} className="rounded-[1.8rem] bg-[var(--green)] p-6 text-left text-white shadow-sm">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-[var(--gold-soft)]"><Plus size={20} /></span>
          <span className="font-display mt-3 block text-xl font-bold">MZ Anda belum tampil?</span>
          <span className="mt-1.5 block text-sm leading-relaxed text-white/85">
            Masuk lalu buat mikroweb MZ Anda: profil, alamat, dan jadwal wiridnya tampil di sini.
          </span>
        </button>
      </div>

      <div className="mt-8"><TvMasjidCard /></div>
      <h2 className="font-display mt-10 text-2xl font-bold text-[var(--green)]">Mikroweb MZ</h2>
      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
        MZ yang terdaftar tampil sebagai layar seperti TV masjid: ketuk kartunya untuk
        melihat nama MZ, deskripsinya, jam dan hitung mundur shalat, jadwal wirid,
        info Jumat, serta running text-nya.
      </p>
      <label className="mt-4 flex max-w-md items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
        <Search size={18} className="shrink-0 text-[var(--muted)]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama MZ atau daerah…"
          className="w-full bg-transparent text-sm" aria-label="Cari Majelis Zikir" />
      </label>
      {loading ? (
        <p className="mt-6 text-sm text-[var(--muted)]">Memuat daftar MZ…</p>
      ) : filtered.length ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((m) => <MajelisCard key={m.id} m={m} onOpen={() => openMz(m.id)} />)}
        </div>
      ) : (
        <p className="mt-6 rounded-3xl bg-[var(--surface)] px-6 py-8 text-center text-sm text-[var(--muted)]">
          {majelis.length ? "Tidak ada MZ yang cocok dengan pencarian." : "Belum ada mikroweb MZ. Jadilah yang pertama membuatnya dari menu Profil MZ."}
        </p>
      )}
      <p className="mt-8 text-xs leading-relaxed text-[var(--muted)]">
        Sumber sebaran MZ:{" "}
        <a href="https://bkmz.my.id" target="_blank" rel="noopener" className="font-bold text-[var(--green2)]">
          BKMZ Jakarta - YAYASAN ABDUL KHALIK FAJDUANI
        </a>{" "}
        (bkmz.my.id).
      </p>
    </div>
  );
}

function MajelisCard({ m, onOpen }: { m: Majelis; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="rounded-[1.8rem] bg-[var(--surface)] p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <span className="flex items-start justify-between gap-2">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--gold-soft)] text-[var(--green)]"><MoonStar size={20} /></span>
        {m.mine && <span className="rounded-full bg-[var(--green)] px-2.5 py-1 text-[11px] font-bold text-white">MZ saya</span>}
      </span>
      <span className="font-display mt-3 block text-xl font-bold leading-snug text-[var(--green)] [overflow-wrap:anywhere]">{m.name}</span>
      <span className="mt-1 flex items-center gap-1 text-sm text-[var(--muted)]"><MapPin size={14} />{m.region}</span>
      <span className="mt-3 flex flex-wrap gap-1.5">
        {m.wiridDays.map((d) => (
          <span key={d} className="rounded-full bg-[var(--green-soft)] px-2.5 py-1 text-xs font-bold text-[var(--green)]">{d}</span>
        ))}
        {m.wiridTime && <span className="rounded-full bg-[var(--cream)] px-2.5 py-1 text-xs font-bold text-[var(--ink)]">{m.wiridTime}</span>}
      </span>
    </button>
  );
}

/* ================= MIKROWEB MZ — LAYAR SEPERTI TV MASJID =================
   MZ yang terdaftar menampilkan layarnya sendiri: nama MZ + alamat, jam besar,
   tanggal Masehi & Hijriyah, hitung mundur shalat berikutnya, strip jadwal
   Subuh–Isya lengkap jam iqomah, slide info bergantian (deskripsi MZ, wirid,
   info Jumat, kontak, agenda BKMZ), dan running text di bawah. */
function MzTvBoard({ m, go, remotePrayer, agenda }: {
  m: Majelis; go: (v: View) => void;
  remotePrayer: PrayerSchedule | null; agenda: Agenda[];
}) {
  const [now, setNow] = useState(new Date());
  const [slide, setSlide] = useState(0);
  const [tvMode, setTvMode] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const slides = [
    {
      title: "Profil MZ",
      body: m.description || "Profil majelis ini belum diisi pengurusnya.",
    },
    {
      title: "Jadwal Wirid",
      body: `Wirid ${m.wiridDays.join(", ") || "—"}${m.wiridTime ? ` · ${m.wiridTime}` : ""}. Jamaah dipersilakan hadir dan mengikuti wirid bersama.`,
    },
    {
      title: "Info Jumat",
      body: m.jumatInfo || "Khatib, imam, dan muadzin Jumat diumumkan pengurus MZ.",
    },
    {
      title: "Alamat & Kontak",
      body: [m.address, m.contact ? `Kontak pengurus: ${m.contact}` : ""].filter(Boolean).join("\n")
        || m.region,
    },
    ...(agenda.length
      ? [{
          title: agenda[0].kind === "itikaf" ? "Itikaf BKMZ" : "Pelatihan BKMZ",
          body: `${agenda[0].title}\n${agenda[0].date}${agenda[0].time ? ` · ${agenda[0].time}` : ""}${agenda[0].place ? ` · ${agenda[0].place}` : ""}`,
        }]
      : []),
  ];
  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % slides.length), 7000);
    return () => clearInterval(t);
  }, [slides.length]);

  const times = remotePrayer
    ? remotePrayer.times.filter((t) => t.name !== "Imsak")
    : prayerTimes(now).map((p) => ({ name: p.name, time: p.label }));
  const mainNames = ["Subuh", "Zuhur", "Asar", "Magrib", "Isya"];
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const next = times.find((t) => mainNames.includes(t.name) && minsOf(t.time) * 60 > nowSec)
    ?? times.find((t) => t.name === "Subuh") ?? times[0];
  const diffSec = next
    ? ((minsOf(next.time) * 60 - nowSec) % 86400 + 86400) % 86400
    : 0;
  const countdown = [Math.floor(diffSec / 3600), Math.floor((diffSec % 3600) / 60), diffSec % 60]
    .map((n) => String(n).padStart(2, "0")).join(":");
  const clock = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, "0")).join(".");
  const masehi = now.toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  let hijriyah = "";
  try {
    hijriyah = new Intl.DateTimeFormat("id-ID-u-ca-islamic", {
      day: "numeric", month: "long", year: "numeric",
    }).format(now);
  } catch { hijriyah = ""; }
  const running = m.runningText
    || `${m.name} · Wirid ${m.wiridDays.join(", ")}${m.wiridTime ? ` ${m.wiridTime}` : ""} · ${m.region}${m.contact ? ` · Kontak pengurus: ${m.contact}` : ""} · BKMZ Jakarta — Yayasan Abdul Khalik Fajduani`;
  const iqomah = m.iqomahMinutes ?? 10;
  const activeSlide = slides[Math.min(slide, slides.length - 1)];

  const board = (
    <section className="pattern overflow-hidden rounded-[2rem] bg-[var(--green)] text-white shadow-lg" aria-label={`Layar ${m.name}`}>
      <div className="flex flex-wrap items-start gap-4 p-5 pb-0 sm:p-7 sm:pb-0">
        <LogoMark light />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--gold-soft)]">
            Mikroweb Majelis Zikir · BKMZ Jakarta
          </p>
          <h1 className="font-display text-[clamp(1.7rem,6vw,3.2rem)] font-bold leading-tight [overflow-wrap:anywhere]">{m.name}</h1>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-white/90">
            <MapPin size={16} className="mt-0.5 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{m.address || m.region}</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {tvMode ? (
            <button onClick={() => setTvMode(false)}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-sm font-bold text-white">
              <X size={15} /> Keluar layar TV
            </button>
          ) : (
            <button onClick={() => setTvMode(true)}
              className="flex items-center gap-1.5 rounded-full bg-[var(--gold-soft)] px-4 py-2 text-sm font-bold text-[var(--green)]">
              <Tv size={15} /> Mode Layar TV
            </button>
          )}
          {m.mine && (
            <button onClick={() => go("profil")} className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold text-white">
              Ubah mikroweb saya
            </button>
          )}
        </div>
      </div>

      <div className="grid items-stretch gap-4 p-5 sm:p-7 lg:grid-cols-5">
        <div className="rounded-[1.6rem] bg-white/10 p-5 text-center lg:col-span-2">
          <p className="font-display text-[clamp(2.6rem,10vw,4.6rem)] font-bold leading-none tabular-nums">{clock}</p>
          <p className="mt-3 text-sm font-bold text-[var(--gold-soft)]">{masehi}</p>
          {hijriyah && <p className="text-sm text-white/85">{hijriyah}</p>}
          {next && (
            <p className="mx-auto mt-4 max-w-xs rounded-3xl bg-[var(--gold-soft)] px-4 py-3 text-[var(--green)]">
              <span className="block text-[11px] font-bold uppercase tracking-widest">
                {next.name} pukul {next.time} · lagi
              </span>
              <span className="font-display block text-3xl font-bold tabular-nums">{countdown}</span>
            </p>
          )}
          <p className="mt-3 text-xs text-white/70 [overflow-wrap:anywhere]">
            Jadwal: {remotePrayer ? remotePrayer.lokasi : "Depok · perkiraan — pilih kota di menu Jadwal"}
          </p>
        </div>

        <div className="flex flex-col rounded-[1.6rem] bg-[var(--surface)] p-5 text-[var(--ink)] sm:p-6 lg:col-span-3">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--gold)]">{activeSlide.title}</p>
          <p className="mt-2 flex-1 whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">
            {activeSlide.body}
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Pilih slide info">
            {slides.map((s, i) => (
              <button key={s.title} onClick={() => setSlide(i)} aria-label={`Slide ${s.title}`}
                aria-pressed={i === slide}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${i === slide ? "bg-[var(--green)] text-white" : "bg-[var(--cream)] text-[var(--green)]"}`}>
                {s.title}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 px-5 pb-5 sm:px-7 sm:pb-7">
        {times.map((t) => {
          const isNext = next?.name === t.name;
          return (
            <div key={t.name}
              className={`min-w-[6.2rem] flex-1 rounded-3xl px-3 py-3.5 text-center ${isNext ? "bg-[var(--gold-soft)] text-[var(--green)]" : "bg-white/10 text-white"}`}>
              <p className={`text-[11px] font-bold uppercase tracking-widest ${isNext ? "" : "text-[var(--gold-soft)]"}`}>{t.name}</p>
              <p className="font-display text-[clamp(1.35rem,5vw,2rem)] font-bold leading-tight tabular-nums">{t.time}</p>
              {mainNames.includes(t.name) && iqomah > 0 ? (
                <p className={`text-xs font-semibold ${isNext ? "" : "text-white/75"}`}>
                  Iqomah {fmtMins(minsOf(t.time) + iqomah)}
                </p>
              ) : (
                <p className={`text-xs ${isNext ? "" : "text-white/50"}`}>—</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="overflow-hidden bg-[var(--gold-soft)] py-2.5 text-[var(--green)]" aria-label="Info berjalan">
        <div className="marquee-track flex w-max">
          <span className="whitespace-nowrap pr-16 text-sm font-bold">{running}</span>
          <span className="whitespace-nowrap pr-16 text-sm font-bold" aria-hidden="true">{running}</span>
        </div>
      </div>
    </section>
  );

  return tvMode ? (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--green)] px-3 pb-6 pt-[max(1rem,var(--safe-area-inset-top))] sm:px-6">
      <div className="mx-auto flex min-h-full w-full max-w-7xl items-center">
        <div className="w-full">{board}</div>
      </div>
    </div>
  ) : board;
}

function Microweb({ m, back, go, remotePrayer, agenda }: {
  m: Majelis; back: () => void; go: (v: View) => void;
  remotePrayer: PrayerSchedule | null; agenda: Agenda[];
}) {
  return (
    <div>
      <button onClick={back} className="flex items-center gap-1.5 text-sm font-bold text-[var(--green2)]">
        <ArrowLeft size={17} /> Sebaran MZ
      </button>
      <div className="mt-4">
        <MzTvBoard m={m} go={go} remotePrayer={remotePrayer} agenda={agenda} />
      </div>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-5">
        <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3">
          <h2 className="font-display text-2xl font-bold text-[var(--green)]">Profil majelis</h2>
          <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">
            {m.description || "Profil majelis ini belum diisi pengurusnya."}
          </p>
          {m.address && (
            <p className="mt-5 flex gap-2 text-sm leading-relaxed text-[var(--muted)]">
              <Landmark size={17} className="mt-0.5 shrink-0 text-[var(--gold)]" />
              <span className="[overflow-wrap:anywhere]">{m.address}</span>
            </p>
          )}
          {m.contact && (
            <p className="mt-2 flex gap-2 text-sm text-[var(--muted)]">
              <User size={17} className="mt-0.5 shrink-0 text-[var(--gold)]" />
              <span className="[overflow-wrap:anywhere]">Kontak pengurus: {m.contact}</span>
            </p>
          )}
        </section>
        <section className="rounded-[2rem] bg-[var(--surface)] shadow-sm lg:col-span-2">
          <div className="relative flex justify-center">
            <div aria-hidden="true" className="arch-bg absolute left-1/2 top-3 h-40 w-40 -translate-x-1/2 rounded-full" />
            <img src={lenteraImg} alt="Lentera emas dan tasbih tanpa latar" className="popout floaty relative -mt-8 h-52 w-auto object-contain" />
          </div>
          <div className="p-6 pt-1">
            <h2 className="font-display text-xl font-bold text-[var(--green)]">Jadwal wirid</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">{m.wiridDays.length} kali seminggu{m.wiridTime ? ` · ${m.wiridTime}` : ""}</p>
            <ul className="mt-4 space-y-1.5">
              {DAYS.map((d) => {
                const active = m.wiridDays.includes(d);
                return (
                  <li key={d} className={`flex items-center justify-between rounded-2xl px-4 py-2.5 text-sm ${active ? "bg-[var(--green)] font-bold text-white" : "bg-[var(--cream)] text-[var(--muted)]"}`}>
                    {d}
                    {active ? <span className="flex items-center gap-1"><Check size={15} />{m.wiridTime || "Wirid"}</span> : <span>—</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ================= JADWAL ================= */
function PrayerPanel(props: {
  prayers: ReturnType<typeof prayerTimes>; nextName: string;
  remotePrayer: PrayerSchedule | null;
  setRemotePrayer: (p: PrayerSchedule | null) => void;
}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  /* Satu percobaan dalam satu waktu; lokasi/kota yang sama yang sudah
     berhasil tidak diambil ulang. */
  const inFlight = useRef(false);
  const lastKey = useRef("");
  const schedule = props.remotePrayer;
  const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
  const nextRemote = schedule
    ? schedule.times.find((t) => !["Imsak", "Terbit", "Duha"].includes(t.name) && minsOf(t.time) > nowMins)
      ?? schedule.times.find((t) => t.name === "Subuh")
    : undefined;

  const search = async (cityArg?: string) => {
    const city = (cityArg ?? q).trim();
    if (city.length < 2) { setMsg("Ketik nama kota/kabupaten minimal 2 huruf."); return; }
    if (inFlight.current) return;
    const key = `city:${city.toLowerCase()}:${todayLocal()}`;
    if (lastKey.current === key && schedule) {
      setMsg(`Jadwal shalat ${schedule.lokasi} sudah aktif.`);
      return;
    }
    inFlight.current = true;
    setBusy("search"); setMsg("");
    try {
      const s = await client.getPrayerByCity({ city, date: todayLocal() });
      lastKey.current = key;
      props.setRemotePrayer(s);
      setMsg(`Jadwal shalat ${s.lokasi} aktif dan tampil juga di Beranda serta layar MZ.`);
    } catch (e) {
      setMsg(errMsg(e));
    } finally { inFlight.current = false; setBusy(""); }
  };

  const detect = () => {
    if (inFlight.current) return;
    /* Bingkai artefak Meta AI menolak GPS lewat Permissions-Policy.
       Memanggil geolocation dalam keadaan itu hanya menghasilkan error
       merah di konsol, jadi periksa dulu dan langsung ke pencarian kota. */
    if (!geolocationAllowedByFrame()) {
      setMsg("GPS diblokir oleh bingkai Meta AI tempat aplikasi ini berjalan (bukan error aplikasi), jadi deteksi lokasi otomatis tidak bisa dipakai di sini. Pilih kota cepat di bawah atau ketik nama kota/kabupaten Anda — jadwalnya diambil lewat server aplikasi.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setMsg("Perangkat ini tidak mendukung deteksi lokasi. Cari kota secara manual di bawah.");
      return;
    }
    inFlight.current = true;
    setBusy("detect"); setMsg("Mendeteksi lokasi Anda…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void (async () => {
          const { latitude: lat, longitude: lng } = pos.coords;
          const key = `geo:${lat.toFixed(2)},${lng.toFixed(2)}:${todayLocal()}`;
          if (lastKey.current === key && schedule) {
            setMsg("Jadwal shalat lokasi Anda sudah aktif.");
            inFlight.current = false;
            setBusy("");
            return;
          }
          try {
            const s = await client.getPrayerByCoords({ lat, lng, date: todayLocal() });
            lastKey.current = key;
            props.setRemotePrayer(s);
            setMsg("Lokasi terdeteksi. Jadwal shalat titik lokasi Anda aktif (metode Kemenag) dan tampil juga di Beranda serta layar MZ.");
          } catch (e) {
            setMsg(errMsg(e));
          } finally { inFlight.current = false; setBusy(""); }
        })();
      },
      () => {
        inFlight.current = false;
        setBusy("");
        setMsg("Izin lokasi tidak diberikan atau diblokir bingkai aplikasi. Pilih kota cepat di bawah atau cari kota secara manual.");
      },
      { timeout: 12000, maximumAge: 300000 },
    );
  };

  return (
    <div className="mt-6">
      <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:p-10">
        <h2 className="font-display text-2xl font-bold text-[var(--green)] lg:text-[2rem]">Jadwal shalat sesuai lokasi Anda</h2>
        <p className="mt-1.5 max-w-4xl text-sm leading-relaxed text-[var(--muted)] lg:text-base">
          Jadwal hari ini diambil lewat server aplikasi dari myQuran (cadangan Aladhan
          metode Kemenag), berdasarkan kota yang Anda cari atau titik GPS bila bingkai
          aplikasi mengizinkannya. Di dalam bingkai Meta AI, GPS biasanya diblokir
          (Permissions-Policy) — itu batasan bingkainya, bukan error aplikasi — jadi
          cara paling pasti di sini adalah memilih kota. Jadwal yang aktif juga tampil
          di Beranda dan di layar mikroweb MZ.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <button onClick={detect} disabled={busy !== ""}
            className="flex items-center justify-center gap-2 rounded-full bg-[var(--green)] px-6 py-3.5 text-sm font-bold text-white disabled:opacity-50 lg:px-8 lg:text-base">
            <LocateFixed size={17} /> {busy === "detect" ? "Mendeteksi…" : "Deteksi lokasi saya"}
          </button>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[var(--line)] bg-white/80 px-4 py-3">
            <Search size={18} className="shrink-0 text-[var(--muted)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void search(); }}
              placeholder="Atau cari kota/kabupaten, misalnya: Depok, Bekasi, Serang…"
              className="w-full min-w-0 bg-transparent text-sm" aria-label="Cari kota jadwal shalat" />
          </label>
          <button onClick={() => void search()} disabled={busy !== ""}
            className="rounded-full bg-[var(--gold-soft)] px-6 py-3.5 text-sm font-bold text-[var(--green)] disabled:opacity-50 lg:px-8 lg:text-base">
            {busy === "search" ? "Mencari…" : "Cari kota"}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Kota cepat:</span>
          {["Depok", "Jakarta", "Bogor", "Bekasi", "Tangerang", "Serang"].map((city) => (
            <button key={city} disabled={busy !== ""}
              onClick={() => { setQ(city); void search(city); }}
              className="rounded-full bg-[var(--cream)] px-4 py-2 text-sm font-bold text-[var(--green)] transition hover:bg-[var(--green-soft)] disabled:opacity-50">
              {city}
            </button>
          ))}
        </div>
        {msg && <p className="mt-4 rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-sm font-semibold text-[var(--green)] [overflow-wrap:anywhere]">{msg}</p>}
      </section>

      {schedule ? (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-5">
          <section className="pattern rounded-[2rem] bg-[var(--green)] p-6 text-white sm:p-8 lg:col-span-2">
            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--gold-soft)]">
              <MapPin size={16} /> <span className="[overflow-wrap:anywhere]">{schedule.lokasi}{schedule.daerah ? ` · ${schedule.daerah}` : ""}</span>
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold">Jadwal shalat hari ini</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              {schedule.tanggal || new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </p>
            {nextRemote && (
              <p className="mt-5 rounded-3xl bg-white/12 px-5 py-4">
                <span className="block text-xs font-bold uppercase tracking-widest text-[var(--gold-soft)]">Berikutnya</span>
                <span className="font-display block text-3xl font-bold">{nextRemote.name} · {nextRemote.time}</span>
              </p>
            )}
            <p className="mt-4 text-xs leading-relaxed text-white/75 lg:text-sm">
              Sumber: myQuran / Aladhan metode Kemenag, diambil lewat server aplikasi.
              MZ di daerah lain mengikuti waktu daerahnya masing-masing.
            </p>
          </section>
          <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3 lg:p-10">
            <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {schedule.times.map((t) => (
                <li key={t.name} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-3xl px-4 py-4 ${nextRemote?.name === t.name ? "bg-[var(--green-soft)] font-bold text-[var(--green)]" : "bg-[var(--cream)]"}`}>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-base">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${nextRemote?.name === t.name ? "bg-[var(--green)] text-[var(--gold-soft)]" : "bg-[var(--cream)] text-[var(--gold)]"}`}>
                      <Clock size={18} />
                    </span>
                    {t.name}
                    {nextRemote?.name === t.name && <span className="rounded-full bg-[var(--gold-soft)] px-2.5 py-0.5 text-[11px] font-bold uppercase">Berikutnya</span>}
                  </span>
                  <span className="font-display shrink-0 text-2xl font-bold tabular-nums">{t.time}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-5">
          <section className="pattern rounded-[2rem] bg-[var(--green)] p-6 text-white sm:p-8 lg:col-span-2">
            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--gold-soft)]"><MapPin size={16} /> Kota Depok · perkiraan</p>
            <h2 className="font-display mt-2 text-3xl font-bold">Jadwal shalat hari ini</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              {new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </p>
            <p className="mt-5 rounded-3xl bg-white/12 px-5 py-4">
              <span className="block text-xs font-bold uppercase tracking-widest text-[var(--gold-soft)]">Berikutnya</span>
              <span className="font-display block text-3xl font-bold">
                {props.nextName} · {props.prayers.find((p) => p.name === props.nextName)?.label}
              </span>
            </p>
            <p className="mt-4 text-xs leading-relaxed text-white/75">
              Ini waktu perkiraan Depok. Pilih kota cepat atau cari kota di atas untuk jadwal resmi daerah Anda.
            </p>
          </section>
          <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3 lg:p-10">
            <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {props.prayers.map((p) => (
                <li key={p.name} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-3xl px-4 py-4 ${p.name === props.nextName ? "bg-[var(--green-soft)] font-bold text-[var(--green)]" : "bg-[var(--cream)]"}`}>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-base">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${p.name === props.nextName ? "bg-[var(--green)] text-[var(--gold-soft)]" : "bg-[var(--cream)] text-[var(--gold)]"}`}>
                      <p.icon size={18} />
                    </span>
                    {p.name}
                    {p.name === props.nextName && <span className="rounded-full bg-[var(--gold-soft)] px-2.5 py-0.5 text-[11px] font-bold uppercase">Berikutnya</span>}
                  </span>
                  <span className="font-display shrink-0 text-2xl font-bold tabular-nums">{p.label}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
              Waktu perkiraan untuk wilayah Depok (sudut Subuh 20°, Isya 18°). Untuk kepastian, ikuti jadwal masjid setempat.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

function JadwalView(props: {
  initialTab: JadwalTab;
  majelis: Majelis[]; agenda: Agenda[]; setAgenda: (a: Agenda[]) => void; isOwner: boolean;
  prayers: ReturnType<typeof prayerTimes>; nextName: string;
  remotePrayer: PrayerSchedule | null;
  setRemotePrayer: (p: PrayerSchedule | null) => void;
  openMz: (id: number) => void;
}) {
  const [tab, setTab] = useState<JadwalTab>(props.initialTab);
  const tabs = [
    ["wirid", "Wirid MZ"], ["itikaf", "Itikaf"], ["pelatihan", "Pelatihan"], ["shalat", "Shalat"],
  ] as const;
  return (
    <div>
      <h1 className="font-display text-[clamp(1.9rem,6vw,3.9rem)] font-bold text-[var(--green)]">Jadwal</h1>
      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Pilih jadwal">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full px-5 py-2.5 text-sm font-bold ${tab === k ? "bg-[var(--green)] text-white" : "bg-[var(--surface)] text-[var(--green)]"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "wirid" && (
        <div className="mt-6">
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            Tiap MZ mempunyai hari wiridnya sendiri, ada yang sekali sampai tiga kali dalam seminggu.
            Ketuk nama MZ untuk membuka mikroweb-nya.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {DAYS.map((day) => {
              const list = props.majelis.filter((m) => m.wiridDays.includes(day));
              const isToday = DAYS[(new Date().getDay() + 6) % 7] === day;
              return (
                <section key={day} className={`rounded-[1.8rem] p-5 shadow-sm ${isToday ? "bg-[var(--green)] text-white" : "bg-[var(--surface)]"}`}>
                  <h2 className={`font-display text-xl font-bold ${isToday ? "text-[var(--gold-soft)]" : "text-[var(--green)]"}`}>
                    {day}{isToday ? " · hari ini" : ""}
                  </h2>
                  {list.length ? (
                    <ul className="mt-3 space-y-2">
                      {list.map((m) => (
                        <li key={m.id}>
                          <button onClick={() => props.openMz(m.id)}
                            className={`w-full rounded-2xl px-4 py-3 text-left ${isToday ? "bg-white/12" : "bg-[var(--cream)]"}`}>
                            <span className="block text-sm font-bold [overflow-wrap:anywhere]">{m.name}</span>
                            <span className={`block text-xs ${isToday ? "text-white/80" : "text-[var(--muted)]"}`}>
                              {m.region}{m.wiridTime ? ` · ${m.wiridTime}` : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={`mt-3 text-sm ${isToday ? "text-white/80" : "text-[var(--muted)]"}`}>Belum ada MZ terjadwal.</p>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {(tab === "itikaf" || tab === "pelatihan") && (
        <AgendaPanel kind={tab} agenda={props.agenda} setAgenda={props.setAgenda} isOwner={props.isOwner} />
      )}

      {tab === "shalat" && (
        <PrayerPanel prayers={props.prayers} nextName={props.nextName}
          remotePrayer={props.remotePrayer} setRemotePrayer={props.setRemotePrayer} />
      )}
    </div>
  );
}

function AgendaPanel({ kind, agenda, setAgenda, isOwner }: {
  kind: "itikaf" | "pelatihan"; agenda: Agenda[]; setAgenda: (a: Agenda[]) => void; isOwner: boolean;
}) {
  const list = agenda.filter((a) => a.kind === kind);
  const [form, setForm] = useState({ title: "", date: "", time: "", place: "", description: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const label = kind === "itikaf" ? "Itikaf" : "Pelatihan";

  const add = async () => {
    setBusy(true); setMsg("");
    try {
      const saved = await client.addAgenda({ kind, ...form });
      setAgenda([saved, ...agenda]);
      setForm({ title: "", date: "", time: "", place: "", description: "" });
      setMsg(`Jadwal ${label.toLowerCase()} tersimpan.`);
    } catch (e) { setMsg(errMsg(e)); }
    finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    try {
      await client.deleteAgenda({ id });
      setAgenda(agenda.filter((a) => a.id !== id));
    } catch (e) { setMsg(errMsg(e)); }
  };

  return (
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        {list.length ? list.map((a) => (
          <article key={a.id} className="rounded-[1.8rem] bg-[var(--surface)] p-6 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-2xl font-bold leading-snug text-[var(--green)] [overflow-wrap:anywhere]">{a.title}</h2>
              {isOwner && (
                <button aria-label={`Hapus ${a.title}`} onClick={() => void remove(a.id)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-50 text-red-700">
                  <Trash2 size={16} />
                </button>
              )}
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-[var(--ink)]">
              <span className="flex items-center gap-1.5"><CalendarDays size={15} className="text-[var(--gold)]" />{a.date}</span>
              {a.time && <span className="flex items-center gap-1.5"><Clock size={15} className="text-[var(--gold)]" />{a.time}</span>}
              {a.place && <span className="flex items-center gap-1.5"><MapPin size={15} className="text-[var(--gold)]" />{a.place}</span>}
            </p>
            {a.description && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)] [overflow-wrap:anywhere]">{a.description}</p>}
          </article>
        )) : (
          <div className="rounded-[2rem] bg-[var(--surface)] shadow-sm">
            <div className="relative flex justify-center">
              <div aria-hidden="true" className="arch-bg absolute left-1/2 top-4 h-44 w-44 -translate-x-1/2 rounded-full" />
              <img src={lenteraImg} alt="Lentera emas dan tasbih tanpa latar" className="popout floaty relative -mt-6 h-60 w-auto object-contain" />
            </div>
            <p className="px-6 pb-6 pt-1 text-sm leading-relaxed text-[var(--muted)]">
              Jadwal {label.toLowerCase()} berikutnya belum diumumkan. Pengumuman pengurus BKMZ akan tampil di sini.
            </p>
          </div>
        )}
        {msg && <p className="rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-sm font-semibold text-[var(--green)]">{msg}</p>}
      </div>

      {isOwner ? (
        <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm lg:col-span-2">
          <h2 className="font-display text-xl font-bold text-[var(--green)]">Tambah jadwal {label.toLowerCase()}</h2>
          <div className="mt-4 space-y-4">
            <div><label className={labelCls}>Judul</label>
              <input className={inputCls} value={form.title} maxLength={160} placeholder={kind === "itikaf" ? "Itikaf 10 malam terakhir" : "Pelatihan imam & muazin"}
                onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Tanggal</label>
                <input className={inputCls} value={form.date} maxLength={60} placeholder="21–31 Mar 2027"
                  onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div><label className={labelCls}>Waktu</label>
                <input className={inputCls} value={form.time} maxLength={60} placeholder="Ba'da Isya"
                  onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
            </div>
            <div><label className={labelCls}>Tempat</label>
              <input className={inputCls} value={form.place} maxLength={200} placeholder="Masjid / majelis penyelenggara"
                onChange={(e) => setForm({ ...form, place: e.target.value })} /></div>
            <div><label className={labelCls}>Keterangan</label>
              <textarea className={inputCls} rows={3} value={form.description} maxLength={800}
                onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <button disabled={busy || form.title.trim().length < 2 || !form.date.trim()} onClick={() => void add()}
              className="w-full rounded-full bg-[var(--green)] px-5 py-3.5 text-sm font-bold text-white disabled:opacity-40">
              {busy ? "Menyimpan…" : `Simpan jadwal ${label.toLowerCase()}`}
            </button>
          </div>
        </section>
      ) : (
        <aside className="rounded-[2rem] bg-[var(--gold-soft)]/50 p-6 lg:col-span-2">
          <ScrollText className="text-[var(--gold)]" size={26} />
          <h2 className="font-display mt-3 text-xl font-bold text-[var(--green)]">Diatur pengurus BKMZ</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink)]">
            Jadwal {label.toLowerCase()} ditetapkan dan diumumkan oleh pengurus BKMZ. Pengurus MZ dapat
            mengisi jadwal wirid majelisnya sendiri lewat menu Profil MZ.
          </p>
        </aside>
      )}
    </div>
  );
}

/* ================= PROFIL & MIKROWEB SAYA ================= */
function ProfilView({ session, majelis, setMajelis, openMz }: {
  session: Session; majelis: Majelis[]; setMajelis: (m: Majelis[]) => void; openMz: (id: number) => void;
}) {
  const mine = majelis.find((m) => m.mine) ?? null;
  const [form, setForm] = useState({
    name: "", region: "", address: "", wiridTime: "", description: "", contact: "",
    iqomahMinutes: 10, runningText: "", jumatInfo: "",
  });
  const [days, setDays] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loadedFor = useRef<number | null>(null);

  useEffect(() => {
    if (mine && loadedFor.current !== mine.id) {
      loadedFor.current = mine.id;
      setForm({
        name: mine.name, region: mine.region, address: mine.address,
        wiridTime: mine.wiridTime, description: mine.description, contact: mine.contact,
        iqomahMinutes: mine.iqomahMinutes ?? 10,
        runningText: mine.runningText ?? "", jumatInfo: mine.jumatInfo ?? "",
      });
      setDays(mine.wiridDays);
    }
  }, [mine]);

  const toggleDay = (d: string) => {
    setMsg("");
    if (days.includes(d)) setDays(days.filter((x) => x !== d));
    else if (days.length >= 3) setMsg("Wirid paling banyak 3 kali seminggu. Lepas satu hari dulu untuk mengganti.");
    else setDays([...days, d]);
  };

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      const saved = await client.saveMyMajelis({
        ...form,
        wiridDays: DAYS.filter((d) => days.includes(d)) as typeof DAYS[number][],
      });
      loadedFor.current = saved.id;
      setMajelis([...majelis.filter((m) => m.id !== saved.id), saved].sort((a, b) => a.region.localeCompare(b.region)));
      setMsg("Mikroweb MZ Anda tersimpan dan kini tampil di Sebaran MZ & Jadwal Wirid.");
    } catch (e) { setMsg(errMsg(e)); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await client.deleteMyMajelis();
      setMajelis(majelis.filter((m) => !m.mine));
      loadedFor.current = null;
      setForm({
        name: "", region: "", address: "", wiridTime: "", description: "", contact: "",
        iqomahMinutes: 10, runningText: "", jumatInfo: "",
      });
      setDays([]); setConfirmDelete(false);
      setMsg("Mikroweb MZ Anda sudah dihapus.");
    } catch (e) { setMsg(errMsg(e)); }
    finally { setBusy(false); }
  };

  const valid = form.name.trim().length >= 2 && form.region.trim().length >= 2 && days.length >= 1;

  return (
    <div>
      <h1 className="font-display text-[clamp(1.9rem,6vw,3.9rem)] font-bold text-[var(--green)]">Profil &amp; Mikroweb MZ</h1>

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-2">
          <section className="pattern rounded-[2rem] bg-[var(--green)] p-6 text-white sm:p-8">
            <LogoMark size="lg" light />
            <h2 className="font-display mt-3 text-2xl font-bold leading-snug">YAYASAN ABDUL KHALIK FAJDUANI — BKMZ Jakarta</h2>
            <p className="font-display mt-1 italic text-[var(--gold-soft)]">
              Membangun Generasi Bersyukur, Berilmu, dan Bermanfaat
            </p>
            <p className="mt-2 text-sm leading-relaxed text-white/90">
              BKMZ Jakarta menaungi Majelis Zikir di 7 wilayah, dengan platform pelatihan
              AFAS (Alafaizin Alssakirin): 20+ pelatihan dan 1000+ peserta, berlandaskan 7 Nilai Dasar Yayasan.
            </p>
            <p className="mt-4 flex gap-2 text-sm leading-relaxed text-white/90">
              <MapPin size={16} className="mt-0.5 shrink-0 text-[var(--gold-soft)]" />
              {ADDRESS}
            </p>
            <p className="mt-2 text-sm text-white/90">Telp +62 817-7542-7966 · bkmz.dki@gmail.com</p>
            <p className="mt-4 rounded-2xl bg-white/12 px-4 py-3 text-sm">
              {session.isOwner
                ? "Anda masuk sebagai pengelola BKMZ: Anda dapat mengubah 7 NDY serta jadwal itikaf & pelatihan."
                : session.signedIn
                  ? mine
                    ? "Anda sudah masuk dan mikroweb MZ Anda aktif."
                    : "Anda sudah masuk. Isi formulir di samping untuk membuka mikroweb MZ Anda."
                  : "Anda belum masuk. Masuk dengan akun Anda, lalu isi formulir untuk membuka mikroweb MZ di bawah naungan BKMZ."}
            </p>
            {mine && (
              <button onClick={() => openMz(mine.id)} className="mt-4 rounded-full bg-[var(--gold-soft)] px-5 py-2.5 text-sm font-bold text-[var(--green)]">
                Lihat mikroweb saya
              </button>
            )}
          </section>
          <div className="relative px-2">
            <div aria-hidden="true" className="arch-bg absolute inset-x-[18%] bottom-4 top-2 rounded-t-full" />
            <img src={mosqueImg} alt="Masjid hijau berkubah emas tanpa latar" className="popout relative mx-auto w-full object-contain" />
          </div>
          <OfficialSiteCard />
          <TvMasjidCard />
        </div>

        <section className="rounded-[2rem] bg-[var(--surface)] p-6 shadow-sm sm:p-8 lg:col-span-3">
          <h2 className="font-display text-2xl font-bold text-[var(--green)]">
            {mine ? "Ubah mikroweb MZ saya" : "Buat mikroweb MZ saya"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
            Satu akun untuk satu MZ. Isinya tampil untuk semua jamaah di Sebaran MZ dan Jadwal Wirid.
          </p>
          <div className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={labelCls}>Nama Majelis Zikir *</label>
                <input className={inputCls} value={form.name} maxLength={120} placeholder="MZ Darul Khalik"
                  onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label className={labelCls}>Daerah *</label>
                <input className={inputCls} value={form.region} maxLength={120} placeholder="Sawangan, Kota Depok"
                  onChange={(e) => setForm({ ...form, region: e.target.value })} /></div>
            </div>
            <div><label className={labelCls}>Alamat majelis</label>
              <input className={inputCls} value={form.address} maxLength={300} placeholder="Jalan, RT/RW, kelurahan, kecamatan"
                onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div>
              <span className={labelCls}>Hari wirid * (1–3 kali seminggu)</span>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => (
                  <button key={d} onClick={() => toggleDay(d)} aria-pressed={days.includes(d)}
                    className={`flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold ${days.includes(d) ? "bg-[var(--green)] text-white" : "bg-[var(--cream)] text-[var(--ink)]"}`}>
                    {days.includes(d) && <Check size={15} />}{d}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={labelCls}>Waktu wirid</label>
                <input className={inputCls} value={form.wiridTime} maxLength={60} placeholder="Ba'da Isya, 19.30"
                  onChange={(e) => setForm({ ...form, wiridTime: e.target.value })} /></div>
              <div><label className={labelCls}>Kontak pengurus</label>
                <input className={inputCls} value={form.contact} maxLength={120} placeholder="Nama & nomor yang boleh ditampilkan"
                  onChange={(e) => setForm({ ...form, contact: e.target.value })} /></div>
            </div>
            <div><label className={labelCls}>Profil singkat majelis (slide layar MZ)</label>
              <textarea className={inputCls} rows={4} value={form.description} maxLength={1000}
                placeholder="Sejarah singkat, kegiatan rutin, dan ajakan untuk jamaah…"
                onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="rounded-3xl bg-[var(--cream)] p-5">
              <p className="flex items-center gap-2 font-bold text-[var(--green)]">
                <Tv size={18} className="text-[var(--gold)]" /> Layout layar MZ (seperti TV masjid)
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                Isi di bawah tampil di layar mikroweb MZ Anda: jam iqomah di strip jadwal,
                panel info Jumat, dan teks berjalan di bagian bawah layar.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><label className={labelCls}>Jeda iqomah setelah adzan</label>
                  <select className={inputCls} value={form.iqomahMinutes}
                    onChange={(e) => setForm({ ...form, iqomahMinutes: Number(e.target.value) })}
                    aria-label="Jeda iqomah setelah adzan">
                    <option value={0}>Tanpa iqomah</option>
                    <option value={5}>5 menit</option>
                    <option value={10}>10 menit</option>
                    <option value={15}>15 menit</option>
                    <option value={20}>20 menit</option>
                  </select></div>
                <div><label className={labelCls}>Info Jumat (khatib / imam / muadzin)</label>
                  <textarea className={inputCls} rows={3} value={form.jumatInfo} maxLength={500}
                    placeholder={"Khatib: …\nImam: …\nMuadzin: …"}
                    onChange={(e) => setForm({ ...form, jumatInfo: e.target.value })} /></div>
              </div>
              <div className="mt-4"><label className={labelCls}>Running text (teks berjalan bawah layar)</label>
                <textarea className={inputCls} rows={2} value={form.runningText} maxLength={500}
                  placeholder="Kosongkan untuk teks otomatis dari nama MZ, jadwal wirid, dan kontak. Contoh: Infaq pembangunan… · Kajian Sabtu ba'da Subuh…"
                  onChange={(e) => setForm({ ...form, runningText: e.target.value })} /></div>
            </div>
            {msg && <p className="rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-sm font-semibold text-[var(--green)] [overflow-wrap:anywhere]">{msg}</p>}
            <button disabled={busy || !valid} onClick={() => void save()}
              className="w-full rounded-full bg-[var(--green)] px-5 py-4 text-base font-bold text-white shadow-md shadow-[var(--green)]/20 disabled:opacity-40">
              {busy ? "Menyimpan…" : mine ? "Simpan perubahan" : "Terbitkan mikroweb MZ"}
            </button>
            {!valid && <p className="text-center text-xs text-[var(--muted)]">Isi nama MZ, daerah, dan minimal satu hari wirid.</p>}
            {mine && !confirmDelete && (
              <button onClick={() => setConfirmDelete(true)} className="flex w-full items-center justify-center gap-2 rounded-full bg-red-50 px-5 py-3 text-sm font-bold text-red-700">
                <Trash2 size={16} /> Hapus mikroweb saya
              </button>
            )}
            {mine && confirmDelete && (
              <div className="flex flex-wrap items-center gap-2 rounded-3xl bg-red-50 p-4">
                <p className="min-w-0 flex-1 text-sm font-semibold text-red-800">Hapus mikroweb MZ Anda dari BKMZ?</p>
                <button disabled={busy} onClick={() => void remove()} className="rounded-full bg-red-700 px-4 py-2 text-sm font-bold text-white">Ya, hapus</button>
                <button onClick={() => setConfirmDelete(false)} className="flex items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-bold text-red-700"><X size={15} />Batal</button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
