console.log("rightClick");

let selectedDiv;
let mouseMenu = document.getElementById('context-menu');


document.addEventListener('contextmenu', function(e) {
    //The custom menu is opened on mousedown (rightSelect), so it is already visible by the
    //time the contextmenu event fires. Suppress the native menu exactly then, and also when
    //the click lands on a sister dragger (which is what opens the custom menu). The DOM walk
    //covers the case where the right-click target is a child of the dragger.
    var onSisterDragger = false;
    for (var el = e.target; el && el !== document; el = el.parentNode) {
        if (el.id && el.id.indexOf('-sister') > -1) {
            onSisterDragger = true;
            break;
        }
    }
    if ((mouseMenu && mouseMenu.style.display === 'block') || onSisterDragger) {
        e.preventDefault();
    }
});

function rightSelect(e) {
    if (e.button === 2) {
        let className = e.target.getAttribute('class');
        let idName = e.target.id;
        let secondMenuChoice = document.getElementById("wedThuSwitch");

        console.log('ID : ', idName, className, e.target, e.target.id);
        let mainDraggerID = idName.split("-sister")[0];
        let mainParent = document.getElementById(mainDraggerID).parentElement.id;


        let mainDay = mainParent.split(" ")[0];
        console.log(mainDraggerID, mainParent, mainDay);

        let eveningParent = document.getElementById(e.target.id).parentElement.id;
        //console.log(eveningParent);
        if (mainDay === "M" && (eveningParent.includes("W 5:30 PM") || eveningParent.includes("W 7:00 PM") || eveningParent.includes("TH 5:30 PM") || eveningParent.includes("TH 7:00 PM"))) {
            console.log("Evening!");

            secondMenuChoice.style.display = 'block';
        } else {
            secondMenuChoice.style.display = 'none';
        }


        if (idName.includes("sister")) {
            e.preventDefault();
            mouseMenu.style.left = e.pageX + 'px';
            mouseMenu.style.top = e.pageY + 'px';
            mouseMenu.style.display = 'block';
            mouseMenu.style.backgroundColor = 'lightblue';
            mouseMenu.targetId = e.target.id;
            mouseMenu.parentId = e.target.parentElement.id;
        }

        selectedDiv = e.target.id;
        console.log(selectedDiv);
    }
};



document.onclick = function(e) {
    if (mouseMenu) {
        mouseMenu.style.display = 'none';
    }
}

function resolveFacultyContext(draggerId) {
    //Works on both the individual-schedule view (dragger id "COURSE.index") and the
    //week-grid view (dragger id "LastFirst#index/course"). Never assume #facultySelect exists.
    let baseId = draggerId.split("-sister")[0];
    let context = { facName: "", shortName: null, selIndex: -1, weekView: false };
    if (document.getElementById('facultySelect')) {
        context.facName = document.getElementById('facultySelect').value;
        context.selIndex = parseInt(baseId.split(".")[1], 10);
    } else if (baseId.indexOf('#') > -1) {
        context.shortName = baseId.split("#")[0];
        context.selIndex = parseInt(baseId.split("#")[1].split("/")[0], 10);
        context.weekView = true;
    }
    return context;
}

function findFacultyIndex(CFC, context) {
    if (context.weekView) {
        return CFC.findIndex(function(e) {
            return e.lastName + e.firstName[0] === context.shortName;
        });
    }
    return CFC.findIndex(function(e) {
        return e.lastName + ", " + e.firstName === context.facName;
    });
}

//A grid cell is "occupied" only if it holds an actual dragger. The week grid puts a
//counter <div class="tdNum"> in every day cell, so hasChildNodes() is always true there.
//In the week grid multiple instructors can share the same time slot, so a cell is only
//a conflict when it already holds a class for the SAME instructor. Week-grid dragger ids
//are "ShortName#index/course", so the shortName prefix identifies the instructor. In the
//individual-schedule view every dragger belongs to the shown instructor, so any counts.
function isCellOccupied(cell, shortName, movingDraggerId) {
    if (!cell || !cell.children) {
        return false;
    }
    for (var k = 0; k < cell.children.length; k++) {
        var kid = cell.children[k];
        var cls = (kid.getAttribute && kid.getAttribute('class')) || kid.className || '';
        var isDragger = (kid.id && kid.id.indexOf('#') > -1) || cls.toLowerCase().indexOf('dragger') > -1;
        if (!isDragger) {
            continue;
        }
        if (movingDraggerId && kid.id === movingDraggerId) {
            continue;
        }
        if (shortName) {
            if (kid.id && kid.id.split("#")[0] === shortName) {
                return true;
            }
        } else {
            return true;
        }
    }
    return false;
}

