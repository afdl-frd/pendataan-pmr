let publicDb = null;
let currentFacilitator = null;
let activeDistrictId = "all";
let mapAllSearchQuery = "";
let fasilSearchQuery = "";
let leafletMap = null;
let mapLayers = [];
let currentMapSchoolItems = [];
let activePickerBlockIdx = null;
let activePickerItems = [];

const DISTRICT_COLOR_MAP = {
  "pontianak-kota": "#e11d48",
  "pontianak-utara": "#2563eb",
  "pontianak-selatan": "#16a34a",
  "pontianak-timur": "#d97706",
  "pontianak-barat": "#7c3aed",
  "pontianak-tenggara": "#0891b2"
};

const PUBLIC_ADMIN_STATUS_KEY = "siamo_admin_fasil_status";
const PUBLIC_FASL_SCHOOLS_KEY = "siamo_fasil_managed_schools";
const PUBLIC_ISSUE_REPORTS_KEY = "siamo_public_issue_reports";
const REQUIRED_PROFILE_FIELDS = [
  { id: "regName", label: "Nama Lengkap Fasilitator" },
  { id: "regEmail", label: "Email (Untuk Login)" },
  { id: "regPassword", label: "Kata Sandi" },
  { id: "regGender", label: "Jenis Kelamin Fasil" },
  { id: "regPhone", label: "Nomor WA Fasil" }
];

const cropState = {
  targetImgId: "editAccPhotoPreview",
  stageSize: 280,
  outputSize: 320,
  imgNaturalW: 0,
  imgNaturalH: 0,
  baseScale: 1,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  dragging: false,
  lastX: 0,
  lastY: 0
};

