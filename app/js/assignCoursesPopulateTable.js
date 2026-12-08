//THIS ATTACHES THE NAMES BOXES TO THE CORRECT COURSE BOX
function fillCoursesFromHoldings(CFC) {
    console.log("fillCoursesFromHoldings");
    
    // First, clean up any draggers that might have been misplaced in header cells
    document.querySelectorAll('#nameDragTable th.course-header .dragger').forEach(function(d) {
        console.log("Removing misplaced dragger from header:", d.id);
        d.remove();
    });

    let courseBox, draggerID;

    for (var c = 0; c < CFC.length; c++) {
        var abName = CFC[c].lastName + ", " + CFC[c].firstName;
        let cfcCourses = CFC[c].currentCourses;

        if (cfcCourses) {
            for (var d = 0; d < cfcCourses.length; d++) {

                var cCourse = cfcCourses[d].num;
                var nameID = abName + "." + (d);
                var boxID = "box" + cCourse;
                console.log("fillCoursesFromHoldings: cCourse:", cCourse, "boxID:", boxID, "nameID:", nameID);
                var thisBox = document.getElementById(boxID);
                var thisName = document.getElementById(nameID);
                console.log("fillCoursesFromHoldings: thisBox:", thisBox ? thisBox.id : 'null', "thisName:", thisName ? thisName.id : 'null');

                if (thisName && thisBox) {
                    // Only append if this is a real box (not a header cell)
                    if (!thisBox.closest('th')) {
                        // Remove from any parent first if already elsewhere
                        if (thisName.parentNode) {
                            thisName.parentNode.removeChild(thisName);
                        }
                        thisBox.appendChild(thisName);
                    } else {
                        console.warn("Skipping append - thisBox is a header cell");
                    }
                };

            }
        } else {
            ///ADD AN EMPTY ARRAY IF NO COURSES
            CFC[c].currentCourses = [];
        };

    };
    //console.log(CFC);
};


//THIS CHECKS HOW MANY PEOPLE ARE NEEDED FOR EACH COURSE
function updateDragTable() {

    console.log("updateDragTable");
    //currentstore.keys().then(function(keys) {
    //    console.log(keys);
    //});

    document.getElementById("alertDiv").innerHTML = "";
    currentStore.getItem("semesterData", function(err, semData) {
        //currentstore.getItem('courses', function(err, courses) {
        console.log(semData);
        if (!semData || !semData.currSections) {
            console.log("No semesterData or currSections");
            return;
        }
        let currTotalSectionCount = 0;

        // Group sections by baseNum to count assigned/needed per course
        let sectionsByBase = {};
        for (let s of semData.currSections) {
            if (!sectionsByBase[s.baseNum]) {
                sectionsByBase[s.baseNum] = { sections: [], assigned: 0 };
            }
            sectionsByBase[s.baseNum].sections.push(s);
            if (s.assignedFaculty) {
                sectionsByBase[s.baseNum].assigned++;
            }
        }

        // Update each course header row to show assigned/total on one line
        // Header rows have class "course-header" and data-base-num attribute
        let headerCells = document.querySelectorAll('#nameDragTable th.course-header[data-base-num]');
        for (let headerCell of headerCells) {
            // Get baseNum from data attribute (more reliable than parsing text)
            let baseNum = headerCell.dataset.baseNum;
            let courseData = sectionsByBase[baseNum];
            if (courseData) {
                let assigned = courseData.assigned;
                let total = courseData.sections.length;
                // One-line format: COR-201 (7/12)
                headerCell.innerHTML = `<b>${baseNum}</b> (${assigned}/${total})`;

                // Color code the header and add status-type class for CSS targeting
                if (assigned < total) {
                    headerCell.style.backgroundColor = "#F3F781";
                    headerCell.classList.add('status-pending');
                    headerCell.classList.remove('status-full', 'status-over');
                } else if (assigned === total) {
                    headerCell.style.backgroundColor = "#A9F5A9";
                    headerCell.classList.add('status-full');
                    headerCell.classList.remove('status-pending', 'status-over');
                } else {
                    headerCell.style.backgroundColor = "#F6CECE";
                    headerCell.classList.add('status-over');
                    headerCell.classList.remove('status-pending', 'status-full');
                }
            }
        }

        // Also count total assigned sections for currSectionCount
        for (let baseNum in sectionsByBase) {
            currTotalSectionCount += sectionsByBase[baseNum].assigned;
        }

        currentStore.setItem('semesterData', semData, function(err) {
            if (err) { console.log(err); }
            console.log("Course Count updated!");
        });
    });

};

/*
window.onscroll = function() { moveHoldingPen() };

// Get the header
var header = document.getElementById("holdingPen");

// Get the offset position of the navbar
var sticky = header.offsetTop;

// Add the sticky class to the header when you reach its scroll position. Remove "sticky" when you leave the scroll position
function moveHoldingPen() {
    if (window.pageYOffset > sticky) {
        header.classList.add("sticky");
    } else {
        header.classList.remove("sticky");
    }
}
*/