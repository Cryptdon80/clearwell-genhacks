/* ClearWell optional Google sign in.
   Advice applied: judges and households never hit a login wall.
   The demo, scan, result, map and report stay open with no account.
   Google is only an optional identity so a caretaker can stamp
   saved checks with their first name. No email is shown in the app,
   no check is gated, and signing out never deletes saved checks. */
(function () {
  "use strict";

  var config = window.CLEARWELL_FIREBASE_CONFIG || null;
  var configured = !!(config && config.apiKey && config.projectId && config.appId);
  var auth = null;
  var authModule = null;
  var currentUser = null;
  var busy = false;

  window.ClearWellAuth = {
    configured: configured,
    user: null,
    firstName: function () {
      if (!currentUser) return "";
      var name = (currentUser.displayName || "").trim();
      return name ? name.split(/\s+/)[0] : "";
    }
  };

  function googleMark() {
    return '<svg class="google-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.8Z"/>' +
      '<path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5L1.3 17.2C3.3 21.2 7.3 24 12 24Z"/>' +
      '<path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4L1.3 6.8C.5 8.4 0 10.1 0 12s.5 3.6 1.3 5.2l3.9-2.8Z"/>' +
      '<path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.8 1.3 6.8l3.9 2.8c.9-2.8 3.6-4.9 6.8-4.9Z"/></svg>';
  }

  function slots() {
    return Array.prototype.slice.call(document.querySelectorAll("[data-google-auth]"));
  }

  function setStatus(text) {
    document.querySelectorAll("[data-google-auth-status]").forEach(function (el) {
      el.textContent = text || "";
    });
  }

  function render() {
    window.ClearWellAuth.user = currentUser;
    slots().forEach(function (slot) {
      var variant = slot.getAttribute("data-google-auth") || "bar";
      if (currentUser) {
        var first = window.ClearWellAuth.firstName() || "Signed in";
        slot.innerHTML =
          '<span class="google-signed"><span class="google-avatar" aria-hidden="true">' +
          first.charAt(0).toUpperCase() + "</span>" +
          '<span class="google-signed-text"><strong>Signed in</strong><small>' +
          first.replace(/</g, "&lt;") + "</small></span></span>" +
          '<button class="google-signout" type="button" data-google-signout>Sign out</button>';
      } else {
        var label = variant === "hero" ? "Continue with Google" : "Sign in with Google";
        var hint = variant === "hero"
          ? '<small class="google-hint">Optional. Demo stays open.</small>' : "";
        slot.innerHTML =
          '<button class="google-btn" type="button" data-google-signin ' +
          (busy ? "disabled " : "") +
          'aria-label="' + label + ', optional. The demo works without an account.">' +
          googleMark() + "<span>" + (busy ? "Opening Google" : label) + "</span></button>" + hint;
      }
    });
    document.querySelectorAll("[data-google-signin]").forEach(function (btn) {
      btn.addEventListener("click", signIn);
    });
    document.querySelectorAll("[data-google-signout]").forEach(function (btn) {
      btn.addEventListener("click", signOut);
    });
    document.dispatchEvent(new CustomEvent("clearwell-auth", {
      detail: { signedIn: !!currentUser, firstName: window.ClearWellAuth.firstName() }
    }));
  }

  function loadFirebase() {
    if (auth) return Promise.resolve(auth);
    return Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js")
    ]).then(function (mods) {
      authModule = mods[1];
      auth = authModule.getAuth(mods[0].initializeApp(config));
      authModule.onAuthStateChanged(auth, function (user) {
        currentUser = user || null;
        busy = false;
        render();
      });
      return auth;
    });
  }

  function friendlyError(error) {
    var code = error && error.code ? error.code : "";
    if (code === "auth/unauthorized-domain") {
      return "Google sign in needs this ClearWell domain added in Firebase first. The demo is open, no account needed.";
    }
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return "Google sign in closed. The demo is open, no account needed.";
    }
    if (code === "auth/network-request-failed") {
      return "Network stopped Google sign in. The demo is open, no account needed.";
    }
    return "Google sign in did not finish. The demo is open, no account needed.";
  }

  function signIn() {
    if (busy) return;
    if (!configured) {
      setStatus("Google is optional and not switched on for this build yet. Try the demo, no account needed.");
      return;
    }
    busy = true;
    setStatus("Opening Google sign in.");
    render();
    loadFirebase().then(function (a) {
      var provider = new authModule.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return authModule.signInWithPopup(a, provider).catch(function (error) {
        var code = error && error.code ? error.code : "";
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"].indexOf(code) !== -1) {
          return authModule.signInWithRedirect(a, provider);
        }
        throw error;
      });
    }).then(function () {
      busy = false;
      setStatus("Signed in with Google. Saved checks can carry your first name.");
      render();
    }).catch(function (error) {
      busy = false;
      setStatus(friendlyError(error));
      render();
    });
  }

  function signOut() {
    if (!auth || !authModule) { currentUser = null; render(); return; }
    authModule.signOut(auth).then(function () {
      setStatus("Signed out. Saved checks stay on this device.");
    }).catch(function () {
      setStatus("Sign out did not finish. Try again in a moment.");
    });
  }

  render();

  /* Restore an existing Google session and finish a redirect sign in.
     Failure here never blocks the demo. */
  if (configured) {
    loadFirebase().then(function (a) {
      return authModule.getRedirectResult(a);
    }).then(function (result) {
      if (result && result.user) {
        setStatus("Signed in with Google. Saved checks can carry your first name.");
      }
    }).catch(function (error) {
      setStatus(friendlyError(error));
    });
  }
})();