function normalizeSchoolKey(name = "") {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function findMasterSchoolMatch(school = {}) {
  const list = publicDb?.masterSchools || [];
  const targetKey = normalizeSchoolKey(school.schoolName);
  return list.find(ms => {
    if (school.schoolId && ms.id && String(school.schoolId) === String(ms.id)) return true;
    return targetKey && normalizeSchoolKey(ms.schoolName) === targetKey;
  });
}

function parseCoordNumber(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (val === null || val === undefined) return null;
  const cleaned = String(val).trim().replace(",", ".");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function resolveSchoolCoordinates(rawLat, rawLng, districtId, idx = 0) {
  let lat = parseCoordNumber(rawLat);
  let lng = parseCoordNumber(rawLng);

  // Deteksi jika lat dan lng tertukar (lng Pontianak ~109, lat ~ -0.3..0.3)
  if (lat !== null && lng !== null && Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    const tmp = lat;
    lat = lng;
    lng = tmp;
  }

  const validLat = lat !== null && lat >= -90 && lat <= 90 && lat !== 0;
  const validLng = lng !== null && lng >= -180 && lng <= 180 && lng !== 0;

  if (validLat && validLng) {
    return { lat, lng, source: "database" };
  }

  const fallback = ApiService.computeSchoolCoords(districtId, idx);
  return {
    lat: Number(fallback.lat),
    lng: Number(fallback.lng),
    source: "fallback"
  };
}

function resolveFacilitatorPhotoUrl(rawUrl, fallbackName = "Fasilitator") {
  const clean = String(rawUrl || "").trim();
  const fallback = `https://ui-avatars.com/api/?name=${encodeURIComponent(fallbackName)}&background=e11d48&color=fff&size=200`;
  if (!clean) return fallback;

  const viewMatch = clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (clean.includes("drive.google.com/uc") && viewMatch) {
    return `https://drive.google.com/thumbnail?id=${viewMatch[1]}&sz=w400`;
  }
  const fileMatch = clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w400`;
  }
  return clean;
}

function getFallbackAvatarUrl(name = "Fasilitator") {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=e11d48&color=fff&size=200`;
}

function setUploadProgress(pct, label, show = true) {
  const box = document.getElementById("profileUploadProgressBox");
  const fill = document.getElementById("profileUploadProgressFill");
  const textEl = document.getElementById("profileUploadStatusText");
  const pctEl = document.getElementById("profileUploadPercentText");

  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (box) box.style.display = show ? "block" : "none";
  if (fill) fill.style.width = `${clamped}%`;
  if (textEl && label) textEl.textContent = label;
  if (pctEl) pctEl.textContent = `${clamped}%`;

  const modalWrap = document.getElementById("cropProgressWrap");
  const modalBar = document.getElementById("cropProgressBar");
  const modalText = document.getElementById("cropProgressText");
  const modalPct = document.getElementById("cropProgressPct");
  if (modalWrap) modalWrap.style.display = show ? "block" : "none";
  if (modalBar) modalBar.style.width = `${clamped}%`;
  if (modalText && label) modalText.textContent = label;
  if (modalPct) modalPct.textContent = `${clamped}%`;
}

function clampCropOffsets() {
  const scale = cropState.baseScale * cropState.zoom;
  const renderedW = cropState.imgNaturalW * scale;
  const renderedH = cropState.imgNaturalH * scale;
  const size = cropState.stageSize;

  if (renderedW <= size) {
    cropState.offsetX = (size - renderedW) / 2;
  } else {
    cropState.offsetX = Math.max(size - renderedW, Math.min(0, cropState.offsetX));
  }

  if (renderedH <= size) {
    cropState.offsetY = (size - renderedH) / 2;
  } else {
    cropState.offsetY = Math.max(size - renderedH, Math.min(0, cropState.offsetY));
  }
}

function renderCropTransform() {
  const imgEl = document.getElementById("cropSourceImg");
  const zoomLabel = document.getElementById("cropZoomLabel");
  if (!imgEl) return;

  clampCropOffsets();
  const scale = cropState.baseScale * cropState.zoom;
  imgEl.style.transform = `translate(${cropState.offsetX}px, ${cropState.offsetY}px) scale(${scale})`;
  if (zoomLabel) zoomLabel.textContent = `${Math.round(cropState.zoom * 100)}%`;
}

function onCropZoomChange(val) {
  const nextZoom = Number(val) || 1;
  const prevScale = cropState.baseScale * cropState.zoom;
  const nextScale = cropState.baseScale * nextZoom;
  const center = cropState.stageSize / 2;

  const imgX = (center - cropState.offsetX) / prevScale;
  const imgY = (center - cropState.offsetY) / prevScale;

  cropState.zoom = nextZoom;
  cropState.offsetX = center - imgX * nextScale;
  cropState.offsetY = center - imgY * nextScale;
  renderCropTransform();
}

function bindCropStageDrag() {
  const stage = document.getElementById("cropStage");
  if (!stage || stage.dataset.dragBound) return;
  stage.dataset.dragBound = "1";

  stage.addEventListener("pointerdown", (e) => {
    cropState.dragging = true;
    cropState.lastX = e.clientX;
    cropState.lastY = e.clientY;
    stage.style.cursor = "grabbing";
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener("pointermove", (e) => {
    if (!cropState.dragging) return;
    const dx = e.clientX - cropState.lastX;
    const dy = e.clientY - cropState.lastY;
    cropState.lastX = e.clientX;
    cropState.lastY = e.clientY;
    cropState.offsetX += dx;
    cropState.offsetY += dy;
    renderCropTransform();
  });

  const stopDrag = (e) => {
    if (!cropState.dragging) return;
    cropState.dragging = false;
    stage.style.cursor = "grab";
    if (e && stage.hasPointerCapture && stage.hasPointerCapture(e.pointerId)) {
      stage.releasePointerCapture(e.pointerId);
    }
  };

  stage.addEventListener("pointerup", stopDrag);
  stage.addEventListener("pointercancel", stopDrag);
}

function openAvatarCropFromFile(event, targetImgId) {
  const file = event.target?.files?.[0];
  if (!file) return;

  cropState.targetImgId = targetImgId;
  setUploadProgress(15, "Membaca file foto...", true);

  const reader = new FileReader();
  reader.onprogress = (ev) => {
    if (ev.lengthComputable && ev.total > 0) {
      const p = 15 + Math.round((ev.loaded / ev.total) * 20);
      setUploadProgress(p, "Membaca file foto...", true);
    }
  };

  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      cropState.imgNaturalW = img.naturalWidth || img.width || cropState.stageSize;
      cropState.imgNaturalH = img.naturalHeight || img.height || cropState.stageSize;
      cropState.baseScale = Math.max(
        cropState.stageSize / cropState.imgNaturalW,
        cropState.stageSize / cropState.imgNaturalH
      );
      cropState.zoom = 1;

      const renderedW = cropState.imgNaturalW * cropState.baseScale;
      const renderedH = cropState.imgNaturalH * cropState.baseScale;
      cropState.offsetX = (cropState.stageSize - renderedW) / 2;
      cropState.offsetY = (cropState.stageSize - renderedH) / 2;

      const zoomSlider = document.getElementById("cropZoomRange");
      if (zoomSlider) zoomSlider.value = "1";

      const srcImg = document.getElementById("cropSourceImg");
      if (srcImg) srcImg.src = reader.result;

      bindCropStageDrag();
      renderCropTransform();
      setUploadProgress(40, "Sesuaikan crop 1:1...", true);

      const modal = document.getElementById("avatarCropModal");
      if (modal) modal.style.display = "flex";
    };
    img.src = reader.result;
  };

  reader.readAsDataURL(file);
  event.target.value = "";
}

function closeAvatarCropModal() {
  const modal = document.getElementById("avatarCropModal");
  if (modal) modal.style.display = "none";
  setUploadProgress(0, "", false);
}

function applyCroppedAvatar() {
  const srcImg = document.getElementById("cropSourceImg");
  if (!srcImg || !cropState.imgNaturalW || !cropState.imgNaturalH) return;

  setUploadProgress(60, "Memotong & mengompres foto...", true);

  const scale = cropState.baseScale * cropState.zoom;
  const sx = Math.max(0, (0 - cropState.offsetX) / scale);
  const sy = Math.max(0, (0 - cropState.offsetY) / scale);
  const sSize = Math.min(
    cropState.imgNaturalW - sx,
    cropState.imgNaturalH - sy,
    cropState.stageSize / scale
  );

  const outCanvas = document.createElement("canvas");
  outCanvas.width = cropState.outputSize;
  outCanvas.height = cropState.outputSize;
  const ctx = outCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(
    srcImg,
    sx,
    sy,
    sSize,
    sSize,
    0,
    0,
    cropState.outputSize,
    cropState.outputSize
  );

  const smallDataUrl = outCanvas.toDataURL("image/jpeg", 0.72);
  const previewEl = document.getElementById(cropState.targetImgId);
  if (previewEl) {
    previewEl.src = smallDataUrl;
  }

  setUploadProgress(75, "Foto siap diunggah (ukuran kecil)", true);
  const modal = document.getElementById("avatarCropModal");
  if (modal) modal.style.display = "none";
}

function getSavedSchoolsMap() {
  try {
    const raw = localStorage.getItem(PUBLIC_FASL_SCHOOLS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveSchoolsToLocalMap(fasilId, schools) {
  if (!fasilId) return;
  const map = getSavedSchoolsMap();
  map[String(fasilId)] = Array.isArray(schools) ? schools : [];
  localStorage.setItem(PUBLIC_FASL_SCHOOLS_KEY, JSON.stringify(map));
}

function applyPublicSyncOverrides() {
  if (!publicDb || !Array.isArray(publicDb.facilitators)) return;

  let statusMap = {};
  try {
    const rawStatus = localStorage.getItem(PUBLIC_ADMIN_STATUS_KEY);
    const parsedStatus = rawStatus ? JSON.parse(rawStatus) : {};
    if (parsedStatus && typeof parsedStatus === "object") statusMap = parsedStatus;
  } catch (e) {
    statusMap = {};
  }

  const schoolsMap = getSavedSchoolsMap();

  publicDb.facilitators = publicDb.facilitators.map(f => {
    const updated = Object.assign({}, f);
    if (statusMap[String(f.id)]) {
      updated.status = statusMap[String(f.id)];
    }
    const localSchools = schoolsMap[String(f.id)];
    if (Array.isArray(localSchools) && localSchools.length > 0) {
      const cloudSchools = Array.isArray(f.managedSchools) ? f.managedSchools : [];
      updated.managedSchools = cloudSchools.length > 0 ? mergeSchoolLists(cloudSchools, localSchools) : localSchools;
    } else if (!Array.isArray(updated.managedSchools)) {
      updated.managedSchools = [];
    }
    return updated;
  });
}

function mergeSchoolLists(primaryList, fallbackList) {
  const result = Array.isArray(primaryList) ? primaryList.slice() : [];
  (fallbackList || []).forEach(fb => {
    if (!fb || !fb.schoolName) return;
    const exists = result.some(
      p => normalizeSchoolKey(p.schoolName) === normalizeSchoolKey(fb.schoolName)
    );
    if (!exists) {
      result.push(fb);
    }
  });
  return result;
}

function ensureProfileWarningBox() {
  let box = document.getElementById("regProfileWarningBox");
  if (!box) {
    const form = document.getElementById("registerFasilForm");
    if (!form) return null;
    box = document.createElement("div");
    box.id = "regProfileWarningBox";
    box.setAttribute("role", "alert");
    box.style.cssText = "display:none; margin-bottom:12px; padding:11px 13px; border-radius:10px; background:#fef2f2; border:1px solid #ef4444; color:#991b1b; font-size:12.5px; line-height:1.45;";
    const submitBtn = form.querySelector("#btnSubmitReg, button[type='submit']");
    if (submitBtn) {
      form.insertBefore(box, submitBtn);
    } else {
      form.appendChild(box);
    }
  }
  return box;
}

function renderProfileWarningBox(missing) {
  const box = ensureProfileWarningBox();
  if (!box) return;
  if (!missing || !missing.length) {
    box.style.display = "none";
    box.innerHTML = "";
    return;
  }
  box.style.display = "block";
  box.innerHTML = `
    <strong><i class="ri-error-warning-line"></i> Profil wajib diisi! Lengkapi data berikut:</strong>
    <ul style="margin:6px 0 0 18px; padding:0;">
      ${missing.map(item => `<li>${escapeHtml(item.label)} wajib diisi.</li>`).join("")}
    </ul>
  `;
}

function validateProfileForm() {
  const missing = [];
  REQUIRED_PROFILE_FIELDS.forEach(field => {
    const el = document.getElementById(field.id);
    const val = el ? String(el.value || "").trim() : "";
    if (el) el.style.borderColor = val ? "" : "#dc2626";
    if (!val) missing.push(field);
  });
  renderProfileWarningBox(missing);
  if (missing.length) {
    const firstEl = document.getElementById(missing[0].id);
    if (firstEl) firstEl.focus();
    return false;
  }
  return true;
}

function bindSchoolsFormSubmit() {
  const form = document.getElementById("mySchoolsForm");
  if (form && !form.dataset.bound) {
    form.dataset.bound = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      await saveManagedSchools();
    });
  }
}

function bindFasilSearchInput() {
  const searchEl = document.getElementById("searchFasilPublic");
  if (searchEl && !searchEl.dataset.bound) {
    searchEl.dataset.bound = "1";
    searchEl.addEventListener("input", (e) => {
      fasilSearchQuery = String(e.target.value || "").trim().toLowerCase();
      renderPublicFasilGrid();
    });
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  ensureProfileWarningBox();
  bindSchoolsFormSubmit();
  bindFasilSearchInput();

  const cachedSession = getFacilitatorSession();
  const fetched = await ApiService.fetchDatabase();
  publicDb = fetched.db;
  applyPublicSyncOverrides();
  updateSyncBadge(fetched.mode);

  if (cachedSession && cachedSession.id) {
    const freshFasil = (publicDb.facilitators || []).find(
      f => String(f.id) === String(cachedSession.id) || String(f.email).toLowerCase() === String(cachedSession.email || "").toLowerCase()
    );
    if (freshFasil && freshFasil.status === "approved") {
      currentFacilitator = freshFasil;
      setFacilitatorSession(freshFasil);
      showPortalApp();
      return;
    }
  }

  showAuthGate();
});

function getFacilitatorSessionKey() {
  return (typeof APP_CONFIG !== "undefined" && APP_CONFIG.FASIL_SESSION_KEY)
    ? APP_CONFIG.FASIL_SESSION_KEY
    : "siamo_fasil_ptk_session";
}

function getFacilitatorSession() {
  const raw = localStorage.getItem(getFacilitatorSessionKey());
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function setFacilitatorSession(fasil) {
  localStorage.setItem(getFacilitatorSessionKey(), JSON.stringify({
    id: fasil.id,
    email: fasil.email,
    name: fasil.name
  }));
}

function clearFacilitatorSession() {
  localStorage.removeItem(getFacilitatorSessionKey());
}

function updateSyncBadge(mode) {
  const badge = document.getElementById("syncBadge");
  if (!badge) return;
  if (mode === "cloud") {
    badge.textContent = "Online";
    badge.classList.add("cloud");
  } else {
    badge.textContent = "Lokal";
    badge.classList.remove("cloud");
  }
}

function getLockedYearConfig() {
  return ApiService.normalizeYearConfig(publicDb?.yearConfig);
}

function getDistrictColor(districtId) {
  const dist = ApiService.getDistrictById(districtId);
  return DISTRICT_COLOR_MAP[districtId] || dist.color || "#e11d48";
}

function sanitizeCountInput(inputEl) {
  if (!inputEl) return;
  let raw = String(inputEl.value || "").replace(/[^0-9]/g, "");
  if (raw.length > 1 && raw.startsWith("0")) {
    raw = raw.replace(/^0+/, "");
  }
  inputEl.value = raw;
}

function clearZeroOnFocus(inputEl) {
  if (!inputEl) return;
  if (String(inputEl.value).trim() === "0") {
    inputEl.value = "";
  }
}

function showAuthGate() {
  document.getElementById("authGateOverlay").style.display = "grid";
  document.getElementById("publicPortalApp").style.display = "none";
  bindAuthGateEvents();
}

function showPortalApp() {
  document.getElementById("authGateOverlay").style.display = "none";
  document.getElementById("publicPortalApp").style.display = "flex";

  bindSchoolsFormSubmit();
  bindFasilSearchInput();
  renderNavUser();
  renderYearLockStatus();
  renderBerandaStats();
  renderManagedSchoolEditor();
  renderMySchoolHistoryButtons();
  renderDistrictPills();
  renderMapAndSchools();
  renderPublicFasilGrid();
  renderPublicBooksGrid();
}

function renderYearLockStatus() {
  const cfg = getLockedYearConfig();
  const noticeEl = document.getElementById("publicYearLockNotice");
  const berandaYearEl = document.getElementById("berandaYearInfo");
  const saveBtn = document.getElementById("btnSaveSchools");

  const statusLabel = cfg.status === "open" ? "DIBUKA" : "DITUTUP OLEH ADMIN";

  if (berandaYearEl) {
    berandaYearEl.textContent = `Tahun Pengisian : ${cfg.activeYear} • Status: ${statusLabel}`;
  }

  if (noticeEl) {
    noticeEl.innerHTML = cfg.status === "open"
      ? `<i class="ri-lock-2-line"></i> Tahun Pengisian Data Terkunci: <strong>${cfg.activeYear}</strong>`
      : `<i class="ri-lock-line"></i> Tahun Pengisian Data: <strong>${cfg.activeYear}</strong> — Pengisian data sedang <strong>DITUTUP</strong> oleh Admin.`;
  }

  if (saveBtn) {
    saveBtn.disabled = cfg.status !== "open";
  }
}

function switchGateTab(tab) {
  const isLogin = tab === "login";
  document.getElementById("tabBtnLogin").classList.toggle("active", isLogin);
  document.getElementById("tabBtnRegister").classList.toggle("active", !isLogin);
  document.getElementById("gateLoginPane").style.display = isLogin ? "block" : "none";
  document.getElementById("gateRegisterPane").style.display = !isLogin ? "block" : "none";
  renderProfileWarningBox([]);
}

function bindAuthGateEvents() {
  const loginForm = document.getElementById("fasilLoginForm");
  if (loginForm && !loginForm.dataset.bound) {
    loginForm.dataset.bound = "1";
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("fasilLoginEmail").value.trim().toLowerCase();
      const pass = document.getElementById("fasilLoginPass").value.trim();
      const statusBox = document.getElementById("fasilLoginStatus");
      const btn = document.getElementById("btnFasilLogin");

      if (btn) {
        btn.disabled = true;
        btn.textContent = "Memeriksa...";
      }

      const fetched = await ApiService.fetchDatabase();
      publicDb = fetched.db;
      applyPublicSyncOverrides();
      updateSyncBadge(fetched.mode);

      const found = (publicDb.facilitators || []).find(
        f => String(f.email).trim().toLowerCase() === email && String(f.password) === pass
      );

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = 'Login & Masuk <i class="ri-arrow-right-line"></i>';
      }

      if (!found) {
        statusBox.className = "status-banner error";
        statusBox.textContent = "Email atau kata sandi tidak ditemukan.";
        statusBox.style.display = "block";
        return;
      }

      if (found.status !== "approved") {
        statusBox.className = "status-banner error";
        statusBox.textContent = "Akun kamu masih menunggu persetujuan Admin PMI Kota Pontianak.";
        statusBox.style.display = "block";
        return;
      }

      currentFacilitator = found;
      setFacilitatorSession(found);
      statusBox.style.display = "none";
      showPortalApp();
    });
  }

  const regForm = document.getElementById("registerFasilForm");
  if (regForm && !regForm.dataset.bound) {
    regForm.dataset.bound = "1";

    REQUIRED_PROFILE_FIELDS.forEach(field => {
      const el = document.getElementById(field.id);
      if (el) {
        const handler = () => {
          if (String(el.value || "").trim()) el.style.borderColor = "";
          const box = document.getElementById("regProfileWarningBox");
          if (box && box.style.display !== "none") {
            const remaining = REQUIRED_PROFILE_FIELDS.filter(f => {
              const inp = document.getElementById(f.id);
              return !inp || !String(inp.value || "").trim();
            });
            renderProfileWarningBox(remaining);
          }
        };
        el.addEventListener("input", handler);
        el.addEventListener("change", handler);
      }
    });

    regForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!validateProfileForm()) return;

      const name = document.getElementById("regName").value.trim();
      const email = document.getElementById("regEmail").value.trim().toLowerCase();
      const password = document.getElementById("regPassword").value.trim();
      const gender = document.getElementById("regGender").value;
      const phone = document.getElementById("regPhone").value.trim();
      const photoPreview = document.getElementById("regPhotoPreview");
      const photoSrc = (photoPreview && photoPreview.src)
        ? photoPreview.src
        : getFallbackAvatarUrl(name);
      const btn = document.getElementById("btnSubmitReg");

      const exists = (publicDb?.facilitators || []).some(
        f => String(f.email).trim().toLowerCase() === email
      );
      if (exists) {
        alert("Email sudah terdaftar. Silakan gunakan tab Login Fasil.");
        return;
      }

      if (btn) {
        btn.disabled = true;
        btn.textContent = "Mendaftarkan...";
      }

      setUploadProgress(80, "Mengirim data pendaftaran...", true);

      const fasilId = "FSL-" + Date.now();
      const newFasil = {
        id: fasilId,
        name,
        email,
        password,
        gender,
        phone,
        pmiRole: "TSR",
        photo: photoSrc,
        photoUrl: photoSrc,
        photoDataUrl: photoSrc.startsWith("data:image/") ? photoSrc : "",
        status: "pending",
        managedSchools: []
      };

      const res = await ApiService.saveFacilitator(newFasil, publicDb, false);
      publicDb = res.db;
      applyPublicSyncOverrides();
      updateSyncBadge(res.mode);

      setUploadProgress(100, res.mode === "cloud" ? "Pendaftaran selesai!" : "Tersimpan lokal", true);

      if (btn) {
        btn.disabled = false;
        btn.textContent = "Daftar & Masuk";
      }

      if (res.mode === "cloud") {
        alert("Pendaftaran berhasil dan tersimpan ke database online! Akun berstatus Pending menunggu persetujuan Admin PMI.");
      } else {
        const detailErr = res.error ? `\nDetail: ${res.error}` : "";
        alert(`Pendaftaran tersimpan di lokal karena tidak terhubung ke server.${detailErr}`);
      }

      setTimeout(() => setUploadProgress(0, "", false), 1000);

      regForm.reset();
      renderProfileWarningBox([]);
      switchGateTab("login");
      const statusBox = document.getElementById("fasilLoginStatus");
      if (statusBox) {
        statusBox.className = res.mode === "cloud" ? "status-banner success" : "status-banner error";
        statusBox.textContent = res.mode === "cloud"
          ? "Akun terdaftar di server. Menunggu persetujuan Admin PMI."
          : "Akun hanya tersimpan lokal..";
        statusBox.style.display = "block";
      }
    });
  }
}

