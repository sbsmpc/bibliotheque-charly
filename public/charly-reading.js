/* Charly 7.9 — full-screen annual reading dashboard, integrated navigation. */
(()=>{'use strict';
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=String(txt);return n;};
const current=()=>localStorage.getItem('calibreProfile')||'Admin';
const readingEvent='charly:profile-changed';
const json=async(url,body)=>{const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:current(),...body})}:undefined);const j=await r.json().catch(()=>({error:'Réponse du serveur illisible'}));if(!r.ok||j.ok===false)throw Error((j.error||'Erreur du serveur')+' (HTTP '+r.status+')');return j;};
const query=(path,args)=>path+'?'+new URLSearchParams(args);
const dialog=el('dialog','cr-dialog');dialog.innerHTML=`<style>
.cr-parent-notice{padding:15px 18px;border-radius:15px;background:#fff4dc;color:#694818;border:1px solid #f3d7a0;font-weight:650;line-height:1.5}.cr-recipient-box{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#e6f5ed;border:1px solid #b7e0c8;border-radius:14px;padding:13px 16px}.cr-recipient-box small{color:#315c49}.cr-dialog{border:0;border-radius:18px;padding:0;width:min(1480px,98vw);max-height:96vh;color:var(--text,#222);background:var(--surface,#fff);box-shadow:0 20px 60px #0006}
.cr-dialog::backdrop{background:#0008}.cr-wrap{display:flex;flex-direction:column;max-height:96vh}.cr-top{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #8884}
.cr-top h2{margin:0;font-size:1.1rem}.cr-tabs{display:flex;gap:8px;flex-wrap:wrap;padding:12px 18px;border-bottom:1px solid #8884}.cr-tabs button,.cr-btn{padding:7px 12px;border-radius:10px;border:1px solid #8886;background:transparent;color:inherit;cursor:pointer;font:inherit}
.cr-tabs button[aria-current=true]{background:var(--accent,#3b6ef5);color:#fff}.cr-body{padding:14px 18px;overflow:auto;display:grid;gap:12px}.cr-item{display:grid;grid-template-columns:52px 1fr;gap:12px;border:1px solid #8884;border-radius:12px;padding:10px}
.cr-item img{width:52px;height:76px;object-fit:cover;border-radius:5px}.cr-item h3{margin:0 0 4px;font-size:1rem}.cr-item small{opacity:.75}.cr-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:8px;align-items:center}.cr-input{padding:8px 10px;border:1px solid #8886;border-radius:9px;color:inherit;background:transparent;max-width:100%;font:inherit}.cr-section{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.cr-hint{font-size:.88rem;opacity:.8}.cr-hero{padding:18px;border-radius:16px;background:linear-gradient(120deg,#244f53,#3b7168);color:white;display:grid;gap:12px}.cr-hero h3{font-size:1.4rem;margin:0}.cr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.cr-stat{border:1px solid #ffffff40;border-radius:12px;padding:10px;background:#ffffff15}.cr-stat strong{display:block;font-size:1.5rem}.cr-stat small{font-size:.78rem}.cr-progress{height:9px;border-radius:20px;background:#ffffff45;overflow:hidden}.cr-progress span{display:block;height:100%;background:#e5c98a;border-radius:20px}.cr-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:13px}.cr-book{border:1px solid #8884;border-radius:13px;padding:10px;display:flex;flex-direction:column;gap:6px;min-width:0}.cr-book img{width:100%;height:170px;object-fit:contain;background:#8881;border-radius:8px}.cr-book h4{font-size:.9rem;margin:0;line-height:1.35;overflow-wrap:anywhere}.cr-book small{font-size:.76rem;opacity:.8}.cr-section-title{margin:14px 0 0;font-size:1.15rem}.cr-section-note{margin:0;opacity:.8;font-size:.86rem}.cr-empty{border:1px dashed #8887;padding:20px;border-radius:12px;text-align:center}.cr-trigger{position:fixed;bottom:72px;right:16px;z-index:49;border:0;border-radius:30px;background:var(--accent,#3b6ef5);color:white;padding:10px 15px;box-shadow:0 5px 18px #0004;cursor:pointer;font:inherit;font-weight:600}

/* 7.8 visual identity — screenshot-inspired, responsive, without external dependencies */
.cr-dialog{--cr-ink:#14213a;--cr-muted:#63738a;--cr-blue:#142642;--cr-green:#1f9964;color:var(--cr-ink);background:#f6f9ff;overflow:hidden}
.cr-wrap{display:grid;grid-template-columns:246px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);height:min(94vh,960px);max-height:96vh}
.cr-top{grid-column:2;grid-row:1;background:linear-gradient(100deg,#f8fbff 65%,#e4f1fc);border-bottom:1px solid #e3eaf4;padding:18px 28px}
.cr-top h2{font-size:1.4rem;font-weight:800;color:#152544}.cr-top #cr-close{border-color:#d5dfec;background:white;color:#263b57}
.cr-tabs{grid-column:1;grid-row:1 / 3;display:flex;flex-direction:column;flex-wrap:nowrap;gap:8px;padding:24px 14px;background:linear-gradient(160deg,#0e203a,#203b62 72%,#15273f);color:#f3f7ff;border:0;overflow-y:auto}
.cr-tabs:before{content:'📚  Bibliothèque Charly';font-size:1.16rem;font-weight:800;line-height:1.5;padding:10px 8px 24px;border-bottom:1px solid #ffffff29;margin-bottom:10px}
.cr-tabs:after{content:'✦ Des histoires à partager';font-size:.85rem;opacity:.7;margin-top:auto;padding:24px 8px 8px}
.cr-tabs button{width:100%;text-align:left;padding:14px 12px;border:0;border-radius:10px;color:#edf3ff;background:transparent;font-weight:650}
.cr-tabs button[aria-current=true]{background:#ffffff25;color:white;box-shadow:inset 3px 0 #c0d8ff}
.cr-tabs button:hover{background:#ffffff18}
.cr-body{grid-column:2;grid-row:2;display:block;overflow-y:auto;padding:24px 28px 40px;background:#f7faff;color:#172942}
.cr-body>*{margin-bottom:18px}.cr-section{background:#fff;border:1px solid #e0e8f3;border-radius:14px;padding:12px 16px;box-shadow:0 2px 10px #1c35500a}
.cr-section strong{font-size:1.25rem;min-width:62px;text-align:center}.cr-section .cr-btn{background:#f2f6fc;border-color:#d5e0ee}
.cr-hero{background:transparent;color:#172942;padding:0;border-radius:0;gap:12px}
.cr-hero h3{font-size:1.65rem;letter-spacing:-.035em;color:#172942;margin:0 0 4px}
.cr-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.cr-stat{background:#e5f5ed;color:#1d684c;border:0;border-radius:20px;padding:20px 24px;box-shadow:0 2px 8px #10274409}
.cr-stat:nth-child(2){background:#e5f1ff;color:#255b99}.cr-stat:nth-child(3){background:#f0eaff;color:#6842a4}
.cr-stat strong{font-size:2rem;font-weight:850;line-height:1.15}.cr-stat small{font-size:.95rem;font-weight:650;opacity:1}
.cr-hero>.cr-hint{margin:0;font-size:.87rem;color:#66778f}
.cr-progress{height:11px;background:#d8e9df}.cr-progress span{background:linear-gradient(90deg,#2ba46d,#17875c)}
.cr-section-title{font-size:1.25rem;color:#152944;margin:28px 0 6px;font-weight:800}
.cr-section-note{color:#75849b;font-size:.86rem;margin:0 0 12px}
.cr-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(142px,1fr));gap:14px;background:white;border:1px solid #e3eaf5;border-radius:20px;padding:18px;box-shadow:0 3px 14px #1831510a}
.cr-book{border:0;border-radius:12px;padding:5px;gap:6px;background:transparent;transition:transform .15s ease;min-width:0}
.cr-book:hover{transform:translateY(-3px)}.cr-book img{height:190px;object-fit:cover;background:#e6ebf4;border-radius:9px;box-shadow:0 4px 10px #14253b2b}
.cr-book h4{font-size:.84rem;font-weight:750;color:#22344e;line-height:1.28}.cr-book small{color:#697a91;font-size:.77rem}
.cr-book .cr-btn{font-size:.72rem;padding:5px 8px;color:#506684;border-color:#dce5f0}
.cr-gallery-progress{grid-template-columns:repeat(auto-fit,minmax(245px,1fr))}
.cr-gallery-progress .cr-book{display:grid;grid-template-columns:82px 1fr;grid-template-rows:repeat(3,auto);align-content:center;column-gap:13px;background:#f9fbff;border:1px solid #e3eaf5;padding:12px}
.cr-gallery-progress .cr-book img{grid-row:1 / 5;width:82px;height:116px}.cr-gallery-progress .cr-book h4{font-size:.92rem}.cr-gallery-progress .cr-book small{align-self:start}
.cr-empty{background:white;border:1px dashed #b8c8da;color:#6b7b90}
.cr-input{background:white;border:1px solid #d6e1ee;color:#233a58}
.cr-item{background:white;border-color:#e1e9f3}.cr-trigger{background:#1e426d}
@media(max-width:760px){.cr-dialog{width:100vw;max-height:100dvh;border-radius:0}.cr-wrap{display:flex;height:100dvh;max-height:100dvh}.cr-top{order:0;padding:12px 16px}.cr-tabs{order:1;flex-direction:row;overflow-x:auto;flex-shrink:0;padding:9px 10px;gap:5px}.cr-tabs:before,.cr-tabs:after{display:none}.cr-tabs button{width:auto;white-space:nowrap;padding:9px}.cr-body{order:2;padding:16px}.cr-stats{gap:7px}.cr-stat{padding:12px 9px}.cr-stat strong{font-size:1.6rem}.cr-stat small{font-size:.73rem}.cr-gallery{grid-template-columns:repeat(2,minmax(0,1fr));padding:10px;gap:10px}.cr-book img{height:180px}.cr-gallery-progress{grid-template-columns:1fr}}

.cr-topbar{position:relative}.cr-profile-switch{border:1px solid #ffffff55;cursor:pointer;color:#fff;font:inherit;font-weight:700}.cr-profile-switch:hover,.cr-profile-switch[aria-expanded=true]{background:#ffffff35}.cr-profile-menu{position:absolute;right:8px;top:calc(100% + 8px);z-index:50;display:grid;grid-template-columns:repeat(2,minmax(110px,1fr));gap:6px;min-width:260px;padding:12px;border-radius:16px;background:white;box-shadow:0 14px 40px #101f3e55;border:1px solid #d8e3f1}.cr-profile-menu[hidden]{display:none}.cr-profile-menu button{color:#253d61;background:#f4f7fd;border-color:#e2e9f5}.cr-profile-menu button.selected{background:#dce9ff;color:#234b91;font-weight:800}.cr-heart-action{color:#a8325b!important;border-color:#f3bbce!important;background:#fff1f6!important}.cr-heart-action[aria-pressed=true]{background:#fce1eb!important;color:#a21d4c!important}
/* 7.9: real full-screen workspace, not a floating pop-up */
.cr-dialog{position:fixed!important;inset:0!important;margin:0!important;width:100vw!important;max-width:none!important;height:100dvh!important;max-height:100dvh!important;border-radius:0!important;box-shadow:none!important;z-index:99999!important}
.cr-dialog::backdrop{background:#0d1d33}
.cr-wrap{height:100dvh!important;max-height:100dvh!important;grid-template-columns:250px minmax(0,1fr)!important}
.cr-top{background:linear-gradient(110deg,#f7fbff 56%,#e1f0f4 78%,#d7e8fc)!important;padding:20px 30px!important;min-height:90px}
.cr-top h2{font-size:1.85rem!important;letter-spacing:-.035em}
.cr-tabs{background:linear-gradient(160deg,#101e34 0%,#1b3353 75%,#152640 100%)!important;padding:25px 15px!important}
.cr-tabs:before{content:'📚  Charly'!important}
.cr-tabs button{font-size:.96rem!important}
.cr-body{padding:28px 32px 54px!important;background:#f6f9fe!important}
.cr-hero{padding:0 0 10px!important}
.cr-hero h3{font-size:1.7rem!important}
.cr-stat{padding:22px!important;min-height:110px}
.cr-stat strong{font-size:2.4rem!important}
.cr-gallery{grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:19px!important;padding:22px!important}
.cr-book img{height:215px!important;object-fit:contain!important;background:#f0f3f8!important}
.cr-gallery-progress{grid-template-columns:repeat(auto-fill,minmax(270px,1fr))!important}
.cr-gallery-progress .cr-book img{height:124px!important;width:86px!important;object-fit:cover!important}
.cr-section-title{font-size:1.4rem!important}
.cr-trigger{display:none!important}
.cr-year-label{font-size:.8rem;color:#6d7f98;font-weight:750;letter-spacing:.08em;text-transform:uppercase}
.cr-year-controls{display:flex;align-items:center;justify-content:space-between;gap:15px;flex-wrap:wrap;background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important}
.cr-year-controls .cr-year-nav{display:flex;align-items:center;gap:12px}
.cr-year-controls .cr-year-nav strong{font-size:1.65rem;min-width:85px}
.cr-year-controls .cr-btn{border-radius:50%!important;width:42px;height:42px;padding:0!important;font-size:1.2rem}
.cr-progress-caption{font-weight:750;color:#285e4b}
.cr-book .cr-btn{border-radius:8px!important}
@media(max-width:760px){.cr-wrap{display:flex!important}.cr-top{min-height:auto;padding:13px!important}.cr-top h2{font-size:1.25rem!important}.cr-tabs{padding:8px!important}.cr-body{padding:14px!important}.cr-stat{padding:12px!important;min-height:80px}.cr-stat strong{font-size:1.5rem!important}.cr-gallery{grid-template-columns:repeat(2,minmax(0,1fr))!important;padding:10px!important}.cr-book img{height:170px!important}.cr-gallery-progress{grid-template-columns:1fr!important}}

/* v7.10 — playful, legible family dashboard */
.cr-dialog{font-family:system-ui,-apple-system,'Segoe UI',sans-serif!important}
.cr-top{background:linear-gradient(108deg,#fff 0%,#f4faff 55%,#e8f6f3 100%)!important;border-bottom:1px solid #e4edf4!important}
.cr-top h2{color:#1d304e!important;font-size:clamp(1.4rem,2vw,2.1rem)!important}
.cr-tabs{background:linear-gradient(170deg,#14223a,#1d3555 65%,#172943)!important}
.cr-tabs button{transition:background .15s,transform .15s;border-radius:12px!important}
.cr-tabs button:hover{transform:translateX(3px)}
.cr-body{background:linear-gradient(180deg,#f6faff,#fbfcff)!important}
.cr-welcome{display:flex;align-items:center;gap:12px;font-size:1.02rem;font-weight:750;color:#37516e;background:linear-gradient(95deg,#eaf6ff,#f5edff);padding:15px 19px;border-radius:17px;border:1px solid #dceaf8}
.cr-welcome-icon{font-size:1.6rem}
.cr-hero{gap:16px!important}
.cr-hero h3{font-size:1.55rem!important;color:#1a2d4b!important}
.cr-stats{gap:15px!important}
.cr-stat{display:flex!important;align-items:center!important;gap:16px!important;min-height:118px!important;border-radius:21px!important;padding:20px!important;box-shadow:0 6px 18px #203d5a0c!important}
.cr-stat:nth-child(1){background:linear-gradient(120deg,#e0f6e9,#eefaf4)!important;color:#1c7652!important}
.cr-stat:nth-child(2){background:linear-gradient(120deg,#e0efff,#eff7ff)!important;color:#2560a3!important}
.cr-stat:nth-child(3){background:linear-gradient(120deg,#eee4ff,#f8f2ff)!important;color:#734ab1!important}
.cr-stat-icon{display:grid;place-items:center;flex-shrink:0;width:66px;height:66px;border-radius:50%;background:#ffffff9c;font-size:2.25rem;box-shadow:inset 0 0 0 1px #ffffffb0}
.cr-stat-copy{display:flex;flex-direction:column;gap:2px;min-width:0}
.cr-stat strong{font-size:2.3rem!important;line-height:1!important;color:inherit!important}
.cr-stat-name{font-size:1.03rem;font-weight:800}
.cr-stat small{font-size:.76rem!important;opacity:.78!important;font-weight:500!important}
.cr-progress{height:14px!important;background:#d7e9dd!important;border-radius:99px!important}
.cr-progress span{background:linear-gradient(90deg,#30b57c,#168c62)!important}
.cr-progress-caption{font-size:.94rem!important;color:#376b58!important}
.cr-section-title{font-size:1.45rem!important;color:#213854!important;letter-spacing:-.02em}
.cr-gallery{border-radius:22px!important;border-color:#e4eaf3!important;box-shadow:0 8px 28px #263f6010!important}
.cr-book{border-radius:14px!important;overflow:hidden!important}
.cr-book img{border-radius:12px!important;box-shadow:0 5px 13px #15294329!important;transition:transform .2s ease}
.cr-book:hover img{transform:translateY(-3px)}
.cr-book h4{font-size:.91rem!important}
.cr-book-rating{color:#a86b08!important;font-weight:800!important}
.cr-book-finished{color:#25835b!important;font-weight:650!important}
.cr-gallery-progress .cr-book{background:linear-gradient(130deg,#f9fcff,#f0f6ff)!important;border:1px solid #e2ebf6!important;border-radius:15px!important;box-shadow:0 3px 9px #172a440c}
.cr-empty{background:#fffdf7!important;border:1px dashed #e2cba1!important;color:#786b55!important}
.cr-year-controls{background:#fff!important;border:1px solid #e5edf7!important;border-radius:15px!important}
@media(max-width:1050px){.cr-stat{gap:10px!important;padding:14px!important}.cr-stat-icon{width:48px;height:48px;font-size:1.7rem}.cr-stat strong{font-size:1.8rem!important}.cr-stat small{display:none}}
@media(max-width:760px){.cr-stat{flex-direction:column!important;text-align:center!important;gap:7px!important;min-height:105px!important;padding:10px 5px!important}.cr-stat-icon{width:40px;height:40px;font-size:1.45rem}.cr-stat strong{font-size:1.5rem!important}.cr-stat-name{font-size:.76rem}.cr-welcome{font-size:.85rem}}

/* Charly 7.11: compact series and family journals */
.cr-series-stack{background:linear-gradient(155deg,#eef4ff,#fff);border:1px solid #dce6f5;border-radius:18px;padding:10px;min-width:0;box-shadow:0 4px 12px #16375b12}
.cr-series-stack .cr-book{border:0;background:transparent;box-shadow:none!important;padding:4px}
.cr-series-name{font-size:.85rem;font-weight:800;color:#294b75;padding:4px 6px 8px}
.cr-series-nav{display:flex;justify-content:space-between;align-items:center;gap:5px;color:#375d85;font-weight:800;padding:5px}
.cr-series-nav .cr-btn{background:#dcecff!important;border:0!important;border-radius:9px!important;font-size:1.15rem!important;padding:5px 14px!important}
.cr-date-edit{font-size:.76rem!important;padding:5px 7px!important;background:#eaf7ef!important;color:#1a704c!important;border-color:#c6e5d2!important}
.cr-debate{border:1px solid #dbe7f4;border-radius:15px;padding:15px;background:#fff;display:grid;gap:9px;margin-bottom:12px}
.cr-debate p{white-space:pre-wrap;line-height:1.5;margin:0}
.cr-debate textarea{font:inherit}

/* v7.12 — editorial redesign, based on Charly concept screenshot */
.cr-dialog{font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif!important;--cr-navy:#0d1e36;--cr-ink:#10203b}
.cr-wrap{grid-template-columns:280px minmax(0,1fr)!important;grid-template-rows:168px minmax(0,1fr)!important}
.cr-top{display:block!important;padding:0!important;background:#fff!important;position:relative;overflow:hidden;border:0!important;min-height:168px!important}
.cr-topbar{height:47px;background:linear-gradient(100deg,#263e60,#40577b);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 28px;font-weight:700}
.cr-topmark{font-size:.9rem;letter-spacing:.02em}.cr-topmark small{font-size:.7rem;opacity:.8;font-weight:500}
.cr-topprofile{background:#ffffff20;border-radius:20px;padding:5px 13px;font-size:.84rem}
.cr-banner{height:121px;position:relative;padding:19px 28px;background:#f5faff url('/charly-landscape.svg') no-repeat right bottom;background-size:auto 121px;display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.cr-banner h2{font-size:2rem!important;line-height:1.25!important;margin:0!important;position:relative;z-index:1;color:#11223f!important;text-shadow:0 1px #fff}
.cr-banner #cr-close{z-index:1;background:#fff!important;color:#233f67!important;border:1px solid #d8e4f2!important;box-shadow:0 3px 10px #1e416017!important;font-weight:700}
.cr-tabs{background:#0d1e36 url('/charly-sidebar.svg') no-repeat center bottom!important;background-size:100% auto!important;padding:18px 14px!important;gap:6px!important;box-shadow:inset -1px 0 #ffffff16}
.cr-tabs:before{content:'📖  Bibliothèque Charly'!important;display:block;padding:12px 10px 22px!important;margin:0 0 13px!important;font-size:1.3rem!important;line-height:1.3!important;color:#fff}
.cr-tabs:after{display:none!important}
.cr-tabs button{font-size:.97rem!important;border-radius:11px!important;padding:13px 13px!important;transition:background .15s ease,transform .15s ease}
.cr-tabs button[aria-current=true]{background:#334b71!important;box-shadow:inset 3px 0 #a9c4f7!important}
.cr-tabs button:hover{background:#2c4161!important;transform:translateX(2px)}
.cr-sidebar-foot{margin-top:auto;margin-bottom:235px;padding:12px;color:#d9e8ff;font-size:.78rem;text-align:center;text-shadow:0 2px 4px #0d1e36}
.cr-body{background:linear-gradient(180deg,#f5f8ff,#fbfcff)!important;padding:21px 28px 50px!important}
.cr-body>*{margin-bottom:15px!important}
.cr-welcome{background:transparent!important;border:0!important;padding:0 2px!important;box-shadow:none!important;color:#586d8c!important;font-size:.92rem!important}
.cr-welcome-icon{font-size:1.15rem!important}
.cr-year-controls{padding:8px 14px!important;border:1px solid #e1e9f5!important;background:#fff!important;box-shadow:0 2px 12px #203b5d0a!important}
.cr-year-controls .cr-year-nav strong{font-size:1.4rem!important;color:#152b4d}
.cr-hero{background:transparent!important;padding:0!important;gap:13px!important}
.cr-hero h3{font-size:1.36rem!important;margin:0!important}
.cr-stats{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:13px!important}
.cr-stat{border-radius:21px!important;min-height:105px!important;padding:17px!important;box-shadow:0 3px 12px #2039550a!important}
.cr-stat-icon{width:63px!important;height:63px!important;font-size:2.05rem!important}
.cr-stat strong{font-size:2.2rem!important}
.cr-stat-name{font-size:.97rem!important}
.cr-progress{height:13px!important;background:#cbe6d6!important}
.cr-progress-caption{font-size:.85rem!important;margin:0!important;color:#387558!important;font-weight:700}
.cr-section-title{background:#fff!important;border:1px solid #e5ebf5!important;border-bottom:0!important;border-radius:19px 19px 0 0!important;padding:18px 19px 4px!important;margin:23px 0 0!important;font-size:1.31rem!important;box-shadow:0 3px 13px #223d5d09!important}
.cr-section-note{background:#fff!important;border-left:1px solid #e5ebf5!important;border-right:1px solid #e5ebf5!important;padding:0 19px 8px!important;margin:0!important;font-size:.81rem!important}
.cr-gallery{border-radius:0 0 19px 19px!important;border-top:0!important;padding:11px 19px 22px!important;grid-template-columns:repeat(auto-fill,minmax(137px,1fr))!important;gap:20px!important;box-shadow:0 7px 20px #223d5d0c!important}
.cr-book{align-items:stretch!important;text-align:center!important}
.cr-book img{height:198px!important;object-fit:cover!important;box-shadow:0 5px 14px #10223c2e!important;border-radius:9px!important}
.cr-book h4{font-size:.82rem!important;line-height:1.32!important;min-height:2.1em!important}
.cr-book small{font-size:.75rem!important}
.cr-book-rating{font-size:.94rem!important;color:#d68a09!important}
.cr-series-stack{background:linear-gradient(160deg,#edf5ff,#fff)!important;border-radius:14px!important}
.cr-series-stack .cr-book img{width:100%!important}
.cr-empty{border-radius:0 0 19px 19px!important}
.cr-input{border-radius:11px!important}
.cr-btn:focus-visible,.cr-tabs button:focus-visible{outline:3px solid #f7b94c!important;outline-offset:2px}
@media(max-width:1000px){.cr-wrap{grid-template-columns:220px minmax(0,1fr)!important}.cr-banner h2{font-size:1.5rem!important}.cr-stats{gap:8px!important}.cr-stat{padding:12px!important}.cr-stat-icon{width:45px!important;height:45px!important;font-size:1.6rem!important}}
@media(max-width:760px){.cr-wrap{display:flex!important}.cr-top{min-height:124px!important;flex-shrink:0}.cr-topbar{height:38px;padding:0 13px}.cr-banner{height:86px;padding:12px;background-size:auto 86px}.cr-banner h2{font-size:1.25rem!important}.cr-tabs{background:#0d1e36!important;padding:8px!important;gap:4px!important}.cr-sidebar-foot{display:none}.cr-body{padding:14px!important}.cr-stat{min-height:94px!important}.cr-stat-icon{width:38px!important;height:38px!important;font-size:1.35rem!important}.cr-stat-name{font-size:.75rem!important}.cr-stat strong{font-size:1.5rem!important}.cr-gallery{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:11px!important;padding:10px!important}.cr-book img{height:172px!important}}

/* v7.13 — espaces enfants : quatre livres par rangée et cartes chaleureuses */
.cr-gallery{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:15px!important}
.cr-gallery .cr-book,.cr-gallery .cr-series-stack{min-width:0}
.cr-child-intro{background:linear-gradient(115deg,#fff3dc,#f0eaff 72%,#e7f4ff);border:1px solid #f2e2cc;border-radius:23px;padding:23px 25px;box-shadow:0 8px 24px #1d345010;margin-bottom:18px}
.cr-child-intro h2{margin:0 0 7px;color:#1c3154;font-size:1.55rem}.cr-child-intro p{margin:0;color:#596c87;line-height:1.55}
.cr-feature-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px;margin:12px 0 25px}
.cr-feature-grid .cr-item{display:flex;flex-direction:column;background:#fff;border:1px solid #e0e9f5;border-radius:19px;box-shadow:0 6px 19px #1c345010;padding:12px;min-width:0}
.cr-feature-grid .cr-item img{width:100%;height:195px;object-fit:contain;background:#f3f7ff;border-radius:13px}
.cr-feature-grid .cr-item h3{font-size:.9rem;line-height:1.4;overflow-wrap:anywhere}.cr-feature-grid .cr-item .cr-actions{margin-top:auto}
.cr-feature-grid .cr-btn{background:#eaf1ff;border:1px solid #d4e2fc;color:#224e8e;font-weight:750}
.cr-feature-section{background:#fff;border:1px solid #e0e8f5;border-radius:23px;padding:19px 22px;margin-bottom:18px;box-shadow:0 7px 20px #223d5d0b}
.cr-feature-section:first-of-type{background:linear-gradient(125deg,#fff8e8,#f4edff);border-color:#f0dcb8}
.cr-feature-section>h3{margin:0 0 8px;color:#21385b;font-size:1.25rem}
.cr-debate-child{display:grid;grid-template-columns:100px 1fr;gap:17px;align-items:center;background:#fff;border:1px solid #e1eaf6;border-radius:20px;padding:14px;margin:12px 0;box-shadow:0 5px 15px #1a3a620b}
.cr-debate-child img{width:100px;height:135px;object-fit:contain;background:#f5f8ff;border-radius:12px}
.cr-debate-child h3{margin:0 0 7px;color:#1d3557}.cr-debate-child small{color:#647793}
.cr-stars{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:10px}
.cr-stars button{font-size:1.8rem;line-height:1;border:0;background:transparent;color:#c6cfdf;cursor:pointer;padding:3px}
.cr-stars button.chosen{color:#f5ad26}.cr-stars button:hover{color:#ec9515}
@media(max-width:900px){.cr-gallery,.cr-feature-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}}
@media(max-width:760px){.cr-gallery,.cr-feature-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.cr-feature-section{padding:13px}.cr-debate-child{grid-template-columns:76px 1fr}.cr-debate-child img{width:76px;height:110px}}

/* v7.17 — design vivant, plus proche de la maquette, sans changer les données */
.cr-body{background:linear-gradient(180deg,#f2f8ff 0%,#fffaf3 52%,#f7f5ff 100%)!important}
.cr-year-controls{background:linear-gradient(110deg,#e6f4ff,#f3ebff 55%,#fff0d7)!important;border:1px solid #d7e4f6!important;border-radius:24px!important;padding:20px 24px!important;box-shadow:0 9px 26px #28466b12!important;justify-content:space-between}
.cr-year-label{font-size:1.02rem!important;font-weight:850!important;color:#314a81!important;letter-spacing:.035em}
.cr-year-nav{display:flex!important;align-items:center!important;gap:14px!important;background:white!important;padding:8px 12px!important;border-radius:30px!important;box-shadow:0 3px 12px #1b3c6414!important}
.cr-year-nav strong{font-size:1.28rem!important;color:#203e70!important;min-width:66px!important}
.cr-year-nav button{background:#e7efff!important;color:#2c568e!important;border:0!important;border-radius:50%!important;width:35px!important;height:35px!important;font-weight:900!important}
.cr-child-intro{background:linear-gradient(105deg,#fff0d4 0%,#ffe7ec 35%,#e9e4ff 68%,#ddf3ff 100%)!important;border-color:#f4dcbf!important}
.cr-feature-section:nth-of-type(3n+1){background:linear-gradient(145deg,#fffefc,#e9f8f0)!important;border-color:#d6eee1!important}
.cr-feature-section:nth-of-type(3n+2){background:linear-gradient(145deg,#fff,#f0eaff)!important;border-color:#e4d9fa!important}
.cr-feature-section:nth-of-type(3n){background:linear-gradient(145deg,#fff,#e8f3ff)!important;border-color:#d7e8ff!important}
.cr-feature-grid .cr-item{background:#fff!important;box-shadow:0 7px 19px #1b3b6312!important}
.cr-feature-grid .cr-item:nth-child(4n+1){border-top:5px solid #f2b854!important}
.cr-feature-grid .cr-item:nth-child(4n+2){border-top:5px solid #74c9aa!important}
.cr-feature-grid .cr-item:nth-child(4n+3){border-top:5px solid #a899ec!important}
.cr-feature-grid .cr-item:nth-child(4n){border-top:5px solid #78b6ef!important}
.cr-debate-child{background:linear-gradient(110deg,#fffdf7,#f4f0ff)!important;border-color:#e5dff4!important;box-shadow:0 8px 24px #3b3b6814!important}
.cr-stars button{font-size:2.15rem!important;transition:transform .12s ease,color .12s ease}
.cr-stars button:hover{transform:scale(1.16)}.cr-stars button:disabled{opacity:.6;cursor:wait}
.cr-rating-feedback{display:block!important;margin-top:7px;color:#5e5485!important;font-weight:700!important}
.cr-gallery{background:linear-gradient(145deg,#fff,#fdfbff)!important;box-shadow:0 8px 25px #26436a10!important}
.cr-book{border-radius:15px!important}.cr-book img{box-shadow:0 6px 16px #2639592a!important}
@media(max-width:760px){.cr-year-controls{padding:12px!important;gap:8px!important}.cr-year-label{font-size:.8rem!important}.cr-year-nav{gap:5px!important}}
.cr-wishes-section{background:linear-gradient(125deg,#fff2f5,#fffaf1)!important;border:1px solid #f4d6df!important}.cr-parent-section{background:linear-gradient(125deg,#eaf3ff,#f3edff)!important;border:1px solid #d7def9!important}.cr-wishes-section h3,.cr-parent-section h3{font-size:1.35rem!important}.cr-wishes-section .cr-item,.cr-parent-section .cr-item{background:white!important;border-radius:15px!important}.cr-wishes-section .cr-btn{color:#a53461!important;border-color:#f2bdcd!important;background:#fff6f9!important}
</style><div class="cr-wrap"><div class="cr-top"><div class="cr-topbar"><span class="cr-topmark">📚 Bibliothèque Charly <small>v8.3</small></span><button type="button" class="cr-topprofile cr-profile-switch" id="cr-active-profile" aria-haspopup="true" aria-expanded="false" title="Changer de profil"></button><div class="cr-profile-menu" id="cr-profile-menu" hidden></div></div><div class="cr-banner"><h2>📖 Mon année de lecture</h2><button class="cr-btn" id="cr-close" aria-label="Fermer le tableau de bord">← Catalogue</button></div></div><div class="cr-tabs" id="cr-tabs"></div><div class="cr-body" id="cr-body"></div></div>`;
document.body.append(dialog);dialog.querySelector('#cr-close').textContent='← Retour au catalogue';dialog.querySelector('#cr-close').onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
const trigger=el('button','cr-trigger','📅 Mes années & découvertes');trigger.type='button';document.body.append(trigger);
const sideEntry=el('button','v3-nav cr-side-entry','📅  Mes années & découvertes');sideEntry.type='button';
const side=document.querySelector('.v3-sidebar');if(side){const video=side.querySelector('.video-nav-link');if(video)video.before(sideEntry);else side.append(sideEntry);}
let tab='year',year=new Date().getFullYear(),compare='',target='',recipient='';
const body=()=>dialog.querySelector('#cr-body');
const btn=(label,cb)=>{const b=el('button','cr-btn',label);b.type='button';b.onclick=cb;return b;};
const text=(msg)=>el('p','cr-hint',msg);
const profileMenu=dialog.querySelector('#cr-profile-menu');
const profileSwitch=dialog.querySelector('#cr-active-profile');
profileSwitch.onclick=async()=>{
  if(!profileMenu.hidden){profileMenu.hidden=true;profileSwitch.setAttribute('aria-expanded','false');return;}
  try{
    const c=await json('/api/config');const people=c.profiles||c.PROFILES||[];
    profileMenu.replaceChildren();
    for(const p of people){const b=btn(p+(p===current()?' ✓':''),()=>{
      profileMenu.hidden=true;profileSwitch.setAttribute('aria-expanded','false');
      if(p===current())return;
      const native=[...document.querySelectorAll('#profiles button')].find(x=>x.textContent.trim()===p||x.textContent.trim().startsWith(p+' ·'));
      if(native)native.click();else {localStorage.setItem('calibreProfile',p);window.dispatchEvent(new CustomEvent(readingEvent,{detail:{profile:p}}));}
    });b.classList.toggle('selected',p===current());profileMenu.append(b);}
    profileMenu.hidden=false;profileSwitch.setAttribute('aria-expanded','true');
  }catch(e){alert('Impossible de charger les profils : '+e.message);}
};
const profileOptions=async()=>{const c=await json('/api/config');const all=c.profiles||c.PROFILES||[];return Array.isArray(all)?all:[];};
function rowBook(b,actions){const row=el('div','cr-item');const img=el('img');img.loading='lazy';img.alt='';img.src='/cover/'+encodeURIComponent(b.id);const info=el('div');info.append(el('h3','',b.title),el('small','',[b.author,b.series].filter(Boolean).join(' · ')));if(b.reasons?.length)info.append(text('Pourquoi ? '+b.reasons.join(' · ')));if(b.reason)info.append(text(b.reason));if(actions){const a=el('div','cr-actions');actions(a,b);info.append(a);}row.append(img,info);return row;}
async function addToYear(b,p=target||current()){try{await json('/api/reading/years',{target:p,year,bookId:b.id});await render();if(p!==current())alert('✓ '+b.title+' ajouté à la liste '+year+' de '+p+'. Il apparaîtra dans ses Lectures guidées.');}catch(e){alert(e.message);}}
async function assignToProfile(b,people){
  const choices=people.filter(p=>p!==current());
  if(!choices.length)return alert('Aucun autre profil disponible.');
  const name=prompt('À quel profil attribuer « '+b.title+' » ?\nProfils : '+choices.join(', '),choices[0]);
  if(name===null)return;
  const chosen=choices.find(p=>p.toLocaleLowerCase('fr')===name.trim().toLocaleLowerCase('fr'));
  if(!chosen)return alert('Profil inconnu. Choisis exactement un nom de la liste.');
  try{await json('/api/reading/years',{target:chosen,year,bookId:b.id});alert('✓ Livre attribué à '+chosen+' pour '+year+'. Vérifie ses Lectures guidées.');}catch(e){alert(e.message);}
}
function tabs(){const nav=dialog.querySelector('#cr-tabs');nav.replaceChildren();const badge=dialog.querySelector('#cr-active-profile');if(badge)badge.textContent='👤 '+current()+' ▾';for(const [k,label] of [['year','📅 Mon année'],['recommend','✨ Lectures recommandées'],['compare','👥 Lectures croisées'],['family','👨‍👩‍👧‍👦 Lectures familiales'],['debates','💬 Soirées débats']]){const b=btn(label,()=>{tab=k;render();});b.setAttribute('aria-current',String(tab===k));nav.append(b);}const foot=el('div','cr-sidebar-foot');foot.textContent='✦ Chaque livre ouvre un monde';nav.append(foot);}
async function render(){tabs();const box=body();box.replaceChildren(text('Chargement…'));try{if(tab==='year')await renderYear(box);else if(tab==='recommend')await renderRecs(box);else if(tab==='compare')await renderCompare(box);else if(tab==='family')await renderFamily(box);else await renderDebates(box);}catch(e){box.replaceChildren(text('Impossible de charger : '+e.message));}}
async function renderYear(box){
  const c=await json('/api/config');const all=c.profiles||c.PROFILES||[];const admins=c.adminProfiles||[];const people=Array.isArray(all)?all:[current()];const isAdmin=admins.includes(current());
  if(!target||(!isAdmin&&target!==current())||!people.includes(target))target=current();
  const result=await json(query('/api/reading/years',{profile:target,year}));box.replaceChildren();
  const controls=el('div','cr-section cr-year-controls');const yrNav=el('div','cr-year-nav');yrNav.append(btn('‹',()=>{year--;render();}),el('strong','',year),btn('›',()=>{year++;render();}));controls.append(el('span','cr-year-label','PARCOURS DE LECTURE'),yrNav);
  if(isAdmin){const sel=el('select','cr-input');for(const p of people){const opt=el('option','',p);opt.value=p;sel.append(opt);}sel.value=target;sel.onchange=()=>{target=sel.value;render();};controls.append(el('span','', 'Profil :'),sel);}box.append(controls);
  const completed=result.completedBooks||[];
  const planned=result.items||[];
  const doneIds=new Set(completed.map(b=>String(b.id)));
  const pending=planned.filter(b=>!doneIds.has(String(b.id))&&b.status!=='lu');
  const toRead=pending;
  if(isAdmin){const notice=el('div','cr-parent-notice',target===current()?'⚠️ Tu consultes ta propre liste ('+current()+'). Les livres ajoutés ici ne seront pas visibles par les autres lecteurs. Choisis leur profil dans le sélecteur ci-dessus, ou utilise « Attribuer à un enfant » sur un livre existant.':'✓ Tu consultes la liste de '+target+'. Les livres ajoutés ici seront proposés dans ses Lectures guidées.');box.append(notice);}
  const hero=el('section','cr-hero');hero.append(el('h3','','📚 Mon année de lecture · '+year));
  const stats=el('div','cr-stats');for(const [icon,value,label,desc] of [['📗',completed.filter(b=>b.type!=='bd').length,'Romans lus','Tes histoires terminées'],['🎨',completed.filter(b=>b.type==='bd').length,'BD lues','Tes albums terminés'],['🔖',toRead.length,'À découvrir','Tes prochaines histoires']]){const cell=el('div','cr-stat');const symbol=el('span','cr-stat-icon',icon);const copy=el('div','cr-stat-copy');copy.append(el('strong','',value),el('span','cr-stat-name',label),el('small','',desc));cell.append(symbol,copy);stats.append(cell);}hero.append(stats);
  const total=completed.length+pending.length;
  if(total){const progress=el('div','cr-progress');const fill=el('span');fill.style.width=Math.round(100*completed.length/total)+'%';progress.append(fill);hero.append(progress,el('p','cr-progress-caption',`${completed.length} / ${total} livres · ${Math.round(100*completed.length/total)} % de progression annuelle`));}
  else hero.append(text('Commence ton année en ajoutant quelques livres à découvrir.'));
  const welcome=el('div','cr-welcome');welcome.append(el('span','cr-welcome-icon','✨'),el('div','',`Bienvenue dans l'année de lecture de ${target} !`));box.prepend(welcome);box.append(hero);
  function bookTile(b,mode){const card=el('article','cr-book');card.classList.add('cr-book-'+mode);const img=el('img');img.loading='lazy';img.alt='Couverture de '+b.title;img.src='/cover/'+encodeURIComponent(b.id);card.append(img,el('h4','',b.title));if(b.author)card.append(el('small','',b.author));if(mode==='done'){
    const date=b.finishedAt?new Date(b.finishedAt.replace(' ','T')):null;
    const when=date&&!Number.isNaN(date.getTime())?date.toLocaleDateString('fr-FR',{day:'numeric',month:'short'}):'Date non précisée';
    card.append(el('small','cr-book-finished',`✓ Terminé le ${when}`));const dateButton=btn('✎ Modifier la date',async()=>{const next=prompt('Date de fin de lecture (AAAA-MM-JJ)',String(b.finishedAt||'').slice(0,10)||new Date().toISOString().slice(0,10));if(!next)return;try{await json('/api/reading/completion-date',{target,bookId:b.id,date:next});render();}catch(e){alert(e.message);}});dateButton.classList.add('cr-date-edit');card.append(dateButton);if(b.rating)card.append(el('small','cr-book-rating',`⭐ ${b.rating}/5`));
  }else{card.append(el('small','',b.status==='en_cours'?'📖 Lecture en cours':'📌 Prévu'));card.append(btn('Retirer de '+year,async()=>{try{await json('/api/reading/years',{target,year,bookId:b.id,remove:true});render();}catch(e){alert(e.message);}}));if(isAdmin&&target===current())card.append(btn('🎁 Attribuer à un enfant',()=>assignToProfile(b,people)));}return card;}
  function gallery(title,description,books,mode){
    box.append(el('h3','cr-section-title',title),el('p','cr-section-note',description));
    if(!books.length){box.append(el('div','cr-empty','Aucun ouvrage dans cette section.'));return;}
    const groups=new Map();
    for(const b of books){const key=b.series?.trim()?'series:'+b.type+':'+b.series.trim().toLocaleLowerCase('fr'):'book:'+b.id;
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(b);}
    const grid=el('div','cr-gallery');
    for(const volumes of groups.values()){
      volumes.sort((a,b)=>(Number(a.seriesIndex)||0)-(Number(b.seriesIndex)||0));
      if(volumes.length===1){grid.append(bookTile(volumes[0],mode));continue;}
      let index=0;const wrap=el('div','cr-series-stack');const title=el('div','cr-series-name',volumes[0].series+' · '+volumes.length+' tomes');const slot=el('div');
      const nav=el('div','cr-series-nav');const prev=btn('‹',()=>{index=(index-1+volumes.length)%volumes.length;paint();});const count=el('span');const next=btn('›',()=>{index=(index+1)%volumes.length;paint();});nav.append(prev,count,next);
      function paint(){slot.replaceChildren(bookTile(volumes[index],mode));count.textContent=(index+1)+' / '+volumes.length;}
      wrap.append(title,slot,nav);paint();grid.append(wrap);
    }
    box.append(grid);
  }
  const novels=completed.filter(b=>b.type!=='bd'),comics=completed.filter(b=>b.type==='bd');
  gallery('🏅 Livres lus cette année ('+novels.length+')','Romans terminés pendant '+year+'.',novels,'done');
  gallery('🎨 Bandes dessinées lues cette année ('+comics.length+')','Albums et BD terminés pendant '+year+'.',comics,'done');
  gallery('✨ À lire cette année ('+toRead.length+')','Tes prochaines découvertes, romans et BD.',toRead,'pending');
  box.append(el('h3','cr-section-title','＋ Ajouter un livre à '+year));
  if(isAdmin){const info=el('div','cr-recipient-box');info.append(el('strong','','Destinataire du livre : '));const select=el('select','cr-input');for(const person of people){const opt=el('option','',person);opt.value=person;select.append(opt);}select.value=target;select.onchange=()=>{target=select.value;recipient=target;render();};info.append(select,el('small','',target===current()?'Attention : tu ajoutes à ta liste personnelle.':'Le livre apparaîtra dans les Lectures guidées de '+target+'.'));box.append(info);}

  const search=el('input','cr-input');search.placeholder='Rechercher un titre, un auteur ou une série…';search.setAttribute('aria-label','Chercher un ouvrage');box.append(search);
  const results=el('div');box.append(results);let token=0;
  search.oninput=async()=>{const n=++token;results.replaceChildren();if(search.value.trim().length<2)return;try{const r=await json(query('/api/reading/search',{profile:current(),target,q:search.value}));if(n!==token)return;for(const b of r.books)results.append(rowBook(b,(a)=>a.append(btn('＋ Ajouter',()=>addToYear(b,target)))));}catch(e){if(n===token)results.append(text(e.message));}};
}
function intro(box,title,description){const h=el('section','cr-child-intro');h.append(el('h2','',title),el('p','',description));box.append(h);}
function featureSection(box,title,books,actions,empty){const section=el('section','cr-feature-section');section.append(el('h3','',title));if(!books.length)section.append(text(empty||'Rien à afficher pour le moment.'));else{const grid=el('div','cr-feature-grid');for(const b of books)grid.append(rowBook(b,actions));section.append(grid);}box.append(section);}
async function renderRecs(box){
  const profile=current();
  const [r,plan]=await Promise.all([
    json(query('/api/reading/recommendations',{profile})),
    json(query('/api/reading/years',{profile,year}))
  ]);
  box.replaceChildren();
  intro(box,'✨ Lectures recommandées','Tes prochaines aventures : les lectures choisies pour toi par tes parents, puis des romans et des BD qui pourraient te plaire.');
  // Two distinct sources: voluntary hearts and administrator-assigned annual books.
  // The heart list is already persisted by CharlyFamily; do not turn a child's wish into a parental assignment.
  let serverWishes=[];
  try { const shelf=await json(query('/api/family/shelf',{profile}));serverWishes=Array.isArray(shelf.aLire)?shelf.aLire:[]; } catch {}
  const wishes=[...serverWishes].filter((b,i,all)=>b&&b.id!=null&&all.findIndex(x=>String(x.id)===String(b.id))===i);
  const completedIds=new Set((plan.items||[]).filter(b=>b.status==='lu').map(b=>String(b.id)));
  const wanted=wishes.filter(b=>!completedIds.has(String(b.id)));
  const guided=(plan.items||[]).filter(b=>b.guided&&b.status!=='lu');
  const wishesSection=el('section','cr-feature-section cr-wishes-section');
  wishesSection.append(el('h3','','❤️ Mes envies'),el('p','cr-section-note','Les histoires que tu as choisies toi-même avec le cœur ♡ dans le catalogue.'));
  if(!wanted.length)wishesSection.append(text('Tu n’as pas encore choisi de livre. Clique sur ♡ sur une couverture pour le retrouver ici.'));
  else {const grid=el('div','cr-feature-grid');for(const b of wanted)grid.append(rowBook(b,(a,book)=>{
    a.append(btn('♥ Retirer de mes envies',async()=>{
      try{await json('/api/family/queue',{bookId:book.id,queued:false});}catch(e){console.warn('Synchronisation des envies :',e);}
      window.dispatchEvent(new CustomEvent('charly:queue-changed',{detail:{profile}}));
      render();
    }));
  }));wishesSection.append(grid);}
  box.append(wishesSection);
  const parentSection=el('section','cr-feature-section cr-parent-section');
  parentSection.append(el('h3','','🎁 Conseillés par les parents'),el('p','cr-section-note','Les livres proposés par tes parents pour ton année de lecture.'));
  if(!guided.length)parentSection.append(text('Aucun livre proposé par tes parents pour '+year+' pour le moment.'));
  else {const grid=el('div','cr-feature-grid');for(const b of guided)grid.append(rowBook(b,(a,book)=>{
    a.append(text('💌 Proposé par '+(book.addedBy||'un parent')));
    a.append(btn('📅 Voir mon année',()=>{tab='year';render();}));
  }));parentSection.append(grid);}
  box.append(parentSection);
  const suggestions=r.recommendations||[];
  const comics=suggestions.filter(b=>b.type==='bd');
  const novels=suggestions.filter(b=>b.type!=='bd');
  const actions=(a,b)=>{
    // v8.0 : envies enregistrées sur le serveur (une seule liste, sur tous les appareils).
    const heart=btn('',async()=>{
      const has=heart.getAttribute('aria-pressed')==='true';
      try{await window.CharlyV8.save(b.id,{status:has?null:'envie'});}catch(e){alert(e.message);return;}
      heart.textContent=has?'♡ Mes envies':'♥ Dans mes envies';
      heart.setAttribute('aria-pressed',String(!has));
      heart.title=has?'Ajouter à Mes envies':'Retirer de Mes envies';
    });
    const selected=wishes.some(x=>String(x.id)===String(b.id));
    heart.classList.add('cr-heart-action');heart.textContent=selected?'♥ Dans mes envies':'♡ Mes envies';
    heart.setAttribute('aria-pressed',String(selected));heart.title=selected?'Retirer de Mes envies':'Ajouter à Mes envies';
    a.append(heart,btn('＋ Ajouter à mon année',()=>addToYear(b,profile)));
  };
  featureSection(box,'📖 Romans recommandés',novels,actions,'Pas encore de roman recommandé : note tes lectures pour affiner les suggestions.');
  featureSection(box,'🎨 Bandes dessinées recommandées',comics,actions,'Pas encore de bande dessinée recommandée.');
}

