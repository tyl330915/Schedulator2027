let currentStore;
let currStore;
let autoBackupTimer = null;

//Point the whole app at one semester/department: the in-memory globals, the navbar label
//and the storeReady event all stay in lock-step with `name`.
async function openCurrentStore(name) {
    currStore = name;
    currentStore = openSemesterStore(name);

    let semesterEl = document.getElementById('currentSemester');
    if (semesterEl) {
        semesterEl.textContent = name || "";
    }

    document.dispatchEvent(new CustomEvent("storeReady", { detail: { name: name } }));

    //Rolling auto-backups: at most one snapshot every 30 minutes, per semester store.
    //Checked on every page open, and again on a timer so a tab left open all day still
    //snapshots. Fire-and-forget so a slow snapshot never delays the page.
    if (typeof scheduleAutoBackup === "function") {
        scheduleAutoBackup(currentStore, name).catch(function(err) {
            console.log("Auto-backup skipped:", err);
        });
        if (!autoBackupTimer) {
            autoBackupTimer = setInterval(function() {
                if (currentStore && currStore) {
                    scheduleAutoBackup(currentStore, currStore).catch(function(err) {
                        console.log("Auto-backup skipped:", err);
                    });
                }
            }, AUTO_BACKUP_INTERVAL_MS);
        }
    }

    return currentStore;
}

async function setCurrentStore() {
    currStore = await localforage.getItem('currentStore');
    console.log("value: " + currStore);

    if (currStore) {
        console.log("Saved Store Name exists: " + currStore);
        let store = await openCurrentStore(currStore);
        let keys = await store.keys();
        console.log("saved store keys: " + keys);
        return store;
    }

    currentStore = undefined;
    let semesterEl = document.getElementById('currentSemester');
    if (semesterEl) {
        semesterEl.textContent = "";
    }
    return undefined;
}

//Switch the app to a different department/semester AND remember the choice, so every page
//(each of which resolves its store from the saved `currentStore` key) keeps showing the
//department the user picked instead of the one they came from.
async function switchCurrentStore(name) {
    await localforage.setItem('currentStore', name);
    return openCurrentStore(name);
}

setCurrentStore();