function handlePhotoUpload(event, imgId) {
  openAvatarCropFromFile(event, imgId);
}

function renderNavUser() {
  if (!currentFacilitator) return;
  const name = currentFacilitator.name || "Fasilitator";
  const nameEl = document.getElementById("navUserName");
  const photoEl = document.getElementById("navUserPhoto");
  if (nameEl) nameEl.textContent = name;
  if (photoEl) {
    photoEl.onerror = () => {
      photoEl.onerror = null;
      photoEl.src = getFallbackAvatarUrl(name);
    };
    photoEl.src = resolveFacilitatorPhotoUrl(
      currentFacilitator.photo || currentFacilitator.photoUrl,
      name
    );
  }
}

function logoutFacilitator() {
  clearFacilitatorSession();
  currentFacilitator = null;
  showAuthGate();
}

function switchPortalView(viewId) {
  document.querySelectorAll(".view-panel").forEach(v => v.classList.remove("active"));
  document.querySelectorAll(".nav-tab").forEach(b => b.classList.toggle("active", b.dataset.view === viewId));

  const panel = document.getElementById(`view-${viewId}`);
  if (panel) panel.classList.add("active");

  if (viewId === "peta-wilayah") {
    setTimeout(() => {
      renderMapAndSchools();
      if (leafletMap) leafletMap.invalidateSize();
    }, 150);
  }
}

function getSchoolLevel(schoolName = "") {
  const upper = String(schoolName).toUpperCase();
  if (upper.startsWith("SD") || upper.includes(" SD ") || upper.startsWith("MI") || upper.includes(" MI ")) {
    return "sd";
  }
  if (upper.includes("SMA") || upper.includes("SMK") || upper.startsWith("MA") || upper.includes(" MA ")) {
    return "wira";
  }
  return "madya";
}

function renderBerandaStats() {
  const approved = (publicDb?.facilitators || []).filter(f => f.status === "approved");
  let totalL = 0;
  let totalP = 0;

  const stats = {
    sd: { l: 0, p: 0, count: 0 },
    madya: { l: 0, p: 0, count: 0 },
    wira: { l: 0, p: 0, count: 0 }
  };

  approved.forEach(f => {
    (f.managedSchools || []).forEach(s => {
      if (!s.schoolName) return;
      const l = Number(s.maleMembers || 0);
      const p = Number(s.femaleMembers || 0);
      totalL += l;
      totalP += p;

      const lvl = getSchoolLevel(s.schoolName);
      stats[lvl].l += l;
      stats[lvl].p += p;
      stats[lvl].count += 1;
    });
  });

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("statTotalAnggota", totalL + totalP);
  setText("statLaki", totalL);
  setText("statPerempuan", totalP);

  setText("statSdTotal", stats.sd.l + stats.sd.p);
  setText("statSdGender", `${stats.sd.l} Laki-Laki • ${stats.sd.p} Perempuan (${stats.sd.count} Sekolah)`);

  setText("statMadyaTotal", stats.madya.l + stats.madya.p);
  setText("statMadyaGender", `${stats.madya.l} Laki-Laki • ${stats.madya.p} Perempuan (${stats.madya.count} Sekolah)`);

  setText("statWiraTotal", stats.wira.l + stats.wira.p);
  setText("statWiraGender", `${stats.wira.l} Laki-Laki • ${stats.wira.p} Perempuan (${stats.wira.count} Sekolah)`);
}

function getDistrictsList() {
  return Array.isArray(typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : null)
    ? PONTIANAK_DISTRICTS
    : [];
}

function getSchoolsByDistrict(districtId = "") {
  const masterList = publicDb?.masterSchools || [];
  if (!districtId) return masterList;
  return masterList.filter(ms => ms.districtId === districtId);
}

function getSchoolAddressFromMatch(match = {}, savedSchool = {}) {
  return String(
    match?.address ||
    match?.alamat ||
    savedSchool?.address ||
    savedSchool?.alamat ||
    "Alamat otomatis mengikuti data database sekolah"
  ).trim();
}

function buildSchoolSelectOptionsHtml(districtId, selectedSchoolName = "") {
  const schools = getSchoolsByDistrict(districtId);
  const placeholder = districtId
    ? `-- Pilih Sekolah di Kecamatan (${schools.length} tersedia) --`
    : "-- Pilih Kecamatan terlebih dahulu atau pilih sekolah --";

  const opts = [`<option value="">${placeholder}</option>`];
  schools.forEach(ms => {
    const isSel = ms.schoolName === selectedSchoolName ? "selected" : "";
    opts.push(`<option value="${escapeAttr(ms.schoolName)}" ${isSel}>${escapeHtml(ms.schoolName)}</option>`);
  });

  if (selectedSchoolName && !schools.some(s => s.schoolName === selectedSchoolName)) {
    opts.push(`<option value="${escapeAttr(selectedSchoolName)}" selected>${escapeHtml(selectedSchoolName)}</option>`);
  }

  return opts.join("");
}

