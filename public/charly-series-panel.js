/* Charly — panneau d'une série et suggestions d'un livre (9.1, découpage de charly-app.js).
   install(ctx) reçoit les éléments et l'état de la page ; rien n'est global à part CharlySeriesPanel. */
(() => {
'use strict';
window.CharlySeriesPanel = {
  install(ctx) {
  const { els, state, api, escapeHtml, coverHtml, metaLine } = ctx;

  async function openSeriesPanel(seriesName) {
    if (!seriesName) return;

    els.suggestPanel.classList.add("open");
    els.suggestPanel.setAttribute("aria-hidden", "false");
    els.suggestIntro.textContent = `Chargement de la série “${seriesName}”…`;
    els.suggestBody.innerHTML = `<div class="suggest-empty">Chargement des ouvrages de la série…</div>`;

    try {
      const data = await api(`/api/series/${encodeURIComponent(seriesName)}/books?profile=${encodeURIComponent(state.profile)}`);
      const items = data.items || [];

      els.suggestIntro.textContent = `Série “${seriesName}”`;
      const readCount = items.filter(item => Number(item.read) === 1).length;

      if (!items.length) {
        els.suggestBody.innerHTML = `<div class="suggest-empty">Aucun ouvrage accessible dans cette série.</div>`;
        return;
      }

      const list = items.map(item => {
        const read = Number(item.read) === 1;
        const rating = Number(item.rating || 0);
        const stars = rating ? ` · ${"★".repeat(rating)}${"☆".repeat(5 - rating)}` : "";
        const index = item.series_index ? `#${escapeHtml(item.series_index)} · ` : "";
        return `
          <div class="suggest-item ${read ? "read" : "unread"}" data-book-id="${escapeHtml(item.id)}">
            ${coverHtml(item)}
            <div>
              <div class="suggest-title">${index}${escapeHtml(item.title)}</div>
              <div class="suggest-meta">${metaLine(item)}</div>
              <div class="read-pill ${read ? "done" : "todo"}">${read ? "✓ déjà lu" : "à lire"}${stars}</div>
            </div>
          </div>
        `;
      }).join("");

      els.suggestBody.innerHTML = `
        <div class="suggest-source">
          ${coverHtml(items[0])}
          <div>
            <div class="suggest-title">${escapeHtml(seriesName)}</div>
            <div class="series-count">${items.length} ouvrage${items.length > 1 ? "s" : ""} · ${readCount} lu${readCount > 1 ? "s" : ""}</div>
            <div class="suggest-meta">Classés par numéro de série</div>
          </div>
        </div>
        <div class="suggest-list">${list}</div>
      `;

      // Parcours des tomes : navigation séquentielle sans quitter le panneau.
      const nav=document.createElement('div');nav.className='charly-volume-nav';
      nav.innerHTML='<button type="button" class="secondary" data-dir="-1">← Tome précédent</button><span class="charly-volume-status"></span><button type="button" class="secondary" data-dir="1">Tome suivant →</button>';
      const listNode=els.suggestBody.querySelector('.suggest-list');
      listNode.parentNode.insertBefore(nav,listNode);
      let active=items.findIndex(item=>Number(item.read)!==1);if(active<0)active=0;
      const showVolume=()=>{
        nav.querySelector('.charly-volume-status').textContent=`Tome ${items[active].series_index||'?'} · ${active+1}/${items.length}`;
        nav.querySelector('[data-dir="-1"]').disabled=active===0;
        nav.querySelector('[data-dir="1"]').disabled=active===items.length-1;
        listNode.querySelectorAll('.suggest-item').forEach((el,i)=>el.classList.toggle('charly-volume-active',i===active));
        listNode.children[active]?.scrollIntoView({block:'nearest'});
      };
      nav.querySelectorAll('button').forEach(btn=>btn.addEventListener('click',()=>{active=Math.max(0,Math.min(items.length-1,active+Number(btn.dataset.dir)));showVolume();}));
      showVolume();
      // (v9.0.0-rc.3) Plus d'appel à loadSummary() ici : cette fonction n'existe que dans la fiche
      // d'un livre ; l'appeler depuis le panneau de série levait une erreur, affichée comme
      // « Impossible de charger cette série » (défaut présent depuis la v8.4).
      els.suggestBody.querySelectorAll(".suggest-item").forEach(node => {
        node.addEventListener("click", () => {
          const id = node.dataset.bookId;
          const next = items.find(item => item.id === id);
          if (next) openSuggestions(next);
        });
      });
    } catch (err) {
      console.error(err);
      els.suggestBody.innerHTML = `<div class="suggest-empty">Impossible de charger cette série.</div>`;
    }
  }

  let summaryRequestSerial = 0;
  async function openSuggestions(book) {
    const requestSerial = ++summaryRequestSerial;
    els.suggestPanel.classList.add("open");
    els.suggestPanel.setAttribute("aria-hidden", "false");
    els.suggestIntro.textContent = "Recherche de suggestions personnalisées…";
    els.suggestBody.innerHTML = `<div class="suggest-empty">Chargement des suggestions…</div>`;

    try {
      const data = await api(`/api/books/${encodeURIComponent(book.id)}/recommendations?profile=${encodeURIComponent(state.profile)}&limit=12`);
      const source = data.source;
      const items = data.items || [];

      els.suggestIntro.textContent = `${source.type === "bd" ? "BD" : "Livres"} susceptibles de te plaire · ${source.title}`;

      const sourceBlock = `
        <div class="suggest-source">
          ${coverHtml(source)}
          <div>
            <div class="suggest-title">${escapeHtml(source.title)}</div>
            <div class="suggest-meta">${metaLine(source)}</div>
          </div>
        </div>
      `;

      const summaryBlock = `<section class="charly-summary" id="charlySummary"><h3>Résumé</h3><p>Chargement du résumé…</p></section>`;
      const loadSummary = async () => {
        const box = document.getElementById("charlySummary");
        if (!box || requestSerial !== summaryRequestSerial) return;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
          const response = await fetch(`/api/books/${encodeURIComponent(book.id)}/summary?profile=${encodeURIComponent(state.profile)}`, { signal: controller.signal });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const r = await response.json();
          if (!box.isConnected || requestSerial !== summaryRequestSerial || document.getElementById("charlySummary") !== box) return;
          box.innerHTML = `<h3>Résumé</h3>`;
          if (!r.summary) { box.insertAdjacentHTML("beforeend", `<p class="charly-summary-empty">Aucun résumé disponible.</p>`); return; }
          const paragraph = document.createElement("p");
          paragraph.className = "charly-summary-text";
          paragraph.textContent = r.summary;
          box.appendChild(paragraph);
          if (r.summary.length > 420) {
            paragraph.classList.add("collapsed");
            const more = document.createElement("button");
            more.type = "button"; more.className = "secondary";
            more.textContent = "Lire la suite";
            more.onclick = () => { const closed=paragraph.classList.toggle("collapsed");more.textContent=closed?"Lire la suite":"Réduire"; };
            box.appendChild(more);
          }
        } catch (e) {
          console.warn("Résumé indisponible :", e);
          if (box.isConnected && requestSerial === summaryRequestSerial && document.getElementById("charlySummary") === box) {
            box.innerHTML = `<h3>Résumé</h3><p class="charly-summary-empty">${e.name === "AbortError" ? "Le chargement du résumé a dépassé 12 secondes." : "Impossible de récupérer le résumé."}</p>`;
            const retry = document.createElement("button");
            retry.type = "button"; retry.className = "secondary"; retry.textContent = "Réessayer";
            retry.onclick = loadSummary;
            box.appendChild(retry);
          }
        } finally { clearTimeout(timeout); }
      };
      if (!items.length) {
        els.suggestBody.innerHTML = sourceBlock + summaryBlock;
        loadSummary();
        els.suggestBody.insertAdjacentHTML("beforeend", `<div class="suggest-empty">Aucune suggestion pour cet ouvrage actuellement. Essaie un autre titre.</div>`);
        return;
      }

      const list = items.map(item => `
        <div class="suggest-item" data-book-id="${escapeHtml(item.id)}">
          ${coverHtml(item)}
          <div>
            <div class="suggest-title">${escapeHtml(item.title)}</div>
            <div class="suggest-meta">${escapeHtml(item.author || "Auteur inconnu")}</div>
            <div class="suggest-meta">${metaLine(item)}</div>
            <div class="suggest-score">${(item.reasons || []).slice(0, 3).map(reason => `<span class="suggest-reason">${escapeHtml(reason)}</span>`).join(" ") || "Suggestion proche"}</div>
          </div>
        </div>
      `).join("");

      els.suggestBody.innerHTML = sourceBlock + summaryBlock + `<div class="suggest-section-title">✨ Sélection pour toi <span>${items.length} ouvrages</span></div><div class="suggest-list">${list}</div>`;
      loadSummary();

      els.suggestBody.querySelectorAll(".suggest-item").forEach(node => {
        node.addEventListener("click", () => {
          const id = node.dataset.bookId;
          const next = items.find(item => item.id === id);
          if (next) openSuggestions(next);
        });
      });
    } catch (err) {
      console.error(err);
      els.suggestBody.innerHTML = `<div class="suggest-empty">Impossible de charger les suggestions.</div>`;
    }
  }

  function closeSuggestions() {
    summaryRequestSerial++;
    els.suggestPanel.classList.remove("open");
    els.suggestPanel.setAttribute("aria-hidden", "true");
  }

  return { openSeriesPanel, openSuggestions, closeSuggestions };
  }
};
})();
