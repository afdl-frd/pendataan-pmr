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
    const baseInitial = typeof INITIAL_DB !== "undefined" ? INITIAL_DB : { facilitators: [], books: [], masterSchools: [] };
    const fresh = this.normalizeDB(baseInitial);
    localStorage.setItem(APP_CONFIG.STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  },

  setLocalDB(dbObj) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEY, JSON.stringify(dbObj));
  },

  saveLocalDB(dbObj) {
    this.setLocalDB(dbObj);
  },

  getDistrictById(districtId) {
    const districts = Array.isArray(typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : null)
      ? PONTIANAK_DISTRICTS
      : [];
    return districts.find(d => d.id === districtId) || districts[0] || {
      id: "pontianak-kota",
      name: "Pontianak Kota",
      lat: -0.0263,
      lng: 109.3250,
      color: "#e11d48"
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
    const addr = String(ms?.address || ms?.schoolAddress || "").trim();

    return {
      id: String(ms?.id || ("SCH-" + Date.now().toString().slice(-5) + "-" + idx)),
      districtId: distId,
      districtName: String(ms?.districtName || distObj.name || "Pontianak Kota"),
      schoolName: String(ms?.schoolName || "").trim(),
      address: addr,
      schoolAddress: addr,
      lat: hasLat ? Number(Number(ms.lat).toFixed(6)) : fallback.lat,
      lng: hasLng ? Number(Number(ms.lng).toFixed(6)) : fallback.lng
    };
  },

  normalizeYearConfig(cfg) {
    const fallbackYear = new Date().getFullYear();
    const activeYear = Number(cfg?.activeYear || cfg?.openedYear || cfg?.lockedYear || fallbackYear);
    return {
      activeYear,
      openedYear: activeYear,
      lockedYear: activeYear,
      status: cfg?.status === "closed" ? "closed" : "open"
    };
  },

  normalizeFacilitator(f, lockedYearDefault = null) {
    let schools = Array.isArray(f?.managedSchools) ? f.managedSchools : [];
    if ((!schools || schools.length === 0) && typeof f?.managedSchoolsJson === "string") {
      try {
        schools = JSON.parse(f.managedSchoolsJson || "[]");
      } catch (e) {
        schools = [];
      }
    }

    const activeYear = Number(lockedYearDefault || new Date().getFullYear());
    const normalizedSchools = schools.map((s, idx) => {
      const schoolName = String(s?.schoolName || "").trim();
      const distId = String(s?.districtId || "pontianak-kota");
      const distObj = this.getDistrictById(distId);
      const fallbackCoords = this.computeSchoolCoords(distId, idx);

      const hasValidLat = s?.lat !== undefined && s?.lat !== null && s?.lat !== "" && !Number.isNaN(Number(s.lat));
      const hasValidLng = s?.lng !== undefined && s?.lng !== null && s?.lng !== "" && !Number.isNaN(Number(s.lng));

      const lat = hasValidLat ? Number(Number(s.lat).toFixed(6)) : fallbackCoords.lat;
      const lng = hasValidLng ? Number(Number(s.lng).toFixed(6)) : fallbackCoords.lng;
      const mapsUrl = String(s?.mapsUrl || `https://www.google.com/maps?q=${lat},${lng}`).trim();
      const socialUrl = String(s?.schoolSocialUrl || "").trim();
      const addr = String(s?.schoolAddress || s?.address || "").trim();
      const leaderName = String(s?.leaderName || s?.chairmanName || s?.ketuaName || "").trim().toUpperCase();

      const assistants = Array.isArray(s?.assistants)
        ? s.assistants.map(a => this.normalizeAssistant(a))
        : [];

      const male = Number(s?.maleMembers || 0);
      const female = Number(s?.femaleMembers || 0);
      const yearVal = Number(s?.dataYear || activeYear);

      let history = Array.isArray(s?.history) ? s.history.slice() : [];
      const hasCurrentYear = history.some(h => Number(h.year) === yearVal);
      if (!hasCurrentYear && schoolName) {
        history.push({
          year: yearVal,
          maleMembers: male,
          femaleMembers: female,
          facilitatorName: String(f?.name || "")
        });
      }

      return {
        districtId: distId,
        districtName: String(s?.districtName || distObj.name || "Pontianak Kota"),
        schoolName,
        address: addr,
        schoolAddress: addr,
        schoolEmail: String(s?.schoolEmail || "").trim(),
        schoolSocialUrl: socialUrl,
        leaderName,
        advisorName: String(s?.advisorName || "").trim(),
        advisorPhone: String(s?.advisorPhone || "").trim(),
        mapsUrl,
        lat,
        lng,
        maleMembers: male,
        femaleMembers: female,
        dataYear: yearVal,
        assistantCount: Number(s?.assistantCount || assistants.length || 0),
        assistants,
        history
      };
    });

    const roleType = String(f?.roleType || (f?.pmiRole && !["TSR", "KSR"].includes(f.pmiRole) ? "Dan Lain-Lain" : (f?.pmiRole || "TSR")));
    const customRole = String(f?.customRole || (roleType === "Dan Lain-Lain" ? (f?.pmiRole || "") : ""));
    const pmiRole = this.resolvePmiRole(roleType, customRole);

    return {
      id: String(f?.id || ""),
      name: String(f?.name || ""),
      email: String(f?.email || ""),
      password: String(f?.password || ""),
      gender: String(f?.gender || "L"),
      phone: String(f?.phone || ""),
      roleType,
      customRole,
      pmiRole,
      photo: String(
        f?.photo ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(f?.name || "Fasil")}&background=e11d48&color=fff&size=200`
      ),
      status: String(f?.status || "pending"),
      managedSchools: normalizedSchools
    };
  },

  normalizeDB(rawData) {
    const yearConfig = this.normalizeYearConfig(rawData?.yearConfig || rawData?.settings?.yearConfig);

    const facilitators = Array.isArray(rawData?.facilitators)
      ? rawData.facilitators.map(f => this.normalizeFacilitator(f, yearConfig.activeYear))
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

    return {
      facilitators,
      books,
      masterSchools,
      yearConfig,
      settings: { yearConfig }
    };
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
      const cloudPayload = result?.db || result?.data || null;

      if (result && result.ok && cloudPayload) {
        const normalized = this.normalizeDB(cloudPayload);
        this.setLocalDB(normalized);
        return { db: normalized, mode: "cloud" };
      }
      throw new Error(result?.error || "Respons GAS tidak valid");
    } catch (err) {
      console.error("Gagal ambil data cloud, pakai cache lokal:", err);
      return { db: localData, mode: "offline-fallback" };
    }
  },

  async postAction(payload, currentDb) {
    if (!APP_CONFIG.GAS_URL || !APP_CONFIG.GAS_URL.trim()) {
      return { ok: true, mode: "local", db: currentDb };
    }

    try {
      const res = await fetch(APP_CONFIG.GAS_URL.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json && json.ok) {
        const nextDb = json.db ? this.normalizeDB(json.db) : this.normalizeDB(currentDb);
        this.setLocalDB(nextDb);
        return {
          ok: true,
          mode: "cloud",
          db: nextDb,
          facilitator: json.facilitator ? this.normalizeFacilitator(json.facilitator, nextDb.yearConfig.activeYear) : null,
          yearConfig: json.yearConfig || nextDb.yearConfig
        };
      }
      throw new Error(json?.error || "Aksi gagal di server");
    } catch (err) {
      console.error("Gagal kirim ke GAS:", err);
      return { ok: false, mode: "offline-fallback", db: currentDb, error: err.message };
    }
  },

  async saveYearConfig(yearCfg, currentDb) {
    const normCfg = this.normalizeYearConfig(yearCfg);
    currentDb.yearConfig = normCfg;
    currentDb.settings = Object.assign({}, currentDb.settings || {}, { yearConfig: normCfg });
    this.setLocalDB(currentDb);

    return await this.postAction({
      action: "saveYearConfig",
      yearConfig: normCfg
    }, currentDb);
  },

  async saveMasterSchool(schoolObj, currentDb) {
    const normalized = this.normalizeMasterSchool(schoolObj, currentDb.masterSchools?.length || 0);
    if (!Array.isArray(currentDb.masterSchools)) currentDb.masterSchools = [];

    const idx = currentDb.masterSchools.findIndex(s => s.id === normalized.id);
    if (idx !== -1) currentDb.masterSchools[idx] = normalized;
    else currentDb.masterSchools.push(normalized);
    this.setLocalDB(currentDb);

    return await this.postAction({
      action: "saveMasterSchool",
      masterSchool: normalized
    }, currentDb);
  },

  async deleteMasterSchool(schoolId, currentDb) {
    currentDb.masterSchools = (currentDb.masterSchools || []).filter(s => s.id !== schoolId);
    this.setLocalDB(currentDb);

    return await this.postAction({
      action: "deleteMasterSchool",
      id: schoolId
    }, currentDb);
  },

  async saveFacilitator(fasilObj, currentDb, isNew = false) {
    const activeYear = currentDb?.yearConfig?.activeYear || new Date().getFullYear();
    const normalized = this.normalizeFacilitator(fasilObj, activeYear);
    if (!Array.isArray(currentDb.facilitators)) currentDb.facilitators = [];

    const idx = currentDb.facilitators.findIndex(f => f.id === normalized.id);
    if (idx !== -1) currentDb.facilitators[idx] = normalized;
    else currentDb.facilitators.push(normalized);
    this.setLocalDB(currentDb);

    const payloadFasil = {
      ...normalized,
      managedSchoolsJson: JSON.stringify(normalized.managedSchools)
    };

    const res = await this.postAction({
      action: "saveFacilitator",
      isNew: Boolean(isNew),
      facilitator: payloadFasil
    }, currentDb);

    return Object.assign({}, res, { facilitator: res.facilitator || normalized });
  },

  async deleteFacilitator(fasilId, currentDb) {
    currentDb.facilitators = (currentDb.facilitators || []).filter(f => f.id !== fasilId);
    this.setLocalDB(currentDb);

    return await this.postAction({
      action: "deleteFacilitator",
      id: fasilId
    }, currentDb);
  },

  async saveBook(bookObj, currentDb) {
    const cleanBook = {
      id: String(bookObj.id || ("BK-" + Date.now().toString().slice(-4))),
      title: String(bookObj.title || ""),
      category: String(bookObj.category || "Materi Pokok"),
      level: String(bookObj.level || "Semua Tingkatan"),
      url: String(bookObj.url || "#")
    };

    if (!Array.isArray(currentDb.books)) currentDb.books = [];
    const idx = currentDb.books.findIndex(b => b.id === cleanBook.id);
    if (idx !== -1) currentDb.books[idx] = cleanBook;
    else currentDb.books.push(cleanBook);
    this.setLocalDB(currentDb);

    return await this.postAction({
      action: "addBook",
      book: cleanBook
    }, currentDb);
  },

  async addBook(bookObj, currentDb) {
    return await this.saveBook(bookObj, currentDb);
  },

  async deleteBook(bookId, currentDb) {
    currentDb.books = (currentDb.books || []).filter(b => b.id !== bookId);
    this.setLocalDB(currentDb);

    return await this.postAction({
      action: "deleteBook",
      id: bookId
    }, currentDb);
  }
};