function getSchoolConflictInfo(schoolName, currentBlockIdx = -1) {
  const cleanName = String(schoolName || "").trim();
  if (!cleanName) return null;

  const targetLower = cleanName.toLowerCase();

  const otherFasil = (publicDb?.facilitators || []).find(f => {
    if (!f || String(f.id) === String(currentFacilitator?.id || "")) return false;
    return (f.managedSchools || []).some(
      s => String(s.schoolName || "").trim().toLowerCase() === targetLower
    );
  });

  if (otherFasil) {
    return {
      type: "other-fasil",
      message: `Sekolah "${cleanName}" sudah dipegang oleh Fasilitator: ${otherFasil.name || "Fasilitator lain"}.`
    };
  }

  const blocks = Array.from(document.querySelectorAll(".school-block"));
  const hasDuplicateInForm = blocks.some((blk, idx) => {
    if (idx === currentBlockIdx) return false;
    const val = String(blk.querySelector(".school-select")?.value || "").trim().toLowerCase();
    return val && val === targetLower;
  });

  if (hasDuplicateInForm) {
    return {
      type: "duplicate-self",
      message: `Sekolah "${cleanName}" sudah kamu pilih pada blok sekolah lainnya.`
    };
  }

  return null;
}

function updateSchoolBlockConflictState(blockIdx) {
  const block = document.querySelector(`.school-block[data-block-index="${blockIdx}"]`);
  if (!block) return false;

  const schoolName = String(block.querySelector(".school-select")?.value || "").trim();
  const conflict = getSchoolConflictInfo(schoolName, blockIdx);
  let alertBox = block.querySelector(".school-conflict-alert");

  if (!alertBox) {
    alertBox = document.createElement("div");
    alertBox.className = "school-conflict-alert";
    alertBox.style.cssText = "display:none; margin-top:10px; padding:10px 12px; border-radius:10px; background:#fee2e2; border:1px solid #ef4444; color:#991b1b; font-size:12.5px; font-weight:700;";
    const head = block.querySelector(".school-block-head");
    if (head && head.nextSibling) {
      block.insertBefore(alertBox, head.nextSibling);
    } else {
      block.prepend(alertBox);
    }
  }

  if (conflict) {
    alertBox.innerHTML = `<i class="ri-error-warning-line"></i> ${escapeHtml(conflict.message)}`;
    alertBox.style.display = "block";
    return true;
  } else {
    alertBox.textContent = "";
    alertBox.style.display = "none";
    return false;
  }
}

function refreshAllSchoolConflictStates() {
  const blocks = document.querySelectorAll(".school-block");
  let anyConflict = false;
  blocks.forEach((_, idx) => {
    if (updateSchoolBlockConflictState(idx)) {
      anyConflict = true;
    }
  });
  return anyConflict;
}

function onSchoolDistrictChanged(blockIdx) {
  const block = document.querySelector(`.school-block[data-block-index="${blockIdx}"]`);
  if (!block) return;

  const distSelect = block.querySelector(".school-district");
  const schoolSelect = block.querySelector(".school-select");
  const addressInput = block.querySelector(".school-address");
  if (!distSelect || !schoolSelect) return;

  const distId = distSelect.value;
  schoolSelect.innerHTML = buildSchoolSelectOptionsHtml(distId, "");
  if (addressInput) {
    addressInput.value = "Alamat otomatis mengikuti data database sekolah";
  }
  refreshAllSchoolConflictStates();
}

function onSchoolSelectionChanged(blockIdx) {
  const block = document.querySelector(`.school-block[data-block-index="${blockIdx}"]`);
  if (!block) return;

  const schoolSelect = block.querySelector(".school-select");
  const distSelect = block.querySelector(".school-district");
  const addressInput = block.querySelector(".school-address");

  const chosenName = schoolSelect ? schoolSelect.value : "";
  const masterMatch = findMasterSchoolMatch({ schoolName: chosenName });

  if (masterMatch) {
    if (distSelect && masterMatch.districtId) {
      distSelect.value = masterMatch.districtId;
      if (schoolSelect) {
        schoolSelect.innerHTML = buildSchoolSelectOptionsHtml(masterMatch.districtId, chosenName);
      }
    }
    if (addressInput) {
      addressInput.value = getSchoolAddressFromMatch(masterMatch, {});
    }
  } else if (addressInput) {
    addressInput.value = chosenName ? "Alamat belum tersedia di database" : "Alamat otomatis mengikuti data database sekolah";
  }

  refreshAllSchoolConflictStates();
}

function openSchoolPickerModal(blockIdx) {
  const block = document.querySelector(`.school-block[data-block-index="${blockIdx}"]`);
  if (!block) return;

  activePickerBlockIdx = blockIdx;
  const distId = block.querySelector(".school-district")?.value || "";
  const distObj = distId ? ApiService.getDistrictById(distId) : null;

  activePickerItems = getSchoolsByDistrict(distId);

  const subtitle = document.getElementById("schoolPickerSubtitle");
  if (subtitle) {
    subtitle.textContent = distObj
      ? `Menampilkan sekolah di Kecamatan ${distObj.name} (${activePickerItems.length} sekolah).`
      : `Menampilkan seluruh sekolah (${activePickerItems.length} sekolah).`;
  }

  const searchInput = document.getElementById("schoolPickerSearchInput");
  if (searchInput) {
    searchInput.value = "";
  }

  renderSchoolPickerResults("");
  const modal = document.getElementById("schoolPickerModal");
  if (modal) {
    modal.classList.add("open");
    modal.style.display = "grid";
  }
  if (searchInput) {
    setTimeout(() => searchInput.focus(), 60);
  }
}

function filterSchoolPickerList(query) {
  renderSchoolPickerResults(query);
}

function renderSchoolPickerResults(query = "") {
  const listEl = document.getElementById("schoolPickerList");
  if (!listEl) return;

  const q = String(query || "").trim().toLowerCase();
  const matches = activePickerItems.filter(ms => {
    const name = String(ms.schoolName || "").toLowerCase();
    const addr = String(ms.address || ms.alamat || "").toLowerCase();
    const dist = String(ApiService.getDistrictById(ms.districtId)?.name || "").toLowerCase();
    return !q || name.includes(q) || addr.includes(q) || dist.includes(q);
  });

  if (!matches.length) {
    listEl.innerHTML = `<p style="color:#64748b; font-size:13px; text-align:center; padding:14px;">Sekolah tidak ditemukan.</p>`;
    return;
  }

  listEl.innerHTML = matches.map(ms => {
    const distName = ApiService.getDistrictById(ms.districtId)?.name || ms.districtId || "-";
    const addr = getSchoolAddressFromMatch(ms, {});
    return `
      <button type="button" class="school-picker-item" onclick="selectSchoolFromPicker('${escapeAttr(ms.schoolName)}')">
        <div>
          <strong>${escapeHtml(ms.schoolName)}</strong>
          <small>${escapeHtml(distName)} • ${escapeHtml(addr)}</small>
        </div>
        <i class="ri-arrow-right-s-line" style="font-size:18px; color:var(--primary);"></i>
      </button>
    `;
  }).join("");
}

function selectSchoolFromPicker(schoolName) {
  if (activePickerBlockIdx === null) return;
  const block = document.querySelector(`.school-block[data-block-index="${activePickerBlockIdx}"]`);
  if (!block) return;

  const masterMatch = findMasterSchoolMatch({ schoolName });
  const distSelect = block.querySelector(".school-district");
  const schoolSelect = block.querySelector(".school-select");

  if (masterMatch && masterMatch.districtId && distSelect) {
    distSelect.value = masterMatch.districtId;
  }

  if (schoolSelect) {
    const currentDist = distSelect ? distSelect.value : (masterMatch?.districtId || "");
    schoolSelect.innerHTML = buildSchoolSelectOptionsHtml(currentDist, schoolName);
    schoolSelect.value = schoolName;
  }

  onSchoolSelectionChanged(activePickerBlockIdx);
  closeModal("schoolPickerModal");
  activePickerBlockIdx = null;
}

function renderManagedSchoolBlocks() {
  const container = document.getElementById("managedSchoolBlocks");
  const countInput = document.getElementById("managedSchoolCount");
  const badge = document.getElementById("managedSchoolSummaryBadge");
  if (!container || !currentFacilitator) return;

  const existingDrafts = collectSchoolsFromEditor();
  const savedSchools = Array.isArray(currentFacilitator.managedSchools)
    ? currentFacilitator.managedSchools
    : [];

  let targetCount = countInput
    ? parseInt(String(countInput.value || "0").replace(/[^0-9]/g, ""), 10)
    : savedSchools.length;

  if (Number.isNaN(targetCount) || targetCount < 0) targetCount = 0;
  if (targetCount > 20) targetCount = 20;
  if (countInput && String(countInput.value) !== "" && Number(countInput.value) !== targetCount) {
    countInput.value = String(targetCount);
  }

  if (badge) {
    badge.textContent = `${targetCount} Sekolah Diatur`;
  }

  if (targetCount === 0) {
    container.innerHTML = `<p style="color:#64748b; font-size:13px;">Masukkan jumlah sekolah (misalnya 2) untuk menampilkan form input sekolah.</p>`;
    return;
  }

  const listToRender = [];
  for (let i = 0; i < targetCount; i++) {
    listToRender.push(existingDrafts[i] || savedSchools[i] || {});
  }

  container.innerHTML = listToRender.map((s, idx) => buildSchoolBlockHtml(s, idx)).join("");
  refreshAllSchoolConflictStates();
}

function renderManagedSchoolEditor() {
  const countInput = document.getElementById("managedSchoolCount");
  const savedSchools = Array.isArray(currentFacilitator?.managedSchools)
    ? currentFacilitator.managedSchools.filter(s => s && s.schoolName)
    : [];

  if (countInput) {
    countInput.value = String(savedSchools.length);
  }
  renderManagedSchoolBlocks();
}

