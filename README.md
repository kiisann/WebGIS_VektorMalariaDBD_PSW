# Atlas Vektor Pesawaran · IK-11

Gunakan Node.js 22.13 atau lebih baru. Ekstrak ZIP, buka terminal di folder AtlasVektor dan jalankan `npm start`. Buka http://localhost:8787. Server lokal mendengarkan pada 127.0.0.1. SQLite menyimpan perubahan dalam atlas.sqlite. Peta dasar membutuhkan akses internet.

Untuk hosting online di Vercel (dengan database Turso), ikuti [DEPLOY_VERCEL.md](DEPLOY_VERCEL.md).

## Demo

1. Pilih Eksplorasi → P4 → 2025. Negeri Katon berada di kelas tinggi dengan skor 62,02. Teluk Pandan berada di kelas sedang dengan skor 47,68.
2. Pilih Kelola Data → Tambah periode → Isi contoh simulasi → Simpan periode. Setiap pengguna yang dapat mengakses aplikasi dapat menambah, mengubah dan menghapus data.
3. Bandingkan P4 dan P5 untuk 2025 dan simulasi 2026. Coba ubah hujan dan periksa kembali setelah memuat ulang halaman. Hapus simulasi melalui Kelola Data.
4. Unduh PNG atau pilih Cetak / PDF untuk menyimpan layer tematik beserta legenda, skala dan metadata. Ekspor memakai vektor tanpa ubin peta dasar.

## Sumber P4 dan cara hitung

Batas 11 kecamatan di data/districts.json berasal dari kecamatan_analisis_final_v2.gpkg (EPSG:32748 ke EPSG:4326). data/qgis.json memuat luas_papar_ha, indikator acuan 2025, ch2021_mean sampai ch2025_mean, skor_2021 sampai skor_2025 serta kelas_prioritas. P4 mengikuti skor tersebut selama parameter periode dasar sesuai arsip dan data tidak ditandai simulasi. Kelas 2025 mengikuti atribut asli. Legenda QGIS menggunakan rendah <35, sedang 35–60, tinggi >60.

Untuk 2021–2024 rincian kontribusi merupakan rekonstruksi dengan indikator acuan 2025 dan hujan tahun terpilih. Nilai kasus tahunan pada dasbor dan P6 berasal dari rekap kelompok serta data/pembaruan.json. Data CTPS kabupaten hanya untuk konteks. Malaria 2021 serta CTPS kecamatan 2021–2023 yang kosong tetap kosong. Persentase zona P2 dari data/rings.json merupakan estimasi tersendiri berdasarkan geometri web.

Periode baru atau angka yang diedit menggunakan Min–Max, dengan bobot luas permukiman terpapar 500 m 30%, IR gabungan per 10.000 jiwa 25%, hujan 20%, kepadatan 15%, CTPS terbalik 10%. Rentang hujan dikunci ke 55 nilai QGIS (1.797,46 sampai 3.356,65 mm/tahun). Indikator lainnya memakai rentang 11 kecamatan. Jika hanya hujan arsip diedit atau hanya hujan dan luas paparan diisi, model memakai acuan 2025 untuk empat indikator selain hujan, dengan luas paparan sesuai isian. Pada data dinamis dengan CTPS tidak lengkap, uji sensitivitas menggunakan 0, 5 dan 10 poin. Simpan kembali seluruh nilai dasar untuk memulihkan skor arsip.

## Penyimpanan dan pengujian

Kolom CSV exposureHa memakai hektare. Unduh templat baru di Kelola Data. Jika memakai database versi lama, cadangkan atlas.sqlite saat server berhenti. Persentase paparan lama digantikan oleh hektare dari GeoPackage saat dibaca. Hujan awal diperbarui untuk data dasar yang masih memakai nilai bawaan. Untuk memulai dari data asli gunakan folder baru.

API /api/periods dan /api/periods/:year mendukung baca, tambah, ubah dan hapus. PUT dan DELETE memakai If-Match berisi nomor revisi terakhir. Server menggunakan SQLite lokal. Jalankan `npm run build` lalu `node test.mjs` untuk menguji data, skor, konflik revisi dan penyimpanan.
