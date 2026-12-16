function getAdminSession() {
  const key = APP_CONFIG.ADMIN_SESSION_KEY || APP_CONFIG.SESSION_KEY;
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function requireAdminAuth() {
  const session = getAdminSession();
  if (!session) {
    window.location.href = "login.html";
    return null;
  }
  return session;
}

function logoutAdmin() {
  const key = APP_CONFIG.ADMIN_SESSION_KEY || APP_CONFIG.SESSION_KEY;
  localStorage.removeItem(key);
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
      const key = APP_CONFIG.ADMIN_SESSION_KEY || APP_CONFIG.SESSION_KEY;
      localStorage.setItem(key, JSON.stringify({
        username: user,
        user,
        loginAt: new Date().toISOString()
      }));
      window.location.href = "admin.html";
    } else if (alertBox) {
      alertBox.textContent = "Username atau kata sandi tidak sesuai.";
      alertBox.style.display = "block";
    }
  });
});