function buildSchoolBlockHtml(s = {}, idx = 0) {
  const lockedYear = getLockedYearConfig().activeYear;
  const districts = getDistrictsList();
  const distOptions = districts.map(d =>
    `<option value="${d.id}" ${s.districtId === d.id ? "selected" : ""}>${escapeHtml(d.name)}</option>`
  ).join("");

  const schoolOptionsHtml = buildSchoolSelectOptionsHtml(s.districtId || "", s.schoolName || "");
  const masterMatch = findMasterSchoolMatch(s);
  const addressVal = getSchoolAddressFromMatch(masterMatch, s);
  const assistants = Array.isArray(s.assistants) ? s.assistants : [];
  const asstHtml = assistants.map((a, aIdx) => buildAssistantRowHtml(idx, aIdx, a)).join("");

  const maleVal = Number(s.maleMembers || 0);
  const femaleVal = Number(s.femaleMembers || 0);
  const leaderVal = String(s.leaderName || s.chairmanName || "").toUpperCase();

  return `
    <div class="school-block" data-block-index="${idx}">
      <div class="school-block-head">
        <h4><i class="ri-building-2-line text-red"></i> Sekolah Binaan #${idx + 1}</h4>
        <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px; color:#dc2626; border-color:#fecaca;" onclick="removeSchoolBlock(${idx})">
          <i class="ri-delete-bin-line"></i> Hapus Sekolah
        </button>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Kecamatan</label>
          <select class="school-district" onchange="onSchoolDistrictChanged(${idx})">
            <option value="">-- Pilih Kecamatan --</option>
            ${distOptions}
          </select>
        </div>

        <div class="form-group">
          <label>Nama Sekolah (Master Data)</label>
          <div class="school-select-picker-wrap">
            <select class="school-select" onchange="onSchoolSelectionChanged(${idx})">
              ${schoolOptionsHtml}
            </select>
            <button type="button" class="btn btn-outline btn-picker-trigger" title="Cari Sekolah" onclick="openSchoolPickerModal(${idx})">
              <i class="ri-search-line"></i>
            </button>
          </div>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Alamat Sekolah Terkunci</label>
          <input type="text" class="school-address" value="${escapeAttr(addressVal)}" readonly style="background:#f1f5f9; color:#334155; font-weight:600; cursor:not-allowed;">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Email Sekolah</label>
          <input type="email" class="school-email" value="${escapeAttr(s.schoolEmail || "")}" placeholder="sekolah@contoh.sch.id">
        </div>

        <div class="form-group">
          <label>Link Sosmed / IG Sekolah</label>
          <input type="url" class="school-social" value="${escapeAttr(s.schoolSocialUrl || "")}" placeholder="https://instagram.com/...">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Nama Ketua</label>
          <input type="text" class="school-leader" value="${escapeAttr(leaderVal)}" placeholder="NAMA KETUA PMR" oninput="this.value = this.value.toUpperCase()">
        </div>

        <div class="form-group">
          <label>Nama Pembina</label>
          <input type="text" class="school-advisor" value="${escapeAttr(s.advisorName || "")}" placeholder="Nama Guru Pembina" oninput="this.value = this.value.toUpperCase()">
        </div>

        <div class="form-group">
          <label>No. HP / WA Pembina</label>
          <input type="text" class="school-advisor-phone" value="${escapeAttr(s.advisorPhone || "")}" placeholder="08xxxxxxxxxx">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Tahun Data (Terkunci Admin)</label>
          <input type="number" class="school-year" value="${lockedYear}" readonly style="background:#f1f5f9; font-weight:700; cursor:not-allowed;">
        </div>

        <div class="form-group">
          <label>Anggota Laki-Laki</label>
          <input type="text" inputmode="numeric" class="school-male" value="${maleVal}" onfocus="clearZeroOnFocus(this)" oninput="sanitizeCountInput(this)">
        </div>

        <div class="form-group">
          <label>Anggota Perempuan</label>
          <input type="text" inputmode="numeric" class="school-female" value="${femaleVal}" onfocus="clearZeroOnFocus(this)" oninput="sanitizeCountInput(this)">
        </div>
      </div>

      <div class="school-assistants-box">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
          <div class="asst-list-title" style="margin-bottom:0;">Asisten Fasilitator Sekolah Ini</div>
          <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="addAssistantRow(${idx})">
            <i class="ri-user-add-line"></i> + Tambah Asisten
          </button>
        </div>
        <div class="assistants-list" id="assistantsList_${idx}">
          ${asstHtml}
        </div>
      </div>
    </div>
  `;
}

function normalizeAssistantRole(rawRole = "") {
  const clean = String(rawRole || "").trim().toUpperCase();
  if (clean === "TSR") return "TSR";
  if (clean === "KSR") return "KSR";
  if (clean === "ALUMNI PMR" || clean === "ALUMNI") return "Alumni PMR";
  if (clean === "UMUM") return "Umum";
  return "TSR";
}

function normalizeAssistantSchoolStatus(rawStatus = "") {
  const clean = String(rawStatus || "").trim().toLowerCase();
  if (clean === "tidak terdata" || clean === "tidak" || clean === "false" || clean === "belum") {
    return "Tidak Terdata";
  }
  return "Terdata";
}

