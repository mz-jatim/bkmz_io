
export type Majelis = {
  id: number; name: string; region: string; address: string;
  wiridDays: string[]; wiridTime: string; description: string;
  contact: string; mine: boolean; updatedAt: string;
  /* Layout layar MZ seperti TV masjid */
  iqomahMinutes: number; runningText: string; jumatInfo: string;
};
export type Agenda = {
  id: number; kind: "itikaf" | "pelatihan"; title: string; date: string;
  time: string; place: string; description: string;
};
export type Ndy = { id: number; title: string; body: string };
export type Session = { signedIn: boolean; isOwner: boolean };

/* Konten Islami dari API EQuran.id (v2 + Doa) dan jadwal shalat diambil
   lewat server aplikasi. Browser TIDAK fetch langsung ke domain luar:
   di dalam bingkai artefak Meta AI panggilan seperti itu kena 403 dan
   mengotori konsol, sedangkan server aplikasi tidak dibatasi bingkai. */
export type SuratMeta = {
  nomor: number; nama: string; namaLatin: string; jumlahAyat: number;
  tempatTurun: string; arti: string;
};
export type Ayat = {
  nomor: number; arab: string; latin: string; indonesia: string;
  audio: Record<string, string>;
};
export type SuratDetail = SuratMeta & {
  deskripsi: string; audioFull: Record<string, string>; ayat: Ayat[];
  sebelumnya: number | null; selanjutnya: number | null;
};
export type TafsirItem = { ayat: number; teks: string };
export type Doa = {
  id: string; grup: string; nama: string; arab: string; latin: string;
  arti: string; tentang: string; tag: string[];
};
export type PrayerLocation = { id: string; lokasi: string };
export type PrayerSchedule = {
  id: string; lokasi: string; daerah: string; tanggal: string;
  times: { name: string; time: string }[];
};
