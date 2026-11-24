// Faux serveur : sert public/ et simule les API juste assez pour tester la navigation.
const http=require('http'),fs=require('fs'),path=require('path'),url=require('url');
const ROOT=require('path').join(__dirname,'..','..','public');
const log=[];
const books=[];
for(let i=1;i<=40;i++){books.push({id:i,title:(i%2?'Roman ':'Album ')+i,author:i%3?'Auteur A':'Auteur B',type:i%2?'livre':'bd',category:'tout public',series:i%5===0?'Serie X':'',series_index:'',read:i%4===0?1:0,rating:0,book_style:'',bd_style:'humour',formats:['epub']});}
const types={'.woff':'font/woff','.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
http.createServer((req,res)=>{
  const u=url.parse(req.url,true);
  if(u.pathname.startsWith('/api/')){
    const send=o=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(o));};
    log.push(req.method+' '+req.url);
    if(u.pathname==='/api/config')return send({profiles:['Admin','LecteurA','JeuneA','JeuneB'],adminProfile:'Admin',adminProfiles:['Admin','LecteurA'],categories:[],bookStyles:[]});
    if(u.pathname==='/api/books'){let it=books.filter(b=>(!u.query.type||b.type===u.query.type)&&(u.query.readFilter!=='unread'||!b.read)&&(!u.query.q||(b.title+b.author).toLowerCase().includes(u.query.q.toLowerCase())));return send({total:it.length,items:it.slice(0,+u.query.limit||250)});}
    if(u.pathname==='/api/profile-settings')return send({profiles:[]});
    if(u.pathname==='/api/ui-preferences')return send({preferences:{}});
    if(u.pathname==='/api/kindle/books')return send({connected:false});
    if(u.pathname==='/api/home')return send({ok:true,counts:{visible:books.length,unread:books.filter(b=>!b.read).length},rows:{continuer:[],conseils:[],envies:[],parceQue:[],nouveautes:books.slice(0,5).map(b=>({...b,coverUrl:''})),famille:[],hasard:[]}});
    if(u.pathname==='/api/discovery')return send({items:[{name:'Serie X',count:8,unread:6}]});
    if(u.pathname.startsWith('/api/reading/years'))return send({items:[],completedBooks:[]});
    return send({ok:true,items:[],events:[],profiles:['Admin','LecteurA','JeuneA','JeuneB'],adminProfiles:['Admin','LecteurA']});
  }
  if(u.pathname==='/__log'){res.end(JSON.stringify(log));return;}
  let f=path.join(ROOT,u.pathname==='/'?'index.html':u.pathname);
  if(!fs.existsSync(f)){res.statusCode=404;return res.end('nf');}
  res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));
}).listen(8099,()=>console.log('up'));