function buildAssistantRowHtml(blockIdx, aIdx, a = {}) {
  const role = normalizeAssistantRole(a.pmiRole || a.role);
  const terdataStatus = normalizeAssistantSchoolStatus(a.terdataDiSekolah);

  return `
    <div class="asst-row-card" data-asst-index="${aIdx}">
      <div class="form-row">
        <div class="form-group">
          <label>Nama Asisten</label>
          <input type="text" class="asst-name" value="${escapeAttr(a.name || "")}" placeholder="Nama Asisten">
        </div>
        <div class="form-group">
          <label>Peran</label>
          <select class="asst-role">
            <option value="TSR" ${role === "TSR" ? "selected" : ""}>TSR</option>
            <option value="KSR" ${role === "KSR" ? "selected" : ""}>KSR</option>
            <option value="Alumni PMR" ${role === "Alumni PMR" ? "selected" : ""}>Alumni PMR</option>
            <option value="Umum" ${role === "Umum" ? "selected" : ""}>Umum</option>
          </select>
        </div>
        <div class="form-group">
          <label>Jenis Kelamin</label>
          <select class="asst-gender">
            <option value="L" ${a.gender !== "P" ? "selected" : ""}>Laki-Laki</option>
            <option value="P" ${a.gender === "P" ? "selected" : ""}>Perempuan</option>
          </select>
        </div>
        <div class="form-group">
          <label>Terdata di Sekolah?</label>
          <select class="asst-school-registered">
            <option value="Terdata" ${terdataStatus === "Terdata" ? "selected" : ""}>Terdata di Sekolah</option>
            <option value="Tidak Terdata" ${terdataStatus === "Tidak Terdata" ? "selected" : ""}>Tidak Terdata</option>
          </select>
        </div>
        <div class="form-group">
          <label>No. HP / WA</label>
          <div style="display:flex; gap:6px; align-items:center;">
            <input type="text" class="asst-phone" value="${escapeAttr(a.phone || "")}" placeholder="08xxxxxxxxxx">
            <button type="button" class="btn btn-outline" style="padding:8px 10px; color:#dc2626; border-color:#fecaca;" onclick="removeAssistantRow(${blockIdx}, ${aIdx})" title="Hapus Asisten">
              <i class="ri-close-line"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function collectSchoolsFromEditor() {
  const lockedYear = getLockedYearConfig().activeYear;
  const blocks = Array.from(document.querySelectorAll(".school-block"));

  return blocks.map((blk, idx) => {
    const schoolName = blk.querySelector(".school-select")?.value.trim() || "";
    const masterMatch = findMasterSchoolMatch({ schoolName });
    const distId = blk.querySelector(".school-district")?.value || masterMatch?.districtId || "pontianak-kota";
    const distObj = ApiService.getDistrictById(distId);
    const prevSchool = (currentFacilitator?.managedSchools || [])[idx] || {};
    const address = getSchoolAddressFromMatch(masterMatch, prevSchool);
    const schoolEmail = blk.querySelector(".school-email")?.value.trim() || "";
    const schoolSocialUrl = blk.querySelector(".school-social")?.value.trim() || "";
    const leaderName = (blk.querySelector(".school-leader")?.value.trim() || "").toUpperCase();
    const advisorName = blk.querySelector(".school-advisor")?.value.trim() || "";
    const advisorPhone = blk.querySelector(".school-advisor-phone")?.value.trim() || "";
    const dataYear = lockedYear;

    const maleMembers = parseInt(String(blk.querySelector(".school-male")?.value || "0").replace(/[^0-9]/g, ""), 10) || 0;
    const femaleMembers = parseInt(String(blk.querySelector(".school-female")?.value || "0").replace(/[^0-9]/g, ""), 10) || 0;

    const masterLat = masterMatch?.lat ?? masterMatch?.latitude;
    const masterLng = masterMatch?.lng ?? masterMatch?.longitude;
    const coords = resolveSchoolCoordinates(
      masterLat ?? prevSchool.lat,
      masterLng ?? prevSchool.lng,
      distId,
      idx
    );
    const lat = coords.lat;
    const lng = coords.lng;

    const assistants = Array.from(blk.querySelectorAll(".asst-row-card")).map(row => ({
      name: row.querySelector(".asst-name")?.value.trim() || "",
      pmiRole: normalizeAssistantRole(row.querySelector(".asst-role")?.value || "TSR"),
      gender: row.querySelector(".asst-gender")?.value || "L",
      terdataDiSekolah: normalizeAssistantSchoolStatus(row.querySelector(".asst-school-registered")?.value || "Terdata"),
      phone: row.querySelector(".asst-phone")?.value.trim() || ""
    })).filter(a => a.name);

    const prevHistory = Array.isArray(prevSchool.history) ? prevSchool.history.slice() : [];
    const filteredHistory = prevHistory.filter(h => Number(h.year) !== Number(dataYear));
    filteredHistory.push({
      year: Number(dataYear),
      maleMembers,
      femaleMembers,
      leaderName
    });
    filteredHistory.sort((a, b) => Number(a.year) - Number(b.year));

    return {
      districtId: distId,
      districtName: distObj.name,
      schoolName,
      address,
      schoolEmail,
      schoolSocialUrl,
      leaderName,
      chairmanName: leaderName,
      advisorName,
      advisorPhone,
      dataYear,
      maleMembers,
      femaleMembers,
      assistantCount: assistants.length,
      assistants,
      lat,
      lng,
      history: filteredHistory
    };
  });
}

function addSchoolBlock() {
  if (!currentFacilitator) return;
  currentFacilitator.managedSchools = collectSchoolsFromEditor();
  currentFacilitator.managedSchools.push({});
  renderManagedSchoolEditor();
}

function removeSchoolBlock(idx) {
  if (!currentFacilitator) return;
  const current = collectSchoolsFromEditor();
  current.splice(idx, 1);
  currentFacilitator.managedSchools = current;
  const countInput = document.getElementById("managedSchoolCount");
  if (countInput) countInput.value = String(current.length);
  renderManagedSchoolBlocks();
}

function addAssistantRow(blockIdx) {
  const listEl = document.getElementById(`assistantsList_${blockIdx}`);
  if (!listEl) return;
  const currentCount = listEl.querySelectorAll(".asst-row-card").length;
  listEl.insertAdjacentHTML("beforeend", buildAssistantRowHtml(blockIdx, currentCount, {}));
}

function removeAssistantRow(blockIdx, aIdx) {
  const listEl = document.getElementById(`assistantsList_${blockIdx}`);
  if (!listEl) return;
  const rows = Array.from(listEl.querySelectorAll(".asst-row-card"));
  if (rows[aIdx]) rows[aIdx].remove();
}

async function saveManagedSchools() {
  if (!currentFacilitator) return;

  const yearCfg = getLockedYearConfig();
  if (yearCfg.status !== "open") {
    alert(`Pengisian data untuk tahun ${yearCfg.activeYear} sedang DITUTUP oleh Admin.`);
    return;
  }

  const hasConflict = refreshAllSchoolConflictStates();
  if (hasConflict) {
    alert("Masih ada sekolah yang sudah dipegang fasilitator lain atau terduplikasi. Silakan pilih sekolah yang berbeda.");
    return;
  }

  const btn = document.getElementById("btnSaveSchools");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
  }

  const collected = collectSchoolsFromEditor().filter(s => s.schoolName);
  currentFacilitator.managedSchools = collected;
  saveSchoolsToLocalMap(currentFacilitator.id, collected);

  const res = await ApiService.saveFacilitator(currentFacilitator, publicDb, false);
  publicDb = res.db;
  applyPublicSyncOverrides();
  updateSyncBadge(res.mode);

  const updatedSelf = (publicDb.facilitators || []).find(f => String(f.id) === String(currentFacilitator.id));
  if (updatedSelf) {
    currentFacilitator = updatedSelf;
    if (!currentFacilitator.managedSchools || currentFacilitator.managedSchools.length === 0) {
      currentFacilitator.managedSchools = collected;
    }
  }

  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<i class="ri-save-3-line"></i> Simpan Data Sekolah';
  }

  renderManagedSchoolEditor();
  renderBerandaStats();
  renderMySchoolHistoryButtons();
  renderMapAndSchools();
  renderPublicFasilGrid();

  alert(res.mode === "cloud"
    ? "Data sekolah & asisten berhasil disimpan"
    : "Data sekolah & asisten berhasil disimpan ke penyimpanan lokal.");
}

function renderMySchoolHistoryButtons() {
  const wrap = document.getElementById("mySchoolHistoryButtons");
  if (!wrap || !currentFacilitator) return;

  const schools = (currentFacilitator.managedSchools || []).filter(s => s.schoolName);
  if (!schools.length) {
    wrap.innerHTML = `<span class="school-history-empty">Belum ada sekolah tersimpan untuk dilihat riwayatnya.</span>`;
    return;
  }

  wrap.innerHTML = schools.map((s, idx) => {
    const l = Number(s.maleMembers || 0);
    const p = Number(s.femaleMembers || 0);
    const total = l + p;
    const year = s.dataYear || getLockedYearConfig().activeYear;

    return `
      <button type="button" class="school-history-trigger-btn" onclick="openSchoolHistoryModal(${idx})">
        <div class="trigger-main">
          <i class="ri-school-line text-red"></i>
          <strong>${escapeHtml(s.schoolName)}</strong>
          <span class="trigger-badge">${year}</span>
        </div>
        <div class="trigger-sub">
          <span>${total} Anggota (${l} L / ${p} P)</span>
          <span>Lihat Riwayat <i class="ri-arrow-right-s-line"></i></span>
        </div>
      </button>
    `;
  }).join("");
}

function openSchoolHistoryModal(schoolIdx) {
  if (!currentFacilitator) return;
  const school = (currentFacilitator.managedSchools || [])[schoolIdx];
  if (!school) return;

  const history = Array.isArray(school.history) && school.history.length
    ? school.history
    : [{
        year: school.dataYear || getLockedYearConfig().activeYear,
        maleMembers: school.maleMembers || 0,
        femaleMembers: school.femaleMembers || 0,
        leaderName: school.leaderName || ""
      }];

  const maxTotal = Math.max(
    1,
    ...history.map(h => Number(h.maleMembers || 0) + Number(h.femaleMembers || 0))
  );

  const modal = document.getElementById("schoolHistoryModal");
  const body = document.getElementById("schoolHistoryModalBody");
  if (!modal || !body) return;

  body.innerHTML = `
    <h3><i class="ri-history-line text-red"></i> Riwayat Anggota Tahunan</h3>
    <p class="modal-sub">Sekolah: <strong>${escapeHtml(school.schoolName)}</strong> • Kecamatan ${escapeHtml(school.districtName || "-")}</p>

    <div class="history-bars-strip" style="margin-top:14px;">
      ${history.map(h => {
        const l = Number(h.maleMembers || 0);
        const p = Number(h.femaleMembers || 0);
        const total = l + p;
        const pctL = Math.min(100, Math.round((l / maxTotal) * 100));
        const pctP = Math.min(100, Math.round((p / maxTotal) * 100));

        return `
          <div class="history-year-item">
            <div class="history-year-top">
              <strong>Tahun ${escapeHtml(String(h.year))}</strong>
              <span class="history-total-pill">${total} Siswa</span>
            </div>
            <div class="history-mini-bars">
              <div class="mini-bar-row">
                <span class="mini-bar-label">Laki-Laki (${l})</span>
                <div class="mini-bar-track"><div class="mini-bar-fill male" style="width:${pctL}%;"></div></div>
              </div>
              <div class="mini-bar-row">
                <span class="mini-bar-label">Perempuan (${p})</span>
                <div class="mini-bar-track"><div class="mini-bar-fill female" style="width:${pctP}%;"></div></div>
              </div>
            </div>
            ${h.leaderName ? `<div class="history-fasil-note">Ketua: ${escapeHtml(h.leaderName)}</div>` : ""}
          </div>
        `;
      }).join("")}
    </div>
  `;

  modal.classList.add("open");
  modal.style.display = "grid";
}

function renderDistrictPills() {
  const container = document.getElementById("districtPills");
  if (!container) return;

  const districts = getDistrictsList();
  const pills = [
    `<button type="button" class="district-pill ${activeDistrictId === "all" ? "active" : ""}" onclick="selectDistrict('all')">Semua Wilayah</button>`,
    ...districts.map(d => {
      const color = getDistrictColor(d.id);
      const isActive = activeDistrictId === d.id;
      return `
        <button type="button"
          class="district-pill ${isActive ? "active" : ""}"
          style="${isActive ? `background:${color}; border-color:${color}; color:#fff;` : `border-color:${color};`}"
          onclick="selectDistrict('${d.id}')">
          <span style="display:inline-block; width:9px; height:9px; border-radius:50%; background:${isActive ? "#fff" : color}; margin-right:6px;"></span>
          ${escapeHtml(d.name)}
        </button>
      `;
    })
  ];
  container.innerHTML = pills.join("");
}

function selectDistrict(districtId) {
  activeDistrictId = districtId;
  renderDistrictPills();
  renderMapAndSchools();
}

function handleMapAllSearchInput(val) {
  mapAllSearchQuery = String(val || "").trim().toLowerCase();
  renderMapAndSchools();
}

function getAllApprovedSchoolItems() {
  const approved = (publicDb?.facilitators || []).filter(f => f.status === "approved");
  const items = [];

  approved.forEach(f => {
    (f.managedSchools || []).forEach((s, idx) => {
      if (!s.schoolName) return;
      const distId = s.districtId || "pontianak-kota";
      const masterMatch = findMasterSchoolMatch(s);
      const masterLat = masterMatch?.lat ?? masterMatch?.latitude;
      const masterLng = masterMatch?.lng ?? masterMatch?.longitude;
      const coords = resolveSchoolCoordinates(
        masterLat ?? s.lat,
        masterLng ?? s.lng,
        distId,
        idx
      );

      items.push({
        schoolName: s.schoolName,
        districtId: distId,
        districtName: s.districtName || ApiService.getDistrictById(distId).name,
        address: s.address || s.alamat || masterMatch?.address || "-",
        schoolEmail: s.schoolEmail || "-",
        schoolSocialUrl: s.schoolSocialUrl || "",
        leaderName: String(s.leaderName || s.chairmanName || "-").toUpperCase(),
        advisorName: s.advisorName || "-",
        advisorPhone: s.advisorPhone || "-",
        dataYear: Number(s.dataYear || getLockedYearConfig().activeYear),
        maleMembers: Number(s.maleMembers || 0),
        femaleMembers: Number(s.femaleMembers || 0),
        assistantCount: Number(s.assistantCount || (s.assistants ? s.assistants.length : 0)),
        assistants: Array.isArray(s.assistants) ? s.assistants : [],
        facilitatorName: f.name || "-",
        facilitatorPhone: f.phone || "-",
        pmiRole: f.pmiRole || "TSR",
        lat: coords.lat,
        lng: coords.lng,
        coordSource: coords.source
      });
    });
  });

  return items;
}

function renderMapAndSchools() {
  const allItems = getAllApprovedSchoolItems();
  const filtered = allItems.filter(item => {
    const matchDistrict = activeDistrictId === "all" || item.districtId === activeDistrictId;
    const matchSearch = !mapAllSearchQuery
      || item.schoolName.toLowerCase().includes(mapAllSearchQuery)
      || item.districtName.toLowerCase().includes(mapAllSearchQuery)
      || item.facilitatorName.toLowerCase().includes(mapAllSearchQuery)
      || item.advisorName.toLowerCase().includes(mapAllSearchQuery);
    return matchDistrict && matchSearch;
  });

  currentMapSchoolItems = filtered;

  const titleEl = document.getElementById("selectedDistrictTitle");
  const countEl = document.getElementById("selectedDistrictCount");

  if (titleEl) {
    titleEl.textContent = activeDistrictId === "all"
      ? "Semua Kecamatan di Kota Pontianak"
      : `Kecamatan ${ApiService.getDistrictById(activeDistrictId).name}`;
  }
  if (countEl) {
    countEl.textContent = `${filtered.length} Sekolah Terdata`;
  }

  const listEl = document.getElementById("schoolListContainer");
  if (listEl) {
    if (!filtered.length) {
      listEl.innerHTML = `<p style="color:#64748b; font-size:13px;">Belum ada data sekolah pada filter ini.</p>`;
    } else {
      listEl.innerHTML = filtered.map((item, idx) => {
        const color = getDistrictColor(item.districtId);
        return `
          <div class="school-item" style="border-left:4px solid ${color};">
            <div>
              <h4>${escapeHtml(item.schoolName)}</h4>
              <span>
                <strong>${escapeHtml(item.districtName)}</strong> • Tahun ${item.dataYear} •
                Anggota: <strong>${item.maleMembers + item.femaleMembers}</strong> (${item.maleMembers} L / ${item.femaleMembers} P)
              </span>
            </div>
            <button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px; flex-shrink:0;" onclick="openPublicSchoolDetailModal(${idx})">
              <i class="ri-eye-line"></i> Detail
            </button>
          </div>
        `;
      }).join("");
    }
  }

  const mapContainer = document.getElementById("pontianakMap");
  if (!mapContainer || typeof L === "undefined") return;

  if (!mapContainer.style.height) {
    mapContainer.style.height = "380px";
  }
  if (!mapContainer.style.minHeight) {
    mapContainer.style.minHeight = "380px";
  }

  if (!leafletMap) {
    leafletMap = L.map("pontianakMap", { center: [-0.0263, 109.3250], zoom: 12 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap"
    }).addTo(leafletMap);
  }

  mapLayers.forEach(layer => leafletMap.removeLayer(layer));
  mapLayers = [];

  filtered.forEach((item, idx) => {
    const color = getDistrictColor(item.districtId);
    const marker = L.circleMarker([item.lat, item.lng], {
      radius: 9,
      fillColor: color,
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 0.95
    }).addTo(leafletMap);

    marker.bindPopup(`
      <div style="min-width:190px;">
        <strong style="font-size:13px;">${escapeHtml(item.schoolName)}</strong><br>
        <span style="font-size:11.5px; color:${color}; font-weight:700;">${escapeHtml(item.districtName)}</span><br>
        <span style="font-size:11px; color:#64748b;">Koordinat: ${item.lat.toFixed(6)}, ${item.lng.toFixed(6)} (${item.coordSource})</span><br>
        <span style="font-size:11.5px;">Ketua: <strong>${escapeHtml(item.leaderName)}</strong></span><br>
        <span style="font-size:11.5px;">Anggota: <strong>${item.maleMembers + item.femaleMembers}</strong> (${item.maleMembers} L / ${item.femaleMembers} P)</span><br>
        <span style="font-size:11.5px;">Fasil: <strong>${escapeHtml(item.facilitatorName)}</strong></span><br>
        <button type="button" onclick="openPublicSchoolDetailModal(${idx})" style="margin-top:6px; padding:4px 9px; font-size:11px; border:1px solid #cbd5e1; border-radius:6px; background:#fff; cursor:pointer; font-weight:700;">Cek Detail</button>
      </div>
    `);

    mapLayers.push(marker);
  });

  leafletMap.invalidateSize();
  setTimeout(() => {
    if (leafletMap) leafletMap.invalidateSize();
  }, 120);
}

function openPublicSchoolDetailModal(itemIdx) {
  const item = currentMapSchoolItems[itemIdx];
  if (!item) return;

  let modal = document.getElementById("publicSchoolDetailModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "publicSchoolDetailModal";
    modal.style.cssText = "display:none; position:fixed; inset:0; background:rgba(15,23,42,0.6); z-index:99999; align-items:center; justify-content:center; padding:16px;";
    modal.innerHTML = `
      <div style="background:#ffffff; border-radius:16px; max-width:640px; width:100%; max-height:86vh; overflow-y:auto; padding:22px; position:relative; border:1px solid #e2e8f0; box-shadow:0 20px 50px rgba(15,23,42,0.25);">
        <button type="button" onclick="closePublicSchoolDetailModal()" style="position:absolute; top:14px; right:14px; border:1px solid #cbd5e1; background:#f8fafc; color:#0f172a; border-radius:8px; width:34px; height:34px; cursor:pointer; font-weight:800; font-size:14px;">✕</button>
        <div id="publicSchoolDetailModalBody"></div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  const body = document.getElementById("publicSchoolDetailModalBody");
  if (!body) return;

  const assistantsHtml = item.assistants && item.assistants.length
    ? `<ul style="margin:6px 0 0 18px; font-size:12.5px; color:#334155;">
        ${item.assistants.map(a => {
          const statusLabel = normalizeAssistantSchoolStatus(a.terdataDiSekolah);
          const badgeColor = statusLabel === "Terdata" ? "#16a34a" : "#d97706";
          return `<li>
            <strong>${escapeHtml(a.name)}</strong>
            (${escapeHtml(normalizeAssistantRole(a.pmiRole || a.role))} • ${a.gender === "P" ? "Perempuan" : "Laki-Laki"})
            • <span style="color:${badgeColor}; font-weight:700;">${escapeHtml(statusLabel)}</span>
          </li>`;
        }).join("")}
       </ul>`
    : `<div style="font-size:12.5px; color:#64748b;">Tidak ada asisten tercatat.</div>`;

  body.innerHTML = `
    <h3 style="margin:0 0 4px 0;">${escapeHtml(item.schoolName)}</h3>
    <div style="font-size:12.5px; color:#64748b; margin-bottom:14px;">Kecamatan <strong>${escapeHtml(item.districtName)}</strong> • Tahun Data <strong>${item.dataYear}</strong></div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px; margin-bottom:14px; font-size:13px;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nama Ketua</small>
        <strong>${escapeHtml(item.leaderName)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Total Anggota</small>
        <strong>${item.maleMembers + item.femaleMembers} (${item.maleMembers} L / ${item.femaleMembers} P)</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Fasilitator</small>
        <strong>${escapeHtml(item.facilitatorName)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Pembina</small>
        <strong>${escapeHtml(item.advisorName)}</strong>
      </div>
    </div>

    <div style="font-size:12.5px; color:#334155; margin-bottom:12px;">
      Alamat: <strong>${escapeHtml(item.address)}</strong><br>
      Email Sekolah: <strong>${escapeHtml(item.schoolEmail)}</strong><br>
      Koordinat: <strong>${item.lat.toFixed(6)}, ${item.lng.toFixed(6)}</strong> (${escapeHtml(item.coordSource)})<br>
    </div>

    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
      <strong style="font-size:12.5px;">Asisten Fasilitator</strong>
      ${assistantsHtml}
    </div>
  `;

  modal.style.display = "flex";
}