function switchSingleAndDoubleClasses(selectedDiv, parentId) {
    // console.log('Doing something with ' + selectedDiv + ' and its parent ' + parentId);
    console.log("selectedDiv: ", selectedDiv, parentId);
    currentStore.getItem("faculty", function(err, CFC) {
        //   console.log("selected: ", selectedDiv);

        //console.table(CFC);


        let sisterPW, newSisterPW, sisterTarget, newDays, newTime, firstDay, firstTime;
        let context = resolveFacultyContext(selectedDiv);
        let facInCFCIndex = findFacultyIndex(CFC, context);
        let selIndex = context.selIndex;
        // console.log("SelIndex: ", selIndex);
        let classesPerWeek = document.getElementById(selectedDiv).getAttribute("perWeek");

        console.log("facInCFCIndex: ", facInCFCIndex, "selIndex: ", selIndex, "facName: ", context.facName, "classesPerWeek: ", classesPerWeek);
        //console.log(CFC[facInCFCIndex]);
        //console.log(CFC[facInCFCIndex].currentCourses[selIndex]);

        let currCourse = CFC[facInCFCIndex].currentCourses[selIndex].num;
        let currTime = CFC[facInCFCIndex].currentCourses[selIndex].time;
        let currentDays = CFC[facInCFCIndex].currentCourses[selIndex].days;
        //let sisterPW = CFC[facInCFCIndex].currentCourses[selIndex].perWeek;

        if (currentDays.includes("/")) {
            sisterPW = 2;
        } else {
            sisterPW = 1;
        }

        console.log("CurrCourse: ", currCourse, "currTime: ", currTime, "CurrentDays: ", currentDays, "sisterPW: ", sisterPW);

        //let currClassLength = CFC[facInCFCIndex].[selIndex];
        let mainDragger = document.getElementById(selectedDiv.split("-sister")[0]);
        //let mainPW = mainDragger.getAttribute("pw");

        let sisterDragger = document.getElementById(selectedDiv);

        //console.log(currentDays, currTime, sisterPW);
        /*
                ///SOME ERROR CORRECTION
                if ((sisterPW === "2" || sisterPW === 2) && currTime.includes("&")) {
                    currentDays = currentDays.split("/")[0];
                    sisterPW = "1";
                    //console.log("Changed error: ", currentDays, sisterPW);
                    mainDragger.setAttribute("perWeek", "1");
                    sisterDragger.setAttribute("perWeek", "1");
                }
        */

        if (sisterPW === "1" || sisterPW === 1) {
            console.log("change to two classes");
            newSisterPW = "2";
            firstDay = currentDays;
            firstTime = currTime.split(": ")[1].split("-")[0];
            if (firstDay === "M" && firstTime !== "5:30 PM" && firstTime !== "7:00 PM") {
                newDays = "M" + "/" + "TH";
            }

            if (firstDay === "T" && firstTime !== "5:30 PM" && firstTime !== "7:00 PM") {
                newDays = "T" + "/" + "F";
            }
            /////DEFAULT FOR NIGHT CLASSES
            if (firstDay === "M" && (firstTime === "5:30 PM" || firstTime === "7:00 PM")) {
                newDays = "M" + "/" + "W";
            }

            if (firstDay === "T" && (firstTime === "5:30 PM" || firstTime === "7:00 PM")) {
                newDays = "T" + "/" + "TH";
            }

            //newTime = sisterParse(firstDay + " " + firstTime);

            //console.log(firstDay, firstTime);
            //SHIM TO CORRECT ERROR WHERE SINGLE DAY IS SAVED AS DOUBLE DAY
            if (firstDay.includes("/")) {
                firstDay = firstDay.split("/")[0];
            }
            newTime = classBlocks(firstDay, firstTime, "2");

            //console.log("New time: ", newTime);
            sisterTarget = document.getElementById(sisterParse(firstDay + " " + firstTime));
            if (sisterTarget === null) {
                // console.log("sisterTarget is null");
                showToast("You will have to move this class to one of the white areas to make it twice a week.");
                return;
            }

            if (isCellOccupied(sisterTarget, context.shortName, selectedDiv)) {
                showToast("The class time at " + sisterParse(firstDay + " " + firstTime) + " is already occupied.");
                return;
            }

            try {
                // console.log("sisterTarget: ", sisterTarget, "firstDay: ", firstDay, "firstTime: ", firstTime, "parsed: ", sisterParse(firstDay + " " + firstTime));
                sisterTarget.appendChild(sisterDragger);
                CFC[facInCFCIndex].currentCourses[selIndex].perWeek = "2";
                CFC[facInCFCIndex].currentCourses[selIndex].days = newDays;
                CFC[facInCFCIndex].currentCourses[selIndex].time = newTime;
                mainDragger.setAttribute("perWeek", "2");
                sisterDragger.setAttribute("perWeek", "2");
            } catch (error) {
                console.log(error);
            }

        } else {
            console.log("change to one class");
            newSisterPW = 1;
            firstDay = currentDays.split("/")[0];
            firstTime = currTime.split(": ")[1].split("-")[0];
            newDays = firstDay;
            //newTime = doubleClassParse(firstDay + " " + firstTime);

            //sisterTarget = document.getElementById(doubleClassParse(firstDay + " " + firstTime));
            //classBlocks(day, timePart, perWeek)
            //console.log("Double new time: ", classBlocks(firstDay, firstTime, "1"));
            newTime = classBlocks(firstDay, firstTime, "1");
            console.log("New time: ", newTime);
            sisterTarget = document.getElementById(doubleClassParse(firstDay + " " + firstTime));


            if (!sisterTarget) {
                showToast("There is no available time for this to be a double class. Please move the draggable element to a time which has an open following class.");
                return;
            }

            if (isCellOccupied(sisterTarget, context.shortName, selectedDiv)) {
                console.log("sisterTarget is occupied");
                showToast("The class time at " + doubleClassParse(firstDay + " " + firstTime) + " is already occupied.");
                return;
            }


            try {
                console.log("sisterTarget: ", sisterTarget, "firstDay: ", firstDay, "firstTime: ", firstTime, "Double parsed: ", doubleClassParse(firstDay + " " + firstTime));
                sisterTarget.appendChild(sisterDragger);
                CFC[facInCFCIndex].currentCourses[selIndex].perWeek = "1";
                CFC[facInCFCIndex].currentCourses[selIndex].days = newDays;
                CFC[facInCFCIndex].currentCourses[selIndex].time = newTime;
                mainDragger.setAttribute("perWeek", "1");
                sisterDragger.setAttribute("perWeek", "1");



            } catch (error) {
                //console.log(error);
                showToast("There is no available time for this to be a double class. Please move the draggable element to a time which has an open following class.");
                return;
            }
        }

        //console.log("newDays: ", newDays, "newTime: ", newTime, "newSisterPW: ", newSisterPW, "sisterTarget: ", sisterTarget.id);

        let newPerWeek = context.facName + ": " + currCourse + " at " + currTime + " changed to " + newSisterPW + " classes per week at" + newDays + " " + newTime;
        console.log("newPerWeek: ", newPerWeek);

        ////////////////////////////saveToChangeLog(newPerWeek) //SAVE TO HISTORY

        currentStore.setItem('faculty', CFC, function(err, CF) {
            // console.log(CF);
            console.log(CF[facInCFCIndex].currentCourses);
            if (err) {
                console.log(err);
            }
            ///////////////////////////////checkForDuplicateTimes();
            if (typeof displayFacPrefs === 'function') {
                displayFacPrefs(); ///recolors the table to get rid of red, if there. 
            } 

        });

    });
};

