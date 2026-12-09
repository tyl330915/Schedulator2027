document.addEventListener('DOMContentLoaded', async function() {
    await setCurrentStore();
    try {
        console.log("Event listener");
        showAllCourses();
        currentStore.keys().then(function(keys) {
            // An array of all the key names.
            console.log(keys);
        });
    } catch (err) {
        showToast('Error getting data. You can either load the courselist from a csv, or enter courses manually.');
        console.log(err);
    }
});


let currSemester, currDept, currSections, currSectionCount;
const tableHeaders = ['Div', 'Num', 'Title', 'Loc', 'Method', 'Sem'];


//True when courses is already in sortCoursesByDivNum order (same objects, same sequence).
//sortCoursesByDivNum lives in schema.js so the spreadsheet loader shares the same order.
function isCoursesInOrder(courses, sortedCourses) {
    for (let i = 0; i < courses.length; i++) {
        if (courses[i] !== sortedCourses[i]) return false;
    }
    return true;
}

function showAllCourses() {
    var allCourseArray = [];
    document.getElementById("courseTable").innerHTML = "";

    currentStore.getItem('courses', function(err, cList) {

        if (err || cList === undefined || cList === null || cList.length == 0) {
            var dialog = document.getElementById("noCoursesDialog");
            dialog.showModal();
            //showToast("Could not find saved courses. You may need to enter them manually, or use the 'Load Spreadsheet' button.");
            return;
        }

        //A past load bug (changes.md #32) could leave courses appended out of order. Fix the
        //stored list on load so the table and delete dropdown are alphabetical by division then number.
        let sortedCourses = sortCoursesByDivNum(cList);
        if (!isCoursesInOrder(cList, sortedCourses)) {
            cList = sortedCourses;
            currentStore.setItem('courses', cList, function(err) {
                if (err) console.log(err);
            });
        }

        let courseList = cList;
        console.table(courseList);
        //console.log(courseList[0]);

        var lastCrs = "";
        var cCount = 0;
        var arr = [];
        var allCourseArray = [];
        var tempArray = [];


        for (var index = 0; index < courseList.length; index++) {
            // console.log(courseList[index]);


            var cList = courseList[index];
            var div = courseList[index].div;
            var num = courseList[index].num;
            var title = courseList[index].title;
            var loc = courseList[index].loc;
            //var method = courseList[index].method;
            //SHIM TO ALLOW FOR OLDER CSVS
            //console.log("Method: ", courseList[index].method);
            //console.log("Meth: ", courseList[index].meth);
            var method = courseList[index].method ? courseList[index].method : courseList[index].meth;
            var sem = courseList[index].sem;
            let sections = courseList[index].sections;
            if (!courseList[index].sections) { sections = 0 };
            
            // Build section range string for display (e.g., "7 (01-07)")
            let sectionRange = "";
            if (sections > 0) {
                let sectionNumbers = courseList[index].sectionNumbers || [];
                if (sectionNumbers.length > 0) {
                    let first = sectionNumbers[0].split("-").pop();
                    let last = sectionNumbers[sectionNumbers.length - 1].split("-").pop();
                    sectionRange = ` (${first}-${last})`;
                }
            }

            //console.log("Div: ", div, "Num: ", num, "Title: ", title, "Loc: ", loc, "method: ", method, "Sem: ", sem);

            //Carry the FULL stored record onto the row (shallow copy), not a hand-picked
            //subset: the section-count editor reads AND writes these objects, so any field
            //left off (e.g. sectionNumbers) would be wiped on the next table save.
            //method keeps the old-CSV shim; sections the 0-fallback; sectionRange is display-only.
            allCourseArray.push(Object.assign({}, courseList[index], {
                "method": method,
                "sections": sections,
                "sectionRange": sectionRange
            }));

            ///"Per Week": pWeek, "Class Length": classLength, 
            ///Deleted 8/5/22

        }
        //console.table(allCourseArray);
        getCurrentTotalSections(allCourseArray);
        //drawSectionsTable(allCourseArray, objTable);
        generateTable(allCourseArray, tableHeaders, "courseTable");
        generateDeleteSelect(allCourseArray);

    });

}

function getCurrentTotalSections(csData) {
    currentStore.getItem("semesterData", function(err, semData) {

        if (err) {
            console.log(err);
        }
        console.log(semData);

        if (!semData) {
            console.log("No Semester Data!");
            //semesterData is ALWAYS a single object, never an array: see Schema.recordTypes.
            semData = {
                currRequiredCoursesCount: 0,
                currSections: [],
                currProf: "",
                currSectionCount: 0,
                registrarMaxPerTimePeriod: 5
            };
        }

        // Expand courses into individual section objects for semesterData.currSections
        let expandedSections = [];
        let currTotal = 0;
        for (var t = 0; t < csData.length; t++) {
            let course = csData[t];
            let sections = parseInt(course.sections) || 0;
            currTotal += sections;
            
            if (sections > 0) {
                let sectionNumbers = course.sectionNumbers || [];
                // If no sectionNumbers yet, generate them (shouldn't happen after normalization, but safety)
                if (sectionNumbers.length === 0) {
                    sectionNumbers = generateSectionNumbers(course.num, Math.min(sections, MAX_SECTIONS_PER_COURSE));
                }
                for (let i = 0; i < sectionNumbers.length; i++) {
                    expandedSections.push({
                        baseNum: course.num,
                        sectionNum: sectionNumbers[i],
                        sectionIndex: i + 1,
                        assignedFaculty: null
                    });
                }
            }
        }
        
        //console.log(currTotal);
        //Rebuilding currSections must NOT wipe who teaches what: carry each section's
        //assignedFaculty over from the previous list by sectionNum. Removed sections
        //drop out naturally; added/gap-refilled sections start unassigned.
        preserveAssignedFaculty(semData.currSections, expandedSections);
        document.getElementById("currentSectionNum").innerText = currTotal;
        let newSemData = {
            currRequiredCoursesCount: currTotal,
            currSections: expandedSections,
            currProf: semData.currProf,
            currSectionCount: expandedSections.length,
            registrarMaxPerTimePeriod: semData.registrarMaxPerTimePeriod
        };
        console.log(newSemData);

        currentStore.setItem('semesterData', newSemData, function(err) {

            // if err is non-null, we got an error. otherwise, value is the value
            if (err) {
                console.log(err);
            } else {
                console.log("currentSectionCount Saved");
            };
        });

    });
}