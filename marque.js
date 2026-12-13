// Marque blanche : nom, couleur et modules de la structure (table « structure »), appliqués à toutes les pages,
// + bouton « Suggérer une amélioration / signaler un bug » sur les pages des responsables.
// window.MARQUE = promesse des réglages (utilisée par admin.js).
(function () {
  "use strict";
  const DEFAUT = { nom: "Mon association", ville: "", contact: "", couleur: "#0f766e" };
  function nuance(hex, f) { // f < 0 : plus foncé ; f > 0 : plus clair
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  function appliquer(s) {
    document.querySelectorAll("[data-nom]").forEach((e) => (e.textContent = s.nom));
    document.title = document.title.replace(/%NOM%/g, s.nom);
    if (/^#[0-9a-f]{6}$/i.test(s.couleur || "")) {
      const r = document.documentElement.style;
      r.setProperty("--vert", s.couleur); r.setProperty("--vert-f", nuance(s.couleur, -0.2)); r.setProperty("--vert-c", nuance(s.couleur, 0.9));
    }
    document.querySelectorAll("[data-module]").forEach((e) => { e.hidden = s["mod_" + e.dataset.module] === false; });
    const pm = document.body.dataset.pageModule;
    if (pm && s["mod_" + pm] === false) {
      const m = document.querySelector("main"); if (m) { m.textContent = ""; const c = document.createElement("div"); c.className = "card empty"; c.textContent = "Ce service n'est pas utilisé par " + s.nom + "."; m.append(c); }
    }
    document.querySelectorAll("[data-contact]").forEach((e) => { e.textContent = s.contact; e.hidden = !s.contact; });
  }
  function boutonSuggestion(s) {
    if (!document.body.hasAttribute("data-suggestion")) return;
    const hd = document.querySelector("header.top .wrap"); if (!hd) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "suggestion-btn"; b.textContent = "💡 Idée / bug";
    b.title = "Suggérer une amélioration ou signaler un bug aux auteurs de l'outil";
    b.onclick = () => ouvrir(s);
    const lo = document.getElementById("logout"); lo ? lo.before(b) : hd.append(b);
  }
  function ouvrir(s) {
    const fond = document.createElement("div"); fond.className = "sheet-bg";
    fond.innerHTML = '<div class="sheet" style="max-width:520px"><h2 style="font-size:18px">Une idée, un bug ?</h2>' +
      '<p class="muted small">Votre message part aux auteurs de l\'outil avec le nom de votre structure, <b>sans votre nom</b>. Merci de ne pas y mettre de données personnelles (noms de familles, téléphones).</p>' +
      '<label class="f">Type</label><select id="sg-type"><option value="AMELIORATION">Suggérer une amélioration</option><option value="BUG">Signaler un bug</option></select>' +
      '<label class="f">Message</label><textarea id="sg-txt" rows="6" maxlength="3900" placeholder="Décrivez votre idée, ou ce qui ne marche pas (sur quelle page, ce que vous avez fait)."></textarea>' +
      '<div id="sg-msg"></div><div class="toolbar" style="margin-top:12px"><button class="btn" id="sg-annuler" type="button">Annuler</button><span class="grow"></span><button class="btn primary" id="sg-envoyer" type="button">Envoyer</button></div></div>';
    document.body.append(fond);
    const msg = fond.querySelector("#sg-msg"), fermer = () => fond.remove();
    fond.querySelector("#sg-annuler").onclick = fermer;
    fond.onclick = (e) => { if (e.target === fond) fermer(); };
    fond.querySelector("#sg-envoyer").onclick = async (e) => {
      const t = fond.querySelector("#sg-txt").value.trim(); msg.textContent = "";
      if (t.length < 3) { msg.innerHTML = '<div class="msg err">Écrivez quelques mots.</div>'; return; }
      e.target.disabled = true;
      try { await DB.suggestion(fond.querySelector("#sg-type").value, t, s.nom); fond.querySelector(".sheet").innerHTML = '<h2 style="font-size:18px">Merci !</h2><p>Votre message a bien été envoyé.</p><div class="toolbar"><span class="grow"></span><button class="btn primary" type="button">Fermer</button></div>'; fond.querySelector("button").onclick = fermer; }
      catch (x) { e.target.disabled = false; msg.innerHTML = '<div class="msg err"></div>'; msg.firstChild.textContent = "Envoi impossible : " + x.message; }
    };
  }
  window.MARQUE_APPLIQUER = appliquer;
  window.MARQUE = (window.DB ? DB.structure() : Promise.resolve(DEFAUT)).catch(() => DEFAUT).then((s) => {
    const go = () => { appliquer(s); boutonSuggestion(s); };
    document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go) : go();
    return s;
  });
})();
