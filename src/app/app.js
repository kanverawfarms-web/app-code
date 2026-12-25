/* Kanveraw Farms – customer app
   Same Supabase database as the admin panel. Customers only read their own rows and
   change things through the app_* database functions (see supabase/2026-12-customer-app.sql). */
(function () {
  "use strict";

  var CONFIG = {
    SUPABASE_URL: "https://vexfilwtjylluamjzpwo.supabase.co",
    SUPABASE_ANON_KEY: "sb_publishable_Y0saML5saRLTX0PdSphygA_r9XYm_TU",
    SITE: "https://kanverawfarms.com",
    VERSION: "1.0.0",
    // Firebase project for the SMS login (Firebase console → Project settings → Your apps → Web app → Config).
    // These values are public by design; Firebase and Supabase check the login itself.
    FIREBASE: null // e.g. { apiKey: "…", authDomain: "….firebaseapp.com", projectId: "…", appId: "…" }
  };
  // test builds point the app at another server (never set in the real app)
  if (window.KF_APP_CONFIG) Object.assign(CONFIG, window.KF_APP_CONFIG);

  // the same products, photos and words as the website
  var PRODUCTS = [
    { name: "Buffalo Milk", img: "buffalo-milk", price: "₹90 / litre", milk: true, bg: "#E3F0F7", tag: "Best seller", red: true, desc: "Rich, creamy milk from our own buffaloes. Good for tea, sweets and thick curd." },
    { name: "Fresh Pot Curd", img: "pot-curd", price: "₹110 / kg", bg: "#FBE6DF", tag: "Clay pot", desc: "Thick curd set overnight in clay pots from whole buffalo milk with natural cultures." },
    { name: "Malai Paneer", img: "malai-paneer", price: "₹550 / kg", bg: "#FFF8E6", tag: "Fresh daily", red: true, desc: "Soft paneer made every morning from full-cream milk. No starch, no fillers." },
    { name: "Bilona Ghee", img: "bilona-ghee", price: "₹1,200 / kg", bg: "#FFF0C7", tag: "Bilona method", desc: "Curd is hand-churned into butter, then slow-cooked into golden, grainy ghee." },
    { name: "Junnu", img: "junnu", price: "Ask for price", bg: "#FFF3D6", desc: "Traditional junnu, steamed with jaggery and a pinch of pepper and cardamom." },
    { name: "Millet Biscuits", img: "millet-biscuits", price: "Ask for price", bg: "#F3EBDD", desc: "Wholesome biscuits made with millets and our own ghee." },
    { name: "Badam Milk", img: "badam-milk", price: "Ask for price", bg: "#F6E8D2", desc: "Chilled milk with ground almonds, saffron and cardamom." }
  ];
  var OUTLETS = { padmashali: "Padmashali Township, Kapra", asrao: "A.S. Rao Nagar" };

  /* ---------- helpers ---------- */
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var toISO = function (d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  var parseISO = function (s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); };
  var addDays = function (s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
  var monthStart = function (s) { return s.slice(0, 8) + "01"; };
  var monthEnd = function (s) { var d = parseISO(monthStart(s)); return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
  var addMonths = function (s, n) { var d = parseISO(monthStart(s)); return toISO(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
  var niceDate = function (s, opt) { return parseISO(s).toLocaleDateString("en-IN", opt || { day: "numeric", month: "short", year: "numeric" }); };
  var dayName = function (s) { return niceDate(s, { weekday: "short", day: "numeric", month: "short" }); };
  var money = function (n) { return "₹" + (Math.round(n * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }); };
  var litresOf = function (h, o) { return h * 0.5 + o; };
  var litres = function (n) { return (Math.round(n * 10) / 10).toLocaleString("en-IN") + " L"; };
  var qtyText = function (h, o) {
    var p = [];
    if (h) p.push(h + " × ½ L");
    if (o) p.push(o + " × 1 L");
    return p.length ? p.join(" + ") : "No milk";
  };
  var isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var plugin = function (name) { return isNative && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin(name) : null; };

  var toastTimer;
  function toast(msg, bad) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("is-error", !!bad);
    t.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("is-show"); }, 3000);
  }
  // database messages are written for customers; network problems get a plain message
  function sayError(e) {
    var m = (e && (e.message || e.error_description)) || "";
    if (!navigator.onLine || /Failed to fetch|NetworkError|Load failed/i.test(m)) return "No internet connection. Please try again.";
    var code = (e && e.code) || "";
    if (/invalid-verification-code|code-expired|invalid-verification-id|session-expired/i.test(code + m)) return "That code is wrong or has expired. Check it, or ask for a new one.";
    if (/too-many-requests|quota-exceeded|TOO_MANY/i.test(code + m)) return "Too many tries. Please wait a while and try again.";
    if (/invalid-phone-number|INVALID_PHONE/i.test(code + m)) return "Enter your 10-digit mobile number.";
    if (/network-request-failed/i.test(code + m)) return "No internet connection. Please try again.";
    if (/captcha|app-not-authorized|missing-client-identifier|invalid-app-credential/i.test(code + m)) return "Login could not start on this device. Please update the app or try again later.";
    if (/JWT|session|log in again|refresh token|requires-recent-login/i.test(m)) return "Please log in again.";
    return m || "Something went wrong. Please try again.";
  }
  function fail(e) { console.error(e); toast(sayError(e), true); }

  function screen(id) { $$(".screen").forEach(function (s) { s.classList.toggle("is-on", s.id === id); }); }

  function openExternal(url) {
    if (/^(tel|upi|mailto):/.test(url)) { window.location.href = url; return; }
    window.open(url, "_blank");
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest("[data-ext]");
    if (!a) return;
    e.preventDefault();
    var k = a.dataset.ext;
    openExternal(k === "privacy" ? CONFIG.SITE + "/privacy.html" : k === "site" ? CONFIG.SITE + "/" : k === "deletion" ? CONFIG.SITE + "/delete-account.html" : k);
  });

  /* ---------- bottom sheet ---------- */
  var sheetDone = null;
  function openSheet(html) {
    $("#sheetCard").innerHTML = html;
    $("#sheet").hidden = false;
    return $("#sheetCard");
  }
  function closeSheet(v) {
    $("#sheet").hidden = true;
    var d = sheetDone; sheetDone = null;
    if (d) d(v);
  }
  $("#sheet").addEventListener("click", function (e) { if (e.target.id === "sheet" || e.target.closest("[data-close]")) closeSheet(false); });
  function ask(title, text, ok, danger) {
    return new Promise(function (resolve) {
      sheetDone = resolve;
      var card = openSheet("<h2>" + esc(title) + "</h2>" + (text ? '<p class="muted">' + esc(text) + "</p>" : "") +
        '<div class="sheet__btns"><button class="btn" data-close>Back</button><button class="btn ' + (danger ? "btn--danger" : "btn--dark") + '" data-ok>' + esc(ok) + "</button></div>");
      $("[data-ok]", card).addEventListener("click", function () { closeSheet(true); });
    });
  }

  /* ---------- data ---------- */
  /* ---------- login (Firebase phone auth) ----------
     In the Android app the native Firebase plugin sends the SMS (no captcha, can read the code itself);
     in a browser the Firebase web SDK does it with an invisible reCAPTCHA. Both give a Firebase ID token,
     which Supabase accepts (Authentication → Third-party Auth → Firebase). */
  var Auth = (function () {
    var FBP = plugin("FirebaseAuthentication");
    if (FBP) {
      var verificationId = null, phone = null, autoDone = null;
      FBP.addListener("phoneVerificationCompleted", function () { if (autoDone) autoDone(); });
      return {
        ready: function () { return FBP.getCurrentUser().then(function (r) { return r.user; }); },
        token: function () {
          return FBP.getCurrentUser().then(function (r) { return r.user ? FBP.getIdToken().then(function (t) { return t.token; }) : null; }).catch(function () { return null; });
        },
        // resolves "code" when the SMS is on its way, or "done" when Android verified the number by itself
        send: function (ph, resend) {
          phone = ph;
          return new Promise(function (resolve, reject) {
            var subs = [], finish = function (fn, v) { subs.forEach(function (p) { p.then(function (h) { h.remove(); }); }); fn(v); };
            subs.push(FBP.addListener("phoneCodeSent", function (e) { verificationId = e.verificationId; finish(resolve, "code"); }));
            subs.push(FBP.addListener("phoneVerificationFailed", function (e) { finish(reject, { code: e.code, message: e.message }); }));
            subs.push(FBP.addListener("phoneVerificationCompleted", function (e) { if (e.user) finish(resolve, "done"); }));
            FBP.signInWithPhoneNumber({ phoneNumber: ph, resendCode: !!resend }).catch(function (e) { finish(reject, e); });
          });
        },
        confirm: function (code) { return FBP.confirmVerificationCode({ verificationId: verificationId, verificationCode: code }); },
        onAuto: function (fn) { autoDone = fn; },
        signOut: function () { return FBP.signOut(); },
        deleteUser: function () { return FBP.deleteUser(); }
      };
    }
    if (!CONFIG.FIREBASE || !window.firebase) return null;
    firebase.initializeApp(CONFIG.FIREBASE);
    var auth = firebase.auth(), confirmation = null, verifier = null;
    if (CONFIG.FIREBASE_EMULATOR) auth.useEmulator(CONFIG.FIREBASE_EMULATOR, { disableWarnings: true }); // tests only
    auth.languageCode = "en";
    var newVerifier = function () {
      if (verifier) { try { verifier.clear(); } catch (e) { /* already gone */ } }
      $("#recaptchaBox").innerHTML = "<div></div>";
      verifier = new firebase.auth.RecaptchaVerifier($("#recaptchaBox div"), { size: "invisible" });
      return verifier;
    };
    return {
      ready: function () { return new Promise(function (ok) { var stop = auth.onAuthStateChanged(function (u) { stop(); ok(u); }); }); },
      token: function () { return auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(null); },
      send: function (ph) {
        return auth.signInWithPhoneNumber(ph, newVerifier()).then(function (c) { confirmation = c; return "code"; });
      },
      confirm: function (code) { return confirmation.confirm(code); },
      onAuto: function () { /* only on Android */ },
      signOut: function () { return auth.signOut(); },
      deleteUser: function () { return auth.currentUser ? auth.currentUser.delete() : Promise.resolve(); }
    };
  })();
  var sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    accessToken: function () { return Auth ? Auth.token() : Promise.resolve(null); }
  });
  var S = { list: [], cid: null, sum: null, channel: null };
  var cust = function () { return S.sum && S.sum.customer; };
  var rpc = function (fn, args) { return sb.rpc(fn, args || {}).then(function (r) { if (r.error) throw r.error; return r.data; }); };
  var rows = function (q) { return q.then(function (r) { if (r.error) throw r.error; return r.data; }); };
  var today = function () { return S.sum ? S.sum.today : toISO(new Date()); };
  var firstDay = function () { return S.sum ? S.sum.first_day : addDays(toISO(new Date()), 1); };
  var cutoffText = function () { var h = S.sum ? S.sum.cutoff_hour : 21; return (h % 12 || 12) + (h < 12 || h === 24 ? " AM" : " PM"); };

  function loadSummary() {
    return rpc("app_summary", { cid: S.cid }).then(function (s) { S.sum = s; renderBell(); return s; });
  }

  /* ==========================================================
     WELCOME, SIGN UP, SIGN IN (phone + SMS code)
     Sign up: details first, then the SMS code, then the account is made.
     Sign in: number, then the code. Firebase keeps the login on the phone,
     so the app opens signed in until the customer logs out.
     ========================================================== */
  var signupForm = $("#signupForm"), phoneForm = $("#phoneForm"), codeForm = $("#codeForm");
  var loginPhone = "", pending = null, finishing = false, resendTimer;
  var authBack = "welcome"; // where "Change number" goes back to
  var authView = "welcome";
  function showAuth(view) {
    authView = view;
    $("#authBackBtn").hidden = view === "welcome" || (view === "signup" && finishing);
    $("#welcome").hidden = view !== "welcome";
    signupForm.hidden = view !== "signup";
    phoneForm.hidden = view !== "signin";
    codeForm.hidden = view !== "code";
    $(".auth").classList.toggle("is-form", view !== "welcome");
    ["#signupErr", "#phoneErr", "#codeErr"].forEach(function (s) { $(s).textContent = ""; });
    window.scrollTo(0, 0);
  }
  function setSignupMode(finish, note) {
    finishing = finish;
    var ph = signupForm.elements.phone;
    ph.disabled = finish;
    if (finish) ph.value = loginPhone;
    $("#signupTitle").textContent = finish ? "Complete your sign-up" : "Create your account";
    $("#signupBtn").textContent = finish ? "Create account" : "Sign up";
    $("#signupNote").hidden = !note; $("#signupNote").textContent = note || "";
    $("#signupSwitch").hidden = finish; $("#signupOut").hidden = !finish;
    $("#authBackBtn").hidden = authView === "welcome" || (authView === "signup" && finish);
  }
  function showLogin() {
    stopLive();
    S = { list: [], cid: null, sum: null, channel: null };
    pending = null; loginPhone = "";
    history.replaceState(null, "", "#home"); // the next sign-in opens the home screen
    [signupForm, phoneForm, codeForm].forEach(function (f) { f.reset(); });
    setSignupMode(false);
    showAuth("welcome");
    screen("sLogin");
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-auth]");
    if (!b || !$("#sLogin").classList.contains("is-on")) return;
    var v = b.dataset.auth;
    if (v === "signup") setSignupMode(false);
    showAuth(v);
    var first = v === "signup" ? signupForm.elements.name : v === "signin" ? phoneForm.elements.phone : null;
    if (first) first.focus();
  });
  var tenDigits = function (v) { var d = String(v || "").replace(/\D/g, ""); if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2); return d; };
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function startResend() {
    var n = 60, b = $("#resendCode");
    var tick = function () {
      b.textContent = n > 0 ? "Resend code in " + n + "s" : "Resend code";
      b.disabled = n > 0;
      if (n-- <= 0) clearInterval(resendTimer);
    };
    clearInterval(resendTimer); tick();
    resendTimer = setInterval(tick, 1000);
  }
  function sendCode(resend) {
    if (!Auth) return Promise.reject(new Error("Login is being set up. Please try again later."));
    return Auth.send("+91" + loginPhone, resend);
  }
  // send the SMS, then show the code box (or log straight in when Android read the SMS itself)
  function askForCode(btn, label, errBox, back) {
    btn.disabled = true; btn.textContent = "Sending code…";
    return sendCode().then(function (how) {
      if (how === "done") { autoLogin(); return; }
      authBack = back;
      showAuth("code");
      $("#codePhone").textContent = "+91 " + loginPhone.slice(0, 5) + " " + loginPhone.slice(5);
      codeForm.elements.code.value = "";
      codeForm.elements.code.focus();
      startResend();
    }).catch(function (e) {
      errBox.textContent = sayError(e);
    }).then(function () { btn.disabled = false; btn.textContent = label; });
  }
  // Android can confirm the number by itself (reads the SMS): log straight in
  var loggingIn = false;
  var autoLogin = function () {
    if (loggingIn || !$("#sLogin").classList.contains("is-on")) return;
    loggingIn = true; clearInterval(resendTimer);
    afterLogin().catch(fail).then(function () { loggingIn = false; });
  };
  if (Auth) Auth.onAuto(autoLogin);

  // Sign up: check the details, then verify the number
  signupForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = signupForm.elements, err = $("#signupErr"), btn = $("#signupBtn");
    var d = {
      name: f.name.value.trim(), phone: finishing ? loginPhone : tenDigits(f.phone.value),
      email: f.email.value.trim(), address: f.address.value.trim(), branch: f.branch.value
    };
    err.textContent = "";
    if (d.name.length < 2) { err.textContent = "Enter your full name."; f.name.focus(); return; }
    if (!finishing && !/^[6-9]\d{9}$/.test(d.phone)) { err.textContent = "Enter your 10-digit mobile number."; f.phone.focus(); return; }
    if (d.email && !EMAIL.test(d.email)) { err.textContent = "Enter a valid email, or leave it empty."; f.email.focus(); return; }
    if (d.address.length < 5) { err.textContent = "Enter your delivery address."; f.address.focus(); return; }
    pending = d;
    if (finishing) {
      // already verified (signed in without an account): create it now
      btn.disabled = true;
      createProfile(d).then(enterApp).catch(function (e2) { err.textContent = sayError(e2); }).then(function () { btn.disabled = false; });
      return;
    }
    loginPhone = d.phone;
    askForCode(btn, "Sign up", err, "signup");
  });
  // Sign in: number, then the code
  phoneForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var err = $("#phoneErr"), d = tenDigits(phoneForm.elements.phone.value);
    err.textContent = "";
    if (!/^[6-9]\d{9}$/.test(d)) { err.textContent = "Enter your 10-digit mobile number."; return; }
    loginPhone = d; pending = null;
    askForCode($("button[type=submit]", phoneForm), "Send code", err, "signin");
  });
  codeForm.elements.code.addEventListener("input", function () {
    this.value = this.value.replace(/\D/g, "").slice(0, 6);
    if (this.value.length === 6) codeForm.requestSubmit();
  });
  codeForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var err = $("#codeErr"), btn = $('button[type="submit"]', codeForm), code = codeForm.elements.code.value;
    err.textContent = "";
    if (!/^\d{6}$/.test(code)) { err.textContent = "Enter the 6-digit code."; return; }
    if (loggingIn) return;
    btn.disabled = true; btn.textContent = "Checking…"; loggingIn = true;
    Auth.confirm(code).then(function () {
      clearInterval(resendTimer);
      return afterLogin();
    }).catch(function (e2) {
      err.textContent = sayError(e2);
    }).then(function () { loggingIn = false; btn.disabled = false; btn.textContent = "Verify and continue"; });
  });
  // Back one step: SMS code -> the form it came from -> welcome. False when there is nowhere to go.
  function authGoBack() {
    if (authView === "welcome" || (authView === "signup" && finishing)) return false;
    if (authView === "code") { clearInterval(resendTimer); showAuth(authBack); }
    else showAuth("welcome");
    return true;
  }
  $("#authBackBtn").addEventListener("click", authGoBack);
  $("#changePhone").addEventListener("click", function () {
    clearInterval(resendTimer);
    showAuth(authBack);
    (authBack === "signup" ? signupForm.elements.phone : phoneForm.elements.phone).focus();
  });
  $("#resendCode").addEventListener("click", function () {
    sendCode(true).then(function (how) { if (how === "done") { autoLogin(); return; } toast("A new code is on its way"); startResend(); }).catch(fail);
  });
  $("#useOther").addEventListener("click", function () { Auth.signOut().then(showLogin, showLogin); });
  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-logout]")) return;
    ask("Log out?", "You can sign in again with your mobile number.", "Log out").then(function (yes) {
      if (yes) Auth.signOut().then(showLogin, showLogin);
    });
  });

  /* ---------- after the code: find the account, or create it ---------- */
  function afterLogin() {
    return rpc("app_link_account").then(function (list) {
      S.list = list || [];
      if (!S.list.length) {
        if (pending) {
          // new customer from Sign up
          return createProfile(pending).then(enterApp).catch(function (e) {
            showFinish(null); $("#signupErr").textContent = sayError(e);
          });
        }
        showFinish(loginPhone ? "There is no account for +91 " + loginPhone + " yet. Fill in your details to sign up." : "Fill in your details to finish signing up.");
        return;
      }
      if (pending) toast("You already have an account with this number. You are signed in.");
      pending = null;
      var saved = null;
      try { saved = localStorage.getItem("kf_app_cid"); } catch (e) { /* ignore */ }
      S.cid = (S.list.filter(function (c) { return c.id === saved; })[0] || S.list[0]).id;
      return enterApp();
    });
  }
  // signed in (number verified) but no account yet: the sign-up form, number fixed
  function showFinish(note) {
    var keep = pending;
    setSignupMode(true, note);
    if (keep) {
      var f = signupForm.elements;
      f.name.value = keep.name; f.email.value = keep.email; f.address.value = keep.address; f.branch.value = keep.branch;
    }
    showAuth("signup");
    if (note) $("#signupNote").hidden = false;
    screen("sLogin");
  }
  function createProfile(d) {
    var args = { p_name: d.name, p_branch: d.branch, p_location: null, p_address: d.address };
    var withEmail = Object.assign({ p_email: d.email || null }, args);
    return rpc("app_create_profile", withEmail).catch(function (e) {
      // the database has not got the email version yet: sign up without the email
      if (/PGRST202|Could not find the function/i.test(((e && e.code) || "") + ((e && e.message) || ""))) return rpc("app_create_profile", args);
      throw e;
    }).then(function (c) { pending = null; S.list = [c]; S.cid = c.id; });
  }

  function enterApp() {
    try { localStorage.setItem("kf_app_cid", S.cid); } catch (e) { /* ignore */ }
    return loadSummary().then(function () {
      screen("sMain");
      startLive();
      route();
    });
  }

  /* ==========================================================
     ROUTER: #home #calendar #orders #bills #account and sub-pages
     ========================================================== */
  var TAB_OF = { home: "home", plan: "home", pause: "home", notes: "home", calendar: "calendar", orders: "orders", neworder: "orders", bills: "bills", account: "account", editprofile: "account" };
  var VIEWS = {};
  var renderNo = 0;
  function route() {
    if (!S.sum) return;
    var parts = (location.hash || "#home").slice(1).split("/"), name = VIEWS[parts[0]] ? parts[0] : "home";
    $$(".tabs button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.go === TAB_OF[name]); });
    var my = ++renderNo;
    var out = VIEWS[name](parts.slice(1));
    var view = $("#view");
    if (out && out.then) {
      view.innerHTML = '<div class="loading"><div class="spinner spinner--dark"></div></div>';
      out.then(function (html) { if (my === renderNo) { view.innerHTML = html; wire(name, view); } })
        .catch(function (e) { if (my === renderNo) view.innerHTML = header("Kanveraw Farms") + '<div class="page"><p class="empty">' + esc(sayError(e)) + '</p><button class="btn btn--dark btn--block" onclick="location.reload()">Try again</button></div>'; });
    } else { view.innerHTML = out; wire(name, view); }
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  $$(".tabs button").forEach(function (b) { b.addEventListener("click", function () { go(b.dataset.go, true); }); });
  function go(name, replace) {
    var h = "#" + name;
    if (location.hash === h) { route(); return; }
    if (replace) history.replaceState(null, "", h); else history.pushState(null, "", h);
    route();
  }
  var WIRE = {};
  function wire(name, view) { if (WIRE[name]) WIRE[name](view); }
  function header(title, sub, back) {
    return '<header class="top top--row">' + (back ? '<button class="back" onclick="history.length > 1 ? history.back() : (location.hash = \'#home\')" aria-label="Back">←</button>' : "") +
      '<div style="flex:1">' + "<h1>" + esc(title) + "</h1>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + "</div></header>";
  }
  function renderBell() {
    var b = $("#bellCount");
    if (b) { b.textContent = S.sum.unread; b.hidden = !S.sum.unread; }
  }
  function waitBanner() {
    return cust().approved ? "" : '<p class="banner banner--wait">⏳ Thanks for signing up! Kanveraw Farms will confirm your account soon, usually the same day. You can then set your daily milk and order.</p>';
  }

  /* ---------- HOME ---------- */
  function dayLine(d) {
    var plan = litresOf(d.plan_half, d.plan_one), extra = litresOf(d.extra_half, d.extra_one);
    if (d.got) return { title: qtyText(d.half, d.one), tag: '<span class="tag tag--done">Delivered</span>' };
    var h = (d.paused ? 0 : d.plan_half) + d.extra_half, o = (d.paused ? 0 : d.plan_one) + d.extra_one;
    if (!h && !o) return { title: d.paused ? "Paused" : "No milk", tag: d.paused ? '<span class="tag tag--paused">Paused</span>' : "" };
    return { title: qtyText(h, o), tag: (d.paused && plan ? '<span class="tag tag--paused">Daily milk paused</span> ' : "") + (extra ? '<span class="tag tag--order">+ order</span>' : "") };
  }
  VIEWS.home = function () {
    var t = today(), f = firstDay();
    return Promise.all([
      rpc("app_days", { cid: S.cid, p_from: t, p_to: addDays(t, 1) }),
      rows(sb.from("orders").select("*").eq("customer_id", S.cid).gte("deliver_on", t).in("status", ["placed", "accepted"]).order("deliver_on").limit(3)),
      rpc("app_statement", { cid: S.cid, p_from: monthStart(t), p_to: t })
    ]).then(function (r) {
      var days = r[0], orders = r[1], st = r[2], c = cust(), s = S.sum, ok = c.approved;
      var d0 = days[0], d1 = days[1], n0 = dayLine(d0), n1 = dayLine(d1);
      var noPlan = days.every(function (d) { return !d.plan_half && !d.plan_one; });
      var mL = st.days.reduce(function (a, d) { return a + litresOf(d.half, d.one); }, 0);
      var mAmt = st.days.reduce(function (a, d) { return a + litresOf(d.half, d.one) * d.rate; }, 0);
      var mPaid = st.payments.reduce(function (a, p) { return a + Number(p.amount); }, 0);

      // greeting
      var html = '<header class="top hello"><div class="top--row"><div style="min-width:0"><p>' + greeting() + ",</p><h1>" + esc(c.name) + '</h1><p class="hello__sub">Welcome to Kanveraw Farms</p></div>' +
        '<button class="bell" data-nav="notes" aria-label="Notifications">🔔<b id="bellCount"' + (s.unread ? "" : " hidden") + ">" + s.unread + "</b></button></div></header>" +
        '<div class="page stack">' + waitBanner();

      // order details
      html += '<div class="section-title"><h2>Order details</h2><button class="link" data-go="orders">All orders</button></div>' +
        '<div class="card next"><div class="next__head"><h3>Tomorrow</h3><small>' + dayName(d1.date) + "</small></div>" +
        '<div class="next__qty">' + esc(n1.title) + "</div><div>" + n1.tag + "</div>" +
        '<p class="next__note">' + (f === d1.date ? "You can change tomorrow's milk until " + cutoffText() + " today." : "Changes for tomorrow are closed. You can still change from " + dayName(f) + ".") + "</p>" +
        '<div class="today-line"><span>Today · ' + esc(dayName(d0.date)) + "</span><b>" + esc(n0.title) + "</b> " + n0.tag + "</div>" +
        (ok ? '<div class="chips"><button class="chip" data-nav="plan">Change daily milk</button><button class="chip" data-nav="pause">Pause</button><button class="chip" data-nav="neworder">Order extra</button></div>' : "") + "</div>";
      if (ok && noPlan) html += '<button class="card next" data-nav="plan" style="text-align:left;font:inherit;cursor:pointer"><h3>🥛 Set your daily milk</h3><p class="muted small">Choose how many ½ L and 1 L packets you want every morning.</p></button>';
      if (orders.length) html += '<div class="list">' + orders.map(function (o) {
        var stx = STATUS[o.status] || [o.status, ""];
        return '<div class="item"><div><b>' + esc(qtyText(o.half_qty, o.one_qty)) + "</b><small>Extra order · " + esc(dayName(o.deliver_on)) + '</small></div><span class="tag tag--' + stx[1] + '">' + esc(stx[0]) + "</span></div>";
      }).join("") + "</div>";

      // bill details
      html += '<div class="section-title"><h2>Bill details</h2><button class="link" data-go="bills">Full bill</button></div>' +
        '<div class="card money"><small>Balance to pay</small><b>' + money(Math.max(0, s.due)) + "</b>" +
        (s.due < -0.009 ? '<p class="small" style="margin:-.4rem 0 .6rem">You have ' + money(-s.due) + " in advance.</p>" : "") +
        '<div class="bill-mini"><div><small>' + esc(niceDate(t, { month: "long" })) + " milk</small><b>" + litres(mL) + "</b></div><div><small>Amount</small><b>" + money(mAmt) + "</b></div><div><small>Paid</small><b>" + money(mPaid) + "</b></div></div>" +
        (s.reported > 0 ? '<p class="small reported">⏳ ' + money(s.reported) + " you reported paying is waiting for confirmation.</p>" : "") +
        '<div class="chips"><button class="btn btn--lime btn--sm" data-go="bills">View bill</button>' + (s.upi_id && s.due > 0.009 ? '<button class="btn btn--sm" data-upi>Pay by UPI</button>' : "") + '<button class="btn btn--sm" data-paid>I have paid</button></div></div>';

      // products, as on the website
      html += '<div class="section-title"><h2>Products available</h2><a href="#" data-ext="site">Website</a></div><div class="products">' +
        PRODUCTS.map(function (p) {
          return '<article class="prod"><div class="prod__media" style="--bg:' + p.bg + '">' + (p.tag ? '<span class="prod__tag' + (p.red ? " is-red" : "") + '">' + esc(p.tag) + "</span>" : "") +
            '<img src="../assets/img/products/' + p.img + '.webp" alt="' + esc(p.name) + '" loading="lazy" /></div><div class="prod__body"><h3>' + esc(p.name) + "</h3><p>" + esc(p.desc) + "</p>" +
            '<div class="prod__foot"><span class="price">' + esc(p.milk ? money(s.rate) + " / L" : p.price) + "</span>" +
            (p.milk && ok ? '<button class="btn btn--lime btn--xs" data-nav="neworder">Order</button>' : '<a href="#" class="btn btn--lime btn--xs" data-ext="' + esc(waLink("Hi Kanveraw Farms, I would like to order " + p.name + ".")) + '">Order</a>') +
            "</div></div></article>";
        }).join("") + '</div><p class="muted tiny">Prices may change with the season. Milk shows your own rate. Other products: order on WhatsApp or at the outlet.</p>';
      html += '<a class="btn btn--block" href="tel:+91' + esc(s.support_phone) + '">📞 Call Kanveraw Farms</a>';
      S.homeDays = days;
      return html + "</div>";
    });
  };
  function greeting() {
    var h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" })) % 24;
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }
  function waLink(text) { return "https://wa.me/91" + (S.sum ? S.sum.support_phone : "9010304242") + "?text=" + encodeURIComponent(text); }
  function payUpi() {
    var s = S.sum;
    openExternal("upi://pay?pa=" + encodeURIComponent(s.upi_id) + "&pn=" + encodeURIComponent("Kanveraw Farms") + "&am=" + Math.max(0, s.due).toFixed(2) + "&cu=INR&tn=" + encodeURIComponent("Milk bill " + cust().name));
    toast("After paying, tap \"I have paid\" so we can confirm it.");
  }

  // shared click handling for all views
  document.addEventListener("click", function (e) {
    var n = e.target.closest("[data-nav]");
    if (n && !n.disabled) { e.preventDefault(); go(n.dataset.nav + (n.dataset.arg ? "/" + n.dataset.arg : "")); return; }
    var g = e.target.closest("[data-go]");
    if (g && !g.closest(".tabs")) { e.preventDefault(); go(g.dataset.go, true); return; }
    if (e.target.closest("[data-upi]")) { payUpi(); return; }
    var d = e.target.closest("[data-day]");
    if (d) showDay(d.dataset.day);
  });

  // one day in detail (from the week strip or the calendar)
  function showDay(date) {
    var src = (S.calDays || []).concat(S.homeDays || []).filter(function (x) { return x.date === date; })[0];
    if (!src) return;
    var l = dayLine(src), canChange = date >= firstDay() && cust().approved;
    var html = "<h2>" + esc(niceDate(date, { weekday: "long", day: "numeric", month: "long" })) + "</h2>";
    if (src.got) html += '<p><span class="tag tag--done">Delivered</span></p><p class="next__qty">' + esc(qtyText(src.half, src.one)) + '</p><p class="muted">' + litres(litresOf(src.half, src.one)) + " × " + money(src.rate) + " = <b>" + money(litresOf(src.half, src.one) * src.rate) + "</b></p>";
    else html += '<p class="next__qty">' + esc(l.title) + "</p><p>" + l.tag + "</p>";
    var parts = [];
    if (src.plan_half || src.plan_one) parts.push("Daily milk: " + qtyText(src.plan_half, src.plan_one) + (src.paused ? " (paused)" : ""));
    else if (src.paused) parts.push("Paused");
    if (src.extra_half || src.extra_one) parts.push("Extra order: " + qtyText(src.extra_half, src.extra_one));
    if (parts.length) html += '<p class="muted small">' + esc(parts.join(" · ")) + "</p>";
    if (!src.got && date < today()) html += '<p class="muted small">No milk was recorded for this day.</p>';
    html += canChange ? '<div class="sheet__btns">' + (src.paused ? '<button class="btn" data-close data-nav="pause">Pauses</button>' : '<button class="btn" data-pauseday="' + date + '">Pause this day</button>') +
      '<button class="btn btn--dark" data-close data-nav="neworder" data-arg="' + date + '">Order extra</button></div>' : '<button class="btn btn--block" data-close>Close</button>';
    var card = openSheet(html);
    var p = $("[data-pauseday]", card);
    if (p) p.addEventListener("click", function () {
      p.disabled = true;
      rpc("app_add_pause", { cid: S.cid, p_from: date, p_to: date }).then(function () { closeSheet(); toast("Milk paused on " + niceDate(date)); route(); }).catch(function (e) { p.disabled = false; fail(e); });
    });
  }

  /* ---------- DAILY MILK ---------- */
  function stepper(name, val) {
    return '<div class="step" data-step="' + name + '"><button type="button" data-d="-1" aria-label="Less">−</button><output>' + val + '</output><button type="button" data-d="1" aria-label="More">+</button></div>';
  }
  function wireSteppers(root, onChange) {
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-d]");
      if (!b) return;
      var out = $("output", b.parentNode), v = Math.max(0, Math.min(20, Number(out.textContent) + Number(b.dataset.d)));
      out.textContent = v;
      if (onChange) onChange();
    });
  }
  var stepVal = function (root, name) { return Number($('[data-step="' + name + '"] output', root).textContent); };
  function dateChips(kind) {
    var f = firstDay(), next = addMonths(today(), 1);
    var list = [[f, f === addDays(today(), 1) ? "Tomorrow" : dayName(f)]];
    if (kind === "plan" && next > f) list.push([next, "1st of next month"]);
    if (kind === "order") list.push([addDays(f, 1), dayName(addDays(f, 1))]);
    return '<div class="chips">' + list.map(function (x) { return '<button type="button" class="chip" data-date="' + x[0] + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>";
  }
  VIEWS.plan = function () {
    return rows(sb.from("daily_plans").select("effective_from, half_qty, one_qty, changed_by").eq("customer_id", S.cid).order("effective_from")).then(function (list) {
      var t = today(), cur = null, later = [];
      list.forEach(function (p) { if (p.effective_from <= t) cur = p; else later.push(p); });
      var base = later.length ? later[later.length - 1] : cur || { half_qty: 0, one_qty: 1 };
      var now = cur && cur.half_qty + cur.one_qty ? qtyText(cur.half_qty, cur.one_qty) + " every day" : "No daily milk";
      var html = header("Daily milk", "Delivered every morning", true) + '<form class="page stack" id="planForm" novalidate>' +
        '<div class="card"><small class="muted">Now</small><h2>' + esc(now) + "</h2>" +
        later.map(function (p) { return '<p class="small" style="margin-top:.4rem"><span class="tag">From ' + esc(dayName(p.effective_from)) + "</span> " + esc(p.half_qty + p.one_qty ? qtyText(p.half_qty, p.one_qty) : "Stopped") + (p.changed_by === "admin" ? ' <small class="by-us">· set by Kanveraw Farms</small>' : "") + "</p>"; }).join("") + "</div>" +
        '<div class="qty"><div><small>½ litre packets</small>' + stepper("half", base.half_qty) + "</div><div><small>1 litre packets</small>" + stepper("one", base.one_qty) + "</div></div>" +
        '<p class="est" id="planEst"></p>' +
        '<label>Starting from<input type="date" name="from" min="' + firstDay() + '" max="' + addDays(t, 60) + '" value="' + firstDay() + '" /></label>' + dateChips("plan") +
        '<p class="muted small">Changes for tomorrow are accepted until ' + cutoffText() + " today.</p>" +
        '<button class="btn btn--dark btn--block" type="submit">Save daily milk</button>' +
        (cur && cur.half_qty + cur.one_qty || later.length ? '<button class="btn btn--danger btn--block" type="button" id="stopPlan">Stop daily milk</button>' : "") + "</form>";
      return html;
    });
  };
  WIRE.plan = function (v) {
    var f = $("#planForm", v);
    var est = function () {
      var l = litresOf(stepVal(f, "half"), stepVal(f, "one"));
      $("#planEst", v).textContent = l ? litres(l) + " a day × " + money(S.sum.rate) + " = " + money(l * S.sum.rate) + " a day (about " + money(l * S.sum.rate * 30) + " a month)" : "";
    };
    wireSteppers(f, est); est();
    wireDateChips(f);
    var save = function (h, o, from, msg) {
      return rpc("app_set_plan", { cid: S.cid, p_half: h, p_one: o, p_from: from }).then(function () { toast(msg); history.back(); });
    };
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var h = stepVal(f, "half"), o = stepVal(f, "one"), from = f.elements.from.value, btn = $('button[type="submit"]', f);
      if (!h && !o) { toast("Choose at least one packet, or use Stop daily milk.", true); return; }
      if (!from) { toast("Choose the starting date.", true); return; }
      btn.disabled = true;
      save(h, o, from, "Daily milk saved: " + qtyText(h, o) + " from " + niceDate(from)).catch(fail).then(function () { btn.disabled = false; });
    });
    var stop = $("#stopPlan", v);
    if (stop) stop.addEventListener("click", function () {
      var from = f.elements.from.value || firstDay();
      ask("Stop daily milk?", "No daily milk from " + niceDate(from) + ". You can start again any time.", "Stop", true).then(function (yes) {
        if (yes) save(0, 0, from, "Daily milk stopped from " + niceDate(from)).catch(fail);
      });
    });
  };
  function wireDateChips(f) {
    f.addEventListener("click", function (e) {
      var c = e.target.closest("[data-date]");
      if (!c) return;
      var input = $('input[type="date"]', f);
      input.value = c.dataset.date;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  /* ---------- PAUSE ---------- */
  VIEWS.pause = function () {
    return rows(sb.from("pauses").select("id, from_date, to_date, changed_by").eq("customer_id", S.cid).gte("to_date", today()).order("from_date")).then(function (list) {
      var f = firstDay();
      return header("Pause milk", "Going away? Pause your daily milk.", true) + '<form class="page stack" id="pauseForm" novalidate>' +
        '<div class="card stack"><div class="qty" style="gap:.6rem"><label>First day<input type="date" name="from" min="' + f + '" value="' + f + '" /></label>' +
        '<label>Last day<input type="date" name="to" min="' + f + '" value="' + f + '" /></label></div>' +
        '<div class="chips"><button type="button" class="chip" data-len="1">1 day</button><button type="button" class="chip" data-len="3">3 days</button><button type="button" class="chip" data-len="7">1 week</button><button type="button" class="chip" data-len="30">1 month</button></div>' +
        '<p class="muted small">Orders you placed for these days still come. Pauses for tomorrow close at ' + cutoffText() + " today.</p>" +
        '<button class="btn btn--dark btn--block" type="submit">Pause milk</button></div>' +
        '<h2>Planned pauses</h2><div class="list">' +
        (list.map(function (p) {
          var byUs = p.changed_by === "admin", canEnd = p.to_date >= f && !byUs;
          return '<div class="item"><div><b>' + esc(dayName(p.from_date)) + (p.to_date > p.from_date ? " – " + esc(dayName(p.to_date)) : "") + "</b><small>" +
            (p.from_date <= today() ? "Paused now" : "Coming up") + "</small>" + (byUs ? '<small class="by-us">Set by Kanveraw Farms · call us to change</small>' : "") + "</div>" + (canEnd ? '<button type="button" class="btn btn--sm" data-resume="' + p.id + '">Resume</button>' : "") + "</div>";
        }).join("") || '<p class="empty">No pauses planned.</p>') + "</div></form>";
    });
  };
  WIRE.pause = function (v) {
    var f = $("#pauseForm", v), from = f.elements.from, to = f.elements.to;
    from.addEventListener("change", function () { to.min = from.value; if (to.value < from.value) to.value = from.value; });
    f.addEventListener("click", function (e) {
      var c = e.target.closest("[data-len]");
      if (c) { to.value = addDays(from.value || firstDay(), Number(c.dataset.len) - 1); return; }
      var r = e.target.closest("[data-resume]");
      if (r) {
        ask("Resume milk?", "Your daily milk starts again from " + niceDate(firstDay()) + ".", "Resume").then(function (yes) {
          if (yes) rpc("app_end_pause", { p_id: Number(r.dataset.resume) }).then(function () { toast("Milk resumes from " + niceDate(firstDay())); route(); }).catch(fail);
        });
      }
    });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!from.value || !to.value) { toast("Choose the dates.", true); return; }
      var btn = $('button[type="submit"]', f);
      btn.disabled = true;
      rpc("app_add_pause", { cid: S.cid, p_from: from.value, p_to: to.value })
        .then(function () { toast("Milk paused " + niceDate(from.value) + (to.value > from.value ? " – " + niceDate(to.value) : "")); route(); })
        .catch(fail).then(function () { btn.disabled = false; });
    });
  };

  /* ---------- ORDERS ---------- */
  var STATUS = { placed: ["Waiting for confirmation", "wait"], accepted: ["Confirmed", "done"], delivered: ["Delivered", "done"], cancelled: ["Cancelled", "paused"], rejected: ["Not accepted", "no"] };
  VIEWS.orders = function () {
    return rows(sb.from("orders").select("*").eq("customer_id", S.cid).order("deliver_on", { ascending: false }).order("id", { ascending: false }).limit(40)).then(function (list) {
      var f = firstDay();
      return header("Orders", "Extra milk for a day") + '<div class="page stack">' + waitBanner() +
        '<button class="btn btn--dark btn--block" data-nav="neworder"' + (cust().approved ? "" : " disabled") + ">＋ New order</button>" +
        '<div class="list">' + (list.map(function (o) {
          var st = STATUS[o.status] || [o.status, ""];
          var canCancel = (o.status === "placed" || o.status === "accepted") && o.deliver_on >= f && !o.changed_by_admin;
          return '<div class="item"><div><b>' + esc(qtyText(o.half_qty, o.one_qty)) + "</b><small>" + esc(dayName(o.deliver_on)) + " · " + litres(litresOf(o.half_qty, o.one_qty)) + "</small>" +
            '<span class="tag tag--' + st[1] + '">' + esc(st[0]) + "</span>" + (o.reason ? '<small>' + esc(o.reason) + "</small>" : "") + (o.note ? "<small>Note: " + esc(o.note) + "</small>" : "") + (o.changed_by_admin ? '<small class="by-us">Changed by Kanveraw Farms · call us to change</small>' : "") + "</div>" +
            (canCancel ? '<button class="btn btn--sm" data-cancel="' + o.id + '">Cancel</button>' : "") + "</div>";
        }).join("") || '<p class="empty">No orders yet. Your daily milk comes without ordering; use orders for extra milk on a day.</p>') + "</div></div>";
    });
  };
  WIRE.orders = function (v) {
    v.addEventListener("click", function (e) {
      var b = e.target.closest("[data-cancel]");
      if (!b) return;
      ask("Cancel this order?", null, "Cancel order", true).then(function (yes) {
        if (yes) rpc("app_cancel_order", { p_id: Number(b.dataset.cancel) }).then(function () { toast("Order cancelled"); route(); }).catch(fail);
      });
    });
  };
  VIEWS.neworder = function (args) {
    var f = firstDay(), date = args[0] && args[0] >= f ? args[0] : f;
    return header("New order", "Extra milk, delivered with your morning milk", true) + '<form class="page stack" id="orderForm" novalidate>' +
      '<label>Delivery date<input type="date" name="date" min="' + f + '" max="' + addDays(today(), 60) + '" value="' + date + '" /></label>' + dateChips("order") +
      '<div class="qty"><div><small>½ litre packets</small>' + stepper("half", 0) + "</div><div><small>1 litre packets</small>" + stepper("one", 1) + "</div></div>" +
      '<p class="est" id="orderEst"></p>' +
      '<label>Note (optional)<input type="text" name="note" maxlength="200" placeholder="e.g. Leave with the watchman" /></label>' +
      '<p class="muted small">Kanveraw Farms confirms each order. Orders for tomorrow close at ' + cutoffText() + " today.</p>" +
      '<button class="btn btn--dark btn--block" type="submit">Place order</button></form>';
  };
  WIRE.neworder = function (v) {
    var f = $("#orderForm", v);
    var est = function () { var l = litresOf(stepVal(f, "half"), stepVal(f, "one")); $("#orderEst", v).textContent = l ? litres(l) + " × " + money(S.sum.rate) + " = " + money(l * S.sum.rate) + ", added to your bill" : ""; };
    wireSteppers(f, est); est(); wireDateChips(f);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var h = stepVal(f, "half"), o = stepVal(f, "one"), d = f.elements.date.value, btn = $('button[type="submit"]', f);
      if (!h && !o) { toast("Choose how many packets.", true); return; }
      if (!d) { toast("Choose the delivery date.", true); return; }
      btn.disabled = true;
      rpc("app_place_order", { cid: S.cid, p_date: d, p_half: h, p_one: o, p_note: f.elements.note.value })
        .then(function () { toast("Order placed for " + niceDate(d) + ". We'll confirm it soon."); go("orders", true); })
        .catch(fail).then(function () { btn.disabled = false; });
    });
  };

  /* ---------- CALENDAR ---------- */
  VIEWS.calendar = function (args) {
    var m = args[0] && /^\d{4}-\d{2}$/.test(args[0]) ? args[0] + "-01" : monthStart(today());
    var from = m, to = monthEnd(m);
    return rpc("app_days", { cid: S.cid, p_from: from, p_to: to }).then(function (days) {
      S.calDays = days;
      var t = today(), got = days.filter(function (d) { return d.got; });
      var L = got.reduce(function (s, d) { return s + litresOf(d.half, d.one); }, 0), A = got.reduce(function (s, d) { return s + litresOf(d.half, d.one) * d.rate; }, 0);
      var lead = (parseISO(from).getDay() + 6) % 7;
      var cells = "";
      for (var i = 0; i < lead; i++) cells += '<span class="cd is-blank"></span>';
      days.forEach(function (d) {
        var cls = "", lab = "";
        var h = (d.paused ? 0 : d.plan_half) + d.extra_half, o = (d.paused ? 0 : d.plan_one) + d.extra_one;
        if (d.got) { cls = " is-got"; lab = litres(litresOf(d.half, d.one)).replace(" L", "L"); }
        else if (d.date >= t && d.paused && !h && !o) { cls = " is-paused"; lab = "Off"; }
        else if (d.date >= t && (h || o)) { cls = " is-plan"; lab = litres(litresOf(h, o)).replace(" L", "L"); }
        if (d.extra_half || d.extra_one) cls += " is-order";
        cells += '<button class="cd' + cls + (d.date === t ? " is-today" : "") + '" data-day="' + d.date + '"><b>' + parseISO(d.date).getDate() + "</b><i>" + esc(lab) + "</i></button>";
      });
      var prev = addMonths(m, -1).slice(0, 7), next = addMonths(m, 1).slice(0, 7);
      return header("Calendar", "Your milk, day by day") + '<div class="page stack">' +
        '<div class="cal-head"><button data-nav="calendar" data-arg="' + prev + '" aria-label="Previous month">‹</button><h2>' + esc(niceDate(m, { month: "long", year: "numeric" })) + '</h2><button data-nav="calendar" data-arg="' + next + '" aria-label="Next month">›</button></div>' +
        '<div class="cal">' + ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function (x) { return '<span class="dow">' + x + "</span>"; }).join("") + cells + "</div>" +
        '<div class="legend"><span class="l-got">Delivered</span><span class="l-plan">Planned</span><span class="l-paused">Paused</span><span class="l-order">Extra order</span></div>' +
        '<div class="stats"><div class="stat"><small>Milk this month</small><b>' + litres(L) + '</b></div><div class="stat stat--green"><small>Amount</small><b>' + money(A) + "</b></div></div>" +
        '<p class="muted small">Tap a day to see details, pause it or order extra.</p></div>';
    });
  };

  /* ---------- BILLS ---------- */
  VIEWS.bills = function (args) {
    var t = today(), k = args[0] || "month", from, to;
    if (k === "last") { from = addMonths(t, -1); to = monthEnd(from); }
    else if (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(k)) { from = k.slice(0, 10); to = k.slice(11); }
    else { k = "month"; from = monthStart(t); to = t; }
    return Promise.all([rpc("app_statement", { cid: S.cid, p_from: from, p_to: to }), loadSummary(),
      rows(sb.from("payment_reports").select("*").eq("customer_id", S.cid).order("created_at", { ascending: false }).limit(10)).catch(function () { return []; })]).then(function (r) {
      var st = r[0], s = r[1], reports = r[2];
      var milkL = st.days.reduce(function (a, d) { return a + litresOf(d.half, d.one); }, 0);
      var milk = st.days.reduce(function (a, d) { return a + litresOf(d.half, d.one) * d.rate; }, 0);
      var paid = st.payments.reduce(function (a, p) { return a + Number(p.amount); }, 0);
      var close = st.before + milk - paid;
      S.bill = { from: from, to: to, st: st, milk: milk, milkL: milkL, paid: paid, close: close };
      var html = header("Bills", niceDate(from) + " – " + niceDate(to)) + '<div class="page stack">' +
        '<div class="chips"><button class="chip' + (k === "month" ? " is-on" : "") + '" data-nav="bills" data-arg="month">This month</button><button class="chip' + (k === "last" ? " is-on" : "") + '" data-nav="bills" data-arg="last">Last month</button><button class="chip' + (k.indexOf("_") > 0 ? " is-on" : "") + '" id="billCustom">Choose dates</button></div>' +
        '<div class="stats"><div class="stat"><small>Balance from before</small><b>' + money(st.before) + '</b></div><div class="stat"><small>Milk (' + litres(milkL) + ')</small><b>' + money(milk) + '</b></div>' +
        '<div class="stat"><small>Paid</small><b>' + money(paid) + '</b></div><div class="stat stat--green"><small>' + (close < -0.009 ? "Advance" : "Balance to pay") + "</small><b>" + money(Math.abs(close) < 0.009 ? 0 : Math.abs(close)) + "</b></div></div>" +
        (Math.abs(close - s.due) > 0.009 ? '<p class="banner banner--info">Balance today, including everything so far: <b>' + money(s.due) + "</b></p>" : "") +
        '<div class="chips"><button class="btn btn--dark btn--sm" id="billPdf">⬇ Download PDF</button><button class="btn btn--lime btn--sm" id="billShare">Share</button>' + (s.upi_id && s.due > 0.009 ? '<button class="btn btn--sm" data-upi>Pay by UPI</button>' : "") + '<button class="btn btn--sm" data-paid>I have paid</button></div>' +
        '<h2>Milk</h2><div class="tbl-wrap"><table class="table"><thead><tr><th>Date</th><th>Milk</th><th class="r">Amount</th></tr></thead><tbody>' +
        (st.days.map(function (d) { var l = litresOf(d.half, d.one); return "<tr><td>" + esc(dayName(d.date)) + "</td><td>" + litres(l) + '<br><small class="muted">' + esc(qtyText(d.half, d.one)) + '</small></td><td class="r">' + money(l * d.rate) + "</td></tr>"; }).join("") ||
          '<tr><td colspan="3" class="empty">No milk in these dates.</td></tr>') +
        "</tbody>" + (st.days.length ? '<tfoot><tr><td>Total</td><td>' + litres(milkL) + '</td><td class="r">' + money(milk) + "</td></tr></tfoot>" : "") + "</table></div>";
      if (st.payments.length) html += '<h2>Payments</h2><div class="list">' + st.payments.map(function (p) {
        return '<div class="item"><div><b>' + money(p.amount) + "</b><small>" + esc(dayName(p.date)) + " · " + (p.mode === "upi" ? "UPI" : "Cash") + "</small></div><span class=\"tag tag--done\">Received</span></div>";
      }).join("") + "</div>";
      if (reports.length) html += '<h2>Payments you reported</h2><div class="list">' + reports.map(function (x) {
        var stx = PAY_STATUS[x.status] || [x.status, ""];
        return '<div class="item"><div><b>' + money(x.amount) + "</b><small>" + esc(dayName(x.paid_on)) + " · " + (x.mode === "upi" ? "UPI" : "Cash") + (x.reference ? " · ref " + esc(x.reference) : "") + "</small>" +
          '<span class="tag tag--' + stx[1] + '">' + esc(stx[0]) + "</span>" + (x.reason ? "<small>" + esc(x.reason) + "</small>" : "") + "</div>" +
          (x.status === "waiting" ? '<button class="btn btn--sm" data-unpaid="' + x.id + '">Withdraw</button>' : "") + "</div>";
      }).join("") + "</div>";
      return html + '<p class="muted small">Pay by cash or UPI at the outlet, to our delivery staff, or by UPI. Then tap "I have paid": your bill changes once Kanveraw Farms confirms it.</p></div>';
    });
  };
  var PAY_STATUS = { waiting: ["Waiting for confirmation", "wait"], confirmed: ["Confirmed", "done"], rejected: ["Not confirmed", "no"], cancelled: ["Withdrawn", "paused"] };
  // "I have paid": Kanveraw Farms confirms it, then it is on the bill
  function reportPaid() {
    var s = S.sum, t = today();
    var card = openSheet('<h2>I have paid</h2><p class="muted small">Tell us about a payment. Your bill changes once Kanveraw Farms confirms it.</p>' +
      '<form id="paidForm" class="stack" novalidate><label>Amount (₹)<input type="number" name="amount" inputmode="decimal" min="1" step="0.01" value="' + (s.due > 0.009 ? Math.round(s.due * 100) / 100 : "") + '" /></label>' +
      '<div class="qty" style="gap:.6rem"><label>Paid on<input type="date" name="date" max="' + t + '" min="' + addDays(t, -60) + '" value="' + t + '" /></label>' +
      '<label>How<select name="mode"><option value="upi">UPI</option><option value="cash">Cash</option></select></label></div>' +
      '<label>UPI reference (optional)<input type="text" name="ref" maxlength="100" placeholder="e.g. last 6 digits of the UPI ref" /></label>' +
      '<p class="err" id="paidErr" role="alert"></p><div class="sheet__btns"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn btn--dark">Send</button></div></form>');
    var f = $("#paidForm", card);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var amt = Math.round(parseFloat(f.elements.amount.value) * 100) / 100, err = $("#paidErr", card), btn = $('button[type="submit"]', f);
      err.textContent = "";
      if (!(amt > 0)) { err.textContent = "Enter the amount you paid."; return; }
      if (!f.elements.date.value) { err.textContent = "Choose the date you paid."; return; }
      btn.disabled = true;
      rpc("app_report_payment", { cid: S.cid, p_amount: amt, p_mode: f.elements.mode.value, p_date: f.elements.date.value, p_ref: f.elements.ref.value })
        .then(function () { closeSheet(); toast("Thanks! We'll confirm " + money(amt) + " soon."); return loadSummary(); }).then(route)
        .catch(function (e2) { err.textContent = sayError(e2); btn.disabled = false; });
    });
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-paid]")) { reportPaid(); return; }
    var u = e.target.closest("[data-unpaid]");
    if (u) ask("Withdraw this payment?", "Use this if you reported it by mistake.", "Withdraw", true).then(function (yes) {
      if (yes) rpc("app_cancel_payment_report", { p_id: Number(u.dataset.unpaid) }).then(function () { toast("Withdrawn"); return loadSummary(); }).then(route).catch(fail);
    });
  });
  WIRE.bills = function (v) {
    $("#billCustom", v).addEventListener("click", function () {
      var b = S.bill, card = openSheet('<h2>Choose dates</h2><div class="qty" style="gap:.6rem"><label>From<input type="date" id="bFrom" value="' + b.from + '" /></label><label>To<input type="date" id="bTo" value="' + b.to + '" /></label></div>' +
        '<div class="sheet__btns"><button class="btn" data-close>Back</button><button class="btn btn--dark" id="bGo">Show bill</button></div>');
      $("#bGo", card).addEventListener("click", function () {
        var f = $("#bFrom", card).value, t = $("#bTo", card).value;
        if (!f || !t) return;
        if (f > t) { var x = f; f = t; t = x; }
        closeSheet(); go("bills/" + f + "_" + t, true);
      });
    });
    $("#billPdf", v).addEventListener("click", function () { billPdf(false, this); });
    $("#billShare", v).addEventListener("click", function () { billPdf(true, this); });
  };

  // the same bill layout as the admin panel's PDFs
  var pdfTools = null;
  function loadPdfTools() {
    window.KF_PDF_LOGO = "../assets/img/logo-farms.png";
    if (!pdfTools) {
      pdfTools = ["../assets/vendor/jspdf.umd.min.js", "../assets/vendor/jspdf.plugin.autotable.min.js", "../assets/vendor/pdf-font.js", "../assets/js/pdf.js"].reduce(function (p, src) {
        return p.then(function () {
          return new Promise(function (ok, bad) {
            var s = document.createElement("script");
            s.src = src; s.onload = ok;
            s.onerror = function () { s.remove(); bad(new Error("The PDF tool did not load. Check the internet connection.")); };
            document.head.appendChild(s);
          });
        });
      }, Promise.resolve());
      pdfTools.catch(function () { pdfTools = null; });
    }
    return pdfTools;
  }
  function billPdf(share, btn) {
    var b = S.bill, c = cust(), st = b.st;
    var endLabel = b.close < -0.009 ? "Advance with us" : "Balance to pay", endText = money(Math.abs(b.close) < 0.009 ? 0 : Math.abs(b.close));
    var spec = {
      title: "Milk Bill", period: b.from === b.to ? niceDate(b.from) : niceDate(b.from) + " – " + niceDate(b.to), outlet: "Outlet: " + (c.branch === "asrao" ? "A.S. Rao Nagar" : "Padmashali Township"),
      madeOn: niceDate(today()) + ", " + new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }),
      party: { name: c.name, lines: ["Phone: " + c.phone, c.location ? "Location: " + c.location : ""] },
      stats: [["Total milk", litres(b.milkL)], ["Milk amount", money(b.milk)], ["Paid in this period", money(b.paid)], [endLabel, endText, 1]],
      tables: [{
        title: "Day-wise milk", align: "lccrrr", head: ["Date", "½ L packets", "1 L packets", "Litres", "Rate / L", "Amount"],
        rows: st.days.map(function (d) { var l = litresOf(d.half, d.one); return [dayName(d.date) + ", " + d.date.slice(0, 4), d.half, d.one, litres(l), money(d.rate), money(l * d.rate)]; }),
        foot: ["Total", st.days.reduce(function (a, d) { return a + d.half; }, 0), st.days.reduce(function (a, d) { return a + d.one; }, 0), litres(b.milkL), "", money(b.milk)],
        empty: "No milk recorded for these dates."
      }].concat(st.payments.length ? [{
        title: "Payments received", align: "llr", head: ["Date", "Mode", "Amount"],
        rows: st.payments.map(function (p) { return [dayName(p.date), p.mode === "upi" ? "UPI" : "Cash", money(p.amount)]; }), foot: ["Total paid", "", money(b.paid)]
      }] : []).concat([{
        title: "Balance", align: "lr", head: ["Details", "Amount"],
        rows: [st.before < -0.009 ? ["Advance from before", "– " + money(-st.before)] : ["Balance from before", money(st.before)], ["Milk in this period", money(b.milk)], ["Paid in this period", (b.paid ? "– " : "") + money(b.paid)]],
        foot: [endLabel, endText]
      }])
    };
    var name = ("KanveRAW-Bill-" + c.name + "-" + b.from + "-to-" + b.to).replace(/[\s.,'’&\\/:*?"<>|]+/g, "-") + ".pdf";
    btn.disabled = true;
    loadPdfTools().then(function () { return window.KFPdf.build(spec); }).then(function (blob) { return saveFile(blob, name, share); })
      .catch(function (e) { if (!e || e.name !== "AbortError") fail(e); }).then(function () { btn.disabled = false; });
  }
  function blobToBase64(blob) {
    return new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(",")[1]); }; r.onerror = bad; r.readAsDataURL(blob); });
  }
  function saveFile(blob, name, share) {
    var FS = plugin("Filesystem"), Share = plugin("Share");
    if (FS && Share) {
      // in the Android app: save to the app's files, then open the share sheet (WhatsApp, Files, Drive…)
      return blobToBase64(blob).then(function (data) { return FS.writeFile({ path: name, data: data, directory: "CACHE" }); })
        .then(function (res) { return Share.share({ title: name, files: [res.uri], dialogTitle: share ? "Share bill" : "Save or send the bill" }); })
        .catch(function (e) { if (!/cancel/i.test((e && e.message) || "")) throw e; });
    }
    var file = typeof File === "function" ? new File([blob], name, { type: "application/pdf" }) : null;
    if (share && file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: "Milk Bill" });
    var a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    toast(share ? "PDF downloaded. Attach it to share." : "PDF downloaded");
  }

  /* ---------- NOTIFICATIONS ---------- */
  VIEWS.notes = function () {
    return rows(sb.from("notifications").select("*").eq("customer_id", S.cid).order("created_at", { ascending: false }).limit(60)).then(function (list) {
      var html = header("Notifications", null, true) + '<div class="page"><div class="list">' + (list.map(function (n) {
        return '<div class="item' + (n.read_at ? "" : " is-unread") + '"><div><b>' + esc(n.title) + "</b>" + (n.body ? "<small>" + esc(n.body) + "</small>" : "") +
          "<small>" + esc(new Date(n.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })) + "</small></div></div>";
      }).join("") || '<p class="empty">No notifications yet. We will tell you here when milk is delivered, orders are confirmed and payments are received.</p>') + "</div></div>";
      if (list.some(function (n) { return !n.read_at; })) rpc("app_mark_read", { cid: S.cid }).then(function () { S.sum.unread = 0; renderBell(); }).catch(function () { /* stays unread */ });
      return html;
    });
  };

  /* ---------- ACCOUNT ---------- */
  VIEWS.account = function () {
    var c = cust(), s = S.sum;
    var others = S.list.length > 1 ? '<h2>Your accounts</h2><div class="menu">' + S.list.map(function (x) {
      return '<button data-switch="' + esc(x.id) + '"><span>' + (x.id === S.cid ? "✅" : "🏠") + "</span>" + esc(x.name) + " · " + esc(OUTLETS[x.branch] || x.branch) + "</button>";
    }).join("") + "</div>" : "";
    return header("Account") + '<div class="page stack">' + waitBanner() +
      '<div class="card profile-card"><div class="avatar">' + esc(c.name.charAt(0).toUpperCase()) + '</div><div style="min-width:0"><h2>' + esc(c.name) + '</h2><p class="muted small">+91 ' + esc(c.phone) + "</p>" +
      (c.email ? '<p class="muted small">' + esc(c.email) + "</p>" : "") +
      '<p class="muted small">' + esc([c.location, c.address].filter(Boolean).join(", ") || "No address") + "</p></div></div>" +
      '<div class="stats"><div class="stat"><small>Your milk rate</small><b>' + money(s.rate) + '/L</b></div><div class="stat"><small>Outlet</small><b style="font-size:1rem">' + esc(OUTLETS[c.branch] || c.branch) + "</b></div></div>" +
      others +
      '<div class="menu"><button data-nav="editprofile"><span>✏️</span>Edit profile</button><button data-nav="notes"><span>🔔</span>Notifications</button>' +
      '<a href="tel:+91' + esc(s.support_phone) + '"><span>📞</span>Call Kanveraw Farms</a><a href="#" data-ext="' + esc(waLink("Hi Kanveraw Farms")) + '"><span>💬</span>WhatsApp us</a>' +
      '<a href="#" data-ext="site"><span>🌐</span>Our website</a><a href="#" data-ext="privacy"><span>🔒</span>Privacy policy</a></div>' +
      '<div class="menu"><button data-logout><span>↪️</span>Log out</button><button class="danger" id="delAccount"><span>🗑️</span>Delete my account</button></div>' +
      '<p class="tiny muted" style="text-align:center">Kanveraw Farms app · version ' + CONFIG.VERSION + "</p></div>";
  };
  WIRE.account = function (v) {
    v.addEventListener("click", function (e) {
      var sw = e.target.closest("[data-switch]");
      if (sw && sw.dataset.switch !== S.cid) { stopLive(); S.cid = sw.dataset.switch; enterApp().then(function () { go("home", true); }).catch(fail); }
    });
    $("#delAccount", v).addEventListener("click", function () {
      var card = openSheet("<h2>Delete your account?</h2><p class=\"muted\">This removes your app login and messages. Your milk and payment records stay with Kanveraw Farms for billing, and your daily milk continues unless you stop it first or call us.</p>" +
        '<label>Type DELETE to confirm<input type="text" id="delWord" autocomplete="off" /></label><div class="sheet__btns"><button class="btn" data-close>Back</button><button class="btn btn--danger" id="delGo">Delete</button></div>');
      $("#delGo", card).addEventListener("click", function () {
        if ($("#delWord", card).value.trim().toUpperCase() !== "DELETE") { toast("Type DELETE to confirm.", true); return; }
        this.disabled = true;
        rpc("app_delete_account").then(function () {
          closeSheet(); toast("Your account was deleted");
          // the login itself; if Firebase wants a fresh login first, the account is already unlinked, so just log out
          return Auth.deleteUser().catch(function () { return Auth.signOut(); });
        }).then(showLogin, function (e2) { fail(e2); });
      });
    });
  };
  VIEWS.editprofile = function () {
    var c = cust();
    return header("Edit profile", null, true) + '<form class="page stack" id="editForm" novalidate>' +
      '<label>Full name<input type="text" name="name" maxlength="60" value="' + esc(c.name) + '" /></label>' +
      '<label>Mobile number<input type="text" value="+91 ' + esc(c.phone) + '" disabled /></label>' +
      '<label>Email (optional)<input type="email" name="email" maxlength="120" value="' + esc(c.email || "") + '" placeholder="For your monthly bill by email" /></label>' +
      '<label>Area / colony<input type="text" name="location" maxlength="80" value="' + esc(c.location || "") + '" /></label>' +
      '<label>Full delivery address<textarea name="address" rows="3" maxlength="300">' + esc(c.address || "") + "</textarea></label>" +
      '<p class="muted small">To change your outlet or mobile number, please call us.</p>' +
      '<button class="btn btn--dark btn--block" type="submit">Save</button></form>';
  };
  WIRE.editprofile = function (v) {
    var f = $("#editForm", v);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = $('button[type="submit"]', f);
      if (f.elements.name.value.trim().length < 2) { toast("Enter your full name.", true); return; }
      var em = f.elements.email.value.trim();
      if (em && !EMAIL.test(em)) { toast("Enter a valid email, or leave it empty.", true); return; }
      btn.disabled = true;
      var args = { cid: S.cid, p_name: f.elements.name.value, p_location: f.elements.location.value, p_address: f.elements.address.value };
      rpc("app_update_profile", Object.assign({ p_email: em }, args)).catch(function (e2) {
        // the database has not got the email version yet: save the rest
        if (/PGRST202|Could not find the function/i.test(((e2 && e2.code) || "") + ((e2 && e2.message) || ""))) return rpc("app_update_profile", args);
        throw e2;
      })
        .then(function () { return loadSummary(); }).then(function () { toast("Profile saved"); history.back(); })
        .catch(fail).then(function () { btn.disabled = false; });
    });
  };

  /* ==========================================================
     LIVE UPDATES: anything the admin changes shows up at once
     ========================================================== */
  var liveTimer = null;
  function refreshSoon() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      if (!S.cid) return;
      loadSummary().then(function () {
        // only redraw pages without a form being filled in
        var v = (location.hash || "#home").slice(1).split("/")[0];
        if (/^(home|calendar|orders|bills|notes|account)$/.test(v) && $("#sheet").hidden) route();
      }).catch(function () { /* next change retries */ });
    }, 400);
  }
  function startLive() {
    stopLive();
    var f = "customer_id=eq." + S.cid, ch = sb.channel("customer-" + S.cid);
    ["deliveries", "payments", "orders", "pauses", "daily_plans", "payment_reports"].forEach(function (t) {
      ch.on("postgres_changes", { event: "*", schema: "public", table: t, filter: f }, refreshSoon);
    });
    ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: f }, function (p) {
      if (p.new && p.new.title) toast(p.new.title + (p.new.body ? ": " + p.new.body : ""));
      refreshSoon();
    });
    ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "customers", filter: "id=eq." + S.cid }, refreshSoon);
    S.channel = ch.subscribe();
  }
  function stopLive() { if (S.channel) { sb.removeChannel(S.channel); S.channel = null; } }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && S.cid) refreshSoon(); });

  /* ---------- Android: back button, status bar ---------- */
  var App = plugin("App");
  if (App) {
    App.addListener("backButton", function () {
      if (!$("#sheet").hidden) { closeSheet(false); return; }
      var v = (location.hash || "#home").slice(1).split("/")[0];
      if ($("#sMain").classList.contains("is-on") && TAB_OF[v] && TAB_OF[v] !== v) history.back();
      else if ($("#sMain").classList.contains("is-on") && v !== "home") go("home", true);
      else if ($("#sLogin").classList.contains("is-on") && authGoBack()) return;
      else App.exitApp();
    });
    App.addListener("appStateChange", function (st) { if (st.isActive && S.cid) refreshSoon(); });
  }

  /* ---------- start ---------- */
  if (!Auth) {
    showLogin();
    $(".welcome__hint").textContent = "Login is being set up. Please try again later.";
    $$("[data-auth=signup], [data-auth=signin]", $("#welcome")).forEach(function (b) { b.disabled = true; });
    return;
  }
  // signed in earlier (until they log out): straight to the home screen
  Auth.ready().then(function (user) {
    if (!user) { showLogin(); return; }
    loginPhone = tenDigits(user.phoneNumber);
    return afterLogin();
  }).catch(function (e) {
    console.error(e);
    if (/log in|JWT|session/i.test(sayError(e))) { Auth.signOut().then(showLogin, showLogin); return; }
    screen("sLogin");
    toast(sayError(e), true);
  });
})();
