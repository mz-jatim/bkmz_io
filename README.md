# BKMZ Jakarta — Badan Kerjasama Majelis Zikir
Yayasan Abdul Khalik Fajduani. Web + PWA: beranda, Al-Qur'an (EQuran.id: teks, latin, terjemahan, tafsir, murotal), doa, sebaran & mikroweb MZ, mode layar MZ seperti TV masjid, jadwal wirid/itikaf/pelatihan, jadwal shalat deteksi lokasi GPS (myQuran/Aladhan metode Kemenag), 7 NDY.

## Hosting ke GitHub Pages (gratis)
1. Buat repository baru di github.com, misalnya `bkmz` (Public).
2. Upload SEMUA isi folder ini ke repository (tombol *uploading an existing file*, seret semua file & folder, termasuk folder `.github`).
   Atau lewat git: `git init && git add . && git commit -m "BKMZ" && git branch -M main && git remote add origin https://github.com/USERNAME/bkmz.git && git push -u origin main`
3. Di repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Tunggu tab **Actions** selesai (hijau). Web tayang di `https://USERNAME.github.io/bkmz/`.
Setiap push ke `main`, web otomatis ter-update.

## Domain sendiri (mis. app.bkmz.my.id)
Settings → Pages → Custom domain: isi `app.bkmz.my.id`, lalu di DNS domain buat record CNAME `app` → `USERNAME.github.io`. Centang Enforce HTTPS setelah aktif.

## Menjalankan lokal
`npm install` lalu `npm run dev`.

## Catatan data
GitHub Pages hanya hosting statis: data mikroweb MZ, agenda, dan suntingan NDY tersimpan di browser masing-masing (localStorage). Mode pengelola (tambah agenda, sunting NDY): buka web dengan tambahan `?admin=1`.
Untuk data bersama antar pengguna (MZ terdaftar tampil untuk semua), buat proyek gratis di supabase.com, jalankan `supabase/schema.sql` di SQL Editor, lalu hubungkan `src/client.ts` ke Supabase.
API Qur'an/doa/jadwal dipanggil langsung dari browser dan GPS deteksi lokasi berjalan normal di hosting sendiri.
