/**
 * ============================================
 * HOMEKART CRM — Authentication Module
 * ============================================
 * Handles login, logout, auth state, and change password.
 */

document.addEventListener("DOMContentLoaded", () => {
  const loginForm  = document.getElementById("login-form");
  const errorText  = document.getElementById("login-error");
  const loginBtn   = document.getElementById("login-btn");

  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorText.textContent = "";
      loginBtn.disabled = true;
      loginBtn.textContent = "Signing in…";

      const email    = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value;

      try {
        const cred = await auth.signInWithEmailAndPassword(email, password);
        // Redirect to dashboard
        window.location.href = "dashboard.html";
      } catch (err) {
        console.error("Login error:", err);
        let msg = "Login failed. Please try again.";
        if (err.code === "auth/user-not-found")   msg = "No account found with this email.";
        if (err.code === "auth/wrong-password")    msg = "Incorrect password.";
        if (err.code === "auth/invalid-email")     msg = "Invalid email format.";
        if (err.code === "auth/too-many-requests") msg = "Too many attempts. Try again later.";
        if (err.code === "auth/invalid-credential") msg = "Invalid email or password.";
        errorText.textContent = msg;
        loginBtn.disabled = false;
        loginBtn.textContent = "Sign In";
      }
    });
  }

  // Setup change password form (present on all pages except login)
  const cpForm = document.getElementById("change-password-form");
  if (cpForm) {
    cpForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const cpError = document.getElementById("cp-error");
      const cpBtn   = cpForm.querySelector("button[type='submit']");
      cpError.textContent = "";
      cpBtn.disabled = true;
      cpBtn.textContent = "Updating…";

      const currentPw = document.getElementById("cp-current").value;
      const newPw     = document.getElementById("cp-new").value;
      const confirmPw = document.getElementById("cp-confirm").value;

      try {
        if (newPw.length < 6) throw new Error("New password must be at least 6 characters.");
        if (newPw !== confirmPw) throw new Error("New passwords do not match.");

        const user = auth.currentUser;
        // Re-authenticate first (Firebase requires this for sensitive ops)
        const credential = firebase.auth.EmailAuthProvider.credential(user.email, currentPw);
        await user.reauthenticateWithCredential(credential);

        // Now update the password
        await user.updatePassword(newPw);

        showToast("Password changed successfully!", "success");
        cpForm.reset();
        closeModal("change-password-modal");
      } catch (err) {
        console.error("Password change error:", err);
        let msg = err.message;
        if (err.code === "auth/wrong-password") msg = "Current password is incorrect.";
        if (err.code === "auth/invalid-credential") msg = "Current password is incorrect.";
        if (err.code === "auth/weak-password") msg = "New password is too weak (min 6 chars).";
        if (err.code === "auth/requires-recent-login") msg = "Please sign out and sign in again, then try.";
        cpError.textContent = msg;
      } finally {
        cpBtn.disabled = false;
        cpBtn.textContent = "Update Password";
      }
    });
  }
});

/**
 * Protect pages — redirect to login if not authenticated
 * Call this on every page except login
 */
function requireAuth(callback) {
  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      window.location.href = "index.html";
      return;
    }
    // Get role from Firestore
    const role = await getUserRole(user.uid);
    setSidebarUser(user.displayName || user.email.split("@")[0], role);
    applyRoleVisibility(role);
    if (callback) callback(user, role);
  });
}

/**
 * Open Change Password modal
 */
function openChangePassword() {
  const form = document.getElementById("change-password-form");
  if (form) form.reset();
  const errEl = document.getElementById("cp-error");
  if (errEl) errEl.textContent = "";
  openModal("change-password-modal");
}

/**
 * Logout
 */
function logout() {
  auth.signOut().then(() => {
    window.location.href = "index.html";
  });
}
