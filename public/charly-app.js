/* Extrait de index.html (v9 RC 1) : aucun script en ligne, pour la politique de sécurité du contenu (CSP). */
    const CATEGORY_LABELS = {
      "enfants": "Enfants",
      "ado": "Ado",
      "adultes": "Adultes",
      "tout public": "Tout public"
    };

    const TYPE_LABELS = {
      "livre": "Livre",
      "bd": "BD"
    };

    const BD_STYLE_LABELS = {
      "humour": "Humour",
      "aventure": "Aventure",
      "sorcellerie": "Sorcellerie",
      "fantastique": "Fantastique",
      "policier": "Policier",
      "science fiction": "Science-fiction",
      "éducatif": "Éducatif",
      "historique": "Historique",
      "autre": "Autre"
    };

    const BOOK_STYLE_LABELS = {
      "policier": "Policier",
      "historique": "Historique",
      "romance": "Romance",
      "fantastique": "Fantastique",
      "science fiction": "Science-fiction",
      "vampire": "Vampire",
      "loup-garou": "Loup-garou",
      "développement personnel": "Développement personnel",
      "enseignement": "Enseignement",
      "autre": "Autre"
    };

    const state = {
      bookStyles: [],
      customBookStyles: [],
      profile: window.CharlyAuth?.key || "",
      profiles: [],
      adminProfile: null,
      adminProfiles: [],
      readerType: "livre",
      categories: [],
      books: [],
      total: 0,
      limit: 250,
      offset: 0,
      loading: false,
      refreshQueued: false,
      seriesBrowse: false,
      editingBook: null,
      seriesNames: [],
      profileSettings: [],
      selectedExportIds: new Set(),
      collapsedSeries: new Set()
    };

    const els = {
      rootInfo: document.getElementById("rootInfo"),
      profiles: document.getElementById("profiles"),
      search: document.getElementById("search"),
      categoryFilter: document.getElementById("categoryFilter"),
      typeFilter: document.getElementById("typeFilter"),
      bdStyleFilter: document.getElementById("bdStyleFilter"),
      readFilter: document.getElementById("readFilter"),
      fileFormatFilter: document.getElementById("fileFormatFilter"),
      duplicateFilter: document.getElementById("duplicateFilter"),
      sortMode: document.getElementById("sortMode"),
      adminHiddenFilter: document.getElementById("adminHiddenFilter"),
      reset: document.getElementById("reset"),
      scan: document.getElementById("scan"),
      bulkSeriesBtn: document.getElementById("bulkSeriesBtn"),
      categoryManagerBtn: document.getElementById("categoryManagerBtn"),
      stylesManagerBtn: document.getElementById("stylesManagerBtn"),
      metadataBooksBtn: document.getElementById("metadataBooksBtn"),
      coversAutoBtn: document.getElementById("coversAutoBtn"),
      profilePrefsBtn: document.getElementById("profilePrefsBtn"),
      notice: document.getElementById("notice"),
      exportBar: document.getElementById("exportBar"),
      exportInfo: document.getElementById("exportInfo"),
      exportSelected: document.getElementById("exportSelected"),
      clearExportSelection: document.getElementById("clearExportSelection"),
      resultInfo: document.getElementById("resultInfo"),
      renderInfo: document.getElementById("renderInfo"),
      library: document.getElementById("library"),
      loadMore: document.getElementById("loadMore"),
      suggestPanel: document.getElementById("suggestPanel"),
      suggestIntro: document.getElementById("suggestIntro"),
      suggestBody: document.getElementById("suggestBody"),
      closeSuggest: document.getElementById("closeSuggest"),
      profilePrefsDialog: document.getElementById("profilePrefsDialog"),
      profilePrefsBody: document.getElementById("profilePrefsBody"),
      cancelProfilePrefs: document.getElementById("cancelProfilePrefs"),
      saveProfilePrefs: document.getElementById("saveProfilePrefs"),
      editDialog: document.getElementById("editDialog"),
      editTitle: document.getElementById("editTitle"),
      editAuthor: document.getElementById("editAuthor"),
      editSeries: document.getElementById("editSeries"),
      editSeriesIndex: document.getElementById("editSeriesIndex"),
      editCategory: document.getElementById("editCategory"),
      editType: document.getElementById("editType"),
      editBdStyle: document.getElementById("editBdStyle"),
      cancelEdit: document.getElementById("cancelEdit"),
      saveEdit: document.getElementById("saveEdit"),
      bulkSeriesDialog: document.getElementById("bulkSeriesDialog"),
      bulkSeriesName: document.getElementById("bulkSeriesName"),
      seriesList: document.getElementById("seriesList"),
      bulkCategory: document.getElementById("bulkCategory"),
      bulkType: document.getElementById("bulkType"),
      bulkBdStyle: document.getElementById("bulkBdStyle"),
      bulkBookStyle: document.getElementById("bulkBookStyle"),
      bulkSeriesSummary: document.getElementById("bulkSeriesSummary"),
      cancelBulkSeries: document.getElementById("cancelBulkSeries"),
      saveBulkSeries: document.getElementById("saveBulkSeries"),
      categoryManagerDialog: document.getElementById("categoryManagerDialog"),
      categoryManagerSelect: document.getElementById("categoryManagerSelect"),
      newCategoryName: document.getElementById("newCategoryName"),
      addCategoryBtn: document.getElementById("addCategoryBtn"),
      renameCategoryName: document.getElementById("renameCategoryName"),
      renameCategoryBtn: document.getElementById("renameCategoryBtn"),
      categorySeriesName: document.getElementById("categorySeriesName"),
      categorySeriesList: document.getElementById("categorySeriesList"),
      assignSeriesBtn: document.getElementById("assignSeriesBtn"),
      categoryBookSearch: document.getElementById("categoryBookSearch"),
      searchCategoryBooksBtn: document.getElementById("searchCategoryBooksBtn"),
      categoryBookResults: document.getElementById("categoryBookResults"),
      assignSelectedBooksBtn: document.getElementById("assignSelectedBooksBtn"),
      closeCategoryManager: document.getElementById("closeCategoryManager"),
      stylesManagerDialog: document.getElementById("stylesManagerDialog"),
      styleManagerSelect: document.getElementById("styleManagerSelect"),
      newBookStyleName: document.getElementById("newBookStyleName"),
      addBookStyleBtn: document.getElementById("addBookStyleBtn"),
      styleManagerAuthor: document.getElementById("styleManagerAuthor"),
      styleManagerApplyStyle: document.getElementById("styleManagerApplyStyle"),
      styleManagerAuthorInfo: document.getElementById("styleManagerAuthorInfo"),
      applyAuthorStyleBtn: document.getElementById("applyAuthorStyleBtn"),
      closeStylesManager: document.getElementById("closeStylesManager")
    };

    let timer = null;

    function isAdmin() {
      return state.adminProfiles.includes(state.profile);
    }

    async function api(url, options) {
      const res = await fetch(url, options);
      if (!res.ok) throw new Error(await res.text());
      return await res.json();
    }

    function debounceLoad(reset = true) {
      clearTimeout(timer);
      timer = setTimeout(() => loadBooks(reset), 120);
    }


    function collapsedSeriesStorageKey() {
      return `bibliotheque-charly-collapsed-series-${state.profile}`;
    }

    function loadCollapsedSeries() {
      try {
        const raw = localStorage.getItem(collapsedSeriesStorageKey());
        state.collapsedSeries = new Set(raw ? JSON.parse(raw) : []);
      } catch {
        state.collapsedSeries = new Set();
      }
    }

    function saveCollapsedSeries() {
      localStorage.setItem(collapsedSeriesStorageKey(), JSON.stringify([...state.collapsedSeries]));
    }

    function toggleSeriesCollapse(seriesName) {
      if (!seriesName) return;

      if (!state.collapsedSeries) state.collapsedSeries = new Set();

      if (state.collapsedSeries.has(seriesName)) {
        state.collapsedSeries.delete(seriesName);
      } else {
        state.collapsedSeries.add(seriesName);
      }

      saveCollapsedSeries();
      renderBooks(state.books, true);
      updateResultLine();
    }

    function getSeriesStats(seriesName) {
      const items = state.books.filter(book => book.series === seriesName);
      const total = items.length;
      const read = items.filter(book => Number(book.read) === 1).length;
      return { items, total, read };
    }

    function getAllBookStyles() {
      const values = [
        ...Object.keys(BOOK_STYLE_LABELS),
        ...(state.bookStyles || []),
        ...(state.customBookStyles || [])
      ];
      return [...new Set(values.map(v => String(v || "").trim()).filter(Boolean))];
    }

    function bookStyleLabel(value) {
      return BOOK_STYLE_LABELS[value] || value;
    }

    function loadCustomBookStyles() {
      try {
        const raw = JSON.parse(localStorage.getItem("bibliotheque-charly-custom-book-styles") || "[]");
        state.customBookStyles = Array.isArray(raw) ? raw.map(v => String(v).trim().toLowerCase()).filter(Boolean) : [];
      } catch { state.customBookStyles = []; }
    }

    function saveCustomBookStyles() {
      localStorage.setItem("bibliotheque-charly-custom-book-styles", JSON.stringify(state.customBookStyles));
    }

    // (v9.1) Filtre par thème, à côté du filtre de genre, s'il existe des thèmes.
    function setupThemeFilter() {
      let sel = document.getElementById("themeFilter");
      if (!state.themes.length) { sel?.remove(); return; }
      if (!sel) {
        sel = document.createElement("select");
        sel.id = "themeFilter";
        sel.setAttribute("aria-label", "Thème");
        els.bdStyleFilter.after(sel);
        sel.addEventListener("change", () => debounceLoad(true));
      }
      const current = sel.value;
      sel.innerHTML = `<option value="">Tous les thèmes</option>` + state.themes.map(t => `<option value="${escapeHtml(t.theme)}">${escapeHtml(t.theme)} (${t.n})</option>`).join("");
      if (state.themes.some(t => t.theme === current)) sel.value = current;
    }

    function updateStyleFilterOptions() {
      const isLivre = els.typeFilter.value === "livre" && !state.genres;
      const current = els.bdStyleFilter.value;
      const labels = state.genres ? state.genres.map(g => g.key) : isLivre ? getAllBookStyles() : Object.keys(BD_STYLE_LABELS);

      els.bdStyleFilter.innerHTML = "";
      const first = document.createElement("option");
      first.value = "";
      first.textContent = state.genres ? "Tous les genres" : isLivre ? "Tous les styles livres" : "Tous les styles BD";
      els.bdStyleFilter.appendChild(first);

      labels.forEach(value => {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = isLivre ? bookStyleLabel(value) : BD_STYLE_LABELS[value];
        els.bdStyleFilter.appendChild(opt);
      });
      if ([...els.bdStyleFilter.options].some(o => o.value === current)) els.bdStyleFilter.value = current;
    }

    function updateEditStyleSelect(type, selected = "") {
      const select = els.editBdStyle;
      const label = select.closest("label");
      if (label) label.firstChild.textContent = state.genres ? "Genre : " : type === "bd" ? "Style BD : " : "Style livre : ";
      if (state.genres) {
        select.replaceChildren(new Option("Sans genre", type === "bd" ? "autre" : ""));
        for (const g of state.genres) select.add(new Option(g.label, g.key));
        select.value = state.genres.some(g => g.key === selected) ? selected : (type === "bd" ? "autre" : "");
        return;
      }
      if (type === "livre") return refreshBookStyleSelect(select, false, selected || "");
      select.replaceChildren();
      for (const [value, name] of Object.entries(BD_STYLE_LABELS)) {
        const option = new Option(name, value);
        select.add(option);
      }
      select.value = selected && BD_STYLE_LABELS[selected] ? selected : "autre";
    }

    function refreshBookStyleSelect(select, includeEmpty = false, selected = "") {
      if (!select) return;
      select.innerHTML = "";
      if (includeEmpty) {
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = "Ne pas modifier";
        select.appendChild(empty);
      }
      for (const value of getAllBookStyles()) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = bookStyleLabel(value);
        if (value === selected) opt.selected = true;
        select.appendChild(opt);
      }
    }

    function refreshStylesManager() {
      refreshBookStyleSelect(els.styleManagerSelect, false, els.styleManagerSelect.value);
      refreshBookStyleSelect(els.styleManagerApplyStyle, false, els.styleManagerApplyStyle.value);
    }


    function applyCategories(categories) {
      state.categories = categories || [];
      const selects = [els.categoryFilter, els.editCategory, els.bulkCategory, els.categoryManagerSelect];
      for (const select of selects) {
        if (!select) continue;
        const current = select.value;
        const first = select === els.categoryFilter ? `<option value="">Toutes les catégories</option>` : select === els.bulkCategory ? `<option value="">Ne pas modifier</option>` : "";
        const ageFirst = select === els.categoryFilter && Object.keys(state.ageLabels || {}).length ? `<option value="">Tous les âges</option>` : first;
        select.innerHTML = ageFirst + state.categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(state.ageLabels?.[c] || c)}</option>`).join("");
        if (state.categories.includes(current)) select.value = current;
      }
      els.categoryManagerSelect.value = state.categories.includes(els.categoryManagerSelect.value) ? els.categoryManagerSelect.value : (state.categories[0] || "");
      els.renameCategoryName.value = els.categoryManagerSelect.value || "";
      if (els.categorySeriesList) {
        els.categorySeriesList.innerHTML = state.seriesNames.map(s => `<option value="${escapeHtml(s)}"></option>`).join("");
      }
    }

    async function openCategoryManager() {
      if (!isAdmin()) return;
      const data = await api(`/api/admin/categories?profile=${encodeURIComponent(state.profile)}`);
      applyCategories(data.categories.map(c => c.name));
      els.categoryManagerSelect.value = data.categories[0]?.name || "";
      els.renameCategoryName.value = els.categoryManagerSelect.value || "";
      await searchCategoryBooks();
      els.categoryManagerDialog.showModal();
    }

    async function searchCategoryBooks() {
      const q = els.categoryBookSearch.value.trim();
      const data = await api(`/api/admin/category-items?profile=${encodeURIComponent(state.profile)}&q=${encodeURIComponent(q)}&limit=80`);
      els.categorySeriesList.innerHTML = data.series.map(x => `<option value="${escapeHtml(x.series)}"></option>`).join("");
      els.categoryBookResults.innerHTML = data.books.map(b => `
        <label class="category-book-item">
          <input type="checkbox" data-category-book-id="${escapeHtml(b.id)}">
          <span><strong>${escapeHtml(b.title)}</strong><small>${escapeHtml(b.author)}${b.series ? ` · ${escapeHtml(b.series)}${b.series_index ? ` #${escapeHtml(b.series_index)}` : ""}` : ""} · ${escapeHtml(b.category || "")}</small></span>
        </label>`).join("") || '<div class="subtitle">Aucun livre trouvé.</div>';
    }

    async function addCategory() {
      const name = els.newCategoryName.value.trim(); if (!name) return;
      const data = await api("/api/admin/categories", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({profile:state.profile,name})});
      applyCategories(data.categories); els.categoryManagerSelect.value=name; els.renameCategoryName.value=name; els.newCategoryName.value="";
      els.categoryFilter.value=name; await loadBooks(true);
    }

    async function renameCategory() {
      const oldName=els.categoryManagerSelect.value, newName=els.renameCategoryName.value.trim(); if(!oldName||!newName)return;
      const data=await api("/api/admin/categories",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({profile:state.profile,oldName,newName})});
      applyCategories(data.categories); els.categoryManagerSelect.value=newName; els.renameCategoryName.value=newName; els.categoryFilter.value=newName; await loadBooks(true);
    }

    async function assignSeriesToCategory() {
      const category=els.categoryManagerSelect.value, series=els.categorySeriesName.value.trim(); if(!category||!series)return;
      const result=await api("/api/admin/category-assign",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({profile:state.profile,category,seriesNames:[series],bookIds:[]})});
      els.notice.innerHTML=`<strong>${result.updatedBooks || 0}</strong> livre(s) de la série <strong>${escapeHtml(series)}</strong> ajouté(s) à <strong>${escapeHtml(category)}</strong>.`;
      await loadBooks(true);
    }

    async function assignSelectedBooks() {
      const category=els.categoryManagerSelect.value;
      const ids=[...els.categoryBookResults.querySelectorAll('[data-category-book-id]:checked')].map(x=>x.dataset.categoryBookId);
      if(!category||!ids.length){alert("Sélectionne au moins un livre.");return;}
      const result=await api("/api/admin/category-assign",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({profile:state.profile,category,bookIds:ids,seriesNames:[]})});
      els.notice.innerHTML=`<strong>${result.updatedBooks}</strong> livre(s) ajouté(s) à <strong>${escapeHtml(category)}</strong>.`;
      await searchCategoryBooks(); await loadBooks(true);
    }

    async function verifyAllBooksMetadata() {
      if (!isAdmin()) return;
      // (v9.0.0-rc.3) La vérification se fait désormais dans Gestion › Vérifier les métadonnées.
      if (window.CharlyAdmin?.open) return window.CharlyAdmin.open('metadata');
      els.metadataBooksBtn.disabled=true; els.notice.textContent="Vérification bibliographique des livres…";
      try {
        const data=await api(`/api/admin/books-metadata-verify?profile=${encodeURIComponent(state.profile)}`);
        const strong=data.results.filter(r=>r.best && r.best.score>=90).length;
        const uncertain=data.results.filter(r=>r.best && r.best.score>=55 && r.best.score<90).length;
        const none=data.results.filter(r=>!r.best).length;
        els.notice.innerHTML=`Vérification terminée : <strong>${strong}</strong> correspondance(s) forte(s), <strong>${uncertain}</strong> à vérifier, <strong>${none}</strong> sans correspondance. Pour appliquer une correction, utilise « Métadonnées » sur la fiche du livre.`;
      } catch(e){alert(e.message)} finally {els.metadataBooksBtn.disabled=false;}
    }

    async function verifyBookMetadata(book) {
      if(!isAdmin() || book.type!=="livre") return;
      try{
        const data=await api(`/api/books/${encodeURIComponent(book.id)}/metadata-verify`); const best=data.candidates?.[0];
        if(!best){
          const diag=(data.diagnostics||[]).map(d=>`${d.source}: ${d.error||(`HTTP ${d.status||"?"}, ${d.count||0} résultat(s)`)}`).join("\n");
          alert(`Aucune proposition trouvée.\n\nDiagnostics :\n${diag||"aucun"}`);return;
        }
        const genre=best.genres?.slice(0,5).join(", ")||"";
        const diag=(data.diagnostics||[]).filter(d=>d.error).map(d=>`${d.source}: ${d.error}`).join(" | ");
        const ok=confirm(`Correspondance ${best.score}%\n\nTitre : ${best.title}\nAuteur : ${best.author}\nSérie : ${best.series||""}\nTome : ${best.series_index||""}\nGenre : ${genre}\nSource : ${best.source}${diag?`\n\nServices indisponibles : ${diag}`:""}\n\nAppliquer ?`);
        if(!ok)return;
        await api(`/api/books/${encodeURIComponent(book.id)}/metadata-apply`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({profile:state.profile,proposal:best})});
        await refreshAfterEdit(); els.notice.innerHTML=`Métadonnées harmonisées pour <strong>${escapeHtml(book.title)}</strong>.`;
      }catch(e){alert(e.message)}
    }

    // Préférences enregistrées : appliquées à chaque ouverture/changement de profil.
    async function applyProfileDefaultFilters() {
      state.seriesBrowse = false;
      els.search.value = "";
      els.categoryFilter.value = "";
      els.typeFilter.value = isAdmin() ? "" : state.readerType;
      els.bdStyleFilter.value = "";
      els.readFilter.value = "unread";
      els.fileFormatFilter.value = "";
      els.duplicateFilter.value = "";
      els.sortMode.value = "added_desc";
      try {
        const data = await api("/api/profile-settings");
        const setting = (data.profiles || []).find(p => p.profile === state.profile);
        if (setting && !isAdmin()) {
          if (setting.preferredCategory && [...els.categoryFilter.options].some(o => o.value === setting.preferredCategory)) {
            els.categoryFilter.value = setting.preferredCategory;
          }
          // Les préférences s'appliquent au type réellement choisi par le lecteur.
          // Ne pas forcer BD lorsqu'un genre est également disponible pour les livres.
          if (setting.preferredBdStyle && state.readerType === 'bd') {
            updateStyleFilterOptions();
            if ([...els.bdStyleFilter.options].some(o => o.value === setting.preferredBdStyle)) {
              els.bdStyleFilter.value = setting.preferredBdStyle;
            }
          }
          state.recommendedSeries = Array.isArray(setting.recommendedSeries) ? setting.recommendedSeries : [];
        }
      } catch (error) {
        console.warn("Préférences du profil indisponibles", error);
      }
      updateStyleFilterOptions();
    }

    async function init() {
      const config = await api("/api/config");
      state.profiles = config.profiles;
      state.adminProfile = config.adminProfile || null;
      state.adminProfiles = config.adminProfiles || [state.adminProfile];
      state.bookStyles = Array.isArray(config.bookStyles) ? config.bookStyles : [];
      // (v9.1) Âges : libellés de l'échelle. Genre unique : une seule liste pour livres et BD.
      state.ageLabels = config.ageLevels?.applied ? (config.ageLevels.labels || {}) : {};
      state.genres = config.genres?.applied ? config.genres.list : null;
      if (state.genres) {
        for (const k of Object.keys(BD_STYLE_LABELS)) delete BD_STYLE_LABELS[k];
        for (const g of state.genres) { BD_STYLE_LABELS[g.key] = g.label; BOOK_STYLE_LABELS[g.key] = g.label; }
        BD_STYLE_LABELS.autre = 'Sans genre';
      }
      state.themes = Array.isArray(config.themes) ? config.themes : [];
      setupThemeFilter();
      loadCustomBookStyles();
      applyCategories(config.categories || []);
      state.profile = window.CharlyAuth?.key || "";
      // v8.3.1 : profil mémorisé pour tous les modules (première ouverture d'une installation neuve).
      loadCollapsedSeries();
      initReaderTabs();

      els.rootInfo.innerHTML = `Outil de gestion de la collection de livres et bandes dessinées.`;
      renderProfiles();
      updateStyleFilterOptions();
      refreshBookStyleSelect(els.bulkBookStyle, true, "");
      refreshStylesManager();
      await applyProfileDefaultFilters();
      await loadBooks(true);

      window.addEventListener("scroll", () => {
        document.body.classList.toggle("scrolled", window.scrollY > 80);
      }, { passive: true });
    }

    function renderProfiles() {
      els.profiles.innerHTML = "";
      for (const profile of state.profiles) {
        const btn = document.createElement("button");
        btn.className = profile === state.profile ? "profile active" : "profile";
        btn.textContent = state.adminProfiles.includes(profile) ? `${profile} · admin` : profile;
        btn.textContent = window.CharlyAuth?.name || profile;
        btn.addEventListener("click", () => location.assign('/auth/login'));
        els.profiles.appendChild(btn);
      }
      updateAdminControls();
    }

    function updateAdminControls() {
      els.adminHiddenFilter.hidden = !isAdmin();
      els.bulkSeriesBtn.hidden = !isAdmin();
      els.categoryManagerBtn.hidden = !isAdmin();
      els.stylesManagerBtn.hidden = !isAdmin();
      els.metadataBooksBtn.hidden = !isAdmin();
      els.coversAutoBtn.hidden = !isAdmin();
      els.profilePrefsBtn.hidden = false;
      document.getElementById("kindleLibraryTab").hidden = !window.CharlyAuth?.permissions.kindle_inventory;
      document.body.classList.toggle('reader-mode',!isAdmin());
      document.getElementById('v3AdminDetails').hidden = !isAdmin();
      document.getElementById('chTrigger')?.toggleAttribute('hidden',!isAdmin());
      document.getElementById('charlyTools')?.classList.remove('open');
      const tabs=document.getElementById('readerTypeTabs');
      tabs.hidden=isAdmin();
      els.typeFilter.value=isAdmin()?'':state.readerType;
      els.typeFilter.hidden=!isAdmin();
      tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.readerType===state.readerType));
      if (!isAdmin()) {
        els.adminHiddenFilter.value = "0";
        state.selectedExportIds.clear();
        updateExportBar();
      }
    }

    function initReaderTabs() {
      document.querySelectorAll('#readerTypeTabs button').forEach(button=>button.addEventListener('click',()=>{
        state.readerType=button.dataset.readerType;
        els.typeFilter.value=state.readerType;
        document.querySelectorAll('#readerTypeTabs button').forEach(b=>b.classList.toggle('active',b===button));
        updateStyleFilterOptions();
        loadBooks(true);
      }));
    }

    function queryParams(offset = 0) {
      const p = new URLSearchParams();
      p.set("profile", state.profile);
      p.set("limit", String(state.limit));
      p.set("offset", String(offset));
      if (els.search.value.trim()) p.set("q", els.search.value.trim());
      if (els.typeFilter.value) p.set("type", els.typeFilter.value);
      if (els.bdStyleFilter.value) p.set("bdStyle", els.bdStyleFilter.value);
      const themeSel = document.getElementById("themeFilter");
      if (themeSel?.value) p.set("theme", themeSel.value);
      if (els.categoryFilter.value) p.set("category", els.categoryFilter.value);
      if (els.readFilter.value) p.set("readFilter", els.readFilter.value);
      if (els.fileFormatFilter.value) p.set("fileFormat", els.fileFormatFilter.value);
      if (els.duplicateFilter.value) p.set("duplicates", els.duplicateFilter.value);
      if (els.sortMode.value) p.set("sort", els.sortMode.value);
      if (!isAdmin()) p.set("type",state.readerType);
      if (isAdmin() && els.adminHiddenFilter.value === "1") p.set("showHidden", "1");
      return p.toString();
    }

    async function loadBooks(reset = true, preserveCount = false) {
      window.charlyNav?.sync();
      if (state.loading) { state.refreshQueued = true; return; }
      state.loading = true;
      const previousCount = state.books.length;
      const previousScroll = window.scrollY;
      const previousBooks = state.books;
      try {
        const pageSize = reset && preserveCount ? Math.max(state.limit, previousCount) : state.limit;
        const offset = reset ? 0 : state.offset;
        const params = new URLSearchParams(queryParams(offset));
        params.set('limit', String(Math.min(1000, pageSize)));
        const data = await api(`/api/books?${params}`);
        data.items = data.items.map(book => ({...book, series: String(book.series || '').trim(), series_index: String(book.series_index || '').trim()}));
        state.total = data.total;
        state.books = reset ? data.items : [...previousBooks, ...data.items];
        state.offset = state.books.length;
        state.seriesNames = [...new Set(state.books.map(b => b.series).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true,sensitivity:'base'}));
        refreshSeriesDatalist();
        renderBooks(reset ? state.books : data.items, reset);
        updateResultLine();
        updateExportBar();
        if (reset && preserveCount) window.scrollTo({top:previousScroll,behavior:'instant'});
      } catch (error) {
        console.error('Chargement du catalogue',error);
        els.notice.textContent = `Chargement impossible : ${error.message}`;
      } finally {
        state.loading = false;
        if (state.refreshQueued) {state.refreshQueued=false; loadBooks(true);}
      }
    }

    // Après une édition, conserver la pagination chargée et la position du lecteur.
    // Mise à jour ciblée : ne détruit pas les 250 cartes ni la position de lecture.
    async function refreshAfterEdit() {
      const anchor = [...els.library.querySelectorAll('[data-book-id]')].find(n=>n.getBoundingClientRect().bottom > 0);
      const anchorId = anchor?.dataset.bookId;
      const anchorTop = anchor?.getBoundingClientRect().top;
      const params = new URLSearchParams(queryParams(0));
      params.set('limit', String(Math.min(1000, Math.max(state.limit, state.books.length))));
      const data = await api(`/api/books?${params}`);
      const byId = new Map((data.items || []).map(b => [String(b.id), b]));
      const existing = new Map(state.books.map(b => [String(b.id), b]));
      state.total = data.total;
      state.books = data.items;
      state.offset = data.items.length;
      // Reconstruire les cartes regroupées après édition, sinon les tomes réapparaissent séparément.
      renderBooks(state.books, true);
      state.seriesNames = [...new Set(state.books.map(b=>b.series).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true}));
      refreshSeriesDatalist(); updateResultLine(); updateExportBar();
      if (anchorId && Number.isFinite(anchorTop)) {
        const current = [...els.library.querySelectorAll('[data-book-id]')].find(n=>n.dataset.bookId===anchorId);
        if (current) window.scrollBy(0, current.getBoundingClientRect().top - anchorTop);
      }
    }

    function updateResultLine() {
      els.resultInfo.textContent = `${state.total.toLocaleString("fr-FR")} ouvrage${state.total > 1 ? "s" : ""}`;
      els.renderInfo.textContent = state.books.length < state.total ? `${state.books.length.toLocaleString("fr-FR")} chargés, la suite arrive en défilant` : "";
      els.loadMore.hidden = state.books.length >= state.total;
      const remaining = Math.max(0, state.total - state.books.length);
      els.loadMore.textContent = remaining > 0
        ? `Charger ${Math.min(state.limit, remaining)} ouvrage${Math.min(state.limit, remaining) > 1 ? "s" : ""} de plus`
        : "Tout est affiché";
    }

    // Les séries sont regroupées par défaut, pour tous les profils.
    // Le registre persiste entre les lots de pagination.
    const charlySeriesCache = new Map();
    const charlyVisibleSeries = new Set();
    function charlySeriesKey(name) { return String(name || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toLocaleLowerCase('fr'); }
    // Les anciens imports Calibre n'ont pas toujours le champ series renseigné.
    // On ne déduit une série du titre que lorsqu'un numéro de volume explicite est présent.
    function charlyInferredSeries(book) {
      const title = String(book.title || '').trim();
      const numbered = title.match(/^(.{3,80}?)\s+(?:[-–:]\s*)?(?:tome\s*)?(\d{1,3})(?=\s*(?:[-–:.«]|$|[A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ]))/i);
      if (!numbered) return '';
      const prefix = numbered[1].trim().replace(/[-–:]$/, '').trim();
      if (!prefix || /^(?:livre|tome|volume)$/i.test(prefix)) return '';
      return prefix;
    }
    function charlyBookSeries(book) {
      const explicit = String(book.series || '').trim();
      const inferred = charlyInferredSeries(book);
      if (!explicit) return inferred;
      // Ex. « Arsène Lupin 02 Contre Herlock Sholmes » et « Arsène Lupin ».
      if (inferred && charlySeriesKey(explicit).startsWith(charlySeriesKey(inferred))) return inferred;
      return explicit;
    }

    function renderBooks(books, reset) {
      if (reset) {
        els.library.innerHTML = '';
        charlyVisibleSeries.clear();
      }
      if (!books.length && reset) {
        els.library.innerHTML = `<div class="empty">Aucun résultat. Si c’est le premier lancement, lance le scan.</div>`;
        return;
      }
      const frag = document.createDocumentFragment();
      for (const book of books) {
        const key = charlySeriesKey(charlyBookSeries(book));
        if (key && charlyVisibleSeries.has(key)) continue;
        if (key) charlyVisibleSeries.add(key);
        frag.appendChild(createBookCard(book, { collapsedSeriesCard: Boolean(key), seriesName: charlyBookSeries(book) }));
      }
      els.library.appendChild(frag);
    }

    async function charlyBrowseVolume(seriesName, currentBook, direction, card, status, buttons) {
      const key = `${state.profile}::${charlySeriesKey(seriesName)}`;
      try {
        buttons.forEach(btn => btn.disabled = true);
        status.textContent = 'Chargement des tomes…';
        let items = charlySeriesCache.get(key);
        if (!items) {
          const result = await api(`/api/series/${encodeURIComponent(seriesName)}/books?profile=${encodeURIComponent(state.profile)}`);
          items = result.items || [];
          charlySeriesCache.set(key, items);
        }
        if (!items.length) { status.textContent = 'Aucun tome accessible'; return; }
        let index = items.findIndex(item => String(item.id) === String(currentBook.id));
        if (index < 0) index = 0;
        const nextIndex = Math.max(0, Math.min(items.length - 1, index + direction));
        const next = items[nextIndex];
        const newCard = createBookCard(next, { collapsedSeriesCard: true, seriesName, volumeCount: items.length, volumePosition: nextIndex });
        if (card.isConnected) card.replaceWith(newCard);
      } catch (error) {
        status.textContent = 'Navigation indisponible';
        buttons.forEach(btn => btn.disabled = false);
        console.error('Navigation série', error);
      }
    }


    async function openCoverUpload(book) {
      if (!isAdmin()) return;

      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

      input.addEventListener("change", async () => {
        const file = input.files && input.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append("profile", state.profile);
        formData.append("bookId", book.id);
        formData.append("cover", file);

        try {
          const res = await fetch("/api/upload-cover", { method: "POST", body: formData });
          const contentType = res.headers.get("content-type") || "";
          if (!contentType.includes("application/json")) {
            const text = await res.text();
            throw new Error("Réponse serveur non JSON : " + text.slice(0, 120));
          }
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || "Upload impossible");

          book.coverUrl = data.coverUrl;
          await refreshAfterEdit();
          els.notice.innerHTML = "Cover mise à jour.";
        } catch (err) {
          console.error(err);
          alert("Impossible de mettre à jour la cover : " + err.message);
        }
      });

      input.click();
    }

    function createBookCard(book, options = {}) {
      const card = document.createElement("article");
      const exportable = window.CharlyAuth?.permissions.export && (book.formats || []).some(format => ["pdf","cbz","cbr"].includes(String(format).toLowerCase()));
      card.dataset.bookId = String(book.id);
      card.className = `${book.hidden ? "book hidden-book" : "book"}${state.selectedExportIds?.has?.(book.id) ? " export-selected" : ""}${options.collapsedSeriesCard ? " series-collapsed-card" : ""}`;


      if (options.collapsedSeriesCard && (options.seriesName || book.series)) {
        const stats = getSeriesStats(book.series || options.seriesName);
        const stackBadge = document.createElement("div");
        stackBadge.className = "series-stack-badge";
        stackBadge.textContent = `📚 ${options.seriesName || book.series} · Série regroupée`;
        stackBadge.title = `${stats.read} lu${stats.read > 1 ? "s" : ""} sur ${stats.total}`;
        card.appendChild(stackBadge);
      }

      if (book.hidden) {
        const badge = document.createElement("div");
        badge.className = "hidden-badge";
        badge.textContent = "Masqué";
        card.appendChild(badge);
      }

      if (exportable) {
        const selectLabel = document.createElement("label");
        selectLabel.className = "select-export";
        const selectInput = document.createElement("input");
        selectInput.type = "checkbox";
        selectInput.checked = state.selectedExportIds.has(book.id);
        selectInput.addEventListener("change", event => {
          event.stopPropagation();
          if (selectInput.checked) { state.selectedExportIds.add(book.id); card.classList.add("export-selected"); }
          else { state.selectedExportIds.delete(book.id); card.classList.remove("export-selected"); }
          updateExportBar();
        });
        selectLabel.append(selectInput, document.createTextNode("export"));
        card.appendChild(selectLabel);
      }

      const cover = document.createElement("div");
      cover.className = "cover";
      cover.title = "Ouvrir la fiche";
      cover.addEventListener("click", () => window.CharlyV8 ? window.CharlyV8.openBook(book) : openSuggestions(book));

      if (isAdmin()) {
        const coverBtn = document.createElement("button");
        coverBtn.type = "button";
        coverBtn.className = "cover-upload-btn";
        coverBtn.textContent = "Remplacer la couverture…";
        coverBtn.title = "Remplacer la couverture";
        coverBtn.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          openCoverUpload(book);
        });
        cover.appendChild(coverBtn);

        const internetBtn = document.createElement("button");
        internetBtn.type = "button";
        internetBtn.className = "cover-upload-btn";
        internetBtn.textContent = book.coverUrl ? "Chercher une autre couverture" : "Chercher une couverture";
        internetBtn.title = "Chercher automatiquement la couverture originale sur Internet";
        internetBtn.addEventListener("click", async event => {
          event.preventDefault();
          event.stopPropagation();
          internetBtn.disabled = true;
          internetBtn.textContent = "Recherche…";
          try {
            const result = await api(`/api/books/${encodeURIComponent(book.id)}/cover-auto`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ profile: state.profile })
            });
            if (!result.ok || !result.found) {
              const best = result.candidates?.[0];
              if (result.error) throw new Error(result.error);
              throw new Error(best ? `Pas assez fiable (${best.score}%).` : (result.message || "Aucune couverture trouvée."));
            }
            await refreshAfterEdit();
            els.notice.innerHTML = `Couverture trouvée pour <strong>${escapeHtml(book.title)}</strong> via ${escapeHtml(result.candidate.source)}.`;
          } catch (err) {
            alert(err.message);
            internetBtn.disabled = false;
            internetBtn.textContent = book.coverUrl ? "Chercher une autre couverture" : "Chercher une couverture";
          }
        });
        cover.appendChild(internetBtn);
      }

      if (book.coverUrl) {
        const img = document.createElement("img");
        img.src = book.coverUrl;
        img.alt = `Couverture de ${book.title}`;
        img.loading = "lazy";
        img.decoding = "async";
        cover.appendChild(img);
      } else {
        const fallback = document.createElement("div");
        fallback.className = "no-cover";
        fallback.textContent = "Sans couverture";
        cover.appendChild(fallback);
      }

      const body = document.createElement("div");
      body.className = "book-body";

      const title = document.createElement("p");
      title.className = "title";
      title.textContent = book.title;
      title.classList.add("charly-book-title");
      title.title = "Ouvrir la fiche et lire le résumé";
      title.addEventListener("click", () => window.CharlyV8 ? window.CharlyV8.openBook(book) : openSuggestions(book));
      title.tabIndex = 0;
      title.setAttribute("role", "button");
      title.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); title.click(); } });

      const author = document.createElement("button");
      author.type = "button";
      author.className = "author author-clickable";
      author.textContent = book.author || "Auteur inconnu";
      author.title = `Afficher tous les livres de ${book.author || "cet auteur"}`;
      author.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        els.search.value = book.author || "";
        if (isAdmin()) els.typeFilter.value = "";
        state.seriesBrowse = false;
        els.bdStyleFilter.value = "";
        loadBooks(true);
        window.charlyNav?.jump();
      });

      const chips = document.createElement("div");
      chips.className = "chips";

      addChip(chips, TYPE_LABELS[book.type] || book.type || "?", "chip-type");
      addChip(chips, CATEGORY_LABELS[book.category] || book.category || "Tout public", "chip-category chip-clickable", () => {
        els.categoryFilter.value = book.category || "";
        loadBooks(true);
      });
      if (book.type === "bd") addChip(chips, BD_STYLE_LABELS[book.bd_style] || book.bd_style || "Autre", "chip-style chip-clickable", () => {
        els.typeFilter.value = "bd";
        els.bdStyleFilter.value = book.bd_style || "";
        loadBooks(true);
      });

      if (book.type === "livre" && book.book_style) {
        addChip(chips, bookStyleLabel(book.book_style), "chip-style chip-clickable", () => {
          els.typeFilter.value = "livre";
          updateStyleFilterOptions();
          els.bdStyleFilter.value = book.book_style;
          loadBooks(true);
        });
      }

      if (book.series) addChip(chips, book.series_index ? `📚 ${book.series} · Tome ${book.series_index}` : `📚 Série : ${book.series}`, "chip-series chip-clickable", () => {
        openSeriesPanel(book.series);
      });

      for (const f of book.formats || []) addChip(chips, String(f).toUpperCase(), "chip-meta chip-format");

      if (book.added_at) {
        const addedDate = new Date(book.added_at);
        if (!Number.isNaN(addedDate.getTime())) {
          addChip(chips, `Ajouté le ${addedDate.toLocaleDateString("fr-FR")}`, "chip-meta chip-added");
        }
      }

      // v8.0 : suivi de lecture (Envie / En cours / Lu / Abandonné) géré par charly-v8.js.
      const readRow = document.createElement("div");
      readRow.className = "read-row";
      body.append(title, author, chips, readRow);
      if (!isAdmin()) card.classList.add('reader-book-card');
      if (window.CharlyV8) window.CharlyV8.decorateCard(card, book, cover, readRow);


      if (options.collapsedSeriesCard && (options.seriesName || book.series)) {
        const seriesName = options.seriesName || book.series;
        const nav = document.createElement('div');
        nav.className = 'charly-card-volume-nav';
        const prev = document.createElement('button');
        const next = document.createElement('button');
        const status = document.createElement('span');
        prev.type = next.type = 'button';
        prev.textContent = '◀';
        next.textContent = '▶';
        prev.title = 'Tome précédent';
        next.title = 'Tome suivant';
        prev.setAttribute('aria-label', 'Tome précédent de ' + seriesName);
        next.setAttribute('aria-label', 'Tome suivant de ' + seriesName);
        status.className = 'charly-card-volume-label';
        const knownCount = options.volumeCount;
        status.textContent = knownCount
          ? `Tome ${book.series_index || options.volumePosition + 1} · ${options.volumePosition + 1}/${knownCount}`
          : `Tome ${book.series_index || '?'} · parcourir la série`;
        if (knownCount) {
          prev.disabled = options.volumePosition === 0;
          next.disabled = options.volumePosition === knownCount - 1;
        }
        prev.addEventListener('click', event => {
          event.preventDefault(); event.stopPropagation();
          charlyBrowseVolume(seriesName, book, -1, card, status, [prev, next]);
        });
        next.addEventListener('click', event => {
          event.preventDefault(); event.stopPropagation();
          charlyBrowseVolume(seriesName, book, 1, card, status, [prev, next]);
        });
        nav.append(prev, status, next);
        body.appendChild(nav);
      }

      if (book.series && false) {
        const collapseBtn = document.createElement("button");
        collapseBtn.type = "button";
        collapseBtn.className = "series-collapse-btn";
        collapseBtn.textContent = state.collapsedSeries && state.collapsedSeries.has(book.series) ? "Déplier cette série" : "Empiler cette série";
        collapseBtn.title = "Afficher cette série comme une pile ou la déplier";
        collapseBtn.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          toggleSeriesCollapse(book.series);
        });
        body.appendChild(collapseBtn);
      }



      if (isAdmin()) {
        const adminRow = document.createElement("div");
        adminRow.className = "admin-row";

        const editBtn = document.createElement("button");
        editBtn.className = "secondary";
        editBtn.textContent = "Modifier la fiche";
        editBtn.addEventListener("click", () => openEdit(book));

        let metadataBtn = null;
        if (book.type === "livre") {
          metadataBtn = document.createElement("button");
          metadataBtn.className = "secondary";
          metadataBtn.textContent = "Vérifier les métadonnées";
          metadataBtn.title = "Vérifier et harmoniser titre, auteur, série, tome et genre";
          metadataBtn.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            verifyBookMetadata(book);
          });
        }

        const hideBtn = document.createElement("button");
        hideBtn.className = book.hidden ? "secondary" : "danger";
        hideBtn.textContent = book.hidden ? "Réafficher dans le catalogue" : "Masquer du catalogue";
        hideBtn.addEventListener("click", () => toggleHidden(book));

        let authorStyleBtn = null;

        if (book.type === "livre") {
          authorStyleBtn = document.createElement("button");
          authorStyleBtn.className = "secondary";
          authorStyleBtn.textContent = "Style de l’auteur…";
          authorStyleBtn.title = `Éditer le style de tous les livres de ${book.author}`;
          authorStyleBtn.addEventListener("click", () => setBookStyleForAuthor(book));
        }

        const normalizedSeries = String(book.series || "").trim();
        if (normalizedSeries && book.type) {
          const seriesBtn = document.createElement("button");
          seriesBtn.className = "secondary";
          seriesBtn.textContent = "Modifier toute la série";
          seriesBtn.title = `Éditer toute la série ${normalizedSeries}`;

          seriesBtn.addEventListener("click", () => openBulkSeries({...book, series: normalizedSeries}));

          if (authorStyleBtn) {
            adminRow.append(...[editBtn, seriesBtn, metadataBtn, authorStyleBtn, hideBtn].filter(Boolean));
          } else {
            adminRow.append(...[editBtn, seriesBtn, metadataBtn, hideBtn].filter(Boolean));
          }
        } else {
          if (authorStyleBtn) {
            adminRow.append(...[editBtn, metadataBtn, authorStyleBtn, hideBtn].filter(Boolean));
          } else {
            adminRow.append(...[editBtn, metadataBtn, hideBtn].filter(Boolean));
          }
        }
        body.appendChild(adminRow);
      }

      if (window.CharlyAuth?.permissions.kindle && (book.formats || []).some(f => String(f).toLowerCase() === 'mobi')) {
        const kindleBtn = document.createElement('button');
        kindleBtn.type = 'button';
        kindleBtn.className = 'charly-kindle-btn';
        kindleBtn.textContent = 'Envoyer sur la liseuse';
        kindleBtn.addEventListener('click', event => {
          event.preventDefault(); event.stopPropagation();
          window.CharlyKindle.send([book.id], state.profile);
        });
        body.appendChild(kindleBtn);
      }
      card.append(cover, body);
      return card;
    }

    function addChip(parent, text, extraClass = "", onClick = null) {
      const chip = document.createElement("span");
      chip.className = `chip ${extraClass}`.trim();
      chip.textContent = text || "?";
      if (onClick) {
        chip.title = "Cliquer pour filtrer";
        chip.addEventListener("click", event => { event.stopPropagation(); onClick(); });
      }
      parent.appendChild(chip);
    }

    function updateStars(container, rating) {
      [...container.children].forEach((star, index) => {
        star.classList.toggle("active", index + 1 <= rating);
      });
    }

    async function saveRating(book) {
      await api("/api/rating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: state.profile,
          bookId: book.id,
          read: Boolean(book.read),
          rating: book.rating || 0
        })
      });
      if (els.readFilter.value === 'unread' && book.read) {
        // Retirer uniquement la carte concernée, sans déplacer la page vers le haut.
        const card = [...els.library.querySelectorAll('[data-book-id]')].find(node=>node.dataset.bookId===String(book.id));
        if (card) card.remove();
        state.books = state.books.filter(item=>item.id!==book.id);
        state.total=Math.max(0,state.total-1);
        updateResultLine();
      }
    }


    function openEdit(book) {
      console.log("Edition du livre :", book.title, "Style actuel :", book.book_style);
      state.editingBook = book;

      // Associer le bouton Enregistrer
      els.editSaveBtn = document.getElementById("saveEdit");

      // Charger les champs existants
      els.editTitle.value = book.title || "";
      els.editAuthor.value = book.author || "";
      els.editSeries.value = book.series || "";
      els.editSeriesIndex.value = book.series_index || "";
      els.editCategory.value = book.category || "tout public";
      els.editType.value = book.type || "livre";
      updateEditStyleSelect(book.type, book.type === "bd" ? book.bd_style : book.book_style);

      els.editDialog.showModal();

      // Le sélecteur montre uniquement les styles correspondant au type.
      els.editType.onchange = () => updateEditStyleSelect(els.editType.value, els.editType.value === "bd" ? book.bd_style : book.book_style);

      // --- Vérifier que le bouton existe ---
      if (!els.editSaveBtn) {
        console.error("editSaveBtn est undefined ! Vérifie l'id du bouton");
        return;
      }

      // Supprimer les anciens listeners pour éviter doublons
      const newBtn = els.editSaveBtn.cloneNode(true);
      els.editSaveBtn.parentNode.replaceChild(newBtn, els.editSaveBtn);
      els.editSaveBtn = newBtn;

      // --- Gestion sauvegarde ---
      els.editSaveBtn.addEventListener("click", async () => {
        book.title = els.editTitle.value;
        book.author = els.editAuthor.value;
        book.series = els.editSeries.value;
        book.series_index = els.editSeriesIndex.value;
        book.category = els.editCategory.value;
        book.type = els.editType.value;

        if (book.type === "bd") {
          book.bd_style = els.editBdStyle.value;
        } else if (book.type === "livre") {
          book.book_style = els.editBdStyle.value;
        }
        await saveEdit();
      }, { once: true });
    }

    async function saveEdit() {
      if (!state.editingBook) return;
      const editedSeries = els.editSeries.value.trim();
      const saved = await api(`/api/books/${encodeURIComponent(state.editingBook.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: state.profile,
          title: els.editTitle.value,
          author: els.editAuthor.value,
          series: els.editSeries.value,
          seriesIndex: els.editSeriesIndex.value,
          category: els.editCategory.value,
          type: els.editType.value,
          bdStyle: els.editType.value === "bd" ? els.editBdStyle.value : "autre",
          bookStyle: els.editType.value === "livre" ? els.editBdStyle.value : ""
        })
      });

      els.editDialog.close();
      state.editingBook = null;
      await refreshAfterEdit();
    }

    async function toggleHidden(book) {
      const nextHidden = !book.hidden;
      await api(`/api/books/${encodeURIComponent(book.id)}/hide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: state.profile,
          hidden: nextHidden
        })
      });
      await refreshAfterEdit();
    }


    function refreshSeriesDatalist() {
      if (!els.seriesList) return;
      els.seriesList.innerHTML = "";
      for (const series of state.seriesNames) {
        const option = document.createElement("option");
        option.value = series;
        els.seriesList.appendChild(option);
      }
    }

    function openBulkSeries(book = null) {
      if (!isAdmin()) return;
      const series = book?.series || els.bulkSeriesName.value.trim();
      els.bulkSeriesName.value = series;
      els.bulkCategory.value = "";
      els.bulkType.value = "";
      els.bulkBdStyle.value = "";
      refreshBookStyleSelect(els.bulkBookStyle, true, "");
      if (series) {
        const stats = getSeriesStats(series);
        const cats = [...new Set(stats.items.map(b => CATEGORY_LABELS[b.category] || b.category).filter(Boolean))];
        const types = [...new Set(stats.items.map(b => TYPE_LABELS[b.type] || b.type))];
        els.bulkSeriesSummary.innerHTML = `<strong>${stats.length}</strong> ouvrage(s) · ${escapeHtml(types.join(" + ") || "type inconnu")} · public actuel : ${escapeHtml(cats.join(", ") || "non renseigné")}`;
      } else {
        els.bulkSeriesSummary.textContent = "Choisis une série puis applique une ou plusieurs modifications.";
      }
      els.bulkSeriesDialog.showModal();
    }

    function openStylesManager(author = "", style = "") {
      if (!isAdmin()) return;
      refreshStylesManager();
      els.styleManagerAuthor.value = author || "";
      if (style && [...els.styleManagerApplyStyle.options].some(o => o.value === style)) els.styleManagerApplyStyle.value = style;
      els.styleManagerAuthorInfo.textContent = author ? `Les livres de ${author} recevront le style sélectionné.` : "Saisis un auteur pour associer un style à tous ses livres.";
      els.stylesManagerDialog.showModal();
    }

    async function createBookStyle() {
      const raw = els.newBookStyleName.value.trim().replace(/\s+/g, " ");
      if (!raw) return;
      const value = raw.toLowerCase();
      if (!/^[\p{L}\p{N}][\p{L}\p{N} .&'’+\-()/:]*$/u.test(value)) {
        alert("Nom de style invalide.");
        return;
      }
      if (value.length > 80) { alert("Le nom du style est trop long."); return; }
      if (!getAllBookStyles().includes(value)) {
        state.customBookStyles.push(value);
        saveCustomBookStyles();
      }
      BOOK_STYLE_LABELS[value] = raw;
      els.newBookStyleName.value = "";
      refreshStylesManager();
      els.styleManagerSelect.value = value;
      els.styleManagerApplyStyle.value = value;
      refreshBookStyleSelect(els.bulkBookStyle, true, els.bulkBookStyle.value);
      if (state.editingBook?.type === "livre") refreshBookStyleSelect(els.editBdStyle, false, state.editingBook.book_style || "");
      updateStyleFilterOptions();
      els.notice.innerHTML = `Style <strong>${escapeHtml(raw)}</strong> créé.`;
    }

    async function setBookStyleForAuthor(book) {
      if (!isAdmin() || !book || book.type !== "livre" || !book.author) return;
      openStylesManager(book.author, book.book_style || "");
    }

    async function applyAuthorStyle() {
      if (!isAdmin()) return;
      const author = els.styleManagerAuthor.value.trim();
      const style = els.styleManagerApplyStyle.value.trim();
      if (!author) { alert("Indique un auteur."); return; }
      if (!style) { alert("Choisis un style."); return; }
      try {
        const data = await api("/api/admin/book-author-style", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: state.profile, author, style })
        });
        els.stylesManagerDialog.close();
        await loadBooks(true);
        els.notice.innerHTML = `Style <strong>${escapeHtml(bookStyleLabel(style))}</strong> appliqué à <strong>${data.updated}</strong> livre(s) de <strong>${escapeHtml(author)}</strong>.`;
      } catch (err) { alert("Erreur : " + err.message); }
    }

    async function saveBulkSeries() {
      const series = els.bulkSeriesName.value.trim();
      if (!series) {
        alert("Indique une série.");
        return;
      }

      if (!els.bulkCategory.value && !els.bulkType.value && !els.bulkBdStyle.value && !els.bulkBookStyle.value) {
        alert("Choisis au moins une catégorie, un type ou un style à modifier.");
        return;
      }

      const result = await api("/api/series", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: state.profile,
          series,
          category: els.bulkCategory.value,
          type: els.bulkType.value,
          bdStyle: els.bulkBdStyle.value,
          bookStyle: els.bulkBookStyle.value
        })
      });

      els.bulkSeriesDialog.close();
      await loadBooks(true);
      els.notice.innerHTML = `Série <strong>${escapeHtml(series)}</strong> mise à jour : <strong>${result.count}</strong> ouvrage(s) modifié(s).`;
    }


    function coverHtml(book, className = "") {
      if (book.coverUrl) {
        return `<img src="${book.coverUrl}" alt="Couverture de ${escapeHtml(book.title)}" loading="lazy" decoding="async" class="${className}">`;
      }
      return `<div class="no-cover ${className}">Sans couverture</div>`;
    }

    function escapeHtml(value) {
      return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
    }

    function metaLine(book) {
      const bits = [];
      if (book.author) bits.push(book.author);
      if (book.category) bits.push(CATEGORY_LABELS[book.category] || book.category);
      if (book.type === "bd" && book.bd_style) bits.push(BD_STYLE_LABELS[book.bd_style] || book.bd_style);
      if (book.series) bits.push(book.series_index ? `${book.series} #${book.series_index}` : book.series);
      return bits.map(escapeHtml).join(" · ");
    }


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


    async function openProfilePrefs() {
      const data = await api("/api/profile-settings");
      state.profileSettings = data.profiles || [];
      renderProfilePrefs();
      els.profilePrefsDialog.showModal();
    }

    function renderProfilePrefs() {
      els.profilePrefsBody.innerHTML = "";

      for (const setting of state.profileSettings) {
        const wrap = document.createElement("div");
        wrap.className = "inline-admin";
        wrap.dataset.profile = setting.profile;

        wrap.innerHTML = `
          <h3>${escapeHtml(setting.profile)}</h3>
          <div class="inline-admin-grid">
            <label>Catégorie préférée
              <select data-field="preferredCategory">
                <option value="">Aucune</option>
                <option value="enfants">Enfants</option>
                <option value="ado">Ado</option>
                <option value="tout public">Tout public</option>
              </select>
            </label>
            <label>Style préféré
              <select data-field="preferredBdStyle">
                <option value="">Aucun</option>
                <option value="humour">Humour</option>
                <option value="aventure">Aventure</option>
                <option value="sorcellerie">Sorcellerie</option>
                <option value="fantastique">Fantastique</option>
                <option value="policier">Policier</option>
                <option value="science fiction">Science-fiction</option>
                <option value="éducatif">Éducatif</option>
                <option value="historique">Historique</option>
                <option value="autre">Autre</option>
              </select>
            </label>
          </div>
          <label>Séries recommandées, une par ligne
            <textarea data-field="recommendedSeries" placeholder="Sorceline&#10;Brume&#10;Achille Talon"></textarea>
          </label>
        `;

        wrap.querySelector('[data-field="preferredCategory"]').value = setting.preferredCategory || "";
        wrap.querySelector('[data-field="preferredBdStyle"]').value = setting.preferredBdStyle || "";
        wrap.querySelector('[data-field="recommendedSeries"]').value = (setting.recommendedSeries || []).join("\n");

        els.profilePrefsBody.appendChild(wrap);
      }
    }

    async function saveProfilePrefs() {
      const blocks = [...els.profilePrefsBody.querySelectorAll(".inline-admin")];

      for (const block of blocks) {
        const targetProfile = block.dataset.profile;
        const preferredCategory = block.querySelector('[data-field="preferredCategory"]').value;
        const preferredBdStyle = block.querySelector('[data-field="preferredBdStyle"]').value;
        const recommendedSeries = block.querySelector('[data-field="recommendedSeries"]').value
          .split(/\r?\n/)
          .map(s => s.trim())
          .filter(Boolean);

        await api("/api/profile-settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profile: state.profile,
            targetProfile,
            preferredCategory,
            preferredBdStyle,
            recommendedSeries
          })
        });
      }

      els.profilePrefsDialog.close();
      await applyProfileDefaultFilters();
      await loadBooks(true);
      els.notice.innerHTML = "Préférences enregistrées et actualisées.";
    }


    function updateExportBar() {
      const count = state.selectedExportIds.size;
      els.exportBar.classList.toggle("visible", count > 0);
      els.exportInfo.textContent = `${count} ouvrage${count > 1 ? "s" : ""} sélectionné${count > 1 ? "s" : ""}`;
      els.exportSelected.disabled = count === 0;
      els.clearExportSelection.disabled = count === 0;
    }

    async function exportSelectedBooks() {
      const ids = [...state.selectedExportIds];
      if (!ids.length) return;
      els.exportSelected.disabled = true;
      els.exportSelected.textContent = "Export en cours…";
      try {
        const result = await api("/api/export", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: state.profile, bookIds: ids })
        });
        els.notice.innerHTML = `Export terminé : <strong>${result.copiedCount}</strong> fichier(s) copié(s) vers le dossier d’export${result.skippedCount ? `, <strong>${result.skippedCount}</strong> ignoré(s)` : ""}.`;
        state.selectedExportIds.clear();
        updateExportBar();
        await loadBooks(true);
      } catch (err) {
        console.error(err);
        els.notice.textContent = "Export impossible. Vérifie les droits d’écriture du dossier d’export configuré.";
      } finally {
        els.exportSelected.disabled = false;
        els.exportSelected.textContent = "Exporter vers Téléchargements/export";
      }
    }

    function clearExportSelection() {
      state.selectedExportIds.clear();
      updateExportBar();
      loadBooks(true);
    }

    els.closeSuggest.addEventListener("click", closeSuggestions);
    els.exportSelected.addEventListener("click", exportSelectedBooks);
    els.clearExportSelection.addEventListener("click", clearExportSelection);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeSuggestions();
    });

    els.search.addEventListener("input", () => debounceLoad(true));
    els.categoryFilter.addEventListener("change", () => debounceLoad(true));
    els.typeFilter.addEventListener("change", () => {
      updateStyleFilterOptions();
      els.bdStyleFilter.value = "";
      debounceLoad(true);
    });
    els.bdStyleFilter.addEventListener("change", () => debounceLoad(true));
    els.readFilter.addEventListener("change", () => debounceLoad(true));
    els.fileFormatFilter.addEventListener("change", () => debounceLoad(true));
    els.duplicateFilter.addEventListener("change", () => debounceLoad(true));
    els.sortMode.addEventListener("change", () => debounceLoad(true));
    els.adminHiddenFilter.addEventListener("change", () => debounceLoad(true));

    els.reset.addEventListener("click", () => {
      state.seriesBrowse = false;
      document.getElementById("v61Shelf").hidden = true;
      window.CharlyKindle?.setActive?.(false);
      els.search.value = "";
      els.categoryFilter.value = "";
      els.typeFilter.value = "";
      els.bdStyleFilter.value = "";
      els.readFilter.value = "unread";
      els.fileFormatFilter.value = "";
      els.duplicateFilter.value = "";
      els.sortMode.value = "added_desc";
      els.adminHiddenFilter.value = "0";
      loadBooks(true);
    });

    els.loadMore.addEventListener("click", () => loadBooks(false));

    els.cancelEdit.addEventListener("click", () => els.editDialog.close());
    els.saveEdit.addEventListener("click", saveEdit);
    els.bulkSeriesBtn.addEventListener("click", () => openBulkSeries());
    els.categoryManagerBtn.addEventListener("click", openCategoryManager);
    els.stylesManagerBtn.addEventListener("click", () => openStylesManager());
    els.addBookStyleBtn.addEventListener("click", createBookStyle);
    els.newBookStyleName.addEventListener("keydown", e => { if (e.key === "Enter") createBookStyle(); });
    els.applyAuthorStyleBtn.addEventListener("click", applyAuthorStyle);
    els.closeStylesManager.addEventListener("click", () => els.stylesManagerDialog.close());
    els.styleManagerAuthor.addEventListener("input", () => {
      const author = els.styleManagerAuthor.value.trim();
      els.styleManagerAuthorInfo.textContent = author ? `Les livres de ${author} recevront le style sélectionné.` : "Saisis un auteur pour associer un style à tous ses livres.";
    });
    els.metadataBooksBtn.addEventListener("click", verifyAllBooksMetadata);
    els.closeCategoryManager.addEventListener("click", () => els.categoryManagerDialog.close());
    els.categoryManagerSelect.addEventListener("change", () => { els.renameCategoryName.value = els.categoryManagerSelect.value; });
    els.addCategoryBtn.addEventListener("click", addCategory);
    els.renameCategoryBtn.addEventListener("click", renameCategory);
    els.assignSeriesBtn.addEventListener("click", assignSeriesToCategory);
    els.searchCategoryBooksBtn.addEventListener("click", searchCategoryBooks);
    els.categoryBookSearch.addEventListener("keydown", e => { if(e.key === "Enter") searchCategoryBooks(); });
    els.assignSelectedBooksBtn.addEventListener("click", assignSelectedBooks);
    els.profilePrefsBtn.addEventListener("click", openProfilePrefs);
    els.cancelProfilePrefs.addEventListener("click", () => els.profilePrefsDialog.close());
    els.saveProfilePrefs.addEventListener("click", saveProfilePrefs);
    els.cancelBulkSeries.addEventListener("click", () => els.bulkSeriesDialog.close());
    els.saveBulkSeries.addEventListener("click", saveBulkSeries);

    els.coversAutoBtn.addEventListener("click", async () => {
      if (!isAdmin()) return;
      if (!confirm("Rechercher automatiquement les couvertures manquantes sur Internet ?")) return;
      els.coversAutoBtn.disabled = true;
      els.notice.textContent = "Recherche des couvertures manquantes…";
      try {
        const result = await api("/api/admin/covers-auto", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: state.profile, limit: 200 })
        });
        const found = result.results.filter(r => r.found).length;
        els.notice.innerHTML = `<strong>${found}</strong> couverture(s) récupérée(s) sur ${result.total} ouvrage(s) sans couverture.`;
        await loadBooks(true);
      } catch (err) { alert(err.message); }
      finally { els.coversAutoBtn.disabled = false; }
    });

    els.scan.addEventListener("click", async () => {
      els.scan.disabled = true;
      els.notice.innerHTML = "Scan en cours…";
      try {
        const result = await api("/api/scan", { method: "POST" });
        state.seriesNames = [];
        await loadBooks(true);
        els.notice.innerHTML = `Scan terminé : <strong>${result.count}</strong> ouvrage(s) indexé(s).`;
      } catch (err) {
        console.error(err);
        els.notice.textContent = "Erreur pendant le scan. Vérifie le chemin local et les droits d’accès.";
      } finally {
        els.scan.disabled = false;
      }
    });

    window.charlySetSeriesBrowse = value => {state.seriesBrowse=Boolean(value);};
    document.getElementById('v6Surprise').addEventListener('click', async () => {
      // Tirage dans les ouvrages accessibles, non lus, sans charger toute la bibliothèque.
      const params = new URLSearchParams(queryParams(0));
      params.set('readFilter','unread'); params.set('limit','1'); params.set('offset','0');
      const first = await api(`/api/books?${params}`);
      if (!first.total) { els.notice.textContent='Aucun ouvrage non lu correspondant aux filtres.'; return; }
      params.set('offset',String(Math.floor(Math.random()*first.total)));
      const data = await api(`/api/books?${params}`);
      if (data.items[0]) (window.CharlyV8 ? window.CharlyV8.openBook(data.items[0]) : openSuggestions(data.items[0]));
    });
    document.getElementById('v6Series').addEventListener('click', () => {
      openDiscoveryShelf('series');
    });
    // Exploration sur la totalité de la base, et non sur les seules cartes de la page.
    async function openDiscoveryShelf(mode) {
      const shelf = document.getElementById('v61Shelf');
      shelf.hidden = false;
      shelf.innerHTML = '<p>Chargement de la bibliothèque…</p>';
      try {
        const params = new URLSearchParams({profile:state.profile,mode});
        if (els.typeFilter.value) params.set('type',els.typeFilter.value);
        const data = await api(`/api/discovery?${params}`);
        const items = data.items || [];
        shelf.replaceChildren();
        const heading=document.createElement('div');heading.className='v61-shelf-heading';
        heading.textContent=(mode==='series'?'Séries disponibles':'Auteurs disponibles')+` · ${items.length}`;
        const close=document.createElement('button');close.textContent='✕ Fermer';close.onclick=()=>{shelf.hidden=true};heading.appendChild(close);
        shelf.appendChild(heading);
        const search=document.createElement('input');search.type='search';search.placeholder=mode==='series'?'Filtrer les séries…':'Filtrer les auteurs…';search.setAttribute('aria-label',search.placeholder);shelf.appendChild(search);
        const grid=document.createElement('div');grid.className='v61-shelf-grid';shelf.appendChild(grid);
        const draw=()=>{
          grid.replaceChildren();
          const q=search.value.trim().toLocaleLowerCase('fr');
          for (const item of items.filter(x=>x.name.toLocaleLowerCase('fr').includes(q)).slice(0,150)) {
            const btn=document.createElement('button');btn.className='v61-shelf-item';
            const title=document.createElement('strong');title.textContent=item.name;
            const sub=document.createElement('small');sub.textContent=`${item.count} ouvrage${item.count>1?'s':''} · ${item.unread} à lire`;
            btn.append(title,sub);
            btn.onclick=()=>{
              if(mode==='series')openSeriesPanel(item.name);
              else {els.search.value=item.name;state.seriesBrowse=false;loadBooks(true);shelf.hidden=true;window.charlyNav?.jump();}
            };
            grid.appendChild(btn);
          }
        };
        search.addEventListener('input',draw);draw();search.focus();
      }catch(e){shelf.textContent='Impossible de charger les résultats : '+e.message;}
    }
    document.getElementById('v61Authors').addEventListener('click',()=>openDiscoveryShelf('authors'));
    document.getElementById('v61Unread').addEventListener('click',()=>window.charlyNav.setView(isAdmin()?'unread':state.readerType));
    document.getElementById('v61All').addEventListener('click',()=>{els.readFilter.value='';state.seriesBrowse=false;loadBooks(true);window.charlyNav.jump();});
    document.getElementById('v6Recommended').addEventListener('click', async () => {
      const data = await api('/api/profile-settings');
      const setting = (data.profiles || []).find(p=>p.profile===state.profile);
      const list = document.getElementById('v6RecommendedList');
      list.replaceChildren();
      const series = setting?.recommendedSeries || [];
      if (!series.length) { list.textContent='Aucune série recommandée configurée pour ce profil.'; }
      for (const name of series) {
        const btn=document.createElement('button');btn.type='button';btn.textContent='📚 '+name;
        btn.addEventListener('click',()=>openSeriesPanel(name));list.appendChild(btn);
      }
      list.hidden = !list.hidden;
    });


    // ===== Navigation unique (v7.22) =====
    // Source de vérité : l'état des filtres. La barre latérale, le titre, les onglets Livres/BD
    // et le compteur de filtres en sont déduits, quel que soit l'élément qui a changé l'état.
    const NAV_TITLES = {accueil:'Accueil', all:'Toute la bibliothèque', unread:'À découvrir', livre:'Livres', bd:'Bandes dessinées', series:'Séries', kindle:'Livres sur la liseuse'};
    const navToolbar = document.getElementById('v3Toolbar');
    const navToggle = document.getElementById('v3FiltersToggle');

    function currentView() {
      if (window.CharlyKindle?.isActive?.()) return 'kindle';
      if (state.home) return 'accueil';
      if (state.seriesBrowse) return 'series';
      const type = isAdmin() ? els.typeFilter.value : state.readerType;
      if (type === 'livre' || type === 'bd') return type;
      return els.readFilter.value === 'unread' ? 'unread' : 'all';
    }
    function activeFilterCount() {
      let n = 0;
      if (els.categoryFilter.value) n++;
      if (els.bdStyleFilter.value) n++;
      if (els.fileFormatFilter.value) n++;
      if (els.duplicateFilter.value) n++;
      if (['read', 'wish', 'reading', 'loved'].includes(els.readFilter.value)) n++;
      if (isAdmin() && els.adminHiddenFilter.value === '1') n++;
      if (els.sortMode.value && !['added_desc', 'series'].includes(els.sortMode.value)) n++;
      return n;
    }
    function syncNav() {
      const view = currentView();
      document.querySelectorAll('.v3-nav[data-view]').forEach(b => {
        const on = b.dataset.view === view;
        b.classList.toggle('active', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
      const q = els.search.value.trim();
      document.getElementById('v3PageTitle').textContent = NAV_TITLES[view] + (q && view !== 'kindle' ? ` · « ${q} »` : '');
      document.querySelectorAll('#readerTypeTabs button').forEach(b => b.classList.toggle('active', b.dataset.readerType === state.readerType));
      const n = activeFilterCount();
      navToolbar.classList.toggle('v3-has-filters', n > 0);
      const open = navToolbar.classList.contains('v3-expanded');
      navToggle.textContent = open ? '✕ Masquer les filtres' : (n ? `⚙ Filtres · ${n}` : '⚙ Filtres');
      navToggle.setAttribute('aria-expanded', String(open));
    }
    function jumpToCatalog() {
      document.querySelector('.v3-search-head')?.scrollIntoView({behavior:'smooth', block:'start'});
    }
    function setReaderType(type) {
      state.readerType = type;
      els.typeFilter.value = type;
      updateStyleFilterOptions();
    }
    function setView(view, opts = {}) {
      if (!NAV_TITLES[view]) return;
      if (!isAdmin() && (view === 'all' || view === 'unread')) view = state.readerType;
      // v8.2 : page d'accueil en rangées (charly-v82.js)
      if (view === 'accueil') {
        window.CharlyKindle?.setActive?.(false);
        state.home = true;
        window.CharlyHome?.show();
        syncNav();
        if (opts.hash !== false && location.hash.slice(1) !== 'accueil') history.pushState(null, '', '#accueil');
        if (opts.scroll !== false) window.scrollTo({top: 0, behavior: 'smooth'});
        return;
      }
      if (state.home) { state.home = false; window.CharlyHome?.hide(); }
      if (view === 'kindle') {
        window.CharlyKindle?.setActive?.(true);
        syncNav();
        if (opts.hash !== false && location.hash.slice(1) !== 'kindle') history.pushState(null, '', '#kindle');
        return;
      }
      window.CharlyKindle?.setActive?.(false);
      document.getElementById('v61Shelf').hidden = true;
      document.getElementById('v6RecommendedList').hidden = true;
      state.seriesBrowse = view === 'series';
      els.search.value = '';
      els.bdStyleFilter.value = '';
      if (view === 'livre' || view === 'bd') {
        if (isAdmin()) { els.typeFilter.value = view; updateStyleFilterOptions(); } else setReaderType(view);
      } else if (view === 'all' || view === 'unread') {
        els.typeFilter.value = '';
        updateStyleFilterOptions();
        els.readFilter.value = view === 'unread' ? 'unread' : '';
      }
      if (view === 'series') els.sortMode.value = 'series';
      else if (els.sortMode.value === 'series') els.sortMode.value = 'added_desc';
      if (opts.hash !== false && location.hash.slice(1) !== view) history.pushState(null, '', '#' + view);
      loadBooks(true);
      if (opts.scroll !== false) jumpToCatalog();
    }
    function setType(value) {
      if (!isAdmin()) { if (value) setView(value); return; }
      els.typeFilter.value = value;
      updateStyleFilterOptions();
      els.bdStyleFilter.value = '';
      state.seriesBrowse = false;
      loadBooks(true);
      jumpToCatalog();
    }
    window.charlyNav = {setView, setType, sync: syncNav, jump: jumpToCatalog, openBook: book => (window.CharlyV8 ? window.CharlyV8.openBook(book) : openSuggestions(book)), openSeries: name => openSeriesPanel(name), isAdmin: () => isAdmin()};
    // v8.0 : points d'accès utilisés par la fiche livre et « Mes lectures » (charly-v8.js).
    window.charlyHost = {
      get state() { return state; }, els, isAdmin, openEdit, openSeriesPanel,
      searchFor(q) { window.CharlyKindle?.setActive?.(false); state.seriesBrowse = false; els.search.value = q; els.bdStyleFilter.value = ''; loadBooks(true); syncNav(); jumpToCatalog(); },
      filterCategory(c) { state.seriesBrowse = false; els.search.value = ''; els.categoryFilter.value = c; loadBooks(true); syncNav(); jumpToCatalog(); },
      filterTheme(t) { state.seriesBrowse = false; els.search.value = ''; setupThemeFilter(); const sel = document.getElementById('themeFilter'); if (sel) { if (![...sel.options].some(o => o.value === t)) sel.add(new Option(t, t)); sel.value = t; } loadBooks(true); syncNav(); jumpToCatalog(); },
      ageLabel(c) { return state.ageLabels?.[c] || c; },
      async refreshThemes() { try { const c = await api('/api/config'); state.themes = Array.isArray(c.themes) ? c.themes : []; setupThemeFilter(); } catch {} },
      genreLabel(g) { return state.genres?.find(x => x.key === g)?.label || g; },
      filterStyle(type, style) {
        state.seriesBrowse = false; els.search.value = '';
        if (isAdmin()) els.typeFilter.value = type; else setReaderType(type);
        updateStyleFilterOptions(); els.bdStyleFilter.value = style; loadBooks(true); syncNav(); jumpToCatalog();
      },
      reload() { loadBooks(true); },
      removeBook(id) { state.books = state.books.filter(b => String(b.id) !== String(id)); state.total = Math.max(0, state.total - 1); updateResultLine(); }
    };

    document.querySelectorAll('.v3-nav[data-view]').forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.view)));
    navToggle.addEventListener('click', () => { navToolbar.classList.toggle('v3-expanded'); syncNav(); });
    // Tout changement de filtre ou de recherche remet la navigation à jour.
    [els.typeFilter, els.readFilter, els.categoryFilter, els.bdStyleFilter, els.fileFormatFilter, els.duplicateFilter, els.sortMode, els.adminHiddenFilter]
      .forEach(el => el.addEventListener('change', syncNav));
    // Taper une recherche depuis l'accueil bascule vers le catalogue.
    els.search.addEventListener('input', () => { if (state.home && els.search.value.trim()) { state.home = false; window.CharlyHome?.hide(); } });
    els.search.addEventListener('input', syncNav);
    // Les onglets Livres/BD des lecteurs passent par la même logique que la barre latérale.
    document.querySelectorAll('#readerTypeTabs button').forEach(b => b.addEventListener('click', () => {
      if (location.hash.slice(1) !== b.dataset.readerType) history.replaceState(null, '', '#' + b.dataset.readerType);
      syncNav();
    }));
    // Bouton Précédent / Suivant du navigateur et liens directs (#bd, #series, #kindle…).
    function applyHash(first) {
      const v = location.hash.slice(1);
      // Ne rien faire si la vue demandée est déjà affichée : on ne perd pas la recherche en cours.
      if (NAV_TITLES[v] && (first || v !== currentView())) setView(v, {hash: false, scroll: !first});
      // v8.2 : sans destination explicite, on arrive sur l'accueil.
      else if ((first && !NAV_TITLES[v]) || (!v && currentView() !== 'accueil')) setView('accueil', {hash: false, scroll: !first});
    }
    window.addEventListener('hashchange', () => applyHash(false));
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (window.CharlyUI?.openPalette) window.CharlyUI.openPalette(); else { els.search.focus(); jumpToCatalog(); } }
    });
    // La liseuse a besoin de resynchroniser le titre quand on l'active/désactive.

    init().then(() => { applyHash(true); syncNav(); }).catch(err => {
      console.error(err);
      els.notice.textContent = "Impossible de démarrer l’interface.";
    });
  
