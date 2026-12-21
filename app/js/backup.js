//Backup and restore functions.
//This file is also loaded by spreadsheet.html (for tableToCSV), which has none of the backup
//modal elements. Wire each handler only when its element exists, otherwise the top-level
//script throws and its remaining setup never runs on those pages.

var csvModal = document.getElementById("uploadSSModal");
var csvModalButton = document.getElementById("loadSpreadsheetButton");
var loadSS = document.getElementById("loadSSButton");
var restoreModal = document.getElementById("restoreBackupModal");

if (csvModalButton) {
    csvModalButton.onclick = function(event) {
        event.preventDefault();
        csvModal.style.display = "block";
    }
}

if (loadSS) {
    loadSS.onclick = function() {
        loadSpreadsheet();
    }
}


/////CSV EXPORTS

//RFC 4180 cell escaping: quote a field when it contains a comma, double-quote or newline,
//and double any embedded quotes. Without this, a course title/division containing a comma or
//newline split into extra columns and corrupted the exported CSV (the parallel fac2CSV path
//correctly uses Papa.unparse, but this hand-joined objects).
function escapeCSVField(value) {
    var s = (value === null || value === undefined) ? "" : String(value);
    if (s.indexOf(",") > -1 || s.indexOf('"') > -1 || s.indexOf("\n") > -1 || s.indexOf("\r") > -1) {
        return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
}

function downloadObjectAsCSV(obj, filename) {
    if (!obj || obj.length === 0) {
        console.log('No data to convert to CSV');
        return;
    }
    var csv = Object.keys(obj[0]).map(escapeCSVField).join(',') + '\n'; // header
    csv += obj.map(function(row) {
        return Object.values(row).map(escapeCSVField).join(',');
    }).join('\n'); // data
    // Create a downloadable link
    var link = document.createElement('a');
    link.download = filename;
    link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

function flattenData(data) {
    var result = [];

    // Check if data is defined and is an array
    if (data && Array.isArray(data)) {
        data.forEach(function(datum) {

                result.push({
                    firstName: datum.firstName,
                    lastName: datum.lastName,
                    status: datum.status,
                    email: datum.email,
                    available: datum.available,
                });
            }
            // });
            // }
        );
        return result;

    };
};


function downloadCSV(csv, filename) {
    var csvFile;
    var downloadLink;

    // CSV file
    csvFile = new Blob([csv], { type: "text/csv" });

    // Download link
    downloadLink = document.createElement("a");

    // File name
    downloadLink.download = filename;

    // Create a link to the file
    downloadLink.href = window.URL.createObjectURL(csvFile);

    // Hide download link
    downloadLink.style.display = "none";

    // Add the link to DOM
    document.body.appendChild(downloadLink);

    // Click download link
    downloadLink.click();
}

function fac2CSV() {
    let flattenedData;
    currentStore.getItem("faculty", function(err, fac) {
        console.log(currStore);
        console.table(fac);
        flattenedData = flattenData(fac);

        if (flattenedData.length > 0) {
            var csv = Papa.unparse(flattenedData);
            downloadCSV(csv, `${currStore}` + ' faculty.csv');
        } else {
            console.log('No data to convert to CSV');
        }
    })

};


function courses2CSV() {
    currentStore.getItem("courses", function(err, crses) {
        downloadObjectAsCSV(crses, `${currStore}` + " courses.csv");
    })
};


function tableToCSV(tableName, name, filename) {
    currentStore.getItem('semesterData', function(err, semData) {
        console.log("semData: ", semData);
        //Get today's date
        let semTitle;
        let date = new Date();
        let formattedDate = (date.getMonth() + 1) + '.' + date.getDate() + '.' + date.getFullYear() + ' ' + date.getHours() + date.getMinutes();
        console.log(formattedDate);

        storage.getSetting('currentStore').then(function(savedStore, err) {
            console.log("value: " + savedStore);
            if (err) {
                console.log('Error: ' + err);
            }
            //let semTitle = semData.semYear.dept + " " + semData.semYear.year + " " + semData.semYear.semester + "-" + formattedDate;
            semTitle = savedStore.split(' ')[0] + " " + savedStore.split(' ')[1] + " " + savedStore.split(' ')[2] + " Schedule" + "-" + formattedDate;



            const table = document.getElementById(tableName);
            var data = [];
            var rows = table.rows;

            for (var i = 0; i < rows.length; i++) {
                var row = [],
                    cols = rows[i].cells;

                for (var j = 0; j < cols.length; j++)
                    row.push(cols[j].innerText);

                data.push(row);
            }

            // Create CSV string using Papa.unparse()
            var csv_string = Papa.unparse(data);

            // Create a downloadable link
            var link = document.createElement('a');
            link.download = semTitle + '.csv';
            link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv_string);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            console.log("Downloaded " + semTitle + ".csv");
        });
    });
}


/////AUTO-BACKUPS (snapshot helpers live in schema.js)

async function backupStoreName() {
    try {
        return await storage.getSetting('currentStore');
    } catch (err) {
        return currStore;
    }
}

async function backupStore() {
    let name = await backupStoreName();
    if (!name) {
        return null;
    }
    //Reuse the page's instance when it is already pointed at the saved store, otherwise open one.
    if (currentStore && currStore === name) {
        return { name: name, store: currentStore };
    }
    return { name: name, store: openSemesterStore(name) };
}

function clearElement(el) {
    while (el.firstChild) {
        el.removeChild(el.firstChild);
    }
}

//Placeholder shown when there is nothing in the list. The one for "no auto-backups yet" also
//carries a Restore button, since that is the only way left to reach the .json upload.
function backupEmptyNote(text, withRestoreButton) {
    let note = document.createElement('div');
    note.className = 'auto-backup-empty';
    note.appendChild(document.createTextNode(text));
    if (withRestoreButton) {
        let btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'button';
        btn.textContent = 'Restore From Backup';
        btn.onclick = function() {
            openRestoreDialog();
        };
        note.appendChild(btn);
    }
    return note;
}

//Row shown in the "Auto-Backups" card: the department + stamp, then Download/Restore/Delete.
function autoBackupRow(store, name, iso) {
    let row = document.createElement('div');
    row.className = 'auto-backup-row';

    let stamp = document.createElement('span');
    stamp.className = 'auto-backup-stamp';
    stamp.textContent = backupDepartment(name) + ' ' + backupStampFromIso(iso);
    row.appendChild(stamp);

    let actions = document.createElement('span');
    actions.className = 'auto-backup-actions';

    let downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'button';
    downloadBtn.textContent = 'Download .json';
    downloadBtn.onclick = function() {
        downloadBackupSnapshot(store, name, iso);
    };

    let restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'button';
    restoreBtn.textContent = 'Restore';
    restoreBtn.onclick = function() {
        openRestoreDialog(iso);
    };

    let deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'button danger-button';
    deleteBtn.textContent = 'Delete';
    deleteBtn.onclick = async function() {
        if (!confirm('Delete the backup from ' + backupStampFromIso(iso) + '?')) {
            return;
        }
        await deleteBackupSnapshot(store, iso);
    };

    actions.appendChild(downloadBtn);
    actions.appendChild(restoreBtn);
    actions.appendChild(deleteBtn);
    row.appendChild(actions);
    return row;
}

//Two renders can start at once (storeReady + the initial page-load call), so each one builds
//its rows off-screen and only the newest is allowed to paint — otherwise the list doubles up.
let autoBackupRenderToken = 0;

async function renderAutoBackups() {
    let listEl = document.getElementById('autoBackupList');
    if (!listEl) {
        return;
    }
    let token = ++autoBackupRenderToken;
    let rows = [];

    let target = await backupStore();
    if (!target) {
        rows.push(backupEmptyNote('Choose a department, semester and year on the Home page to see its auto-backups.'));
    } else {
        let list = await getAutoBackupList(target.store);
        if (list.length === 0) {
            rows.push(backupEmptyNote('No auto-backups yet for ' + target.name + ' — one is saved the next time you open a page (at most every 30 minutes). You can still restore a .json file you downloaded earlier.', true));
        } else {
            for (let i = 0; i < list.length; i++) {
                rows.push(autoBackupRow(target.store, target.name, list[i]));
            }
        }
    }

    if (token !== autoBackupRenderToken) {
        return; //a newer render is already on its way
    }
    clearElement(listEl);
    for (let i = 0; i < rows.length; i++) {
        listEl.appendChild(rows[i]);
    }
}

//"Backup All Data": snapshot now, download it as {DEPT}backup MM-DD-YY HH-MM.json.
async function backupAllData() {
    let target = await backupStore();
    if (!target) {
        showToast('Choose a department, semester and year on the Home page first.', 'error');
        return;
    }
    try {
        await backupAllDataNow(target.store, target.name);
    } catch (err) {
        console.error(err);
        showToast('Could not create the backup.', 'error');
    }
}

//"Export All Data": download EVERY department/semester store in this browser plus settings as
//one collated .json file — the same format Restore From Backup imports in a single step.
async function exportAllData() {
    try {
        let payload = await storage.exportAll();
        let count = Object.keys(payload.stores || {}).length;
        if (count === 0) {
            showToast('No department data found in this browser to export.', 'error');
            return;
        }
        let stamp = backupStampFromIso(backupIsoKey(new Date()));
        let blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        let url = URL.createObjectURL(blob);
        let link = document.createElement('a');
        link.href = url;
        link.download = 'Schedulator all departments ' + stamp + '.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function() { URL.revokeObjectURL(url); }, 0);
        showToast('Exported ' + count + ' department' + (count === 1 ? '' : 's') + ' to one file.', 'success');
    } catch (err) {
        console.error(err);
        showToast('Could not export all data.', 'error');
    }
}


/////RESTORE FROM BACKUP

function closeRestoreDialog() {
    if (restoreModal) {
        restoreModal.style.display = 'none';
    }
}

let restoreListRenderToken = 0;

async function renderRestoreList(preselectIso) {
    let listEl = document.getElementById('restoreBackupList');
    if (!listEl) {
        return;
    }
    let token = ++restoreListRenderToken;
    let rows = [];

    let target = await backupStore();
    if (!target) {
        rows.push(backupEmptyNote('Choose a department, semester and year on the Home page first.'));
    } else {
        let list = await getAutoBackupList(target.store);
        if (list.length === 0) {
            rows.push(backupEmptyNote('No saved auto-backups for ' + target.name + ' yet. Upload a .json file instead.'));
        } else {
            for (let i = 0; i < list.length; i++) {
                let iso = list[i];
                let label = document.createElement('label');
                let radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = 'restoreSnapshot';
                radio.value = iso;
                radio.checked = preselectIso ? (iso === preselectIso) : (i === 0);
                label.appendChild(radio);
                label.appendChild(document.createTextNode(backupDepartment(target.name) + ' ' + backupStampFromIso(iso)));
                rows.push(label);
            }
        }
    }

    if (token !== restoreListRenderToken) {
        return;
    }
    clearElement(listEl);
    for (let i = 0; i < rows.length; i++) {
        listEl.appendChild(rows[i]);
    }
}

async function openRestoreDialog(preselectIso) {
    if (!restoreModal) {
        return;
    }
    let msg = document.getElementById('restoreMessage');
    if (msg) {
        msg.textContent = '';
    }
    let fileInput = document.getElementById('restoreJsonFile');
    if (fileInput) {
        fileInput.value = '';
    }
    restoreModal.style.display = 'block';
    await renderRestoreList(preselectIso);
}

function readFileText(file) {
    return new Promise(function(resolve, reject) {
        let reader = new FileReader();
        reader.onload = function(e) {
            resolve(e.target.result);
        };
        reader.onerror = function() {
            reject(reader.error);
        };
        reader.readAsText(file);
    });
}

function afterRestore(ok) {
    if (!ok) {
        return;
    }
    closeRestoreDialog();
    showToast('Backup restored.', 'success');
    setTimeout(function() {
        window.location.href = 'courses.html';
    }, 1200);
}

async function restoreSelectedBackup() {
    let msg = document.getElementById('restoreMessage');
    if (msg) {
        msg.textContent = '';
    }
    let target = await backupStore();
    if (!target) {
        if (msg) msg.textContent = 'Choose a department, semester and year on the Home page first.';
        return;
    }

    //A chosen file wins over the radio list.
    let fileInput = document.getElementById('restoreJsonFile');
    if (fileInput && fileInput.files && fileInput.files.length > 0) {
        let text;
        try {
            text = await readFileText(fileInput.files[0]);
        } catch (err) {
            if (msg) msg.textContent = 'Could not read that file.';
            return;
        }
        let parsed;
        try {
            parsed = JSON.parse(text);
        } catch (err) {
            if (msg) msg.textContent = 'That file is not a valid Schedulator backup.';
            return;
        }

        //A collated "all departments" export (from the Backup page of ANOTHER instance of
        //Schedulator — other browser/origin/computer) imports EVERY semester it contains,
        //each into its own named store. Per-store department guards do not apply here: the
        //file is an explicit whole-instance migration, and every overwrite gets a safety
        //auto-backup first (restoreCollatedBackup in schema.js).
        if (parsed && parsed._type === 'schedulator-collated') {
            let plan = collatedImportPlan(parsed);
            if (!plan.valid) {
                if (msg) msg.textContent = 'That file does not contain any Schedulator semester data.';
                return;
            }
            let lines = plan.stores.map(function (s) {
                return '  \u2022 ' + s.name + ' \u2014 ' + s.counts.faculty + ' faculty, ' +
                    s.counts.courses + ' courses, ' + s.counts.sections + ' sections';
            });
            let ok = confirm('Import ' + plan.stores.length + ' semester' + (plan.stores.length === 1 ? '' : 's') +
                ' from another instance of Schedulator?\n\n' + lines.join('\n') +
                '\n\nEach semester is written to its own store here; if a semester already exists in this browser, its current data is replaced (a safety auto-backup of it is saved first).' +
                '\n\nImport now?');
            if (!ok) {
                return;
            }
            let out = await restoreCollatedBackup(parsed);
            if (out.imported.length === 0) {
                if (msg) msg.textContent = 'Nothing could be imported from that file.';
                showToast('Import failed: no semester stores were written.', 'error');
                return;
            }
            showToast('Imported ' + out.imported.length + ' semester' + (out.imported.length === 1 ? '' : 's') +
                (out.skipped.length ? ' (' + out.skipped.length + ' skipped)' : '') + '.', 'success');
            afterRestore(true);
            return;
        }

        //Hard block across departments; a different semester of the same department is
        //allowed, but only through the warning confirmation below.
        if (backupDepartmentDiffers(parsed, target.name)) {
            blockMismatchRestore(msg, parsed, target.name);
            return;
        }
        if (!confirmRestore(parsed, target.name)) {
            return;
        }
        afterRestore(await restoreBackupSnapshot(target.store, parsed));
        return;
    }

    let selected = document.querySelector('input[name="restoreSnapshot"]:checked');
    if (!selected) {
        if (msg) msg.textContent = 'Choose a backup, or select a .json file to upload.';
        return;
    }
    let snapshot = await target.store.getItem(backupSnapshotKey(selected.value));
    if (backupDepartmentDiffers(snapshot, target.name)) {
        blockMismatchRestore(msg, snapshot, target.name);
        return;
    }
    if (!confirmRestore(snapshot, target.name)) {
        return;
    }
    afterRestore(await restoreBackupSnapshot(target.store, snapshot || selected.value));
}

//Departments are a hard boundary (cancel is the only option). A different semester of the same
//department is legitimate — e.g. loading COR Fall 2026 into COR Fall 2027 — so it asks once,
//with the warning in the prompt, and can be accepted.
function confirmRestore(snapshot, targetName) {
    if (backupStoreDiffers(snapshot, targetName)) {
        let from = snapshot && snapshot._store ? snapshot._store : 'an earlier semester';
        return confirm('WARNING: ' + backupMismatchMessage(snapshot, targetName) +
            '\n\nCourse lists can be carried between semesters of the same department, but this will replace all of the current ' +
            targetName + ' data with the data from ' + from + '.\n\nRestore anyway?');
    }
    return confirm('Restore this backup for ' + targetName + '? This will overwrite all of the current data for this department and semester.');
}

//Course lists never migrate between departments: no "restore anyway", the only outcome is
//leaving the current data untouched.
function blockMismatchRestore(msg, snapshot, targetName) {
    let text = 'Restore cancelled. ' + backupMismatchMessage(snapshot, targetName) +
        ' Course lists cannot be moved between departments — choose a backup for this department.';
    if (msg) {
        msg.textContent = text;
    }
    showToast('Restore cancelled: this backup belongs to ' +
        (snapshot && snapshot._store ? snapshot._store : 'another department') + '.', 'error');
}

//Warn as soon as a foreign .json is picked, before the user even presses Restore.
async function showRestoreFileNotice() {
    let msg = document.getElementById('restoreMessage');
    if (!msg) {
        return;
    }
    let fileInput = document.getElementById('restoreJsonFile');
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        msg.textContent = '';
        return;
    }
    let target = await backupStore();
    let text;
    try {
        text = await readFileText(fileInput.files[0]);
    } catch (err) {
        msg.textContent = 'Could not read that file.';
        return;
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (err) {
        msg.textContent = 'That file is not a valid Schedulator backup.';
        return;
    }
    if (!target) {
        msg.textContent = '';
        return;
    }
    if (backupDepartmentDiffers(parsed, target.name)) {
        msg.textContent = 'Cannot restore here. ' + backupMismatchMessage(parsed, target.name) +
            ' Course lists cannot be moved between departments.';
    } else if (parsed && parsed._type === 'schedulator-collated') {
        let plan = collatedImportPlan(parsed);
        msg.textContent = plan.valid
            ? 'This is an all-departments export with ' + plan.stores.length + ' semester' + (plan.stores.length === 1 ? '' : 's') +
              ' (' + plan.stores.map(function (s) { return s.name; }).join(', ') + '). Press "Restore Selected" to import ' + (plan.stores.length === 1 ? 'it' : 'them all') + '.'
            : 'That file does not contain any Schedulator semester data.';
    } else if (backupStoreDiffers(parsed, target.name)) {
        msg.textContent = 'Warning: ' + backupMismatchMessage(parsed, target.name) +
            ' You can still restore it, but it will replace the data now in ' + target.name + '.';
    } else {
        msg.textContent = '';
    }
}

var restoreSelectedBtn = document.getElementById('restoreSelectedButton');
if (restoreSelectedBtn) {
    restoreSelectedBtn.onclick = function() {
        restoreSelectedBackup();
    };
}

var restoreCancelBtn = document.getElementById('restoreCancelButton');
if (restoreCancelBtn) {
    restoreCancelBtn.onclick = function() {
        closeRestoreDialog();
    };
}

var restoreFileInput = document.getElementById('restoreJsonFile');
if (restoreFileInput) {
    restoreFileInput.addEventListener('change', function() {
        showRestoreFileNotice();
    });
}

//Redraw whenever a snapshot is added/removed/restored or a store becomes available.
document.addEventListener('autoBackupsChanged', function() {
    renderAutoBackups();
});
document.addEventListener('storeReady', function() {
    renderAutoBackups();
});
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
        renderAutoBackups();
    });
} else {
    renderAutoBackups();
}


// FUNCTION TO CLOSE ANY OF THE MODALS WHICH ARE OPENED
if (csvModal || restoreModal) {
    window.addEventListener('click', function(event) {
        if (event.target == csvModal) {
            csvModal.style.display = 'none';
        }
        if (event.target == restoreModal) {
            restoreModal.style.display = 'none';
        }
    });
}
