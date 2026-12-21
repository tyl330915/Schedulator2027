//SINGLE STORAGE LAYER. Every read/write of semester data, app settings and local
//preferences goes through this file. Today it is backed by localforage (IndexedDB) and
//localStorage; the Cloudflare migration replaces the internals with fetch() calls only here.
//Loaded immediately after localforage.js, before schema.js / theme.js / currentStorage.js.

const storage = (function () {
    const KNOWN_STORES_KEY = 'schedulator:knownStores';
    const DEFAULT_STORE_DB = 'localforage';
    let activeStore = null;

    function hasLocalStorage() {
        return typeof localStorage !== 'undefined' && localStorage;
    }

    function getLocal(key) {
        try {
            if (!hasLocalStorage()) {
                return null;
            }
            return localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    function setLocal(key, value) {
        try {
            if (!hasLocalStorage()) {
                return;
            }
            if (value === null || value === undefined) {
                localStorage.removeItem(key);
            } else {
                localStorage.setItem(key, value);
            }
        } catch (e) { /* private mode etc. */ }
    }

    function rememberStoreName(name) {
        if (!name || typeof name !== 'string') {
            return;
        }
        let names = rememberedStoreNames();
        if (names.indexOf(name) === -1) {
            names.push(name);
            setLocal(KNOWN_STORES_KEY, JSON.stringify(names));
        }
    }

    function rememberedStoreNames() {
        try {
            let raw = getLocal(KNOWN_STORES_KEY);
            let names = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(names)) {
                return [];
            }
            return names.filter(function (n) { return typeof n === 'string' && n; });
        } catch (e) {
            return [];
        }
    }

    //App-wide settings (e.g. currentStore) live in localforage's default instance/database.
    async function getSetting(key) {
        if (typeof localforage === 'undefined' || !localforage) {
            return null;
        }
        return localforage.getItem(key);
    }

    async function setSetting(key, value) {
        if (typeof localforage === 'undefined' || !localforage) {
            return undefined;
        }
        return localforage.setItem(key, value);
    }

    async function getSettingKeys() {
        if (typeof localforage === 'undefined' || !localforage) {
            return [];
        }
        return localforage.keys();
    }

    //THE ONE STORE ACCESSOR. Returns a localforage instance whose getItem/setItem keep an
    //in-memory cache (normalized once on first read) and write straight through to storage.
    function openSemesterStore(name, normalize) {
        const instance = localforage.createInstance({ name: name });
        const cache = {};
        const normalizer = typeof normalize === 'function'
            ? normalize
            : function (key, value) { return value; };
        rememberStoreName(name);

        //localforage OVERWRITES an instance's getItem/setItem with the raw driver methods the moment
        //the driver finishes initialising (setDriver -> extendSelfWithDriver -> _extend). That would
        //silently discard the normalising wrappers below, leaving getItem to return the raw value
        //(e.g. null for a missing key instead of []). So install the wrappers only once the driver is
        //ready, capturing the raw methods at that point. Before then localforage's own method stubs
        //queue every call and route it through these wrappers as soon as the driver is ready anyway.
        instance.ready().then(function () {
            const rawGet = instance.getItem.bind(instance);
            const rawSet = instance.setItem.bind(instance);

            instance.getItem = function (key, cb) {
                const read = function (resolve, reject) {
                    try {
                        if (cache.hasOwnProperty(key)) {
                            resolve(cache[key]);
                        } else {
                            rawGet(key).then(function (value) {
                                cache[key] = normalizer(key, value);
                                resolve(cache[key]);
                            }).catch(reject);
                        }
                    } catch (e) {
                        reject(e);
                    }
                };
                if (cb) {
                    try {
                        read(
                            function (value) { cb(null, value); },
                            function (err) {
                                if (err) console.log(err);
                                cb(err);
                            }
                        );
                    } catch (e) {
                        console.log(e);
                        cb(e);
                    }
                } else {
                    return new Promise(read);
                }
            };

            instance.setItem = function (key, value, cb) {
                const flush = function () {
                    cache[key] = normalizer(key, value);
                    return rawSet(key, cache[key]);
                };
                if (cb) {
                    flush().then(
                        function (saved) { cb(null, saved); },
                        function (err) {
                            console.log(err);
                            cb(err);
                        }
                    );
                } else {
                    return flush();
                }
            };
        });

        instance.clearCache = function (key) {
            if (key) {
                delete cache[key];
            } else {
                for (var k in cache) { delete cache[k]; }
            }
        };

        //Preferred names for the same operations; Phase 3 swaps these internals to fetch().
        instance.load = function (key) { return instance.getItem(key); };
        instance.save = function (key, data) { return instance.setItem(key, data); };
        instance.remove = function (key) {
            instance.clearCache(key);
            return instance.removeItem(key);
        };

        return instance;
    }

    function activate(store) {
        activeStore = store || null;
    }

    function requireActiveStore() {
        if (!activeStore) {
            throw new Error('No active semester store');
        }
        return activeStore;
    }

    async function load(key) {
        return requireActiveStore().getItem(key);
    }

    async function save(key, data) {
        return requireActiveStore().setItem(key, data);
    }

    async function remove(key) {
        const store = requireActiveStore();
        if (typeof store.clearCache === 'function') {
            store.clearCache(key);
        }
        return store.removeItem(key);
    }

    async function keys() {
        return requireActiveStore().keys();
    }

    //All known semester stores: registry + saved currentStore + indexedDB.databases() where supported.
    async function listStoreNames() {
        let names = [];
        function add(n) {
            if (typeof n === 'string' && n && n !== DEFAULT_STORE_DB && names.indexOf(n) === -1) {
                names.push(n);
            }
        }
        rememberedStoreNames().forEach(add);
        try {
            let current = await getSetting('currentStore');
            if (current) {
                add(current);
            }
        } catch (e) { /* ignore */ }
        try {
            if (typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.databases === 'function') {
                let dbs = await indexedDB.databases();
                (dbs || []).forEach(function (db) {
                    if (db && db.name) {
                        add(db.name);
                    }
                });
            }
        } catch (e) { /* ignore */ }
        return names;
    }

    function canRawRead() {
        return typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.open === 'function';
    }

    //Read only the application keys of one existing IndexedDB database, without creating or
    //upgrading it (so stranger databases on the origin are never touched). Resolves to a record
    //containing at least one app key, or null.
    function rawReadAppKeys(name, appKeys) {
        return new Promise(function (resolve) {
            let settled = false;
            function finish(value) {
                if (!settled) {
                    settled = true;
                    resolve(value);
                }
            }
            let req;
            try {
                req = indexedDB.open(name);
            } catch (e) {
                finish(null);
                return;
            }
            req.onupgradeneeded = function () {
                try { req.transaction.abort(); } catch (e) { /* ignore */ }
                finish(null);
            };
            req.onerror = function () { finish(null); };
            req.onsuccess = function () {
                let db = req.result;
                try {
                    if (!db.objectStoreNames.contains('keyvaluepairs')) {
                        db.close();
                        finish(null);
                        return;
                    }
                    let tx = db.transaction('keyvaluepairs', 'readonly');
                    let store = tx.objectStore('keyvaluepairs');
                    let keysReq = store.getAllKeys();
                    let valsReq = store.getAll();
                    tx.oncomplete = function () {
                        try { db.close(); } catch (e) { /* ignore */ }
                        let keys = keysReq.result || [];
                        let vals = valsReq.result || [];
                        let rec = {};
                        let hasApp = false;
                        for (let i = 0; i < keys.length; i++) {
                            if (appKeys.indexOf(keys[i]) !== -1) {
                                rec[keys[i]] = vals[i];
                                hasApp = true;
                            }
                        }
                        finish(hasApp ? rec : null);
                    };
                    tx.onerror = function () {
                        try { db.close(); } catch (e) { /* ignore */ }
                        finish(null);
                    };
                } catch (e) {
                    try { db.close(); } catch (e2) { /* ignore */ }
                    finish(null);
                }
            };
        });
    }

    //Build the collated "all departments" payload (compatible with collatedImportPlan in schema.js).
    //Only the four Schema.keys are included per store; internal keys (_autobackup*, migration flags)
    //are stripped. Stores without any application key are skipped.
    async function exportAll() {
        const appKeys = (typeof Schema !== 'undefined' && Schema && Array.isArray(Schema.keys)) ? Schema.keys : [];
        const names = await listStoreNames();
        const stores = {};
        const useRaw = canRawRead();
        for (let i = 0; i < names.length; i++) {
            let name = names[i];
            try {
                let rec = null;
                if (useRaw) {
                    rec = await rawReadAppKeys(name, appKeys);
                } else {
                    let store = openSemesterStore(name);
                    let storeKeys = await store.keys();
                    let candidate = {};
                    let hasAppKey = false;
                    for (let j = 0; j < appKeys.length; j++) {
                        let key = appKeys[j];
                        if (storeKeys && storeKeys.indexOf(key) !== -1) {
                            candidate[key] = await store.getItem(key);
                            hasAppKey = true;
                        }
                    }
                    if (hasAppKey) {
                        rec = candidate;
                    }
                }
                if (rec) {
                    stores[name] = rec;
                }
            } catch (e) {
                console.log('Skipping store "' + name + '" during export:', e);
            }
        }
        let settings = {};
        try {
            let current = await getSetting('currentStore');
            if (current) {
                settings.currentStore = current;
            }
        } catch (e) { /* ignore */ }
        let theme = getLocal('schedulator-theme');
        if (theme) {
            settings.theme = theme;
        }
        return {
            _type: 'schedulator-collated',
            _timestamp: new Date().toISOString(),
            stores: stores,
            _settings: settings
        };
    }

    return {
        openSemesterStore: openSemesterStore,
        activate: activate,
        load: load,
        save: save,
        remove: remove,
        keys: keys,
        getSetting: getSetting,
        setSetting: setSetting,
        getSettingKeys: getSettingKeys,
        getLocal: getLocal,
        setLocal: setLocal,
        rememberStoreName: rememberStoreName,
        listStoreNames: listStoreNames,
        exportAll: exportAll
    };
})();
