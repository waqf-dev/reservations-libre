// Réservations libre : appli des responsables (accueil, liste, champs, pointage, liaisons, comptes, structure).
(async function () {
  "use strict";
  const C = window.CHAMPS, esc = C.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const main = $("#main");
  let STR = await window.MARQUE;
  let MOI = null, EVTS = [], EVT = null, CHAMPS = [], RESAS = [], TAB = "accueil", minuteur = null;

  // ---------------------------------------------------------------- Outils d'affichage
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const msg = (el, texte, ok) => { el.innerHTML = ""; if (texte) { const d = h(`<div class="msg ${ok ? "ok" : "err"}"></div>`); d.textContent = texte; el.append(d); } };
  function feuille(html, large) {
    const fond = $("#sheet"), corps = $("#sheet-body");
    corps.style.maxWidth = large ? "860px" : "640px"; corps.innerHTML = html; fond.hidden = false;
    const fermer = () => { fond.hidden = true; corps.innerHTML = ""; };
    fond.onclick = (e) => { if (e.target === fond) fermer(); };
    $$("[data-fermer]", corps).forEach((b) => (b.onclick = fermer));
    return { corps, fermer };
  }
  function demander(question, bouton = "Confirmer", danger = true) {
    return new Promise((ok) => {
      const f = feuille(`<h2 style="font-size:18px">Confirmer</h2><p>${esc(question)}</p><div class="toolbar"><button class="btn" data-fermer>Retour</button><span class="grow"></span><button class="btn ${danger ? "danger" : "primary"}" id="dm-ok">${esc(bouton)}</button></div>`);
      $("#dm-ok", f.corps).onclick = () => { f.fermer(); ok(true); };
      $$("[data-fermer]", f.corps).forEach((b) => b.addEventListener("click", () => ok(false)));
    });
  }
  const nomResa = (r) => {
    const t = CHAMPS.filter((c) => c.type === "texte").slice(0, 2).map((c) => r.donnees[c.cle]).filter(Boolean).join(" ");
    return t || "Réservation n° " + r.numero;
  };
  const dateFr = (d) => (d ? C.afficher("date", d) : "");

  // ---------------------------------------------------------------- Connexion
  if (!DB.live) $("#demo").hidden = false;
  async function demarrer() {
    const s = await DB.session();
    if (!s) return ecranConnexion();
    MOI = await DB.moi();
    $("#login").hidden = true; $("#tabs").hidden = false; $("#logout").hidden = false; $("#evt-bar").hidden = false;
    $('[data-tab="structure"]').hidden = !MOI.admin;
    majOngletsModules();
    await chargerEvenements();
    afficher(TAB);
  }
  function majOngletsModules() {
    $('[data-tab="liaisons"]').hidden = !(MOI && MOI.admin && (STR.mod_google || STR.mod_liaison));
    $('[data-tab="pointage"]').hidden = STR.mod_pointage === false;
  }
  async function ecranConnexion() {
    $("#login").hidden = false;
    const premier = await DB.besoinPremierCompte().catch(() => false);
    $("#login-titre").textContent = premier ? "Créer le compte administrateur" : "Connexion";
    $("#login-aide").hidden = !premier; $("#login-nom-zone").hidden = !premier;
    $("#login-btn").textContent = premier ? "Créer le compte" : "Se connecter";
    $("#login-form").onsubmit = async (e) => {
      e.preventDefault(); const m = $("#login-msg"); msg(m, "");
      try {
        if (premier) await DB.premierCompte($("#login-tel").value, $("#login-nom").value, $("#login-pw").value);
        await DB.signIn($("#login-tel").value, $("#login-pw").value);
        await demarrer();
      } catch (x) { msg(m, x.message); }
    };
  }
  $("#logout").onclick = async () => { await DB.signOut(); location.reload(); };

  // ---------------------------------------------------------------- Événements
  async function chargerEvenements(garder) {
    EVTS = await DB.evenements();
    const pref = garder || localStorage.getItem("reservations_evt");
    EVT = EVTS.find((e) => e.id === pref) || EVTS.find((e) => !e.archive) || EVTS[0] || null;
    const sel = $("#evt-sel");
    sel.innerHTML = EVTS.length ? EVTS.map((e) => `<option value="${e.id}">${esc(e.nom)}${e.date_evt ? " — " + dateFr(e.date_evt) : ""}${e.archive ? " (archivé)" : ""}</option>`).join("") : '<option value="">Aucun événement</option>';
    if (EVT) sel.value = EVT.id;
    await chargerEvt();
  }
  async function chargerEvt() {
    if (EVT) localStorage.setItem("reservations_evt", EVT.id);
    [CHAMPS, RESAS] = EVT ? await Promise.all([DB.champs(EVT.id), DB.reservations(EVT.id)]) : [[], []];
  }
  $("#evt-sel").onchange = async (e) => { EVT = EVTS.find((x) => x.id === e.target.value) || null; await chargerEvt(); afficher(TAB); };
  $("#evt-nouveau").onclick = () => ficheEvenement(null);

  function ficheEvenement(ev) {
    const modeles = Object.entries(C.MODELES).map(([k, m]) => `<option value="${k}">${esc(m.nom)}</option>`).join("");
    const autres = EVTS.filter((e) => !ev || e.id !== ev.id).map((e) => `<option value="evt:${e.id}">Copier les champs de « ${esc(e.nom)} »</option>`).join("");
    const f = feuille(`<h2 style="font-size:18px">${ev ? "Modifier l'événement" : "Nouvel événement"}</h2>
      <label class="f">Nom</label><input type="text" id="ev-nom" maxlength="120" value="${esc(ev?.nom)}" placeholder="ex. Repas du 12 mars">
      <div class="row2"><div><label class="f">Date</label><input type="date" id="ev-date" value="${esc(ev?.date_evt)}"></div>
      <div><label class="f">Lieu</label><input type="text" id="ev-lieu" value="${esc(ev?.lieu)}"></div></div>
      <label class="f">Note</label><textarea id="ev-note" rows="2">${esc(ev?.note)}</textarea>
      ${ev ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="ev-archive" ${ev.archive ? "checked" : ""}> Archivé (le pointage et les liaisons sont coupés)</label>`
        : `<label class="f">Champs à remplir</label><select id="ev-modele">${modeles}${autres}</select><p class="muted small">Vous pourrez ajouter, retirer ou renommer les champs ensuite.</p>`}
      <div id="ev-msg"></div>
      <div class="toolbar" style="margin-top:12px">${ev && MOI.admin ? '<button class="btn danger" id="ev-suppr">Supprimer</button>' : ""}<button class="btn" data-fermer>Annuler</button><span class="grow"></span><button class="btn primary" id="ev-ok">Enregistrer</button></div>`);
    $("#ev-ok", f.corps).onclick = async () => {
      try {
        const e = await DB.enregistrerEvenement({ id: ev?.id, nom: $("#ev-nom").value, date_evt: $("#ev-date").value, lieu: $("#ev-lieu").value, note: $("#ev-note").value, archive: ev ? $("#ev-archive").checked : false });
        if (!ev) {
          const m = $("#ev-modele").value; let liste;
          if (m.startsWith("evt:")) liste = (await DB.champs(m.slice(4))).map(({ libelle, type, obligatoire, options, visible_pointage, liaison }) => ({ libelle, type, obligatoire, options, visible_pointage, liaison }));
          else liste = C.MODELES[m].champs;
          await DB.definirChamps(e.id, liste.length ? liste : C.MODELES.simple.champs);
        }
        f.fermer(); await chargerEvenements(e.id); afficher(ev ? TAB : "champs");
      } catch (x) { msg($("#ev-msg"), x.message); }
    };
    const s = $("#ev-suppr", f.corps);
    if (s) s.onclick = async () => {
      f.fermer();
      if (!(await demander(`Supprimer « ${ev.nom} » avec ses ${RESAS.length} réservation(s), ses champs et ses codes ? C'est définitif : exportez d'abord la liste si besoin.`, "Supprimer définitivement"))) return;
      try { await DB.supprimerEvenement(ev.id); localStorage.removeItem("reservations_evt"); await chargerEvenements(); afficher("accueil"); } catch (x) { alerteErreur(x); }
    };
  }
  function alerteErreur(x) { feuille(`<h2 style="font-size:18px">Erreur</h2><div class="msg err">${esc(x.message)}</div><div class="toolbar"><span class="grow"></span><button class="btn primary" data-fermer>Fermer</button></div>`); }

  // ---------------------------------------------------------------- Onglets
  $$("#tabs button").forEach((b) => (b.onclick = () => afficher(b.dataset.tab)));
  function afficher(t) {
    TAB = t; $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    clearInterval(minuteur); minuteur = null;
    const sansEvt = ["accueil", "liste", "champs", "pointage"].includes(t) && !EVT;
    if (sansEvt) { main.innerHTML = `<div class="card empty"><p>Aucun événement pour l'instant.</p><button class="btn primary" id="premier-evt">＋ Créer un événement</button></div>`; $("#premier-evt").onclick = () => ficheEvenement(null); return; }
    ({ accueil: rAccueil, liste: rListe, champs: rChamps, pointage: rPointage, liaisons: rLiaisons, resp: rResp, structure: rStructure })[t]();
    if (t === "accueil" || t === "liste") minuteur = setInterval(rafraichir, 5000);
  }
  // Relecture régulière (les bénévoles pointent en même temps sur leurs téléphones)
  async function rafraichir() {
    if (document.hidden || !EVT || !$("#sheet").hidden) return;
    try { const n = await DB.reservations(EVT.id); if (JSON.stringify(n) !== JSON.stringify(RESAS)) { RESAS = n; TAB === "accueil" ? rAccueil() : majListe(); } } catch (e) { /* réseau : on réessaie */ }
  }

  // ---------------------------------------------------------------- Accueil
  function rAccueil() {
    const n = RESAS.length, arr = RESAS.filter((r) => r.arrive_le).length, verif = RESAS.filter((r) => r.a_verifier).length;
    const pct = n ? Math.round((arr / n) * 100) : 0;
    const tuile = (l, v, hint, extra = "") => `<div class="tuile"><div class="tu-l">${esc(l)}</div><div class="tu-v">${v}</div>${hint ? `<div class="tu-h">${hint}</div>` : ""}${extra}</div>`;
    let t = tuile("Réservations", n, EVT.date_evt ? "le " + dateFr(EVT.date_evt) + (EVT.lieu ? " · " + esc(EVT.lieu) : "") : esc(EVT.lieu || ""));
    if (STR.mod_pointage !== false) {
      t += tuile("Arrivés", arr, pct + " %", `<div class="prog"><div style="width:${pct}%"></div></div>`);
      t += tuile("Pas encore arrivés", n - arr, "");
    }
    for (const c of CHAMPS) {
      const vals = RESAS.map((r) => r.donnees[c.cle]);
      if (c.type === "montant" || c.type === "nombre") {
        const tot = vals.reduce((s, v) => s + (typeof v === "number" ? v : 0), 0);
        const totA = RESAS.filter((r) => r.arrive_le).reduce((s, r) => s + (typeof r.donnees[c.cle] === "number" ? r.donnees[c.cle] : 0), 0);
        const f = (x) => (c.type === "montant" ? C.eur(x) : x.toLocaleString("fr-FR"));
        t += tuile(c.libelle + " (total)", f(tot), STR.mod_pointage !== false && c.type === "nombre" ? "dont arrivés : " + f(totA) : vals.filter((v) => typeof v === "number" && v > 0).length + " réservation(s) concernée(s)");
      } else if (c.type === "case") {
        t += tuile(c.libelle, vals.filter((v) => v === true).length, "sur " + n);
      } else if (c.type === "choix") {
        const rep = {}; vals.forEach((v) => { if (v) rep[v] = (rep[v] || 0) + 1; });
        t += tuile(c.libelle, Object.values(rep).reduce((a, b) => a + b, 0), "", `<div class="repart">${Object.entries(rep).map(([k, v]) => `<span class="badge b-gris">${esc(k)} : ${v}</span>`).join("")}</div>`);
      }
    }
    if (verif) t += `<button class="tuile" id="tu-verif" style="text-align:left"><div class="tu-l">À vérifier</div><div class="tu-v" style="color:var(--or)">${verif}</div><div class="tu-h">réponses du formulaire avec une valeur refusée</div></button>`;
    const dern = RESAS.filter((r) => r.arrive_le).sort((a, b) => b.arrive_le.localeCompare(a.arrive_le)).slice(0, 8);
    main.innerHTML = `<div class="section-title"><h2>${esc(EVT.nom)}</h2></div><div class="tuiles">${t}</div>
      ${STR.mod_pointage !== false ? `<div class="card" style="margin-top:14px"><h3 style="font-size:16px;margin-bottom:8px">Dernières arrivées</h3>${dern.length ? `<table class="t"><tbody>${dern.map((r) => `<tr><td>${C.heure(r.arrive_le)}</td><td>N° ${r.numero}</td><td>${esc(nomResa(r))}</td><td class="muted small">${esc(r.arrive_par)}</td></tr>`).join("")}</tbody></table>` : '<p class="muted">Personne pour l\'instant.</p>'}</div>` : ""}
      <p class="muted small" style="margin-top:10px">Mise à jour automatique toutes les 5 secondes.</p>`;
    const v = $("#tu-verif"); if (v) v.onclick = () => { FILTRE = "verif"; afficher("liste"); };
  }

  // ---------------------------------------------------------------- Liste des réservations
  let FILTRE = "tous", RECH = "";
  function rListe() {
    main.innerHTML = `<div class="toolbar">
        <input type="search" id="l-rech" placeholder="Rechercher (nom, téléphone, n°…)" style="max-width:320px" value="${esc(RECH)}">
        <span class="chip" data-f="tous">Toutes</span>${STR.mod_pointage !== false ? '<span class="chip" data-f="arr">Arrivés</span><span class="chip" data-f="non">Pas encore</span>' : ""}<span class="chip" data-f="verif">À vérifier</span>
        <span class="grow"></span>
        <button class="btn primary" id="l-ajout">＋ Ajouter</button>
        <button class="btn" id="l-import">Importer Excel</button>
        <button class="btn" id="l-export">Exporter Excel</button>
        <button class="btn" id="l-print">Liste papier</button>
      </div><div id="l-info" class="muted small" style="margin:6px 0"></div><div class="tbl-wrap"><table class="t pile" id="l-tab"></table></div>`;
    $("#l-rech").oninput = (e) => { RECH = e.target.value; majListe(); };
    $$("[data-f]").forEach((c) => (c.onclick = () => { FILTRE = c.dataset.f; majListe(); }));
    $("#l-ajout").onclick = () => ficheResa(null);
    $("#l-export").onclick = exporter;
    $("#l-import").onclick = importer;
    $("#l-print").onclick = listePapier;
    majListe();
  }
  function filtrees() {
    const q = C.norm(RECH), qd = RECH.replace(/\D/g, "");
    return RESAS.filter((r) => (FILTRE === "arr" ? r.arrive_le : FILTRE === "non" ? !r.arrive_le : FILTRE === "verif" ? r.a_verifier : true))
      .filter((r) => !q || String(r.numero) === RECH.trim() || C.norm(Object.values(r.donnees).join(" ")).includes(q) || (qd.length >= 3 && Object.values(r.donnees).some((v) => String(v).replace(/\D/g, "").includes(qd))));
  }
  function majListe() {
    const tab = $("#l-tab"); if (!tab) return;
    $$("[data-f]").forEach((c) => c.classList.toggle("on", c.dataset.f === FILTRE));
    const l = filtrees(), visibles = CHAMPS.filter((c) => c.type !== "texte_long");
    $("#l-info").textContent = `${l.length} affichée(s) sur ${RESAS.length}`;
    tab.innerHTML = `<thead><tr><th class="num">N°</th>${visibles.map((c) => `<th>${esc(c.libelle)}</th>`).join("")}${STR.mod_pointage !== false ? "<th>Arrivée</th>" : ""}</tr></thead>
      <tbody>${l.map((r) => `<tr class="clic" data-id="${r.id}"><td class="num" data-label="N°">${r.numero}${r.a_verifier ? ' <span class="badge b-manque" title="Valeur refusée à vérifier">!</span>' : ""}</td>
        ${visibles.map((c) => `<td data-label="${esc(c.libelle)}" class="${c.type === "montant" || c.type === "nombre" ? "num" : ""}">${esc(C.afficher(c.type, r.donnees[c.cle]))}</td>`).join("")}
        ${STR.mod_pointage !== false ? `<td class="arr" data-label="Arrivée"><button class="pastille ${r.arrive_le ? "ok" : ""}" data-arr="${r.id}">${r.arrive_le ? "✓ " + C.heure(r.arrive_le) : "Pointer"}</button></td>` : ""}</tr>`).join("") || `<tr><td colspan="${visibles.length + 2}" class="muted">Aucune réservation.</td></tr>`}</tbody>`;
    $$("tr.clic", tab).forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest("[data-arr]")) ficheResa(RESAS.find((r) => r.id === tr.dataset.id)); }));
    $$("[data-arr]", tab).forEach((b) => (b.onclick = () => basculerArrivee(RESAS.find((r) => r.id === b.dataset.arr))));
  }
  async function basculerArrivee(r) {
    if (r.arrive_le && !(await demander(`Annuler l'arrivée de ${nomResa(r)} (n° ${r.numero}) ?`, "Annuler l'arrivée"))) return;
    try { r.arrive_le = await DB.marquerArrivee(r.id, !r.arrive_le); RESAS = await DB.reservations(EVT.id); TAB === "liste" ? majListe() : rAccueil(); } catch (x) { alerteErreur(x); }
  }

  function saisieChamp(c, v) {
    const id = "c-" + c.cle, val = esc(C.versSaisie(c.type, v)), req = c.obligatoire ? " *" : "";
    const lab = `<label class="f" for="${id}">${esc(c.libelle)}${req}</label>`;
    switch (c.type) {
      case "texte_long": return lab + `<textarea id="${id}" rows="3" maxlength="4000">${val}</textarea>`;
      case "adresse": return lab + `<textarea id="${id}" rows="2" maxlength="300">${val}</textarea>`;
      case "montant": return lab + `<input type="text" inputmode="decimal" id="${id}" value="${val}" placeholder="0,00 €">`;
      case "nombre": return lab + `<input type="text" inputmode="decimal" id="${id}" value="${val}">`;
      case "date": return lab + `<input type="date" id="${id}" value="${val}">`;
      case "heure": return lab + `<input type="time" id="${id}" value="${val}">`;
      case "telephone": return lab + `<input type="tel" inputmode="tel" id="${id}" value="${val}" placeholder="06 12 34 56 78">`;
      case "email": return lab + `<input type="email" id="${id}" value="${val}">`;
      case "choix": return lab + `<select id="${id}"><option value=""></option>${c.options.map((o) => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}${v && !c.options.includes(v) ? `<option selected>${esc(v)}</option>` : ""}</select>`;
      case "case": return `<label class="check" style="margin-top:12px"><input type="checkbox" id="${id}" ${v === true ? "checked" : ""}> ${esc(c.libelle)}</label>`;
    }
    return lab + `<input type="text" id="${id}" value="${val}" maxlength="200">`;
  }
  function ficheResa(r) {
    const brut = r && r.brut ? `<div class="msg err" style="margin-top:10px"><b>Réponses du formulaire à vérifier</b>${(r.brut.erreurs || []).map((e) => `<div class="small">• ${esc(e)}</div>`).join("")}${Object.entries(r.brut.non_ranges || {}).map(([k, v]) => `<div class="small">• ${esc(k)} : ${esc(v)}</div>`).join("")}</div>` : "";
    const f = feuille(`<h2 style="font-size:18px">${r ? "Réservation n° " + r.numero : "Nouvelle réservation"}</h2>
      ${brut}${CHAMPS.map((c) => saisieChamp(c, r ? r.donnees[c.cle] : null)).join("")}
      ${r && STR.mod_pointage !== false ? `<p class="muted small" style="margin-top:10px">${r.arrive_le ? `Arrivé à ${C.heure(r.arrive_le)}${r.arrive_par ? " (pointé par " + esc(r.arrive_par) + ")" : ""}` : "Pas encore arrivé."} · origine : ${{ saisie: "saisie", import: "import Excel", google: "formulaire Google" }[r.source]}</p>` : ""}
      <div id="r-msg"></div>
      <div class="toolbar" style="margin-top:12px">${r ? '<button class="btn danger" id="r-suppr">Supprimer</button>' : ""}<button class="btn" data-fermer>Annuler</button><span class="grow"></span>
      ${r && STR.mod_pointage !== false ? `<button class="btn" id="r-arr">${r.arrive_le ? "Annuler l'arrivée" : "Marquer arrivé"}</button>` : ""}<button class="btn primary" id="r-ok">Enregistrer</button></div>`);
    $("#r-ok", f.corps).onclick = async () => {
      const donnees = {};
      for (const c of CHAMPS) { const el = $("#c-" + CSS.escape(c.cle), f.corps); donnees[c.cle] = c.type === "case" ? el.checked : el.value; }
      try {
        C.nettoyer(CHAMPS, donnees, true); // contrôle immédiat (la base contrôle aussi)
        await DB.enregistrerReservation(EVT.id, { id: r?.id, donnees });
        f.fermer(); RESAS = await DB.reservations(EVT.id); afficher(TAB === "accueil" ? "accueil" : "liste");
      } catch (x) { msg($("#r-msg"), x.message); }
    };
    const s = $("#r-suppr", f.corps);
    if (s) s.onclick = async () => { f.fermer(); if (!(await demander(`Supprimer la réservation n° ${r.numero} (${nomResa(r)}) ?`, "Supprimer"))) return; try { await DB.supprimerReservation(r.id); RESAS = await DB.reservations(EVT.id); majListe(); } catch (x) { alerteErreur(x); } };
    const a = $("#r-arr", f.corps);
    if (a) a.onclick = async () => { f.fermer(); await basculerArrivee(r); };
  }

  // ---- Excel
  const nomFichier = (suffixe) => (EVT.nom + (EVT.date_evt ? " " + EVT.date_evt : "") + " " + suffixe).replace(/[\\/:*?"<>|]+/g, "-") + ".xlsx";
  function exporter() {
    const ent = ["N°", ...CHAMPS.map((c) => c.libelle)]; if (STR.mod_pointage !== false) ent.push("Arrivé", "Heure d'arrivée", "Pointé par");
    const lignes = RESAS.map((r) => {
      const l = [r.numero, ...CHAMPS.map((c) => { const v = r.donnees[c.cle]; return v === undefined || v === null ? "" : c.type === "montant" || c.type === "nombre" ? v : C.afficher(c.type, v); })];
      if (STR.mod_pointage !== false) l.push(r.arrive_le ? "Oui" : "Non", C.heure(r.arrive_le), r.arrive_par || "");
      return l;
    });
    const ws = XLSX.utils.aoa_to_sheet([ent, ...lignes]); ws["!cols"] = ent.map((e) => ({ wch: Math.max(8, e.length + 2) }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Réservations"); XLSX.writeFile(wb, nomFichier("réservations"));
  }
  function importer() {
    const f = feuille(`<h2 style="font-size:18px">Importer un fichier Excel</h2>
      <p>La <b>première ligne</b> doit contenir les noms des colonnes, identiques aux noms des champs (accents et majuscules sans importance) :</p>
      <p class="small">${CHAMPS.map((c) => `<span class="badge b-gris">${esc(c.libelle)}</span>`).join(" ")}</p>
      <p class="small muted">Une colonne <b>N°</b> avec un numéro existant met à jour cette réservation ; sinon la ligne est ajoutée. Les autres colonnes sont ignorées. Les lignes refusées vous sont listées.</p>
      <div class="toolbar"><button class="btn" id="im-modele">Télécharger le modèle</button></div>
      <input type="file" id="im-f" accept=".xlsx,.xls,.csv" style="margin-top:10px"><div id="im-msg"></div>
      <div class="toolbar" style="margin-top:12px"><span class="grow"></span><button class="btn" data-fermer>Fermer</button></div>`);
    $("#im-modele", f.corps).onclick = () => { const ws = XLSX.utils.aoa_to_sheet([["N°", ...CHAMPS.map((c) => c.libelle)]]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Réservations"); XLSX.writeFile(wb, nomFichier("modèle")); };
    $("#im-f", f.corps).onchange = async (e) => {
      const m = $("#im-msg"); msg(m, "Lecture…", true);
      try {
        const wb = XLSX.read(await e.target.files[0].arrayBuffer(), { cellDates: true });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: true });
        if (rows.length < 2) throw new Error("Le fichier ne contient aucune ligne de données.");
        const tete = rows[0].map((x) => C.norm(x));
        const iNum = tete.findIndex((x) => ["n", "no", "numero", "num", "n reservation"].includes(x));
        const cols = CHAMPS.map((c) => ({ c, i: tete.findIndex((x) => x === C.norm(c.libelle) || x === C.norm(c.cle)) })).filter((x) => x.i >= 0);
        if (!cols.length) throw new Error("Aucune colonne ne correspond aux champs de l'événement.");
        const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const lignes = rows.slice(1).map((r, k) => ({ r, ligne: k + 2 })).filter(({ r }) => r.some((v) => String(v).trim() !== "")).map(({ r, ligne }) => ({
          ligne, numero: iNum >= 0 ? r[iNum] : null,
          donnees: Object.fromEntries(cols.map(({ c, i }) => { let v = r[i]; if (v instanceof Date) v = c.type === "heure" ? v.toTimeString().slice(0, 5) : iso(v); return [c.cle, v === "" ? null : v]; })),
        }));
        const res = await DB.importer(EVT.id, lignes);
        RESAS = await DB.reservations(EVT.id); majListe();
        m.innerHTML = `<div class="msg ok">${res.ajoutees} ajoutée(s), ${res.modifiees} mise(s) à jour${res.erreurs.length ? `, <b>${res.erreurs.length} refusée(s)</b>` : ""}.</div>` +
          (res.erreurs.length ? `<div class="msg err">${res.erreurs.slice(0, 50).map((x) => `Ligne ${x.ligne} : ${esc(x.raison)}`).join("<br>")}</div>` : "");
      } catch (x) { msg(m, x.message); }
    };
  }
  function listePapier() {
    const z = $("#print-zone"), cols = CHAMPS.filter((c) => c.type !== "texte_long").slice(0, 6);
    z.innerHTML = `<h2>${esc(EVT.nom)}${EVT.date_evt ? " — " + dateFr(EVT.date_evt) : ""}</h2><p>${esc(STR.nom)} · ${RESAS.length} réservation(s)</p>
      <table class="bord"><thead><tr><th>N°</th>${cols.map((c) => `<th>${esc(c.libelle)}</th>`).join("")}<th>Arrivé</th></tr></thead>
      <tbody>${RESAS.map((r) => `<tr><td>${r.numero}</td>${cols.map((c) => `<td>${esc(C.afficher(c.type, r.donnees[c.cle]))}</td>`).join("")}<td style="width:60px">☐</td></tr>`).join("")}</tbody></table>`;
    document.body.classList.add("printing"); window.print(); document.body.classList.remove("printing");
  }

  // ---------------------------------------------------------------- Événement & champs
  function rChamps() {
    let L = CHAMPS.map((c) => ({ ...c, options: [...(c.options || [])] }));
    main.innerHTML = `<div class="card"><div class="toolbar"><div class="grow"><h2 style="font-size:18px">${esc(EVT.nom)}</h2>
        <div class="muted small">${EVT.date_evt ? dateFr(EVT.date_evt) : "Sans date"}${EVT.lieu ? " · " + esc(EVT.lieu) : ""}${EVT.archive ? " · archivé" : ""}</div></div>
        <button class="btn" id="ev-modif">Modifier l'événement</button></div></div>
      <div class="section-title" style="margin-top:16px"><h2>Champs à remplir</h2></div>
      <p class="muted small">Chaque réservation contient ces champs, dans cet ordre. <b>Visible au pointage</b> : ce que voient les bénévoles (« masqué » : seulement les derniers chiffres).
      ${STR.mod_liaison ? "<b>Transmis</b> : lu par l'outil relié (ex. Aïd)." : ""} Un champ retiré n'est plus affiché (ses valeurs déjà saisies disparaissent à la prochaine modification de la réservation).</p>
      <div id="ch-liste"></div>
      <div class="toolbar" style="margin-top:8px"><button class="btn" id="ch-ajout">＋ Ajouter un champ</button><span class="grow"></span><div id="ch-msg"></div><button class="btn primary" id="ch-ok">Enregistrer les champs</button></div>`;
    $("#ev-modif").onclick = () => ficheEvenement(EVT);
    const types = C.TYPES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("");
    function dessiner() {
      $("#ch-liste").innerHTML = L.map((c, i) => `<div class="champ-l" data-i="${i}">
        <input type="text" data-k="libelle" value="${esc(c.libelle)}" maxlength="80" placeholder="Nom du champ">
        <select data-k="type">${types}</select>
        <label class="check"><input type="checkbox" data-k="obligatoire" ${c.obligatoire ? "checked" : ""}> Obligatoire</label>
        <div class="fl"><button class="btn sm" data-m="-1" title="Monter" ${i === 0 ? "disabled" : ""}>↑</button><button class="btn sm" data-m="1" title="Descendre" ${i === L.length - 1 ? "disabled" : ""}>↓</button><button class="btn sm danger" data-x title="Retirer">✕</button></div>
        ${c.type === "choix" ? `<div class="opts"><input type="text" data-k="options" value="${esc(c.options.join(" ; "))}" placeholder="Choix possibles, séparés par des points-virgules (ex. Espèces ; Chèque ; Virement)"></div>` : ""}
        <div class="reg">${STR.mod_pointage !== false ? `<span>Visible au pointage : <select data-k="visible_pointage"><option value="non">Non</option><option value="oui">Oui</option><option value="masque">Masqué</option></select></span>` : ""}
        ${STR.mod_liaison ? `<label class="check"><input type="checkbox" data-k="liaison" ${c.liaison ? "checked" : ""}> Transmis à l'outil relié</label>` : ""}</div></div>`).join("");
      $$(".champ-l").forEach((d) => {
        const c = L[+d.dataset.i];
        $('[data-k="type"]', d).value = c.type;
        const vp = $('[data-k="visible_pointage"]', d); if (vp) vp.value = c.visible_pointage;
        $$("[data-k]", d).forEach((el) => (el[el.type === "text" ? "oninput" : "onchange"] = () => {
          const k = el.dataset.k; c[k] = el.type === "checkbox" ? el.checked : k === "options" ? el.value.split(/[;\n]/).map((s) => s.trim()).filter(Boolean) : el.value;
          if (k === "type") dessiner();
        }));
        $$("[data-m]", d).forEach((b) => (b.onclick = () => { const i = +d.dataset.i, j = i + +b.dataset.m; [L[i], L[j]] = [L[j], L[i]]; dessiner(); }));
        $("[data-x]", d).onclick = () => { L.splice(+d.dataset.i, 1); dessiner(); };
      });
    }
    $("#ch-ajout").onclick = () => { L.push({ libelle: "", type: "texte", obligatoire: false, options: [], visible_pointage: "non", liaison: false }); dessiner(); $$('.champ-l [data-k="libelle"]').pop().focus(); };
    $("#ch-ok").onclick = async () => {
      $$('.champ-l [data-k="libelle"]').forEach((el) => (L[+el.closest(".champ-l").dataset.i].libelle = el.value));
      try { await DB.definirChamps(EVT.id, L.map(({ cle, libelle, type, obligatoire, options, visible_pointage, liaison }) => ({ cle, libelle, type, obligatoire, options, visible_pointage, liaison })));
        CHAMPS = await DB.champs(EVT.id); L = CHAMPS.map((c) => ({ ...c, options: [...c.options] })); dessiner(); msg($("#ch-msg"), "Champs enregistrés.", true);
      } catch (x) { msg($("#ch-msg"), x.message); }
    };
    dessiner();
  }

  // ---------------------------------------------------------------- Pointage (codes des bénévoles)
  async function rPointage() {
    const codes = await DB.codes(EVT.id);
    const base = location.href.replace(/[^/]*([?#].*)?$/, "") + "pointage.html";
    main.innerHTML = `<div class="card"><h2 style="font-size:18px">Pointage des arrivées le jour J</h2>
      <p>Chaque bénévole ouvre la page de pointage sur son téléphone avec un <b>code à 8 chiffres</b>, sans compte. Plusieurs téléphones peuvent pointer en même temps : tout se synchronise en quelques secondes.
      Le bénévole voit seulement les champs « visibles au pointage » (onglet <b>Événement &amp; champs</b>).</p>
      <div class="toolbar"><input type="text" id="co-nom" placeholder="Nom du poste (ex. Entrée, Accueil 2)" maxlength="60" style="max-width:280px"><button class="btn primary" id="co-ajout">＋ Créer un code</button></div><div id="co-msg"></div></div>
      ${codes.map((c) => `<div class="card" style="margin-top:10px"><div class="toolbar"><div class="grow"><b>${esc(c.nom)}</b> ${c.actif ? '<span class="badge b-ok">actif</span>' : '<span class="badge b-gris">désactivé</span>'}<div class="code8">${c.code.replace(/(\d{4})/, "$1 ")}</div>
        <div class="small muted">${esc(base)}</div></div><div class="qr" id="qr-${c.id}"></div></div>
        <div class="toolbar"><button class="btn sm" data-act="${c.id}">${c.actif ? "Désactiver" : "Réactiver"}</button><button class="btn sm danger" data-sup="${c.id}">Supprimer</button></div></div>`).join("") || '<p class="muted" style="margin-top:10px">Aucun code pour cet événement.</p>'}
      <p class="muted small" style="margin-top:10px">Le QR code ouvre la page de pointage avec le code déjà rempli. Désactivez un code dès qu'il n'est plus utile. Après 20 codes faux en 10 minutes, la page se bloque 10 minutes.</p>`;
    codes.forEach((c) => { if (window.QRCode) new QRCode($("#qr-" + c.id), { text: base + "#code=" + c.code, width: 120, height: 120 }); });
    $("#co-ajout").onclick = async () => { try { await DB.creerCode(EVT.id, $("#co-nom").value.trim()); rPointage(); } catch (x) { msg($("#co-msg"), x.message); } };
    $$("[data-act]").forEach((b) => (b.onclick = async () => { const c = codes.find((x) => x.id === b.dataset.act); await DB.activerCode(c.id, !c.actif); rPointage(); }));
    $$("[data-sup]").forEach((b) => (b.onclick = async () => { if (await demander("Supprimer ce code ? Les téléphones qui l'utilisent ne pourront plus pointer.", "Supprimer")) { await DB.supprimerCode(b.dataset.sup); rPointage(); } }));
  }

  // ---------------------------------------------------------------- Liaisons (administrateur)
  async function rLiaisons() {
    const jetons = (await DB.jetons()).filter((j) => (j.type === "google" ? STR.mod_google : STR.mod_liaison));
    const nomEvt = (id) => EVTS.find((e) => e.id === id)?.nom || "?";
    main.innerHTML = `${STR.mod_google ? `<div class="card"><h2 style="font-size:18px">Formulaire Google → réservations</h2>
        <p>Chaque réponse à votre formulaire Google devient une réservation de l'événement <b>${esc(EVT.nom)}</b>. Les questions sont rangées dans le champ <b>du même nom</b> (accents et majuscules sans importance).
        Une valeur refusée (ex. montant illisible) n'empêche pas l'enregistrement : la réservation est marquée <b>à vérifier</b>.</p>
        <button class="btn primary" id="li-google">Créer la liaison pour cet événement</button></div>` : ""}
      ${STR.mod_liaison ? `<div class="card" style="margin-top:12px"><h2 style="font-size:18px">Outil relié (ex. Aïd) : lecture du pointage</h2>
        <p>Un autre outil peut <b>lire</b> le pointage de l'événement <b>${esc(EVT.nom)}</b> : n°, heure d'arrivée et seulement les champs cochés « Transmis à l'outil relié »
        (${CHAMPS.filter((c) => c.liaison).map((c) => esc(c.libelle)).join(", ") || "aucun pour l'instant"}). Il ne peut <b>rien modifier</b>, et cet outil-ci ne voit rien de l'autre.</p>
        <button class="btn primary" id="li-lecture">Créer une clé de lecture pour cet événement</button></div>` : ""}
      <div class="section-title" style="margin-top:16px"><h2>Liaisons existantes</h2></div>
      ${jetons.length ? `<table class="t"><thead><tr><th>Type</th><th>Événement</th><th>Nom</th><th>Utilisée</th><th></th></tr></thead><tbody>${jetons.map((j) => `<tr><td>${j.type === "google" ? "Formulaire Google" : "Lecture (outil relié)"}</td><td>${esc(nomEvt(j.evenement_id))}</td><td>${esc(j.nom)}</td>
        <td class="small">${j.nb_usages} fois${j.dernier_usage ? ", dernière le " + new Date(j.dernier_usage).toLocaleString("fr-FR") : ""}</td><td><button class="btn sm danger" data-sup="${j.id}">Supprimer</button></td></tr>`).join("")}</tbody></table>` : '<p class="muted">Aucune.</p>'}
      <p class="muted small">La clé secrète n'est affichée qu'une fois, à sa création. Perdue ? Supprimez la liaison et créez-en une nouvelle.</p>`;
    const p = DB.adresseProjet();
    const g = $("#li-google");
    if (g) g.onclick = async () => {
      const j = await DB.creerJeton("google", EVT.id, "Formulaire Google"); await rLiaisons();
      const script = `// Réservations : envoi automatique de chaque réponse du formulaire (événement « ${EVT.nom.replace(/[\r\n]/g, " ")} »)
const ADRESSE = '${p.url}';
const CLE = '${p.cle}';
const JETON = '${j}';

function envoyer(e) {
  const reponses = {};
  e.response.getItemResponses().forEach(function (r) { reponses[r.getItem().getTitle()] = r.getResponse(); });
  const res = UrlFetchApp.fetch(ADRESSE + '/rest/v1/rpc/recevoir_google_form', {
    method: 'post', contentType: 'application/json', headers: { apikey: CLE },
    payload: JSON.stringify({ p_jeton: JETON, p_reponses: reponses }), muteHttpExceptions: true });
  const r = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300 || r.erreur) throw new Error('Réservation non enregistrée : ' + res.getContentText());
}`;
      const f = feuille(`<h2 style="font-size:18px">Liaison avec le formulaire Google</h2>
        <ol><li>Ouvrez votre formulaire Google en modification, menu <b>⋮ → Éditeur de scripts</b> (Apps Script).</li>
        <li>Effacez le contenu, collez le script ci-dessous, puis <b>Enregistrer</b>.</li>
        <li>À gauche, <b>Déclencheurs (⏰) → Ajouter un déclencheur</b> : fonction <code>envoyer</code>, source <b>Depuis le formulaire</b>, type <b>Lors de l'envoi du formulaire</b> → Enregistrer, et autorisez avec le compte Google de la structure.</li>
        <li>Faites une réponse de test : elle apparaît dans l'onglet <b>Réservations</b>.</li></ol>
        <p class="small">Nommez les questions comme les champs : ${CHAMPS.map((c) => `<span class="badge b-gris">${esc(c.libelle)}</span>`).join(" ")}</p>
        <div class="jeton" id="li-txt"></div><div class="toolbar" style="margin-top:10px"><button class="btn" id="li-copier">Copier le script</button><span class="grow"></span><button class="btn primary" data-fermer>J'ai copié le script</button></div>
        <p class="muted small">⚠ La clé secrète (JETON) n'apparaîtra plus. Ne publiez pas ce script.</p>`, true);
      $("#li-txt", f.corps).textContent = script;
      $("#li-copier", f.corps).onclick = () => navigator.clipboard.writeText(script);
    };
    const l = $("#li-lecture");
    if (l) l.onclick = async () => {
      const j = await DB.creerJeton("lecture", EVT.id, "Outil relié"); await rLiaisons();
      const txt = `Adresse : ${p.url}\nClé publiable : ${p.cle}\nClé de lecture : ${j}`;
      const f = feuille(`<h2 style="font-size:18px">Clé de lecture pour l'outil relié</h2>
        <p>Dans l'outil relié (ex. Aïd → Réglages → Liaison avec Réservations), collez ces trois informations :</p>
        <div class="jeton" id="li-txt"></div><div class="toolbar" style="margin-top:10px"><button class="btn" id="li-copier">Copier</button><span class="grow"></span><button class="btn primary" data-fermer>J'ai copié</button></div>
        <p class="muted small">⚠ La clé de lecture n'apparaîtra plus. Elle ne permet que de lire le pointage de cet événement.</p>`);
      $("#li-txt", f.corps).textContent = txt;
      $("#li-copier", f.corps).onclick = () => navigator.clipboard.writeText(txt);
    };
    $$("[data-sup]").forEach((b) => (b.onclick = async () => { if (await demander("Supprimer cette liaison ? Le formulaire ou l'outil relié n'aura plus accès.", "Supprimer")) { await DB.supprimerJeton(b.dataset.sup); rLiaisons(); } }));
  }

  // ---------------------------------------------------------------- Responsables
  async function rResp() {
    const l = await DB.responsables();
    main.innerHTML = `<div class="card"><h2 style="font-size:18px">Comptes des responsables</h2>
      <p class="muted small">Connexion avec le numéro de portable et un mot de passe. Les responsables gèrent les événements, les champs, les réservations et les codes de pointage ;
      l'<b>administrateur</b> gère en plus les comptes, la structure et les liaisons.</p>
      <table class="t"><thead><tr><th>Nom</th><th>Téléphone</th><th>Rôle</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
      ${l.map((r) => `<tr><td>${esc(r.nom)}</td><td>${esc(C.tel(r.tel))}</td><td>${r.admin ? "Administrateur" : "Responsable"}</td><td class="small">${r.derniere_connexion ? new Date(r.derniere_connexion).toLocaleString("fr-FR") : "—"}</td>
        <td>${MOI.admin || r.id === MOI.id ? `<button class="btn sm" data-mdp="${r.id}">Mot de passe</button>` : ""} ${MOI.admin && r.id !== MOI.id ? `<button class="btn sm danger" data-sup="${r.id}">Retirer</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
      ${MOI.admin ? `<div class="card" style="margin-top:12px"><h3 style="font-size:16px">Ajouter un responsable</h3><div class="row2"><div><label class="f">Nom</label><input type="text" id="rp-nom"></div><div><label class="f">Téléphone</label><input type="tel" id="rp-tel" placeholder="06 12 34 56 78"></div></div>
        <label class="f">Mot de passe provisoire (8 caractères minimum)</label><input type="text" id="rp-mdp" autocomplete="off">
        <label class="check" style="margin-top:8px"><input type="checkbox" id="rp-admin"> Administrateur aussi</label><div id="rp-msg"></div>
        <button class="btn primary" style="margin-top:10px" id="rp-ok">Créer le compte</button></div>` : ""}`;
    const ok = $("#rp-ok");
    if (ok) ok.onclick = async () => { try { await DB.creerResponsable($("#rp-tel").value, $("#rp-nom").value, $("#rp-mdp").value, $("#rp-admin").checked); rResp(); } catch (x) { msg($("#rp-msg"), x.message); } };
    $$("[data-mdp]").forEach((b) => (b.onclick = () => {
      const f = feuille(`<h2 style="font-size:18px">Nouveau mot de passe</h2><input type="text" id="np" autocomplete="off" placeholder="8 caractères minimum"><div id="np-msg"></div><div class="toolbar" style="margin-top:12px"><button class="btn" data-fermer>Annuler</button><span class="grow"></span><button class="btn primary" id="np-ok">Enregistrer</button></div>`);
      $("#np-ok", f.corps).onclick = async () => { try { await DB.mdpResponsable(b.dataset.mdp, $("#np").value); f.fermer(); } catch (x) { msg($("#np-msg"), x.message); } };
    }));
    $$("[data-sup]").forEach((b) => (b.onclick = async () => { if (await demander("Retirer ce compte ? La personne ne pourra plus se connecter.", "Retirer")) { try { await DB.supprimerResponsable(b.dataset.sup); rResp(); } catch (x) { alerteErreur(x); } } }));
  }

  // ---------------------------------------------------------------- Structure (administrateur)
  function rStructure() {
    const MOD = [["mod_pointage", "Pointage des arrivées le jour J", "page des bénévoles avec un code à 8 chiffres, synchronisée entre téléphones"],
      ["mod_google", "Réservations depuis un formulaire Google", "chaque réponse au formulaire devient une réservation (onglet Liaisons)"],
      ["mod_liaison", "Liaison avec un autre outil (ex. Aïd)", "l'autre outil lit le pointage en lecture seule (onglet Liaisons)"]];
    main.innerHTML = `<div class="card"><h2 style="font-size:18px">Votre structure</h2>
      <div class="row2"><div><label class="f">Nom</label><input type="text" id="st-nom" maxlength="80" value="${esc(STR.nom)}"></div><div><label class="f">Ville</label><input type="text" id="st-ville" maxlength="80" value="${esc(STR.ville)}"></div></div>
      <label class="f">Contact affiché sur la page de pointage (facultatif)</label><input type="text" id="st-contact" maxlength="160" value="${esc(STR.contact)}" placeholder="ex. Responsable : 06 00 00 00 00">
      <label class="f">Couleur</label><input type="color" id="st-coul" value="${esc(STR.couleur)}" style="width:80px;height:40px;padding:2px">
      <h3 style="font-size:16px;margin-top:16px">Options</h3>
      ${MOD.map(([k, l, d]) => `<label class="check" style="margin-top:8px;align-items:flex-start"><input type="checkbox" data-mod="${k}" ${STR[k] ? "checked" : ""}> <span><b>${l}</b><br><span class="muted small">${d}</span></span></label>`).join("")}
      <div id="st-msg"></div><button class="btn primary" style="margin-top:14px" id="st-ok">Enregistrer</button></div>`;
    $("#st-ok").onclick = async () => {
      const p = { nom: $("#st-nom").value.trim(), ville: $("#st-ville").value.trim(), contact: $("#st-contact").value.trim(), couleur: $("#st-coul").value };
      $$("[data-mod]").forEach((c) => (p[c.dataset.mod] = c.checked));
      try { await DB.modifierStructure(p); STR = await DB.structure(); window.MARQUE_APPLIQUER(STR); majOngletsModules(); msg($("#st-msg"), "Enregistré.", true);
      } catch (x) { msg($("#st-msg"), x.message); }
    };
  }

  try { await demarrer(); } catch (x) { main.innerHTML = ""; const d = h('<div class="card msg err"></div>'); d.textContent = "Chargement impossible : " + x.message; main.append(d); }
})();
