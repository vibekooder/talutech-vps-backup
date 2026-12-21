# Talutech VPS varukoopia

Igaöine automaatne varukoopia serverist 185.80.131.227 (skript `etc/talutech-backup.sh`).

- `code/`, `etc/`: kood ja seadistused tavalisel kujul (ilma salasõnade, andmebaaside ja node_modules'ita).
- `encrypted/talutech-admin.db.age`: admini andmebaas (kliendid, projektid, arved), krüpteeritud.
- `encrypted/secrets.tgz.age`: .env failid ja võtmed, krüpteeritud.

Lahti krüpteerimine (vaja privaatvõtit, mida serveris ega siin repos pole):

    age -d -i talutech-varukoopia-votti.txt encrypted/talutech-admin.db.age > talutech.db
    age -d -i talutech-varukoopia-votti.txt encrypted/secrets.tgz.age | tar xz
