const fs=require('node:fs'),path=require('node:path');
const {hashPassword}=require('../auth-gate');
const password=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');
if(password.length<12||password.length>1024) throw Error('Mot de passe : 12 à 1024 caractères');
const dir=process.env.CHARLY_DATA_DIR||path.join(__dirname,'../data');
fs.mkdirSync(dir,{recursive:true,mode:0o700});
fs.writeFileSync(path.join(dir,'operator.hash'),hashPassword(password)+'\n',{mode:0o600,flag:'wx'});
