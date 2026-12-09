function addCourse() {
    currentStore.getItem('courses', function(err, courseList) {

        if (err || courseList === undefined || courseList === null) {
            var dialog = document.getElementById("noCourseDialog");
            dialog.showModal();
            return;
        }

        let cList = courseList;
        console.log(cList);

        //

        var newCourse = {};
        var entryError = false;
        var div = document.getElementById("division").value;
        var courseNum = document.getElementById("number").value.trim().toUpperCase();
        if (courseNum[3] !== '-' || courseNum.includes(" ")) {
            entryError = true;
            showToast("Please make sure that the course number has a hyphen and no spaces, e.g. 'BUS-001TVL'");
            return;
        }
        //One row per course number: "COR-100" twice is a duplicate, but "COR-100-01" and
        //"COR-100-02" are separate sections and both may be added.
        if (findCourseNumberMatch(cList, courseNum) !== -1) {
            showToast(duplicateCourseNumberMessage(courseNum), "error");
            return;
        }
        var tempcourseName = document.getElementById("title").value;
        var courseName = tempcourseName.charAt(0).toUpperCase() + tempcourseName.slice(1);
        var loc = document.getElementById("location").value;
        var method = document.getElementById("method").value;
        var semester = document.getElementById("semester").value;
        var sections = parseInt(document.getElementById("sections").value) || 0;
        // Clamp to MAX_SECTIONS_PER_COURSE (40)
        if (sections > MAX_SECTIONS_PER_COURSE) {
            sections = MAX_SECTIONS_PER_COURSE;
            showToast("Maximum sections per course is 40. Value clamped.", "info");
        }

        console.log(div, courseNum, courseName, loc, method, semester, sections);


        // Generate section numbers
        let sectionNumbers = generateSectionNumbers(courseNum, sections);

        newCourse = ({
            "div": div,
            "num": courseNum,
            "title": courseName,
            "loc": loc,
            "method": method,
            "sem": semester,
            "sections": sections,
            "sectionNumbers": sectionNumbers
        });
        console.log(newCourse);

        console.log(cList);
        cList.push(newCourse);


        try {
            saveData(cList, function(err) {

                // generateDeleteSelect(cList);

            })
        } catch (err) {
            console.log(err);
        }
        let addConfirm = document.querySelector('#addConfirm');
        var closeButton = document.getElementById("alertOk");
        addConfirm.showModal();

        closeButton.onclick = function() {
            addConfirm.close();
        }

        //showToast("Course added: " + courseName);
        let addDiv = document.querySelector('#addModal');
        addDiv.close();
        // Reset form
        document.getElementById("number").value = "";
        document.getElementById("title").value = "";
        document.getElementById("sections").value = "1";

    });
};


