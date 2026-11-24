#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if ! bash scripts/prerequis.sh; then
 echo 'Installer les prérequis indiqués dans docs/INSTALLATION.md puis relancer.'; exit 1
fi
[[ ! -e .env ]] || { echo '.env existe : installation interrompue pour préserver la configuration.'; exit 1; }
python3 - <<'PY2'
import os,pathlib
p=pathlib.Path
home=p.home()
values={}
for key,label,default in [('CALIBRE_ROOT','Bibliothèque Calibre',home/'Calibre Library'),('VIDEO_ROOT','Vidéothèque',home/'Vidéos'),('EXPORT_ROOT','Exports',home/'Documents/Charly/Exports'),('CHARLY_DATA_DIR','Données SQLite',p.cwd()/'data')]:
 v=p(input(f'{label} [{default}] : ').strip() or default).expanduser().resolve()
 if key in ('EXPORT_ROOT','CHARLY_DATA_DIR'): v.mkdir(parents=True,exist_ok=True)
 if key=='CHARLY_DATA_DIR' and any(v.iterdir()): raise SystemExit('Dossier de données non vide : utiliser une installation vierge.')
 if key=='CALIBRE_ROOT' and not (v/'metadata.db').is_file(): print('Attention : bibliothèque Calibre non détectée ; vérifier avant synchronisation.')
 values[key]=str(v)
admin=input('Nom administrateur [Admin] : ').strip() or 'Admin'
if ',' in admin: raise SystemExit('Virgule interdite dans le nom')
values.update(CHARLY_ADMIN=admin,CHARLY_PROFILES=admin,PORT=input('Port [3030] : ').strip() or '3030')
if not values['PORT'].isdigit() or not 1<=int(values['PORT'])<=65535: raise SystemExit('Port invalide')
for v in values.values():
 if any(c in v for c in '\n\r"'): raise SystemExit('Valeur incompatible avec le fichier .env')
print('\n'.join(f'{k}={v}' for k,v in values.items()))
if input('Confirmer la configuration [o/N] : ').lower()!='o': raise SystemExit('Annulé')
with open('.env','x') as f:
 for k,v in values.items(): f.write(f'{k}="{v}"\n')
PY2
if [[ -f package-lock.json ]]; then npm ci; else npm install; fi
npm run init-db
bash scripts/operator.sh
echo 'Installation terminée. Lancer npm start dans ce dossier.'
