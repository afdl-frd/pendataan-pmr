function requireAdminAuth() {
  const session = localStorage.getItem(APP_CONFIG.SESSION_KEY);
  if (!session) {
    window.location.href = "login.html";
  }
}

function logoutAdmin() {
  localStorage.removeItem(APP_CONFIG.SESSION_KEY);
  window.location.href = "login.html";
}

document.addEventListener("DOMContentLoaded", () => {
  const loginForm = document.getElementById("adminLoginForm");
  if (!loginForm) return;

  loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const user = document.getElementById("username").value.trim();
    const pass = document.getElementById("password").value.trim();
    const alertBox = document.getElementById("loginAlert");

    if (user === APP_CONFIG.ADMIN_USER && pass === APP_CONFIG.ADMIN_PASS) {
      localStorage.setItem(APP_CONFIG.SESSION_KEY, JSON.stringify({
        user,
        loginAt: new Date().toISOString()
      }));
      window.location.href = "admin.html";
    } else {
      alertBox.textContent = "Username atau kata sandi tidak sesuai.";
      alertBox.style.display = "block";
    }
  });
});
