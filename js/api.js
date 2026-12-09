const ApiService = {
  getLocalDB() {
    const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY);
    if (raw) {
      try {
        return this.normalizeDB(JSON.parse(raw));
      } catch (e) {
        console.warn("Gagal parse localStorage, menggunakan data awal.");
      }
    }
    const fresh = this.normalizeDB(INITIAL_DB);
    localStorage.setItem(APP_CONFIG.STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  },

  setLocalDB(dbObj) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEY, JSON.stringify(dbObj));
  },

  getDistrictById(districtId) {
    const districts = Array.isArray(typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : null)
      ? PONTIANAK_DISTRICTS
      : [];
    return districts.find(d => d.id === districtId) || districts[0] || {
      id: "pontianak-kota",
      name: "Pontianak Kota",
      lat: -0.0263,
      lng: 109.3250
    };
  },

  computeSchoolCoords(districtId, markerIndex = 0) {
    const dist = this.getDistrictById(districtId);
    const idx = Number(markerIndex || 0);
    const spread = idx === 0 ? 0 : 0.0022;
    const angle = idx * 65 * (Math.PI / 180);
    const lat = Number((Number(dist.lat) + Math.sin(angle) * spread).toFixed(6));
    const lng = Number((Number(dist.lng) + Math.cos(angle) * spread).toFixed(6));
    return { lat, lng };
  },

  resolvePmiRole(roleType, customRole) {
    const type = String(roleType || "").trim();
    const custom = String(customRole || "").trim();
    if (type === "Dan Lain-Lain") {
      return custom || "Dan Lain-Lain";
    }
    return type || custom || "TSR";
  },

  normalizeAssistant(a) {
    const roleType = String(a?.roleType || (a?.pmiRole && !["TSR", "KSR"].includes(a.pmiRole) ? "Dan Lain-Lain" : (a?.pmiRole || "TSR")));
    const customRole = String(a?.customRole || (roleType === "Dan Lain-Lain" ? (a?.pmiRole || "") : ""));
    const pmiRole = this.resolvePmiRole(roleType, customRole);

    return {
      name: String(a?.name || ""),
      gender: String(a?.gender || "L"),
      phone: String(a?.phone || ""),
      roleType,
      customRole,
      pmiRole
    };
  },

  normalizeMasterSchool(ms, idx = 0) {
    const distId = String(ms?.districtId || "pontianak-kota");
    const distObj = this.getDistrictById(distId);
    const fallback = this.computeSchoolCoords(distId, idx);
    const hasLat = ms?.lat !== undefined && ms?.lat !== null && ms?.lat !== "" && !Number.isNaN(Number(ms.lat));
    const hasLng = ms?.lng !== undefined && ms?.lng !== null && ms?.lng !== "" && !Number.isNaN(Number(ms.lng));

    return {
      id: String(ms?.id || ("SCH-" + Date.now().toString().slice(-5) + "-" + idx)),
      districtId: distId,
      districtName: String(ms?.districtName || distObj.name || "Pontianak Kota"),
      schoolName: String(ms?.schoolName || "").trim(),
      address: String(ms?.address || "").trim(),
      lat: hasLat ? Number(Number(ms.lat).toFixed(6)) : fallback.lat,
      lng: hasLng ? Number(Number(ms.lng).toFixed(6)) : fallback.lng
    };
  },

  normalizeFacilitator(f) {
    let schools = Array.isArray(f.managedSchools) ? f.managedSchools : [];
    if ((!schools || schools.length === 0) && typeof f.managedSchoolsJson === "string") {
      try {
        schools = JSON.parse(f.managedSchoolsJson || "[]");
      } catch (e) {
        schools = [];
      }
    }

    const lockedYear = new Date().getFullYear();
    const normalizedSchools = schools.map((s, idx) => {
      const schoolName = String(s.schoolName || "").trim();
      const distId = String(s.districtId || "pontianak-kota");
      const distObj = this.getDistrictById(distId);
      const fallbackCoords = this.computeSchoolCoords(distId, idx);

      const hasValidLat = s.lat !== undefined && s.lat !== null && s.lat !== "" && !Number.isNaN(Number(s.lat));
      const hasValidLng = s.lng !== undefined && s.lng !== null && s.lng !== "" && !Number.isNaN(Number(s.lng));

      const lat = hasValidLat ? Number(Number(s.lat).toFixed(6)) : fallbackCoords.lat;
      const lng = hasValidLng ? Number(Number(s.lng).toFixed(6)) : fallbackCoords.lng;
      const mapsUrl = String(s.mapsUrl || `https://www.google.com/maps?q=${lat},${lng}`).trim();
      const socialUrl = String(s.schoolSocialUrl || "").trim();

      const assistants = Array.isArray(s.assistants)
        ? s.assistants.map(a => this.normalizeAssistant(a))
        : [];

      return {
        districtId: distId,
        districtName: String(s.districtName || distObj.name || "Pontianak Kota"),
        schoolName,
        schoolAddress: String(s.schoolAddress || "").trim(),
        schoolEmail: String(s.schoolEmail || "").trim(),
        schoolSocialUrl: socialUrl,
        advisorName: String(s.advisorName || "").trim(),
        advisorPhone: String(s.advisorPhone || "").trim(),
        mapsUrl,
        lat,
        lng,
        maleMembers: Number(s.maleMembers || 0),
        femaleMembers: Number(s.femaleMembers || 0),
        dataYear: Number(s.dataYear || lockedYear),
        assistantCount: Number(s.assistantCount || assistants.length || 0),
        assistants
      };
    });

    const roleType = String(f.roleType || (f.pmiRole && !["TSR", "KSR"].includes(f.pmiRole) ? "Dan Lain-Lain" : (f.pmiRole || "TSR")));
    const customRole = String(f.customRole || (roleType === "Dan Lain-Lain" ? (f.pmiRole || "") : ""));
    const pmiRole = this.resolvePmiRole(roleType, customRole);

    return {
      id: String(f.id || ""),
      name: String(f.name || ""),
      email: String(f.email || ""),
      password: String(f.password || ""),
      gender: String(f.gender || "L"),
      phone: String(f.phone || ""),
      roleType,
      customRole,
      pmiRole,
      photo: String(
        f.photo ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(f.name || "Fasil")}&background=e11d48&color=fff&size=200`
      ),
      status: String(f.status || "pending"),
      managedSchools: normalizedSchools
    };
  },

  normalizeDB(rawData) {
    const facilitators = Array.isArray(rawData?.facilitators)
      ? rawData.facilitators.map(f => this.normalizeFacilitator(f))
      : [];

    const books = Array.isArray(rawData?.books)
      ? rawData.books.map(b => ({
          id: String(b.id || ""),
          title: String(b.title || ""),
          category: String(b.category || "Materi Pokok"),
          level: String(b.level || "Semua Tingkatan"),
          url: String(b.url || "#")
        }))
      : [];

    const masterSchools = Array.isArray(rawData?.masterSchools)
      ? rawData.masterSchools.map((ms, idx) => this.normalizeMasterSchool(ms, idx))
      : [];

    return { facilitators, books, masterSchools };
  },

  async fetchDatabase() {
    const localData = this.getLocalDB();
    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { db: localData, mode: "local" };
    }

    try {
      const response = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "GET",
        cache: "no-store"
      });
      const result = await response.json();
      if (result && result.ok && result.data) {
        const normalized = this.normalizeDB(result.data);
        this.setLocalDB(normalized);
        return { db: normalized, mode: "cloud" };
      }
      throw new Error(result.error || "Respons GAS tidak valid");
    } catch (err) {
      console.error("Fallback ke cache lokal:", err);
      return { db: localData, mode: "offline-fallback" };
    }
  },

  async saveMasterSchool(schoolObj, currentDb) {
    const normalized = this.normalizeMasterSchool(schoolObj, currentDb.masterSchools?.length || 0);
    if (!Array.isArray(currentDb.masterSchools)) currentDb.masterSchools = [];

    const idx = currentDb.masterSchools.findIndex(s => s.id === normalized.id);
    if (idx !== -1) {
      currentDb.masterSchools[idx] = normalized;
    } else {
      currentDb.masterSchools.push(normalized);
    }
    this.setLocalDB(currentDb);

    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local", school: normalized };
    }

    try {
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "saveMasterSchool",
          school: normalized
        })
      });
      const json = await res.json();
      return { ok: Boolean(json.ok), mode: "cloud", school: normalized };
    } catch (err) {
      return { ok: false, mode: "offline-fallback", school: normalized, error: err.message };
    }
  },

  async deleteMasterSchool(schoolId, currentDb) {
    currentDb.masterSchools = (currentDb.masterSchools || []).filter(s => s.id !== schoolId);
    this.setLocalDB(currentDb);

    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local" };
    }

    try {
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "deleteMasterSchool",
          id: schoolId
        })
      });
      const json = await res.json();
      return { ok: Boolean(json.ok), mode: "cloud" };
    } catch (err) {
      return { ok: false, mode: "offline-fallback", error: err.message };
    }
  },

  async saveFacilitator(fasilObj, currentDb, isNew = false) {
    const normalized = this.normalizeFacilitator(fasilObj);
    const idx = currentDb.facilitators.findIndex(f => f.id === normalized.id);
    if (idx !== -1) {
      currentDb.facilitators[idx] = normalized;
    } else {
      currentDb.facilitators.push(normalized);
    }
    this.setLocalDB(currentDb);

    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local", facilitator: normalized };
    }

    try {
      const payloadFasil = {
        ...normalized,
        managedSchoolsJson: JSON.stringify(normalized.managedSchools)
      };
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: isNew ? "registerFacilitator" : "updateFacilitator",
          facilitator: payloadFasil
        })
      });
      const json = await res.json();
      return { ok: Boolean(json.ok), mode: "cloud", facilitator: normalized };
    } catch (err) {
      return { ok: false, mode: "offline-fallback", facilitator: normalized, error: err.message };
    }
  },

  async saveBook(bookObj, currentDb) {
    const cleanBook = {
      id: String(bookObj.id || ("BK-" + Date.now().toString().slice(-4))),
      title: String(bookObj.title || ""),
      category: String(bookObj.category || "Materi Pokok"),
      level: String(bookObj.level || "Semua Tingkatan"),
      url: String(bookObj.url || "#")
    };

    const idx = currentDb.books.findIndex(b => b.id === cleanBook.id);
    if (idx !== -1) {
      currentDb.books[idx] = cleanBook;
    } else {
      currentDb.books.push(cleanBook);
    }
    this.setLocalDB(currentDb);

    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local", book: cleanBook };
    }

    try {
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "saveBook",
          book: cleanBook
        })
      });
      const json = await res.json();
      return { ok: Boolean(json.ok), mode: "cloud", book: cleanBook };
    } catch (err) {
      return { ok: false, mode: "offline-fallback", book: cleanBook, error: err.message };
    }
  },

  async deleteBook(bookId, currentDb) {
    currentDb.books = currentDb.books.filter(b => b.id !== bookId);
    this.setLocalDB(currentDb);

    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local" };
    }

    try {
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "deleteBook",
          id: bookId
        })
      });
      const json = await res.json();
      return { ok: Boolean(json.ok), mode: "cloud" };
    } catch (err) {
      return { ok: false, mode: "offline-fallback", error: err.message };
    }
  },

  async syncAllToCloud(dbObj) {
    const normalized = this.normalizeDB(dbObj);
    this.setLocalDB(normalized);

    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local" };
    }

    try {
      const payloadDb = {
        ...normalized,
        facilitators: normalized.facilitators.map(f => ({
          ...f,
          managedSchoolsJson: JSON.stringify(f.managedSchools)
        }))
      };
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "syncAll",
          db: payloadDb
        })
      });
      const json = await res.json();
      return { ok: Boolean(json.ok), mode: "cloud" };
    } catch (err) {
      return { ok: false, mode: "offline-fallback", error: err.message };
    }
  }
};