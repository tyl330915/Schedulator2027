//Drag and drop functions 

nameCountArray = [];
colorArray = [];
parentID = "";

// Store dragged item globally as backup (dataTransfer can be cleared)
window.currentDragItem = null;

function addEventToClass(cls, fx, node = document, e = 'click') {
    Array.from(node.querySelectorAll('.' + cls)).forEach(elem => elem.addEventListener(e, fx));
}

function clickEvent(ev) { console.log('clicked item:', ev.target.id); }

addEventToClass('dragger', clickEvent);

function allowDrop(ev) { 
    ev.preventDefault(); 
}

function drag(ev) {
    // Find the dragger element (might be ev.target or a parent)
    var dragger = ev.target;
    while (dragger && !dragger.classList.contains('dragger')) {
        dragger = dragger.parentElement;
    }
    var id = dragger ? dragger.id.trim() : '';
    console.log("drag started, ID: '", id, "'", "raw:", dragger ? dragger.id : 'null');
    
    // Store in global variable as backup
    window.currentDragItem = id;
    ev.dataTransfer.setData("text/plain", id);
    ev.dataTransfer.setData("itemid", id);
    ev.dataTransfer.setData("draggerId", id);
    var source = id ? dragger.parentNode.id : '';
    console.log("drag source (parentNode.id): ", source);
    ev.dataTransfer.setData("source", source);
    console.log("dataTransfer types:", ev.dataTransfer.types);
}



function drop(ev, target, el) {
    ev.preventDefault();
    // Debug: list all dataTransfer types
    console.log("drop dataTransfer types:", ev.dataTransfer.types);
    console.log("drop itemid:", ev.dataTransfer.getData("itemid"));
    console.log("drop text/plain:", ev.dataTransfer.getData("text/plain"));
    console.log("drop draggerId:", ev.dataTransfer.getData("draggerId"));
    
    // Try multiple dataTransfer keys for cross-browser compatibility
    var item = ev.dataTransfer.getData("itemid") || ev.dataTransfer.getData("text/plain") || ev.dataTransfer.getData("text") || ev.dataTransfer.getData("draggerId");
    // Trim whitespace
    if (item) item = item.trim();
    var data = ev.dataTransfer.getData("text");

    // Fallback to global variable if dataTransfer is empty
    if (!item && window.currentDragItem) {
        item = window.currentDragItem;
        console.log("Using fallback currentDragItem:", item);
    }

    console.log("drop called, item:", JSON.stringify(item), "target:", target.id, "ev.target:", ev.target.id);

    if (!item) {
        console.error("No item in dataTransfer - drag may have been from a different context");
        return;
    }

    var itemEl = document.getElementById(item);
    if (itemEl) {
        target.appendChild(itemEl);
        console.log("appended", item, "to", target.id);
    } else {
        console.error("Could not find element with id:", item);
    }

    var startCourse = ev.dataTransfer.getData("source");
    console.log(startCourse);
    if (startCourse.includes("box")) {
        var startCourse = startCourse.slice(3, startCourse.length);
    };
    var endCourse = target.id;
    console.log(endCourse, ev);

    if (endCourse === "trash") {
        console.log("sending to trash");
        trashName(item, startCourse);
    } else {

        var facName = item.split(".")[0];
        var cIndex = item.split(".")[1];


        if (endCourse.includes("box")) {
            var endCourse = endCourse.slice(3, endCourse.length);
        };

        console.log("courseIndex is: ", cIndex);
        console.log('Name of dragged item is:', facName);
        console.log('id of startCourse:', startCourse);
        console.log('id of endCourse:', endCourse);
        console.log("id of dragger:", item);


        let moveRecord = facName + " moved from " + startCourse + " to " + endCourse;
        if (startCourse !== endCourse) {
            //saveToChangeLog(moveRecord);
        }


        saveDragData(facName, cIndex, startCourse, endCourse, item);
    };
};


