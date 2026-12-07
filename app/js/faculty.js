const tableHeaders = ['First Name', 'Last Name', 'Status', 'Email', 'Available'];
document.addEventListener('DOMContentLoaded', async function() {
    await setCurrentStore();
    // Now you can use currentStore

    //No semester means there is no store to read or write: say so plainly instead of letting
    //the undefined store throw below (which produced a confusing "error getting data" toast).
    if (!currentStore) {
        showToast("No semester selected — choose a department, semester and year on the Home page first.", "error");
        return;
    }

    try {
        currentStore.getItem('faculty', function(err, fac) {
            // if err is non-null, we got an error. otherwise, value is the value
            if (err || !fac || fac.length == 0) {
                showToast("Could not find saved faculty names. You may need to enter them manually, or use the 'Load Spreadsheet' button.");
                return;
            } else {
                console.log(fac, fac.length);
                //A past load bug (changes.md #32) could leave names appended out of order. Fix
                //the stored list on load so the table, the delete dropdown and later saves all agree.
                let sortedFac = sortFacultyByName(fac);
                if (!isFacultyInOrder(fac, sortedFac)) {
                    fac = sortedFac;
                    currentStore.setItem('faculty', fac, function(err) {
                        if (err) console.log(err);
                    });
                }
                generateTable(fac, tableHeaders, "table-container");
                generateAvailableCount(fac);
                createDeleteSelect(fac);
            }
        });
    } catch (err) {
        showToast('Error getting data. You can either load the faculty list from a csv, or enter names manually.');
        console.log(err);
    }
});

//Canonical faculty order: last name, then first name, both case-insensitive.
function sortFacultyByName(fac) {
    return fac.slice().sort(function(a, b) {
        let byLast = (a.lastName || "").toLowerCase().localeCompare((b.lastName || "").toLowerCase());
        if (byLast !== 0) return byLast;
        return (a.firstName || "").toLowerCase().localeCompare((b.firstName || "").toLowerCase());
    });
}

//True when fac is already in sortFacultyByName order (same objects, same sequence).
function isFacultyInOrder(fac, sortedFac) {
    for (let i = 0; i < fac.length; i++) {
        if (fac[i] !== sortedFac[i]) return false;
    }
    return true;
}

function capitalizeFirstLetter(string) {
    console.log(string);
    //Proper name capitalisation: title-case each letter-run, then restore the Mc/Mac
    //surname-prefix spelling. "MCDONALD" -> "McDonald", "VAN DYKE" -> "Van Dyke",
    //"john" -> "John", "O'Brien" stays "O'Brien". (The old version lowercased the whole
    //remainder, turning "MCDONALD" into "Mcdonald" and "Van Dyke" into "Van dyke".)
    return String(string || "").replace(/[A-Za-z]+/g, function(word) {
        var lower = word.toLowerCase();
        //"Mc" / "Mac" surname prefixes: "MCDONALD" -> "Mc" + "Donald" (the remainder is
        //capitalised too, otherwise "Mc" + "donald" would spell "Mcdonald").
        if (lower.slice(0, 2) === "mc") {
            return "Mc" + (lower.charAt(2).toUpperCase() + lower.slice(3));
        }
        if (lower.slice(0, 3) === "mac") {
            return "Mac" + (lower.charAt(3).toUpperCase() + lower.slice(4));
        }
        return lower.charAt(0).toUpperCase() + lower.slice(1);
    });
}

function confirmLoad() {
    console.log("Fac., confirmLoad");
    const confirmation = window.confirm('This action will erase existing data. Continue?');
    const loadOptions = document.getElementById('loadOptions');
    if (confirmation) {
        const fileInput = document.getElementById('csv-file');
        const csvFile = fileInput.files[0];

        // check if the filename ends with .csv extension
        if (csvFile.name.endsWith(".csv")) {
            parseCSVFile(csvFile);

        } else {
            showToast('Please select a CSV file.');
        }

        document.getElementById('loadModal').close();
    }
};


function saveData(data) {
    let newData = [];
    //console.table(data);
    sortDataByProperty(data, 'lastName');
    // console.table(data[0]);
    let first, last, stat, email, avail, currentCourses;
    for (let i = 0; i < data.length; i++) {
        first = data[i].firstName;
        last = data[i].lastName;
        stat = data[i].status;
        email = data[i].email;
        if (isAvailability(data[i].available)) {
            avail = true;
            currentCourses = data[i].currentCourses;
        } else {
            data[i].available = false;
            avail = false;
            currentCourses = [];
        }

        ///console.log("Name: " + first + " " + last, "Status: " + stat, "email: " + email, "Available: " + avail, "Current Courses: " + currentCourses);

        let currRecord = {
            firstName: first,
            lastName: last,
            status: stat,
            email: email,
            available: avail,
            notes: (data[i].notes !== undefined) ? data[i].notes : "",
            currentCourses: currentCourses
        };
        newData.push(currRecord);
    }
    console.table(newData);
    // Regenerate the table

    currentStore.setItem('faculty', newData, function(err) {
        // if err is non-null, we got an error

        if (err) {
            console.log(err);
        } else {
            // console.log(data);
            ////////location.reload(); // Reload the page
            generateTable(newData, tableHeaders, 'table-container');
            //createDeleteSelect(data);

            createDeleteSelect(newData);

        }

    });

};



function makeAllAvailable() {
    try {
        currentStore.getItem('faculty', function(err, fac) {
            // if err is non-null, we got an error. otherwise, value is the value
            if (err || fac === null) {
                showToast("Could not find saved faculty names. You may need to enter them manually, or use the 'Load Spreadsheet' button.");
                return;
            } else {
                for (let f = 0; f < fac.length; f++) {
                    fac[f].available = true;
                }
                //console.log(fac, fac.length);
                saveData(fac);
            }
        });

    } catch (err) {
        showToast('An error occurred while setting availability.');
    }
};

function generateAvailableCount(fac) {
    //  console.table(fac);
    let total = fac.length;
    let available = 0;
    for (let i = 0; i < fac.length; i++) {
        if (isAvailability(fac[i].available)) {
            available++;
        }
    }
    console.log(available, total);
    document.getElementById('totalAvailable').innerHTML = available + '/' + total;
};