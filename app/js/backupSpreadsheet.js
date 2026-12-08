//Load a registrar spreadsheet (.csv) into the selected semester.
//Faculty in the file are matched to existing faculty by first/last name and added when
//missing; their assigned classes are parsed into each person's currentCourses. Courses in
//the file are matched against the courses list, added when missing (with the correct number
//of sections counted from the spreadsheet), and section counts updated for what is already there.

function loadSpreadsheet() {
    let dia = document.getElementById("uploadSSModal");
    dia.style.display = "none";

    const input = document.getElementById('loadSS');
    const file = input.files[0];

    Papa.parse(file, {
        header: true,
        transformHeader: header => header.trim(),
        transform: value => value.trim(),
        complete: function(results) {
            if (!results.meta || !results.meta.fields) {
                showToast("Could not read that file — please upload a CSV exported from the registrar.", "error");
                return;
            }
            let data = results.data;
            let fields = results.meta.fields;

            let colIndex = {};
            const wanted = [
                "Division", "Section Name", "Title", "Term", "Location",
                "Instructional Method", "Faculty First", "Faculty Last",
                "Days", "Start Time", "End Time", "Time Block", "E-Mail address - Primary"
            ];
            for (let k = 0; k < wanted.length; k++) {
                colIndex[wanted[k]] = fields.indexOf(wanted[k]);
            }

            let filteredData = data.map(row => {
                let filteredRow = {};
                for (let key in colIndex) {
                    if (colIndex[key] !== -1) {
                        filteredRow[key] = row[key];
                    }
                }
                return filteredRow;
            });

            let counts = countCourses(filteredData);
            console.log("course counts: ", counts);
            updateCourseCounts(filteredData, counts);
        }
    });
    input.value = ""; //allow the same file to be selected again
}

async function ssSemesterData() {
    const uploadDiv = document.getElementById('uploadDiv');
    const messageLine = document.getElementById('dialogMessage');

    const department = document.getElementById('department').value;
    const term = document.getElementById('semester').value;
    const year = document.getElementById('year').value;

    console.log(department, term, year);
    if (department && term && year) {
        let newSem = department + ' ' + term + ' ' + year;
        messageLine.innerHTML = '';
        console.log(uploadDiv);
        //Selecting a semester here switches the app to it, and remembers the choice so the
        //pages we open after loading (courses.html, etc.) show THIS department rather than
        //whichever department was current before.
        await switchCurrentStore(newSem);
        uploadDiv.style.display = 'block';
    } else {
        messageLine.innerHTML = "Please select a department, semester, and year";
    }
}

//Strip the trailing section suffix (e.g. "-01") from a Section Name to get the course number.
function courseNumFromSection(sectionName) {
    if (!sectionName) return "";
    let s = String(sectionName).trim();
    let parts = s.split("-");
    let last = parts[parts.length - 1];
    if (parts.length > 1 && /^\d+$/.test(last)) {
        return parts.slice(0, parts.length - 1).join("-").trim();
    }
    return s;
}

//Count how many sections of each course appear in the spreadsheet (uppercased course number).
function countCourses(filteredData) {
    let courseCounts = {};

    filteredData.forEach(row => {
        let courseName = courseNumFromSection(row["Section Name"]);
        if (courseName) {
            let key = courseName.toUpperCase();
            courseCounts[key] = (courseCounts[key] || 0) + 1;
        }
    });

    console.log(courseCounts);
    return courseCounts;
}

//Merge the spreadsheet's courses into the semester's courses list: add any that are missing
//(with the section count taken from the spreadsheet) and update the count for ones already there.
function updateCourseCounts(filteredData, counts) {
    currentStore.getItem('courses', function(err, cList) {
        if (err) {
            console.log(err);
            showToast("Error loading this semester's course list.", "error");
            return;
        }
        if (!Array.isArray(cList)) {
            cList = [];
        }

        let byNum = {};
        cList.forEach(c => {
            if (c && c.num) byNum[c.num.toUpperCase()] = c;
        });

        let added = 0;
        let updated = 0;

        filteredData.forEach(row => {
            let courseNum = courseNumFromSection(row["Section Name"]);
            if (!courseNum) return;
            let key = courseNum.toUpperCase();
            let existingCourse = byNum[key];
            let sectionCount = counts[key] || 0;

            // Generate section numbers
            let sectionNumbers = generateSectionNumbers(courseNum.toUpperCase(), Math.min(sectionCount, MAX_SECTIONS_PER_COURSE));

            if (existingCourse) {
                if (existingCourse.sections !== sectionCount) {
                    existingCourse.sections = sectionCount;
                    existingCourse.sectionNumbers = sectionNumbers;
                    updated++;
                } else if (!existingCourse.sectionNumbers || existingCourse.sectionNumbers.length === 0) {
                    existingCourse.sectionNumbers = sectionNumbers;
                    updated++;
                }
            } else {
                byNum[key] = {
                    div: row["Division"] || "",
                    num: courseNum.toUpperCase(),
                    title: row["Title"] || "",
                    loc: row["Location"] || "",
                    method: row["Instructional Method"] || "",
                    sem: row["Term"] || "",
                    sections: sectionCount,
                    sectionNumbers: sectionNumbers
                };
                added++;
            }
        });

        //Sort by division then course number so newly loaded courses don't just sit at the end
        //of the list (same canonical order courses.html enforces on load; helper lives in schema.js).
        let mergedCourses = sortCoursesByDivNum(Object.values(byNum));
        currentStore.setItem('courses', mergedCourses, function(err) {
            if (err) {
                console.log(err);
                return;
            }
            console.log("saved courses: " + added + " added, " + updated + " updated");
            console.table(mergedCourses);
            setFacultyCourses(filteredData);
        });
    });
}