//////////////BIN STUFF  
function trashName(item, sCourse) {
    console.log(item);

    var facName = item.split(".")[0];
    var cIndex = item.split(".")[1];

    console.log("courseIndex is: ", cIndex);
    console.log('Name of dragged item is:', facName);
    console.log('id of startCourse:', sCourse);
    console.log('length of startCourse:', sCourse.length);
    var nameDiv = document.getElementById(item);
    nameDiv.outerHTML = "";

    currentStore.getItem('faculty', function(err, CFC) {
        currentStore.getItem('semesterData', function(err, semData) {

            if (!CFC || !Array.isArray(CFC)) {
                console.error("Faculty data not available or not an array:", CFC);
                return;
            }

            var nameIndex = CFC.map(function(e) { return e.lastName + ", " + e.firstName; }).indexOf(facName);

            if (nameIndex === -1) {
                console.error("Faculty not found:", facName);
                return;
            }

            console.log(nameIndex);
            console.table(CFC);
            let currentCourses = CFC[nameIndex].currentCourses || [];
            
            if (sCourse === "holdingPen") {
                // Remove from holdingPen - just remove the dragger
                // The dragger is already removed from DOM above
                // currentCourses entries with empty num will be cleaned up in saveDragData
            } else {
                // Remove from a specific section
                // Find and remove the currentCourses entry matching this section
                let courseIdx = currentCourses.findIndex(cc => cc.num === sCourse);
                if (courseIdx >= 0) {
                    currentCourses.splice(courseIdx, 1);
                }
                // Also clear assignedFaculty in semesterData
                if (semData && semData.currSections) {
                    let section = semData.currSections.find(s => s.sectionNum === sCourse);
                    if (section) {
                        section.assignedFaculty = null;
                    }
                }
            }
            CFC[nameIndex].currentCourses = currentCourses;

            currentStore.setItem("faculty", CFC, function(err, facCourses) {
                if (semData) {
                    currentStore.setItem('semesterData', semData, function(err) {
                        if (err) console.log("Error saving semesterData:", err);
                    });
                }
                console.log(item + "deleted!");
                document.getElementById("trashAlert").innerHTML = "One " + facName.split(",")[0] + "<br> deleted!";
            });

        });
    });
};


//////////////END BIN STUFF 


