// Types de champs personnalisables : libellés, contrôle des valeurs (même règles que la base, _champ_valeur),
// affichage. Utilisé par l'appli des responsables, la page de pointage et le mode démo.
(function () {
  "use strict";
  const TYPES = [
    ["texte", "Texte court"], ["texte_long", "Texte long"], ["nombre", "Nombre"], ["montant", "Montant (€)"],
    ["date", "Date"], ["heure", "Heure"], ["telephone", "Téléphone"], ["email", "E-mail"], ["adresse", "Adresse"],
    ["choix", "Liste de choix"], ["case", "Case à cocher (oui/non)"],
  ];
  const LIB = Object.fromEntries(TYPES);
  const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

  class Invalide extends Error {}
  // Valeur saisie → valeur enregistrée (ou null si vide). Lève Invalide si la valeur n'est pas acceptable.
  function valeur(type, options, v) {
    if (v === null || v === undefined) return null;
    if (typeof v === "boolean" && type === "case") return v;
    let s = Array.isArray(v) ? v.join(", ") : String(v).trim();
    if (s === "") return type === "case" ? false : null;
    switch (type) {
      case "texte": if (s.length > 200) throw new Invalide("trop long (200 caractères au plus)"); return s;
      case "texte_long": if (s.length > 4000) throw new Invalide("trop long (4000 caractères au plus)"); return s;
      case "adresse": if (s.length > 300) throw new Invalide("trop longue (300 caractères au plus)"); return s;
      case "nombre": case "montant": {
        const d = s.replace(/[\s€ ]/g, "").replace(",", ".");
        if (!/^-?\d+(\.\d+)?$/.test(d)) throw new Invalide("nombre attendu");
        let n = Number(d);
        if (type === "montant") { if (n < 0) throw new Invalide("montant négatif"); n = Math.round(n * 100) / 100; }
        if (Math.abs(n) > 1e9) throw new Invalide("nombre trop grand");
        return n;
      }
      case "date": {
        let y, m, j, x;
        if ((x = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [j, m, y] = [+x[1], +x[2], +x[3]];
        else if ((x = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) [y, m, j] = [+x[1], +x[2], +x[3]];
        else throw new Invalide("date attendue (JJ/MM/AAAA)");
        const d = new Date(Date.UTC(y, m - 1, j));
        if (d.getUTCFullYear() !== y || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) throw new Invalide("valeur invalide");
        return d.toISOString().slice(0, 10);
      }
      case "heure": {
        const x = s.replace(/[hH]/, ":").match(/^(\d{1,2}):(\d{2})/);
        if (!x || +x[1] > 23 || +x[2] > 59) throw new Invalide("heure attendue (ex. 18:30)");
        return x[1].padStart(2, "0") + ":" + x[2];
      }
      case "telephone": {
        let d = s.replace(/[^\d+]/g, "");
        if (/^\+33\d{9}$/.test(d)) d = "0" + d.slice(3); else if (/^0033\d{9}$/.test(d)) d = "0" + d.slice(4); else if (/^[1-9]\d{8}$/.test(d)) d = "0" + d;
        if (!/^(0\d{9}|\+\d{8,15})$/.test(d)) throw new Invalide("numéro de téléphone invalide");
        return d;
      }
      case "email": s = s.toLowerCase(); if (s.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) throw new Invalide("adresse e-mail invalide"); return s;
      case "choix": { const o = (options || []).find((o) => norm(o) === norm(s)); if (o === undefined) throw new Invalide("valeur non prévue dans la liste"); return o; }
      case "case": return ["oui", "o", "x", "1", "vrai", "true", "yes", "ok"].includes(norm(s));
    }
    throw new Invalide("type de champ inconnu");
  }

  // Toutes les valeurs d'une réservation ; strict = la 1re erreur bloque (comme _nettoyer)
  function nettoyer(champs, donnees, strict) {
    const res = {}, erreurs = [];
    for (const c of champs) {
      const src = (donnees || {})[c.cle]; let v = null, invalide = false;
      try { v = valeur(c.type, c.options, src); }
      catch (e) { if (strict) throw new Error("« " + c.libelle + " » : " + e.message); erreurs.push(c.libelle + " : " + e.message); invalide = true; }
      if (v === null && c.obligatoire && !invalide) { if (strict) throw new Error("« " + c.libelle + " » est obligatoire"); erreurs.push(c.libelle + " : manquant"); }
      if (v !== null) res[c.cle] = v;
    }
    return { donnees: res, erreurs };
  }

  const eur = (n) => Number(n || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  function tel(t) { const d = String(t || ""); return /^0\d{9}$/.test(d) ? d.replace(/(\d{2})(?=\d)/g, "$1 ") : d; }
  // Valeur enregistrée → texte affiché
  function afficher(type, v) {
    if (v === null || v === undefined || v === "") return "";
    switch (type) {
      case "montant": return typeof v === "number" ? eur(v) : String(v);
      case "nombre": return typeof v === "number" ? v.toLocaleString("fr-FR") : String(v);
      case "date": { const x = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/); return x ? `${x[3]}/${x[2]}/${x[1]}` : String(v); }
      case "telephone": return tel(v);
      case "case": return v === true ? "Oui" : v === false ? "Non" : String(v);
    }
    return String(v);
  }
  // Valeur enregistrée → valeur pour un champ de formulaire
  function versSaisie(type, v) {
    if (v === null || v === undefined) return "";
    if (type === "telephone") return tel(v);
    if (type === "montant" || type === "nombre") return String(v).replace(".", ",");
    return String(v);
  }
  const heure = (iso) => iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // Modèles de départ, modifiables ensuite
  const MODELES = {
    simple: { nom: "Réservation simple (nom, prénom, téléphone, acompte)", champs: [
      { libelle: "Nom", type: "texte", obligatoire: true, visible_pointage: "oui", liaison: true },
      { libelle: "Prénom", type: "texte", visible_pointage: "oui", liaison: true },
      { libelle: "Téléphone", type: "telephone", visible_pointage: "masque", liaison: true },
      { libelle: "Acompte versé", type: "montant" },
    ] },
    repas: { nom: "Repas / soirée (avec nombre de personnes)", champs: [
      { libelle: "Nom", type: "texte", obligatoire: true, visible_pointage: "oui", liaison: true },
      { libelle: "Prénom", type: "texte", visible_pointage: "oui", liaison: true },
      { libelle: "Téléphone", type: "telephone", visible_pointage: "masque", liaison: true },
      { libelle: "Nombre de personnes", type: "nombre", visible_pointage: "oui" },
      { libelle: "Acompte versé", type: "montant" },
      { libelle: "Mode de règlement", type: "choix", options: ["Espèces", "Chèque", "Carte bancaire", "Virement", "HelloAsso"], liaison: true },
      { libelle: "Commentaire", type: "texte_long" },
    ] },
    aid: { nom: "Aïd (réservation de moutons)", champs: [
      { libelle: "Nom", type: "texte", obligatoire: true, visible_pointage: "oui", liaison: true },
      { libelle: "Prénom", type: "texte", visible_pointage: "oui", liaison: true },
      { libelle: "Ville", type: "texte", visible_pointage: "oui", liaison: true },
      { libelle: "Département", type: "texte" },
      { libelle: "Téléphone", type: "telephone", visible_pointage: "masque", liaison: true },
      { libelle: "E-mail", type: "email" },
      { libelle: "Responsable associatif", type: "texte" },
      { libelle: "Nombre de moutons", type: "nombre", obligatoire: true, visible_pointage: "oui", liaison: true },
      { libelle: "Acompte versé", type: "montant", liaison: true },
      { libelle: "Mode de règlement", type: "choix", options: ["Espèces", "Chèque", "Carte bancaire", "Virement", "HelloAsso"], liaison: true },
      { libelle: "Commentaires", type: "texte_long" },
    ] },
  };

  window.CHAMPS = { TYPES, LIB, MODELES, norm, valeur, nettoyer, afficher, versSaisie, eur, tel, heure, esc, Invalide };
})();