//Gather the unique faculty in the spreadsheet (by first/last name) and parse each
//person's assigned classes (days + time block) into currentCourses.
function setFacultyCourses(filteredData) {

    console.table(filteredData);

    let people = {};

    filteredData.forEach(row => {
        let firstName = row["Faculty First"];
        let lastName = row["Faculty Last"];
        if (!firstName || !lastName) {
            return;
        }

        let email = row["E-Mail address - Primary"] || "";
        let personKey = (firstName + "|" + lastName).toLowerCase();

        if (!people[personKey]) {
            people[personKey] = {
                firstName: firstName,
                lastName: lastName,
                email: email,
                currentCourses: []
            };
        } else if (!people[personKey].email && email) {
            people[personKey].email = email;
        }

        let days = row["Days"];
        if (typeof days === 'string') {
            days = days.replace(/, ?/g, "/");
        }
        let method = row["Instructional Method"] || "";
        let perWeek = (typeof days === "string" && days.includes("/")) ? 2 : 1;

        let time = "";
        if (typeof days === "string" && days) {
            time = classBlocks(days, row["Start Time"], perWeek);
        }
        //Fall back to the registrar's own "Time Block" column when the start time is not a
        //standard block line-up (e.g. Wed Block A/B), keeping the same stored format.
        if (!time && row["Time Block"]) {
            time = row["Time Block"];
        }
        if (!time) {
            time = ""; //unknown day/time — scheduling views skip classes with an empty time
        }

        // Use the FULL section name from the registrar CSV (e.g., "COR-110-01")
        let sectionName = row["Section Name"];
        if (!sectionName) return;
        let fullSectionNum = sectionName.trim().toUpperCase();

        people[personKey].currentCourses.push({
            num: fullSectionNum,
            days: days,
            time: time,
            method: method,
            perWeek: perWeek
        });
    });

    let peopleArray = Object.values(people);
    peopleArray.sort((a, b) => {
        let lastNameCompared = (a.lastName || "").localeCompare(b.lastName || "");
        return lastNameCompared !== 0 ? lastNameCompared : (a.firstName || "").localeCompare(b.firstName || "");
    });

    console.log(peopleArray);
    addCurrentCoursesToFaculty(peopleArray);
}

//Merge the spreadsheet's faculty into the semester's faculty list. Faculty already entered are
//matched by first/last name and get their currentCourses refreshed; brand new names are added.
function addCurrentCoursesToFaculty(peopleArray) {
    currentStore.getItem('faculty', function(err, fac) {
        if (err) {
            console.log(err);
            showToast("Error loading this semester's faculty list.", "error");
            return;
        }
        if (!Array.isArray(fac)) {
            fac = [];
        }

        let byName = {};
        fac.forEach(p => {
            if (p && p.firstName && p.lastName) {
                byName[(p.firstName + "|" + p.lastName).toLowerCase()] = p;
            }
        });

        let added = 0;
        let updated = 0;

        peopleArray.forEach(spreadsheetPerson => {
            let key = (spreadsheetPerson.firstName + "|" + spreadsheetPerson.lastName).toLowerCase();
            let existing = byName[key];

            if (existing) {
                existing.currentCourses = spreadsheetPerson.currentCourses;
                if (!existing.email && spreadsheetPerson.email) {
                    existing.email = spreadsheetPerson.email;
                }
                updated++;
            } else {
                fac.push({
                    firstName: spreadsheetPerson.firstName,
                    lastName: spreadsheetPerson.lastName,
                    email: spreadsheetPerson.email,
                    status: "",
                    available: true,
                    currentCourses: spreadsheetPerson.currentCourses
                });
                added++;
            }
        });

        //Sort by last name, then first name, so newly loaded faculty aren't just appended.
        fac.sort((a, b) => {
            let lastNameCompared = (a.lastName || "").localeCompare(b.lastName || "");
            return lastNameCompared !== 0 ? lastNameCompared : (a.firstName || "").localeCompare(b.firstName || "");
        });
        console.log(fac);
        currentStore.setItem('faculty', fac, function(err) {
            if (err) {
                console.log(err);
                return;
            }
            showToast(added + " new faculty added (" + updated + " updated). Courses and section counts saved.", "success");
            setTimeout(function() {
                window.location.href = "courses.html";
            }, 2000);
        });
    });
}