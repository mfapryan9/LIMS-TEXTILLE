-- Aktor laboratorium: tidak ada jabatan Kepala Laboratorium.
-- Kepala Seksi Laboratorium (operasional) -> Kepala Urusan Laboratorium (hak akses sama)
UPDATE "roles" SET "code" = 'KAUR_LAB', "name" = 'Kepala Urusan Laboratorium' WHERE "code" = 'KASI_LAB';
UPDATE "users" SET "username" = 'kaur.lab' WHERE "username" = 'kasi.lab';
UPDATE "users" SET "name" = 'Kepala Urusan Laboratorium' WHERE "name" = 'Kepala Seksi Laboratorium';

-- Kepala Laboratorium -> Kepala Seksi Laboratorium (hak akses sama, tetapi tanpa intervensi urgent)
UPDATE "roles" SET "code" = 'KASI_LAB', "name" = 'Kepala Seksi Laboratorium', "canInterveneUrgent" = false WHERE "code" = 'KALAB';
UPDATE "users" SET "username" = 'kasi.lab' WHERE "username" = 'kalab';
UPDATE "users" SET "name" = 'Kepala Seksi Laboratorium' WHERE "name" = 'Kepala Laboratorium';