async function renderCompare(box){const c=await json('/api/config');const all=c.profiles||c.PROFILES||[];const others=(Array.isArray(all)?all:[]).filter(p=>p!==current());box.replaceChildren();intro(box,'👥 Lectures croisées','Découvre les histoires que vous aimez en commun et les coups de cœur des autres lecteurs de la famille.');if(!others.length)return box.append(text('Aucun autre profil disponible.'));if(!others.includes(compare))compare=others[0];const controls=el('div','cr-section');controls.append(el('span','','Comparer mes lectures avec'));const sel=el('select','cr-input');for(const p of others){const opt=el('option','',p);opt.value=p;sel.append(opt);}sel.value=compare;sel.onchange=()=>{compare=sel.value;render();};controls.append(sel);box.append(controls);
 const r=await json(query('/api/reading/compare',{profile:current(),other:compare}));const summary=el('p','cr-section-note',`💛 ${r.commonCount} livre(s) lu(s) en commun avec ${compare}`);box.append(summary);
 featureSection(box,'✨ Les coups de cœur de '+compare,r.suggestions,(a,b)=>a.append(btn('♡ Ajouter à mon année',()=>addToYear(b,current()))),'Pas de nouvelle suggestion pour le moment.');
 featureSection(box,'📚 Vos lectures communes',r.common,null,'Vous n’avez pas encore de livre lu en commun.');
}
async function searchPicker(box,action){
  const input=el('input','cr-input');input.placeholder='Rechercher un livre dans la bibliothèque…';box.append(input);
  const results=el('div');box.append(results);let seq=0;
  input.oninput=async()=>{const n=++seq;results.replaceChildren();if(input.value.trim().length<2)return;
    try{const r=await json(query('/api/reading/search',{profile:current(),target:current(),q:input.value}));if(n!==seq)return;
      for(const b of r.books)results.append(rowBook(b,(a)=>a.append(btn('Sélectionner',()=>action(b)))));
    }catch(e){if(n===seq)results.append(text(e.message));}};
}
async function renderFamily(box){
  const r=await json(query('/api/reading/family-aloud',{profile:current()}));box.replaceChildren();intro(box,'👨‍👩‍👧‍👦 Nos lectures en famille','Des histoires à partager à voix haute, des aventures à découvrir et des souvenirs à garder ensemble.');
  const config=await json('/api/config');const isAdmin=(config.adminProfiles||[]).includes(current());
  for(const [status,title] of [['a_lire','🌈 Nos prochaines histoires'],['lu','💚 Les histoires déjà partagées']]){
    featureSection(box,title,r.items.filter(b=>b.status===status),(a,b)=>{
      if(b.finishedAt)a.append(text('✓ Terminé le '+b.finishedAt));if(b.notes)a.append(text(b.notes));
      if(isAdmin){a.append(btn(status==='lu'?'Remettre à lire':'Marquer comme lu',async()=>{await json('/api/reading/family-aloud',{bookId:b.id,status:status==='lu'?'a_lire':'lu',date:new Date().toISOString().slice(0,10),notes:b.notes||''});render();}));
      a.append(btn('Retirer',async()=>{if(confirm('Retirer ce livre des lectures familiales ?')){await json('/api/reading/family-aloud',{bookId:b.id,remove:true});render();}}));}
    },status==='lu'?'Vos prochaines lectures partagées deviendront de beaux souvenirs.':'Choisissez ensemble votre prochaine aventure !');
  }
  if(isAdmin){box.append(el('h3','cr-section-title','＋ Ajouter une lecture familiale'));await searchPicker(box,async b=>{try{await json('/api/reading/family-aloud',{bookId:b.id,status:'a_lire'});render();}catch(e){alert(e.message);}});}
}
async function renderDebates(box){
  box.replaceChildren();const config=await json('/api/config');const isAdmin=(config.adminProfiles||[]).includes(current());
  intro(box,'💬 Nos soirées débats',isAdmin?'Les livres qui nous ont réunis et les souvenirs de nos discussions.':'Les histoires découvertes lors de nos soirées : donne ton avis avec les étoiles !');
  const r=await json(query('/api/reading/debates',{profile:current()}));
  if(!r.events.length)box.append(el('div','cr-empty','Aucune soirée débat enregistrée pour le moment.'));
  for(const e of r.events){
    if(!isAdmin){const item=el('article','cr-debate-child');const img=el('img');img.loading='lazy';img.alt='Couverture de '+e.title;img.src='/cover/'+encodeURIComponent(e.bookId);const info=el('div');info.append(el('h3','',e.title),el('small','',`📅 Soirée du ${e.event_date}`));const stars=el('div','cr-stars');stars.setAttribute('aria-label','Ma note pour cette soirée');for(let n=1;n<=5;n++){const star=btn('★',async()=>{if(star.disabled)return;const all=[...stars.querySelectorAll('button')];all.forEach(b=>b.disabled=true);try{await json('/api/reading/debates/rating',{id:e.id,rating:n});all.forEach((b,i)=>b.classList.toggle('chosen',i<n));const label=info.querySelector('.cr-rating-feedback');if(label)label.textContent='✓ Ta note : '+n+'/5';}catch(err){const label=info.querySelector('.cr-rating-feedback');if(label)label.textContent='Impossible d’enregistrer : '+err.message;console.error('Charly debate rating:',err);}finally{all.forEach(b=>b.disabled=false);}});star.classList.toggle('chosen',n<=e.myRating);star.title=n+' étoile'+(n>1?'s':'');star.setAttribute('aria-label',n+' étoile'+(n>1?'s':''));stars.append(star);}info.append(stars,el('small','cr-rating-feedback',e.myRating?'Ta note : '+e.myRating+'/5':'Choisis une note de 1 à 5 étoiles'));item.append(img,info);box.append(item);continue;}
    const item=el('article','cr-debate');item.append(el('strong','',e.event_date+' · '+(e.title||'Livre supprimé')),el('p','',e.notes||'Aucune note'));item.append(btn('Supprimer',async()=>{if(confirm('Supprimer cette soirée débat ?')){await json('/api/reading/debates',{id:e.id,remove:true});render();}}));box.append(item);
  }
  if(!isAdmin)return;
  box.append(el('h3','cr-section-title','＋ Archiver une soirée débat'));
  await searchPicker(box,b=>{const form=el('div','cr-debate');form.append(el('h3','',b.title));const date=el('input','cr-input');date.type='date';date.value=new Date().toISOString().slice(0,10);
    const notes=el('textarea','cr-input');notes.placeholder='Ce qui a été dit, les questions, les impressions…';notes.rows=5;notes.style.width='100%';
    form.append(date,notes,btn('Enregistrer la soirée',async()=>{try{await json('/api/reading/debates',{bookId:b.id,date:date.value,notes:notes.value});render();}catch(e){alert(e.message);}}));box.append(form);});
}
let pushedHash=false;
function openReading(opts={}){target=current();tab='year';if(!dialog.open){dialog.showModal();dialog.querySelector('#cr-body')?.scrollTo?.(0,0);}
  if(location.hash!=='#annee'&&opts.history!==false){history.pushState(null,'','#annee');pushedHash=true;}
  sideEntry.classList.add('active');render();}
dialog.addEventListener('close',()=>{sideEntry.classList.remove('active');profileMenu.hidden=true;
  if(location.hash==='#annee'){if(pushedHash){pushedHash=false;history.back();}else history.replaceState(null,'',location.pathname+location.search);}
  pushedHash=false;});
// Bouton Précédent du navigateur ou de la tablette : ferme le tableau de bord au lieu de quitter l'application.
window.addEventListener('hashchange',()=>{if(location.hash==='#annee'){if(!dialog.open)openReading({history:false});}else if(dialog.open)dialog.close();});
window.addEventListener(readingEvent,()=>{target=current();profileMenu.hidden=true;profileSwitch.setAttribute('aria-expanded','false');if(dialog.open)render();});
window.addEventListener('storage',e=>{if(e.key==='calibreProfile'){target=current();tab='year';if(dialog.open)render();}});
trigger.onclick=openReading;sideEntry.onclick=openReading;
// The annual reading workspace is now the landing page, with a clear return to the catalogue.
setTimeout(()=>{const h=location.hash.slice(1);if(!dialog.open&&(h===''||h==='annee'))openReading({history:h===''});},350);
})();