function switchDays(id, parentId) {
    currentStore.getItem('faculty', function(err, CFC) {
        console.log("switchDays");
        console.log('Doing another thing with ' + id + ' and its parent ' + parentId);
        let parentDay, parentTime, newDay, newDT, newCFCDay, newCFCTime;

        let sisterDragger = document.getElementById(id);
        let context = resolveFacultyContext(id);
        let profInCFCIndex = findFacultyIndex(CFC, context);
        let selIndex = context.selIndex;
        //  console.log("SelIndex: ", selIndex);
        let hasMonday = CFC[profInCFCIndex].currentCourses[selIndex].days.includes("M");

        let classesPerWeek = CFC[profInCFCIndex].currentCourses[selIndex].perWeek;
        console.log("hasMonday: ", hasMonday, 'classesPerWeek: ', classesPerWeek);
        parentDay = parentId.split(" ")[0];
        parentTime = parentId.split(" ")[1] + " " + parentId.split(" ")[2];
        //console.log("parentDay: ", parentDay, "parentTime: ", parentTime, "hasMonday: ", hasMonday);

        if (hasMonday !== false && (parentTime === "5:30 PM" || parentTime === "7:00 PM")) {

            if (parentDay === "W") {
                newDay = "TH";
            } else if (parentDay === "TH") {
                newDay = "W";
            }


            //  console.log(newDay);
            newDT = newDay + " " + parentTime;
            newCFCDay = "M/" + newDay;
            newCFCTime = classBlocks(newDay, parentTime, "2");

            //console.log("New Time and Day: ", newDT);
            // console.log("New CFC Day: ", newCFCDay, "New CFC Time: ", newCFCTime);
            console.log("parentDay", parentDay, "parentTime", parentTime, "newDay", newDay, "newDT", newDT, "newCFCDay", newCFCDay, "newCFCTime", newCFCTime);

            try {
                let sisterTarget = document.getElementById(newDT);
                sisterTarget.appendChild(sisterDragger);
                CFC[profInCFCIndex].currentCourses[selIndex].days = newCFCDay;
                CFC[profInCFCIndex].currentCourses[selIndex].time = newCFCTime;

                currentStore.setItem('faculty', CFC, function(err, CF) {
                    console.log("change saved");
                    if (typeof showThisSemesterCourses === 'function') {
                        showThisSemesterCourses(CF[profInCFCIndex].currentCourses);
                    }
                })

            } catch (e) {
                console.log(e);
            }
            //Get the id of the clicked element
        } else {
            showToast("Only Monday classes can switch Wednesday and Thursday classes");
            return;
        }



    });
};