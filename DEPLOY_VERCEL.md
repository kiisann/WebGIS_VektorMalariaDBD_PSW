# Panduan Hosting Atlas Vektor di Vercel

Proyek ini sudah disiapkan untuk Vercel:

| File | Fungsi |
| --- | --- |
| `vercel.json` | Folder `public/` disajikan sebagai situs statis, `/api/*` diarahkan ke fungsi serverless |
| `api/index.mjs` | Fungsi serverless yang menjalankan logika API (`src/api.mjs`) dengan database Turso |
| `package.json` | Menambahkan dependensi `@libsql/client` |
| `test-vercel.mjs` | Uji lokal untuk fungsi Vercel (`npm run test:vercel`) |

> **Kenapa perlu Turso?** Vercel tidak menyimpan file secara permanen, jadi `atlas.sqlite` tidak bisa dipakai di sana. Turso adalah layanan SQLite di cloud (ada paket gratis), jadi query SQL di proyek ini tetap bisa dipakai tanpa diubah.
> Kalau Turso belum diatur, aplikasi tetap bisa jalan memakai database sementara di `/tmp`. Tapi **perubahan data akan hilang** setiap kali fungsi dimulai ulang. Cara ini hanya cocok untuk demo.

---

## Langkah 1: Siapkan akun

1. Buat akun di https://github.com
2. Buat akun di https://vercel.com (login dengan GitHub)
3. Buat akun di https://turso.tech (opsional di sini, karena bisa juga dibuat lewat Vercel di Langkah 4)

## Langkah 2: Unggah proyek ke GitHub

Buka terminal **di dalam folder `AtlasVektor`**:

```powershell
cd C:\Users\acer\Downloads\AtlasVektor_IK11_QGIS\AtlasVektor
git init
git add .
git commit -m "Atlas Vektor siap deploy ke Vercel"
git branch -M main
git remote add origin https://github.com/<username>/atlas-vektor.git
git push -u origin main
```

> Buat dulu repositori kosong bernama `atlas-vektor` di GitHub (tombol **New repository**). Jangan centang "Add README".
> `.gitignore` sudah mengecualikan `node_modules/`, `dist/`, `atlas.sqlite`, dan file `.env`.

## Langkah 3: Impor proyek ke Vercel

1. Buka https://vercel.com/new
2. Pilih repositori `atlas-vektor`, lalu klik **Import**
3. Biarkan pengaturan seperti ini (semuanya sudah dibaca dari `vercel.json`):
   - **Framework Preset**: Other
   - **Root Directory**: `./`. Kalau repositori berisi folder induk, pilih folder yang berisi `vercel.json`.
4. Klik **Deploy**. Setelah selesai, situs bisa dibuka (database masih sementara).

## Langkah 4: Hubungkan database Turso

### Opsi A: Lewat Vercel Marketplace (paling mudah)
1. Di dashboard proyek Vercel, buka **Storage** (atau **Integrations**) lalu **Marketplace**, cari **Turso**, dan klik **Install / Create**
2. Buat database baru (misalnya `atlas-vektor`, region terdekat seperti Singapore) dan hubungkan ke proyek ini
3. Vercel akan otomatis menambahkan variabel `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN`

### Opsi B: Manual lewat dashboard Turso
1. Di https://app.turso.tech, buat database baru (misalnya `atlas-vektor`, region **Singapore**)
2. Salin **Database URL** (format `libsql://atlas-vektor-<user>.turso.io`)
3. Buat **token**: menu *Generate Token* (Read & Write)
4. Di Vercel, buka **Settings → Environment Variables** dan tambahkan:

   | Name | Value |
   | --- | --- |
   | `TURSO_DATABASE_URL` | `libsql://atlas-vektor-<user>.turso.io` |
   | `TURSO_AUTH_TOKEN` | token dari Turso |

   Centang Production, Preview, dan Development.

### Lalu redeploy
Buka **Deployments**, klik titik tiga pada deployment terakhir, lalu pilih **Redeploy**.

Tabel `atlas_period` dan `atlas_meta` beserta data awal 2021–2025 akan **dibuat otomatis** saat API pertama kali diakses.

## Langkah 5: Cek hasilnya

1. Buka `https://<nama-proyek>.vercel.app`
2. Buka **Eksplorasi → P4 → 2025**. Negeri Katon seharusnya tampil dengan skor 62,02.
3. Buka **Kelola Data → Tambah periode → Isi contoh simulasi → Simpan**
4. Muat ulang halaman setelah beberapa menit. Jika periode 2026 masih ada, database Turso sudah bekerja.
5. Hapus periode simulasi lewat **Kelola Data**

Cek cepat API: buka `https://<nama-proyek>.vercel.app/api/periods`. Hasilnya harus berupa JSON berisi 5 periode.

---

## Pembaruan berikutnya

Setiap `git push` ke branch `main` otomatis membuat Vercel deploy ulang:

```powershell
git add .
git commit -m "Pesan perubahan"
git push
```

## Menjalankan secara lokal

| Perintah | Keterangan |
| --- | --- |
| `npm start` | Server lokal Node.js + `atlas.sqlite` di http://localhost:8787 (seperti sebelumnya) |
| `npm test` | Uji server lokal |
| `npm run test:vercel` | Uji fungsi Vercel dengan database sementara |
| `npx vercel dev` | Menjalankan lingkungan seperti Vercel di lokal (perlu `npx vercel login` dan `npx vercel link`) |

## Pemecahan masalah

| Gejala | Penyebab / solusi |
| --- | --- |
| Muncul "Penyimpanan belum tersedia." | URL atau token Turso salah atau kedaluwarsa. Periksa Environment Variables, lalu Redeploy. Detail error ada di **Logs** proyek Vercel. |
| Data hilang setelah beberapa saat | `TURSO_DATABASE_URL` belum diatur, jadi masih memakai database sementara. Ikuti Langkah 4. |
| Peta dasar tidak muncul | Ubin CARTO diambil dari internet, jadi periksa koneksi. Layer tematik tetap tampil. |
| 404 pada `/api/...` | Pastikan `vercel.json` dan folder `api/` berada di Root Directory proyek Vercel. |
| Ingin memulai ulang dari data asli | Hapus database di Turso lalu buat lagi (atau hapus isi tabel `atlas_period` dan `atlas_meta`). |

> **Catatan keamanan:** sama seperti versi lokal, siapa pun yang membuka situs ini bisa menambah, mengubah, atau menghapus periode. Kalau situs akan dibagikan ke publik, pertimbangkan menambahkan proteksi, misalnya **Vercel Password Protection** atau login.