function deleteCourse() {
    const deleteSelect = document.getElementById("deleteSelect");
    const selectedIndex = parseInt(deleteSelect.value, 10);
    console.log(selectedIndex);

    const selectedOption = deleteSelect.options[deleteSelect.selectedIndex];
    const selectedText = selectedOption.textContent;
    var confirmDelete = document.getElementById("confirmDelete");
    var deleteText = document.getElementById("deleteText");
    var alertDialog = document.getElementById("alertDialog");
    var alertText = document.getElementById("alertText");
    var deleteYes = document.getElementById("deleteYes");
    console.log(selectedText, selectedOption);

    if (!selectedOption.value) {
        alertDialog.showModal();
        alertText.textContent = "Please select a course to delete.";
        return;
    }

    // Check for assigned sections in semesterData
    currentStore.getItem('semesterData', function(err, semData) {
        let assignedSections = [];
        if (semData && semData.currSections) {
            let courseNum = selectedText.split(" ")[0]; // Get course number from display text
            // Find the actual course to get its section numbers
            currentStore.getItem('courses', function(err, courses) {
                let course = courses[selectedIndex];
                if (course && course.sectionNumbers) {
                    for (let sn of course.sectionNumbers) {
                        let section = semData.currSections.find(s => s.sectionNum === sn);
                        if (section && section.assignedFaculty) {
                            assignedSections.push({ sectionNum: sn, faculty: section.assignedFaculty });
                        }
                    }
                }
                
                if (assignedSections.length > 0) {
                    // Show detailed confirmation with assigned sections
                    let msg = `Course ${selectedText} has ${assignedSections.length} assigned section(s):\n`;
                    for (let a of assignedSections) {
                        msg += `  ${a.sectionNum} → ${a.faculty}\n`;
                    }
                    msg += "\nDeleting will unassign these sections. Continue?";
                    deleteText.textContent = msg;
                } else {
                    deleteText.textContent = `Are you sure you want to delete ${selectedText}?`;
                }
                confirmDelete.showModal();
            });
        } else {
            deleteText.textContent = `Are you sure you want to delete ${selectedText}?`;
            confirmDelete.showModal();
        }
    });

    // Assign (not add) the handler so repeated deletes replace it instead of stacking
    // listeners, and so it always uses the current selection rather than a stale one.
    deleteYes.onclick = function() {
        // Close the confirmation dialog
        confirmDelete.close();

        // Get the courses from the store
        currentStore.getItem('courses', function(err, allCourses) {
            let deletedCourse = allCourses[selectedIndex];
            let deletedNum = deletedCourse ? deletedCourse.num : null;
            let deletedSectionNumbers = deletedCourse ? deletedCourse.sectionNumbers : [];

            // Remove the selected course
            allCourses.splice(selectedIndex, 1);
            console.log(allCourses);

            // Show an alert dialog with the deletion message
            alertText.textContent = `Course ${selectedText} deleted.`;
            alertDialog.showModal();

            // Close the delete modal
            let deleteDiv = document.querySelector('#deleteModal');
            deleteDiv.close();

            // Save the updated course list
            saveData(allCourses, function() {
                // Callback function after saving data
            });

            // A deleted course must also be removed from every faculty member who was
            // assigned to it, otherwise it lingers as an unscheduled class for them.
            // Pass full section numbers for precise cleanup
            if (deletedSectionNumbers && deletedSectionNumbers.length > 0) {
                killZeroSections(deletedSectionNumbers);
            } else if (deletedNum) {
                killZeroSections([deletedNum]); // fallback for old data
            }
        });
    };
}


function saveData(data) {
    console.table("Save Data: ", data);

    sortDataByProperty(data, 'num');
    currentStore.setItem('courses', data, function(err) {
        // if err is non-null, we got an error. otherwise, value is the value
        if (err) {
            console.log(err);
        } else {
            // console.log(data);
            // checkForZeroSections(data);
            // Regenerate the table
            generateTable(data, tableHeaders, 'courseTable');

            //Master-data tidy-up: the saved course list is now the truth about which
            //courses/sections exist. Any faculty currentCourses entry pointing at a
            //course that was deleted, renamed, or dropped by a list replacement is an
            //orphan — remove it along with its days/time/method link. Runs on EVERY
            //courses-page save (delete, CSV import, inline edits, section changes).
            cleanupOrphanFacultyCourses(data);

        }
        generateDeleteSelect(data);
        getCurrentTotalSections(data);


    });
};

//Strip orphaned course links from every faculty member after a course-list change.
//semesterData.currSections needs no separate pass here: getCurrentTotalSections rebuilds
//it from the saved list (with assignments carried by sectionNum), so deleted courses'
//sections drop out of it naturally.
function cleanupOrphanFacultyCourses(savedCourses) {
    let validNums = buildValidCourseNumSet(savedCourses);
    currentStore.getItem('faculty', function(err, fac) {
        if (err || !Array.isArray(fac)) {
            return;
        }
        let removed = removeOrphanFacultyCourses(fac, validNums);
        if (removed > 0) {
            currentStore.setItem('faculty', fac, function(err2) {
                if (err2) {
                    console.log(err2);
                } else {
                    showToast('Removed ' + removed + ' stale course link' + (removed === 1 ? '' : 's') +
                        ' (from deleted courses) in the faculty data.', 'info');
                }
            });
        }
    });
};

