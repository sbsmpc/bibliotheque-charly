/* Charly — fenêtres d'édition de l'administrateur dans le catalogue : fiche, série, genres d'un
   auteur (9.1, découpage de charly-app.js). install(ctx) reçoit l'état et les fonctions de la page. */
(() => {
'use strict';
window.CharlyEditDialogs = {
  install(ctx) {
  const { els, state, api, bookStyleLabel, getAllBookStyles, getSeriesStats, isAdmin, loadBooks, refreshAfterEdit, refreshBookStyleSelect, refreshStylesManager, saveCustomBookStyles, updateEditStyleSelect, updateStyleFilterOptions } = ctx;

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
      const cats = [...new Set(stats.items.map(b => state.ageLabels?.[b.category] || CATEGORY_LABELS[b.category] || b.category).filter(Boolean))];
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

  return { openEdit, saveEdit, toggleHidden, refreshSeriesDatalist, openBulkSeries, openStylesManager, createBookStyle, setBookStyleForAuthor, applyAuthorStyle, saveBulkSeries };
  }
};
})();
