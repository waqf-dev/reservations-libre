// Couche de données : Supabase si configuré (config.js), sinon mode démo (données fictives dans ce navigateur).
// Le mode démo applique les mêmes règles que la base (contrôle des champs, numéros, pointage par code).
(function () {
  "use strict";
  const cfg = window.RESERVATIONS_CONFIG || {};
  const live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const sb = live ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  const C = window.CHAMPS;
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  const maintenant = () => new Date().toISOString();
  // Réception des suggestions par les auteurs de l'outil (même service que l'appli Madrassa)
  const SUGGESTION_URL = "https://vevwvvqmhfpufrgilyav.supabase.co/functions/v1/suggestion-externe";
  const STR_DEFAUT = { nom: "Mon association", ville: "", contact: "", couleur: "#0f766e", mod_pointage: true, mod_google: false, mod_liaison: false };

  const err = (e) => { if (e) throw new Error(e.message || String(e)); };
  async function rpc(nom, args) { const { data, error } = await sb.rpc(nom, args); err(error); return data; }
  async function rpcJ(nom, args) { const d = await rpc(nom, args); if (d && d.erreur) throw new Error(d.erreur); return d; }
  const msgOk = (m) => { if (m !== "ok") throw new Error(m); };

  // ---------------------------------------------------------------- Mode démo
  const KEY = "reservations_demo_v1";
  function charger() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
    if (!d) { d = graine(); sauver(d); }
    return d;
  }
  function sauver(d) { localStorage.setItem(KEY, JSON.stringify(d)); }
  function cleDe(lib, prises) {
    const base = (C.norm(lib) || "champ").replace(/ /g, "_").slice(0, 40); let k = base, n = 1;
    while (prises.includes(k)) k = base + "_" + ++n;
    return k;
  }
  function graine() {
    const e = { id: uid(), nom: "Repas solidaire (exemple)", date_evt: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), lieu: "Salle polyvalente", note: "", archive: false, cree_le: maintenant() };
    const prises = [];
    const champs = C.MODELES.repas.champs.map((c, i) => { const cle = cleDe(c.libelle, prises); prises.push(cle); return { id: uid(), evenement_id: e.id, cle, options: [], obligatoire: false, visible_pointage: "non", liaison: false, ...c, ordre: i + 1 }; });
    const ex = [["Exemple", "Amina", "0600000001", 2, 20, "Espèces"], ["Exemple", "Youssef", "0600000002", 4, 40, "Chèque"], ["Démo", "Fatima", "0600000003", 1, 10, "Virement"],
      ["Démo", "Karim", "0600000004", 3, 0, ""], ["Test", "Nadia", "0600000005", 2, 20, "HelloAsso"], ["Test", "Ibrahim", "0600000006", 5, 50, "Espèces"]];
    const reservations = ex.map(([nom, prenom, telephone, n, a, m], i) => ({ id: uid(), evenement_id: e.id, numero: i + 1,
      donnees: Object.fromEntries(Object.entries({ nom, prenom, telephone, nombre_de_personnes: n, acompte_verse: a, mode_de_reglement: m || null }).filter(([, v]) => v !== null)),
      arrive_le: i < 2 ? maintenant() : null, arrive_par: i < 2 ? "Entrée" : "", source: "saisie", a_verifier: false, brut: null, cree_le: maintenant(), modifie_le: maintenant() }));
    return { structure: { ...STR_DEFAUT }, comptes: [{ id: "moi", tel: "0600000000", nom: "Vous (démo)", admin: true, derniere_connexion: null }],
      evenements: [e], champs, reservations, codes: [{ id: uid(), evenement_id: e.id, nom: "Entrée", code: "12345678", actif: true, cree_le: maintenant() }], jetons: [] };
  }
  function demoEnregistrer(d, evt, donnees, source, numero, id) {
    const champs = d.champs.filter((c) => c.evenement_id === evt).sort((a, b) => a.ordre - b.ordre);
    if (id) {
      const r = d.reservations.find((x) => x.id === id); if (!r) throw new Error("Réservation introuvable");
      r.donnees = C.nettoyer(champs, donnees, true).donnees; r.a_verifier = false; r.modifie_le = maintenant(); return r;
    }
    const n = C.nettoyer(champs, donnees, source !== "google");
    const max = Math.max(0, ...d.reservations.filter((r) => r.evenement_id === evt).map((r) => r.numero));
    if (numero && d.reservations.some((r) => r.evenement_id === evt && r.numero === numero)) throw new Error("Ce n° existe déjà");
    const r = { id: uid(), evenement_id: evt, numero: numero || max + 1, donnees: n.donnees, arrive_le: null, arrive_par: "", source,
      a_verifier: n.erreurs.length > 0, brut: n.erreurs.length ? { erreurs: n.erreurs } : null, cree_le: maintenant(), modifie_le: maintenant() };
    d.reservations.push(r); return r;
  }
  function masquer(type, v) {
    if (v === null || v === undefined) return v;
    if (type === "telephone") { const x = String(v).replace(/\D/g, "").slice(-4); return "•• •• •• " + x.slice(0, 2) + " " + x.slice(2); }
    if (type === "email") return String(v)[0] + "•••@" + String(v).split("@")[1];
    return typeof v === "string" ? v.slice(0, 3) + "…" : v;
  }
  function demoPoste(d, code) {
    const k = String(code || "").replace(/\D/g, "");
    const p = d.codes.find((c) => c.code === k && c.actif);
    const e = p && d.evenements.find((x) => x.id === p.evenement_id && !x.archive);
    if (!p || !e || !d.structure.mod_pointage) throw new Error("Code inconnu ou désactivé.");
    return { p, e };
  }

  // ---------------------------------------------------------------- API
  const DB = {
    live,
    async session() {
      if (!live) return sessionStorage.getItem("reservations_demo_login") ? { user: { id: "moi" } } : null;
      const { data } = await sb.auth.getSession(); return data.session;
    },
    async signIn(tel, mdp) {
      const t = C.valeur("telephone", [], tel);
      if (!live) { sessionStorage.setItem("reservations_demo_login", "1"); return; }
      const { error } = await sb.auth.signInWithPassword({ email: t + "@reservations.invalid", password: mdp });
      if (error) throw new Error(/invalid/i.test(error.message) ? "Numéro ou mot de passe incorrect." : error.message);
    },
    async signOut() { if (!live) { sessionStorage.removeItem("reservations_demo_login"); return; } await sb.auth.signOut(); },
    async besoinPremierCompte() { return live ? !!(await rpc("besoin_premier_compte")) : false; },
    async premierCompte(tel, nom, mdp) { msgOk(await rpc("premier_compte", { p_tel: tel, p_nom: nom, p_mdp: mdp })); },
    async moi() {
      if (!live) return { id: "moi", nom: "Vous (démo)", admin: true };
      const { data } = await sb.auth.getUser(); const u = data.user;
      return { id: u.id, nom: u.user_metadata?.nom || "", admin: !!(await rpc("est_admin")) };
    },

    // ---- Structure (marque blanche)
    async structure() {
      if (!live) return { ...STR_DEFAUT, ...charger().structure };
      const { data, error } = await sb.from("structure").select("*").eq("id", 1).maybeSingle(); err(error);
      return { ...STR_DEFAUT, ...(data || {}) };
    },
    async modifierStructure(p) {
      if (!live) { const d = charger(); if (p.couleur && !/^#[0-9a-f]{6}$/i.test(p.couleur)) throw new Error("Couleur invalide."); Object.assign(d.structure, p); sauver(d); return; }
      msgOk(await rpc("modifier_structure", { p }));
    },

    // ---- Comptes
    async responsables() { return live ? await rpc("liste_responsables") : charger().comptes; },
    async creerResponsable(tel, nom, mdp, admin) {
      if (!live) { const d = charger(); const t = C.valeur("telephone", [], tel); if ((mdp || "").length < 8) throw new Error("Mot de passe trop court (8 caractères minimum).");
        if (d.comptes.some((c) => c.tel === t)) throw new Error("Ce numéro a déjà un compte."); d.comptes.push({ id: uid(), tel: t, nom, admin: !!admin, derniere_connexion: null }); sauver(d); return; }
      msgOk(await rpc("creer_responsable", { p_tel: tel, p_nom: nom, p_mdp: mdp, p_admin: !!admin }));
    },
    async mdpResponsable(id, mdp) { if (!live) { if ((mdp || "").length < 8) throw new Error("Mot de passe trop court (8 caractères minimum)."); return; } msgOk(await rpc("changer_mdp_responsable", { p_id: id, p_mdp: mdp })); },
    async supprimerResponsable(id) {
      if (!live) { const d = charger(); if (id === "moi") throw new Error("Vous ne pouvez pas supprimer votre propre compte."); d.comptes = d.comptes.filter((c) => c.id !== id); sauver(d); return; }
      msgOk(await rpc("supprimer_responsable", { p_id: id }));
    },

    // ---- Événements
    async evenements() {
      if (!live) return [...charger().evenements].sort((a, b) => String(b.date_evt || "").localeCompare(String(a.date_evt || "")));
      const { data, error } = await sb.from("evenements").select("*").order("date_evt", { ascending: false, nullsFirst: true }); err(error); return data;
    },
    async enregistrerEvenement(e) {
      const v = { nom: String(e.nom || "").trim(), date_evt: e.date_evt || null, lieu: e.lieu || "", note: e.note || "", archive: !!e.archive };
      if (!v.nom) throw new Error("Le nom de l'événement est obligatoire.");
      if (!live) { const d = charger(); let x = d.evenements.find((y) => y.id === e.id); if (x) Object.assign(x, v); else d.evenements.push((x = { id: uid(), cree_le: maintenant(), ...v })); sauver(d); return x; }
      const q = e.id ? sb.from("evenements").update(v).eq("id", e.id) : sb.from("evenements").insert(v);
      const { data, error } = await q.select().single(); err(error); return data;
    },
    async supprimerEvenement(id) {
      if (!live) { const d = charger(); d.evenements = d.evenements.filter((e) => e.id !== id); for (const t of ["champs", "reservations", "codes", "jetons"]) d[t] = d[t].filter((x) => x.evenement_id !== id); sauver(d); return; }
      const { data, error } = await sb.from("evenements").delete().eq("id", id).select("id"); err(error);
      if (!data.length) throw new Error("Seul l'administrateur peut supprimer un événement.");
    },

    // ---- Champs
    async champs(evt) {
      if (!live) return charger().champs.filter((c) => c.evenement_id === evt).sort((a, b) => a.ordre - b.ordre);
      const { data, error } = await sb.from("champs").select("*").eq("evenement_id", evt).order("ordre"); err(error); return data;
    },
    async definirChamps(evt, liste) {
      if (!live) {
        const d = charger(); const anciens = d.champs.filter((c) => c.evenement_id === evt); const prises = []; const nouveaux = [];
        if (!liste.length) throw new Error("Il faut au moins un champ.");
        liste.forEach((c, i) => {
          const lib = String(c.libelle || "").trim().slice(0, 80); if (!lib) throw new Error("Champ n° " + (i + 1) + " : nom manquant.");
          const opts = (c.options || []).map((o) => String(o).trim()).filter(Boolean);
          if (c.type === "choix" && !opts.length) throw new Error("Champ « " + lib + " » : indiquez les choix possibles.");
          let cle = c.cle && anciens.some((a) => a.cle === c.cle) ? c.cle : cleDe(lib, [...prises, ...anciens.map((a) => a.cle)]);
          prises.push(cle);
          nouveaux.push({ id: uid(), evenement_id: evt, cle, libelle: lib, type: c.type, obligatoire: !!c.obligatoire, options: opts,
            visible_pointage: ["oui", "masque"].includes(c.visible_pointage) ? c.visible_pointage : "non", liaison: !!c.liaison, ordre: i + 1 });
        });
        d.champs = d.champs.filter((c) => c.evenement_id !== evt).concat(nouveaux); sauver(d); return;
      }
      msgOk(await rpc("definir_champs", { p_evenement: evt, p_champs: liste }));
    },

    // ---- Réservations
    async reservations(evt) {
      if (!live) return charger().reservations.filter((r) => r.evenement_id === evt).sort((a, b) => a.numero - b.numero);
      const out = []; // par pages de 1000
      for (let de = 0; ; de += 1000) {
        const { data, error } = await sb.from("reservations").select("*").eq("evenement_id", evt).order("numero").range(de, de + 999); err(error);
        out.push(...data); if (data.length < 1000) return out;
      }
    },
    async enregistrerReservation(evt, r) {
      if (!live) { const d = charger(); const x = demoEnregistrer(d, evt, r.donnees, "saisie", null, r.id); sauver(d); return x; }
      const q = r.id ? sb.from("reservations").update({ donnees: r.donnees, a_verifier: false }).eq("id", r.id)
        : sb.from("reservations").insert({ evenement_id: evt, donnees: r.donnees });
      const { data, error } = await q.select().single(); err(error); return data;
    },
    async supprimerReservation(id) {
      if (!live) { const d = charger(); d.reservations = d.reservations.filter((r) => r.id !== id); sauver(d); return; }
      const { error } = await sb.from("reservations").delete().eq("id", id); err(error);
    },
    async marquerArrivee(id, arrive) {
      if (!live) { const d = charger(); const r = d.reservations.find((x) => x.id === id); r.arrive_le = arrive ? r.arrive_le || maintenant() : null; r.arrive_par = arrive ? r.arrive_par || "Responsable" : ""; sauver(d); return r.arrive_le; }
      return await rpc("marquer_arrivee", { p_id: id, p_arrive: !!arrive });
    },
    async importer(evt, lignes) {
      if (!live) {
        const d = charger(); let ajoutees = 0, modifiees = 0; const erreurs = [];
        lignes.forEach((l, i) => {
          try {
            const num = parseInt(String(l.numero ?? "").replace(/\D/g, ""), 10) || null;
            const ex = num && d.reservations.find((r) => r.evenement_id === evt && r.numero === num);
            if (ex) { demoEnregistrer(d, evt, { ...ex.donnees, ...l.donnees }, "import", null, ex.id); modifiees++; } else { demoEnregistrer(d, evt, l.donnees, "import", num); ajoutees++; }
          } catch (e) { erreurs.push({ ligne: l.ligne || i + 1, raison: e.message }); }
        });
        sauver(d); return { ajoutees, modifiees, erreurs };
      }
      return await rpc("importer_reservations", { p_evenement: evt, p_lignes: lignes });
    },

    // ---- Codes de pointage (bénévoles)
    async codes(evt) {
      if (!live) return charger().codes.filter((c) => c.evenement_id === evt);
      const { data, error } = await sb.from("codes_pointage").select("*").eq("evenement_id", evt).order("cree_le"); err(error); return data;
    },
    async creerCode(evt, nom) {
      if (!live) { const d = charger(); let k; do { k = String(Math.floor(Math.random() * 1e8)).padStart(8, "0"); } while (d.codes.some((c) => c.code === k));
        d.codes.push({ id: uid(), evenement_id: evt, nom: nom || "Pointage", code: k, actif: true, cree_le: maintenant() }); sauver(d); return k; }
      return await rpc("creer_code_pointage", { p_evenement: evt, p_nom: nom });
    },
    async activerCode(id, actif) {
      if (!live) { const d = charger(); d.codes.find((c) => c.id === id).actif = !!actif; sauver(d); return; }
      const { error } = await sb.from("codes_pointage").update({ actif: !!actif }).eq("id", id); err(error);
    },
    async supprimerCode(id) {
      if (!live) { const d = charger(); d.codes = d.codes.filter((c) => c.id !== id); sauver(d); return; }
      const { error } = await sb.from("codes_pointage").delete().eq("id", id); err(error);
    },

    // ---- Liaisons (administrateur)
    async jetons() {
      if (!live) return charger().jetons;
      const { data, error } = await sb.from("jetons").select("id, type, evenement_id, nom, cree_le, dernier_usage, nb_usages").order("cree_le"); err(error); return data;
    },
    async creerJeton(type, evt, nom) {
      if (!live) { const d = charger(); const j = "rsv_demo_" + uid().replace(/-/g, "").slice(0, 16); d.jetons.push({ id: uid(), type, evenement_id: evt, nom, cree_le: maintenant(), dernier_usage: null, nb_usages: 0, jeton: j }); sauver(d); return j; }
      return await rpc("creer_jeton", { p_type: type, p_evenement: evt, p_nom: nom });
    },
    async supprimerJeton(id) {
      if (!live) { const d = charger(); d.jetons = d.jetons.filter((j) => j.id !== id); sauver(d); return; }
      const { error } = await sb.from("jetons").delete().eq("id", id); err(error);
    },
    adresseProjet: () => (live ? { url: cfg.supabaseUrl, cle: cfg.supabaseAnonKey } : { url: "https://VOTRE-PROJET.supabase.co", cle: "sb_publishable_…" }),

    // ---- Pointage (page des bénévoles, sans compte)
    async pointageOuvrir(code) {
      if (!live) {
        const d = charger(); const { p, e } = demoPoste(d, code);
        const vis = d.champs.filter((c) => c.evenement_id === e.id && c.visible_pointage !== "non").sort((a, b) => a.ordre - b.ordre);
        return { poste: p.nom, evenement: { nom: e.nom, date: e.date_evt, lieu: e.lieu },
          champs: vis.map((c) => ({ cle: c.cle, libelle: c.libelle, type: c.type, masque: c.visible_pointage === "masque" })),
          liste: d.reservations.filter((r) => r.evenement_id === e.id).sort((a, b) => a.numero - b.numero).map((r) => ({ id: r.id, numero: r.numero, arrive_le: r.arrive_le, arrive_par: r.arrive_par,
            donnees: Object.fromEntries(vis.filter((c) => c.cle in r.donnees).map((c) => [c.cle, c.visible_pointage === "masque" ? masquer(c.type, r.donnees[c.cle]) : r.donnees[c.cle]])) })) };
      }
      return await rpcJ("pointage_ouvrir", { p_code: code });
    },
    async pointageEtat(code) {
      if (!live) { const d = charger(); const { e } = demoPoste(d, code); return d.reservations.filter((r) => r.evenement_id === e.id).map((r) => [r.id, r.arrive_le, r.arrive_par]); }
      return (await rpcJ("pointage_etat", { p_code: code })).etat;
    },
    async pointageMarquer(code, id, arrive) {
      if (!live) { const d = charger(); const { p, e } = demoPoste(d, code); const r = d.reservations.find((x) => x.id === id && x.evenement_id === e.id);
        if (!r) throw new Error("Réservation introuvable."); r.arrive_le = arrive ? r.arrive_le || maintenant() : null; r.arrive_par = arrive ? r.arrive_par || p.nom : ""; sauver(d); return r.arrive_le; }
      return (await rpcJ("pointage_marquer", { p_code: code, p_id: id, p_arrive: !!arrive })).arrive_le;
    },

    // ---- Suggestion / bug : envoyée aux auteurs de l'outil (nom de la structure, type, texte ; jamais le nom de la personne)
    async suggestion(type, texte, structure) {
      const r = await fetch(SUGGESTION_URL, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, texte: String(texte).slice(0, 3900), structure: ("[Réservations] " + (structure || "")).slice(0, 120) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "envoi impossible");
    },
    resetDemo() { localStorage.removeItem(KEY); },
  };
  window.DB = DB;
})();