function closePublicSchoolDetailModal() {
  const modal = document.getElementById("publicSchoolDetailModal");
  if (modal) modal.style.display = "none";
}

function openIssueReportModal() {
  const modal = document.getElementById("issueReportModal");
  if (!modal) return;

  const nameInput = document.getElementById("reportReporterName");
  const emailInput = document.getElementById("reportReporterEmail");
  const phoneInput = document.getElementById("reportReporterPhone");

  if (currentFacilitator) {
    if (nameInput && !nameInput.value) nameInput.value = currentFacilitator.name || "";
    if (emailInput && !emailInput.value) emailInput.value = currentFacilitator.email || "";
    if (phoneInput && !phoneInput.value) phoneInput.value = currentFacilitator.phone || "";
  }

  modal.classList.add("open");
  modal.style.display = "grid";
}

async function submitIssueReportForm(event) {
  event.preventDefault();
  const btn = document.getElementById("btnSubmitIssueReport");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="ri-loader-4-line"></i> Mengirim...';
  }

  const reportPayload = {
    id: "RPT-" + Date.now(),
    createdAt: new Date().toISOString(),
    reporterName: document.getElementById("reportReporterName")?.value.trim() || "Anonim",
    reporterEmail: document.getElementById("reportReporterEmail")?.value.trim() || "-",
    reporterPhone: document.getElementById("reportReporterPhone")?.value.trim() || "-",
    category: document.getElementById("reportCategory")?.value || "Kendala Teknis",
    title: document.getElementById("reportTitle")?.value.trim() || "Laporan Masalah",
    description: document.getElementById("reportDescription")?.value.trim() || "",
    pageUrl: window.location.href,
    status: "Baru"
  };

  let sentToCloud = false;
  try {
    const scriptUrl = (typeof APP_CONFIG !== "undefined" && (APP_CONFIG.GAS_WEBAPP_URL || APP_CONFIG.SCRIPT_URL || APP_CONFIG.API_URL)) || "";
    if (scriptUrl) {
      const response = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "submitIssueReport",
          report: reportPayload
        })
      });
      const json = await response.json();
      if (json && json.ok) {
        sentToCloud = true;
        if (json.db) {
          publicDb = json.db;
          applyPublicSyncOverrides();
        }
      }
    }
  } catch (err) {
    sentToCloud = false;
  }

  try {
    const existingLocal = JSON.parse(localStorage.getItem(PUBLIC_ISSUE_REPORTS_KEY) || "[]");
    existingLocal.unshift(reportPayload);
    localStorage.setItem(PUBLIC_ISSUE_REPORTS_KEY, JSON.stringify(existingLocal));
  } catch (e) {}

  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<i class="ri-send-plane-fill"></i> Kirim Laporan';
  }

  document.getElementById("issueReportForm")?.reset();
  closeModal("issueReportModal");

  alert(sentToCloud
    ? "Terima kasih! Laporan masalah kamu sudah tercatat."
    : "Laporan masalah berhasil disimpan secara lokal.");
}