function saveDragData(facName, courseIndex, oldCourse, newCourse, draggerID) {
    let cfcCourses;
    console.log(facName, courseIndex, oldCourse, newCourse, draggerID);

    ///// currentstore.getItem('currentFacultyCourses', function(err, CFC) {
    currentStore.getItem('courses', function(err, crses) {
        /// console.table(crses);
        currentStore.getItem('faculty', function(err, CFC) {
            currentStore.getItem('semesterData', function(err, semData) {

                if (!CFC || !Array.isArray(CFC)) {
                    console.error("Faculty data not available or not an array:", CFC);
                    return;
                }

                let newCourseArray = {};
                var nameIndex = CFC.map(function(e) { return e.lastName + ", " + e.firstName; }).indexOf(facName);
                console.log(nameIndex);

                if (nameIndex === -1) {
                    console.error("Faculty not found:", facName);
                    return;
                }

                cfcCourses = CFC[nameIndex].currentCourses;
                if (!cfcCourses) {
                    CFC[nameIndex].currentCourses = [];
                    cfcCourses = CFC[nameIndex].currentCourses;
                }
                console.log(cfcCourses);

                // GET THE INDEX OF THE OLD COURSE IN THE LIST OF COURSES FOR THIS PERSON
                // oldCourse/newCourse are now full section numbers (e.g., "COR-110-01")
                let thisCourseIndex = cfcCourses.findIndex(course => course.num === oldCourse);
                console.log(CFC[nameIndex]);
                console.log(newCourse, oldCourse, thisCourseIndex);

                //  let nextCourseIndex = parseInt(courseIndex) - 1;

                let draggerIndex = draggerID.split(".")[1];
                if (newCourse === oldCourse) {
                    return;
                }

                // Helper to get base course number from section number
                function getBaseNum(sectionNum) {
                    let parsed = parseSectionNumber(sectionNum);
                    return parsed.baseNum || sectionNum;
                }

                // Helper to find course by baseNum
                function findCourseByBaseNum(baseNum) {
                    return crses.find(c => c.num === baseNum);
                }

                if (newCourse === "holdingPen") {
                    console.table("Initial Drop in holdingPen: ", CFC[nameIndex].currentCourses, CFC[nameIndex].index);
                    console.log("Holding Pen", CFC[nameIndex].currentCourses, "courseIndex: " + courseIndex);

                    console.log("Dragger Index: ", draggerIndex);
                    if (draggerIndex && thisCourseIndex >= 0) {
                        // Clear the assignment in semesterData
                        if (semData && semData.currSections) {
                            let section = semData.currSections.find(s => s.sectionNum === oldCourse);
                            if (section) {
                                section.assignedFaculty = null;
                            }
                        }
                        cfcCourses[thisCourseIndex].num = "";
                        cfcCourses[thisCourseIndex].days = "";
                        cfcCourses[thisCourseIndex].time = "";
                        cfcCourses[thisCourseIndex].method = "";
                    }
                    console.log("cfcCourses: ", cfcCourses);
                    for (let i = cfcCourses.length - 1; i >= 0; i--) {
                        if (cfcCourses[i].num === "") {
                            cfcCourses.splice(i, 1);
                        }
                    }

                };

                if (oldCourse !== "holdingPen" && newCourse !== "holdingPen") {
                    // Moving from one section to another
                    let newBaseNum = getBaseNum(newCourse);
                    let oldBaseNum = getBaseNum(oldCourse);
                    let newCourseObj = findCourseByBaseNum(newBaseNum);
                    let oldCourseObj = findCourseByBaseNum(oldBaseNum);

                    console.log("New course, oldCourse: ", newCourse, oldCourse);
                    console.log("New base, old base: ", newBaseNum, oldBaseNum);

                    // Update semesterData: clear old section's assignedFaculty, set new section's
                    if (semData && semData.currSections) {
                        let oldSection = semData.currSections.find(s => s.sectionNum === oldCourse);
                        if (oldSection) {
                            oldSection.assignedFaculty = null;
                        }
                        let newSection = semData.currSections.find(s => s.sectionNum === newCourse);
                        if (newSection) {
                            newSection.assignedFaculty = facName;
                        }
                    }

                    if (thisCourseIndex >= 0) {
                        cfcCourses[thisCourseIndex].num = newCourse;
                        cfcCourses[thisCourseIndex].days = "";
                        cfcCourses[thisCourseIndex].time = "";
                        cfcCourses[thisCourseIndex].method = newCourseObj ? newCourseObj.method : "";
                    } else if (draggerIndex !== undefined && cfcCourses[draggerIndex]) {
                        // Dragger was in holdingPen but had an entry
                        cfcCourses[draggerIndex].num = newCourse;
                        cfcCourses[draggerIndex].method = newCourseObj ? newCourseObj.method : "";
                    }

                }
                if (oldCourse === "holdingPen") {
                    // Adding from holdingPen to a section
                    let newBaseNum = getBaseNum(newCourse);
                    let newCourseObj = findCourseByBaseNum(newBaseNum);

                    console.log("New course, oldCourse: ", newCourse, oldCourse);
                    console.log("New base: ", newBaseNum);

                    // Update semesterData
                    if (semData && semData.currSections) {
                        let newSection = semData.currSections.find(s => s.sectionNum === newCourse);
                        if (newSection) {
                            newSection.assignedFaculty = facName;
                        }
                    }

                    if (!cfcCourses[draggerIndex]) {
                        let newEntry = {
                            "num": newCourse,
                            "days": "",
                            "time": "",
                            "method": newCourseObj ? newCourseObj.method : ""
                        };
                        cfcCourses.push(newEntry);
                    } else {
                        cfcCourses[draggerIndex].num = newCourse;
                        cfcCourses[draggerIndex].method = newCourseObj ? newCourseObj.method : "";
                    }
                }

                saveCFC(CFC, semData);

            });
        });
    });
};


function saveCFC(facCs, semData) {
    console.log("Saving");
    currentStore.setItem("faculty", facCs, function(err, facCourses) {
        //console.log(facCourses[nameIndex].TYCourses, facCourses[nameIndex].TYTimes);
        //////////cleanCFC(facCourses);
        if (semData) {
            currentStore.setItem('semesterData', semData, function(err) {
                if (err) console.log("Error saving semesterData:", err);
                updateDragTable();
            });
        } else {
            updateDragTable();
        }
    });

};