function confirmLoad(csvFile) {
    console.log("Courses, confirmLoad");
    const confirmDialog = document.getElementById('confirmDialog');
    /*
        
        const alertDialog = document.getElementById('alertDialog');
        const loadOptions = document.getElementById('loadModal');
        // Show the confirmation dialog
        */
    confirmDialog.showModal();

    document.getElementById('confirmYes').onclick = function() {
        confirmDialog.close();

        const fileInput = document.getElementById('csv-file');
        const csvFile = fileInput.files[0];



        if (csvFile) {
            readCourseCSVFile(csvFile);
            loadOptions.close();
        } else {
            // Show the alert dialog
            alertDialog.showModal();
        }
    };

    document.getElementById('confirmNo').onclick = function() {
        confirmDialog.close();
        loadOptions.close();
    };

    document.getElementById('alertOk').onclick = function() {
        alertDialog.close();
    };
};
let dialog = document.getElementsByClassName('modal');
const confirmDialog = document.getElementById('confirmDialog');
const alertDialog = document.getElementById('alertDialog');
const loadOptions = document.getElementById('loadModal');
var addDialog = document.getElementById('addModal');
var addBtn = document.getElementById('addButton');
var deleteDialog = document.getElementById('deleteModal');
var deleteBtn = document.getElementById('deleteButton');
var loadDialog = document.getElementById('loadModal');
var loadBtn = document.getElementById('loadButton');
var closeBtn = document.getElementById('closeBtn');
var confirmDelete = document.getElementById("confirmDelete");
var confirmText = document.getElementById("confirmText");
var alertText = document.getElementById("alertText");
var alertClose = document.getElementById("alertClose");
var confirmYes = document.getElementById("confirmYes");
var confirmNo = document.getElementById("confirmNo");

addBtn.addEventListener('click', function() {
    document.getElementById("addModal").showModal();
    console.log("Show add modal");
    //addDialog.showModal();
});

deleteBtn.addEventListener('click', function() {
    deleteDialog.showModal();
    console.log("Show delete modal");
});

loadBtn.addEventListener('click', function() {
    console.log("show load model");
    loadDialog.showModal();
});

confirmNo.onclick = function() {
    confirmDelete.close();
}

alertClose.onclick = function() {
    alertDialog.close();
}

// Close the modal when clicking outside of it
window.addEventListener('click', function(event) {
    var modals = document.getElementsByClassName('modal');
    for (var i = 0; i < modals.length; i++) {
        var modal = modals[i];
        if (event.target == modal) {
            modal.close();
        }
    }
});

//Go through the list of currentCourses,for each person, and check if they have any courses which match the course number. 
//If so, delete those classes, and consolidate any remaining classes
// courseNums can be a string (single base course) or array of full section numbers
function killZeroSections(courseNums) {
    let numsToRemove = Array.isArray(courseNums) ? courseNums : [courseNums];
    currentStore.getItem('faculty', function(err, fac) {
        for (let i = 0; i < fac.length; i++) {
            let currentCourses = fac[i].currentCourses;
            if (currentCourses) {
                for (let j = currentCourses.length - 1; j >= 0; j--) {
                    if (numsToRemove.includes(currentCourses[j].num)) {
                        currentCourses.splice(j, 1);
                    }
                }
                if (currentCourses.length > 0) {
                    fac[i].currentCourses = currentCourses;
                } else {
                    delete fac[i].currentCourses;
                }
            }
        }
        currentStore.setItem('faculty', fac, function(err) {
            if (err) {
                console.log(err);
            } else {
                console.log('Classes consolidated successfully');
            }
        });
    });
}