function openMyAccountModal() {
  if (!currentFacilitator) return;
  const modal = document.getElementById("myAccountModal");
  const body = document.getElementById("myAccountBody");
  if (!modal || !body) return;

  const name = currentFacilitator.name || "Fasil";
  const photoSrc = resolveFacilitatorPhotoUrl(
    currentFacilitator.photo || currentFacilitator.photoUrl,
    name
  );

  body.innerHTML = `
    <form id="editMyAccountForm" class="form-stack" style="margin-top:12px;" onsubmit="saveMyAccountProfile(event)">
      <div class="photo-upload-box">
        <img id="editAccPhotoPreview" src="${escapeAttr(photoSrc)}" alt="Foto Profil" onerror="this.onerror=null;this.src='${escapeAttr(getFallbackAvatarUrl(name))}';" />
        <div>
          <label for="editAccPhotoInput" class="btn btn-outline btn-sm-upload">
            <i class="ri-camera-line"></i> Ganti Foto (Crop 1:1)
          </label>
          <input type="file" id="editAccPhotoInput" accept="image/*" style="display:none;" onchange="handlePhotoUpload(event, 'editAccPhotoPreview')" />
        </div>
      </div>

      <div class="form-group">
        <label for="editAccName">Nama Lengkap Fasilitator</label>
        <input type="text" id="editAccName" value="${escapeAttr(currentFacilitator.name || "")}" required />
      </div>

      <div class="form-group">
        <label for="editAccEmail">Email</label>
        <input type="email" id="editAccEmail" value="${escapeAttr(currentFacilitator.email || "")}" required />
      </div>

      <div class="form-group">
        <label for="editAccPassword">Kata Sandi</label>
        <input type="text" id="editAccPassword" value="${escapeAttr(currentFacilitator.password || "")}" required />
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="editAccGender">Jenis Kelamin</label>
          <select id="editAccGender" required>
            <option value="L" ${currentFacilitator.gender !== "P" ? "selected" : ""}>Laki-Laki</option>
            <option value="P" ${currentFacilitator.gender === "P" ? "selected" : ""}>Perempuan</option>
          </select>
        </div>

        <div class="form-group">
          <label for="editAccPhone">Nomor WA</label>
          <input type="text" id="editAccPhone" value="${escapeAttr(currentFacilitator.phone || "")}" required />
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:6px;">
        <button type="button" class="btn btn-outline" onclick="closeModal('myAccountModal')">Batal</button>
        <button type="submit" id="btnSaveMyAccount" class="btn btn-primary">
          <i class="ri-save-3-line"></i> Simpan Profil
        </button>
      </div>
    </form>
  `;

  modal.classList.add("open");
  modal.style.display = "grid";
}

async function saveMyAccountProfile(event) {
  event.preventDefault();
  if (!currentFacilitator) return;

  const btn = document.getElementById("btnSaveMyAccount");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
  }

  setUploadProgress(80, "Mengunggah perubahan profil...", true);

  const nextPhoto = document.getElementById("editAccPhotoPreview")?.src || currentFacilitator.photo || currentFacilitator.photoUrl || "";
  const updatedFasil = Object.assign({}, currentFacilitator, {
    name: document.getElementById("editAccName").value.trim(),
    email: document.getElementById("editAccEmail").value.trim().toLowerCase(),
    password: document.getElementById("editAccPassword").value.trim(),
    gender: document.getElementById("editAccGender").value,
    phone: document.getElementById("editAccPhone").value.trim(),
    photo: nextPhoto,
    photoUrl: nextPhoto,
    photoDataUrl: nextPhoto.startsWith("data:image/") ? nextPhoto : ""
  });

  const res = await ApiService.saveFacilitator(updatedFasil, publicDb, false);
  publicDb = res.db;
  applyPublicSyncOverrides();
  updateSyncBadge(res.mode);

  const refreshed = (publicDb.facilitators || []).find(f => String(f.id) === String(currentFacilitator.id));
  currentFacilitator = res.facilitator || refreshed || updatedFasil;
  setFacilitatorSession(currentFacilitator);
  renderNavUser();
  renderPublicFasilGrid();

  setUploadProgress(100, res.mode === "cloud" ? "Profil tersimpan!" : "Tersimpan lokal", true);

  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<i class="ri-save-3-line"></i> Simpan Profil';
  }

  setTimeout(() => setUploadProgress(0, "", false), 1000);

  closeModal("myAccountModal");
  alert(res.mode === "cloud" ? "Profil berhasil diperbarui!" : "Profil tersimpan di penyimpanan lokal.");
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove("open");
    modal.style.display = "none";
  }
}

function closeFasilDetailModal() {
  const modal = document.getElementById("fasilDetailModal");
  if (modal) modal.style.display = "none";
}

function renderPublicFasilGrid() {
  const grid = document.getElementById("publicFasilGrid");
  if (!grid) return;

  const approved = (publicDb?.facilitators || []).filter(f => {
    if (f.status !== "approved") return false;
    if (!fasilSearchQuery) return true;

    const fasilName = String(f.name || "").toLowerCase();
    const fasilRole = String(f.pmiRole || "").toLowerCase();
    const schoolsText = (f.managedSchools || [])
      .map(s => String(s.schoolName || "").toLowerCase())
      .join(" ");

    return fasilName.includes(fasilSearchQuery)
      || fasilRole.includes(fasilSearchQuery)
      || schoolsText.includes(fasilSearchQuery);
  });

  if (!approved.length) {
    grid.innerHTML = `<p style="color:#64748b;">Belum ada data fasilitator yang cocok.</p>`;
    return;
  }

  grid.innerHTML = approved.map(f => {
    const schools = f.managedSchools || [];
    const schoolNames = schools.map(s => s.schoolName).filter(Boolean).join(", ") || "Belum ada sekolah";
    const totalSiswa = schools.reduce((sum, s) => sum + Number(s.maleMembers || 0) + Number(s.femaleMembers || 0), 0);
    const name = f.name || "Fasilitator";
    const photoUrl = resolveFacilitatorPhotoUrl(f.photo || f.photoUrl, name);
    const fallbackUrl = getFallbackAvatarUrl(name);

    return `
      <div class="fasil-card">
        <div class="fasil-top">
          <img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)}" onerror="this.onerror=null;this.src='${escapeHtml(fallbackUrl)}';">
          <div>
            <h4>${escapeHtml(name)}</h4>
            <div style="font-size:12px; color:#64748b;">${escapeHtml(f.pmiRole || "TSR")} • ${f.gender === "P" ? "Perempuan" : "Laki-Laki"}</div>
          </div>
        </div>
        <div class="fasil-meta">
          <div><strong>Sekolah:</strong><br>${escapeHtml(schoolNames)}</div>
          <div><strong>Anggota:</strong><br>${totalSiswa} siswa</div>
        </div>
      </div>
    `;
  }).join("");
}

function renderPublicBooksGrid() {
  const grid = document.getElementById("publicBooksGrid");
  if (!grid) return;

  const books = publicDb?.books || [];
  if (!books.length) {
    grid.innerHTML = `<p style="color:#64748b;">Belum ada buku materi PMR tersedia.</p>`;
    return;
  }

  grid.innerHTML = books.map(b => `
    <div class="book-card">
      <span class="pill-tag">${escapeHtml(b.category || "Materi PMR")} • ${escapeHtml(b.level || "Umum")}</span>
      <h4 style="margin:6px 0 8px;">${escapeHtml(b.title)}</h4>
      <a href="${escapeAttr(b.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="margin-top:6px; padding:7px 12px; font-size:12px;">
        <i class="ri-external-link-line"></i> Buka Buku
      </a>
    </div>
  `).join("");
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(str = "") {
  return String(str).replace(/'/g, "\\'");
}

let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  document.querySelectorAll(".btn-install-app").forEach(btn => {
    btn.style.display = "none";
  });
});

async function installPwaApp() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === "accepted") {
      deferredInstallPrompt = null;
    }
    return;
  }

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos) {
    alert("Di Safari iPhone/iPad: tekan ikon Bagikan (kotak dengan panah ke atas) di bawah layar, lalu pilih 'Tambahkan ke Layar Utama'.");
  } else {
    alert("Untuk menginstal aplikasi: tekan menu titik tiga (⋮) di pojok kanan atas browser → pilih 'Instal Aplikasi' atau 'Tambahkan ke Layar Utama'.");
  }
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

function isStandaloneAppMode() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function playAppSplashAnimation(durationMs = 950) {
  const splash = document.getElementById("appSplashScreen");
  if (!splash) return;

  splash.classList.remove("is-hidden");
  clearTimeout(window.__splashHideTimer);
  window.__splashHideTimer = setTimeout(() => {
    splash.classList.add("is-hidden");
  }, durationMs);
}

document.addEventListener("DOMContentLoaded", () => {
  const splashDelay = isStandaloneAppMode() ? 1100 : 750;
  playAppSplashAnimation(splashDelay);
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && isStandaloneAppMode()) {
    playAppSplashAnimation(650);
  }
});